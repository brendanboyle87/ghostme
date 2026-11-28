import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { ClassifierError, SyntheticClassifier, TypeSafeClassifier, decisionProfileFingerprint } from '../src/classifier.js';

const endpoint = 'https://api.sprites.dev/v1/gateway/typesafe/conn_fixture/v1/systemone';

function typedResponse() {
  return {
    model: 'jev-1.14.0',
    answers: {
      category: { type: 'choice', choice: 'marketing', confidence: 0.98 },
      transactionalRisk: { type: 'noul', noul: 0.02 },
      preferenceMatch: { type: 'choice', choice: 'remove', confidence: 0.94 },
      needsReview: { type: 'noul', noul: 0.01 },
      accountEvidence: { type: 'noul', noul: 0.1 },
    },
    usage: { input_tokens: 428, output_tokens: 73 },
  };
}

test('synthetic outcomes distinguish marketing, protected messages, and uncertainty', async () => {
  const classifier = new SyntheticClassifier();
  const cases = [
    ['Flash sale: this weekend', 'marketing'],
    ['Your receipt includes a promotion', 'transactional'],
    ['New sign-in: review your account', 'account'],
    ['An update from our team', 'uncertain'],
  ];
  for (const [subject, category] of cases) {
    const result = await classifier.classify({ subject });
    assert.equal(result.category, category);
    assert.equal(result.source, 'synthetic-rules');
    assert.deepEqual(result.usage, { inputTokens: 0, outputTokens: 0 });
  }
});

test('official gateway sends only bounded aggregate evidence and no credentials', async () => {
  const classifier = new TypeSafeClassifier({
    endpoint: endpoint.replace('/v1/systemone', ''),
    fetchImpl: async (url, request) => {
      assert.equal(url, endpoint);
      assert.equal(request.method, 'POST');
      assert.equal(request.redirect, 'error');
      assert(!new Headers(request.headers).has('authorization'));
      const payload = JSON.parse(request.body);
      assert.equal(payload.model, 'jev-latest');
      assert.deepEqual(payload.state, {
        senderCategory: 'retail',
        historicalMessages: 342,
        recentMessages: 6,
        currentUnreadRatio: 0.98,
        starredMessages: 0,
        recentPurchaseEvidence: false,
        registrationEvidence: false,
        unsubscribeMechanismPresent: true,
        oneClickPresent: true,
        explicitCategoryPreference: 'remove',
        explicitMailingListOverride: null,
        protectedSender: false,
        messageSignals: ['promotion'],
      });
      assert.equal(payload.questions.category.type, 'choice');
      assert.equal(payload.questions.transactionalRisk.type, 'noul');
      assert.equal(payload.questions.preferenceMatch.type, 'choice');
      assert.equal(payload.questions.needsReview.type, 'noul');
      assert.equal(payload.questions.accountEvidence.type, 'noul');
      assert.doesNotMatch(request.body, /private-email-body|private-list-token|private-message-id|customer@example.com/);
      return Response.json(typedResponse());
    },
  });

  const { latencyMs, ...result } = await classifier.classify({
    id: 'private-message-id',
    subject: 'Flash sale for customer@example.com 12341234 https://example.com/token',
    from: 'Customer <customer@example.com>',
    body: 'private-email-body',
    unsubscribe: '<https://example.com/private-list-token>',
    unsubscribePost: 'List-Unsubscribe=One-Click',
    senderCategory: 'retail',
    historicalMessages: 342,
    recentMessages: 6,
    currentUnreadRatio: 0.978,
    explicitCategoryPreference: 'remove',
    messageSignals: ['token=private-list-token', 'promotion'],
  });
  assert(Number.isSafeInteger(latencyMs) && latencyMs >= 0);
  assert.deepEqual(result, {
    category: 'marketing',
    confidence: 0.98,
    transactionalRisk: 0.02,
    preferenceMatch: 'remove',
    preferenceConfidence: 0.94,
    needsReview: 0.01,
    accountEvidence: 0.1,
    source: 'typesafe-sprites-connector',
    model: 'jev-1.14.0',
    usage: { inputTokens: 428, outputTokens: 73 },
  });
});

test('fingerprints are independent of message identifiers and change with relevant preferences', () => {
  const profile = { id: 'identifier', messageSignals: ['newsletter', 'promotion'], historicalMessages: 6 };
  assert.equal(decisionProfileFingerprint(profile), decisionProfileFingerprint({
    ...profile, id: 'another', messageSignals: ['promotion', 'newsletter', 'promotion'],
  }));
  assert.notEqual(decisionProfileFingerprint(profile), decisionProfileFingerprint({
    ...profile, explicitCategoryPreference: 'keep',
  }));
});

test('only the official TypeSafeAI connector route is accepted', () => {
  for (const url of [
    'https://api.typesafe.ai/v1/systemone',
    'http://api.sprites.dev/v1/gateway/typesafe/conn_fixture',
    'https://api.sprites.dev/v1/gateway/openrouter/conn_fixture/v1/systemone',
    'https://api.sprites.dev.example/v1/gateway/typesafe/conn_fixture/v1/systemone',
    `${endpoint}?token=secret`,
  ]) {
    assert.throws(() => new TypeSafeClassifier({ endpoint: url }), ClassifierError);
  }
});

test('gateway rejects malformed typed results and never falls back to synthetic rules', async () => {
  const response = typedResponse();
  response.answers.category.confidence = '0.99';
  const classifier = new TypeSafeClassifier({ endpoint, fetchImpl: async () => Response.json(response) });
  await assert.rejects(classifier.classify({ subject: 'Flash sale' }), /invalid typed answers/);

  response.answers.category.confidence = 0.99;
  response.usage.input_tokens = -1;
  await assert.rejects(classifier.classify({ subject: 'Flash sale' }), /invalid model or usage metadata/);
});

test('gateway failures expose a bounded status without quoting the response body', async () => {
  let requests = 0;
  const classifier = new TypeSafeClassifier({
    endpoint,
    fetchImpl: async () => {
      requests++;
      return new Response('private echoed details', { status: 429, headers: { 'retry-after': '3' } });
    },
  });
  await assert.rejects(classifier.classify({ subject: 'Flash sale' }), (error) => {
    assert(error instanceof ClassifierError);
    assert.equal(error.status, 429);
    assert.equal(error.retryable, true);
    assert.equal(error.retryAfterMs, 3000);
    assert.doesNotMatch(error.message, /private echoed details/);
    return true;
  });
  assert.equal(requests, 1, 'every retry requires a fresh worker budget reservation');
});

test('classification has a request deadline and responds to caller cancellation', async () => {
  const classifier = new TypeSafeClassifier({
    endpoint,
    timeoutMs: 15,
    fetchImpl: async (_url, { signal }) => wait(1000, undefined, { signal }),
  });
  await assert.rejects(classifier.classify({ subject: 'Flash sale' }), /timed out/);
  const controller = new AbortController();
  const request = classifier.classify({ subject: 'Flash sale' }, { signal: controller.signal });
  controller.abort(new Error('agent paused'));
  await assert.rejects(request, /agent paused/);
});
