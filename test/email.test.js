import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { createCompanyHandler, DEMO_COMPANIES, requestCompanyAction } from '../src/companies.js';
import { buildPanelFixtures, postOneClick, safeUnsubscribeCandidate, SyntheticEmail } from '../src/email.js';

const dataset = buildPanelFixtures();
const marketing = dataset.find(message => message.companyId === 'peak-outfitters' && safeUnsubscribeCandidate(message).eligible);

test('autonomous unsubscribe validates a signed HTTPS list action and keeps its recipient URL out of JSON', () => {
  const candidate = safeUnsubscribeCandidate(marketing);
  assert.equal(candidate.eligible, true);
  assert.equal(candidate.sender, 'news@peak-outfitters.example');
  assert.equal(candidate.listKey, 'list:peak-outfitters.example:campaigns.peak-outfitters.example');
  assert.match(candidate.url, /^https:/);
  assert.equal(JSON.stringify(candidate).includes(candidate.url), false);
});

test('fixtures preserve independent snapshots, protection signals and labeled ground truth at the planned scale', async () => {
  const provider = new SyntheticEmail();
  const first = await provider.listMessages();
  const sender = first[0].from;
  first[0].from = 'mutated';
  const second = await provider.listMessages();
  assert.equal(second[0].from, sender);
  assert.ok(second.length >= 3000 && second.length <= 5000);
  assert.equal(new Set(second.map(message => message.id)).size, second.length);
  assert.equal(new Set(second.map(message => message.companyId).filter(Boolean)).size, DEMO_COMPANIES.length);
  assert.equal(DEMO_COMPANIES.length, 73);
  assert.deepEqual([...new Set(second.map(message => message.groundTruth))].sort(), ['account', 'marketing', 'personal', 'transactional', 'uncertain']);
  assert.ok(second.some(message => message.companyId === 'fittrack' && message.registrationHint));
  assert.ok(second.filter(message => message.companyId === 'oakwood-bank').every(message => message.protectedHint));
  assert.match(safeUnsubscribeCandidate(second.find(message => message.companyId === 'studio-notes' && message.unsubscribe)).reason, /manual/);
  assert.match(safeUnsubscribeCandidate(second.find(message => message.companyId === 'mystery-deals' && message.unsubscribe)).reason, /signature/);
});

test('one-click gates require single safe URLs and DKIM coverage of the original headers', () => {
  const withoutPost = structuredClone(marketing.authResults);
  withoutPost.dkim.signedHeaders = ['from', 'list-unsubscribe'];
  const differentDomain = structuredClone(marketing.authResults);
  differentDomain.dkim.domain = 'different.example';
  const unsafe = [
    { authResults: withoutPost },
    { authResults: differentDomain },
    { unsubscribePost: 'List-Unsubscribe=One-Click; another=value' },
    { unsubscribe: '<https://one.example/>, <https://two.example/>' },
    { unsubscribe: '<https:unsafe.example/test>' },
    { unsubscribe: '<https://user@unsafe.example/>' },
    { unsubscribe: '<https://safe.example:8123/>' },
    { unsubscribe: '<https://safe.example/#section>' },
    { unsubscribe: '<https://127.0.0.1/>' },
    { from: 'sender@example.net, <another@peak-outfitters.example>' },
    { labels: ['SPAM'] },
  ];
  for (const changes of unsafe) {
    const candidate = safeUnsubscribeCandidate({ ...marketing, ...changes });
    assert.equal(candidate.eligible, false, JSON.stringify(changes));
    assert.equal(candidate.url, undefined);
  }
  assert.equal(safeUnsubscribeCandidate({ ...marketing, unsubscribe: `${marketing.unsubscribe}, <mailto:leave@peak-outfitters.example>` }).eligible, true);
});

test('network actions require a verified candidate and explicit consent, and reserved hosts stay offline', async () => {
  const candidate = safeUnsubscribeCandidate(marketing);
  assert.equal((await postOneClick(candidate)).status, 'needs_review');
  assert.equal((await postOneClick(candidate, { allowNetwork: true })).status, 'needs_review');
  const manual = { eligible: true, url: 'https://example.org/unsubscribe' };
  assert.equal((await postOneClick(manual, { allowNetwork: true })).status, 'needs_review');
});

test('pagination keeps a stable incremental cursor as the timeline advances and filters suppressed future mail', async () => {
  let day = 0;
  const provider = new SyntheticEmail({ day: () => day, subscription: () => ({ unsubscribedAtDay: 0 }) });
  const initial = await provider.listPage({ pageSize: 1 });
  assert.equal(initial.messages.length, 1);
  assert.equal(initial.nextCursor, '1');
  assert.deepEqual(await provider.getMessage(initial.messages[0].id), initial.messages[0]);
  const historicalEnd = await provider.listPage({ cursor: String(dataset.length - 1) });
  assert.equal(historicalEnd.syncCursor, String(dataset.length));
  assert.equal(historicalEnd.nextCursor, null);
  day = 7;
  const next = await provider.sync({ cursor: historicalEnd.syncCursor });
  assert.equal(next.nextCursor, null);
  assert.ok(next.messages.every(message => message.simulationDay > 0));
  assert.ok(next.messages.some(message => message.companyId === 'deal-planet'));
  assert.ok(next.messages.every(message => message.companyId !== 'peak-outfitters'));
  assert.ok(Number(next.syncCursor) > Number(historicalEnd.syncCursor));
});

test('synthetic one-click sends authenticated loopback HTTP and only accepts acknowledged state changes', async t => {
  const applied = new Map();
  const actionToken = 'test-only-action-key';
  const server = createServer(createCompanyHandler({
    actionToken,
    recordUnsubscribe(action) {
      if (action.generation !== 1) return { status: 'inactive-session' };
      const key = `${action.sessionId}:${action.listKey}`;
      const previous = applied.get(key);
      if (previous) return { status: 'already-unsubscribed' };
      applied.set(key, action);
      return { status: 'acknowledged' };
    },
  }));
  t.after(() => server.close());
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const candidate = safeUnsubscribeCandidate(marketing);
  const provider = new SyntheticEmail({ actionToken, baseUrl, sessionId: 'alex', generation: 1, day: 7 });
  const operationId = 'verified-operation';
  const first = await provider.unsubscribe(candidate, { operationId });
  assert.equal(first.status, 'completed');
  assert.equal(first.acknowledgement, 'acknowledged');
  assert.deepEqual([...applied.values()], [{
    sessionId: 'alex', generation: 1, companyId: 'peak-outfitters', listKey: candidate.listKey, operationId, day: 7,
  }]);
  const repeated = await provider.unsubscribe(candidate, { operationId });
  assert.equal(repeated.acknowledgement, 'already-unsubscribed');
  const stale = new SyntheticEmail({ actionToken, baseUrl, sessionId: 'alex', generation: 0 });
  assert.equal((await stale.unsubscribe(candidate, { operationId })).status, 'needs_review');
  const impersonated = new SyntheticEmail({ actionToken: 'wrong', baseUrl, sessionId: 'alex', generation: 1 });
  assert.equal((await impersonated.unsubscribe(candidate, { operationId })).status, 'needs_review');
  assert.equal((await requestCompanyAction(new URL('https://example.org/internal/company/unsubscribe'))).status, 'needs_review');
  assert.equal(applied.size, 1);
});
