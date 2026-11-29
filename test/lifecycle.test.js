import { deepEqual, equal, ok, rejects, throws } from 'node:assert/strict';
import test from 'node:test';
import { assessBilling, management, runLifecycle, validateTarget } from '../scripts/lifecycle.mjs';

const moment = '2026-11-29T02:10:00Z';
const expiration = '2026-12-02T05:05:00Z';
const finalVerification = '2026-12-02T14:00:00Z';
const config = {
  spriteOrg: 'fixture-org', flyOrg: 'personal', spriteName: 'ghostme-fixture', spriteId: 'sprite-abc123',
  service: 'ghostme', remoteProjectDir: '/home/sprite/ghostme', spriteBin: '/bin/sprite', flyBin: '/bin/flyctl',
  allowManagement: true, allowScheduledTick: true, allowPublicDemo: true, baselineSpriteIds: [], baselineFlyApps: {},
  estimate: { cpuCores: 0.5, ramGb: 0.5, storageGb: 2, bandwidthGbPerHour: 0.05,
    bandwidthUsdPerGb: 0.02, otherUsageUsdPerHour: 0, marginUsd: 0.2 }
};
const billing = {
  observedAt: '2026-11-29T02:00:00Z', cycleStart: '2026-11-01T00:00:00Z', cycleEnd: '2026-12-01T00:00:00Z',
  grossUsageUsd: 0.5, remainingAllowanceUsd: 4.5, plan: 'Free'
};

function fixture({ sample = billing, target = config, now = moment, options = {} } = {}) {
  const state = {};
  const mutations = [];
  const observations = [];
  const snapshots = [];
  const backoff = [];
  const sprite = { id: config.spriteId, name: config.spriteName, organization: config.spriteOrg,
    status: 'running', labels: ['project:ghostme', 'ghostme-dedicated'], url_settings: { auth: 'public' } };
  const service = { name: config.service, state: { status: 'running' } };
  const sessions = [ { id: 5, workdir: config.remoteProjectDir, is_active: true, created: moment } ];
  const expectedInventory = { spriteCount: 1, unexpectedSprites: 0, unexpectedFlyApps: 0, unexpectedFlyMachines: 0 };
  const connector = { id: 'conn_abc', provider: 'typesafe', access_policy: { sprite_labels: ['ghostme-dedicated'] } };
  const api = {
    target: async () => { observations.push('identity'); return structuredClone(sprite); },
    inventory: async () => { observations.push('inventory'); return expectedInventory; },
    resourceUsage: async () => { observations.push('usage'); return null; },
    privateUrl: async () => { mutations.push('restrict'); sprite.url_settings.auth = 'sprite'; },
    runtime: async (...args) => { mutations.push(args); },
    service: async () => structuredClone(service),
    stopService: async () => { mutations.push('stop-service'); service.state.status = 'stopped'; sprite.status = 'warm'; },
    sessions: async () => sessions.filter(session => session.is_active),
    stopSession: async id => { mutations.push(['stop-session', id]); sessions.find(session => session.id === id).is_active = false; },
    connector: async () => connector,
    removeConnectorGrant: async () => { mutations.push('remove-connector-grant'); connector.access_policy = {}; }
  };
  Object.assign(api, options);
  const run = (action, overrides = {}) => runLifecycle(action, { config: target, sample, state, api,
    save: current => snapshots.push(structuredClone(current)), now: Date.parse(now), sleep: async ms => backoff.push(ms), ...overrides });
  return { run, api, state, mutations, snapshots, observations, backoff, sprite, service, sessions, connector, expectedInventory };
}

test('coverage includes allowance, gross use, reporting lag, projected workload, and stale or rolled-over data', () => {
  const now = Date.parse(moment);
  const assessment = assessBilling(billing, config, now);
  equal(assessment.reason, null);
  ok(assessment.estimatedGrossUsd > billing.grossUsageUsd + config.estimate.marginUsd);
  equal(assessBilling({ ...billing, grossUsageUsd: 2.9 }, config, now).reason, 'budget-limit');
  equal(assessBilling({ ...billing, remainingAllowanceUsd: 0.01 }, config, now).reason, 'budget-limit');
  equal(assessBilling({ ...billing, plan: 'Pay As You Go' }, config, now).reason, 'billing-plan-changed');
  equal(assessBilling({ ...billing, observedAt: '2026-11-26T02:00:00Z' }, config, now).reason, 'billing-unverified');
  equal(assessBilling({ ...billing, grossUsageUsd: undefined }, config, now).reason, 'billing-unverified');
  equal(assessBilling(billing, config, Date.parse(billing.cycleEnd)).reason, 'billing-unverified');
  const raised = assessBilling({ ...billing, promotionalCreditsUsd: 30 }, { ...config, limitUsd: 15 }, now);
  equal(raised.limitUsd, 15);
  equal(raised.effectiveLimitUsd, 5);
  equal(assessBilling({ ...billing, grossUsageUsd: 2.34, remainingAllowanceUsd: 5 }, { ...config, limitUsd: 15 }, now).effectiveLimitUsd, 5);
  equal(assessBilling({ ...billing, grossUsageUsd: 4.99, remainingAllowanceUsd: 0.01, promotionalCreditsUsd: 30 },
    { ...config, limitUsd: 15 }, now).reason, 'budget-limit');
  equal(assessBilling(billing, { ...config, limitUsd: 15.01 }, now).reason, 'billing-unverified');
});

