import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { AgentMailError, agentMailMetadata, emailAddress, mailtoUnsubscribe, stableId } from './agentmail.js';
import { RuleBasedClassifier } from './classifier.js';
import { postOneClick } from './email.js';
import { evidence } from './worker.js';
import { liveOwnerId, dayMs } from './guard.js';
import { verifyOneClickMessage } from './one-click.js';
import { preferenceDefaults } from './store.js';

const localClassifier = new RuleBasedClassifier();
const overlap = 10 * 60_000;
const minimumPollInterval = 15_000;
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
const senderOnly = item => item.id === stableId(item.sender + ':sender');
const optOutWords = /^(?:unsubscribe|opt[ -]out|remove me|stop)(?: (?:request|from (?:this|your) (?:mailing )?list))?[.!]?$/i;

function routineEmailOptOut(candidate) {
  return candidate && /^(?:leave|unsubscribe|opt-?out|remove)(?:[-+.][a-z0-9]+(?:[.-][a-z0-9]+)*)?@/i.test(candidate.destination) &&
    optOutWords.test(candidate.subject) && (!candidate.text || optOutWords.test(candidate.text.trim()));
}

const categoryEvidence = {
  retail: /\b(?:apparel|clothing|denim|jeans|t-shirts?|sneakers?|shoes?|outfit(?:s|ters)?|shopping cart|free shipping|sale styles|storewide|shop now|retail)\b/i,
  technology: /\b(?:tech news|developers?|programming|open source|tech digest|engineering newsletter)\b/i,
  travel: /\b(?:airfare|flights?|hotels?|resorts?|travel deals?|vacation packages?)\b/i,
  finance: /\b(?:mortgages?|credit cards?|investing|brokerage|retirement)\b/i,
  restaurant: /\b(?:pizzas?|takeout|dine-in|restaurant|dinner menu|lunch special)\b/i,
  jobs: /\b(?:job alerts?|job openings?|hiring|vacancies|recruiter)\b/i,
  software: /\b(?:software|saas|software licenses?|app upgrade|product release|annual plan|cloud storage)\b/i,
  social: /\b(?:social network|friend requests?|community digest|new followers?)\b/i,
};

// These retail senders use their own branded leave domains for their marketing lists.
const retailMailDomains = new Set(['email.oldnavy.com', 'email.gap.com', 'email.bananarepublic.com', 'email.athleta.com']);
const welcomeSubject = /\b(?:welcome|thank(?:s| you) for signing up)\b/i;
const accountSubject = /\b(?:account|verify|verification|confirm|sign[- ]in|log[- ]?in|rewards|membership|member|password|order|shipping|shipment|payment|receipt|card)\b/i;

const categoryFor = (assessment, previous) => assessment.senderCategory === 'other' && !assessment.categoryConflict ?
  previous?.senderCategory ?? 'other' : assessment.senderCategory;

