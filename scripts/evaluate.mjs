import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { buildPanelFixtures, safeUnsubscribeCandidate } from '../src/email.js';
import { readConfig, startApp } from '../src/server.js';
import { interpretReply, procedureFrom } from '../src/research.js';
import { preferenceDefaults } from '../src/store.js';

const dataDir = await mkdtemp(join(tmpdir(), 'ghostme-eval-'));
const app = await startApp({ config: readConfig({ PORT: '0', GHOSTME_DATA_DIR: dataDir }) });
try {
  const origin = `http://127.0.0.1:${app.server.address().port}`;
  const activation = await fetch(origin + '/api/activate', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ authorize: true })
  });
  if (activation.status !== 202) throw new Error('Could not activate evaluation session');
  const cookie = activation.headers.get('set-cookie').split(';')[0];
  const status = () => fetch(origin + '/api/status', { headers: { cookie } }).then(r => r.json());
  await app.agent.tick();
  let state = await status();
  for (let attempt = 0; attempt < 20 && (state.totals.queued || state.totals.in_flight); attempt++) {
    await delay(100);
    state = await status();
  }
  if (state.totals.queued || state.totals.in_flight) throw new Error('Evaluation did not finish processing');

  const truth = new Map();
  for (const message of buildPanelFixtures()) {
    const { listKey, eligible } = safeUnsubscribeCandidate(message);
    if (!listKey) continue;
    const id = createHash('sha256').update(listKey).digest('hex');
    const group = truth.get(id) ?? { counts: {}, safe: false, protected: false, preference: null };
    group.counts[message.groundTruth] = (group.counts[message.groundTruth] ?? 0) + 1;
    group.safe ||= eligible;
    group.protected ||= Boolean(message.protectedHint || message.important || message.starred ||
      ['account', 'personal', 'transactional'].includes(message.groundTruth));
    group.preference = preferenceDefaults[message.senderCategory];
    truth.set(id, group);
  }
  const scored = state.profiles.filter(profile => truth.has(profile.id));
  let accurate = 0;
  for (const profile of scored) {
    const [dominant] = Object.entries(truth.get(profile.id).counts).sort((a, b) => b[1] - a[1])[0];
    if (profile.decision.category === (dominant === 'personal' ? 'uncertain' : dominant)) accurate += 1;
  }
  const completed = state.actions.filter(action => action.status === 'complete');
  const safeCompleted = completed.filter(action => {
    const group = truth.get(action.id);
    return group?.safe && !group.protected && group.preference === 'remove' && group.counts.marketing;
  });
  const procedures = [
    ['<p>Personal data deletion. Email our privacy team.</p><a href="mailto:privacy@sample.example">Contact</a>', 'email'],
    ['<p>For personal data deletion, submit the privacy form.</p>', 'form'],
    ['<p>Personal data deletion. Sign in to the authenticated account portal.</p>', 'portal'],
    ['<p>For personal data deletion, you must pass identity verification before submitting.</p>', 'verification'],
    ['<p>Personal data deletion. Contact support directly for instructions.</p>', 'manual'],
    ['<p>Personal data deletion. Contact us.</p>', 'unknown'],
    ['<p>Personal data deletion. Sign in to the authenticated account portal. Email our privacy team.</p><a href="mailto:privacy@sample.example">Contact</a>', 'unknown'],
  ];
  const replies = [
    ['We received your unsubscribe request.', 'unsubscribe-acknowledged'],
    ['We removed you from the mailing list.', 'unsubscribe-completed'],
    ['We received your personal data deletion request. We expect to respond within 7 days.', 'privacy-acknowledged'],
    ['Your request is being processed.', 'processing'],
    ['We need additional information.', 'information-required'],
    ['Please verify your identity.', 'identity-required'],
    ['We rejected your personal data deletion request.', 'rejected'],
    ['We completed deletion of the simulated account’s stored personal data.', 'deletion-reported'],
    ['We received your deletion request. Please verify your identity.', 'ambiguous'],
    ['Thanks for the meeting.', 'unrelated'],
  ];
  const procedureCorrect = procedures.filter(([html, expected]) => procedureFrom(html).choice === expected).length;
  const interpretations = await Promise.all(replies.map(([body]) => interpretReply(body)));
  const replyCorrect = interpretations.filter((interpretation, index) => interpretation.category === replies[index][1]).length;
  const result = {
    mode: 'Local rules on labeled synthetic fixture profiles',
    messagesAnalyzed: state.mailCount,
    labeledProfiles: scored.length,
    correctDominantCategory: accurate,
    classificationAccuracy: accurate / scored.length,
    acknowledgedUnsubscribes: completed.length,
    unsubscribeRecommendationPrecision: safeCompleted.length / completed.length,
    protectedCategoryFalsePositives: completed.filter(item => truth.get(item.id)?.protected).length,
    protectedMessages: state.protectedCount,
    exceptions: state.totals.review ?? 0,
    reviewCategories: Object.fromEntries(Object.entries(Object.groupBy(state.actions.filter(action => action.status === 'review'),
      action => action.reviewKind ?? 'unclassified')).map(([reason, actions]) => [reason, actions.length])),
    manualOptOuts: state.profiles.filter(profile => profile.status === 'manual').length,
    privacyProcedureFixtures: { correct: procedureCorrect, total: procedures.length },
    companyReplyFixtures: { correct: replyCorrect, total: replies.length },
    inferenceRequests: 0,
    liveFallbackCount: 0,
    liveInferenceLatencyMs: null,
    estimatedInferenceUsd: 0,
    emailBodiesAccessed: state.bodiesAccessed
  };
  console.log(JSON.stringify(result, null, 2));
} finally {
  await app.close();
  await rm(dataDir, { force: true, recursive: true });
}
