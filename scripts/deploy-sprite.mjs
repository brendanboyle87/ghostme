import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { assessBilling, management, validateTarget, verifySprite } from './lifecycle.mjs';
import { emailAddress } from '../src/agentmail.js';
import { defaultFlyUsageLimit, deploymentExpiration } from '../src/guard.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const local = join(root, '.ghostme', 'lifecycle');
const runtime = '/home/sprite/ghostme-runtime';
const service = 'ghostme';
const port = 8080;
const projectLabel = 'project:ghostme';
const files = Object.freeze([
  'package.json', 'package-lock.json',
  'public/app.js', 'public/views.js', 'public/index.html', 'public/styles.css',
  'scripts/runtime-control.mjs',
  'src/agentmail.js', 'src/live.js', 'src/one-click.js', 'src/research.js', 'src/agent.js', 'src/cases.js', 'src/classifier.js', 'src/companies.js', 'src/email.js',
  'src/gmail.js', 'src/gmail-owner.js', 'src/guard.js', 'src/server.js', 'src/sprite-hold.js', 'src/store.js', 'src/worker.js'
]);
const actions = new Set(['package', 'preflight', 'create', 'install', 'verify']);
const sdkVersion = '0.7.0';
const connectorPattern = /^https:\/\/api\.sprites\.dev\/v1\/gateway\/typesafe\/[A-Za-z0-9_-]{1,128}$/;