test('preflight is read-only and healthy watchdog does not wake the Sprite', async () => {
  const first = fixture({ sample: null, target: { ...config, allowManagement: false } });
  equal((await first.run('preflight')).status, 'read-only');
  deepEqual(first.observations, ['identity', 'inventory', 'usage']);
  deepEqual(first.snapshots, []);
  deepEqual(first.mutations, []);

  const healthy = fixture();
  equal((await healthy.run('watchdog')).status, 'within-budget');
  deepEqual(healthy.mutations, []);
  equal(healthy.snapshots[0].target, `${config.spriteOrg}/${config.spriteId}`);
});

test('management refuses approval gaps, replacements, a mismatched organization, and missing labels', async () => {
  throws(() => validateTarget({ ...config, spriteId: '' }), /exact Sprite ID/);
  await rejects(fixture({ target: { ...config, allowManagement: false } }).run('watchdog'), /approval/);
  for (const patch of [{ id: 'sprite-replaced' }, { organization: 'another-org' }, { labels: [] }]) {
    const setup = fixture();
    Object.assign(setup.sprite, patch);
    await rejects(setup.run('emergency'), /Exact approved Sprite identity/);
    deepEqual(setup.mutations, []);
  }
  const setup = fixture();
  setup.state.target = `${config.spriteOrg}/sprite-old`;
  await rejects(setup.run('emergency'), /state pins a different Sprite/);
  deepEqual(setup.observations, []);
});

test('schedule guards and cutoff use real UTC, even when a task wakes late', async () => {
  const setup = fixture();
  equal((await setup.run('shutdown')).status, 'not-due');
  equal((await setup.run('verify', { now: Date.parse(expiration) })).status, 'not-due');
  deepEqual(setup.observations, []);
  equal((await setup.run('shutdown', { now: Date.parse(expiration) + 36_000 })).status, 'shutdown-complete');
  equal(setup.state.shutdown.reason, 'expired');
  deepEqual(setup.mutations, ['restrict', ['shutdown', 'expired'], 'stop-service', ['stop-session', 5]]);
  equal((await setup.run('verify', { now: Date.parse(finalVerification) })).status, 'shutdown-verified');
  equal(setup.mutations.length, 4);
});

test('unsafe billing and changed inventory persist the shutdown latch and skip future trigger dispatch', async () => {
  const setup = fixture({ sample: null });
  const result = await setup.run('watchdog');
  equal(result.status, 'shutdown-complete');
  equal(setup.snapshots.find(state => state.shutdown)?.shutdown.reason, 'billing-unverified');
  equal(result.scheduledTriggersDisabled, true);
  equal((await setup.run('tick', { sample: billing })).status, 'shutdown-verified');
  equal(setup.mutations.length, 4);

  const inventory = fixture();
  inventory.expectedInventory.unexpectedFlyMachines = 1;
  equal((await inventory.run('watchdog')).shutdown.reason, 'inventory-unverified');
  const cutOff = fixture({ sample: { ...billing, grossUsageUsd: 2.99 } });
  equal((await cutOff.run('watchdog')).shutdown.reason, 'budget-limit');
});

test('public access discovered without explicit release approval is restricted and never automatically reopened', async () => {
  const setup = fixture({ target: { ...config, allowPublicDemo: false } });
  const result = await setup.run('watchdog');
  equal(result.shutdown.reason, 'public-access-unapproved');
  equal(result.urlPrivate, true);
  equal(setup.mutations[0], 'restrict');
});

test('transient failures have bounded backoff and permanent failures still stop the scoped service', async () => {
  const setup = fixture();
  const restrict = setup.api.privateUrl;
  let attempts = 0;
  setup.api.privateUrl = async () => {
    if (++attempts < 3) throw Object.assign(new Error('provider busy'), { retryable: true });
    await restrict();
  };
  setup.api.runtime = async () => { throw new Error('marker failed'); };
  const result = await setup.run('emergency');
  equal(result.status, 'shutdown-incomplete');
  equal(result.failures.appMarked, 'marker failed');
  deepEqual(setup.backoff, [250, 1000]);
  deepEqual(setup.mutations, ['restrict', 'stop-service', ['stop-session', 5]]);
  for (let i = 0; i < 3; i++) await setup.run('watchdog');
  equal((await setup.run('watchdog')).status, 'owner-action-required');
  equal(setup.state.shutdown.attempts, 4);
});

