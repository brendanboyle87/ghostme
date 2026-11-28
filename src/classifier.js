import { createHash } from 'node:crypto';
import { APIConnectionError, APIError, APITimeoutError, TypeSafeClient } from '@typesafe-ai/sdk';

const CATEGORY_CRITERIA = Object.freeze({
  marketing: 'A promotional, newsletter, event, or marketing-list message.',
  transactional: 'A receipt, bill, shipping notification, confirmation, or service update tied to a specific transaction.',
  account: 'An account creation, security, authentication, or account-status notification.',
  uncertain: 'The available metadata does not distinguish these categories reliably.',
});
const PREFERENCE_CRITERIA = Object.freeze({
  keep: 'Evidence supports retaining this communication.',
  review: 'Preference is to review, or the signals conflict.',
  remove: 'Evidence supports removing routine marketing.',
  unknown: 'The supplied evidence does not indicate a preference.',
});
const SENDER_CATEGORIES = new Set(['retail', 'technology', 'travel', 'finance', 'restaurant', 'jobs', 'software', 'social', 'other']);
const SIGNALS = ['promotion', 'newsletter', 'transaction', 'registration', 'security', 'personal'];
const PREFERENCES = new Set(['keep', 'review', 'remove']);

const ACCOUNT_SIGNAL = /\b(?:password|verification code|verify your email|security alert|new sign[- ]?in|welcome to your account|account (?:created|activated))\b/i;
const REGISTRATION_SIGNAL = /\b(?:verify your email|welcome to your account|account (?:created|activated)|registration (?:confirmation|confirmed))\b/i;
const TRANSACTION_SIGNAL = /\b(?:receipt|invoice|order (?:confirmation|number|shipped|delivered)|payment (?:received|failed|confirmation)|shipping (?:notice|update)|statement ready)\b/i;
const NEWSLETTER_SIGNAL = /\b(?:newsletter|weekly digest|roundup)\b/i;
const MARKETING_SIGNAL = /\b(?:flash sale|special offer|sale|deals|discount|promotion|new arrivals|coupon|offers|off this weekend)\b/i;
const GATEWAY_URL = /^https:\/\/api\.sprites\.dev\/v1\/gateway\/typesafe\/[A-Za-z0-9_-]{1,128}(?:\/v1\/systemone)?\/?$/;
const ZERO_USAGE = Object.freeze({ inputTokens: 0, outputTokens: 0 });

export class ClassifierError extends Error {
  constructor(code, { status, retryable = false, retryAfterMs } = {}) {
    super(status ? `TypeSafe connector ${code} (HTTP ${status})` : `TypeSafe connector ${code}`);
    this.name = 'ClassifierError';
    this.code = code;
    this.status = status;
    this.retryable = retryable;
    this.retryAfterMs = retryAfterMs;
  }
}

function signalFromSubject(subject) {
  if (typeof subject !== 'string') return [];
  const text = subject.slice(0, 512);
  if (REGISTRATION_SIGNAL.test(text)) return ['registration'];
  if (ACCOUNT_SIGNAL.test(text)) return ['security'];
  if (TRANSACTION_SIGNAL.test(text)) return ['transaction'];
  if (NEWSLETTER_SIGNAL.test(text)) return ['newsletter'];
  if (MARKETING_SIGNAL.test(text)) return ['promotion'];
  return [];
}

function count(value) {
  return Number.isSafeInteger(value) ? Math.max(0, Math.min(value, 5000)) : 0;
}

export function normalizeDecisionProfile(profile) {
  const historicalMessages = count(profile.historicalMessages ?? Number(typeof profile.subject === 'string'));
  const suppliedSignals = Array.isArray(profile.messageSignals)
    ? profile.messageSignals.slice(0, 32)
    : signalFromSubject(profile.subject);
  const messageSignals = SIGNALS.filter(signal => suppliedSignals.includes(signal));
  const explicitCategoryPreference = PREFERENCES.has(profile.explicitCategoryPreference)
    ? profile.explicitCategoryPreference : null;
  const explicitMailingListOverride = PREFERENCES.has(profile.explicitMailingListOverride)
    ? profile.explicitMailingListOverride : null;
  return {
    senderCategory: SENDER_CATEGORIES.has(profile.senderCategory) ? profile.senderCategory : 'other',
    historicalMessages,
    recentMessages: Math.min(count(profile.recentMessages), historicalMessages),
    currentUnreadRatio: probability(profile.currentUnreadRatio) ? Math.round(profile.currentUnreadRatio * 100) / 100 : null,
    starredMessages: Math.min(count(profile.starredMessages), historicalMessages),
    recentPurchaseEvidence: profile.recentPurchaseEvidence === true,
    registrationEvidence: profile.registrationEvidence === true || messageSignals.includes('registration'),
    unsubscribeMechanismPresent: profile.unsubscribeMechanismPresent === true ||
      (typeof profile.unsubscribe === 'string' && Boolean(profile.unsubscribe.trim())),
    oneClickPresent: profile.oneClickPresent === true || (typeof profile.unsubscribePost === 'string' &&
      profile.unsubscribePost.trim() === 'List-Unsubscribe=One-Click'),
    explicitCategoryPreference,
    explicitMailingListOverride,
    protectedSender: profile.protectedSender === true,
    messageSignals,
  };
}

