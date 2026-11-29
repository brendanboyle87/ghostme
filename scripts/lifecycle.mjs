import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { defaultFlyUsageLimit, flyFreePlanUsageLimit, maximumFlyUsageLimit } from '../src/guard.js';

const expiresAt = Date.parse('2026-12-02T05:05:00Z');
const verifyAt = Date.parse('2026-12-02T14:00:00Z');
const hour = 3_600_000;
const maxRecoveryRuns = 4;
const actions = new Set(['preflight', 'watchdog', 'shutdown', 'verify', 'emergency', 'tick']);
const statuses = new Set(['cold', 'warm', 'running']);
const namePattern = /^[a-z0-9][a-z0-9-]{0,61}$/;
const idPattern = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const projectLabel = 'project:ghostme';

function problem(message, retryable = false) {
  return Object.assign(new Error(message), { retryable });
}

function nonnegative(value) {
  return Number.isFinite(value) && value >= 0;
}

function timestamp(value) {
  return typeof value === 'string' && value.endsWith('Z') ? Date.parse(value) : NaN;
}

export function validateTarget(config) {
  if (!config || ![config.spriteOrg, config.flyOrg, config.spriteName, config.service].every(value =>
    typeof value === 'string' && namePattern.test(value)) ||
      typeof config.spriteId !== 'string' || !idPattern.test(config.spriteId) ||
      !config.spriteName.startsWith('ghostme') ||
      typeof config.remoteProjectDir !== 'string' || !/^\/home\/[a-z0-9_-]+\/[a-zA-Z0-9/_-]+$/.test(config.remoteProjectDir) ||
      ![config.spriteBin, config.flyBin].every(value => typeof value === 'string' && isAbsolute(value)) ||
      !Array.isArray(config.baselineSpriteIds) || !config.baselineSpriteIds.every(id => typeof id === 'string' && idPattern.test(id)) ||
      !config.baselineFlyApps || typeof config.baselineFlyApps !== 'object' || Array.isArray(config.baselineFlyApps) ||
      !Object.entries(config.baselineFlyApps).every(([app, ids]) => namePattern.test(app) && Array.isArray(ids) && ids.every(id => idPattern.test(id))) ||
      Object.keys(config.baselineFlyApps).length > 10) {
    throw problem('Set the approved organization, exact Sprite ID, named service, absolute CLI paths and verified resource baseline in target.json');
  }
  if (config.connector?.removeGrant === true && (!config.connector.id || !idPattern.test(config.connector.id) ||
      !/^ghostme-[a-z0-9-]+$/.test(config.connector.label))) {
    throw problem('Connector grant removal needs a dedicated TypeSafe connection ID and a GhostMe-only grant label');
  }
  const cadence = config.workerWake;
  if (cadence && (!Number.isFinite(timestamp(cadence.firstAt)) || !Number.isInteger(cadence.everyHours) ||
      cadence.everyHours < 4 || !Number.isInteger(cadence.maxWakes) || cadence.maxWakes < 1 || cadence.maxWakes > 24)) {
    throw problem('A recurring wake requires a UTC start, at least four hours between wakes, and at most 24 wakes');
  }
  return config;
}

