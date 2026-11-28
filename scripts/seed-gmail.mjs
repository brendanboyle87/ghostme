import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdir, open, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildPanelFixtures } from '../src/email.js';

const INSERT_SCOPE = 'https://www.googleapis.com/auth/gmail.insert';
const IDENTITY_SCOPES = new Set(['openid', 'email', 'https://www.googleapis.com/auth/userinfo.email']);
const MAILBOX = /^[a-z0-9.]{1,64}@gmail\.com$/;
const MAX_BATCH = 25;
const RECORDS_DIRECTORY = new URL('../.ghostme/gmail-seed/', import.meta.url);
const LABELS = new Set(['INBOX', 'CATEGORY_PROMOTIONS', 'CATEGORY_UPDATES', 'CATEGORY_PERSONAL', 'UNREAD', 'STARRED', 'IMPORTANT']);
const sha256 = value => createHash('sha256').update(value);

function headerText(value) {
  if (typeof value !== 'string' || /[\r\n\x00]/.test(value) || value.length > 200) {
    throw new Error('Invalid synthetic header value');
  }
  if (/^[\x20-\x7e]*$/.test(value)) return value;
  const chunks = [];
  let chunk = '';
  for (const character of value) {
    if (Buffer.byteLength(chunk + character) > 42) {
      chunks.push(chunk);
      chunk = '';
    }
    chunk += character;
  }
  return [...chunks, chunk].map(text => `=?UTF-8?B?${Buffer.from(text).toString('base64')}?=`).join('\r\n ');
}