export function decisionProfileFingerprint(profile, model = 'jev-latest') {
  return createHash('sha256').update(JSON.stringify([2, model, normalizeDecisionProfile(profile)])).digest('hex');
}

function probability(value) {
  return Number.isFinite(value) && value >= 0 && value <= 1;
}

function choice(answer, criteria) {
  return answer?.type === 'choice' && typeof answer.choice === 'string' &&
    Object.hasOwn(criteria, answer.choice) && probability(answer.confidence);
}

function noul(answer) {
  return answer?.type === 'noul' && probability(answer.noul);
}

function parseClassification(response, latencyMs) {
  const category = response?.answers?.category;
  const preferenceMatch = response?.answers?.preferenceMatch;
  const transactionalRisk = response?.answers?.transactionalRisk;
  const needsReview = response?.answers?.needsReview;
  const accountEvidence = response?.answers?.accountEvidence;
  if (!choice(category, CATEGORY_CRITERIA) || !choice(preferenceMatch, PREFERENCE_CRITERIA) ||
      !noul(transactionalRisk) || !noul(needsReview) || !noul(accountEvidence)) {
    throw new ClassifierError('returned invalid typed answers');
  }

  return {
    category: category.choice,
    confidence: category.confidence,
    transactionalRisk: transactionalRisk.noul,
    preferenceMatch: preferenceMatch.choice,
    preferenceConfidence: preferenceMatch.confidence,
    needsReview: needsReview.noul,
    accountEvidence: accountEvidence.noul,
    ...decisionTelemetry(response, latencyMs),
  };
}

function decisionTelemetry(response, latencyMs) {
  const inputTokens = response.usage?.input_tokens;
  const outputTokens = response.usage?.output_tokens;
  if (!Number.isSafeInteger(inputTokens) || inputTokens < 0 ||
      !Number.isSafeInteger(outputTokens) || outputTokens < 0 ||
      typeof response.model !== 'string' || !/^jev[-\w.]{1,80}$/.test(response.model)) {
    throw new ClassifierError('returned invalid model or usage metadata');
  }

  return {
    source: 'typesafe-sprites-connector',
    model: response.model,
    latencyMs,
    usage: { inputTokens, outputTokens },
  };
}

export class RuleBasedClassifier {
  #source;

  constructor({ synthetic = false } = {}) {
    this.#source = synthetic ? 'synthetic-rules' : 'local-rules';
  }

  async classify(profile, { signal } = {}) {
    signal?.throwIfAborted();
    const state = normalizeDecisionProfile(profile);
    const signals = new Set(state.messageSignals);
    const protectedMessage = state.protectedSender || signals.has('personal');
    const base = {
      source: this.#source, model: null, latencyMs: 0, usage: ZERO_USAGE,
      accountEvidence: state.registrationEvidence || signals.has('security') ? 1 : 0,
      preferenceMatch: state.explicitMailingListOverride ?? state.explicitCategoryPreference ?? 'unknown',
      preferenceConfidence: null,
    };
    if (state.registrationEvidence || signals.has('security')) {
      return { ...base, category: 'account', confidence: 1, transactionalRisk: 1, needsReview: 1 };
    }
    if (state.recentPurchaseEvidence || signals.has('transaction')) {
      return { ...base, category: 'transactional', confidence: 1, transactionalRisk: 1, needsReview: 1 };
    }
    if (!protectedMessage && (signals.has('promotion') || signals.has('newsletter'))) {
      return { ...base, category: 'marketing', confidence: 1, transactionalRisk: 0, needsReview: base.preferenceMatch === 'review' ? 1 : 0 };
    }
    return { ...base, category: 'uncertain', confidence: 0, transactionalRisk: 0.5, needsReview: 1 };
  }
}

