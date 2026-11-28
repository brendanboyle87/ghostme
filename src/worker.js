import { createHash } from 'node:crypto';
import { RuleBasedClassifier, SyntheticClassifier, decisionProfileFingerprint } from './classifier.js';
import { safeUnsubscribeCandidate } from './email.js';

const localClassifier = new SyntheticClassifier();
const privateClassifier = new RuleBasedClassifier();
const protectedCategories = new Set(['finance', 'jobs', 'healthcare', 'government']);
const reserveTokens = 2048;
const preferenceCategories = new Set(['retail', 'technology', 'travel', 'finance', 'restaurant', 'jobs', 'software', 'social', 'other']);

function hash(value) {
  return createHash('sha256').update(value).digest('hex');
}

export function evidence(message) {
  const subject = String(message.subject ?? '').slice(0, 256);
  const signals = [];
  if (message.registrationHint || /\b(?:verify your email|welcome to your account|account (?:created|activated)|registration confirm)/i.test(subject)) signals.push('registration');
  if (/\b(?:password|security alert|verification code|new sign[- ]?in)\b/i.test(subject)) signals.push('security');
  if (message.transactionHint || /\b(?:receipt|invoice|order (?:confirmation|shipped|delivered)|payment (?:confirmation|received)|delivery update|account statement)\b/i.test(subject)) signals.push('transaction');
  if (/\b(?:newsletter|digest|roundup)\b/i.test(subject)) signals.push('newsletter');
  if (/\b(?:sale|offer|promotion|new arrivals|coupon|deals|discount|savings)\b/i.test(subject)) signals.push('promotion');
  if (message.folder === 'personal' || message.labels?.includes('CATEGORY_PERSONAL')) signals.push('personal');
  return signals;
}

function aggregate(messages, previousDay) {
  const groups = new Map();
  const observed = [];
  for (const message of messages) {
    const candidate = safeUnsubscribeCandidate(message);
    const signals = evidence(message);
    const guarded = protectedCategories.has(message.senderCategory) || message.important || message.protectedHint ||
      signals.some(item => ['registration', 'security', 'transaction', 'personal'].includes(item));
    const received = Date.parse(message.receivedAt);
    const id = hash(message.id);
    observed.push({ id, protected: Boolean(guarded) });
    if (!candidate.listKey || !Number.isFinite(received)) continue;
    const identity = hash(candidate.listKey);
    const prior = groups.get(identity) ?? {
      id: identity, listKey: candidate.listKey, messages: 0, unread: 0, starred: 0, signals: new Set(),
      first: received, last: received, protected: false, candidate: null, newActivity: false,
      sender: candidate.sender, domain: candidate.domain, name: message.company ?? candidate.domain,
      description: message.companyDescription ?? null,
      senderCategory: preferenceCategories.has(message.senderCategory) ? message.senderCategory : 'other'
    };
    prior.messages += 1;
    prior.unread += Number(message.read === false || message.labels?.includes('UNREAD') === true);
    prior.starred += Number(message.starred === true || message.labels?.includes('STARRED') === true);
    prior.first = Math.min(prior.first, received);
    prior.protected ||= Boolean(guarded);
    prior.newActivity ||= Number.isInteger(message.simDay) && message.simDay > previousDay;
    for (const signal of signals) prior.signals.add(signal);
    if (!prior.candidate || received >= prior.last) {
      prior.candidate = candidate;
      prior.messageId = id;
      prior.last = received;
    }
    groups.set(identity, prior);
  }
  return { observed, groups: [...groups.values()] };
}

function profileFor(group, store) {
  return {
    senderCategory: group.senderCategory,
    historicalMessages: group.messages,
    currentUnreadRatio: group.unread / group.messages,
    starredMessages: group.starred,
    recentPurchaseEvidence: group.signals.has('transaction'),
    registrationEvidence: group.signals.has('registration'),
    unsubscribeMechanismPresent: group.candidate.reason !== 'No unsubscribe header',
    oneClickPresent: group.candidate.eligible,
    messageSignals: [...group.signals],
    explicitCategoryPreference: store.preference('category', group.senderCategory),
    explicitMailingListOverride: store.preference('list', group.id),
    protectedSender: group.protected || store.kept(group.sender, group.domain)
  };
}

