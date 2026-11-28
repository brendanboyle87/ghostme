import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { dkimSign } from 'mailauth/lib/dkim/sign';
import { AgentMailError, AgentMailProvider } from '../src/agentmail.js';
import { postOneClick } from '../src/email.js';
import { verifyOneClickMessage } from '../src/one-click.js';
import { readConfig, startApp } from '../src/server.js';

const sender = 'offers@mail.example.com';
const user = 'owner@agentmail.example';
const business = 'business@agentmail.example';
const messageId = '<newsletter@mail.example.com>';
const endpoint = 'https://preferences.example.com/opt-out?recipient=synthetic-token';
const date = Date.UTC(2026, 10, 28);
const signedFields = 'From:Message-ID:Subject:List-Unsubscribe:List-Unsubscribe-Post';
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });

async function signedNewsletter({ target = endpoint, headerList = signedFields } = {}) {
  const message = [
    'From: Fixture Store <' + sender + '>', 'To: ' + user, 'Message-ID: ' + messageId, 'Subject: Weekend sale',
    'List-Unsubscribe: <' + target + '>', 'List-Unsubscribe-Post: List-Unsubscribe=One-Click', '', 'Fictional marketing copy.', ''
  ].join('\r\n');
  const { signatures, errors } = await dkimSign(message, {
    strict: true, signTime: new Date(date - 60_000), headerList,
    signatureData: [{ signingDomain: 'mail.example.com', selector: 'fixture', privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }) }]
  });
  assert.equal(errors.length, 0);
  assert.match(signatures, /^DKIM-Signature:/);
  return Buffer.from(signatures + message);
}

function resolveTxt(name) {
  assert.equal(name, 'fixture._domainkey.mail.example.com');
  return [['v=DKIM1; k=rsa; p=' + publicKey.export({ type: 'spki', format: 'der' }).toString('base64')]];
}

test('verifies signed one-click headers without List-ID and rejects changed, unsigned or ambiguous headers', async () => {
  const raw = await signedNewsletter();
  const check = { sender, messageId, resolveTxt, now: () => date };
  const candidate = await verifyOneClickMessage(raw, check);
  assert.equal(candidate.url, endpoint);
  assert.equal(candidate.listKey, 'sender:' + sender);
  assert.doesNotMatch(JSON.stringify(candidate), /synthetic-token/);
  assert.equal(await verifyOneClickMessage(raw, { ...check, messageId: '<other@mail.example.com>' }), null);
  assert.equal(await verifyOneClickMessage(raw, { ...check, sender: 'different@mail.example.com' }), null);
  assert.equal(await verifyOneClickMessage(Buffer.from(raw.toString().replace('synthetic-token', 'modified')), check), null);
  assert.equal(await verifyOneClickMessage(Buffer.from('List-Unsubscribe: <' + endpoint + '>\r\n' + raw), check), null);
  const partial = await signedNewsletter({ headerList: 'From:Message-ID:List-Unsubscribe' });
  assert.equal(await verifyOneClickMessage(partial, check), null);

  const rejected = await postOneClick(candidate, {
    allowNetwork: true,
    resolveHost: async () => [{ address: '93.184.216.34', family: 4 }, { address: '127.0.0.1', family: 4 }],
    sendRequest: () => assert.fail('Mixed public and private DNS results must not be used')
  });
  assert.equal(rejected.status, 'needs_review');
});

test('original retrieval scopes both requests, preserves connector denials and rejects unsafe download URLs', async () => {
  const raw = Buffer.from('Fixture original');
  const calls = [];
  let status = 200;
  let url = 'https://cdn.agentmail.to/raw.eml?Signature=test&Key-Pair-Id=test&Expires=1234';
  let size = raw.length;
  const provider = new AgentMailProvider({ endpoint: 'https://api.sprites.dev/v1/gateway/agentmail/fixture',
    async fetchImpl(target, options) {
      calls.push({ target, options });
      if (target.endsWith('/raw')) {
        return Response.json({ message_id: messageId, size, download_url: url }, { status });
      }
      return new Response(raw);
    }
  });
  assert.deepEqual(await provider.getRawMessage(user, messageId), raw);
  assert.match(calls[0].target, /\/inboxes\/owner%40agentmail\.example\/messages\/%3Cnewsletter%40mail\.example\.com%3E\/raw$/);
  assert.equal(calls[1].options.redirect, 'error');
  assert.equal(calls[1].options.headers.Authorization, undefined);
  status = 403;
  await assert.rejects(provider.getRawMessage(user, messageId), { name: 'AgentMailError', status: 403 });
  status = 200;
  url = 'https://127.0.0.1/raw.eml?Signature=test&Key-Pair-Id=test&Expires=1234';
  await assert.rejects(provider.getRawMessage(user, messageId), { name: 'AgentMailError', status: 422 });
  assert.equal(calls.length, 4);
  url = 'https://cdn.agentmail.to/raw.eml?Signature=test&Key-Pair-Id=test&Expires=1234';
  size = 2;
  await assert.rejects(provider.getRawMessage(user, messageId), AgentMailError);
});

