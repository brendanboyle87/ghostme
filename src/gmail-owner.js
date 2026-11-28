import { createHmac, randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { GmailCredentialVault, GmailEmailProvider, GmailError, GMAIL_CALLBACK_PATH } from './gmail.js';
import { safeUnsubscribeCandidate } from './email.js';
import { cycleMs } from './guard.js';
import { openStore } from './store.js';
import { processMailbox } from './worker.js';

const ownerBase = '/api/owner/gmail/';
const ownerRoutes = new Set(['status', 'connect', 'sync', 'disconnect'].map(route => `${ownerBase}${route}`));
const job = Object.freeze({ id: 'owner-gmail', due: 0, generation: 0, day: 0 });
const oauthCookie = 'ghostme_gmail_oauth';

function dedicatedSettings(env) {
  const settings = {
    clientId: env.GHOSTME_GMAIL_CLIENT_ID,
    clientSecret: env.GHOSTME_GMAIL_CLIENT_SECRET,
    expectedMailbox: env.GHOSTME_GMAIL_ACCOUNT,
    redirectUri: env.GHOSTME_GMAIL_REDIRECT_URI,
    encryptionKey: env.GHOSTME_GMAIL_VAULT_KEY,
  };
  return Object.values(settings).every(value => typeof value === 'string' && value.length > 0) ? settings : null;
}

export function createGmailOwner({ env = process.env, now = Date.now, dataDir, guard, fetchImpl = fetch }) {
  const config = dedicatedSettings(env);
  if (!config) return null;
  const directory = join(dataDir, 'owner-gmail');
  const redirect = new URL(config.redirectUri);
  const vault = new GmailCredentialVault({ filename: join(directory, 'oauth.vault'), encryptionKey: config.encryptionKey });
  const stopped = new AbortController();
  const gmail = new GmailEmailProvider({ ...config, vault, now, fetchImpl: (url, options) => {
    if (String(url) !== 'https://oauth2.googleapis.com/revoke' && guard.stopped()) {
      throw new Error('Gmail work is currently paused');
    }
    return fetchImpl(url, options);
  } });

  let store;
  let scan;
  let scanAbort;
  let changingConnection;

  function ownerStore() {
    store ??= openStore(join(directory, 'mail.sqlite'), { autonomous: false, now });
    return store;
  }

  function cookie(binding, age = 300) {
    return `${oauthCookie}=${binding}; Path=${GMAIL_CALLBACK_PATH}; Max-Age=${age}; HttpOnly; SameSite=Lax${redirect.protocol === 'https:' ? '; Secure' : ''}`;
  }

  function connectionRedirect(response, result, clearCookie = true) {
    const headers = { Location: `/?gmail=${result}`, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };
    if (clearCookie) headers['Set-Cookie'] = cookie('', 0);
    response.writeHead(303, headers).end();
  }

  async function summary() {
    const provider = await gmail.status();
    const data = provider.connected ? ownerStore().snapshot() : null;
    return {
      ...provider, provider: 'gmail-metadata', classifier: 'local-rules', syncing: Boolean(scan),
      mailCount: data?.mailCount ?? 0, protectedCount: data?.protectedCount ?? 0,
      reviewCount: data?.totals.review ?? 0, lastSyncAt: data?.heartbeat ?? null, bodiesAccessed: 0,
    };
  }

  async function scanMailbox() {
    const lease = guard.startJob(job.id);
    if (!lease) return false;
    scanAbort = new AbortController();
    const signal = AbortSignal.any([stopped.signal, scanAbort.signal, AbortSignal.timeout(cycleMs - 250)]);
    const provider = {
      async listMessages({ signal: requestSignal }) {
        const messages = await gmail.listMessages({ signal: requestSignal });
        return messages.map(message => {
          const { sender, domain } = safeUnsubscribeCandidate(message);
          if (!sender) return { ...message, from: null };
          // Preserve stable grouping without keeping mailbox local parts in the private SQLite data.
          const identifier = createHmac('sha256', config.encryptionKey).update(sender).update('\0').update(message.listId ?? '')
            .digest('hex').slice(0, 24);
          return { ...message, from: `${identifier}@${domain}` };
        });
      },
      unsubscribe: () => gmail.unsubscribe(),
    };
    try {
      const target = ownerStore();
      if (target.setting('autonomous') === '1') target.setAutonomous(false);
      await processMailbox({ store: target, provider, classifier: null, guard, job, signal, now, synthetic: false });
      return true;
    } finally {
      guard.finishJob(lease, job);
      scanAbort = undefined;
    }
  }

  async function handle(request, response, { path, readJson, json, authorized, originAllowed }) {
    if (!ownerRoutes.has(path) && path !== GMAIL_CALLBACK_PATH) return false;
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('Referrer-Policy', 'no-referrer');
    if (!authorized) {
      response.setHeader('WWW-Authenticate', 'Basic realm="GhostMe owner", charset="UTF-8"');
      json(401, { error: 'GhostMe owner authorization required' });
      return true;
    }
    if (stopped.signal.aborted) {
      json(503, { error: 'GhostMe owner controls are stopping' });
      return true;
    }

    if (path === GMAIL_CALLBACK_PATH) {
      const callback = URL.parse(request.url, redirect.origin);
      if (request.method !== 'GET' || request.headers.host !== redirect.host || callback?.origin !== redirect.origin) {
        json(400, { error: 'Google callback origin or method does not match the private setup' });
        return true;
      }
      const binding = new RegExp(`(?:^|;\\s*)${oauthCookie}=([\\w-]{43})(?=;|$)`).exec(request.headers.cookie ?? '')?.[1];
      if (!binding || guard.stopped() || changingConnection) {
        connectionRedirect(response, 'connection-failed', false);
        return true;
      }
      try {
        changingConnection = gmail.completeAuthorization({ callback: callback.href, binding, signal: stopped.signal });
        await changingConnection;
        connectionRedirect(response, 'connected');
      } catch (error) {
        const stateInvalid = error instanceof GmailError && error.code === 'authorization state is invalid or expired';
        connectionRedirect(response, 'connection-failed', !stateInvalid);
      } finally {
        changingConnection = undefined;
      }
      return true;
    }

    const method = path === `${ownerBase}status` ? 'GET' : 'POST';
    if (request.method !== method) {
      response.setHeader('Allow', method);
      json(405, { error: 'Method unavailable for this owner route' });
      return true;
    }
    if (method === 'POST' && (!originAllowed || !request.headers.origin || request.headers['sec-fetch-site'] === 'cross-site')) {
      json(403, { error: 'Gmail changes require a same-origin owner request' });
      return true;
    }
    const body = method === 'POST' ? await readJson(request) : null;
    if (method === 'POST' && (!body || typeof body !== 'object' || Array.isArray(body))) {
      json(400, { error: 'A JSON request body is required' });
      return true;
    }
    try {
      if (path === `${ownerBase}status`) {
        json(200, await summary());
      } else if (path === `${ownerBase}disconnect`) {
        if (body.confirm !== true) {
          json(400, { error: 'Confirm revoking the dedicated Gmail grant' });
        } else if (changingConnection) {
          json(409, { error: 'A Gmail connection change is already running' });
        } else {
          scanAbort?.abort();
          changingConnection = gmail.disconnect({ signal: stopped.signal });
          try {
            json(200, await changingConnection);
          } finally {
            changingConnection = undefined;
          }
        }
      } else if (guard.stopped()) {
        json(409, { error: 'The GhostMe runtime is paused' });
      } else if (path === `${ownerBase}connect`) {
        if (body.confirm !== true || request.headers.origin !== redirect.origin || request.headers.host !== redirect.host) {
          json(400, { error: 'Confirm metadata access from the configured private Gmail callback origin' });
        } else if (changingConnection || (await gmail.status()).connected) {
          json(409, { error: 'Disconnect the previous Gmail authorization before connecting' });
        } else {
          const binding = randomBytes(32).toString('base64url');
          const url = gmail.beginAuthorization(binding);
          response.setHeader('Set-Cookie', cookie(binding));
          json(200, { authorizationUrl: url.href });
        }
      } else if (changingConnection || scan || !(await gmail.status()).connected) {
        json(409, { error: 'Connect a dedicated Gmail mailbox and wait for existing work to finish' });
      } else if (changingConnection || scan) {
        json(409, { error: 'Gmail work is already running' });
      } else {
        scan = scanMailbox();
        let completed;
        try {
          completed = await scan;
        } finally {
          scan = undefined;
        }
        if (!completed) json(409, { error: 'The global worker lease is in use or its quota was reached' });
        else json(200, await summary());
      }
    } catch (error) {
      const status = stopped.signal.aborted ? 503 : error instanceof GmailError && error.status === 401 ? 409 : 502;
      json(status, { error: error instanceof GmailError ? error.message : 'Gmail owner operation did not complete' });
    }
    return true;
  }

  return {
    handle,
    async close() {
      stopped.abort();
      await Promise.allSettled([scan, changingConnection]);
      store?.close();
      store = undefined;
    },
  };
}
