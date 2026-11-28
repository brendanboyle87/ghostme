import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { openCases } from '../src/cases.js';
import { createCompanyHandler, requestPrivacyOperation } from '../src/companies.js';
import { readConfig, startApp } from '../src/server.js';

test('FitTrack requires exact approval, persists a single submission and reports its response on schedule', async t => {
  const temporary = mkdtempSync(join(tmpdir(), 'ghostme-cases-'));
  const filename = join(temporary, 'alex.sqlite');
  let cases = openCases(filename);
  const other = openCases(join(temporary, 'another-visitor.sqlite'));
  const actionToken = 'test-action-key';
  const server = createServer(createCompanyHandler({
    actionToken,
    recordUnsubscribe: () => ({ status: 'inactive-session' }),
    managePrivacy: action => action.sessionId === 'alex' && action.generation === 3 && cases.companyOperation(action),
  }));
  t.after(() => {
    server.close();
    cases.close();
    other.close();
    rmSync(temporary, { recursive: true, force: true });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = { sessionId: 'alex', generation: 3, baseUrl: `http://127.0.0.1:${server.address().port}`, actionToken };
  const profiles = [
    { domain: 'fittrack.example', registration: true, last: Date.UTC(2023, 8, 12) },
    { domain: 'wander-club.example', registration: true, last: Date.UTC(2026, 10, 15) },
  ];
  const advance = day => cases.advance({ ...base, profiles, day });
  await advance(0);
  const [draft, rewards] = cases.list();
  assert.equal(draft.status, 'awaiting-approval');
  assert.equal(rewards.status, 'manual-intervention');
  assert.equal(draft.policy.source, 'https://fittrack.example/privacy');
  assert.equal(draft.payload.authorizedFollowUp.maxAttempts, 0);
  assert.equal(cases.approve(draft.id, 'changed-content').status, 'unavailable');
  const submit = { ...base, day: 0, companyId: 'fittrack', caseId: draft.id, digest: draft.digest, operation: 'submit' };
  assert.equal((await requestPrivacyOperation({ ...submit, payload: draft.payload })).status, 'unavailable');
  assert.equal(cases.approve(draft.id, draft.digest).status, 'approved');
  assert.equal((await requestPrivacyOperation({ ...submit, payload: { ...draft.payload, text: 'substituted' } })).status, 'unavailable');
  assert.equal((await requestPrivacyOperation({ ...submit, generation: 2, payload: draft.payload })).status, 'unavailable');
  await advance(0);
  const pending = cases.list()[0];
  assert.equal(pending.status, 'awaiting-response');
  assert.equal(pending.submission.dueDay, 7);
  const repeated = await requestPrivacyOperation({ ...submit, day: 1, payload: draft.payload });
  assert.equal(repeated.data.reference, pending.submission.reference);
  assert.equal(repeated.data.dueDay, 7);

  cases.close();
  cases = openCases(filename);
  await advance(6);
  assert.equal(cases.list()[0].status, 'awaiting-response');
  await advance(7);
  const result = cases.list()[0];
  assert.equal(result.status, 'provider-reports-completion');
  assert.equal(result.response.reference, pending.submission.reference);
  assert.deepEqual(result.history.map(event => event.status), [
    'candidate-identified', 'research-pending', 'awaiting-approval', 'approved', 'awaiting-response', 'provider-reports-completion',
  ]);
  assert.deepEqual(other.list(), []);
  const inspector = new DatabaseSync(filename, { readOnly: true });
  try {
    assert.deepEqual({ ...inspector.prepare('SELECT count(*) AS count, erased_day FROM company_privacy').get() }, { count: 1, erased_day: 7 });
  } finally {
    inspector.close();
  }
});

test('the app discovers, approves and monitors FitTrack through the normal session API', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'ghostme-cases-api-'));
  const app = await startApp({
    config: readConfig({ PORT: '0', GHOSTME_DATA_DIR: directory }),
    now: () => Date.parse('2026-11-28T03:00:00Z'),
  });
  t.after(async () => {
    await app.close();
    rmSync(directory, { recursive: true, force: true });
  });
  const origin = `http://127.0.0.1:${app.server.address().port}`;
  let cookie;
  const post = (route, body) => fetch(`${origin}${route}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }) },
    body: JSON.stringify(body),
  });
  const status = async () => (await fetch(`${origin}/api/status`, { headers: { Cookie: cookie } })).json();
  const activated = await post('/api/activate', { authorize: true });
  assert.equal(activated.status, 202);
  cookie = activated.headers.get('set-cookie').split(';')[0];
  await app.agent.tick();
  const initial = (await status()).cases;
  const fitTrack = initial.find(item => item.company === 'FitTrack');
  assert.equal(fitTrack.status, 'awaiting-approval');
  assert.equal(initial.find(item => item.company === 'Wander Club').status, 'manual-intervention');
  assert.equal((await post('/api/cases/approve', { id: fitTrack.id, digest: '0'.repeat(64) })).status, 409);
  assert.equal((await post('/api/cases/approve', { id: fitTrack.id, digest: fitTrack.digest })).status, 202);
  await app.agent.tick();
  assert.equal((await status()).cases.find(item => item.id === fitTrack.id).status, 'awaiting-response');
  assert.equal((await post('/api/timeline', { days: 7 })).status, 202);
  await app.agent.tick();
  assert.equal((await status()).cases.find(item => item.id === fitTrack.id).status, 'provider-reports-completion');
});
