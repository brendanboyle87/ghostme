import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { AgentMailProvider, AgentMailError, agentMailMetadata, mailtoUnsubscribe } from '../src/agentmail.js';
import { readConfig, startApp } from '../src/server.js';
import { interpretReply, procedureFrom } from '../src/research.js';

const user = 'user@agentmail.example';
const business = 'business@agentmail.example';
const gateway = 'https://api.sprites.dev/v1/gateway/agentmail/fixture';

test('AgentMail sends with stable idempotency and scopes read fallback to the requested message', async () => {
  const requests = [];
  const provider = new AgentMailProvider({ endpoint: gateway, async fetchImpl(url, options) {
    requests.push({ url, ...options });
    if (url.includes('/messages/') && options.method === 'GET') return Response.json({}, { status: 403 });
    if (url.includes('/threads/')) return Response.json({ messages: [{ inbox_id: user, message_id: '<m=1@test.example>' }] });
    return Response.json({ message_id: '<out@test.example>', thread_id: 'thread-1' });
  } });
  const options = { inbox: user, to: business, subject: 'Example', text: 'Test message', key: 'logical-operation' };
  assert.equal((await provider.send(options)).threadId, 'thread-1');
  await provider.send(options);
  assert.equal(requests[0].headers['Idempotency-Key'], requests[1].headers['Idempotency-Key']);
  assert.equal(requests[0].redirect, 'error');
  assert.equal(requests[0].headers.Authorization, undefined);
  const message = await provider.getMessage(user, '<m=1@test.example>', { thread: 'thread-1' });
  assert.equal(message.inbox_id, user);
  assert.match(requests[2].url, /%3D/);
  await assert.rejects(provider.getMessage(business, '<m=1@test.example>', { thread: 'thread-1' }), AgentMailError);
  await provider.send({ ...options, to: 'Leave-AaZ@leave.news.example.com' });
  assert.deepEqual(JSON.parse(requests.at(-1).body).to, ['Leave-AaZ@leave.news.example.com']);
  await assert.rejects(provider.send({ ...options, to: 'Leave-AaZ@leave.news.example.com\n' }), /Invalid approved email envelope/);
  await assert.rejects(provider.reply({ ...options, parent: {
    inbox_id: user, from: business, to: [user], reply_to: ['stranger@else.example']
  } }), /Unsafe reply envelope/);
});

test('mailto preserves the exact destination and validates sender domains, branded leave addresses and request parameters', () => {
  const source = {
    from: 'Updates <updates@news.example.com>', labels: ['received'],
    authentication_results: { dmarc: 'pass', dmarc_domain: 'news.example.com' },
    headers: { 'List-Unsubscribe': '<mailto:leave@news.example.com?subject=leave%20list&body=account%3D123>' }
  };
  const safe = agentMailMetadata(source);
  assert.deepEqual(mailtoUnsubscribe(safe), { destination: 'leave@news.example.com', subject: 'leave list', text: 'account=123' });
  assert.equal(mailtoUnsubscribe({ ...safe, aligned: false }), null);
  assert.equal(mailtoUnsubscribe({ ...safe, unsubscribe: '<mailto:leave@wrong.example.com>' }), null);
  assert.equal(mailtoUnsubscribe({ ...safe, unsubscribe: '<mailto:leave@news.example.com?bcc=other@example.com>' }), null);
  assert.equal(mailtoUnsubscribe({ ...safe, unsubscribe: '<mailto:leave@news.example.com?subject=hello%0ABcc%3A+other>' }), null);
  assert.equal(mailtoUnsubscribe({ ...safe, unsubscribe: '<mailto:leave@news.example.com?body=x&body=y>' }), null);
  assert.deepEqual(mailtoUnsubscribe({
    ...safe, unsubscribe: '<https://news.example.com/fixture>,\r\n <mailto:Leave-A%61Z-02.zY9@leave.NEWS.example.com?subject=Opt%20Out&body=Code%3DAbC%2B1>'
  }), { destination: 'Leave-AaZ-02.zY9@leave.news.example.com', subject: 'Opt Out', text: 'Code=AbC+1' });
  assert.equal(mailtoUnsubscribe({ ...safe, unsubscribe: '<mailto:leave-AbC@leave.news.example.com.thirdparty.com>' }), null);
  assert.equal(mailtoUnsubscribe({ ...safe, unsubscribe: '<mailto:person@leave.news.example.com>' }), null);
  assert.equal(mailtoUnsubscribe({ ...safe, unsubscribe: '<mailto:leave-AbC@leave.example.com>' }), null);
  assert.equal(mailtoUnsubscribe({ ...safe, unsubscribe: '<mailto:leave-AbC@leave.news.example.com%0a>' }), null);
});