function policy(profile, group, decision, store) {
  const pref = profile.explicitMailingListOverride ?? profile.explicitCategoryPreference;
  const protectedDecision = ['account', 'transactional'].includes(decision.category);
  if (profile.protectedSender || protectedDecision || pref === 'keep') {
    return ['kept', 'Preserved by standing rules or protected-mail evidence', false];
  }
  if (group.starred > 0) return ['kept', 'List contains starred messages', false];
  if (group.candidate.unavailable === 'safety') return ['review', group.candidate.reason, false, 'safety'];
  if (group.candidate.unavailable === 'excluded') return null;
  if (!group.candidate.eligible) {
    return decision.category === 'marketing' || profile.unsubscribeMechanismPresent
      ? ['manual', 'This list has no verified one-click opt-out', false] : null;
  }
  const eligible = decision.category === 'marketing' && decision.confidence >= 0.85 &&
    decision.transactionalRisk <= 0.2 && (decision.preferenceMatch === 'remove' || pref === 'review');
  if (!eligible) return ['review', 'GhostMe could not confidently identify this as unwanted marketing', false, 'uncertain'];
  if (pref !== 'remove') return ['review', 'Your category preference asks for a decision', true, 'preference'];
  if (store.setting('autonomous') !== '1') return ['review', 'Automatic unsubscribe is off', true, 'preference'];
  if (decision.needsReview > 0.3) return ['review', 'The message signals need a second look', false, 'uncertain'];
  return ['queued', 'Verified marketing matched a standing remove rule', true];
}