export class SyntheticClassifier extends RuleBasedClassifier {
  constructor() {
    super({ synthetic: true });
  }
}

export class TypeSafeClassifier {
  #client;

  constructor({ endpoint, model = 'jev-latest', timeoutMs = 8000, fetchImpl = globalThis.fetch } = {}) {
    if (typeof endpoint !== 'string' || !GATEWAY_URL.test(endpoint)) {
      throw new ClassifierError('requires an official TypeSafeAI Sprites gateway URL');
    }
    if (typeof model !== 'string' || !/^jev[-\w.]{1,80}$/.test(model) ||
        !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60_000 ||
        typeof fetchImpl !== 'function') {
      throw new ClassifierError('has invalid configuration');
    }
    this.#client = new TypeSafeClient({
      baseURL: endpoint.replace(/(?:\/v1\/systemone)?\/?$/, ''),
      apiKey: 'sprites',
      defaultModel: model,
      timeout: timeoutMs,
      retry: { maxRetries: 0 },
      compression: false,
      logLevel: 'off',
      fetch: (url, options) => {
        const headers = new Headers(options.headers);
        // The SDK requires a placeholder, but the Sprites gateway authenticates the Sprite itself.
        headers.delete('authorization');
        return fetchImpl(url, { ...options, headers, redirect: 'error' });
      },
    });
  }

  async classify(profile, { signal } = {}) {
    const request = {
      state: normalizeDecisionProfile(profile),
      questions: {
        category: {
          type: 'choice',
          instructions: 'Which communication category best matches this aggregate mailing-list evidence?',
          criteria: CATEGORY_CRITERIA,
        },
        preferenceMatch: {
          type: 'choice',
          instructions: 'What is the likely user preference? Prefer explicit list overrides, then explicit category preferences. Unread status alone does not imply dislike.',
          criteria: PREFERENCE_CRITERIA,
        },
        transactionalRisk: {
          type: 'noul',
          instructions: 'Does this metadata suggest a transaction, account, security, or service message the recipient may need to keep?',
        },
        needsReview: {
          type: 'noul',
          instructions: 'Are uncertain, conflicting, or consequential signals present that warrant human review?',
        },
        accountEvidence: {
          type: 'noul',
          instructions: 'Does this aggregate evidence suggest the recipient has an account with the sender?',
        },
      },
    };
    const { payload, latencyMs } = await this.#ask(request, signal);
    return parseClassification(payload, latencyMs);
  }

  async choose(state, criteria, instructions, { signal } = {}) {
    const { payload, latencyMs } = await this.#ask({
      state,
      questions: { decision: { type: 'choice', criteria, instructions } },
    }, signal);
    const answer = payload.answers?.decision;
    if (!choice(answer, criteria)) throw new ClassifierError('returned invalid typed decision');
    return { choice: answer.choice, confidence: answer.confidence, ...decisionTelemetry(payload, latencyMs) };
  }

  async #ask(request, signal) {
    signal?.throwIfAborted();
    const startedAt = performance.now();
    let payload;
    try {
      payload = await this.#client.systemOne(request, { signal });
    } catch (error) {
      signal?.throwIfAborted();
      if (error instanceof APITimeoutError) throw new ClassifierError('timed out', { retryable: true });
      if (error instanceof APIConnectionError) throw new ClassifierError('could not be reached', { retryable: true });
      if (error instanceof APIError) {
        const status = error.status;
        const retryable = status === 408 || status === 429 || status >= 500;
        const retryHeader = error.headers.get('retry-after');
        const delay = /^\d+$/.test(retryHeader ?? '') ? Number(retryHeader) * 1000 : Date.parse(retryHeader) - Date.now();
        const retryAfterMs = Number.isSafeInteger(delay) && delay >= 0 ? delay : undefined;
        // Provider error bodies can include request data. Expose only bounded status information.
        throw new ClassifierError('request failed', { status, retryable, retryAfterMs });
      }
      throw new ClassifierError('request could not be prepared');
    }
    if (!payload || typeof payload !== 'object') throw new ClassifierError('returned invalid JSON');
    return { payload, latencyMs: Math.round(performance.now() - startedAt) };
  }
}
