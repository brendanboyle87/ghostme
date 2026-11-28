import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const deploymentExpiration = '2026-12-02T05:05:00Z';
export const defaultFlyUsageLimit = 3;
export const maximumFlyUsageLimit = 15;
export const flyFreePlanUsageLimit = 5;
export const dayMs = 86_400_000;
export const cycleMs = 5 * 60_000;
export const liveOwnerId = 'owner-agentmail';
const recurringJobMs = 6 * 60 * 60_000;
const usdPrecision = 1_000_000;
const coldStoragePerHour = 0.000027;
const hotHour = 0.0385 + 4 * 0.021875 + 0.000683;
const spendMarginUsd = 0.15;

const caps = Object.freeze({
  session: { requests: 96, advance: 120, resets: 2, cycles: 48, inferences: 16, tokens: 40_960, mailRequests: 160, mailSends: 18 },
  global: { requests: 1536, advance: 1200, resets: 48, cycles: 256, inferences: 96, tokens: 245_760, mailRequests: 180, mailSends: 20 }
});
const maxSessions = 24;
const playbackDays = [1, 4, 7, 12, 21, 30];
const finalDemoDay = playbackDays.at(-1);

function loadObject(directory, filename) {
  try {
    const value = readFileSync(join(directory, filename), 'utf8');
    return value.length <= 8192 ? JSON.parse(value) : null;
  } catch {
    return null;
  }
}

export function usableObservation(value, now) {
  if (!value || typeof value.plan !== 'string' || value.plan.toLowerCase() !== 'free') return null;
  const observedAt = Date.parse(value.observedAt);
  const cycleEnd = Date.parse(value.cycleEnd);
  if (!(observedAt <= now && now - observedAt <= dayMs && cycleEnd > now)) return null;
  if (!(Number.isFinite(value.grossUsageUsd) && value.grossUsageUsd >= 0 &&
        Number.isFinite(value.remainingAllowanceUsd) && value.remainingAllowanceUsd > 0)) return null;
  return { ...value, observedAt, cycleEnd };
}