export async function processMailbox({
  store, provider, classifier = null, guard, job, signal, now = Date.now, liveAllowance = 8,
  isCurrent = () => true, synthetic = true, observeOnly = false, onPhase = () => {}
}) {
  function check() {
    signal.throwIfAborted();
    if (guard.stopped() || !isCurrent()) {
      throw new Error('Work stopped before the next action');
    }
  }
  check();
  onPhase('discovering');
  const mailbox = await provider.listMessages({ signal });
  if (!Array.isArray(mailbox) || mailbox.length > 5000) throw new Error('Mailbox exceeds the fixture limit');
  const previousDay = Number(store.checkpoint('day') ?? -1);
  const { observed, groups } = aggregate(mailbox, previousDay);
  const added = store.rememberMessages(observed);
  onPhase('evaluating');
  const currentGroups = new Map(groups.map(group => [group.id, group]));
  let liveRemaining = liveAllowance;
  for (const group of groups) {
    check();
    const profile = profileFor(group, store);
    const fingerprint = decisionProfileFingerprint(profile);
    const prior = store.getProfile(group.id);
    let decision = prior?.fingerprint === fingerprint ? prior.decision : null;
    let fallbackAttempts = decision?.fallbackAttempts ?? 0;
    const needsRemote = !decision || fallbackAttempts === 1;
    if (needsRemote && classifier && liveRemaining > 0 && guard.connectorAvailable() && !profile.protectedSender &&
        guard.reserve(job.id, { inferences: 1, tokens: reserveTokens })) {
      liveRemaining -= 1;
      try {
        check();
        decision = await classifier.classify(profile, { signal });
        fallbackAttempts = 0;
        if (decision.usage.inputTokens > reserveTokens) {
          if (!guard.reserve(job.id, { tokens: decision.usage.inputTokens - reserveTokens })) {
            guard.pause('TypeSafe token estimate exceeded the remaining limit');
          }
        }
        check();
      } catch (error) {
        check();
        if (error.status === 402 || [401, 403].includes(error.status)) {
          guard.pause(error.status === 402 ? 'TypeSafe prepaid credit exhausted' : 'TypeSafe connector authorization failed');
          check();
        }
        if (error.retryable) guard.deferConnector(now() + Math.max(60_000, error.retryAfterMs ?? 0));
        liveRemaining = 0;
        fallbackAttempts += 1;
        decision = null;
        store.record('classifier', 'TypeSafe decision unavailable. Local rules used for this profile.');
      }
    }
    if (!decision) {
      const result = await (synthetic ? localClassifier : privateClassifier).classify(profile, { signal });
      decision = fallbackAttempts ? { ...result, fallbackAttempts } : result;
    }
    const [status, reason, eligible, reviewKind] = policy(profile, group, decision, store) ?? [];
    const data = {
      name: group.name, domain: group.domain, sender: group.sender, senderCategory: group.senderCategory,
      description: group.description, listIdentity: group.listKey.startsWith('list:') ? group.listKey.split(':').at(-1) : null,
      messages: group.messages, unreadRatio: profile.currentUnreadRatio, starredMessages: group.starred,
      first: group.first, last: group.last, preference: profile.explicitMailingListOverride ?? profile.explicitCategoryPreference,
      provenance: synthetic ? 'synthetic-history' : 'connected-metadata', registration: profile.registrationEvidence, protected: profile.protectedSender, status: status ?? 'observed', reason
    };
    store.putProfile(group.id, fingerprint, data, decision);
    if (observeOnly) continue;
    if (status && (status !== 'manual' || store.actionStatus(group.id) === 'review')) store.addAction({
      id: group.id, message: group.messageId, sender: group.sender, domain: group.domain,
      label: group.name, status: status === 'manual' ? 'kept' : status, reason, eligible, reviewKind
    });
    store.recoverAcknowledgement(group.id, group.listKey);
    if (group.newActivity && store.actionStatus(group.id) === 'complete') {
      store.record('followup', `${group.name} · Marketing returned after unsubscribe acknowledgment`, {
        subscriptionId: group.id, company: group.name, day: job.day
      });
    }
  }

  if (added) store.record(previousDay === -1 ? 'discovery' : 'monitoring',
    `${added.toLocaleString('en-US')} ${previousDay === -1 ? 'messages scanned' : 'new messages evaluated'}. GhostMe used mailbox metadata.`,
    { messages: added, profiles: groups.length, day: job.day, provenance: synthetic ? 'synthetic-history' : 'connected-metadata' });

  const pendingActions = store.queued();
  if (pendingActions.length) onPhase('cleaning');
  for (const action of pendingActions) {
    check();
    const group = currentGroups.get(action.id);
    if (!group?.candidate.eligible || group.protected || group.starred > 0 || store.kept(group.sender, group.domain) ||
        store.preference('list', group.id) === 'keep') {
      store.finishAction(action.id, false, 'The unsubscribe safety checks no longer pass', { from: 'queued', reviewKind: 'safety' });
      continue;
    }
    if (action.reason !== 'Approved for one-click unsubscribe' &&
        (store.setting('autonomous') !== '1' ||
          (store.preference('list', group.id) ?? store.preference('category', group.senderCategory)) !== 'remove')) {
      store.finishAction(action.id, false, 'Your unsubscribe preference has changed', { from: 'queued', reviewKind: 'preference' });
      continue;
    }
    if (!store.claim(action.id)) continue;
    try {
      check();
      const result = await provider.unsubscribe(group.candidate, { operationId: action.id, signal });
      const verified = result.status === 'completed' && store.companyUnsubscribed(group.listKey);
      store.finishAction(action.id, verified, verified ? 'Company acknowledged one-click unsubscribe' : result.reason);
    } catch {
      store.finishAction(action.id, false, 'Request outcome could not be confirmed');
    }
  }
  store.setCheckpoint('day', job.day);
  store.setHeartbeat(now());
  return Boolean(store.queued().length);
}
