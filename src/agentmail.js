import { createHash } from 'node:crypto';

const gateway = /^https:\/\/api\.sprites\.dev\/v1\/gateway\/agentmail\/[\w-]{1,128}\/?$/;
const maxResponse = 512 * 1024;
const mailAddress = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@(?:[a-z0-9-]+\.)+[a-z]{2,63}$/i;
export const stableId = value => createHash('sha256').update(value).digest('hex');
const pathId = value => {
  if (typeof value !== 'string' || value.length > 512 || !value || /[\s/\\?#]/u.test(value) || ['.', '..'].includes(value)) {
    throw new TypeError('Invalid mailbox resource identifier');
  }
  return encodeURIComponent(value);
};

export function emailAddress(value) {
  if (typeof value !== 'string' || value.length > 512 || /[\r\n]/.test(value)) return null;
  const address = (/^[^<>]*<([^<>]+)>$/.exec(value)?.[1] ?? value).toLowerCase();
  return mailAddress.test(address) && address.length <= 254 ? address : null;
}

export class AgentMailError extends Error {
  constructor(operation, status = 0) {
    super(status ? `AgentMail ${operation} returned HTTP ${status}` : `AgentMail ${operation} unavailable`);
    this.name = 'AgentMailError';
    this.operation = operation;
    this.status = status;
    this.retryable = !status || [408, 409, 425, 429].includes(status) || status >= 500;
  }
}

async function jsonResponse(response) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Missing provider response');
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return JSON.parse(Buffer.concat(chunks, size).toString('utf8'));
      size += value.length;
      if (size > maxResponse) throw new Error('Provider response limit exceeded');
      chunks.push(Buffer.from(value));
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export class AgentMailProvider {
  #endpoint;
  #fetch;

  constructor({ endpoint, fetchImpl = fetch }) {
    if (!gateway.test(endpoint)) throw new TypeError('Expected the official AgentMail Sprites Connector URL');
    this.#endpoint = endpoint.replace(/\/$/, '');
    this.#fetch = fetchImpl;
  }

  async #call(operation, path, { query, body, key, signal } = {}) {
    signal?.throwIfAborted();
    const deadline = AbortSignal.timeout(7_000);
    try {
      const response = await this.#fetch(this.#endpoint + '/v0/' + path + (query ? '?' + new URLSearchParams(query) : ''), {
        method: body ? 'POST' : 'GET',
        redirect: 'error',
        signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
        headers: body ? { 'Content-Type': 'application/json', 'Idempotency-Key': stableId(key) } : undefined,
        body: body ? JSON.stringify(body) : undefined
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new AgentMailError(operation, response.status);
      }
      return await jsonResponse(response);
    } catch (error) {
      signal?.throwIfAborted();
      throw error instanceof AgentMailError ? error : new AgentMailError(operation);
    }
  }

  listInboxes(signal) {
    return this.#call('list inboxes', 'inboxes', { query: { limit: 3 }, signal });
  }

  getInbox(inbox, signal) {
    return this.#call('get inbox', 'inboxes/' + pathId(inbox), { signal });
  }

  listMessages({ inbox, after, before, pageToken, limit = 12, signal }) {
    return this.#call('list messages', `inboxes/${pathId(inbox)}/messages`, {
      query: {
        limit: Math.min(20, limit), labels: 'received', ascending: 'true',
        ...(after && { after }), ...(before && { before }), ...(pageToken && { page_token: pageToken })
      }, signal
    });
  }

  getThread(inbox, id, signal) {
    return this.#call('get thread', `inboxes/${pathId(inbox)}/threads/${pathId(id)}`, { query: { limit: 10 }, signal });
  }

  async getMessage(inbox, id, { thread, signal } = {}) {
    try {
      return await this.#call('get message', `inboxes/${pathId(inbox)}/messages/${pathId(id)}`, { signal });
    } catch (error) {
      if (!thread || ![403, 404].includes(error.status)) throw error;
      const data = await this.getThread(inbox, thread, signal);
      const match = data.messages?.find(message => message.message_id === id && message.inbox_id === inbox);
      if (!match) throw error;
      return match;
    }
  }

  async send({ inbox, to, subject, text, key, signal }) {
    if (emailAddress(to) !== to || typeof subject !== 'string' || !subject || subject.length > 200 ||
        /[\p{Cc}]/u.test(subject) || typeof text !== 'string' || text.length > 4000 || !key) {
      throw new TypeError('Invalid approved email envelope');
    }
    const result = await this.#call('send', `inboxes/${pathId(inbox)}/messages/send`, {
      body: { to: [to], subject, text }, key: 'send:' + inbox + ':' + key, signal
    });
    return sendResult(result, 'send');
  }

  async reply({ inbox, parent, to, text, key, signal }) {
    if (parent.inbox_id !== inbox || emailAddress(parent.from) !== to || emailAddress(to) !== to ||
        [parent.reply_to, parent.cc, parent.bcc].some(list => list?.some(value => emailAddress(value) !== to)) ||
        parent.to?.length !== 1 || emailAddress(parent.to[0]) !== inbox ||
        typeof text !== 'string' || text.length > 4000 || !key) throw new TypeError('Unsafe reply envelope');
    const result = await this.#call('reply', `inboxes/${pathId(inbox)}/messages/${pathId(parent.message_id)}/reply`, {
      body: { text }, key: 'reply:' + inbox + ':' + key, signal
    });
    return sendResult(result, 'reply');
  }
}