test('connector changes are limited to the confirmed dedicated grant and project sessions', async () => {
  const target = { ...config, connector: { id: 'conn_abc', label: 'ghostme-dedicated', removeGrant: true } };
  const setup = fixture({ target });
  setup.sessions.push({ id: 9, workdir: '/home/sprite/unrelated', is_active: true });
  const result = await setup.run('emergency');
  equal(result.status, 'shutdown-incomplete');
  equal(setup.sessions.find(s => s.id === 9).is_active, true);
  deepEqual(setup.connector.access_policy, {});
  equal(setup.mutations.at(-1), 'remove-connector-grant');

  const shared = fixture({ target });
  shared.connector.access_policy.allow_all = true;
  const sharedResult = await shared.run('emergency');
  equal(sharedResult.status, 'shutdown-incomplete');
  ok(sharedResult.failures.connectorRestricted);
  equal(shared.mutations.includes('remove-connector-grant'), false);
});

test('only an authorized due trigger passes a conservative observation and fires once', async () => {
  const blocked = fixture({ target: { ...config, allowScheduledTick: false } });
  equal((await blocked.run('tick')).status, 'trigger-disabled');
  deepEqual(blocked.mutations, []);

  const active = fixture();
  equal((await active.run('tick')).status, 'trigger-delivered');
  deepEqual(active.mutations[1], ['tick']);
  const observation = JSON.parse(active.mutations[0][1]);
  ok(observation.grossUsageUsd > billing.grossUsageUsd);
  equal(observation.cycleEnd, billing.cycleEnd);
});

test('the watchdog wakes a pinned worker only at authorized recurring slots and persists its cap', async () => {
  const target = { ...config, workerWake: { firstAt: moment, everyHours: 6, maxWakes: 2 } };
  const active = fixture({ target });
  const start = Date.parse(moment);
  const sixHours = 21_600_000;
  equal((await active.run('watchdog', { now: start - 1000 })).status, 'within-budget');
  equal((await active.run('watchdog')).status, 'trigger-delivered');
  equal((await active.run('watchdog', { now: start + 7_200_000 })).status, 'within-budget');
  equal((await active.run('watchdog', { now: start + sixHours })).status, 'trigger-delivered');
  equal((await active.run('watchdog', { now: start + 2 * sixHours })).status, 'within-budget');
  equal(active.state.workerWakeIndex, 1);
  equal(active.mutations.filter(value => value[0] === 'tick').length, 2);
});

test('worker wake retries transient identity reads without repeating a delivered runtime operation', async () => {
  const setup = fixture();
  const original = setup.api.target;
  let reads = 0;
  setup.api.target = async () => {
    if ([2, 4].includes(++reads)) throw Object.assign(new Error('Transient metadata timeout'), { retryable: true });
    return original();
  };
  equal((await setup.run('tick')).status, 'trigger-delivered');
  deepEqual(setup.backoff, [250, 250]);
  deepEqual(setup.mutations.map(([operation]) => operation), ['observation', 'tick']);
});

test('supported CLI request adapters keep explicit target scope and strip response bodies from errors', async () => {
  const commands = [];
  const api = management(config, async (_bin, args) => {
    commands.push(args);
    if (args[0] === 'api') return '{"value":"sensitive provider contents"}\n503';
    return '';
  });
  await rejects(api.target(), error => error.retryable === true && !error.message.includes('sensitive'));
  await api.privateUrl();
  await api.runtime('shutdown', 'expired');
  deepEqual(commands[0].slice(0, 5), ['api', '-o', config.spriteOrg, `/v1/sprites/${config.spriteName}`, '--']);
  deepEqual(commands[1], ['config', 'update', '-o', config.spriteOrg, '-s', config.spriteName,
    '--url-auth', 'sprite', '--private-access', 'admins']);
  deepEqual(commands[2].slice(-5), ['--', 'node', 'scripts/runtime-control.mjs', 'shutdown', 'expired']);
});

test('session inventory accepts active-session envelopes and rejects incomplete listings', async () => {
  const session = { id: 42, workdir: config.remoteProjectDir, created: '2026-11-28T00:00:00Z' };
  let payload = { sessions: [session], count: 1 };
  const api = management(config, async () => JSON.stringify(payload) + '\n200');
  deepEqual(await api.sessions(), [session]);
  payload = { sessions: [], count: 0 };
  deepEqual(await api.sessions(), []);
  payload = [{ ...session, is_active: true }, { id: 43, is_active: false }];
  deepEqual(await api.sessions(), [{ ...session, is_active: true }]);
  payload = { sessions: [], count: 1 };
  await rejects(api.sessions(), /inventory is incomplete/);
  payload = { sessions: [], count: 0, error: 'session manager unavailable' };
  await rejects(api.sessions(), /inventory is incomplete/);
});