test('private owner reviews a signed request, blocks stale approval, and submits once across restart', async t => {
  const dataDir = mkdtempSync(join(tmpdir(), 'ghostme-one-click-'));
  let time = date;
  const now = () => time;
  const summary = {
    inbox_id: user, message_id: messageId, thread_id: 'synthetic-thread', labels: ['received'], from: sender,
    timestamp: new Date(time - 1_000).toISOString(), subject: 'Weekend sale',
    headers: { 'List-Unsubscribe': '<' + endpoint + '>', 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
    authentication_results: { dkim: 'pass', dkim_domain: 'mail.example.com' }
  };
  let original = await signedNewsletter();
  let denied = true;
  let reads = 0;
  const posts = [];
  const fixture = createServer(async (incoming, response) => {
    let body = '';
    for await (const chunk of incoming) body += chunk;
    posts.push({ method: incoming.method, url: incoming.url, body, headers: incoming.headers });
    response.writeHead(204).end();
  });
  fixture.listen(0, '127.0.0.1');
  await once(fixture, 'listening');
  const loopback = 'http://127.0.0.1:' + fixture.address().port;
  const mailProvider = {
    async listMessages({ inbox, after, before }) {
      return { messages: inbox === user && summary.timestamp > after && summary.timestamp < before ? [summary] : [] };
    },
    async getRawMessage(inbox, id) {
      assert.equal(inbox, user);
      assert.equal(id, messageId);
      reads++;
      if (denied) throw new AgentMailError('get original message', 403);
      return original;
    }
  };
  const oneClick = {
    verify: (raw, options) => verifyOneClickMessage(raw, { ...options, resolveTxt }),
    post: (candidate, options) => postOneClick(candidate, {
      ...options, resolveHost: async () => [{ address: '93.184.216.34', family: 4 }],
      sendRequest(target, options, done) {
        // Stub DNS and the network hop. The local server handles the actual POST and its response.
        assert.equal(target.protocol, 'https:');
        assert.equal(target.hostname, 'preferences.example.com');
        assert.equal(options.rejectUnauthorized, true);
        options.lookup(target.hostname, {}, (error, address) => {
          assert.equal(error, null);
          assert.equal(address, '93.184.216.34');
        });
        return request(loopback + target.pathname + target.search,
          { method: options.method, headers: options.headers, signal: options.signal }, done);
      }
    })
  };
  const config = { ...readConfig({ PORT: '0', GHOSTME_DATA_DIR: dataDir, GHOSTME_PASSWORD: 'private-fixture-password' }),
    userInbox: user, businessInbox: business };
  let app;
  let origin;
  t.after(async () => {
    await app?.close();
    await new Promise(resolve => fixture.close(resolve));
    rmSync(dataDir, { recursive: true, force: true });
  });
  const boot = async () => {
    app = await startApp({ config, now, ownerEnv: {}, mailProvider, oneClick });
    origin = 'http://127.0.0.1:' + app.server.address().port;
  };
  const authorization = 'Basic ' + Buffer.from('ghostme:' + config.password).toString('base64');
  const path = '/api/owner/agentmail';
  const send = (action, details = {}) => fetch(origin + path, {
    method: 'POST', headers: { Authorization: authorization, Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...details })
  });
  const status = async () => (await fetch(origin + path, { headers: { Authorization: authorization } })).json();
  const row = async () => (await status()).newsletters[0];
  const act = async (action, details) => {
    time += 1_000;
    assert.equal((await send(action, details)).status, 202);
    await app.agent.tick();
  };

  await boot();
  assert.equal((await fetch(origin + path)).status, 401);
  await act('activate');
  const item = await row();
  assert.equal(item.oneClick.state, 'available');
  assert.equal(reads, 0);
  const { id } = item;
  assert.equal((await send('approve-one-click', { id, digest: 'unverified' })).status, 409);
  await act('verify-one-click', { id });
  assert.match((await row()).oneClick.reason, /HTTP 403/);
  assert.equal((await status()).lastResult.state, 'reachable');
  assert.equal(posts.length, 0);
  denied = false;
  await act('verify-one-click', { id });
  const review = (await row()).oneClick;
  assert.equal(review.state, 'verified');
  assert.equal(review.host, 'preferences.example.com');
  assert.doesNotMatch(JSON.stringify(await status()), /synthetic-token/);
  assert.equal(posts.length, 0);

  original = await signedNewsletter({ target: endpoint.replace('synthetic-token', 'new-token') });
  await act('approve-one-click', { id, digest: review.digest });
  assert.match((await row()).oneClick.reason, /changed/);
  assert.equal(posts.length, 0);
  await act('verify-one-click', { id });
  const verified = (await row()).oneClick;
  assert.notEqual(verified.digest, review.digest);
  assert.equal((await send('approve-one-click', { id, digest: review.digest })).status, 409);
  await act('approve-one-click', { id, digest: verified.digest });
  assert.equal(posts.length, 1);
  assert.equal(posts[0].method, 'POST');
  assert.equal(posts[0].url, '/opt-out?recipient=new-token');
  assert.equal(posts[0].body, 'List-Unsubscribe=One-Click');
  assert.equal(posts[0].headers['content-type'], 'application/x-www-form-urlencoded');
  assert.equal(posts[0].headers.authorization, undefined);
  assert.equal(posts[0].headers.cookie, undefined);
  assert.equal((await row()).status, 'monitoring');
  assert.equal((await row()).oneClick.state, 'submitted');

  await app.close();
  assert.equal(readFileSync(join(dataDir, 'agentmail-owner.sqlite')).includes('new-token'), false);
  await boot();
  time += 20_000;
  await act('poll');
  assert.equal((await send('approve-one-click', { id, digest: verified.digest })).status, 409);
  assert.equal((await row()).oneClick.state, 'submitted');
  assert.equal(posts.length, 1);
});