function inboxFixture(now) {
  const mailbox = { [user]: [], [business]: [] };
  const sent = [];
  const known = new Map();
  function deliver(from, to, subject, text, options = {}) {
    const message_id = '<mock-' + (Object.values(mailbox).flat().length + 1) + '@mail.example>';
    const timestamp = new Date(now() - 1).toISOString();
    const message = {
      inbox_id: to, labels: ['received'], from, to: [to], subject, extracted_text: text,
      message_id, thread_id: options.thread ?? message_id, timestamp, in_reply_to: options.parent,
      headers: options.headers ?? {}, authentication_results: { dkim: 'pass', dkim_domain: from.split('@').at(-1) }
    };
    if (mailbox[to]) mailbox[to].push(message);
    return message;
  }
  async function send({ inbox, to, subject, text, key, parent }) {
    if (known.has(key)) return known.get(key);
    const delivery = deliver(inbox, to, subject, text, { thread: parent?.thread_id, parent: parent?.message_id });
    sent.push({ inbox, to, subject, text });
    const result = { messageId: delivery.message_id, threadId: delivery.thread_id, operation: parent ? 'reply' : 'send' };
    known.set(key, result);
    return result;
  }
  return {
    sent, deliver,
    async listMessages({ inbox, after, before }) {
      return { messages: mailbox[inbox].filter(msg => msg.timestamp > after && msg.timestamp < before) };
    },
    async getMessage(inbox, id) { return mailbox[inbox].find(item => item.message_id === id); },
    send,
    reply: input => send({ ...input, subject: 'Re: ' + input.parent.subject })
  };
}

