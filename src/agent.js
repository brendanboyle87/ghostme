import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { openStore } from './store.js';
import { openCases } from './cases.js';
import { processMailbox } from './worker.js';
import { SyntheticEmail } from './email.js';
import { decisionRunner } from './research.js';
import { cycleMs, liveOwnerId } from './guard.js';

export function createAgent({ guard, dataDir, companies, classifier, live, hold, now = Date.now, deployed, onError }) {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const stores = new Map();
  const cases = new Map();
  const stopped = new AbortController();
  let timer;
  let active;

  function storeFor(visit) {
    const name = `${visit.id}-${visit.generation}.sqlite`;
    if (!stores.has(name)) stores.set(name, openStore(join(dataDir, name), { now }));
    return stores.get(name);
  }

  function casesFor(visit) {
    const name = `${visit.id}-${visit.generation}.sqlite`;
    if (!cases.has(name)) {
      storeFor(visit);
      cases.set(name, openCases(join(dataDir, name), { now }));
    }
    return cases.get(name);
  }

  function dispose(visit) {
    const name = `${visit.id}-${visit.generation}.sqlite`;
    const store = stores.get(name);
    if (active && store === active.store) return;
    cases.get(name)?.close();
    cases.delete(name);
    store?.close();
    stores.delete(name);
    for (const suffix of ['', '-wal', '-shm']) rmSync(join(dataDir, name + suffix), { force: true });
  }

  function unsubscribe({ sessionId, generation, listKey, operationId, day }) {
    const visit = guard.visit(sessionId);
    if (guard.stopped() || !visit || visit.agent_paused || visit.generation !== generation) return { status: 'inactive-session' };
    return storeFor(visit).recordCompanyUnsubscribe(listKey, operationId, day);
  }

  function companyPrivacy(event) {
    const visit = guard.visit(event.sessionId);
    if (guard.stopped() || !visit || visit.agent_paused || visit.generation !== event.generation || event.day > visit.day) {
      return { status: 'unavailable' };
    }
    return casesFor(visit).companyOperation(event);
  }

  async function maintainPlaybackHold() {
    if (!hold) return;
    const remaining = Math.min(guard.playbackHoldUntil() - now(), guard.remainingUntilExpiry());
    if (stopped.signal.aborted || guard.stopped() || remaining <= 0) await hold.release?.();
    else await hold.refresh?.(Math.min(remaining, 55_000));
  }

  async function execute(job, lease, store, setPhase) {
    const timeout = AbortSignal.timeout(cycleMs - 250);
    const signal = AbortSignal.any([timeout, stopped.signal]);
    const isCurrent = () => {
      const visit = guard.visit(job.id);
      return visit && !visit.agent_paused && visit.generation === job.generation;
    };
    let retry = null;
    let succeeded = false;
    try {
      store.recoverActions();
      await hold?.refresh?.(Math.min(cycleMs, job.expires - now(), guard.remainingUntilExpiry()));
      const provider = new SyntheticEmail({
        sessionId: job.id,
        generation: job.generation,
        day: job.day,
        baseUrl: companies.baseUrl,
        actionToken: companies.actionToken,
        subscription: (_company, listKey) => store.companySubscription(listKey)
      });
      const ownerJob = job.id === liveOwnerId;
      const check = () => {
        signal.throwIfAborted();
        if (guard.stopped() || !isCurrent()) throw new Error('Worker no longer authorized');
      };
      if (ownerJob && !live) {
        succeeded = true;
        return;
      }
      const needsAnotherCycle = (!ownerJob || store.checkpoint('day') === undefined) && await processMailbox({
        store, provider, classifier, guard, job, signal, now, isCurrent,
        liveAllowance: ownerJob ? 3 : job.day < 7 ? 2 : 0, observeOnly: ownerJob, onPhase: setPhase
      });
      const playback = guard.playback(job.id);
      if (!guard.stopped() && isCurrent() && (ownerJob || !playback || job.day >= 7)) {
        setPhase('investigating');
        const caseStore = casesFor(job);
        const previous = new Map(caseStore.list().map(item => [item.id, item.history.length]));
        const choose = decisionRunner({ classifier, guard, owner: job.id, signal, now, record(decision) {
          store.record('classifier', 'TypeSafe supplied a structured decision', {
            model: decision.model, latencyMs: decision.latencyMs, usage: decision.usage, source: decision.source
          });
        } });
        const profiles = store.snapshot().profiles;
        const context = { sessionId: job.id, generation: job.generation, baseUrl: ownerJob ? companies.liveBaseUrl : companies.baseUrl,
          actionToken: companies.actionToken };
        if (ownerJob) retry = await live.cycle({ cases: caseStore, store, context, profiles, day: job.day, choose, signal, check });
        else await caseStore.advance({ ...context, profiles, day: job.day, signal, choose, check });
        for (const item of caseStore.list()) {
          for (const event of item.history.slice(previous.get(item.id) ?? 0)) {
            const authorized = ['awaiting-response', 'provider-reports-completion'].includes(event.status);
            store.record('privacy', `${item.company} · ${event.detail}`, {
              caseId: item.id, company: item.company, status: event.status, provenance: item.provenance, transport: item.transport,
              authorization: authorized ? 'You approved the exact privacy draft and follow-up scope' : 'Standing privacy mission'
            });
          }
        }
      }
      succeeded = true;
      store.setCheckpoint('failed', 0);
      if (needsAnotherCycle) retry = now() + 100;
    } catch (error) {
      if (!stopped.signal.aborted && guard.visit(job.id)?.agent_paused) {
        retry = now();
      } else if (!stopped.signal.aborted && !guard.stopped() && isCurrent()) {
        const attempts = Number(store.checkpoint('attempts') ?? 0) + 1;
        store.setCheckpoint('attempts', attempts);
        if (attempts <= 2 && error.retryable !== false) retry = now() + (job.id === liveOwnerId ? 30_000 : 5000) * attempts;
        if (!retry) store.setCheckpoint('failed', 1);
        store.record('error', attempts <= 2 ? 'Worker interrupted. It will retry from its checkpoint.' :
          'Worker reached its retry limit. Review required.');
        if (!timeout.aborted) onError(error);
      }
    } finally {
      if (!retry || succeeded) store.setCheckpoint('attempts', 0);
      guard.finishJob(lease, job, retry, succeeded);
      try {
        await maintainPlaybackHold();
      } catch (error) {
        onError(error);
      }
    }
  }

  function queueNext() {
    clearTimeout(timer);
    if (stopped.signal.aborted || guard.stopped()) return;
    const next = guard.nextDue();
    if (next === null || (deployed && next - now() > 15_000 && guard.playbackHoldUntil() <= now())) return;
    timer = setTimeout(() => void tick(), Math.max(0, next - now(), guard.leaseUntil() - now()));
  }

  function tick() {
    if (active) return active.work;
    for (const visit of guard.retiredVisits()) {
      dispose(visit);
      guard.retire(visit.id);
    }
    if (stopped.signal.aborted || guard.stopped()) return maintainPlaybackHold().catch(onError);
    const job = guard.due();
    if (!job) {
      queueNext();
      return maintainPlaybackHold().catch(onError);
    }
    const lease = guard.startJob(job.id);
    if (!lease) {
      if (!guard.stopped() && guard.leaseUntil() <= now()) guard.dropDue(job);
      queueNext();
      return maintainPlaybackHold().catch(onError);
    }
    const store = storeFor(job);
    const run = { job, store, phase: 'initializing', work: null };
    active = run;
    run.work = execute(job, lease, store, phase => { run.phase = phase; }).catch(onError).finally(() => {
      active = undefined;
      if (guard.visit(job.id)?.generation !== job.generation) dispose(job);
      queueNext();
    });
    return run.work;
  }

  return {
    storeFor,
    casesFor,
    dispose,
    unsubscribe,
    companyPrivacy,
    phaseFor(visit) {
      if (visit.agent_paused) return 'paused';
      if (active?.job.id === visit.id && active.job.generation === visit.generation) return active.phase;
      if (visit.due && visit.due <= now()) return 'queued';
      return storeFor(visit).checkpoint('failed') === '1' ? 'failed' : 'idle';
    },
    tick,
    async stop() {
      stopped.abort();
      clearTimeout(timer);
      await active?.work;
      await maintainPlaybackHold().catch(onError);
      for (const caseStore of cases.values()) caseStore.close();
      cases.clear();
      for (const store of stores.values()) store.close();
      stores.clear();
    }
  };
}
