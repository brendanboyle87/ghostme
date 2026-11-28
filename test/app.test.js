import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { get } from 'node:http';
import { openGuard } from '../src/guard.js';
import { readConfig, startApp } from '../src/server.js';

const initialTime = Date.parse('2026-11-28T03:00:00Z');
const expiration = '2026-12-02T05:05:00Z';

function harness(t) {
  const directory = mkdtempSync(join(tmpdir(), 'ghostme-app-'));
  t.after(() => rmSync(directory, { force: true, recursive: true }));
  let time = initialTime;
  return { directory, now: () => time, setTime: value => { time = value; } };
}

function client(app) {
  const origin = `http://127.0.0.1:${app.server.address().port}`;
  return async (path, { json, cookie, headers } = {}) => {
    const response = await fetch(origin + path, {
      method: json === undefined ? 'GET' : 'POST',
      headers: {
        ...(json === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(cookie ? { Cookie: cookie } : {}),
        ...headers
      },
      body: json === undefined ? undefined : JSON.stringify(json)
    });
    return [response.status, await response.json(), response.headers.get('set-cookie')?.split(';')[0]];
  };
}

test('approved standing mission runs the actual synthetic company request and remembers feedback across restart', async t => {
  const h = harness(t);
  const config = readConfig({ PORT: '0', GHOSTME_DATA_DIR: h.directory });
  let app = await startApp({ config, now: h.now });
  t.after(() => app.close());
  let request = client(app);
  assert.equal((await request('/api/status'))[1].activated, false);
  assert.equal((await request('/api/activate', { json: {} }))[0], 400);

  const [code, , cookie] = await request('/api/activate', { json: { authorize: true } });
  assert.equal(code, 202);
  await app.agent.tick();
  h.setTime(initialTime + 101);
  await app.agent.tick();
  const snapshot = (await request('/api/status', { cookie }))[1];
  assert.ok(snapshot.mailCount >= 3000 && snapshot.mailCount <= 5000);
  assert.ok(snapshot.protectedCount > 0);
  assert.ok(snapshot.totals.complete > 0);
  assert.ok(snapshot.totals.kept > 0);
  assert.ok(snapshot.totals.review > 0);
  assert.ok(snapshot.totals.complete >= 4 * snapshot.totals.review);
  assert.equal(snapshot.bodiesAccessed, 0);
  assert.ok(snapshot.profiles.some(profile => profile.name === 'The Daily Byte' && profile.preference === 'keep'));
  assert.ok(snapshot.actions.some(action => action.label === 'Peak Outfitters' && action.status === 'complete'));
  assert.ok(snapshot.actions.some(action => action.label === 'Suspicious Sender' && action.status === 'review' && !action.eligible));
  assert.ok(snapshot.profiles.some(profile => profile.name === 'Studio Notes' && profile.status === 'manual'));
  assert.equal(snapshot.actions.some(action => action.label === 'Studio Notes' && action.status === 'review'), false);
  const unsafe = snapshot.actions.find(action => action.label === 'Suspicious Sender' && action.status === 'review');
  assert.equal(unsafe.reviewKind, 'safety');
  assert.equal((await request('/api/review', { cookie, json: { id: unsafe.id, allow: true } }))[0], 409);
  assert.equal((await request('/api/preferences', { cookie, json: { kind: 'category', value: 'retail', preference: 'keep' } }))[0], 200);

  await app.close();
  app = await startApp({ config, now: h.now });
  request = client(app);
  const restarted = (await request('/api/status', { cookie }))[1];
  assert.equal(restarted.totals.complete, snapshot.totals.complete);
  assert.equal(restarted.categoryRules.retail, 'keep');

  // No browser attaches or asks for work. A real due time passes and the worker handles it.
  h.setTime(initialTime + 125_000);
  await app.agent.tick();
  const next = (await request('/api/status', { cookie }))[1];
  assert.equal(next.day, 1);
  assert.ok(next.mailCount > snapshot.mailCount);
  assert.equal(next.totals.complete, snapshot.totals.complete);
  assert.ok(next.events.some(event => event.kind === 'preference'));
});

test('session isolation, CSRF and durable quotas are checked on the public demo pathways', async t => {
  const h = harness(t);
  const app = await startApp({
    config: readConfig({ PORT: '0', GHOSTME_DATA_DIR: h.directory }), now: h.now
  });
  t.after(() => app.close());
  const request = client(app);
  const [, , alice] = await request('/api/activate', { json: { authorize: true } });
  await app.agent.tick();
  const [, , bob] = await request('/api/activate', { json: { authorize: true } });
  await app.agent.tick();
  assert.notEqual(alice, bob);
  assert.equal((await request('/api/preferences', {
    cookie: alice, json: { autonomous: false }, headers: { Origin: 'https://other.invalid' }
  }))[0], 403);
  assert.equal((await request('/api/preferences', { cookie: alice, json: {
    kind: 'domain', value: 'dailysynthetic.example', enabled: true
  } }))[0], 200);
  assert.equal((await request('/api/status', { cookie: bob }))[1].keep.length, 0);
  assert.equal((await request('/api/status', { cookie: alice }))[1].keep[0].value, 'dailysynthetic.example');
  assert.equal((await request('/api/timeline', { cookie: alice, json: { days: 31 } }))[0], 400);
  assert.equal((await request('/api/timeline', { cookie: alice, json: { days: 30 } }))[0], 202);
  await app.agent.tick();
  assert.equal((await request('/api/status', { cookie: alice }))[1].day, 30);
  assert.equal((await request('/api/status', { cookie: bob }))[1].day, 0);
  for (let index = 0; index < 2; index++) {
    assert.equal((await request('/api/reset', { cookie: alice, json: { confirm: true } }))[0], 202);
    await app.agent.tick();
  }
  assert.equal((await request('/api/reset', { cookie: alice, json: { confirm: true } }))[0], 429);
  assert.equal((await request('/api/status', { cookie: alice }))[1].keep.length, 0);
});

test('a category decision resolves verified opt-outs together and leaves unsafe instructions blocked', async t => {
  const h = harness(t);
  const app = await startApp({ config: readConfig({ PORT: '0', GHOSTME_DATA_DIR: h.directory }), now: h.now });
  t.after(() => app.close());
  const request = client(app);
  const [, , cookie] = await request('/api/activate', { json: { authorize: true } });
  await app.agent.tick();
  h.setTime(initialTime + 101);
  await app.agent.tick();
  const initial = (await request('/api/status', { cookie }))[1];
  assert.ok(initial.actions.some(action => action.label === 'Tabletop Town' && action.reviewKind === 'preference'));
  assert.equal((await request('/api/preferences', { cookie, json: {
    kind: 'category', value: 'social', preference: 'remove'
  } }))[0], 200);
  await app.agent.tick();
  const updated = (await request('/api/status', { cookie }))[1];
  assert.ok(updated.totals.complete > initial.totals.complete);
  assert.ok(updated.actions.some(action => action.label === 'Tabletop Town' && action.status === 'complete'));
  assert.ok(updated.actions.some(action => action.label === 'Suspicious Sender' && action.reviewKind === 'safety' && !action.eligible));
});

test('configured private app rejects unauthenticated entry and stops all mutation at real UTC expiration', async t => {
  const h = harness(t);
  const password = 'z'.repeat(30);
  const config = readConfig({
    PORT: '0', GHOSTME_DATA_DIR: h.directory, GHOSTME_PASSWORD: password, DEPLOYMENT_EXPIRES_AT: expiration
  });
  const app = await startApp({ config, now: h.now });
  t.after(() => app.close());
  const request = client(app);
  assert.equal((await request('/api/status'))[0], 401);
  const headers = { Authorization: `Basic ${Buffer.from(`ghostme:${password}`).toString('base64')}` };
  const [activeStatus, activeState] = await request('/api/status', { headers });
  assert.equal(activeStatus, 200);
  assert.deepEqual(activeState.gate, { state: 'active' });
  h.setTime(Date.parse(expiration));
  const [status, state] = await request('/api/status', { headers });
  assert.equal(status, 410);
  assert.equal(state.gate.state, 'expired');
  assert.equal((await request('/api/activate', { json: { authorize: true }, headers }))[0], 410);
});

test('configured Gmail stays owner-only when the synthetic hostname is public', async t => {
  const h = harness(t);
  const password = 'p'.repeat(28);
  const config = readConfig({
    PORT: '0', GHOSTME_DATA_DIR: h.directory, GHOSTME_PASSWORD: password,
    GHOSTME_SPRITE: '1', GHOSTME_PUBLIC_DEMO: '1', GHOSTME_ORIGIN: 'https://ghostme.example',
    GHOSTME_RUNTIME_DIR: h.directory, DEPLOYMENT_EXPIRES_AT: expiration
  });
  writeFileSync(join(h.directory, 'billing.json'), JSON.stringify({
    observedAt: new Date(h.now()).toISOString(), cycleEnd: '2026-12-01T00:00:00Z',
    grossUsageUsd: 0, remainingAllowanceUsd: 5, plan: 'Free'
  }));
  const app = await startApp({ config, now: h.now, hold: {}, ownerEnv: {
    GHOSTME_GMAIL_CLIENT_ID: 'fixture.apps.googleusercontent.com', GHOSTME_GMAIL_CLIENT_SECRET: 'test-secret',
    GHOSTME_GMAIL_REDIRECT_URI: 'http://localhost:3000/api/auth/google/callback',
    GHOSTME_GMAIL_ACCOUNT: 'codexghostmefixture20261128@gmail.com', GHOSTME_GMAIL_VAULT_KEY: 'a'.repeat(64)
  } });
  t.after(() => app.close());
  const request = client(app);
  const authorization = `Basic ${Buffer.from(`ghostme:${password}`).toString('base64')}`;
  const hostedStatus = path => new Promise((resolve, reject) => {
    const req = get({ hostname: '127.0.0.1', port: app.server.address().port, path,
      headers: { Host: 'ghostme.example', Authorization: authorization } }, response => {
      response.resume();
      resolve(response.statusCode);
    });
    req.on('error', reject);
  });
  assert.equal(await hostedStatus('/api/status'), 200);
  assert.equal(await hostedStatus('/api/owner/gmail/status'), 404);
  assert.equal(await hostedStatus('/api/owner/diagnostics'), 404);
  assert.equal((await request('/api/owner/diagnostics'))[0], 404);
  const [diagnosticStatus, diagnostics] = await request('/api/owner/diagnostics', { headers: { Authorization: authorization } });
  assert.equal(diagnosticStatus, 200);
  assert.equal(diagnostics.guard.state, 'active');
  assert.equal(diagnostics.guard.fly.limit, 3);
  assert.equal((await request('/api/owner/gmail/status'))[0], 401);
  assert.equal((await request('/api/owner/gmail/status', { headers: { Authorization: authorization } }))[0], 200);
  assert.equal((await request('/api/owner/gmail/connect', { json: { confirm: true },
    headers: { Authorization: authorization, Origin: 'https://other.invalid' } }))[0], 403);
});

test('global quota and billing breaker latch across restart and billing rollover', t => {
  const h = harness(t);
  const file = join(h.directory, 'global.sqlite');
  let guard = openGuard(file, { now: h.now });
  for (let index = 0; index < 16; index++) {
    const id = guard.openVisit();
    for (let request = 0; request < 96; request++) assert.equal(guard.reserve(id, { requests: 1 }), true);
  }
  assert.equal(guard.reserve(guard.openVisit(), { requests: 1 }), false);
  assert.equal(guard.snapshot().state, 'budget-paused');
  guard.close();

  guard = openGuard(join(h.directory, 'requests.sqlite'), { now: h.now });
  const id = guard.openVisit();
  for (let index = 0; index < 40; index++) assert.equal(guard.allowPublicRequest(id), true);
  assert.equal(guard.allowPublicRequest(id), false);
  guard.close();
  guard = openGuard(join(h.directory, 'requests.sqlite'), { now: h.now });
  assert.equal(guard.allowPublicRequest(id), false);
  h.setTime(initialTime + 60_000);
  assert.equal(guard.allowPublicRequest(id), true);
  guard.close();
  guard = openGuard(file, { now: h.now });
  assert.equal(guard.openVisit(), null);
  guard.close();

  const flyFile = join(h.directory, 'fly.sqlite');
  const obs = { observedAt: new Date(h.now()).toISOString(), cycleEnd: '2026-12-01T00:00:00Z',
    grossUsageUsd: 2.9, remainingAllowanceUsd: 2.1, plan: 'Free' };
  writeFileSync(join(h.directory, 'billing.json'), JSON.stringify(obs));
  guard = openGuard(flyFile, { now: h.now, runtimeDir: h.directory, expiresAt: Date.parse(expiration) });
  assert.equal(guard.openVisit(), null);
  assert.match(guard.stopped(), /cutoff/);
  guard.close();
  h.setTime(Date.parse('2026-12-01T01:00:00Z'));
  writeFileSync(join(h.directory, 'billing.json'), JSON.stringify({
    ...obs, observedAt: new Date(h.now()).toISOString(), cycleEnd: '2027-01-01T00:00:00Z', grossUsageUsd: 0
  }));
  guard = openGuard(flyFile, { now: h.now, runtimeDir: h.directory, expiresAt: Date.parse(expiration) });
  assert.match(guard.stopped(), /cutoff/);
  guard.close();
});

test('the durable worker lease prevents overlapping processing across connections', t => {
  const h = harness(t);
  const filename = join(h.directory, 'lease.sqlite');
  const first = openGuard(filename, { now: h.now });
  const second = openGuard(filename, { now: h.now });
  t.after(() => { first.close(); second.close(); });
  const id = first.openVisit();
  const job = first.due();
  const lease = first.startJob(id);
  assert.ok(lease);
  assert.equal(second.startJob(id), null);
  first.finishJob(lease, job);
  assert.ok(second.startJob(id));
});

test('automatic playback persists its two pause controls and respects the real expiry', t => {
  const h = harness(t);
  const filename = join(h.directory, 'playback.sqlite');
  const expiresAt = initialTime + 120_000;
  let guard = openGuard(filename, { now: h.now, expiresAt });
  t.after(() => guard.close());
  const id = guard.openVisit({ playback: true });
  guard.finishJob(guard.startJob(id), guard.due());
  assert.equal(guard.playback(id).nextAt, initialTime + 25_000);
  assert.equal(guard.changePlayback(id, 'pause'), true);
  h.setTime(initialTime + 30_000);
  assert.equal(guard.due(), undefined);
  guard.makeDue(id);
  const manuallyQueued = guard.due();
  assert.equal(manuallyQueued.day, 0);
  guard.finishJob(guard.startJob(id), manuallyQueued);
  assert.equal(guard.changePlayback(id, 'resume'), true);
  guard.finishJob(guard.startJob(id), guard.due());
  assert.equal(guard.changeAgentPause(id, true), true);
  guard.close();
  guard = openGuard(filename, { now: h.now, expiresAt });
  h.setTime(initialTime + 70_000);
  assert.equal(guard.due(), undefined);
  assert.equal(guard.advance(id, 7), false);
  assert.equal(guard.changeAgentPause(id, false), true);
  h.setTime(initialTime + 95_000);
  const next = guard.due();
  assert.equal(next.day, 1);
  guard.finishJob(guard.startJob(id), next);
  h.setTime(expiresAt);
  assert.equal(guard.due(), null);
  assert.equal(guard.openVisit({ playback: true }), null);
  assert.equal(guard.changePlayback(id, 'pause'), false);
  assert.equal(guard.advance(id, 7), false);
  assert.equal(guard.snapshot(id).state, 'expired');
});