test('owner worker persists an approval, processes threaded email, follows up, and isolates external mail and demo state', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'ghostme-agentmail-'));
  let time = Date.UTC(2026, 10, 28);
  const now = () => time;
  const provider = inboxFixture(now);
  const config = { ...readConfig({ PORT: '0', GHOSTME_DATA_DIR: directory, GHOSTME_PASSWORD: 'fixture-owner-password' }),
    userInbox: user, businessInbox: business };
  let app;
  let origin;
  const auth = 'Basic ' + Buffer.from('ghostme:' + config.password).toString('base64');
  const boot = async () => {
    app = await startApp({ config, now, mailProvider: provider, ownerEnv: {} });
    origin = 'http://127.0.0.1:' + app.server.address().port;
  };
  const path = '/api/owner/agentmail';
  const send = (body) => fetch(origin + path, { method: 'POST',
    headers: { Authorization: auth, Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const status = () => fetch(origin + path, { headers: { Authorization: auth } }).then(response => response.json());
  const tick = async (seconds = 20) => {
    time += seconds * 1000;
    assert.equal((await send({ action: 'poll' })).status, 202);
    await app.agent.tick();
  };
  await boot();
  t.after(async () => { await app.close(); rmSync(directory, { recursive: true, force: true }); });
  assert.equal((await fetch(origin + path)).status, 401);
  assert.equal((await send({ action: 'activate' })).status, 202);
  await app.agent.tick();
  const candidate = (await status()).cases.find(item => item.companyId === 'fittrack');
  assert.equal(candidate.status, 'awaiting-approval');
  assert.equal(candidate.payload.destination, business);
  assert.equal(provider.sent.length, 0);
  assert.equal((await send({ action: 'approve', id: candidate.id, digest: 'tampered' })).status, 409);
  assert.equal((await send({ action: 'approve', id: candidate.id, digest: candidate.digest })).status, 202);
  await app.agent.tick();
  assert.equal(provider.sent.length, 1);
  await app.close();
  await boot();
  await tick();
  const acknowledgment = (await status()).cases.find(item => item.id === candidate.id);
  assert.equal(acknowledgment.followUpDay, 7);
  assert.equal(acknowledgment.messages[1].category, 'privacy-acknowledged');
  provider.deliver('newsletter@news.example.com', user, 'Weekly newsletter', '', {
    headers: { 'List-Id': '<weekly.news.example.com>', 'List-Unsubscribe': '<mailto:leave@news.example.com?subject=stop>' }
  });
  await tick();
  const listing = (await status()).newsletters.find(item => item.sender === 'newsletter@news.example.com');
  assert.equal(listing.canAuthorize, true);
  assert.equal(provider.sent.length, 2);

  assert.equal((await send({ action: 'advance' })).status, 202);
  await app.agent.tick();
  assert.equal(provider.sent.length, 3);
  await tick();
  const completed = (await status()).cases.find(item => item.id === candidate.id);
  assert.equal(completed.status, 'provider-reports-completion');
  assert.equal(completed.messages.length, 4);
  assert.equal(provider.sent.length, 4);
  assert.equal(provider.sent.some(item => ![user, business].includes(item.to)), false);
  await tick();
  assert.equal(provider.sent.length, 4);
  assert.equal((await send({ action: 'unsubscribe', id: listing.id, digest: listing.emailDigest, destination: 'wrong@news.example.com' })).status, 409);
  assert.equal((await send({ action: 'unsubscribe', id: listing.id, digest: listing.emailDigest, destination: listing.recipient })).status, 202);
  await app.agent.tick();
  assert.equal(provider.sent.length, 5);
  assert.equal((await status()).newsletters.find(item => item.id === listing.id).status, 'monitoring');
});

test('private owner refreshes an existing message without List-ID, rejects a changed envelope, and submits one exact opt-out', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'ghostme-mailto-review-'));
  let time = Date.UTC(2026, 10, 28);
  const now = () => time;
  const provider = inboxFixture(now);
  const inboxList = provider.listMessages;
  const message = provider.deliver('newsletter@news.example.com', user, 'Weekend sale', 'Fictional promotion.', {
    headers: { 'List-Unsubscribe': '<mailto:Leave-AbC-00@leave.news.example.com?subject=Opt%20Out&body=Code%3DAbC%2B1>' }
  });
  provider.listMessages = async options => {
    const page = await inboxList(options);
    return { messages: page.messages.map(summary => summary.message_id === message.message_id ? { ...summary, headers: {} } : summary) };
  };
  const config = { ...readConfig({ PORT: '0', GHOSTME_DATA_DIR: directory, GHOSTME_PASSWORD: 'fixture-owner-password' }),
    userInbox: user, businessInbox: business };
  let app;
  let origin;
  const boot = async () => {
    app = await startApp({ config, now, mailProvider: provider, ownerEnv: {} });
    origin = 'http://127.0.0.1:' + app.server.address().port;
  };
  t.after(async () => { await app?.close(); rmSync(directory, { recursive: true, force: true }); });
  const path = '/api/owner/agentmail';
  const authorization = 'Basic ' + Buffer.from('ghostme:' + config.password).toString('base64');
  const row = async () => (await (await fetch(origin + path, { headers: { authorization } })).json()).newsletters[0];
  const send = (action, fields = {}) => fetch(origin + path, { method: 'POST',
    headers: { authorization, Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...fields }) });
  const act = async (action, fields) => {
    time += 1_000;
    assert.equal((await send(action, fields)).status, 202);
    await app.agent.tick();
  };
  await boot();
  await act('activate');
  const pending = await row();
  const { id } = pending;
  assert.equal(pending.canAuthorize, false);
  assert.equal(pending.canCheckEmail, true);
  await act('check-email-unsubscribe', { id });
  const reviewed = await row();
  assert.equal(reviewed.canAuthorize, true);
  assert.equal(reviewed.recipient, 'Leave-AbC-00@leave.news.example.com');
  assert.equal(provider.sent.length, 0);
  assert.equal((await send('unsubscribe', { id, destination: reviewed.recipient })).status, 409);
  message.headers['List-Unsubscribe'] = message.headers['List-Unsubscribe'].replace('Code%3DAbC%2B1', 'Code%3DNew');
  await act('unsubscribe', { id, destination: reviewed.recipient, digest: reviewed.emailDigest });
  assert.match((await row()).emailReason, /changed/);
  assert.equal(provider.sent.length, 0);
  await act('check-email-unsubscribe', { id });
  const updated = await row();
  assert.notEqual(updated.emailDigest, reviewed.emailDigest);
  await act('unsubscribe', { id, destination: updated.recipient, digest: updated.emailDigest });
  assert.deepEqual(provider.sent, [{ inbox: user, to: 'Leave-AbC-00@leave.news.example.com', subject: 'Opt Out', text: 'Code=New' }]);
  assert.equal((await row()).status, 'monitoring');
  await app.close();
  await boot();
  time += 20_000;
  await act('poll');
  assert.equal((await send('unsubscribe', { id, destination: updated.recipient, digest: updated.emailDigest })).status, 409);
  assert.equal(provider.sent.length, 1);
});