async function assessExternal(message, signal) {
  const domain = message.from.split('@')[1];
  const subject = message.subject;
  const signals = evidence(message);
  if (/\b(?:tracking (?:number|update)|shipped|billing statement|refund|payment failed|delivery confirmation|(?:booking|reservation|appointment) (?:confirmed|confirmation)|bill (?:is )?due)\b/i.test(subject)) signals.push('transaction');
  if (/\b(?:confirm (?:your )?(?:email|account)|sign-in link|two-factor|one-time code|account (?:notice|alert))\b/i.test(subject)) signals.push('security');
  if (/\b(?:free shipping|storewide|doorbusters?|black friday|cyber monday|\d{1,2}%\s*off)\b|\$\d{1,4}\s*off\b/i.test(subject)) signals.push('promotion');
  const retailSender = message.aligned && retailMailDomains.has(domain);
  const retailWelcome = retailSender && welcomeSubject.test(subject);
  const accountWelcome = retailWelcome && accountSubject.test(subject);
  const candidate = retailWelcome && !accountWelcome && mailtoUnsubscribe(message);
  if (routineEmailOptOut(candidate) && candidate.destination.endsWith('@leave.' + domain)) signals.push('newsletter');
  const matches = Object.entries(categoryEvidence).filter(([, pattern]) => pattern.test(subject)).map(([key]) => key);
  const senderCategory = matches.length === 1 ? matches[0] :
    matches.length === 0 && (retailSender || /\.(?:shop|store)$/.test(domain)) ? 'retail' : 'other';
  // Classify original external metadata locally. Keep raw subjects and identifiers outside inference.
  const sensitive = /\b(?:medical|hospital|patient|bank|tax|security|insurance|health|employment|government|payroll|prescription|benefits)\b/i.test(subject)
    || /(?:^|[.\-])(?:gov|mil|edu|bank|health|insurance)(?:[.\-]|$)/i.test(domain)
    || accountWelcome || matches.some(key => ['finance', 'jobs'].includes(key));
  const decision = await localClassifier.classify({ messageSignals: signals, senderCategory,
    protectedSender: Boolean(message.protectedHint || sensitive), historicalMessages: 1,
    registrationEvidence: signals.includes('registration') }, { signal });
  const protectedMessage = Boolean(sensitive || message.protectedHint || signals.includes('personal') ||
    message.labels.includes('IMPORTANT') || message.labels.includes('STARRED') || ['account', 'transactional'].includes(decision.category));
  return { signals, domain, senderCategory, decision, protectedMessage, categoryConflict: matches.length > 1 };
}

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
  const autoEnabled = () => cursor(user, 'automaticUnsubscribe') === true;
  function setAutonomous(store, enabled) {
    if (cursor(user, 'automaticUnsubscribe') === enabled) return;
    setCursor(user, 'automaticUnsubscribe', enabled);
    store.record('preference', enabled ? 'Automatic unsubscribe enabled for private AgentMail' : 'Private AgentMail switched to review first',
      { provenance: liveSource, authorization: 'Your standing category preferences' });
  }
  const nextPoll = () => Math.max(now(), (cursor(user, 'lastPoll') ?? 0) + minimumPollInterval);
  const requestScan = () => {
    if (!cursor(user, 'requestedScan')) setCursor(user, 'requestedScan', { business: true, inbox: true, started: false });
  };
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

  async function externalReceive(summary, store, signal) {
    const message = agentMailMetadata(summary);
    const sender = message.from;
    if (!sender) return;
    const id = newsletterId(message);
    const previous = listItem(id);
    if (previous?.messageId === message.id) return;
    const inferred = await assessExternal(message, signal);
    const { signals, domain, decision, senderCategory } = inferred;
    const protectedMessage = inferred.protectedMessage || Boolean(previous?.protected);
    const candidate = mailtoUnsubscribe(message);
    const oneClick = message.unsubscribePost?.trim?.() === 'List-Unsubscribe=One-Click';
    const category = protectedMessage ? (decision.category === 'account' ? 'account' : 'protected') : decision.category;
    const markedMarketing = category === 'marketing' && message.aligned;
    const canAuthorize = Boolean(markedMarketing && candidate && !previous?.submittedAt && !previous?.attempted);
    const received = Date.parse(summary.created_at ?? message.receivedAt);
    if (!protectedMessage && Number.isFinite(received) && received < previous?.last) {
      saveItem(id, { ...previous, count: previous.count + 1 });
      return;
    }
    const data = {
      provenance: liveSource, sender, domain, id, category, protected: protectedMessage,
      senderCategory: categoryFor(inferred, previous), categoryConflict: inferred.categoryConflict,
      aligned: message.aligned, receivedAt: Number.isFinite(received) ? received : null,
      accountEvidence: signals.includes('registration') ? 'Suspected account from registration metadata' : previous?.accountEvidence,
      decision: decision.source, last: Number.isFinite(received) ? received : now(),
      messageId: message.id, threadId: summary.thread_id, count: (previous?.count ?? 0) + 1,
      mechanism: candidate ? 'Email unsubscribe' : oneClick ? 'One-click headers present' : 'Manual review',
      recipient: canAuthorize ? candidate.destination : null,
      canAuthorize,
      ...(canAuthorize && { emailDigest: emailDigest(message.id, candidate) }),
      ...(markedMarketing && oneClick && !previous?.attempted && { oneClick: { state: 'available' } }),
      ...(previous?.attempted && { attempted: true, oneClick: previous.oneClick, submissionSource: previous.submissionSource }),
      ...(previous?.submittedAt && { submittedAt: previous.submittedAt,
        postSubmission: previous.postSubmission || (markedMarketing && received > previous.submittedAt) }),
      status: previous?.attempted ? previous.status : protectedMessage ? 'protected' : 'review',
    };
    const count = user.prepare('SELECT count(*) count FROM newsletters').get().count;
    if (previous || count < 160) saveItem(id, data);
    store.record('discovery', 'Incoming AgentMail metadata evaluated', { provenance: liveSource, category, senderCategory, decision: decision.source });
  }

  async function readExternalMessage(item, signal, check) {
    const summary = { message_id: item.messageId, thread_id: item.threadId };
    const message = agentMailMetadata(await fullMessage(userInbox, summary, signal, check));
    if (message.from !== item.sender || !message.labels.includes('RECEIVED') ||
        (newsletterId(message) !== item.id && !senderOnly(item))) return null;
    return message;
  }

  async function refreshEmailReviews(store, signal, check) {
    for (const item of newsletterItems().filter(pendingEmailCheck).slice(0, 2)) {
      let candidate;
      let reason = 'The message has no supported email opt-out destination.';
      try {
        candidate = mailtoUnsubscribe(await readExternalMessage(item, signal, check) ?? {});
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
      const candidate = mailtoUnsubscribe(await readExternalMessage(item, signal, check) ?? {});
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
      await sendEmailUnsubscribe(current, candidate, store, signal, check);
    }
  }

  async function sendEmailUnsubscribe(item, candidate, store, signal, check, automatic = false) {
    const attempted = { ...item, attempted: true, canAuthorize: false, status: 'outcome-unconfirmed',
      submissionSource: automatic ? 'standing-preference' : 'individual-approval' };
    saveItem(item.id, attempted);
    try {
      await dispatch(user, { inbox: userInbox, to: candidate.destination, subject: candidate.subject,
        text: candidate.text, key: 'unsubscribe:' + item.id, signal }, check);
      saveItem(item.id, { ...attempted, status: 'monitoring', submittedAt: now() });
      store.record('unsubscribe', 'AgentMail accepted the email unsubscribe for sending', { provenance: liveSource,
        authorization: automatic ? 'Your standing category preference' : 'Your individual approval', category: item.senderCategory });
    } catch (error) {
      signal?.throwIfAborted();
      store.record('review', 'Unsubscribe delivery needs owner verification', { provenance: liveSource });
    }
  }

  async function verifyOneClick(item, signal, check) {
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
    return { candidate, reason };
  }

  async function sendOneClick(item, candidate, store, signal, check, automatic = false) {
    if (!guard.reserve(liveOwnerId, { mailRequests: 1 })) {
      saveItem(item.id, { ...item, autoCheckedMessage: item.messageId,
        oneClick: { state: 'blocked', reason: 'The request allowance is exhausted.' } });
      return;
    }
    // Reserve the one attempt before dispatch so a crash or ambiguous response cannot repeat the POST.
    const host = new URL(candidate.url).hostname;
    const attempted = { ...item, attempted: true, canAuthorize: false, status: 'outcome-unconfirmed',
      submissionSource: automatic ? 'standing-preference' : 'individual-approval', oneClick: { state: 'attempted', host } };
    saveItem(item.id, attempted);
    const outcome = await post(candidate, { allowNetwork: true, signal, check });
    if (outcome.status === 'submitted') {
      saveItem(item.id, { ...attempted, status: 'monitoring', submittedAt: now(), oneClick: { state: 'submitted', host } });
      store.record('unsubscribe', 'Mailing list accepted the HTTPS one-click request', { provenance: liveSource,
        authorization: automatic ? 'Your standing category preference' : 'Your individual approval', category: item.senderCategory });
    } else {
      saveItem(item.id, { ...attempted, oneClick: { ...attempted.oneClick, reason: outcome.reason } });
      store.record('review', 'One-click delivery needs owner verification', { provenance: liveSource });
    }
  }

  async function processOneClick(store, signal, check) {
    const items = newsletterItems().filter(pendingOneClick).slice(0, 2);
    for (const item of items) {
      check();
      const review = item.oneClick;
      const { candidate, reason } = await verifyOneClick(item, signal, check);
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
      await sendOneClick(current, candidate, store, signal, check);
    }
  }

  function automaticTargets(store) {
    if (!autoEnabled()) return [];
    const items = newsletterItems();
    return items.filter(item => {
      const receivedAt = item.receivedAt === undefined ? item.last : item.receivedAt;
      return ['marketing', 'uncertain'].includes(item.category) && !item.authorization && !item.protected &&
        !item.attempted && !item.submittedAt && item.aligned !== false && !item.categoryConflict &&
        receivedAt >= now() - defaultWindow && receivedAt <= now() && item.autoCheckedMessage !== item.messageId &&
        !pendingOneClick(item) && !pendingEmailCheck(item) &&
        (!item.senderCategory || (item.category === 'marketing' && store.preference('category', item.senderCategory) === 'remove')) &&
        !items.some(other => other.sender === item.sender && (other.protected ||
          ((other.attempted || other.submittedAt) && (senderOnly(item) || senderOnly(other)))));
    });
  }

  async function applyAutomaticUnsubscribes(store, signal, check) {
    for (const item of automaticTargets(store).slice(0, 2)) {
      check();
      if (!automaticTargets(store).some(target => target.id === item.id && target.messageId === item.messageId)) continue;
      let message;
      let readReason;
      try {
        message = await readExternalMessage(item, signal, check);
      } catch (error) {
        if (!(error instanceof AgentMailError) || error.retryable) throw error;
        readReason = `AgentMail could not verify the message (HTTP ${error.status}).`;
      }
      const assessed = message && await assessExternal(message, signal);
      check();
      const current = listItem(item.id);
      if (current?.messageId !== item.messageId || !automaticTargets(store).some(target => target.id === item.id)) continue;
      const senderCategory = assessed && categoryFor(assessed, item);
      if (!message?.aligned || assessed.protectedMessage || assessed.categoryConflict || assessed.decision.category !== 'marketing' ||
          (item.senderCategory && senderCategory !== item.senderCategory)) {
        saveItem(item.id, { ...current, autoCheckedMessage: item.messageId,
          emailReason: readReason ?? 'The full message did not confirm eligible marketing.',
          ...(assessed?.protectedMessage && { protected: true, status: 'protected', canAuthorize: false }) });
        store.record('review', 'The full message did not confirm eligible marketing', { provenance: liveSource });
        continue;
      }
      const analyzed = { ...current, category: 'marketing', senderCategory, aligned: true };
      saveItem(item.id, analyzed);
      if (store.preference('category', analyzed.senderCategory) !== 'remove') continue;

      const hasOneClick = message.unsubscribePost?.trim?.() === 'List-Unsubscribe=One-Click';
      const verified = hasOneClick && await verifyOneClick(analyzed, signal, check);
      check();
      if (!automaticTargets(store).some(target => target.id === item.id && target.messageId === item.messageId)) continue;
      if (verified?.candidate) {
        await sendOneClick(analyzed, verified.candidate, store, signal, check, true);
        continue;
      }

      const candidate = mailtoUnsubscribe(message);
      const digest = candidate && emailDigest(item.messageId, candidate);
      const inspected = { ...analyzed, autoCheckedMessage: item.messageId,
        ...(hasOneClick && { oneClick: { state: 'blocked', reason: verified.reason } }) };
      if (routineEmailOptOut(candidate) && (!item.emailDigest || item.emailDigest === digest)) {
        await sendEmailUnsubscribe({ ...inspected, mechanism: 'Email unsubscribe' }, candidate, store, signal, check, true);
        continue;
      }
      saveItem(item.id, { ...inspected, emailReason: 'No verified routine unsubscribe. Review the available instructions.' });
      store.record('review', 'No verified automatic opt-out for a mailing list marked Remove', {
        provenance: liveSource, category: senderCategory });
    }
  }

  return {
    userInbox, businessInbox,
    lastPoll: () => cursor(user, 'lastPoll') ?? 0,
    nextPoll,
    requestScan,
    setAutonomous,
    enableForLaunch(store) {
      if (cursor(user, 'automaticUnsubscribe') === null) setAutonomous(store, true);
    },
    status(store) {
      const items = newsletterItems();
      const protectedSenders = new Set(items.filter(item => item.protected).map(item => item.sender));
      const categoryRules = Object.fromEntries(Object.entries(preferenceDefaults)
        .map(([category, fallback]) => [category, store?.preference('category', category) ?? fallback]));
      const preferenceFor = item => protectedSenders.has(item.sender) ? 'keep' :
        item.categoryConflict ? 'review' : categoryRules[item.senderCategory] ?? 'review';
      const autonomous = autoEnabled();
      const totals = {
        automaticSubmitted: items.filter(item => item.submittedAt && item.submissionSource === 'standing-preference').length,
        kept: items.filter(item => !item.attempted && preferenceFor(item) === 'keep').length,
        review: items.filter(item => !item.submittedAt && preferenceFor(item) !== 'keep' &&
          (!autonomous || item.attempted || item.category !== 'marketing' || item.aligned === false ||
            preferenceFor(item) === 'review' || item.autoCheckedMessage === item.messageId)).length
      };
      return { configured: true, userInbox, businessInbox, lastPoll: cursor(user, 'lastPoll'),
        autonomous, categoryRules, totals, scanPending: Boolean(cursor(user, 'requestedScan')),
        lastResult: cursor(user, 'result'), newsletters: items.sort((a, b) => b.last - a.last).slice(0, 30)
          .map(item => {
            const { id, sender, category, accountEvidence, decision, mechanism, recipient, emailDigest, emailCheck, emailReason,
              authorization, status, submittedAt, postSubmission, count, provenance, senderCategory, submissionSource } = item;
            const canAuthorize = Boolean(item.canAuthorize && emailDigest);
            return { id, sender, category, accountEvidence, decision, mechanism, recipient, canAuthorize, emailDigest,
              emailCheck, emailReason, canCheckEmail: openForUnsubscribe(item) && !authorization && !canAuthorize,
              authorization, status, submittedAt, postSubmission, count, provenance, senderCategory, preference: preferenceFor(item),
              submissionSource, oneClick: oneClickReview(item),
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
      try {
        const scan = cursor(user, 'requestedScan');
        if (scan && (scan.started || now() >= nextPoll())) {
          if (!scan.started) {
            setCursor(user, 'lastPoll', now());
            scan.started = true;
            setCursor(user, 'requestedScan', scan);
          }
          let businessReceived = 0, userReceived = 0;
          if (scan.business) {
            businessReceived = await poll(business, businessInbox, summary => businessReceive(summary, signal, check), signal, check);
            scan.business = Boolean(cursor(business, 'poll'));
            setCursor(user, 'requestedScan', scan);
          }
          if (scan.inbox) {
            userReceived = await poll(user, userInbox, async summary => {
              if (emailAddress(summary.from) !== businessInbox) return externalReceive(summary, store, signal);
              const message = await fullMessage(userInbox, summary, signal, check);
              if (!controlled(message, businessInbox, userInbox)) return;
              const content = String(message.extracted_text ?? message.text ?? '').slice(0, 3000);
              await cases.receiveLive({ ...message, content, provenance: controlledSource }, { day, choose, check });
            }, signal, check);
            scan.inbox = Boolean(cursor(user, 'poll'));
          }
          setCursor(user, 'requestedScan', scan.business || scan.inbox ? scan : null);
          setCursor(user, 'result', { state: 'reachable', userReceived, businessReceived, at: now() });
        }
        await cases.advance({ ...context, profiles, day, live, choose, signal, check });
        await processOneClick(store, signal, check);
        await refreshEmailReviews(store, signal, check);
        await applyUnsubscribes(store, signal, check);
        if (!cursor(user, 'requestedScan')) await applyAutomaticUnsubscribes(store, signal, check);
      } catch (error) {
        if (error instanceof AgentMailError) setCursor(user, 'result', {
          state: error.retryable ? 'retrying' : 'blocked', operation: error.operation, status: error.status, at: now()
        });
        throw error;
      }
      const scan = cursor(user, 'requestedScan');
      if (scan) return scan.started ? now() + 100 : nextPoll();
      return newsletterItems().some(item => pendingOneClick(item) || pendingEmailCheck(item) || pendingEmailSend(item)) ||
        automaticTargets(store).length ? now() + 100 : null;
    },
    close() { user.close(); business.close(); }
  };
}
