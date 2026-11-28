import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const deploymentExpiration = '2026-12-02T05:05:00Z';
export const dayMs = 86_400_000;
export const cycleMs = 5 * 60_000;
const recurringJobMs = 6 * 60 * 60_000;
const usdPrecision = 1_000_000;
const coldStoragePerHour = 0.000027;
const hotHour = 0.0385 + 4 * 0.021875 + 0.000683;
const spendMarginUsd = 0.15;

const caps = Object.freeze({
  session: { requests: 96, advance: 120, resets: 2, cycles: 48, inferences: 16, tokens: 40_960 },
  global: { requests: 1536, advance: 1200, resets: 48, cycles: 256, inferences: 96, tokens: 245_760 }
});
const maxSessions = 24;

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

export function openGuard(filename, { now = Date.now, expiresAt = Infinity, runtimeDir = null, flyLimit = 3, followupMs = 120_000 } = {}) {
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
      generation INTEGER NOT NULL DEFAULT 1
    ) STRICT;
    CREATE TABLE IF NOT EXISTS request_windows (
      key TEXT PRIMARY KEY, bucket INTEGER NOT NULL, count INTEGER NOT NULL
    ) STRICT;
  `);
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
      limit: Math.min(flyLimit, observation.grossUsageUsd + observation.remainingAllowanceUsd),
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
    openVisit() {
      return transaction(() => {
        if (stopped() || count('*', 'visits') >= maxSessions) return null;
        const id = randomBytes(24).toString('base64url');
        const created = now();
        const expires = created + dayMs;
        db.prepare('INSERT INTO visits (id, created, expires, due, followup) VALUES (?, ?, ?, ?, ?)')
          .run(id, created, expires, created, created + followupMs);
        writeUsage.run('*', 'visits', 1);
        return id;
      });
    },
    advance(id, days) {
      return transaction(() => {
        if (!reserveInside(id, { requests: 1, advance: days })) return false;
        return Boolean(db.prepare('UPDATE visits SET day = day + ?, due = ? WHERE id = ? AND expires > ?')
          .run(days, now(), id, now()).changes);
      });
    },
    reset(id) {
      return transaction(() => {
        if (!reserveInside(id, { requests: 1, resets: 1 })) return false;
        return Boolean(db.prepare(`UPDATE visits SET generation = generation + 1, day = 0, due = ?, followup = ?
          WHERE id = ? AND expires > ?`).run(now(), now() + followupMs, id, now()).changes);
      });
    },
    due() {
      const time = now();
      return transaction(() => {
        db.prepare('UPDATE visits SET day = day + 1, due = ?, followup = ? WHERE followup > 0 AND followup <= ? AND expires > ?')
          .run(time, time + recurringJobMs, time, time);
        return db.prepare('SELECT * FROM visits WHERE expires > ? AND due > 0 AND due <= ? ORDER BY due, id LIMIT 1').get(time, time);
      });
    },
    nextDue() {
      const value = db.prepare('SELECT min(due) time FROM (SELECT due, expires FROM visits UNION ALL SELECT followup, expires FROM visits) WHERE due > 0 AND expires > ?')
        .get(now()).time;
      return value ?? null;
    },
    retiredVisits: () => db.prepare('SELECT * FROM visits WHERE expires <= ? AND generation > 0').all(now()),
    retire(id) {
      transaction(() => {
        db.prepare('UPDATE visits SET generation = 0 WHERE id = ? AND expires <= ?').run(id, now());
        db.prepare('DELETE FROM request_windows WHERE key = ?').run(id);
      });
    },
    makeDue(id) {
      db.prepare('UPDATE visits SET due = ? WHERE id = ? AND expires > ?').run(now(), id, now());
    },
    dropDue(job) {
      db.prepare(`UPDATE visits SET due = 0 WHERE id = ? AND due = ? AND generation = ? AND day = ?`)
        .run(job.id, job.due, job.generation, job.day);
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
    finishJob(lease, job, retryAfter = null) {
      transaction(() => {
        if (get('lease') !== lease) return;
        save.run('lease-until', '0');
        db.prepare('UPDATE visits SET due = ? WHERE id = ? AND due = ? AND generation = ? AND day = ?')
          .run(retryAfter ?? 0, job.id, job.due, job.generation, job.day);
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