test('live launch applies category preferences to an existing mixed inbox and restarts without polling continuously', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'ghostme-live-preferences-'));
  let time = Date.UTC(2026, 10, 28);
  const now = () => time;
  const provider = inboxFixture(now);
  const listMessages = provider.listMessages;
  const getMessage = provider.getMessage;
  const calls = [];
  const rawCalls = [];
  const posts = [];
  const updates = 'offers@updates.example.com';
  const noListRecipient = 'Leave-aB-d.42@leave.email.bananarepublic.com';
  const headers = domain => ({ 'List-Unsubscribe': '<mailto:leave@' + domain + '>' });
  const oneClickHeaders = {
    'List-Unsubscribe': '<https://manage.example.com/unsubscribe>, <mailto:leave@updates.example.com>',
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
  };
  provider.deliver('fixture@email.bananarepublic.com', user, 'Welcome to the list!', '', {
    headers: { 'List-Unsubscribe': '<mailto:' + noListRecipient + '>' }
  });
  provider.deliver(updates, user, 'Takeout offer', '', { headers: oneClickHeaders });
  const signed = provider.deliver('marketing@shoes.example.com', user, 'Sneakers on sale', '', { headers: oneClickHeaders });
  provider.deliver('editor@engineering.example.com', user, 'Open source developer newsletter', '', { headers: headers('engineering.example.com') });
  provider.deliver('digest@weekly.example.com', user, 'Weekly newsletter', '', { headers: headers('weekly.example.com') });
  provider.deliver('promos@mixed.example.com', user, 'Sneakers on sale', '', { headers: headers('mixed.example.com') });
  provider.deliver('promos@unsupported.example.com', user, 'Denim on sale', '', {
    headers: { 'List-Unsubscribe': '<mailto:leave@unsupported.example.com?body=unreviewed%20content>' }
  });
  const spoof = provider.deliver('promos@spoof.example.com', user, 'Free shipping offer', '', { headers: headers('spoof.example.com') });
  spoof.authentication_results = {};
  // Put protected evidence for a promotional sender on a later page under another List-ID.
  provider.deliver('promos@mixed.example.com', user, 'Order confirmation', '', { headers: {
    ...headers('mixed.example.com'), 'List-ID': '<transactions.mixed.example.com>'
  } });
  provider.listMessages = async options => {
    calls.push(options.inbox);
    const { messages } = await listMessages(options);
    const start = Number(options.pageToken ?? 0);
    return { messages: messages.slice(start, start + 3),
      ...(start + 3 < messages.length && { next_page_token: String(start + 3) }) };
  };
  provider.getRawMessage = async (inbox, id) => {
    assert.equal(inbox, user);
    rawCalls.push(id);
    if (id !== signed.message_id) throw new AgentMailError('original message', 403);
    return Buffer.from('synthetic-original');
  };
  provider.getMessage = async (inbox, id) => {
    const message = await getMessage(inbox, id);
    assert.equal(inbox, user);
    return message;
  };
  const oneClick = {
    async verify(raw, { messageId }) {
      assert.equal(raw.toString(), 'synthetic-original');
      assert.equal(messageId, signed.message_id);
      return { url: 'https://manage.example.com/unsubscribe' };
    },
    async post(candidate) { posts.push(candidate.url); return { status: 'submitted' }; }
  };
  const config = { ...readConfig({ PORT: '0', GHOSTME_DATA_DIR: directory, GHOSTME_PASSWORD: 'fixture-owner-password' }),
    userInbox: user, businessInbox: business };
  let app;
  let origin;
  const auth = 'Basic ' + Buffer.from('ghostme:' + config.password).toString('base64');
  const boot = async () => {
    app = await startApp({ config, now, mailProvider: provider, oneClick, ownerEnv: {} });
    origin = 'http://127.0.0.1:' + app.server.address().port;
  };
  t.after(async () => { await app?.close(); rmSync(directory, { recursive: true, force: true }); });
  const path = '/api/owner/agentmail';
  const send = (action, fields = {}) => fetch(origin + path, { method: 'POST', headers: {
    Authorization: auth, Origin: origin, 'Content-Type': 'application/json'
  }, body: JSON.stringify({ action, ...fields }) });
  const status = () => fetch(origin + path, { headers: { Authorization: auth } }).then(response => response.json());
  const drain = async () => {
    for (let step = 0; step < 6; step += 1) {
      time += 200;
      await app.agent.tick();
    }
  };

  await boot();
  assert.equal((await status()).autonomous, false);
  assert.equal(calls.length, 0);
  assert.equal((await send('activate-with-preferences')).status, 202);
  await app.agent.tick();
  assert.equal(provider.sent.length, 0);
  assert.equal(posts.length, 0);
  await drain();
  const active = await status();
  assert.equal(active.autonomous, true);
  assert.equal(active.scanPending, false);
  assert.equal(active.cases.find(item => item.companyId === 'fittrack').status, 'awaiting-approval');
  assert.deepEqual(new Set(provider.sent.map(item => item.to)), new Set([noListRecipient, 'leave@updates.example.com']));
  assert.equal(provider.sent.length, 2);
  assert.deepEqual(posts, ['https://manage.example.com/unsubscribe']);
  assert.equal(rawCalls.length, 2);
  assert.equal(active.newsletters.filter(item => item.submissionSource === 'standing-preference' && item.status === 'monitoring').length, 3);
  assert.equal(active.totals.automaticSubmitted, 3);
  assert.equal(active.totals.kept, 3);
  assert.equal(active.newsletters.find(item => item.sender === 'editor@engineering.example.com').preference, 'keep');
  assert.equal(active.newsletters.find(item => item.sender === 'digest@weekly.example.com').preference, 'review');
  assert.ok(active.newsletters.filter(item => item.sender === 'promos@mixed.example.com').every(item => item.preference === 'keep'));
  assert.match(active.newsletters.find(item => item.sender === 'promos@unsupported.example.com').emailReason, /No verified routine/);
  assert.ok(active.events.some(event => JSON.stringify(event).includes('standing category preference')));

  const pollCount = calls.length;
  time += 10 * 60_000;
  await app.agent.tick();
  assert.equal((await send('advance')).status, 202);
  await app.agent.tick();
  assert.equal(calls.length, pollCount);

  // Settings apply to mail already reviewed, with no new discovery poll.
  assert.equal((await send('live-category-preference', { category: 'technology', preference: 'remove' })).status, 202);
  await app.agent.tick();
  assert.equal(provider.sent.at(-1).to, 'leave@engineering.example.com');
  assert.equal(calls.length, pollCount);

  provider.deliver('news@pizza.example.com', user, 'Pizza discount', '', { headers: headers('pizza.example.com') });
  await app.close();
  await boot();
  await drain();
  assert.equal(provider.sent.length, 4);
  assert.equal(provider.sent.at(-1).to, 'leave@pizza.example.com');
  assert.equal(posts.length, 1);
  assert.equal((await status()).categoryRules.technology, 'remove');
  assert.equal((await send('live-autonomous', { enabled: false })).status, 202);
  time += 20_000;
  provider.deliver('deals@new.example.com', user, 'T-shirts on sale', '', { headers: headers('new.example.com') });
  assert.equal((await send('poll')).status, 202);
  await drain();
  assert.equal(provider.sent.length, 4);
});