export function openGuard(filename, {
  now = Date.now, expiresAt = Infinity, runtimeDir = null, flyLimit = defaultFlyUsageLimit, followupMs = 120_000, playbackIntervalMs = 25_000
} = {}) {
  if (filename !== ':memory:') mkdirSync(dirname(filename), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(filename);
  db.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = FULL;
    CREATE TABLE IF NOT EXISTS service (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS usage (
      owner TEXT NOT NULL, kind TEXT NOT NULL, count INTEGER NOT NULL,
      PRIMARY KEY (owner, kind)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS visits (
      id TEXT PRIMARY KEY, created INTEGER NOT NULL, expires INTEGER NOT NULL,
      day INTEGER NOT NULL DEFAULT 0, due INTEGER NOT NULL, followup INTEGER NOT NULL,
      generation INTEGER NOT NULL DEFAULT 1, agent_paused INTEGER NOT NULL DEFAULT 0
    ) STRICT;
    CREATE TABLE IF NOT EXISTS request_windows (
      key TEXT PRIMARY KEY, bucket INTEGER NOT NULL, count INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS playback (
      id TEXT PRIMARY KEY, state TEXT NOT NULL, next INTEGER NOT NULL, deadline INTEGER NOT NULL,
      remaining INTEGER NOT NULL, completed INTEGER
    ) STRICT;
  `);
  if (!db.prepare('PRAGMA table_info(visits)').all().some(column => column.name === 'agent_paused')) {
    db.exec('ALTER TABLE visits ADD COLUMN agent_paused INTEGER NOT NULL DEFAULT 0');
  }
  const read = db.prepare('SELECT value FROM service WHERE key = ?');
  const save = db.prepare('INSERT INTO service VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  const readUsage = db.prepare('SELECT count FROM usage WHERE owner = ? AND kind = ?');
  const writeUsage = db.prepare(`INSERT INTO usage VALUES (?, ?, ?) ON CONFLICT(owner, kind)
    DO UPDATE SET count = usage.count + excluded.count`);
  const get = key => read.get(key)?.value ?? null;
  const count = (owner, kind) => readUsage.get(owner, kind)?.count ?? 0;

  function transaction(operation) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = operation();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function pause(reason) {
    if (!get('stop')) save.run('stop', reason);
    return get('stop');
  }

  function cost(extraUsd = 0) {
    if (!runtimeDir) return { estimate: 0, limit: flyLimit };
    const time = now();
    const observation = usableObservation(loadObject(runtimeDir, 'billing.json'), time);
    if (!observation) return null;
    const remainingHours = Math.max(0, (Math.min(expiresAt, observation.cycleEnd) - time) / 3_600_000);
    const incremental = count('*', 'fly-micro') / usdPrecision + remainingHours * coldStoragePerHour + extraUsd;
    return {
      estimate: observation.grossUsageUsd + incremental + spendMarginUsd,
      limit: Math.min(flyLimit, flyFreePlanUsageLimit, observation.grossUsageUsd + observation.remainingAllowanceUsd),
      observedAt: observation.observedAt
    };
  }

  function stopped(extraUsd = 0) {
    if (now() >= expiresAt) {
      if (!get('expired')) save.run('expired', String(now()));
      return 'Deployment expired';
    }
    if (get('expired')) return 'Deployment expired';
    const marker = runtimeDir && loadObject(runtimeDir, 'shutdown.json');
    if (marker) return pause('Deployment shut down by owner controls');
    const prior = get('stop');
    if (prior) return prior;
    const money = cost(extraUsd);
    if (!money) return pause('Billing observation is missing, stale, or outside the Free plan');
    if (money.estimate >= money.limit) return pause('Estimated gross Fly usage reached the cutoff');
    return null;
  }

  function reserveInside(id, units) {
    if (stopped()) return false;
    for (const [kind, value] of Object.entries(units)) {
      if (!Object.hasOwn(caps.global, kind) || !Number.isSafeInteger(value) || value < 1) {
        throw new Error('Invalid resource reservation');
      }
      if (count('*', kind) + value > caps.global[kind]) {
        pause('Global demo quota reached');
        return false;
      }
      if (count(id, kind) + value > caps.session[kind]) return false;
    }
    for (const [kind, value] of Object.entries(units)) {
      writeUsage.run('*', kind, value);
      writeUsage.run(id, kind, value);
    }
    return true;
  }

  const visit = db.prepare('SELECT * FROM visits WHERE id = ? AND expires > ?');
  const playbackFor = db.prepare('SELECT * FROM playback WHERE id = ?');
  const writePlayback = db.prepare(`INSERT INTO playback VALUES (?, 'playing', ?, ?, 0, NULL)
    ON CONFLICT(id) DO UPDATE SET state='playing', next=excluded.next, deadline=excluded.deadline, remaining=0, completed=NULL`);

  function beginPlayback(id, time) {
    writePlayback.run(id, time + playbackIntervalMs, time + playbackIntervalMs * playbackDays.length + 60_000);
  }

  function advanceVisit(current, target, time) {
    db.prepare('UPDATE visits SET day = ?, due = ? WHERE id = ?').run(target, time, current.id);
    if (target === finalDemoDay) {
      db.prepare(`UPDATE playback SET state='finishing', next=0 WHERE id=? AND state IN ('playing','paused')`).run(current.id);
    } else {
      db.prepare(`UPDATE playback SET next=? WHERE id=? AND state='playing'`).run(time + playbackIntervalMs, current.id);
    }
  }

  function schedulePlayback(time) {
    db.prepare(`UPDATE playback SET state='limited', next=0 WHERE state='playing' AND deadline <= ?
      AND id IN (SELECT id FROM visits WHERE agent_paused=0)`).run(time);
    const ready = db.prepare(`SELECT v.* FROM visits v JOIN playback p ON p.id=v.id
      WHERE v.expires > ? AND v.agent_paused=0 AND v.due=0 AND p.state='playing' AND p.next <= ?
      ORDER BY p.next, v.id LIMIT 1`).get(time, time);
    if (!ready) return;
    const target = playbackDays.find(day => day > ready.day);
    if (!target || !reserveInside(ready.id, { advance: target - ready.day })) {
      db.prepare(`UPDATE playback SET state='limited', next=0 WHERE id=?`).run(ready.id);
      return;
    }
    advanceVisit(ready, target, time);
  }

  return {
    close: () => db.close(),
    stopped,
    pause,
    visit: id => id && visit.get(id, now()),
    reserve: (id, units) => transaction(() => reserveInside(id, units)),
    connectorAvailable: () => Number(get('connector-cooldown-until')) <= now(),
    deferConnector(until) {
      transaction(() => {
        if (until > Number(get('connector-cooldown-until'))) save.run('connector-cooldown-until', String(until));
      });
    },
    allowPublicRequest(id) {
      return transaction(() => {
        const bucket = Math.floor(now() / 60_000);
        const meter = db.prepare(`INSERT INTO request_windows VALUES (?, ?, 1) ON CONFLICT(key) DO UPDATE SET
          count = CASE WHEN bucket = excluded.bucket THEN count + 1 ELSE 1 END,
          bucket = excluded.bucket RETURNING count`);
        const globallyAccepted = meter.get('*', bucket).count <= 180;
        return globallyAccepted && (!id || meter.get(id, bucket).count <= 40);
      });
    },
    enableLiveOwner() {
      return transaction(() => {
        if (stopped()) return false;
        const time = now();
        const expires = Number.isSafeInteger(expiresAt) ? expiresAt : Number.MAX_SAFE_INTEGER;
        return Boolean(db.prepare('INSERT OR IGNORE INTO visits (id,created,expires,due,followup) VALUES (?,?,?,?,0)')
          .run(liveOwnerId, time, expires, time).changes || visit.get(liveOwnerId, time));
      });
    },
    requestLiveCycle({ days = 0, earliest = now() } = {}) {
      return transaction(() => {
        if (stopped() || !Number.isSafeInteger(days) || days < 0 || days > 7) return false;
        const current = visit.get(liveOwnerId, now());
        if (!current || current.agent_paused || current.day + days > 30 ||
            (days > 0 && !reserveInside(liveOwnerId, { advance: days }))) return false;
        const due = Math.max(now(), earliest);
        db.prepare('UPDATE visits SET day = day + ?, due = ? WHERE id = ?')
          .run(days, current.due ? Math.min(current.due, due) : due, liveOwnerId);
        return true;
      });
    },
    openVisit({ playback = false } = {}) {
      return transaction(() => {
        if (stopped() || count('*', 'visits') >= maxSessions) return null;
        const id = randomBytes(24).toString('base64url');
        const created = now();
        const expires = created + dayMs;
        db.prepare('INSERT INTO visits (id, created, expires, due, followup) VALUES (?, ?, ?, ?, ?)')
          .run(id, created, expires, created, playback ? 0 : created + followupMs);
        if (playback) beginPlayback(id, created);
        writeUsage.run('*', 'visits', 1);
        return id;
      });
    },
    advance(id, days) {
      return transaction(() => {
        const time = now();
        const current = visit.get(id, time);
        if (!current || current.agent_paused) return false;
        const playing = ['playing', 'paused', 'finishing'].includes(playbackFor.get(id)?.state);
        const target = playing ? Math.min(finalDemoDay, current.day + days) : current.day + days;
        if (target <= current.day || !reserveInside(id, { requests: 1, advance: target - current.day })) return false;
        advanceVisit(current, target, time);
        return true;
      });
    },
    reset(id, { playback = false } = {}) {
      return transaction(() => {
        if (!reserveInside(id, { requests: 1, resets: 1 })) return false;
        const time = now();
        const updated = db.prepare(`UPDATE visits SET generation = generation + 1, day = 0, due = ?, followup = ?, agent_paused=0
          WHERE id = ? AND expires > ?`).run(time, playback ? 0 : time + followupMs, id, time).changes;
        if (!updated) return false;
        if (playback) beginPlayback(id, time);
        else db.prepare('DELETE FROM playback WHERE id = ?').run(id);
        return true;
      });
    },
    playback(id) {
      const run = playbackFor.get(id);
      return run ? { state: run.state, totalDays: finalDemoDay, completedAt: run.completed, nextAt: run.next || null } : null;
    },
    changePlayback(id, action) {
      return transaction(() => {
        const time = now();
        const run = playbackFor.get(id);
        const current = visit.get(id, time);
        if (!current || !run) return false;
        if (action === 'pause' && run.state === 'playing' && reserveInside(id, { requests: 1 })) {
          db.prepare(`UPDATE playback SET state='paused', next=0, remaining=max(0, deadline-?) WHERE id=?`).run(current.agent_paused || time, id);
          return true;
        }
        if (action === 'resume' && !current.agent_paused && run.state === 'paused' && run.remaining > 0 && reserveInside(id, { requests: 1 })) {
          db.prepare(`UPDATE playback SET state='playing', next=?, deadline=? WHERE id=?`)
            .run(time + playbackIntervalMs, time + run.remaining, id);
          db.prepare('UPDATE visits SET due=? WHERE id=? AND due=0').run(time, id);
          return true;
        }
        return false;
      });
    },
    changeAgentPause(id, paused) {
      return transaction(() => {
        const time = now();
        const current = visit.get(id, time);
        if (!current || stopped()) return false;
        if (paused === Boolean(current.agent_paused)) return true;
        db.prepare('UPDATE visits SET agent_paused=? WHERE id=?').run(paused ? time : 0, id);
        if (!paused) {
          const elapsed = Math.max(0, time - current.agent_paused);
          db.prepare(`UPDATE playback SET deadline=deadline+?, next=next+? WHERE id=? AND state='playing'`)
            .run(elapsed, elapsed, id);
        }
        return true;
      });
    },
    playbackHoldUntil() {
      const time = now();
      return db.prepare(`SELECT max(p.deadline) deadline FROM playback p JOIN visits v ON v.id=p.id
        WHERE p.state='playing' AND v.agent_paused=0 AND p.next <= ? AND p.deadline > ? AND v.expires > ?`)
        .get(time + playbackIntervalMs + 1_000, time, time).deadline ?? 0;
    },
    due() {
      const time = now();
      return transaction(() => {
        if (stopped()) return null;
        schedulePlayback(time);
        db.prepare('UPDATE visits SET day = day + 1, due = ?, followup = ? WHERE agent_paused=0 AND followup > 0 AND followup <= ? AND expires > ?')
          .run(time, time + recurringJobMs, time, time);
        return db.prepare('SELECT * FROM visits WHERE expires > ? AND agent_paused=0 AND due > 0 AND due <= ? ORDER BY due, id LIMIT 1').get(time, time);
      });
    },
    nextDue() {
      const value = db.prepare(`SELECT min(due) time FROM (
        SELECT due, expires FROM visits WHERE agent_paused=0 UNION ALL SELECT followup, expires FROM visits WHERE agent_paused=0 UNION ALL
        SELECT min(p.next, p.deadline), v.expires FROM playback p JOIN visits v ON v.id=p.id
          WHERE p.state='playing' AND v.agent_paused=0 AND v.due=0
      ) WHERE due > 0 AND expires > ?`)
        .get(now()).time;
      return value ?? null;
    },
    retiredVisits: () => db.prepare('SELECT * FROM visits WHERE expires <= ? AND generation > 0').all(now()),
    retire(id) {
      transaction(() => {
        db.prepare('UPDATE visits SET generation = 0 WHERE id = ? AND expires <= ?').run(id, now());
        db.prepare('DELETE FROM request_windows WHERE key = ?').run(id);
        db.prepare('DELETE FROM playback WHERE id = ?').run(id);
      });
    },
    makeDue(id) {
      db.prepare('UPDATE visits SET due = ? WHERE id = ? AND expires > ?').run(now(), id, now());
    },
    dropDue(job) {
      transaction(() => {
        const changed = db.prepare('UPDATE visits SET due=0 WHERE id=? AND due=? AND generation=? AND day=?')
          .run(job.id, job.due, job.generation, job.day).changes;
        if (changed) db.prepare(`UPDATE playback SET state='limited', next=0 WHERE id=? AND state IN ('playing','finishing')`).run(job.id);
      });
    },
    startJob(id) {
      const jobCost = hotHour * cycleMs / 3_600_000;
      return transaction(() => {
        const time = now();
        if (Number(get('lease-until')) > time || stopped(jobCost)) return null;
        if (!reserveInside(id, { cycles: 1 })) return null;
        const lease = randomBytes(16).toString('hex');
        save.run('lease', lease);
        save.run('lease-until', String(time + cycleMs));
        if (runtimeDir) writeUsage.run('*', 'fly-micro', Math.ceil(jobCost * usdPrecision));
        return lease;
      });
    },
    finishJob(lease, job, retryAfter = null, succeeded = true) {
      transaction(() => {
        if (get('lease') !== lease) return;
        save.run('lease-until', '0');
        const changed = db.prepare('UPDATE visits SET due = ? WHERE id = ? AND due = ? AND generation = ? AND day = ?')
          .run(retryAfter ?? 0, job.id, job.due, job.generation, job.day).changes;
        if (changed && !retryAfter && !succeeded) {
          db.prepare(`UPDATE playback SET state='failed', next=0 WHERE id=? AND state IN ('playing','finishing')`).run(job.id);
        } else if (changed && !retryAfter && job.day === finalDemoDay) {
          db.prepare(`UPDATE playback SET state='complete', completed=? WHERE id=? AND state='finishing'`).run(now(), job.id);
        }
      });
    },
    leaseUntil: () => Number(get('lease-until')),
    remainingUntilExpiry: () => expiresAt - now(),
    snapshot(id) {
      const reason = stopped();
      return {
        state: reason === 'Deployment expired' ? 'expired' : reason ? 'budget-paused' : 'active',
        reason,
        fly: cost(),
        usedTokens: count('*', 'tokens'),
        remainingTokens: caps.session.tokens - count(id ?? '', 'tokens'),
        limits: caps
      };
    }
  };
}