export function assessBilling(sample, config, now = Date.now()) {
  const observed = timestamp(sample?.observedAt);
  const cycleStart = timestamp(sample?.cycleStart);
  const cycleEnd = timestamp(sample?.cycleEnd);
  const limit = config.limitUsd ?? defaultFlyUsageLimit;
  const estimate = config.estimate ?? {};
  const billingLagHours = estimate.billingLagHours ?? 4;
  const meteredThrough = sample?.meteredThrough === undefined ? observed - billingLagHours * hour : timestamp(sample.meteredThrough);
  const inputs = [estimate.cpuCores, estimate.ramGb, estimate.storageGb, estimate.bandwidthGbPerHour,
    estimate.bandwidthUsdPerGb, estimate.otherUsageUsdPerHour, estimate.marginUsd, billingLagHours];
  const safeSample = Number.isFinite(observed) && observed <= now && now - observed <= 24 * hour &&
    cycleStart <= observed && now < cycleEnd && meteredThrough <= observed && typeof sample.plan === 'string' &&
    nonnegative(sample.grossUsageUsd) && nonnegative(sample.remainingAllowanceUsd);
  if (safeSample && sample.plan.trim().toLowerCase() !== 'free') return { reason: 'billing-plan-changed', plan: sample.plan, limitUsd: limit };
  if (!safeSample || !Number.isFinite(limit) || !(limit > 0 && limit <= maximumFlyUsageLimit) || !inputs.every(nonnegative) ||
      estimate.marginUsd < 0.10 || estimate.cpuCores <= 0 || estimate.ramGb <= 0 || estimate.storageGb <= 0) {
    return { reason: 'billing-unverified', limitUsd: limit };
  }

  // Charge the full interval at the approved active upper bound. Warm or cold storage is cheaper.
  const perHour = estimate.cpuCores * 0.0385 + estimate.ramGb * 0.021875 + estimate.storageGb * 0.000683 +
    estimate.bandwidthGbPerHour * estimate.bandwidthUsdPerGb + estimate.otherUsageUsdPerHour;
  const incrementalEstimateUsd = perHour * ((now - Math.max(meteredThrough, cycleStart)) / hour + 2 + 5 / 60) + estimate.marginUsd;
  const estimatedGrossUsd = sample.grossUsageUsd + incrementalEstimateUsd;
  const allowanceLimitUsd = Math.min(flyFreePlanUsageLimit, sample.grossUsageUsd + sample.remainingAllowanceUsd);
  const effectiveLimitUsd = Math.min(limit, allowanceLimitUsd);
  const reason = estimatedGrossUsd >= effectiveLimitUsd ? 'budget-limit' : null;
  return { reason, estimatedGrossUsd, limitUsd: limit, effectiveLimitUsd, allowanceLimitUsd, incrementalEstimateUsd, observedAt: sample.observedAt,
    cycleStart: sample.cycleStart, cycleEnd: sample.cycleEnd, plan: sample.plan, grossUsageUsd: sample.grossUsageUsd,
    remainingAllowanceUsd: sample.remainingAllowanceUsd, promotionalCreditsUsd: nonnegative(sample.promotionalCreditsUsd) ? sample.promotionalCreditsUsd : null };
}

export const verifySprite = (config, sprite) => {
  if (sprite?.id !== config.spriteId || sprite.name !== config.spriteName || sprite.organization !== config.spriteOrg ||
      !sprite.labels?.includes(projectLabel) || !statuses.has(sprite.status)) {
    throw problem('Exact approved Sprite identity could not be verified. Compare the organization, immutable ID, name and GhostMe label.');
  }
  return sprite;
};

