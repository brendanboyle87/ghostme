import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { AgentMailError, agentMailMetadata, emailAddress, mailtoUnsubscribe, stableId } from './agentmail.js';
import { RuleBasedClassifier } from './classifier.js';
import { postOneClick } from './email.js';
import { evidence } from './worker.js';
import { liveOwnerId, dayMs } from './guard.js';
import { verifyOneClickMessage } from './one-click.js';

const localClassifier = new RuleBasedClassifier();
const overlap = 10 * 60_000;
const pollingDelay = 5 * 60_000;
const liveSource = 'agentmail-external';
const controlledSource = 'agentmail-controlled';
const referencePattern = /\bGM-[A-F0-9]{20}\b/g;
const retireMs = 14 * dayMs;
const defaultWindow = 7 * dayMs;
const oldOneClickLabel = 'One-click headers present. DKIM coverage is unavailable from AgentMail.';
const listId = message => /<([a-z0-9.-]{1,240})>\s*$/i.exec(message.listId ?? '')?.[1].toLowerCase();
const newsletterId = message => stableId(message.from + ':' + (listId(message) ?? 'sender'));
const emailDigest = (messageId, envelope) =>
  stableId(JSON.stringify(['email-unsubscribe', messageId, envelope.destination, envelope.subject, envelope.text]));
const openForUnsubscribe = item => item?.category === 'marketing' && !item.protected && !item.attempted && !item.submittedAt;
const pendingOneClick = item => openForUnsubscribe(item) && !item.authorization && ['queued', 'approved'].includes(item.oneClick?.state);
const pendingEmailCheck = item => openForUnsubscribe(item) && !item.authorization && item.emailCheck === 'queued';
const pendingEmailSend = item => openForUnsubscribe(item) && item.canAuthorize && item.authorization && item.approvedEmailDigest;

function oneClickReview(item) {
  if (!item) return null;
  // Earlier scans saved the discovery as a label. Verify the message before offering approval.
  return item.oneClick ?? (openForUnsubscribe(item) && item.mechanism === oldOneClickLabel ? { state: 'available' } : null);
}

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

