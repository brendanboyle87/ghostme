import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { constants } from 'node:fs';
import { mkdir, open, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

export const GMAIL_METADATA_SCOPE = 'https://www.googleapis.com/auth/gmail.metadata';
export const GMAIL_CALLBACK_PATH = '/api/auth/google/callback';

const MAIL_API = 'https://gmail.googleapis.com/gmail/v1/users/me';
const GOOGLE_AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOCATION_URL = 'https://oauth2.googleapis.com/revoke';
const HEADERS = ['From', 'Subject', 'List-ID', 'List-Unsubscribe', 'List-Unsubscribe-Post'];
const MESSAGE_FIELDS = 'id,internalDate,historyId,labelIds,payload(headers(name,value))';
const ID = /^[a-zA-Z0-9_-]{1,128}$/;
const HISTORY_ID = /^[0-9]{1,30}$/;
const TOKEN = /^[A-Za-z0-9._~+/-]{1,4096}={0,2}$/;
const AAD = Buffer.from('GhostMe Gmail metadata credential vault v1');

export class GmailError extends Error {
  constructor(code, status) {
    super(`Gmail ${code}${status ? ` (HTTP ${status})` : ''}`);
    this.name = 'GmailError';
    this.code = code;
    this.status = status;
  }
}

export class GmailCredentialVault {
  #filename;
  #key;

  constructor({ filename, encryptionKey }) {
    if (typeof filename !== 'string' || !filename || typeof encryptionKey !== 'string' ||
        !/^[0-9a-f]{64}$/i.test(encryptionKey)) throw new GmailError('requires a 32-byte hex vault key');
    this.#filename = filename;
    this.#key = Buffer.from(encryptionKey, 'hex');
  }

  async read() {
    let file;
    try {
      file = await open(this.#filename, constants.O_RDONLY | constants.O_NOFOLLOW);
      const { size, mode } = await file.stat();
      if (size < 29 || size > 8192 || (mode & 0o077) !== 0) throw new Error();
      const envelope = await file.readFile();
      const decipher = createDecipheriv('aes-256-gcm', this.#key, envelope.subarray(0, 12));
      decipher.setAAD(AAD);
      decipher.setAuthTag(envelope.subarray(12, 28));
      return JSON.parse(Buffer.concat([decipher.update(envelope.subarray(28)), decipher.final()]));
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw new GmailError('credential vault could not be read');
    } finally {
      await file?.close();
    }
  }

  async write(credential) {
    const plaintext = JSON.stringify(credential);
    if (Buffer.byteLength(plaintext) > 8000) throw new GmailError('credential is too large');
    const nonce = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.#key, nonce);
    cipher.setAAD(AAD);
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const temporary = `${this.#filename}.${randomBytes(12).toString('hex')}.tmp`;
    try {
      await mkdir(dirname(this.#filename), { recursive: true, mode: 0o700 });
      await writeFile(temporary, Buffer.concat([nonce, cipher.getAuthTag(), ciphertext]), { flag: 'wx', mode: 0o600 });
      await rename(temporary, this.#filename);
    } catch {
      await rm(temporary, { force: true }).catch(() => {});
      throw new GmailError('credential vault could not be written');
    }
  }

  async clear() {
    await rm(this.#filename, { force: true });
  }
}

function queryUrl(base, parameters) {
  const url = new URL(base);
  for (const [name, value] of Object.entries(parameters)) {
    for (const item of Array.isArray(value) ? value : [value]) {
      if (item !== undefined && item !== null) url.searchParams.append(name, item);
    }
  }
  return url;
}

function digest(value) {
  return createHash('sha256').update(value).digest('base64url');
}

function callbackUrl(value) {
  const url = typeof value === 'string' && URL.parse(value);
  const loopback = url?.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (!url || (!loopback && url.protocol !== 'https:') || url.pathname !== GMAIL_CALLBACK_PATH ||
      url.username || url.password || url.search || url.hash) throw new GmailError('callback configuration is invalid');
  return url;
}

function bounded(value, limit) {
  return typeof value === 'string' && value.length <= limit && !/[\r\n\x00]/.test(value) ? value : null;
}

function boundedInt(value, min, max) {
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new GmailError('request bounds are invalid');
  return value;
}

function isToken(value) {
  return typeof value === 'string' && TOKEN.test(value);
}

function overQuota(status, result) {
  return status === 429 || status >= 500 || (status === 403 && result?.error?.errors?.some?.(
    error => error?.reason === 'rateLimitExceeded' || error?.reason === 'userRateLimitExceeded'
  ));
}

export function normalizeGmailMetadata(resource) {
  if (typeof resource?.id !== 'string' || !ID.test(resource.id)) throw new GmailError('returned an invalid message ID');
  const headers = Array.isArray(resource.payload?.headers) ? resource.payload.headers.slice(0, 32) : [];
  const header = (name, limit) => {
    const matches = headers.filter(row => typeof row?.name === 'string' && row.name.toLowerCase() === name);
    return matches.length === 1 ? bounded(matches[0].value, limit) : null;
  };
  const labels = Array.isArray(resource.labelIds)
    ? resource.labelIds.slice(0, 100).filter(label => typeof label === 'string' && ID.test(label)) : [];
  const timestamp = Number(resource.internalDate);
  return {
    id: resource.id,
    from: header('from', 512),
    subject: header('subject', 512),
    receivedAt: Number.isSafeInteger(timestamp) && timestamp > 0 && timestamp <= 8_640_000_000_000_000
      ? new Date(timestamp).toISOString() : null,
    labels,
    unread: labels.includes('UNREAD'),
    starred: labels.includes('STARRED'),
    important: labels.includes('IMPORTANT'),
    listId: header('list-id', 512),
    unsubscribe: header('list-unsubscribe', 4096),
    unsubscribePost: header('list-unsubscribe-post', 64),
    // Gmail metadata doesn't independently attest which headers were covered by a verified DKIM signature.
    authResults: null,
  };
}

export class GmailEmailProvider {
  #expectedMailbox;
  #clientId;
  #clientSecret;
  #redirectUri;
  #vault;
  #fetch;
  #now;
  #attempts = new Map();
  #queue = Promise.resolve();
  #access;
  #block = new AbortController();

  constructor({ clientId, clientSecret, redirectUri, expectedMailbox, vault, fetchImpl = globalThis.fetch, now = Date.now }) {
    if (!bounded(clientId, 256) || !bounded(clientSecret, 256) ||
        typeof expectedMailbox !== 'string' || !/^[a-z0-9.]{1,64}@gmail\.com$/i.test(expectedMailbox) ||
        !vault || typeof fetchImpl !== 'function') {
      throw new GmailError('requires explicit dedicated Gmail account configuration');
    }
    this.#clientId = clientId;
    this.#clientSecret = clientSecret;
    this.#expectedMailbox = expectedMailbox.toLowerCase();
    this.#redirectUri = callbackUrl(redirectUri);
    this.#vault = vault;
    this.#fetch = fetchImpl;
    this.#now = now;
  }

  capabilities() {
    return { metadata: true, history: true, send: false, verifiedOneClick: false };
  }

  async status() {
    const credential = await this.#credential();
    return {
      connected: Boolean(credential && !credential.revocationPending && !this.#block.signal.aborted),
      revocationPending: credential?.revocationPending === true,
      scope: GMAIL_METADATA_SCOPE,
      capabilities: this.capabilities(),
    };
  }

  beginAuthorization(binding) {
    if (!bounded(binding, 256) || binding.length < 32) throw new GmailError('requires an owner session');
    const now = this.#now();
    for (const [state, attempt] of this.#attempts) {
      if (now >= attempt.expiresAt) this.#attempts.delete(state);
    }
    if (this.#attempts.size >= 8) throw new GmailError('too many pending authorizations');
    const state = randomBytes(32).toString('base64url');
    const verifier = randomBytes(32).toString('base64url');
    this.#attempts.set(digest(state), { verifier, binding: digest(binding), expiresAt: now + 300_000 });
    return queryUrl(GOOGLE_AUTH, {
      client_id: this.#clientId, redirect_uri: this.#redirectUri.href, response_type: 'code',
      scope: GMAIL_METADATA_SCOPE, access_type: 'offline', prompt: 'consent', include_granted_scopes: 'false',
      login_hint: this.#expectedMailbox, state, code_challenge: digest(verifier), code_challenge_method: 'S256',
    });
  }

  async completeAuthorization({ callback, binding, signal } = {}) {
    const url = typeof callback === 'string' && URL.parse(callback);
    const state = url?.searchParams?.get('state');
    if (!url || url.origin !== this.#redirectUri.origin || url.pathname !== this.#redirectUri.pathname ||
        url.username || url.password || url.hash || !/^[A-Za-z0-9_-]{43}$/.test(state ?? '') ||
        url.searchParams.getAll('state').length !== 1 || !bounded(binding, 256)) {
      throw new GmailError('authorization callback is invalid');
    }
    const key = digest(state);
    const attempt = this.#attempts.get(key);
    if (!attempt || this.#now() >= attempt.expiresAt || attempt.binding !== digest(binding)) {
      throw new GmailError('authorization state is invalid or expired');
    }
    this.#attempts.delete(key);
    const code = bounded(url.searchParams.get('code'), 2048);
    if (!code || url.searchParams.getAll('code').length !== 1 || url.searchParams.has('error')) {
      throw new GmailError('authorization was not granted');
    }

    return this.#exclusive(async () => {
      const previous = await this.#credential();
      if (previous?.revocationPending) throw new GmailError('requires completing a prior revocation');
      if (previous) throw new GmailError('requires disconnecting the prior authorization');
      const response = await this.#form(TOKEN_URL, {
        client_id: this.#clientId, client_secret: this.#clientSecret, code,
        code_verifier: attempt.verifier, grant_type: 'authorization_code', redirect_uri: this.#redirectUri.href,
      }, signal);
      try {
        const tokens = this.#validateTokens(response, true);
        const profile = await this.#read(`${MAIL_API}/profile`, { fields: 'emailAddress' }, tokens.access, signal);
        if (typeof profile.emailAddress !== 'string' || profile.emailAddress.toLowerCase() !== this.#expectedMailbox) {
          throw new GmailError('authorization used a different mailbox');
        }
        this.#attempts.clear();
        await this.#vault.write({ refreshToken: tokens.refresh, mailbox: this.#expectedMailbox });
        this.#access = tokens;
        this.#block = new AbortController();
        return { connected: true, scope: GMAIL_METADATA_SCOPE };
      } catch (error) {
        if (isToken(response?.refresh_token)) await this.#revoke(response.refresh_token).catch(() => {});
        throw error;
      }
    });
  }

  async disconnect({ signal } = {}) {
    this.#block.abort();
    this.#attempts.clear();
    return this.#exclusive(async () => {
      this.#access = undefined;
      this.#block.abort();
      const credential = await this.#credential();
      if (credential) {
        await this.#vault.write({ ...credential, revocationPending: true });
        await this.#revoke(credential.refreshToken, signal);
        await this.#vault.clear();
      }
      return { connected: false, revocationPending: false };
    });
  }

  async listMessagePage({ cursor, labels = [], limit = 100, signal } = {}) {
    boundedInt(limit, 1, 500);
    if ((cursor !== undefined && !bounded(cursor, 1024)) || !Array.isArray(labels) ||
        labels.length > 10 || labels.some(label => typeof label !== 'string' || !ID.test(label))) {
      throw new GmailError('message pagination parameters are invalid');
    }
    const data = await this.#mail('/messages', {
      fields: 'messages(id),nextPageToken', maxResults: limit, pageToken: cursor,
      labelIds: labels, includeSpamTrash: false,
    }, signal);
    return {
      ids: (Array.isArray(data.messages) ? data.messages : []).slice(0, limit).map(item => item?.id)
        .filter(id => typeof id === 'string' && ID.test(id)),
      nextCursor: bounded(data.nextPageToken, 1024),
    };
  }

  async getMessage(id, { signal } = {}) {
    if (typeof id !== 'string' || !ID.test(id)) throw new GmailError('message ID is invalid');
    const resource = await this.#mail(`/messages/${id}`, {
      format: 'metadata', metadataHeaders: HEADERS, fields: MESSAGE_FIELDS,
    }, signal);
    if (resource.id !== id) throw new GmailError('returned a different message ID');
    return normalizeGmailMetadata(resource);
  }

  async listMessages({ scanLimit = 250, labels, onProgress, signal } = {}) {
    boundedInt(scanLimit, 1, 5000);
    const messages = [];
    const seen = new Set();
    let cursor;
    for (let pages = 0; pages < 50 && seen.size < scanLimit; pages++) {
      const { ids, nextCursor } = await this.listMessagePage({ cursor, labels, limit: Math.min(100, scanLimit - seen.size), signal });
      const unique = [...new Set(ids)].filter(id => !seen.has(id));
      unique.forEach(id => seen.add(id));
      for (let offset = 0; offset < unique.length; offset += 4) {
        const batch = await Promise.all(unique.slice(offset, offset + 4).map(id => this.getMessage(id, { signal })
          .catch(error => { if (error.status !== 404) throw error; return null; })));
        messages.push(...batch.filter(Boolean));
      }
      await onProgress?.({ messagesScanned: messages.length, moreAvailable: Boolean(nextCursor) });
      if (!nextCursor || nextCursor === cursor) break;
      cursor = nextCursor;
    }
    return messages;
  }

  async historyCursor({ signal } = {}) {
    const data = await this.#mail('/profile', { fields: 'historyId' }, signal);
    if (typeof data.historyId !== 'string' || !HISTORY_ID.test(data.historyId)) {
      throw new GmailError('returned an invalid history cursor');
    }
    return data.historyId;
  }

  async listHistory({ startHistoryId, cursor, limit = 100, signal } = {}) {
    boundedInt(limit, 1, 500);
    if (typeof startHistoryId !== 'string' || !HISTORY_ID.test(startHistoryId) ||
        (cursor !== undefined && !bounded(cursor, 1024))) throw new GmailError('history cursor is invalid');
    const data = await this.#mail('/history', {
      startHistoryId, pageToken: cursor, maxResults: limit, historyTypes: 'messageAdded',
      fields: 'history(messagesAdded(message(id)),id),historyId,nextPageToken',
    }, signal);
    const ids = new Set();
    for (const change of Array.isArray(data.history) ? data.history : []) {
      for (const entry of Array.isArray(change?.messagesAdded) ? change.messagesAdded : []) {
        const id = entry?.message?.id;
        if (typeof id === 'string' && ID.test(id)) ids.add(id);
        if (ids.size > 5000) throw new GmailError('history page exceeded the synchronization limit');
      }
    }
    return {
      ids: [...ids],
      nextCursor: bounded(data.nextPageToken, 1024),
      historyId: typeof data.historyId === 'string' && HISTORY_ID.test(data.historyId) ? data.historyId : null,
    };
  }

  async unsubscribe() {
    return { status: 'needs_review', reason: 'Gmail metadata does not verify the one-click headers’ DKIM coverage.' };
  }

  #exclusive(work) {
    const task = this.#queue.then(work);
    this.#queue = task.catch(() => {});
    return task;
  }

  async #credential() {
    const credential = await this.#vault.read();
    if (credential && (credential.mailbox !== this.#expectedMailbox || !isToken(credential.refreshToken))) {
      throw new GmailError('credential does not match the dedicated mailbox');
    }
    return credential;
  }

  #validateTokens(response, initial) {
    if (!isToken(response?.access_token) || typeof response.token_type !== 'string' ||
        response.token_type.toLowerCase() !== 'bearer' ||
        !Number.isSafeInteger(response.expires_in) || response.expires_in < 1 || response.expires_in > 86400 ||
        ((initial || response.scope !== undefined) && response.scope !== GMAIL_METADATA_SCOPE) ||
        ((initial || response.refresh_token !== undefined) && !isToken(response.refresh_token))) {
      throw new GmailError('token response did not grant strictly metadata-only offline access');
    }
    return { access: response.access_token, refresh: response.refresh_token, expiresAt: this.#now() + response.expires_in * 1000 };
  }

  async #token(signal, invalidAccess) {
    return this.#exclusive(async () => {
      signal?.throwIfAborted();
      if (this.#access && this.#access.access !== invalidAccess && this.#access.expiresAt - this.#now() > 30_000) {
        return this.#access.access;
      }
      const credential = await this.#credential();
      if (!credential || credential.revocationPending) throw new GmailError('mailbox is disconnected');
      const response = await this.#form(TOKEN_URL, {
        client_id: this.#clientId, client_secret: this.#clientSecret,
        refresh_token: credential.refreshToken, grant_type: 'refresh_token',
      }, signal);
      const tokens = this.#validateTokens(response, false);
      if (tokens.refresh && tokens.refresh !== credential.refreshToken) {
        await this.#vault.write({ ...credential, refreshToken: tokens.refresh });
      }
      this.#access = tokens;
      return tokens.access;
    });
  }

  async #mail(path, parameters, signal) {
    const requestSignal = signal ? AbortSignal.any([this.#block.signal, signal]) : this.#block.signal;
    const access = await this.#token(requestSignal);
    try {
      return await this.#read(`${MAIL_API}${path}`, parameters, access, requestSignal);
    } catch (error) {
      if (error.status !== 401) throw error;
      return this.#read(`${MAIL_API}${path}`, parameters, await this.#token(requestSignal, access), requestSignal);
    }
  }

  async #revoke(token, signal) {
    const { status, payload } = await this.#request(REVOCATION_URL, {
      method: 'POST', body: new URLSearchParams({ token }),
    }, signal);
    if (status !== 200 && !(status === 400 && payload?.error === 'invalid_token')) {
      throw new GmailError('token revocation needs retrying', status);
    }
  }

  async #form(url, values, signal) {
    const { status, payload } = await this.#request(url, { method: 'POST', body: new URLSearchParams(values) }, signal);
    if (status !== 200 || !payload || typeof payload !== 'object') throw new GmailError('token exchange failed', status);
    return payload;
  }

  async #read(base, parameters, access, signal) {
    const url = queryUrl(base, parameters);
    let status;
    for (let attempt = 0; attempt < 3; attempt++) {
      const result = await this.#request(url, { headers: { authorization: `Bearer ${access}` } }, signal);
      status = result.status;
      if (status === 200 && result.payload && typeof result.payload === 'object') return result.payload;
      if (!overQuota(status, result.payload) || attempt === 2) break;
      const seconds = result.retryAfter === null ? NaN : Number(result.retryAfter);
      const delay = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(result.retryAfter) - this.#now();
      if (delay > 5000) break;
      await wait(Number.isFinite(delay) ? Math.max(0, delay) : 250 * 2 ** attempt, undefined, { signal });
    }
    throw new GmailError('metadata request failed', status);
  }

  async #request(url, options, signal) {
    signal?.throwIfAborted();
    const deadline = AbortSignal.timeout(6000);
    const requestSignal = signal ? AbortSignal.any([signal, deadline]) : deadline;
    try {
      const response = await this.#fetch(url, { ...options, signal: requestSignal, redirect: 'error' });
      const payload = await response.json().catch(() => null);
      signal?.throwIfAborted();
      if (deadline.aborted) throw deadline.reason;
      return { status: response.status, payload, retryAfter: response.headers.get('retry-after') };
    } catch {
      signal?.throwIfAborted();
      throw new GmailError(deadline.aborted ? 'request timed out' : 'request could not be completed');
    }
  }
}