test('an approved inbox starts automatic unsubscribe before any browser request and remembers revocation', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'ghostme-agentmail-launch-'));
  let time = Date.UTC(2026, 10, 28);
  const now = () => time;
  const provider = inboxFixture(now);
  const deliver = domain => provider.deliver('offers@' + domain, user, 'Denim sale', '', {
    headers: { 'List-Unsubscribe': `<mailto:leave@${domain}>` }
  });
  deliver('store.example.com');
  provider.deliver('rewards-fixture@email.athleta.com', user, 'Welcome to your rewards membership', '', {
    headers: { 'List-Unsubscribe': '<mailto:Leave-fixture.42@leave.email.athleta.com>' }
  });
  provider.deliver('fixture@independent.example.com', user, 'Welcome to the list!', '', {
    headers: { 'List-Unsubscribe': '<mailto:Leave-fixture.42@leave.independent.example.com>' }
  });
  const env = { PORT: '0', GHOSTME_DATA_DIR: directory, GHOSTME_PASSWORD: 'fixture-owner-password',
    GHOSTME_AGENTMAIL_USER_INBOX: user, GHOSTME_AGENTMAIL_BUSINESS_INBOX: business,
    GHOSTME_AGENTMAIL_AUTO_UNSUBSCRIBE_INBOX: user };
  assert.throws(() => readConfig({ ...env, GHOSTME_AGENTMAIL_AUTO_UNSUBSCRIBE_INBOX: business }), /must match the private/);
  const config = readConfig(env);
  let app;
  const boot = async () => {
    app = await startApp({ config, now, mailProvider: provider, ownerEnv: {} });
    await app.agent.tick();
  };
  t.after(async () => { await app?.close(); rmSync(directory, { recursive: true, force: true }); });
  await boot();
  assert.deepEqual(provider.sent.map(message => message.to), ['leave@store.example.com']);
  const origin = 'http://127.0.0.1:' + app.server.address().port;
  const auth = 'Basic ' + Buffer.from('ghostme:' + config.password).toString('base64');
  const path = '/api/owner/agentmail';
  assert.equal((await fetch(origin + path, { method: 'POST', headers: { Authorization: auth, Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'live-autonomous', enabled: false }) })).status, 202);
  await app.close();
  time += 20_000;
  deliver('another.example.com');
  await boot();
  assert.equal(provider.sent.length, 1);
  const status = await fetch(`http://127.0.0.1:${app.server.address().port}${path}`, { headers: { Authorization: auth } }).then(response => response.json());
  assert.equal(status.autonomous, false);
  assert.equal(status.newsletters.find(item => item.sender === 'rewards-fixture@email.athleta.com').preference, 'keep');
  assert.equal(status.newsletters.find(item => item.sender === 'fixture@independent.example.com').preference, 'review');
  assert.ok(status.newsletters.some(item => item.sender === 'offers@another.example.com'));
});

test('research extracts exact values and escalates unclear or consequential evidence', async () => {
  const email = procedureFrom('<p>Personal data deletion. Email our privacy team. Include your account name. Send from the address registered to the account.</p><a href="mailto:privacy@fixture.example">Contact</a><time datetime="P7D">7 days</time>');
  assert.equal(email.choice, 'email');
  assert.equal(email.email, 'privacy@fixture.example');
  assert.equal(email.days, 7);
  assert.equal(procedureFrom('<p>Personal data deletion. Contact us.</p>').choice, 'unknown');
  assert.equal(procedureFrom('<p>Personal data deletion. You must pass identity verification before submission.</p>').choice, 'verification');
  assert.equal((await interpretReply('Please verify your identity')).category, 'identity-required');
  assert.equal((await interpretReply('We received your deletion request. Please verify your identity.')).category, 'ambiguous');
  const conflicting = await interpretReply('We received your deletion request.', async () => ({ choice: 'deletion-reported', confidence: 0.99, source: 'fixture' }));
  assert.equal(conflicting.category, 'ambiguous');
});
