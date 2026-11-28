import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createGmailOwner } from '../src/gmail-owner.js';
import { GmailCredentialVault, GmailEmailProvider, GMAIL_METADATA_SCOPE } from '../src/gmail.js';
import { openGuard } from '../src/guard.js';
import { seedMessage, seedVerifiedBatch, verifySeedMailbox } from '../scripts/seed-gmail.mjs';

const mailbox = 'ghostme.fixture@gmail.com';
const binding = '0123456789012345678901234567890123456789';
const redirect = 'http://localhost:3000/api/auth/google/callback';
const refreshToken = 'fixture_refresh_token';

async function harness(t, override = {}) {
  const root = await mkdtemp(join(tmpdir(), 'ghostme-gmail-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const filename = join(root, 'credentials');
  const vault = new GmailCredentialVault({ filename, encryptionKey: 'a9'.repeat(32) });
  const config = { clientId: 'fixture', clientSecret: 'fixture', expectedMailbox: mailbox, redirectUri: redirect, vault, ...override };
  return { vault, filename, config, provider: new GmailEmailProvider(config) };
}

function callbackFor(authorization) {
  const callback = new URL(redirect);
  callback.searchParams.set('state', authorization.searchParams.get('state'));
  callback.searchParams.set('code', 'test-code');
  return callback.href;
}

function tokenResponse(overrides = {}) {
  return Response.json({
    access_token: 'access', refresh_token: refreshToken, token_type: 'Bearer',
    scope: GMAIL_METADATA_SCOPE, expires_in: 3600, ...overrides,
  });
}

test('Gmail authorization is single-use and session-bound, verifies PKCE and dedicated mailbox, and stores encrypted credentials', async t => {
  let challenge;
  let requestCount = 0;
  const { provider, filename } = await harness(t, {
    fetchImpl: async (input, options) => {
      requestCount++;
      assert.equal(options.redirect, 'error');
      const url = new URL(input);
      if (url.pathname === '/token') {
        assert.equal(options.body.get('redirect_uri'), redirect);
        assert.equal(options.body.get('grant_type'), 'authorization_code');
        const actualChallenge = createHash('sha256').update(options.body.get('code_verifier')).digest('base64url');
        assert.equal(actualChallenge, challenge);
        return tokenResponse();
      }
      assert.equal(url.pathname, '/gmail/v1/users/me/profile');
      assert.equal(url.searchParams.get('fields'), 'emailAddress');
      assert.equal(options.headers.authorization, 'Bearer access');
      return Response.json({ emailAddress: mailbox });
    },
  });

  const authorization = provider.beginAuthorization(binding);
  challenge = authorization.searchParams.get('code_challenge');
  assert.equal(authorization.origin, 'https://accounts.google.com');
  assert.equal(authorization.searchParams.get('scope'), GMAIL_METADATA_SCOPE);
  assert.equal(authorization.searchParams.get('include_granted_scopes'), 'false');
  assert.equal(authorization.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(authorization.searchParams.get('login_hint'), mailbox);
  const callback = callbackFor(authorization);
  await assert.rejects(provider.completeAuthorization({ callback, binding: 'unrelated-owner-session' }), /invalid or expired/);
  assert.equal(requestCount, 0);
  assert.deepEqual(await provider.completeAuthorization({ callback, binding }), { connected: true, scope: GMAIL_METADATA_SCOPE });
  await assert.rejects(provider.completeAuthorization({ callback, binding }), /invalid or expired/);
  assert.equal(requestCount, 2);
  assert.equal((await stat(filename)).mode & 0o777, 0o600);
  const encrypted = await readFile(filename);
  assert(!encrypted.includes(refreshToken));
  assert(!encrypted.includes(mailbox));
});

test('the callback rejects expired state, broader scopes, and consent from the wrong mailbox', async t => {
  let now = 0;
  let excessiveScope = true;
  let revocations = 0;
  const { provider, vault } = await harness(t, {
    now: () => now,
    fetchImpl: async (input, options) => {
      const url = new URL(input);
      if (url.pathname === '/token') {
        return excessiveScope ? tokenResponse({ scope: `${GMAIL_METADATA_SCOPE} https://www.googleapis.com/auth/gmail.send` }) : tokenResponse();
      }
      if (url.pathname === '/revoke') {
        assert.equal(url.search, '');
        assert.equal(options.body.get('token'), refreshToken);
        revocations++;
        return new Response(null, { status: 200 });
      }
      return Response.json({ emailAddress: 'wrong.test@gmail.com' });
    },
  });
  const expired = callbackFor(provider.beginAuthorization(binding));
  now += 300_000;
  await assert.rejects(provider.completeAuthorization({ callback: expired, binding }), /invalid or expired/);
  assert.equal(revocations, 0);
  const callback = () => callbackFor(provider.beginAuthorization(binding));
  await assert.rejects(provider.completeAuthorization({ callback: callback(), binding }), /strictly metadata-only/);
  excessiveScope = false;
  await assert.rejects(provider.completeAuthorization({ callback: callback(), binding }), /different mailbox/);
  assert.equal(await vault.read(), null);
  assert.equal(revocations, 2);
});

test('metadata scans paginate and refresh once after restart, with no Gmail query, snippet, body, or write', async t => {
  let refreshes = 0;
  let listCalls = 0;
  const { provider, vault } = await harness(t, {
    fetchImpl: async (input, options) => {
      const url = new URL(input);
      if (url.pathname === '/token') {
        refreshes++;
        assert.equal(options.body.get('grant_type'), 'refresh_token');
        assert.equal(options.body.get('refresh_token'), refreshToken);
        return tokenResponse({ refresh_token: undefined, scope: undefined });
      }
      assert.equal(options.method, undefined);
      assert.equal(options.headers.authorization, 'Bearer access');
      assert(!url.searchParams.has('q'));
      if (url.pathname.endsWith('/messages')) {
        assert.deepEqual(url.searchParams.getAll('labelIds'), ['INBOX']);
        assert.equal(url.searchParams.get('fields'), 'messages(id),nextPageToken');
        listCalls++;
        if (listCalls === 1) return Response.json({}, { status: 429, headers: { 'retry-after': '0' } });
        if (listCalls === 2) return Response.json({ messages: [{ id: 'a' }, { id: 'b' }], nextPageToken: 'next' });
        assert.equal(url.searchParams.get('pageToken'), 'next');
        return Response.json({ messages: [{ id: 'c' }] });
      }
      const id = url.pathname.split('/').at(-1);
      assert.equal(url.searchParams.get('format'), 'metadata');
      assert.equal(url.searchParams.get('fields'), 'id,internalDate,historyId,labelIds,payload(headers(name,value))');
      assert(url.searchParams.getAll('metadataHeaders').includes('List-Unsubscribe-Post'));
      return Response.json({
        id, snippet: 'should not return', internalDate: '1743000000000', labelIds: ['UNREAD', 'STARRED'],
        payload: { headers: [{ name: 'From', value: 'Example <news@example.com>' }, { name: 'Subject', value: 'Weekly digest' }] },
      });
    },
  });
  await vault.write({ mailbox, refreshToken });
  const progress = [];
  const messages = await provider.listMessages({ scanLimit: 3, labels: ['INBOX'], onProgress: event => progress.push(event) });
  assert.deepEqual(messages.map(message => message.id), ['a', 'b', 'c']);
  assert.deepEqual(progress, [{ messagesScanned: 2, moreAvailable: true }, { messagesScanned: 3, moreAvailable: false }]);
  assert.equal(refreshes, 1);
  assert.equal(messages[0].subject, 'Weekly digest');
  assert.equal(messages[0].starred, true);
  assert.equal(messages[0].unread, true);
  assert.equal(messages[0].authResults, null);
  assert(!Object.hasOwn(messages[0], 'snippet'));
  assert(!Object.hasOwn(messages[0], 'payload'));
  assert.equal((await provider.unsubscribe()).status, 'needs_review');
});

test('disconnect blocks further scans during failed revocation and survives process restart', async t => {
  let allowRevocation = false;
  const { provider, vault, config } = await harness(t, {
    fetchImpl: async (input, options) => {
      assert.equal(input, 'https://oauth2.googleapis.com/revoke');
      assert.equal(options.body.get('token'), refreshToken);
      return new Response(null, { status: allowRevocation ? 200 : 503 });
    },
  });
  await vault.write({ mailbox, refreshToken });
  await assert.rejects(provider.disconnect(), /revocation needs retrying/);
  const restarted = new GmailEmailProvider(config);
  assert.equal((await restarted.status()).revocationPending, true);
  await assert.rejects(restarted.listMessagePage(), /mailbox is disconnected/);
  allowRevocation = true;
  await restarted.disconnect();
  assert.equal(await vault.read(), null);
});

test('incremental synchronization reads only IDs from the Gmail history endpoint', async t => {
  const { provider, vault } = await harness(t, {
    fetchImpl: async (input) => {
      const url = new URL(input);
      if (url.pathname === '/token') return tokenResponse();
      assert.equal(url.pathname, '/gmail/v1/users/me/history');
      assert.equal(url.searchParams.get('startHistoryId'), '512');
      assert.equal(url.searchParams.get('historyTypes'), 'messageAdded');
      assert.equal(url.searchParams.get('fields'), 'history(messagesAdded(message(id)),id),historyId,nextPageToken');
      return Response.json({ historyId: '513', history: [{ messagesAdded: [{ message: { id: 'm1' } }] }] });
    },
  });
  await vault.write({ mailbox, refreshToken });
  assert.deepEqual(await provider.listHistory({ startHistoryId: '512' }), { ids: ['m1'], nextCursor: null, historyId: '513' });
});

test('the seeder verifies the exact confirmed Google mailbox before a write can be offered', async () => {
  const scope = 'openid https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/gmail.insert';
  let profile = { email: mailbox, email_verified: true };
  let calls = 0;
  const request = async (url, options) => {
    calls++;
    assert.equal(url, 'https://openidconnect.googleapis.com/v1/userinfo');
    assert.equal(options.headers.authorization, 'Bearer example-token');
    return Response.json(profile);
  };
  assert.equal(await verifySeedMailbox('example-token', scope, mailbox, request), mailbox);
  profile = { email: 'another.mailbox@gmail.com', email_verified: true };
  await assert.rejects(verifySeedMailbox('example-token', scope, mailbox, request), /exact dedicated Gmail account/);
  await assert.rejects(verifySeedMailbox('example-token', `${scope} ${GMAIL_METADATA_SCOPE}`, mailbox, request), /grant must contain only/);
  assert.equal(calls, 2);
});

test('the seeder preserves dates and fixture labels without creating authentication claims', () => {
  const message = seedMessage({
    id: 'one', from: 'Example, Inc. <news@ghostme.example>', subject: 'Monthly résumé',
    receivedAt: '2026-01-01T14:30:00.000Z', folder: 'INBOX', labels: ['UNREAD', 'STARRED', 'SENT'],
    listId: 'Mailing list <weekly.ghostme.example>', unsubscribe: '<https://127.0.0.1/subscription>',
    unsubscribePost: 'List-Unsubscribe=One-Click', authResults: { dkim: { verified: true } },
  }, mailbox);
  const raw = Buffer.from(message.raw, 'base64url').toString('utf8');
  assert.match(raw, /^From: "Example, Inc\." <news@ghostme\.example>\r\n/);
  assert.match(raw, /\r\nDate: Thu, 01 Jan 2026 14:30:00 \+0000\r\n/);
  assert.match(raw, /\r\nSubject: =\?UTF-8\?B\?/);
  assert.doesNotMatch(raw, /127\.0\.0\.1|List-Unsubscribe-Post|DKIM|Authentication-Results/);
  assert.deepEqual(message.labelIds, ['INBOX', 'UNREAD', 'STARRED']);
  assert.throws(() => seedMessage({ from: 'Outside <news@other.com>' }, mailbox), /reserved \.example/);
});

test('seeding requires explicit confirmation, scopes the insert, and skips durable acknowledgments', async t => {
  const records = await mkdtemp(join(tmpdir(), 'ghostme-seed-'));
  t.after(() => rm(records, { recursive: true, force: true }));
  let writes = 0;
  const config = {
    records, expectedMailbox: mailbox,
    batch: [{ id: 'one', from: 'Example <news@ghostme.example>', subject: 'Digest',
      receivedAt: '2026-01-01T14:30:00.000Z', folder: 'INBOX', labels: ['UNREAD'] }],
    tokens: { access_token: 'seed-token', token_type: 'Bearer', scope: 'openid email https://www.googleapis.com/auth/gmail.insert' },
    async fetchImpl(url, options) {
      if (url === 'https://openidconnect.googleapis.com/v1/userinfo') {
        return Response.json({ email: mailbox, email_verified: true });
      }
      writes++;
      assert.equal(url.origin, 'https://gmail.googleapis.com');
      assert.equal(decodeURIComponent(url.pathname), `/gmail/v1/users/${mailbox}/messages`);
      assert.equal(url.searchParams.get('internalDateSource'), 'dateHeader');
      assert.equal(options.method, 'POST');
      assert.deepEqual(JSON.parse(options.body).labelIds, ['INBOX', 'UNREAD']);
      return Response.json({ id: 'inserted-example' });
    },
  };
  await assert.rejects(seedVerifiedBatch({ ...config, confirmMailbox: () => '' }), /exact destination was not confirmed/);
  assert.equal(writes, 0);
  const confirmed = { ...config, confirmMailbox: (address, count) => {
    assert.equal(count, 1);
    return address;
  } };
  assert.equal(await seedVerifiedBatch(confirmed), 1);
  assert.equal(await seedVerifiedBatch(confirmed), 0);
  assert.equal(writes, 1);
});

test('owner Gmail routes isolate metadata, bind callback state, honor the global lease, and revoke', async t => {
  const root = await mkdtemp(join(tmpdir(), 'ghostme-owner-gmail-'));
  const guard = openGuard(':memory:');
  const origin = 'http://localhost:3000';
  const suppliedMailbox = 'account-notification@sender.example';
  const visited = [];
  const env = {
    GHOSTME_GMAIL_CLIENT_ID: 'fixture-client-id', GHOSTME_GMAIL_CLIENT_SECRET: 'fixture-client-secret',
    GHOSTME_GMAIL_ACCOUNT: mailbox, GHOSTME_GMAIL_REDIRECT_URI: redirect, GHOSTME_GMAIL_VAULT_KEY: 'f1'.repeat(32),
  };
  assert.equal(createGmailOwner({ env: { GHOSTME_GMAIL_CLIENT_ID: 'incomplete' }, dataDir: root, guard }), null);
  const owner = createGmailOwner({ env, dataDir: root, guard, fetchImpl: async (input) => {
    const url = new URL(input);
    visited.push(url.pathname);
    if (url.pathname === '/token') return tokenResponse();
    if (url.pathname.endsWith('/profile')) return Response.json({ emailAddress: mailbox });
    if (url.pathname.endsWith('/messages')) return Response.json({ messages: [{ id: 'fixture' }] });
    if (url.pathname.endsWith('/messages/fixture')) {
      assert.equal(url.searchParams.get('format'), 'metadata');
      return Response.json({ id: 'fixture', internalDate: '1743000000000', labelIds: ['CATEGORY_PROMOTIONS'], payload: { headers: [
        { name: 'From', value: suppliedMailbox }, { name: 'Subject', value: 'Fixture flash sale' },
        { name: 'List-Unsubscribe', value: '<https://sender.example/recipient-secret>' },
        { name: 'List-Unsubscribe-Post', value: 'List-Unsubscribe=One-Click' },
      ] } });
    }
    assert.equal(url.pathname, '/revoke');
    return new Response(null, { status: 200 });
  } });
  t.after(async () => {
    await owner.close();
    guard.close();
    await rm(root, { recursive: true, force: true });
  });

  async function invoke(path, { method = 'GET', body, authorized = true, originAllowed = true, headers = {} } = {}) {
    const result = { headers: {} };
    const request = { url: path, method, headers: { host: 'localhost:3000', origin, ...headers } };
    const response = {
      setHeader(name, value) { result.headers[name.toLowerCase()] = value; },
      writeHead(status, values) {
        result.status = status;
        for (const [name, value] of Object.entries(values)) this.setHeader(name, value);
        return this;
      },
      end() {},
    };
    const handled = await owner.handle(request, response, { path: new URL(path, origin).pathname, authorized, originAllowed,
      readJson: async () => body, json(status, payload) { result.status = status; result.payload = payload; } });
    return { ...result, handled };
  }

  assert.equal((await invoke('/api/status')).handled, false);
  assert.equal((await invoke('/api/owner/gmail/status', { authorized: false })).status, 401);
  assert.equal((await invoke('/api/owner/gmail/connect', { method: 'POST', originAllowed: false })).status, 403);
  assert.equal((await invoke('/api/owner/gmail/connect', { method: 'POST', body: { confirm: false } })).status, 400);
  const connect = await invoke('/api/owner/gmail/connect', { method: 'POST', body: { confirm: true } });
  assert.match(connect.headers['set-cookie'], /Path=\/api\/auth\/google\/callback; Max-Age=300; HttpOnly; SameSite=Lax/);
  const oauth = new URL(connect.payload.authorizationUrl);
  const state = oauth.searchParams.get('state');
  const cookie = connect.headers['set-cookie'].split(';')[0];
  const callback = `/api/auth/google/callback?state=${state}&code=fixture-code`;
  assert.equal((await invoke(callback, { authorized: false, headers: { cookie } })).status, 401);
  assert.equal((await invoke(callback, { headers: { cookie, host: 'localhost:8000' } })).status, 400);
  assert.equal((await invoke(callback)).headers.location, '/?gmail=connection-failed');
  assert.equal(visited.length, 0);
  const connected = await invoke(callback, { headers: { cookie } });
  assert.equal(connected.headers.location, '/?gmail=connected');
  assert.match(connected.headers['set-cookie'], /Max-Age=0/);

  const lease = guard.startJob('another-session');
  assert.equal((await invoke('/api/owner/gmail/sync', { method: 'POST', body: {} })).status, 409);
  guard.finishJob(lease, { id: 'another-session', due: 0, generation: 0, day: 0 });
  const sync = await invoke('/api/owner/gmail/sync', { method: 'POST', body: {} });
  assert.equal(sync.status, 200);
  assert.equal(sync.payload.classifier, 'local-rules');
  assert.equal(sync.payload.mailCount, 1);
  assert.equal(sync.payload.reviewCount, 1);
  assert.equal(sync.payload.syncing, false);
  assert(!JSON.stringify(sync.payload).includes(suppliedMailbox));
  const db = new DatabaseSync(join(root, 'owner-gmail', 'mail.sqlite'));
  try {
    const saved = db.prepare('SELECT data FROM profiles').get().data;
    assert(!saved.includes(suppliedMailbox));
    assert.doesNotMatch(saved, /Fixture flash sale|recipient-secret/);
  } finally {
    db.close();
  }
  assert.equal((await invoke('/api/owner/gmail/disconnect', { method: 'POST', body: { confirm: true } })).status, 200);
  assert.equal((await invoke('/api/owner/gmail/status')).payload.connected, false);
  assert.deepEqual(visited, ['/token', '/gmail/v1/users/me/profile', '/gmail/v1/users/me/messages', '/gmail/v1/users/me/messages/fixture', '/revoke']);
});