function sendResult(result, operation) {
  if (typeof result?.message_id !== 'string' || typeof result?.thread_id !== 'string') throw new AgentMailError(operation);
  return { messageId: result.message_id, threadId: result.thread_id, operation };
}

export function agentMailMetadata(message) {
  const headers = Object.fromEntries(Object.entries(message.headers ?? {}).map(([name, value]) => [name.toLowerCase(), value]));
  const authentication = message.authentication_results;
  const from = emailAddress(message.from);
  const domain = from?.split('@')[1];
  const aligned = Boolean(domain && !authentication?.arc_sealer &&
    ((authentication?.dkim === 'pass' && authentication.dkim_domain === domain) ||
    (authentication?.dmarc === 'pass' && authentication.dmarc_domain === domain)));
  const labels = Array.isArray(message.labels) ? message.labels.map(label => String(label).toUpperCase()) : [];
  const unacceptable = labels.some(label => ['SPAM', 'BLOCKED', 'UNAUTHENTICATED', 'TRASH', 'SENT'].includes(label));
  return {
    id: message.message_id,
    from,
    subject: String(message.subject ?? '').slice(0, 256),
    receivedAt: message.received_timestamp ?? message.timestamp,
    labels,
    listId: typeof headers['list-id'] === 'string' ? headers['list-id'].slice(0, 512) : null,
    unsubscribe: headers['list-unsubscribe'],
    unsubscribePost: headers['list-unsubscribe-post'],
    // AgentMail supplies DKIM verdicts but does not attest to coverage of these exact headers.
    aligned: aligned && !unacceptable,
    protectedHint: unacceptable,
    provenance: 'agentmail-external'
  };
}

export function mailtoUnsubscribe(message) {
  if (!message.aligned || typeof message.unsubscribe !== 'string' || message.unsubscribe.length > 4096 ||
      !/^\s*<[^<>]+>(?:\s*,\s*<[^<>]+>)*\s*$/.test(message.unsubscribe)) return null;
  const matches = [...message.unsubscribe.matchAll(/<mailto:([^<>]+)>/gi)];
  if (matches.length !== 1) return null;
  const [address, query = '', extra] = matches[0][1].split('?');
  if (extra !== undefined || /[\s#\\]/.test(address + query)) return null;
  let destination, subject, text;
  try {
    destination = decodeURIComponent(address).toLowerCase();
    const values = new Map();
    for (const field of query ? query.split('&') : []) {
      const equal = field.indexOf('=');
      if (equal < 1) return null;
      const name = decodeURIComponent(field.slice(0, equal)).toLowerCase();
      if (!['subject', 'body'].includes(name) || values.has(name)) return null;
      values.set(name, decodeURIComponent(field.slice(equal + 1)));
    }
    subject = values.get('subject') ?? 'Unsubscribe';
    text = values.get('body') ?? '';
  } catch {
    return null;
  }
  const domain = emailAddress(message.from)?.split('@')[1];
  if (emailAddress(destination) !== destination || destination.split('@')[1] !== domain ||
      /(?:^|\.)(?:example|test|local|internal|invalid|onion)$/.test(domain) ||
      !subject || subject.length > 160 || /[\p{Cc}]/u.test(subject) ||
      text.length > 1200 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text)) return null;
  return { destination, subject, text };
}