function runCommand(bin, args, label, deadline = Infinity) {
  const available = deadline - Date.now();
  if (available <= 0) throw problem('Lifecycle management time window elapsed');
  try {
    return execFileSync(bin, args, { encoding: 'utf8', timeout: Math.min(available, 22_000), killSignal: 'SIGKILL',
      maxBuffer: 1_048_576, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (error) {
    const timedOut = error.code === 'ETIMEDOUT' || error.status === 28;
    const transient = timedOut || [6, 7, 35, 52, 55, 56].includes(error.status) || /\b(?:connection reset|temporarily unavailable|HTTP 429|HTTP 5\d\d)\b/i.test(error.stderr ?? '');
    throw problem(`${label} ${timedOut ? 'timed out' : 'failed'}. Check local authorization and connectivity.`, transient);
  }
}

function decode(input, label) {
  try { return JSON.parse(input); } catch { throw problem(`${label} returned an unrecognized response`); }
}

export function management(config, command = runCommand) {
  const spritePath = `/v1/sprites/${config.spriteName}`;
  const servicePath = `${spritePath}/services/${config.service}`;
  const connectorPath = `/v1/oauth/connections/${config.connector?.id}`;
  const spriteScope = ['-o', config.spriteOrg, '-s', config.spriteName];

  async function api(path, { method = 'GET', body, json = true } = {}) {
    const args = ['api', '-o', config.spriteOrg, path, '--', '--disable', '--silent', '--show-error',
      '--connect-timeout', '5', '--max-time', '15', '--write-out', '\n%{http_code}', '--request', method];
    if (body !== undefined) args.push('--header', 'Content-Type: application/json', '--data-binary', JSON.stringify(body));
    const label = `Sprites ${method} ${path.split('?')[0].split('/').at(-1)}`;
    const response = await command(config.spriteBin, args, label);
    const separator = response.trimEnd().lastIndexOf('\n');
    const code = Number(response.trim().split('\n').at(-1));
    if (!(code >= 200 && code < 300)) {
      throw Object.assign(problem(`${label} returned HTTP ${code || 'unavailable'}`, code === 429 || code >= 500), { status: code });
    }
    return json ? decode(response.slice(0, separator), label) : undefined;
  }

  async function appList() {
    return decode(await command(config.flyBin, ['apps', 'list', '-o', config.flyOrg, '--json'], 'Fly app inventory'), 'Fly app inventory');
  }

  async function catalog() {
    const data = await api('/v1/sprites?max_results=500');
    if (data.name !== config.spriteOrg || data.has_more !== false || !Array.isArray(data.sprites)) {
      throw problem('Organization Sprite inventory is incomplete');
    }
    return data.sprites;
  }

  return {
    async target() { return api(spritePath); },
    catalog,
    async inventory() {
      const sprites = await catalog();
      const apps = await appList();
      if (!Array.isArray(apps)) throw problem('Organization Fly app inventory is incomplete');
      const ids = [config.spriteId, ...config.baselineSpriteIds];
      const unexpectedSprites = sprites.filter(sprite => !ids.includes(sprite.id)).length;
      let unexpectedFlyApps = 0;
      let unexpectedFlyMachines = 0;
      for (const app of apps) {
        const name = app.Name ?? app.name;
        if (!Object.hasOwn(config.baselineFlyApps, name)) { unexpectedFlyApps++; continue; }
        const label = 'Fly Machine inventory';
        const machines = decode(await command(config.flyBin, ['machines', 'list', '-a', name, '--json'], label), label);
        if (!Array.isArray(machines)) throw problem('Fly Machine inventory is incomplete');
        unexpectedFlyMachines += machines.filter(machine => !config.baselineFlyApps[name].includes(machine.id ?? machine.ID)).length;
      }
      return { spriteCount: sprites.length, unexpectedSprites, unexpectedFlyApps, unexpectedFlyMachines };
    },
    async resourceUsage(start, end) {
      if (!Number.isFinite(timestamp(start)) || !Number.isFinite(timestamp(end))) return null;
      const summary = await api(`/v1/usage?${new URLSearchParams({ start, end })}`);
      if (summary.partial !== false || !Array.isArray(summary.usage) || summary.usage.length === 0 ||
          !summary.usage.every(item => nonnegative(item.cpu_time_sec) && nonnegative(item.reserved_memory_byte_sec) &&
            Number.isFinite(timestamp(item.last_recorded_at)))) return { partialOrUnavailable: true };
      return { cpuSeconds: summary.usage.reduce((total, item) => total + item.cpu_time_sec, 0),
        reservedMemoryByteSeconds: summary.usage.reduce((total, item) => total + item.reserved_memory_byte_sec, 0),
        lastRecordedAt: new Date(Math.max(...summary.usage.map(item => timestamp(item.last_recorded_at)))).toISOString() };
    },
    async privateUrl() {
      await command(config.spriteBin, ['config', 'update', ...spriteScope, '--url-auth', 'sprite', '--private-access', 'admins'], 'Restrict Sprite URL');
    },
    async runtime(action, value) {
      const args = ['exec', ...spriteScope, '--no-port-forward', '--dir', config.remoteProjectDir,
        '--', 'node', 'scripts/runtime-control.mjs', action];
      if (value !== undefined) args.push(value);
      await command(config.spriteBin, args, `Application lifecycle ${action}`);
    },
    async service() { return api(servicePath); },
    async createService(definition) { return api(servicePath, { method: 'PUT', body: definition, json: false }); },
    async stopService() { await api(`${servicePath}/stop`, { method: 'POST', json: false }); },
    async sessions() {
      const response = await api(`${spritePath}/exec`);
      const legacy = Array.isArray(response);
      const sessions = legacy ? response : response?.sessions;
      if (!Array.isArray(sessions) || (!legacy && (response.error || response.count !== sessions.length)) ||
          !sessions.every(session => Number.isSafeInteger(session?.id) && (legacy ? typeof session.is_active === 'boolean' :
            session.is_active === true || session.is_active === undefined))) {
        throw problem('Sprite session inventory is incomplete');
      }
      return legacy ? sessions.filter(session => session.is_active) : sessions;
    },
    async stopSession(id) {
      await api(`${spritePath}/exec/${id}/kill?signal=SIGTERM`, { method: 'POST', json: false });
    },
    async connector() { return (await api(connectorPath)).connection; },
    async removeConnectorGrant() { await api(connectorPath, { method: 'PATCH', body: { access_policy: {} } }); }
  };
}

function publiclyExposed(sprite) {
  return sprite.url_settings?.auth !== 'sprite' || Object.values(sprite.services ?? {}).some(service => service.exposure === 'public');
}

async function retry(action, sleep) {
  for (let attempt = 0; ; attempt++) {
    try { return await action(); }
    catch (error) {
      if (!error.retryable || attempt >= 2) throw error;
      await sleep(attempt === 0 ? 250 : 1_000);
    }
  }
}

export async function runLifecycle(action, { config, sample, state, api, save, now = Date.now(), sleep = delay }) {
  validateTarget(config);
  if (!actions.has(action)) throw problem('Unsupported lifecycle command');
  if (action === 'shutdown' && now < expiresAt || action === 'verify' && now < verifyAt) return { status: 'not-due' };
  const at = new Date(now).toISOString();
  const targetKey = `${config.spriteOrg}/${config.spriteId}`;
  if (state.target && state.target !== targetKey) throw problem('Lifecycle state pins a different Sprite. Do not replace the existing target record.');
  if (action !== 'preflight' && config.allowManagement !== true) throw problem('Management approval for this exact Sprite is not recorded');
  state.target = targetKey;
  const checkTarget = async () => verifySprite(config, await api.target());
  let sprite = await retry(checkTarget, sleep);
  if (action !== 'preflight') save(state);
  const readTargeted = async operation => operation(await checkTarget());
  const mutate = operation => retry(() => readTargeted(operation), sleep);
  let inventory;
  try { inventory = await retry(api.inventory, sleep); } catch { inventory = { unavailable: true }; }
  const billing = assessBilling(sample, config, now);
  let resourceUsage;
  if (action === 'preflight' || action === 'watchdog' || action === 'verify') {
    try { resourceUsage = await api.resourceUsage(sample?.cycleStart, at); } catch { resourceUsage = { unavailable: true }; }
  }
  const result = { at, action, target: { org: config.spriteOrg, id: config.spriteId }, runtime: sprite.status,
    urlPrivate: !publiclyExposed(sprite), inventory, billing, resourceUsage };

  if (action === 'preflight') return { ...result, status: 'read-only' };
  const inventoryChanged = inventory.unavailable || inventory.unexpectedSprites > 0 || inventory.unexpectedFlyApps > 0 || inventory.unexpectedFlyMachines > 0;
  const unsafeExposure = publiclyExposed(sprite) && config.allowPublicDemo !== true;
  const reason = now >= expiresAt ? 'expired' : action === 'emergency' ? 'owner-emergency' :
    billing.reason ?? (inventoryChanged ? 'inventory-unverified' : unsafeExposure ? 'public-access-unapproved' : null);
  if (reason && !state.shutdown) state.shutdown = { reason, at, attempts: 0, steps: {} };
  if (!state.shutdown) {
    if (action === 'tick' && config.allowScheduledTick !== true) return { ...result, status: 'trigger-disabled' };
    const cadence = config.workerWake;
    const start = cadence && timestamp(cadence.firstAt);
    const index = cadence && now >= start ? Math.floor((now - start) / (hour * cadence.everyHours)) : -1;
    const scheduled = action === 'watchdog' && config.allowScheduledTick === true && cadence &&
      index >= 0 && index < cadence.maxWakes && index > (state.workerWakeIndex ?? -1);
    if (action === 'tick' || scheduled) {
      if (scheduled) {
        state.workerWakeIndex = index;
        save(state);
      }
      // One delivery attempt. A timeout is ambiguous and must not dispatch an extra cycle.
      await retry(checkTarget, sleep);
      await api.runtime('observation', JSON.stringify({ observedAt: sample.observedAt,
        grossUsageUsd: billing.estimatedGrossUsd, remainingAllowanceUsd: billing.allowanceLimitUsd - billing.estimatedGrossUsd,
        plan: sample.plan, cycleEnd: sample.cycleEnd }));
      await retry(checkTarget, sleep);
      await api.runtime('tick');
    }
    return { ...result, status: action === 'tick' || scheduled ? 'trigger-delivered' : 'within-budget' };
  }

  const shutdown = state.shutdown;
  result.shutdown = shutdown;
  result.remainingStorage = 'Sprite retained. Storage may continue to accrue charges.';
  result.scheduledTriggersDisabled = true;
  if ((shutdown.completedAt && !publiclyExposed(sprite) && sprite.status !== 'running') ||
      (action !== 'emergency' && shutdown.attempts >= maxRecoveryRuns)) {
    return { ...result, status: shutdown.completedAt && !publiclyExposed(sprite) && sprite.status !== 'running'
      ? 'shutdown-verified' : 'owner-action-required' };
  }

  shutdown.attempts++;
  save(state); // Disable future trigger dispatch before any remote operation.
  const steps = shutdown.steps;
  const failures = {};
  async function step(key, operation, repeat = false) {
    if (steps[key] && !repeat) return;
    try { await operation(); steps[key] = at; save(state); }
    catch (error) { failures[key] = error.message; }
  }

  await step('urlRestricted', async () => {
    await mutate(async current => {
      if (current.url_settings?.auth !== 'sprite') await api.privateUrl();
    });
    sprite = await checkTarget();
    if (publiclyExposed(sprite)) throw problem('Public access remains. Restrict the Sprite and any separate service grants in the Fly dashboard.');
  }, true);
  await step('appMarked', () => mutate(() => api.runtime('shutdown', shutdown.reason)));
  await step('serviceStopped', async () => {
    await mutate(async () => {
      const service = await api.service();
      if (service.name !== config.service) throw problem('The configured GhostMe service could not be verified');
      if (service.state?.status !== 'stopped') await api.stopService();
    });
    if ((await api.service()).state?.status !== 'stopped') throw problem('The GhostMe service did not report a stopped state');
  }, !shutdown.completedAt || sprite.status === 'running');
  await step('sessionsStopped', async () => {
    const sessions = await api.sessions();
    for (const session of sessions.filter(item => item.workdir === config.remoteProjectDir).slice(0, 5)) {
      await mutate(async () => {
        const current = (await api.sessions()).find(item => item.id === session.id && item.workdir === config.remoteProjectDir && item.created === session.created);
        if (current) await api.stopSession(current.id);
      });
    }
    if ((await api.sessions()).length) throw problem('Active sessions remain. Close owner sessions and proxies for this exact Sprite.');
  }, !shutdown.completedAt || sprite.status === 'running');
  if (config.connector?.removeGrant === true) await step('connectorRestricted', async () => {
    const assertConnector = connection => {
      if (connection?.id !== config.connector.id || connection.provider !== 'typesafe' || !connection.access_policy ||
          connection.access_policy.allow_all === true) throw problem('Dedicated TypeSafe connector policy could not be verified. Remove its GhostMe grant in Fly.');
      return connection.access_policy;
    };
    await mutate(async current => {
      const policy = assertConnector(await api.connector());
      if (Object.keys(policy).length === 0) return;
      const freshInventory = await api.inventory();
      if (freshInventory.spriteCount !== 1 || policy.sprite_labels?.length !== 1 ||
          policy.sprite_labels[0] !== config.connector.label || !current.labels?.includes(config.connector.label)) {
        throw problem('The TypeSafe connector is not scoped exclusively to the recorded GhostMe grant');
      }
      await api.removeConnectorGrant();
    });
    if (Object.keys(assertConnector(await api.connector())).length) throw problem('TypeSafe connector deny policy could not be verified');
  });

  result.failures = failures;
  if (Object.keys(failures).length === 0) shutdown.completedAt ??= at;
  else delete shutdown.completedAt;
  save(state);
  sprite = await retry(checkTarget, sleep);
  const status = !shutdown.completedAt ? 'shutdown-incomplete' : sprite.status === 'running' && action === 'verify'
    ? 'shutdown-verification-pending' : 'shutdown-complete';
  return { ...result, runtime: sprite.status, urlPrivate: !publiclyExposed(sprite), status };
}

const stateDir = fileURLToPath(new URL('../.ghostme/lifecycle/', import.meta.url));

function readJson(name, fallback) {
  try { return JSON.parse(readFileSync(join(stateDir, name), 'utf8')); }
  catch (error) { if (error.code === 'ENOENT' && arguments.length > 1) return fallback; throw problem(`Read ${name} in the local lifecycle directory`); }
}

function readBilling() {
  try { return readJson('billing.json'); } catch { return null; }
}

function saveState(state) {
  const temp = join(stateDir, `${randomUUID()}.tmp`);
  writeFileSync(temp, `${JSON.stringify(state)}\n`, { mode: 0o600 });
  renameSync(temp, join(stateDir, 'state.json'));
}

async function main(action) {
  let lock;
  try {
    if (!actions.has(action)) throw problem('Usage: node scripts/lifecycle.mjs preflight|watchdog|shutdown|verify|emergency|tick');
    const config = validateTarget(readJson('target.json'));
    if (action !== 'preflight') {
      mkdirSync(stateDir, { recursive: true, mode: 0o700 });
      lock = new DatabaseSync(join(stateDir, 'lock.sqlite'));
      lock.exec('BEGIN IMMEDIATE');
    }
    const deadline = Date.now() + 240_000;
    const api = management(config, (bin, args, label) => runCommand(bin, args, label, deadline));
    const result = await runLifecycle(action, { config, sample: readBilling(), state: readJson('state.json', {}), api, save: saveState });
    if (action !== 'preflight') appendFileSync(join(stateDir, 'results.ndjson'), `${JSON.stringify(result)}\n`, { mode: 0o600 });
    console.log(JSON.stringify(result));
    if (['owner-action-required', 'shutdown-incomplete', 'shutdown-verification-pending'].includes(result.status)) process.exitCode = 2;
  } catch (error) {
    const result = { at: new Date().toISOString(), action, status: 'owner-action-required', reason: error.message };
    if (lock?.isTransaction) appendFileSync(join(stateDir, 'results.ndjson'), `${JSON.stringify(result)}\n`, { mode: 0o600 });
    console.error(JSON.stringify(result));
    process.exitCode = 2;
  } finally { lock?.close(); }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await main(process.argv[2]);
