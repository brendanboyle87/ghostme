import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { AgentMailError, agentMailMetadata, emailAddress, mailtoUnsubscribe, stableId } from './agentmail.js';
import { RuleBasedClassifier } from './classifier.js';
import { evidence } from './worker.js';
import { liveOwnerId, dayMs } from './guard.js';

const localClassifier = new RuleBasedClassifier();
const overlap = 10 * 60_000;
const pollingDelay = 5 * 60_000;
const liveSource = 'agentmail-external';
const controlledSource = 'agentmail-controlled';
const referencePattern = /\bGM-[A-F0-9]{20}\b/g;
const retireMs = 14 * dayMs;
const defaultWindow = 7 * dayMs;

function openLedger(filename) {
  const db = new DatabaseSync(filename);
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS cursor (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS seen (id TEXT PRIMARY KEY, at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS newsletters (id TEXT PRIMARY KEY, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS business_requests (reference TEXT PRIMARY KEY, state TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS outbound (id TEXT PRIMARY KEY, started INTEGER NOT NULL, tries INTEGER NOT NULL, result TEXT);
  `);
  return db;
}

export function createLiveRuntime({ dataDir, provider, userInbox, businessInbox, guard, now = Date.now }) {
  if (emailAddress(userInbox) !== userInbox || emailAddress(businessInbox) !== businessInbox || userInbox === businessInbox) {
    throw new Error('AgentMail requires two distinct configured inboxes');
  }
  const user = openLedger(join(dataDir, 'agentmail-owner.sqlite'));
  const business = openLedger(join(dataDir, 'agentmail-business.sqlite'));
  const cursor = (db, key) => JSON.parse(db.prepare('SELECT value FROM cursor WHERE key=?').get(key)?.value ?? 'null');
  const setCursor = (db, key, value) => db.prepare('INSERT INTO cursor VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
    .run(key, JSON.stringify(value));
  const listItem = id => JSON.parse(user.prepare('SELECT data FROM newsletters WHERE id=?').get(id)?.data ?? 'null');
  const saveItem = (id, value) => user.prepare('INSERT INTO newsletters VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data')
    .run(id, JSON.stringify(value));
  const businessState = reference => business.prepare('SELECT state FROM business_requests WHERE reference=?').get(reference)?.state;
  const saveBusinessState = (reference, state) => business.prepare('INSERT INTO business_requests VALUES (?,?) ON CONFLICT(reference) DO UPDATE SET state=excluded.state')
    .run(reference, state);
  const boundProvider = (operation, check, { send = false } = {}) => {
    check();
    if (!guard.reserve(liveOwnerId, { mailRequests: 1, ...(send && { mailSends: 1 }) })) throw new AgentMailError('resource allowance', 429);
    return operation();
  };

  async function dispatch(db, { inbox, to, subject, text, key, parent, signal }, check) {
    const id = stableId(key + ':' + inbox);
    const previous = db.prepare('SELECT * FROM outbound WHERE id=?').get(id);
    if (previous?.result) return JSON.parse(previous.result);
    if (previous && (now() - previous.started > 12 * 60 * 60_000 || previous.tries >= 3)) {
      throw new AgentMailError('delivery verification', 422);
    }
    db.prepare('INSERT INTO outbound VALUES (?,?,1,NULL) ON CONFLICT(id) DO UPDATE SET tries=tries+1').run(id, now());
    let sent;
    if (parent) {
      try {
        sent = await boundProvider(() => provider.reply({ inbox, parent, to, text, key, signal }), check, { send: true });
      } catch (error) {
        if (![403, 404].includes(error.status)) throw error;
      }
    }
    sent ??= await boundProvider(() => provider.send({ inbox, to, subject, text, key, signal }), check, { send: true });
    db.prepare('UPDATE outbound SET result=? WHERE id=?').run(JSON.stringify(sent), id);
    return sent;
  }

  async function poll(db, inbox, consume, signal, check) {
    const last = cursor(db, 'windowCompleted');
    const window = cursor(db, 'poll') ?? {
      after: new Date(last ? last - overlap : now() - defaultWindow).toISOString(),
      before: new Date(now()).toISOString(), token: null
    };
    const page = await boundProvider(() => provider.listMessages({
      inbox, after: window.after, before: window.before, pageToken: window.token, signal
    }), check);
    if (!Array.isArray(page?.messages) || page.messages.length > 20) throw new AgentMailError('list response');
    let received = 0;
    for (const summary of page.messages) {
      check();
      if (typeof summary.message_id !== 'string' || summary.inbox_id !== inbox ||
          !summary.labels?.includes('received') || summary.labels.some(label => ['sent', 'spam', 'blocked', 'unauthenticated', 'trash'].includes(label))) continue;
      const id = stableId(inbox + ':' + summary.message_id);
      if (db.prepare('SELECT 1 FROM seen WHERE id=?').get(id)) continue;
      await consume(summary);
      db.prepare('INSERT OR IGNORE INTO seen VALUES (?,?)').run(id, now());
      received += 1;
    }
    const token = page.next_page_token;
    if (typeof token === 'string' && token.length <= 1024 && token !== window.token) {
      setCursor(db, 'poll', { ...window, token });
    } else {
      setCursor(db, 'windowCompleted', Date.parse(window.before));
      setCursor(db, 'poll', null);
    }
    db.prepare('DELETE FROM seen WHERE at < ?').run(now() - retireMs);
    return received;
  }

  async function fullMessage(inbox, summary, signal, check) {
    const message = await boundProvider(() => provider.getMessage(inbox, summary.message_id,
      { thread: summary.thread_id, signal }), check);
    if (message?.inbox_id !== inbox || message?.message_id !== summary.message_id) throw new AgentMailError('message identity');
    return message;
  }

  function controlled(message, from, to) {
    const metadata = agentMailMetadata(message);
    return metadata.from === from && metadata.aligned && message.to?.length === 1 &&
      emailAddress(message.to[0]) === to && !message.cc?.length && !message.bcc?.length;
  }

  async function businessReceive(summary, signal, check) {
    if (emailAddress(summary.from) !== userInbox) return;
    const references = [...new Set(String(summary.subject ?? '').match(referencePattern) ?? [])];
    if (references.length !== 1 || !String(summary.subject).includes('FitTrack data deletion')) return;
    const [reference] = references;
    if (businessState(reference) === 'completed') return;
    const message = await fullMessage(businessInbox, summary, signal, check);
    if (!controlled(message, userInbox, businessInbox)) return;
    const text = String(message.extracted_text ?? message.text ?? '').slice(0, 3000);
    if (!(text.match(referencePattern) ?? []).includes(reference)) return;
    const followUp = /^Please share the status of this simulated FitTrack personal data deletion request\./.test(text);
    const initial = /^Please delete the personal data associated with this simulated account\./.test(text);
    const prior = businessState(reference);
    if ((!prior && !initial) || (prior && !followUp)) return;
    const response = followUp ? 'We completed deletion of the simulated account’s stored personal data.' :
      'We received your personal data deletion request. We expect to respond within 7 days.';
    await dispatch(business, {
      inbox: businessInbox, to: userInbox, subject: 'Re: FitTrack data deletion · ' + reference,
      text: response + '\n\nCase: ' + reference, key: reference + (followUp ? ':completed' : ':acknowledged'),
      parent: message, signal
    }, check);
    saveBusinessState(reference, followUp ? 'completed' : 'acknowledged');
  }

  async function externalReceive(summary, store, signal, check) {
    // The list endpoint provides sender, subject and headers without reading a body. Fetch details only for approved actions.
    const message = agentMailMetadata(summary);
    const sender = message.from;
    if (!sender) return;
    const domain = sender.split('@')[1];
    const signals = evidence(message);
    const list = /<([a-z0-9.-]{1,240})>\s*$/i.exec(message.listId ?? '')?.[1].toLowerCase();
    const id = stableId(sender + ':' + (list ?? 'sender'));
    const previous = listItem(id);
    if (previous?.messageId === message.id) return;
    // Never transmit external subject text, addresses, List-ID, or request parameters to the model.
    const sensitive = /\b(?:medical|hospital|patient|bank|tax|security|insurance|health|employment|government|payroll|prescription|benefits)\b/i.test(message.subject)
      || /(?:^|[.\-])(?:gov|mil|edu|bank|health|insurance)(?:[.\-]|$)/i.test(domain);
    const decision = await localClassifier.classify({ messageSignals: signals,
      protectedSender: Boolean(message.protectedHint || sensitive), historicalMessages: 1,
      registrationEvidence: signals.includes('registration') }, { signal });
    const protectedMessage = Boolean(sensitive || message.protectedHint || previous?.protected ||
      ['account', 'transactional'].includes(decision.category));
    const candidate = mailtoUnsubscribe(message);
    const oneClick = message.unsubscribePost?.trim?.() === 'List-Unsubscribe=One-Click';
    const category = protectedMessage ? (decision.category === 'account' ? 'account' : 'protected') : decision.category;
    const markedMarketing = category === 'marketing' && Boolean(list) && message.aligned;
    const canAuthorize = Boolean(markedMarketing && candidate && !previous?.submittedAt && !previous?.attempted);
    const received = Date.parse(message.receivedAt);
    const data = {
      provenance: liveSource, sender, domain, id, category, protected: protectedMessage,
      accountEvidence: signals.includes('registration') ? 'Suspected account from registration metadata' : previous?.accountEvidence,
      decision: decision.source, last: Number.isFinite(received) ? received : now(),
      messageId: message.id, threadId: summary.thread_id, count: (previous?.count ?? 0) + 1,
      mechanism: candidate ? 'Email unsubscribe' : oneClick ? 'One-click headers present. DKIM coverage is unavailable from AgentMail.' : 'Manual review',
      recipient: canAuthorize ? candidate.destination : null,
      canAuthorize,
      ...(previous?.authorization && { authorization: previous.authorization }),
      ...(previous?.attempted && { attempted: true }),
      ...(previous?.submittedAt && { submittedAt: previous.submittedAt,
        postSubmission: previous.postSubmission || (markedMarketing && received > previous.submittedAt) }),
      status: previous?.submittedAt ? 'monitoring' : protectedMessage ? 'protected' : 'review',
    };
    const count = user.prepare('SELECT count(*) count FROM newsletters').get().count;
    if (previous || count < 160) saveItem(id, data);
    store.record('discovery', 'Incoming AgentMail metadata evaluated', { provenance: liveSource, category, decision: decision.source });
  }

  async function applyUnsubscribes(store, signal, check) {
    const items = user.prepare('SELECT data FROM newsletters').all().map(row => JSON.parse(row.data))
      .filter(item => item.authorization && !item.attempted && !item.protected && item.canAuthorize).slice(0, 2);
    for (const item of items) {
      check();
      const message = agentMailMetadata(await fullMessage(userInbox, { message_id: item.messageId, thread_id: item.threadId }, signal, check));
      const candidate = mailtoUnsubscribe(message);
      if (!candidate || candidate.destination !== item.authorization || message.from !== item.sender) continue;
      const id = stableId(message.from + ':' + (/^.*<([a-z0-9.-]{1,240})>\s*$/i.exec(message.listId ?? '')?.[1].toLowerCase() ?? 'sender'));
      if (id !== item.id) continue;
      saveItem(item.id, { ...item, attempted: true, canAuthorize: false, status: 'outcome-unconfirmed' });
      try {
        await dispatch(user, { inbox: userInbox, to: candidate.destination, subject: candidate.subject,
          text: candidate.text, key: 'unsubscribe:' + item.id, signal }, check);
        saveItem(item.id, { ...item, attempted: true, canAuthorize: false, status: 'monitoring', submittedAt: now() });
        store.record('unsubscribe', 'AgentMail accepted the authorized email unsubscribe for sending', { provenance: liveSource });
      } catch (error) {
        signal?.throwIfAborted();
        store.record('review', 'Unsubscribe delivery needs owner verification', { provenance: liveSource });
      }
    }
  }

  return {
    userInbox, businessInbox,
    lastPoll: () => cursor(user, 'lastPoll') ?? 0,
    nextPoll: () => Math.max(now(), (cursor(user, 'lastPoll') ?? 0) + 15_000),
    status() {
      return { configured: true, userInbox, businessInbox, lastPoll: cursor(user, 'lastPoll'),
        lastResult: cursor(user, 'result'), newsletters: user.prepare('SELECT data FROM newsletters').all()
          .map(row => JSON.parse(row.data)).sort((a, b) => b.last - a.last).slice(0, 30)
          .map(({ id, sender, category, accountEvidence, decision, mechanism, recipient, canAuthorize,
            authorization, status, submittedAt, postSubmission, count, provenance }) => ({
            id, sender, category, accountEvidence, decision, mechanism, recipient, canAuthorize,
            authorization, status, submittedAt, postSubmission,
            monitored: submittedAt && now() - submittedAt >= 7 * dayMs, count, provenance
          })) };
    },
    unsubscribePreference(id, destination, allow) {
      if (typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id)) return false;
      const item = listItem(id);
      if (!item || (allow && (!item.canAuthorize || destination !== item.recipient))) return false;
      saveItem(id, { ...item, authorization: allow ? destination : null });
      return true;
    },
    async cycle({ cases, store, context, profiles, day, choose, signal, check }) {
      const live = {
        businessInbox,
        async send({ parent, ...message }) {
          // The reply envelope is resolved again from the configured inbox.
          const previous = parent && await fullMessage(userInbox, parent, signal, check);
          if (previous && !controlled(previous, businessInbox, userInbox)) throw new AgentMailError('reply destination', 422);
          return dispatch(user, { ...message, inbox: userInbox, parent: previous }, check);
        }
      };
      const lastPoll = cursor(user, 'lastPoll') ?? 0;
      try {
        if (now() >= lastPoll + 15_000) {
          setCursor(user, 'lastPoll', now());
          const businessReceived = await poll(business, businessInbox, summary => businessReceive(summary, signal, check), signal, check);
          const userReceived = await poll(user, userInbox, async summary => {
            if (emailAddress(summary.from) !== businessInbox) return externalReceive(summary, store, signal, check);
            const message = await fullMessage(userInbox, summary, signal, check);
            if (!controlled(message, businessInbox, userInbox)) return;
            const content = String(message.extracted_text ?? message.text ?? '').slice(0, 3000);
            await cases.receiveLive({ ...message, content, provenance: controlledSource }, { day, choose, check });
          }, signal, check);
          setCursor(user, 'result', { state: 'reachable', userReceived, businessReceived, at: now() });
        }
        await cases.advance({ ...context, profiles, day, live, choose, signal, check });
        await applyUnsubscribes(store, signal, check);
      } catch (error) {
        if (error instanceof AgentMailError) setCursor(user, 'result', {
          state: error.retryable ? 'retrying' : 'blocked', operation: error.operation, status: error.status, at: now()
        });
        throw error;
      }
      return now() + pollingDelay;
    },
    close() { user.close(); business.close(); }
  };
}