export function createLiveRuntime({ dataDir, provider, userInbox, businessInbox, guard, now = Date.now, oneClick = {} }) {
  if (emailAddress(userInbox) !== userInbox || emailAddress(businessInbox) !== businessInbox || userInbox === businessInbox) {
    throw new Error('AgentMail requires two distinct configured inboxes');
  }
  const user = openLedger(join(dataDir, 'agentmail-owner.sqlite'));
  const business = openLedger(join(dataDir, 'agentmail-business.sqlite'));
  const { verify = verifyOneClickMessage, post = postOneClick } = oneClick;
  const cursor = (db, key) => JSON.parse(db.prepare('SELECT value FROM cursor WHERE key=?').get(key)?.value ?? 'null');
  const setCursor = (db, key, value) => db.prepare('INSERT INTO cursor VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
    .run(key, JSON.stringify(value));
  const listItem = id => JSON.parse(user.prepare('SELECT data FROM newsletters WHERE id=?').get(id)?.data ?? 'null');
  const newsletterItems = () => user.prepare('SELECT data FROM newsletters').all().map(row => JSON.parse(row.data));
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
    // Discovery stays metadata-only. Read an original only for owner-selected verification or action.
    const message = agentMailMetadata(summary);
    const sender = message.from;
    if (!sender) return;
    const domain = sender.split('@')[1];
    const signals = evidence(message);
    const id = newsletterId(message);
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
    const markedMarketing = category === 'marketing' && message.aligned;
    const canAuthorize = Boolean(markedMarketing && candidate && !previous?.submittedAt && !previous?.attempted);
    const received = Date.parse(message.receivedAt);
    const data = {
      provenance: liveSource, sender, domain, id, category, protected: protectedMessage,
      accountEvidence: signals.includes('registration') ? 'Suspected account from registration metadata' : previous?.accountEvidence,
      decision: decision.source, last: Number.isFinite(received) ? received : now(),
      messageId: message.id, threadId: summary.thread_id, count: (previous?.count ?? 0) + 1,
      mechanism: candidate ? 'Email unsubscribe' : oneClick ? 'One-click headers present' : 'Manual review',
      recipient: canAuthorize ? candidate.destination : null,
      canAuthorize,
      ...(canAuthorize && { emailDigest: emailDigest(message.id, candidate) }),
      ...(markedMarketing && oneClick && !previous?.attempted && { oneClick: { state: 'available' } }),
      ...(previous?.attempted && { attempted: true, oneClick: previous.oneClick }),
      ...(previous?.submittedAt && { submittedAt: previous.submittedAt,
        postSubmission: previous.postSubmission || (markedMarketing && received > previous.submittedAt) }),
      status: previous?.attempted ? previous.status : protectedMessage ? 'protected' : 'review',
    };
    const count = user.prepare('SELECT count(*) count FROM newsletters').get().count;
    if (previous || count < 160) saveItem(id, data);
    store.record('discovery', 'Incoming AgentMail metadata evaluated', { provenance: liveSource, category, decision: decision.source });
  }

  async function readEmailEnvelope(item, signal, check) {
    const summary = { message_id: item.messageId, thread_id: item.threadId };
    const message = agentMailMetadata(await fullMessage(userInbox, summary, signal, check));
    if (message.from !== item.sender || !message.labels.includes('RECEIVED') ||
        (newsletterId(message) !== item.id && stableId(item.sender + ':sender') !== item.id)) return null;
    return mailtoUnsubscribe(message);
  }

  async function refreshEmailReviews(store, signal, check) {
    for (const item of newsletterItems().filter(pendingEmailCheck).slice(0, 2)) {
      let candidate;
      let reason = 'The message has no supported email opt-out destination.';
      try {
        candidate = await readEmailEnvelope(item, signal, check);
      } catch (error) {
        if (!(error instanceof AgentMailError)) throw error;
        reason = error.status ? 'Message unavailable through AgentMail (HTTP ' + error.status + ').' : 'Message unavailable through AgentMail.';
      }
      check();
      const current = listItem(item.id);
      if (!pendingEmailCheck(current) || current.messageId !== item.messageId) continue;
      if (candidate) {
        saveItem(item.id, { ...current, emailCheck: null, emailReason: null, mechanism: 'Email unsubscribe',
          canAuthorize: true, recipient: candidate.destination, emailDigest: emailDigest(item.messageId, candidate) });
      } else {
        saveItem(item.id, { ...current, emailCheck: null, emailReason: reason });
        store.record('review', 'Email unsubscribe instructions need owner review', { provenance: liveSource });
      }
    }
  }

  async function applyUnsubscribes(store, signal, check) {
    for (const item of newsletterItems().filter(pendingEmailSend).slice(0, 2)) {
      check();
      const candidate = await readEmailEnvelope(item, signal, check);
      check();
      const current = listItem(item.id);
      if (!pendingEmailSend(current) || current.messageId !== item.messageId ||
          current.authorization !== item.authorization || current.approvedEmailDigest !== item.approvedEmailDigest) continue;
      if (!candidate || candidate.destination !== current.authorization ||
          emailDigest(current.messageId, candidate) !== current.approvedEmailDigest) {
        saveItem(item.id, { ...current, authorization: null, approvedEmailDigest: null, emailDigest: null,
          canAuthorize: false, recipient: null, emailReason: 'The unsubscribe instructions changed after approval.' });
        store.record('review', 'Email unsubscribe instructions changed after approval', { provenance: liveSource });
        continue;
      }
      const attempted = { ...current, attempted: true, canAuthorize: false, status: 'outcome-unconfirmed' };
      saveItem(item.id, attempted);
      try {
        await dispatch(user, { inbox: userInbox, to: candidate.destination, subject: candidate.subject,
          text: candidate.text, key: 'unsubscribe:' + item.id, signal }, check);
        saveItem(item.id, { ...attempted, status: 'monitoring', submittedAt: now() });
        store.record('unsubscribe', 'AgentMail accepted the authorized email unsubscribe for sending', { provenance: liveSource });
      } catch (error) {
        signal?.throwIfAborted();
        store.record('review', 'Unsubscribe delivery needs owner verification', { provenance: liveSource });
      }
    }
  }

  async function processOneClick(store, signal, check) {
    const items = newsletterItems().filter(pendingOneClick).slice(0, 2);
    for (const item of items) {
      check();
      const review = item.oneClick;
      let candidate;
      let reason = 'The original message did not verify both one-click headers.';
      try {
        if (!guard.reserve(liveOwnerId, { mailRequests: 2 })) throw new AgentMailError('original message allowance', 429);
        const raw = await provider.getRawMessage(userInbox, item.messageId, { signal });
        check();
        candidate = await verify(raw, { sender: item.sender, messageId: item.messageId, signal, now });
      } catch (error) {
        signal?.throwIfAborted();
        reason = error instanceof AgentMailError && error.status ?
          'Original message unavailable through AgentMail (HTTP ' + error.status + ').' : 'Original message verification unavailable.';
      }
      check();
      const current = listItem(item.id);
      if (!openForUnsubscribe(current) || current.authorization || current.messageId !== item.messageId ||
          current.oneClick?.state !== review.state || current.oneClick.digest !== review.digest) continue;
      const digest = candidate && stableId(JSON.stringify(['one-click', item.id, item.messageId, candidate.url]));
      if (!candidate || (review.state === 'approved' && digest !== review.digest)) {
        saveItem(item.id, { ...current, oneClick: { state: 'blocked', reason: candidate ? 'The reviewed request changed.' : reason } });
        store.record('review', 'AgentMail one-click unsubscribe needs review', { provenance: liveSource });
        continue;
      }
      if (review.state === 'queued') {
        saveItem(item.id, { ...current, oneClick: { state: 'verified', digest, host: new URL(candidate.url).hostname } });
        store.record('discovery', 'Verified signed headers for an AgentMail one-click unsubscribe', { provenance: liveSource });
        continue;
      }
      if (!guard.reserve(liveOwnerId, { mailRequests: 1 })) {
        saveItem(item.id, { ...current, oneClick: { state: 'blocked', reason: 'The request allowance is exhausted.' } });
        continue;
      }
      // Reserve the one attempt before dispatch so a crash or ambiguous response cannot repeat the POST.
      const attempted = { ...current, attempted: true, canAuthorize: false, status: 'outcome-unconfirmed',
        oneClick: { state: 'attempted', host: review.host } };
      saveItem(item.id, attempted);
      const outcome = await post(candidate, { allowNetwork: true, signal, check });
      if (outcome.status === 'submitted') {
        saveItem(item.id, { ...attempted, status: 'monitoring', submittedAt: now(),
          oneClick: { state: 'submitted', host: review.host } });
        store.record('unsubscribe', 'Mailing list accepted the authorized HTTPS one-click request', { provenance: liveSource });
      } else {
        saveItem(item.id, { ...attempted, oneClick: { ...attempted.oneClick, reason: outcome.reason } });
        store.record('review', 'One-click delivery needs owner verification', { provenance: liveSource });
      }
    }
  }

  return {
    userInbox, businessInbox,
    lastPoll: () => cursor(user, 'lastPoll') ?? 0,
    nextPoll: () => Math.max(now(), (cursor(user, 'lastPoll') ?? 0) + 15_000),
    status() {
      return { configured: true, userInbox, businessInbox, lastPoll: cursor(user, 'lastPoll'),
        lastResult: cursor(user, 'result'), newsletters: newsletterItems().sort((a, b) => b.last - a.last).slice(0, 30)
          .map(item => {
            const { id, sender, category, accountEvidence, decision, mechanism, recipient, emailDigest, emailCheck, emailReason,
              authorization, status, submittedAt, postSubmission, count, provenance } = item;
            const canAuthorize = Boolean(item.canAuthorize && emailDigest);
            return { id, sender, category, accountEvidence, decision, mechanism, recipient, canAuthorize, emailDigest,
              emailCheck, emailReason, canCheckEmail: openForUnsubscribe(item) && !authorization && !canAuthorize,
              authorization, status, submittedAt, postSubmission, count, provenance, oneClick: oneClickReview(item),
              monitored: submittedAt && now() - submittedAt >= 7 * dayMs };
          }) };
    },
    unsubscribePreference(id, destination, digest, allow) {
      if (typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id)) return false;
      const item = listItem(id);
      if (!item || (allow && (!openForUnsubscribe(item) || !item.canAuthorize || !item.emailDigest ||
          digest !== item.emailDigest || destination !== item.recipient || item.authorization ||
          ['queued', 'approved'].includes(item.oneClick?.state)))) return false;
      saveItem(id, { ...item, authorization: allow ? destination : null,
        approvedEmailDigest: allow ? digest : null });
      return true;
    },
    checkEmailUnsubscribe(id) {
      if (typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id)) return false;
      const item = listItem(id);
      if (!openForUnsubscribe(item) || item.authorization || item.emailCheck === 'queued' ||
          (item.canAuthorize && item.emailDigest)) return false;
      saveItem(id, { ...item, emailCheck: 'queued', emailReason: null });
      return true;
    },
    oneClickDecision(id, action, digest) {
      if (typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id)) return false;
      const item = listItem(id);
      const review = oneClickReview(item);
      if (!openForUnsubscribe(item) || item.authorization || !review) return false;
      if (action === 'verify-one-click' && ['available', 'blocked'].includes(review.state)) {
        saveItem(id, { ...item, oneClick: { state: 'queued' } });
      } else if (action === 'approve-one-click' && review.state === 'verified' && digest === review.digest) {
        saveItem(id, { ...item, oneClick: { ...review, state: 'approved' } });
      } else if (action === 'revoke-one-click' && review.state === 'approved') {
        saveItem(id, { ...item, oneClick: { ...review, state: 'verified' } });
      } else return false;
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
        await processOneClick(store, signal, check);
        await refreshEmailReviews(store, signal, check);
        await applyUnsubscribes(store, signal, check);
      } catch (error) {
        if (error instanceof AgentMailError) setCursor(user, 'result', {
          state: error.retryable ? 'retrying' : 'blocked', operation: error.operation, status: error.status, at: now()
        });
        throw error;
      }
      return now() + (newsletterItems().some(item => pendingOneClick(item) || pendingEmailCheck(item) || pendingEmailSend(item))
        ? 100 : pollingDelay);
    },
    close() { user.close(); business.close(); }
  };
}