export function seedMessage(fixture, mailbox) {
  if (!MAILBOX.test(mailbox)) throw new Error('A dedicated Gmail address is required');
  const sender = /^(.*) <([a-z0-9._+-]+@[a-z0-9.-]+\.example)>$/i.exec(fixture.from ?? '');
  if (!sender) throw new Error('Only reserved .example senders may be seeded');
  const date = new Date(fixture.receivedAt);
  if (!Number.isFinite(date.getTime())) throw new Error('Invalid synthetic date');
  const messageId = sha256(fixture.id).digest('hex');
  const displayName = headerText(sender[1]);
  const phrase = /^[\x20-\x7e]*$/.test(sender[1]) ? `"${displayName.replace(/["\\]/g, '\\$&')}"` : displayName;
  const headers = [
    `From: ${phrase} <${sender[2]}>`,
    `To: ${mailbox}`,
    `Date: ${date.toUTCString().replace(/GMT$/, '+0000')}`,
    `Subject: ${headerText(fixture.subject)}`,
    `Message-ID: <${messageId}@seed.ghostme.example>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
  ];
  if (/^[\x20-\x7e]{1,200}$/.test(fixture.listId ?? '')) headers.push(`List-ID: ${fixture.listId}`);
  if (/^<(?:https:\/\/[a-z0-9.-]+\.example\/[a-z0-9-]+(?:\/[a-z0-9-]+)?|mailto:[a-z0-9.-]+@[a-z0-9.-]+\.example)>$/i.test(fixture.unsubscribe ?? '')) {
    headers.push(`List-Unsubscribe: ${fixture.unsubscribe}`);
    if (fixture.unsubscribe.startsWith('<https:') && fixture.unsubscribePost === 'List-Unsubscribe=One-Click') {
      headers.push('List-Unsubscribe-Post: List-Unsubscribe=One-Click');
    }
  }
  const message = `${headers.join('\r\n')}\r\n\r\nFictional GhostMe metadata test fixture.\r\n`;
  const labelIds = [...new Set([fixture.folder, ...fixture.labels])].filter(label => LABELS.has(label));
  return { raw: Buffer.from(message).toString('base64url'), labelIds };
}

function boundedBatch(offset, count) {
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(count) || count < 1 || count > MAX_BATCH) {
    throw new Error(`Use a nonnegative offset and a count from 1 to ${MAX_BATCH}`);
  }
  const fixtures = buildPanelFixtures();
  const categories = ['marketing', 'account', 'transactional', 'personal', 'uncertain'];
  const sample = categories.map(category => fixtures.find(item => item.groundTruth === category)).filter(Boolean);
  const selection = new Set(sample.map(fixture => fixture.id));
  const ordered = [...sample, ...fixtures.filter(item => !selection.has(item.id))];
  const batch = ordered.slice(offset, offset + count);
  if (!batch.length) throw new Error('The requested batch contains no fixtures');
  return batch;
}

async function googleJson(url, options, fetchImpl = fetch) {
  let response;
  try {
    response = await fetchImpl(url, { ...options, signal: AbortSignal.timeout(8000), redirect: 'error' });
  } catch {
    throw new Error('The Google request did not complete');
  }
  const data = await response.json().catch(() => null);
  return { status: response.status, data };
}

export async function verifySeedMailbox(accessToken, scope, expected, fetchImpl = fetch) {
  if (!MAILBOX.test(expected) || typeof accessToken !== 'string' || !/^[A-Za-z0-9._~+/-]{1,4096}={0,2}$/.test(accessToken)) {
    throw new Error('The seeding credentials or dedicated address are invalid');
  }
  const scopes = new Set(typeof scope === 'string' ? scope.split(/\s+/) : []);
  if (!scopes.delete(INSERT_SCOPE) || !scopes.has('openid') ||
      ![...scopes].some(value => value === 'email' || value === 'https://www.googleapis.com/auth/userinfo.email') ||
      [...scopes].some(value => !IDENTITY_SCOPES.has(value))) {
    throw new Error('The grant must contain only Gmail insertion and the destination identity claims');
  }
  const { status, data } = await googleJson('https://openidconnect.googleapis.com/v1/userinfo', {
    headers: { authorization: `Bearer ${accessToken}` },
  }, fetchImpl);
  if (status !== 200 || data?.email_verified !== true || typeof data.email !== 'string' || data.email.toLowerCase() !== expected) {
    throw new Error('Google did not verify the exact dedicated Gmail account');
  }
  return expected;
}

async function desktopAuthorization({ clientId, clientSecret, mailbox }) {
  const state = randomBytes(32).toString('base64url');
  const verifier = randomBytes(32).toString('base64url');
  let finish;
  const callback = new Promise(resolve => { finish = resolve; });
  let loopback;
  const server = createServer((request, response) => {
    const url = URL.parse(request.url, loopback);
    const valid = request.method === 'GET' && request.headers.host === new URL(loopback).host &&
      url?.origin === loopback && url.pathname === '/' && url.searchParams.getAll('state').length === 1 &&
      url.searchParams.get('state') === state;
    const code = valid && !url.searchParams.has('error') && url.searchParams.getAll('code').length === 1
      ? url.searchParams.get('code') : null;
    const granted = typeof code === 'string' && code.length > 0 && code.length <= 2048;
    response.writeHead(valid ? 200 : 400, {
      'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
    });
    response.end(granted ? 'Return to the GhostMe terminal to confirm the test inbox.' : 'GhostMe did not receive a valid authorization.');
    if (valid) finish(granted ? code : null);
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  loopback = `http://127.0.0.1:${server.address().port}`;
  const timer = setTimeout(() => finish(null), 300_000);
  let code;
  try {
    const auth = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    auth.search = new URLSearchParams({
      client_id: clientId, redirect_uri: loopback, response_type: 'code',
      scope: `${INSERT_SCOPE} openid email`, code_challenge: sha256(verifier).digest('base64url'),
      code_challenge_method: 'S256', prompt: 'consent', login_hint: mailbox, state,
    });
    process.stdout.write(`Open this link in your browser and consent with the dedicated Gmail account.\n${auth.href}\n`);
    code = await callback;
  } finally {
    clearTimeout(timer);
    server.close();
  }
  if (!code) throw new Error('Google authorization was declined or expired');
  const { status, data } = await googleJson('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, code,
      code_verifier: verifier, grant_type: 'authorization_code', redirect_uri: loopback }),
  });
  if (status !== 200 || typeof data?.access_token !== 'string') throw new Error('Google did not complete the token exchange');
  return data;
}