function execute(bin, args, label, { deadline = Infinity, cwd, env } = {}) {
  const available = deadline - Date.now();
  if (available <= 0) throw new Error('Deployment command window expired');
  try {
    return execFileSync(bin, args, { encoding: 'utf8', timeout: Math.min(available, 150_000),
      killSignal: 'SIGKILL', maxBuffer: 1_048_576, cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (error) {
    const transient = error.code === 'ETIMEDOUT' || [6, 7, 28, 35, 52, 55, 56].includes(error.status);
    const reason = error.code === 'ETIMEDOUT' ? 'timed out' : Number.isSafeInteger(error.status) ? `failed (exit ${error.status})` : 'failed';
    throw Object.assign(new Error(`${label} ${reason}. Review the documented command and authenticated Sprite status.`), { transient });
  }
}

export function createArchive(directory, destination) {
  const hash = createHash('sha256');
  for (const relative of files) {
    const filename = join(directory, relative);
    if (!lstatSync(filename).isFile() || (relative.includes('/') && !lstatSync(join(directory, relative.split('/')[0])).isDirectory())) {
      throw new Error(`Package source ${relative} must be a regular file below a real directory`);
    }
    const payload = readFileSync(filename);
    hash.update(`${relative}\0${payload.length}\0`).update(payload);
  }
  const manifest = JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'));
  const lock = JSON.parse(readFileSync(join(directory, 'package-lock.json'), 'utf8'));
  const sdk = lock.packages?.['node_modules/@typesafe-ai/sdk'];
  if (manifest.dependencies?.['@typesafe-ai/sdk'] !== sdkVersion || sdk?.version !== sdkVersion ||
      !sdk.integrity?.startsWith('sha512-') || sdk.resolved !== `https://registry.npmjs.org/@typesafe-ai/sdk/-/sdk-${sdkVersion}.tgz`) {
    throw new Error('The package and lockfile must pin the official TypeSafe SDK at 0.7.0');
  }
  execute('tar', ['-czf', destination, '-C', directory, ...files], 'Build package',
    { env: { ...process.env, COPYFILE_DISABLE: '1' } });
  const archived = execute('tar', ['-tzf', destination], 'Inspect package').trim().split('\n');
  if (archived.length !== files.length || !archived.every((name, index) => name === files[index])) {
    throw new Error('The package contains unexpected files');
  }
  return { count: files.length, sourceSha256: hash.digest('hex'), archiveSha256: createHash('sha256').update(readFileSync(destination)).digest('hex') };
}

function readJson(name, fallback) {
  try { return JSON.parse(readFileSync(join(local, name), 'utf8')); }
  catch (error) { if (error.code === 'ENOENT' && arguments.length > 1) return fallback; throw new Error(`Load the local ${name} deployment record`); }
}

function saveRecord(name, data) {
  const stage = join(local, `${randomUUID()}.tmp`);
  writeFileSync(stage, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
  renameSync(stage, join(local, name));
}

function readPassword() {
  const file = join(local, 'deploy-password');
  const info = lstatSync(file);
  if (!info.isFile() || (info.mode & 0o077) !== 0 || info.size > 129) throw new Error('Use a mode 0600 deploy-password file');
  const password = readFileSync(file, 'utf8').trim();
  if (!/^[A-Za-z0-9_-]{24,128}$/.test(password)) throw new Error('Use a 24–128 character base64url deployment password');
  return password;
}

function currentApproval(approval, target, now) {
  const when = Date.parse(approval?.approvedAt);
  return approval?.privateProvisioningApproved === true && approval?.billingRiskAccepted === true &&
    approval.spriteOrg === target.spriteOrg && approval.flyOrg === target.flyOrg && approval.spriteName === target.spriteName &&
    approval.limitUsd === (target.limitUsd ?? defaultFlyUsageLimit) && Number.isFinite(when) && when <= now;
}

export function assertDeploymentBudget({ target, approval, observation, state, now = Date.now() }) {
  if (now >= Date.parse(deploymentExpiration) || state.shutdown) throw new Error('The approved deployment window is closed');
  if (!currentApproval(approval, target, now)) throw new Error('Private deployment approval and accepted billing risk are required for this exact scope');
  const budget = assessBilling(observation, target, now);
  if (budget.reason) throw new Error(`Private deployment blocked by ${budget.reason}`);
  return budget;
}

function configuredTarget() {
  const target = readJson('target.json');
  validateTarget({ ...target, spriteId: target.spriteId ?? 'pending-id' });
  if (target.service !== service || target.remoteProjectDir !== '/home/sprite/ghostme') {
    throw new Error('Deployment requires the GhostMe service and project directory /home/sprite/ghostme');
  }
  return target;
}

function checkInventory(inventory) {
  if (inventory.unexpectedSprites || inventory.unexpectedFlyApps || inventory.unexpectedFlyMachines) {
    throw new Error('Provider inventory changed since approval. Review the approved baseline before proceeding.');
  }
}

function originFor(sprite) {
  const origin = new URL(sprite.url);
  if (origin.origin !== sprite.url.replace(/\/$/, '') || origin.protocol !== 'https:' || origin.port || !origin.hostname.endsWith('.sprites.app')) {
    throw new Error('The authenticated Sprite response did not supply a valid hosted origin');
  }
  return origin.origin;
}

function assurePrivate(sprite) {
  if (sprite.url_settings?.auth !== 'sprite' || Object.values(sprite.services ?? {}).some(item => item.exposure === 'public')) {
    throw new Error('The Sprite metadata did not confirm private URL and service access');
  }
  return originFor(sprite);
}

function scopeTo(target) {
  return ['-o', target.spriteOrg, '-s', target.spriteName];
}

async function signedAccessCheck(appOrigin, request = fetch) {
  for (const path of ['/', '/api/status']) {
    const response = await request(new URL(path, appOrigin), { redirect: 'manual', signal: AbortSignal.timeout(12_000) });
    await response.body?.cancel();
    if (response.status === 401 || response.status === 403) continue;
    const location = response.headers.get('location');
    const destination = location ? new URL(location, appOrigin) : null;
    const flySignIn = destination && destination.protocol === 'https:' && destination.hostname === 'fly.io' &&
      /(?:^|\/)(?:sign-in|login|oauth)(?:\/|$)/.test(destination.pathname);
    if (!(response.status >= 300 && response.status < 400 && flySignIn)) throw new Error('Anonymous requests were not denied');
  }
}

const installScript = `set -eu
umask 077
test "$HOME" = /home/sprite
test ! -L "$1" && test ! -L "$2" && test ! -e "$2/shutdown.json"
test "$(sha256sum "$3/archive.tgz" | cut -d ' ' -f 1)" = "$4"
if test -e "$1"; then
  test -d "$1" && test "$(cat "$1/.ghostme-release.sha256")" = "$5"
else
  mkdir "$3/app"
  tar -xzf "$3/archive.tgz" -C "$3/app"
  cd "$3/app"
  npm ci --omit=dev --ignore-scripts --no-audit --no-fund --fetch-retries=0 --fetch-timeout=25000
  node -e 'if (require("./node_modules/@typesafe-ai/sdk/package.json").version !== "0.7.0") process.exit(1)'
  printf '%s\n' "$5" > .ghostme-release.sha256
  mv "$3/app" "$1"
fi
chmod 600 "$3/ghostme.env"
mv "$3/ghostme.env" "$2/ghostme.env"
rm "$3/archive.tgz"
rmdir "$3"`;

const appCheck = `const authorization = 'Basic ' + Buffer.from('ghostme:' + process.env.GHOSTME_PASSWORD).toString('base64');
const url = 'http://127.0.0.1:8080/api/status';
const unauth = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(5000) });
const auth = await fetch(url, { headers: { authorization }, redirect: 'error', signal: AbortSignal.timeout(5000) });
if (unauth.status !== 401 || !auth.ok) process.exit(1);
const { gate } = await auth.json();
if (gate?.state !== 'active') process.exit(1);
console.log(JSON.stringify({ ownerAccess: auth.status, unauthenticatedAccess: unauth.status, gate: gate?.state }));`;

const modelCheck = `const url = process.env.GHOSTME_TYPESAFE_ENDPOINT + '/v1/models';
const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(8000) });
if (!response.ok) process.exit(1);
const payload = await response.json();
if (!payload || typeof payload !== 'object') process.exit(1);`;

function runtimeEnvironment({ password, endpoint, appOrigin, limit, approval }) {
  return ['GHOSTME_SPRITE=1', 'GHOSTME_PUBLIC_DEMO=0', `PORT=${port}`, `GHOSTME_RUNTIME_DIR=${runtime}`,
    `GHOSTME_ORIGIN=${appOrigin}`, `DEPLOYMENT_EXPIRES_AT=${deploymentExpiration}`, `FLY_ESTIMATED_USAGE_LIMIT_USD=${limit}`,
    `GHOSTME_TYPESAFE_ENDPOINT=${endpoint}`, `GHOSTME_PASSWORD=${password}`,
    ...(approval.agentMailEndpoint ? [
      `GHOSTME_AGENTMAIL_ENDPOINT=${approval.agentMailEndpoint}`, `GHOSTME_AGENTMAIL_USER_INBOX=${approval.agentMailUserInbox}`,
      `GHOSTME_AGENTMAIL_BUSINESS_INBOX=${approval.agentMailBusinessInbox}`,
      ...(approval.agentMailAutoUnsubscribeInbox ? [`GHOSTME_AGENTMAIL_AUTO_UNSUBSCRIBE_INBOX=${approval.agentMailAutoUnsubscribeInbox}`] : [])
    ] : []), ''].join('\n');
}

export async function runDeployment(action, { target, approval, observation, state, receipt, api, call, record, temporary, now, request = fetch }) {
  async function read(operation) {
    for (let attempt = 0; ; attempt++) {
      try { return await operation(); }
      catch (error) {
        if (attempt >= 2 || (!error.transient && error.status !== 429 && !(error.status >= 500))) throw error;
        await delay(500 * (attempt + 1));
      }
    }
  }
  const pinned = () => read(() => api.target()).then(sprite => verifySprite(target, sprite));
  const config = target;
  const inventory = await read(() => api.inventory());
  if (action === 'preflight') {
    const sprite = config.spriteId ? await pinned() : null;
    return { status: 'read-only', inventory, billing: assessBilling(observation, config, now),
      private: sprite ? Boolean(assurePrivate(sprite)) : null, targetPinned: Boolean(sprite) };
  }
  if (action === 'verify') {
    if (!config.spriteId) throw new Error('Bind the exact approved Sprite before verification');
    const sprite = await pinned();
    const appOrigin = assurePrivate(sprite);
    const observedService = await read(() => api.service());
    await signedAccessCheck(appOrigin, request);
    return { status: 'private-access-verified', id: sprite.id, inventory,
      serviceRunning: observedService.name === service && observedService.http_port === port && observedService.state?.status === 'running' };
  }

  checkInventory(inventory);
  const budget = assertDeploymentBudget({ target, approval, observation, state, now });
  if (state.target && state.target !== `${target.spriteOrg}/${target.spriteId}`) throw new Error('The lifecycle state pins a different Sprite');
  const cli = (args, label) => call(config.spriteBin, args, label);
  if (action === 'create') {
    if (config.spriteId) {
      const sprite = await pinned();
      assurePrivate(sprite);
      return { status: 'already-pinned', id: sprite.id };
    }
    if (receipt || (await api.catalog()).some(item => item.name === config.spriteName)) {
      throw new Error('A previous create attempt or matching name exists. Inspect Fly and record the approved immutable ID before continuing.');
    }
    record('deploy-create.json', { org: config.spriteOrg, name: config.spriteName, attemptedAt: new Date(now).toISOString() });
    await cli(['create', '-o', config.spriteOrg, '--skip-console', '--label', projectLabel, config.spriteName], 'Approved Sprite creation');
    const observedSprite = await api.target();
    target.spriteId = observedSprite.id;
    validateTarget(target);
    verifySprite(target, observedSprite);
    record('target.json', target);
    await pinned();
    await api.privateUrl();
    assurePrivate(await pinned());
    return { status: 'created-private', id: config.spriteId };
  }
  if (action !== 'install' || !config.spriteId) throw new Error('An exact approved Sprite ID is required to install');
  if (approval.typeSafeApproved !== true || !connectorPattern.test(approval.typeSafeEndpoint ?? '')) {
    throw new Error('Approve TypeSafe usage and record the official Sprite gateway base URL before installing');
  }
  if (approval.agentMailEndpoint && (!/^https:\/\/api\.sprites\.dev\/v1\/gateway\/agentmail\/[\w-]{1,128}$/.test(approval.agentMailEndpoint) ||
      !approval.agentMailUserInbox || !approval.agentMailBusinessInbox ||
      emailAddress(approval.agentMailUserInbox) !== approval.agentMailUserInbox ||
      emailAddress(approval.agentMailBusinessInbox) !== approval.agentMailBusinessInbox ||
      approval.agentMailUserInbox === approval.agentMailBusinessInbox)) {
    throw new Error('Configure the AgentMail gateway and two verified, distinct inboxes before installing');
  }
  if (Object.hasOwn(approval, 'agentMailAutoUnsubscribeInbox') &&
      (!approval.agentMailEndpoint || approval.agentMailAutoUnsubscribeInbox !== approval.agentMailUserInbox)) {
    throw new Error('Automatic unsubscribe approval must match the private AgentMail user inbox');
  }
  try {
    await read(() => api.service());
    throw new Error('The service already exists. Verify it with the read-only command before attempting further changes.');
  } catch (error) { if (error.status !== 404) throw error; }

  const localArchive = join(temporary, 'archive.tgz');
  const localConfig = join(temporary, 'ghostme.env');
  const packageInfo = createArchive(root, localArchive);
  const password = readPassword();
  const before = await pinned();
  const appOrigin = assurePrivate(before);
  await signedAccessCheck(appOrigin, request);
  writeFileSync(localConfig, runtimeEnvironment({ password, appOrigin, endpoint: approval.typeSafeEndpoint,
    limit: budget.limitUsd, approval }), { mode: 0o600, flag: 'wx' });

  const stage = `${runtime}/deploy-${randomUUID()}`;
  const remote = async (args, label, directory) => {
    await pinned();
    return cli(['exec', ...scopeTo(config), '--no-port-forward', '--no-stdin', ...(directory ? ['--dir', directory] : []), '--', ...args], label);
  };
  await remote(['sh', '-c', 'set -eu; umask 077; test "$HOME" = /home/sprite; test ! -L "$1"; test ! -e "$1/shutdown.json"; mkdir -p "$1"; chmod 700 "$1"; mkdir "$2"',
    'sh', runtime, stage], 'Prepare owner-only staging directory');
  await pinned();
  await cli(['file', 'push', '-p', ...scopeTo(config), localArchive, `${stage}/archive.tgz`], 'Upload the allowlisted package');
  await pinned();
  await cli(['file', 'push', '-p', ...scopeTo(config), localConfig, `${stage}/ghostme.env`], 'Upload the owner-only environment');
  await remote(['sh', '-c', installScript, 'sh', config.remoteProjectDir, runtime, stage,
    packageInfo.archiveSha256, packageInfo.sourceSha256], 'Install lockfile production dependencies');
  const nodePath = (await remote(['sh', '-c', 'command -v node'], 'Identify Sprite Node executable')).trim();
  if (!/^\/[A-Za-z0-9_/.\-]+$/.test(nodePath)) throw new Error('The Sprite Node executable path could not be verified');
  const envArg = `--env-file=${runtime}/ghostme.env`;
  await remote([nodePath, '-e', 'const [a,b]=process.versions.node.split(".").map(Number); if(a<22 || a===22 && b<16) process.exit(1)'], 'Verify Node.js version');
  await remote([nodePath, envArg, '--input-type=module', '-e', modelCheck], 'Verify token-free TypeSafe connector access');
  const { observedAt, grossUsageUsd, remainingAllowanceUsd, plan, cycleEnd } = observation;
  await remote([nodePath, envArg, 'scripts/runtime-control.mjs', 'observation', JSON.stringify({ observedAt, grossUsageUsd,
    remainingAllowanceUsd, plan, cycleEnd })], 'Store approved observation before startup', config.remoteProjectDir);
  assertDeploymentBudget({ target, approval, observation, state, now: Date.now() });
  assurePrivate(await pinned());

  try {
    await api.createService({ cmd: nodePath, args: [envArg, 'src/server.js'], needs: [], dir: config.remoteProjectDir, http_port: port });
    let healthy = false;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await remote([nodePath, envArg, '--input-type=module', '-e', appCheck], 'Verify owner-only app access');
        healthy = true;
        break;
      } catch { if (attempt < 2) await delay(1_000 + attempt * 1_000); }
    }
    if (!healthy) throw new Error('Owner-only application verification failed after three attempts');
    assurePrivate(await pinned());
    await signedAccessCheck(appOrigin, request);
  } catch (error) {
    // A timed-out create may have registered the service. Inspect before stopping it.
    try {
      await pinned();
      const observedService = await read(() => api.service());
      if (observedService.name !== service || observedService.http_port !== port || observedService.cmd !== nodePath ||
          JSON.stringify(observedService.args) !== JSON.stringify([envArg, 'src/server.js'])) {
        throw new Error('Service identity differs');
      }
      if (observedService.state?.status !== 'stopped') await api.stopService();
    } catch (stopError) {
      if (stopError.status !== 404) throw new Error(`${error.message} The startup rollback could not be verified. Run the approved emergency procedure.`);
    }
    throw error;
  }
  record('deploy-result.json', { id: config.spriteId, sourceSha256: packageInfo.sourceSha256, at: new Date().toISOString(), private: true });
  return { status: 'installed-private', id: config.spriteId, sourceSha256: packageInfo.sourceSha256, connectorModelsChecked: true };
}

async function main(action) {
  let temporary;
  let lock;
  try {
    if (!actions.has(action)) throw new Error('Usage: node scripts/deploy-sprite.mjs package|preflight|create|install|verify');
    if (action === 'package') {
      mkdirSync(local, { recursive: true, mode: 0o700 });
      temporary = mkdtempSync(join(tmpdir(), 'ghostme-pack-'));
      const archive = join(temporary, 'ghostme-app.tgz');
      const info = createArchive(root, archive);
      const destination = join(local, 'ghostme-app.tgz');
      writeFileSync(destination, readFileSync(archive), { mode: 0o600 });
      console.log(JSON.stringify({ status: 'packaged-locally', ...info }));
      return;
    }
    const target = configuredTarget();
    if (action === 'create' || action === 'install') {
      lock = new DatabaseSync(join(local, 'lock.sqlite'));
      lock.exec('BEGIN IMMEDIATE');
    }
    if (action === 'install') temporary = mkdtempSync(join(tmpdir(), 'ghostme-deploy-'));
    const deadline = Date.now() + 240_000;
    const call = (bin, args, label) => execute(bin, args, label, { deadline });
    const result = await runDeployment(action, { target, approval: readJson('deploy-approval.json', null),
      observation: readJson('billing.json', null), state: readJson('state.json', {}), receipt: readJson('deploy-create.json', null),
      api: management(target, call), call, record: saveRecord, temporary, now: Date.now() });
    console.log(JSON.stringify(result));
  } catch (error) {
    console.error(`GhostMe deployment: ${error.message}`);
    process.exitCode = 1;
  } finally {
    lock?.close();
    if (temporary) rmSync(temporary, { recursive: true, force: true });
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await main(process.argv[2]);
