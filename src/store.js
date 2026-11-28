import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const preferenceDefaults = Object.freeze({
  retail: 'remove', technology: 'keep', travel: 'keep', finance: 'keep',
  restaurant: 'remove', jobs: 'keep', software: 'remove', social: 'review', other: 'review'
});

export function openStore(filename, { autonomous = true, now = Date.now } = {}) {
  if (filename !== ':memory:') mkdirSync(dirname(filename), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(filename);
  db.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = FULL;
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS mail (
      id TEXT PRIMARY KEY, sender TEXT NOT NULL, domain TEXT NOT NULL, subject TEXT NOT NULL,
      category TEXT NOT NULL, confidence REAL NOT NULL, classifier TEXT NOT NULL,
      disposition TEXT NOT NULL, observed INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS actions (
      id TEXT PRIMARY KEY, message TEXT NOT NULL, sender TEXT NOT NULL, domain TEXT NOT NULL,
      label TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN
        ('queued', 'in_flight', 'complete', 'review', 'kept')), reason TEXT NOT NULL,
      eligible INTEGER NOT NULL CHECK (eligible IN (0, 1)), updated INTEGER NOT NULL, review_kind TEXT
    ) STRICT;
    CREATE TABLE IF NOT EXISTS keep (
      kind TEXT NOT NULL CHECK (kind IN ('sender', 'domain')), value TEXT NOT NULL,
      created INTEGER NOT NULL, PRIMARY KEY(kind, value)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY, kind TEXT NOT NULL, note TEXT NOT NULL, created INTEGER NOT NULL, details TEXT
    ) STRICT;
    CREATE TABLE IF NOT EXISTS spend (
      id INTEGER PRIMARY KEY, units INTEGER NOT NULL CHECK (units > 0), created INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, data TEXT NOT NULL, decision TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS rules (
      kind TEXT NOT NULL CHECK (kind IN ('category', 'list')), key TEXT NOT NULL,
      preference TEXT NOT NULL CHECK (preference IN ('keep', 'review', 'remove')), PRIMARY KEY(kind, key)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS deferrals (
      kind TEXT NOT NULL, entity TEXT NOT NULL, until_day INTEGER NOT NULL, PRIMARY KEY(kind, entity)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS simulated_unsubscribes (
      list TEXT PRIMARY KEY, operation TEXT NOT NULL UNIQUE, created INTEGER NOT NULL, day INTEGER NOT NULL
    ) STRICT;
  `);
  if (!db.prepare('PRAGMA table_info(actions)').all().some(column => column.name === 'review_kind')) {
    db.exec(`ALTER TABLE actions ADD COLUMN review_kind TEXT;
      UPDATE actions SET review_kind = CASE
        WHEN eligible = 1 THEN 'preference'
        WHEN reason LIKE '%signature%' OR reason LIKE '%HTTPS destination%' THEN 'safety'
        WHEN reason LIKE 'Classification%' THEN 'uncertain'
        WHEN reason LIKE '%manual unsubscribe%' THEN 'manual'
        ELSE 'verification'
      END WHERE status = 'review'`);
  }
  if (!db.prepare('PRAGMA table_info(events)').all().some(column => column.name === 'details')) {
    db.exec('ALTER TABLE events ADD COLUMN details TEXT');
  }

  const getSetting = db.prepare('SELECT value FROM settings WHERE key = ?');
  const saveSetting = db.prepare(`INSERT INTO settings VALUES (?, ?) ON CONFLICT(key)
    DO UPDATE SET value = excluded.value`);
  db.prepare('INSERT OR IGNORE INTO settings VALUES (?, ?)').run('autonomous', autonomous ? '1' : '0');
  db.prepare(`INSERT OR IGNORE INTO settings VALUES ('mission', 'v1')`).run();
  const note = db.prepare('INSERT INTO events (kind, note, created, details) VALUES (?, ?, ?, ?)');
  const record = (kind, detail, evidence) => note.run(kind, detail, now(), evidence ? JSON.stringify(evidence) : null);
  const setting = key => getSetting.get(key)?.value;
  const transaction = work => {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  };

  function addMail(mail, action) {
    return transaction(() => {
      const result = db.prepare('INSERT OR IGNORE INTO mail VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
        mail.id, mail.sender, mail.domain, mail.subject, mail.category, mail.confidence,
        mail.classifier, mail.disposition, now()
      );
      if (!result.changes || !action) return;
      const actionResult = db.prepare(`INSERT OR IGNORE INTO actions
        (id, message, sender, domain, label, status, reason, eligible, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
        action.id, mail.id, mail.sender, mail.domain, mail.subject, action.status, action.reason,
        action.eligible ? 1 : 0, now()
      );
      if (actionResult.changes && action.status === 'review') record('review', action.reason);
    });
  }

  function setPreference(kind, value, enabled) {
    transaction(() => {
      if (enabled) {
        db.prepare('INSERT OR IGNORE INTO keep VALUES (?, ?, ?)').run(kind, value, now());
        db.prepare(`UPDATE actions SET status = 'kept', reason = 'Matches a keep preference', review_kind = NULL, updated = ?
          WHERE status IN ('queued', 'review') AND
          ((? = 'sender' AND sender = ?) OR (? = 'domain' AND domain = ?))`).run(now(), kind, value, kind, value);
      } else {
        db.prepare('DELETE FROM keep WHERE kind = ? AND value = ?').run(kind, value);
      }
      record('preference', enabled ? 'Keep preference saved' : 'Keep preference removed');
    });
  }

  const spentUnits = () => db.prepare('SELECT coalesce(sum(units), 0) total FROM spend').get().total;
  const readRule = db.prepare('SELECT preference FROM rules WHERE kind = ? AND key = ?');
  function trip(reason) {
    if (setting('stopped')) return;
    saveSetting.run('stopped', reason);
    record('guard', reason);
  }

  return {
    close: () => db.close(),
    setting,
    record,
    setHeartbeat: time => saveSetting.run('heartbeat', String(time)),
    setCheckpoint: (key, value) => saveSetting.run(`checkpoint-${key}`, String(value)),
    checkpoint: key => setting(`checkpoint-${key}`),
    addMail,
    rememberMessages(mail) {
      const insert = db.prepare(`INSERT OR IGNORE INTO mail VALUES (?, '', '', '', '', 0, '', ?, ?)`);
      return transaction(() => {
        let added = 0;
        for (const item of mail) added += insert.run(item.id, item.protected ? 'protected' : 'preserved', now()).changes;
        return added;
      });
    },
    getProfile(id) {
      const profile = db.prepare('SELECT * FROM profiles WHERE id = ?').get(id);
      return profile && { fingerprint: profile.fingerprint, data: JSON.parse(profile.data), decision: JSON.parse(profile.decision) };
    },
    putProfile(id, fingerprint, data, decision) {
      db.prepare(`INSERT INTO profiles VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE
        SET fingerprint = excluded.fingerprint, data = excluded.data, decision = excluded.decision`)
        .run(id, fingerprint, JSON.stringify(data), JSON.stringify(decision));
    },
    addAction(action) {
      return transaction(() => {
        const result = db.prepare(`INSERT INTO actions VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET message = excluded.message, status = excluded.status,
            reason = excluded.reason, eligible = excluded.eligible, updated = excluded.updated, review_kind = excluded.review_kind
          WHERE actions.status = 'review' AND coalesce(actions.review_kind, '') != 'verification'
            AND (actions.status != excluded.status OR actions.reason != excluded.reason OR actions.eligible != excluded.eligible)`).run(
          action.id, action.message, action.sender, action.domain, action.label, action.status, action.reason,
          action.eligible ? 1 : 0, now(), action.reviewKind ?? null
        );
        if (result.changes) record(action.status, `${action.label} · ${action.reason}`, {
          subscriptionId: action.id, company: action.label, reason: action.reason
        });
        return Boolean(result.changes);
      });
    },
    actionStatus: id => db.prepare('SELECT status FROM actions WHERE id = ?').get(id)?.status,
    deferDecision(kind, id, day) {
      if (day === null) db.prepare('DELETE FROM deferrals WHERE kind=? AND entity=?').run(kind, id);
      else db.prepare(`INSERT INTO deferrals VALUES (?, ?, ?) ON CONFLICT(kind,entity)
        DO UPDATE SET until_day=excluded.until_day`).run(kind, id, day);
    },
    recoverAcknowledgement(id, list) {
      transaction(() => {
        const acknowledgment = db.prepare('SELECT 1 FROM simulated_unsubscribes WHERE list = ? AND operation = ?')
          .get(list, id);
        if (!acknowledgment) return;
        const result = db.prepare(`UPDATE actions SET status = 'complete', reason = 'Verified prior company acknowledgment', review_kind = NULL, updated = ?
          WHERE id = ? AND status = 'review' AND reason = 'Interrupted action may already have reached the sender'`).run(now(), id);
        if (result.changes) record('unsubscribe', 'Verified company acknowledgment following restart');
      });
    },
    preference: (kind, value) => readRule.get(kind, value)?.preference ??
      (kind === 'category' ? preferenceDefaults[value] ?? 'review' : null),
    setRule(kind, value, decision) {
      transaction(() => {
        db.prepare(`INSERT INTO rules VALUES (?, ?, ?) ON CONFLICT(kind, key)
          DO UPDATE SET preference = excluded.preference`).run(kind, value, decision);
        if (kind === 'list' && decision === 'keep') {
          db.prepare(`UPDATE actions SET status = 'kept', eligible = 0, reason = 'Kept by mailing-list preference', review_kind = NULL,
            updated = ? WHERE id = ? AND status IN ('queued', 'review')`).run(now(), value);
        }
        const profile = kind === 'list' && db.prepare('SELECT data FROM profiles WHERE id = ?').get(value);
        const label = profile ? JSON.parse(profile.data).name : null;
        record('preference', label ? `${label} · Preference set to ${decision}` : `Category preference set to ${decision}`, {
          subscriptionId: label ? value : null, company: label, category: kind === 'category' ? value : null,
          authorization: 'Your standing preference'
        });
      });
    },
    companyUnsubscribed: list => Boolean(db.prepare('SELECT 1 FROM simulated_unsubscribes WHERE list = ?').get(list)),
    companySubscription: list => db.prepare('SELECT day unsubscribedAtDay FROM simulated_unsubscribes WHERE list = ?').get(list) ?? null,
    recordCompanyUnsubscribe(list, operation, day = 0) {
      return transaction(() => {
        const previous = db.prepare('SELECT list FROM simulated_unsubscribes WHERE operation = ?').get(operation);
        if (previous && previous.list !== list) return { status: 'operation-conflict' };
        const result = db.prepare('INSERT OR IGNORE INTO simulated_unsubscribes VALUES (?, ?, ?, ?)').run(list, operation, now(), day);
        return { status: result.changes ? 'acknowledged' : 'already-unsubscribed' };
      });
    },
    setPreference,
    hasSeen: id => Boolean(db.prepare('SELECT 1 FROM mail WHERE id = ?').get(id)),
    kept: (sender, domain) => Boolean(db.prepare(`SELECT 1 FROM keep
      WHERE (kind = 'sender' AND value = ?) OR (kind = 'domain' AND value = ?)`).get(sender, domain)),
    setAutonomous(enabled) {
      transaction(() => {
        saveSetting.run('autonomous', enabled ? '1' : '0');
        if (!enabled) db.prepare(`UPDATE actions SET status = 'review', reason = 'Automatic unsubscribe is off', review_kind = 'preference', updated = ?
          WHERE status = 'queued' AND reason != 'Approved for one-click unsubscribe'`).run(now());
        record('preference', enabled ? 'Autonomous actions enabled' : 'Switched to review first');
      });
    },
    recoverActions() {
      transaction(() => {
        const found = db.prepare(`UPDATE actions SET status = 'review', review_kind = 'verification',
          reason = 'Interrupted action may already have reached the sender', updated = ?, eligible = 0
          WHERE status = 'in_flight'`).run(now());
        if (found.changes) record('review', 'Interrupted action requires verification');
      });
    },
    decide(id, allow) {
      return transaction(() => {
        const result = allow
          ? db.prepare(`UPDATE actions SET status = 'queued', reason = 'Approved for one-click unsubscribe', review_kind = NULL, updated = ?
            WHERE id = ? AND status = 'review' AND eligible = 1`).run(now(), id)
          : db.prepare(`UPDATE actions SET status = 'kept', reason = 'Kept after review', review_kind = NULL, updated = ?
            WHERE id = ? AND status = 'review'`).run(now(), id);
        if (result.changes) {
          const { label } = db.prepare('SELECT label FROM actions WHERE id = ?').get(id);
          record('preference', `${label} · ${allow ? 'You approved this unsubscribe' : 'You chose to leave this list alone'}`, {
            subscriptionId: id, company: label, authorization: 'Your decision'
          });
        }
        return Boolean(result.changes);
      });
    },
    queued: () => db.prepare(`SELECT * FROM actions WHERE status = 'queued' ORDER BY updated, id LIMIT 25`).all(),
    claim(id) {
      return Boolean(db.prepare(`UPDATE actions SET status = 'in_flight', updated = ?
        WHERE id = ? AND status = 'queued'`).run(now(), id).changes);
    },
    finishAction(id, complete, reason, { from = 'in_flight', reviewKind = 'verification' } = {}) {
      transaction(() => {
        const status = complete ? 'complete' : 'review';
        const previous = db.prepare('SELECT label, reason FROM actions WHERE id=?').get(id);
        const result = db.prepare(`UPDATE actions SET status = ?, reason = ?, eligible = ?, review_kind = ?, updated = ?
          WHERE id = ? AND status = ?`).run(status, reason, reviewKind === 'preference' && !complete ? 1 : 0,
          complete ? null : reviewKind, now(), id, from);
        if (result.changes) {
          record(complete ? 'unsubscribe' : 'review', `${previous.label} · ${reason}`, {
            subscriptionId: id, company: previous.label, reason, authorization: previous.reason
          });
        }
      });
    },
    trip: reason => transaction(() => trip(reason)),
    reserve(units, limit) {
      if (!Number.isSafeInteger(units) || units < 1) throw new Error('Invalid spend reservation');
      return transaction(() => {
        if (setting('stopped')) return false;
        if (spentUnits() + units > limit) {
          trip('Inference budget reached');
          return false;
        }
        db.prepare('INSERT INTO spend (units, created) VALUES (?, ?)').run(units, now());
        return true;
      });
    },
    snapshot() {
      return {
        autonomous: setting('autonomous') === '1',
        stopped: setting('stopped') ?? null,
        heartbeat: Number(setting('heartbeat')) || null,
        spentUnits: spentUnits(),
        totals: Object.fromEntries(db.prepare('SELECT status, count(*) count FROM actions GROUP BY status').all()
          .map(row => [row.status, row.count])),
        actions: db.prepare(`SELECT id, sender, domain, label, status, reason, eligible, updated, review_kind reviewKind FROM actions
          WHERE status != 'in_flight' ORDER BY CASE status WHEN 'review' THEN 0 WHEN 'complete' THEN 1 ELSE 2 END, updated DESC, id LIMIT 180`).all(),
        keep: db.prepare('SELECT * FROM keep ORDER BY created DESC').all(),
        deferrals: db.prepare('SELECT kind, entity, until_day untilDay FROM deferrals').all(),
        events: db.prepare('SELECT * FROM events ORDER BY id DESC LIMIT 250').all()
          .map(event => ({ ...event, details: event.details ? JSON.parse(event.details) : null })),
        mailCount: db.prepare('SELECT count(*) count FROM mail').get().count,
        protectedCount: db.prepare(`SELECT count(*) count FROM mail WHERE disposition = 'protected'`).get().count,
        profiles: db.prepare('SELECT id, data, decision FROM profiles ORDER BY id LIMIT 180').all()
          .map(row => ({ id: row.id, ...JSON.parse(row.data), decision: JSON.parse(row.decision) })),
        categoryRules: {
          ...preferenceDefaults,
          ...Object.fromEntries(db.prepare(`SELECT key, preference FROM rules WHERE kind = 'category'`).all()
            .map(row => [row.key, row.preference]))
        }
      };
    }
  };
}