export async function seedVerifiedBatch({ batch, expectedMailbox, tokens, confirmMailbox,
  records = fileURLToPath(RECORDS_DIRECTORY), fetchImpl = fetch }) {
  if (!Array.isArray(batch) || batch.length === 0 || batch.length > MAX_BATCH) throw new Error('Invalid fixture batch size');
  if (typeof tokens?.token_type !== 'string' || tokens.token_type.toLowerCase() !== 'bearer') {
    throw new Error('The seeder expects an ephemeral Google bearer token');
  }
  const accessToken = tokens.access_token;
  const mailbox = await verifySeedMailbox(accessToken, tokens.scope, expectedMailbox, fetchImpl);
  if (await confirmMailbox(mailbox, batch.length) !== mailbox) {
    throw new Error('The exact destination was not confirmed. Nothing inserted.');
  }
  await mkdir(records, { recursive: true, mode: 0o700 });
  const endpoint = new URL(`https://gmail.googleapis.com/gmail/v1/users/${encodeURIComponent(mailbox)}/messages`);
  endpoint.search = new URLSearchParams({ internalDateSource: 'dateHeader', fields: 'id' });
  let inserted = 0;
  for (const fixture of batch) {
    const stamp = join(records, sha256(`${mailbox}\0${fixture.id}`).digest('hex'));
    const message = seedMessage(fixture, mailbox);
    try {
      const file = await open(stamp, 'wx', 0o600);
      await file.close();
    } catch (error) {
      if (error.code === 'EEXIST' && await readFile(stamp, 'utf8') === 'inserted\n') continue;
      throw new Error(`A seed record could not be claimed after ${inserted} inserts. Inspect the previous batch before continuing.`);
    }
    let result;
    try {
      result = await googleJson(endpoint, {
        method: 'POST', headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
        body: JSON.stringify(message),
      }, fetchImpl);
    } catch {
      throw new Error(`A fixture's outcome is unknown after ${inserted} inserts. Verify the mailbox before retrying.`);
    }
    const { status, data } = result;
    if (status !== 200 || typeof data?.id !== 'string') {
      throw new Error(`Gmail did not acknowledge the next fixture after ${inserted} inserts. Verify the mailbox before retrying.`);
    }
    await writeFile(stamp, 'inserted\n', { mode: 0o600 });
    inserted++;
  }
  return inserted;
}

async function main() {
  const { values } = parseArgs({ options: {
    insert: { type: 'boolean' }, 'dry-run': { type: 'boolean' }, offset: { type: 'string', default: '0' },
    count: { type: 'string', default: '5' },
  } });
  if (!/^\d+$/.test(values.offset) || !/^\d+$/.test(values.count) || (values.insert && values['dry-run'])) {
    throw new Error('Use --dry-run or --insert with numeric --offset and --count');
  }
  const batch = boundedBatch(Number(values.offset), Number(values.count));
  const mailbox = (process.env.GHOSTME_SEED_MAILBOX ?? '').toLowerCase();
  if (!values.insert) {
    for (const fixture of batch) seedMessage(fixture, mailbox || 'ghostme.fixture@gmail.com');
    process.stdout.write(`Dry run prepared ${batch.length} fixtures at offset ${values.offset}. No network calls made.\n`);
    return;
  }
  if (!MAILBOX.test(mailbox) || !process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error('Insertion requires GHOSTME_SEED_MAILBOX and an interactive terminal');
  }
  const filename = process.env.GHOSTME_SEED_CLIENT_FILE;
  if (!filename) throw new Error('Set GHOSTME_SEED_CLIENT_FILE to the private Desktop seeder OAuth JSON');
  const file = await stat(filename);
  if (!file.isFile() || file.size > 8192 || (file.mode & 0o077) !== 0) {
    throw new Error('The Desktop seeder OAuth file must be a private file (chmod 600)');
  }
  const { installed } = JSON.parse(await readFile(filename, 'utf8'));
  if (typeof installed?.client_id !== 'string' || typeof installed?.client_secret !== 'string' ||
      installed.client_id === process.env.GHOSTME_GMAIL_CLIENT_ID) {
    throw new Error('Use a separate Desktop seeder OAuth client');
  }
  const tokens = await desktopAuthorization({ clientId: installed.client_id, clientSecret: installed.client_secret, mailbox });
  try {
    const inserted = await seedVerifiedBatch({
      batch, expectedMailbox: mailbox, tokens,
      async confirmMailbox(address, count) {
        const input = createInterface({ input: process.stdin, output: process.stdout });
        try {
          return (await input.question(`Google verified ${address}. Type that exact address to confirm it is dedicated to GhostMe and insert ${count} fixtures: `)).trim();
        } finally {
          input.close();
        }
      },
    });
    process.stdout.write(`Gmail acknowledged ${inserted} new fixtures. Existing acknowledged fixtures were skipped.\n`);
  } finally {
    const { status, data } = await googleJson('https://oauth2.googleapis.com/revoke', {
      method: 'POST', body: new URLSearchParams({ token: tokens.refresh_token ?? tokens.access_token }),
    }).catch(() => ({}));
    if (status !== 200 && !(status === 400 && data?.error === 'invalid_token')) {
      throw new Error('Remove the seeder authorization at https://myaccount.google.com/connections.');
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    process.stderr.write(`${error.code || error instanceof SyntaxError ? 'The seeder could not read its local setup.' : error.message}\n`);
    process.exitCode = 1;
  });
}
