import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { requestPrivacyOperation } from './companies.js';

const dayMs = 86_400_000;
const demoAnchor = Date.UTC(2026, 10, 27, 15);
const responseDelay = 7;
const digestFor = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

const policies = Object.freeze({
  fittrack: Object.freeze({
    company: 'FitTrack',
    source: 'https://fittrack.example/privacy',
    destination: 'https://fittrack.example/privacy/delete',
    instructions: 'Request deletion through the privacy request endpoint for this fictional account.',
    identifiers: ['Alex Morgan', 'alex@ghostme.example'],
    consequences: ['Saved workout history is removed in the simulation', 'Account closure requires a separate request'],
    verification: 'The simulated company responds through its case status endpoint.',
  }),
  'wander-club': Object.freeze({
    company: 'Wander Club',
    source: 'https://wander-club.example/privacy',
    instructions: 'Review the balance and redeem any remaining rewards before choosing how to proceed.',
    consequences: ['Rewards and reservations may be affected when a membership closes'],
    verification: 'Review requires the account owner.',
  }),
});

export function simulatedPrivacyPolicy(companyId) {
  return Object.hasOwn(policies, companyId) ? structuredClone(policies[companyId]) : null;
}

function draftFor(policy) {
  return {
    destination: policy.destination,
    requestType: 'personal-data-deletion',
    text: 'Please delete the personal data associated with this simulated account. If anything must be retained or verified, please explain through the existing account channel.',
    identifiers: policy.identifiers,
    consequences: policy.consequences,
    authorizedFollowUp: { maxAttempts: 0 },
  };
}

export function openCases(filename, { now = Date.now } = {}) {
  const db = new DatabaseSync(filename);
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS privacy_cases (
      id TEXT PRIMARY KEY, company_id TEXT NOT NULL, company TEXT NOT NULL, status TEXT NOT NULL,
      details TEXT NOT NULL, approved_digest TEXT, submission_attempts INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS privacy_history (
      sequence INTEGER PRIMARY KEY AUTOINCREMENT, case_id TEXT NOT NULL,
      at INTEGER NOT NULL, status TEXT NOT NULL, detail TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS company_privacy (
      case_id TEXT PRIMARY KEY, digest TEXT NOT NULL, reference TEXT NOT NULL, submitted_day INTEGER NOT NULL,
      erased_day INTEGER
    );
  `);

  function atomic(run) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = run();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function writeHistory(id, status, detail) {
    db.prepare('INSERT INTO privacy_history (case_id,at,status,detail) VALUES (?,?,?,?)').run(id, now(), status, detail);
  }

  function get(id) {
    const row = db.prepare('SELECT * FROM privacy_cases WHERE id=?').get(id);
    return row && { ...row, details: JSON.parse(row.details) };
  }

  function transition(row, status, details, message) {
    atomic(() => {
      const changed = db.prepare('UPDATE privacy_cases SET status=?,details=? WHERE id=? AND status=?')
        .run(status, JSON.stringify({ ...row.details, ...details }), row.id, row.status);
      if (changed.changes) writeHistory(row.id, status, message);
    });
  }

  function list() {
    return db.prepare('SELECT id FROM privacy_cases ORDER BY id').all().map(({ id }) => {
      const row = get(id);
      const history = db.prepare('SELECT at,status,detail FROM privacy_history WHERE case_id=? ORDER BY sequence').all(id);
      return { id, companyId: row.company_id, company: row.company, status: row.status, ...row.details, history };
    });
  }

  function approve(id, digest) {
    return atomic(() => {
      const row = get(id);
      if (!row || row.status !== 'awaiting-approval' || typeof digest !== 'string' || digest !== row.details.digest ||
          digestFor(row.details.payload) !== digest) return { status: 'unavailable' };
      db.prepare("UPDATE privacy_cases SET status='approved',approved_digest=? WHERE id=?").run(digest, id);
      writeHistory(id, 'approved', 'Owner approved the displayed deletion request and its authorized scope.');
      return { status: 'approved' };
    });
  }

  function decline(id, digest) {
    return atomic(() => {
      const row = get(id);
      if (!row || row.status !== 'awaiting-approval' || digest !== row.details.digest) return false;
      db.prepare(`UPDATE privacy_cases SET status='declined',details=? WHERE id=?`)
        .run(JSON.stringify({ ...row.details, nextAction: 'The retained draft is available in case history.' }), id);
      writeHistory(id, 'declined', 'You declined the request. GhostMe left the company record alone.');
      return true;
    });
  }

  function keepAccount(id) {
    return atomic(() => {
      const row = get(id);
      if (!row || row.company_id !== 'wander-club' || row.status !== 'manual-intervention') return false;
      db.prepare(`UPDATE privacy_cases SET status='kept',details=? WHERE id=?`)
        .run(JSON.stringify({ ...row.details, nextAction: 'You chose to keep this account.' }), id);
      writeHistory(id, 'kept', 'You chose to keep the account. GhostMe left the membership alone.');
      return true;
    });
  }

  function discover(profiles, day) {
    for (const companyId of Object.keys(policies)) {
      const related = profiles.filter(profile => profile.domain === `${companyId}.example`);
      if (!related.some(profile => profile.registration)) continue;
      const dates = related.map(profile => profile.last).filter(Number.isFinite);
      const lastContact = dates.length ? Math.max(...dates) : null;
      if (companyId === 'fittrack' && (!lastContact || demoAnchor + day * dayMs - lastContact < 365 * dayMs)) continue;
      const id = `${companyId}-case`;
      const details = {
        lastContact,
        evidence: ['An account registration message was observed in Alex Morgan’s synthetic mailbox.'],
        uncertainty: 'Email history cannot establish whether the account is still in use.',
        nextAction: 'Investigate the simulated company privacy policy.',
      };
      atomic(() => {
        const created = db.prepare('INSERT OR IGNORE INTO privacy_cases (id,company_id,company,status,details) VALUES (?,?,?,?,?)')
          .run(id, companyId, policies[companyId].company, 'candidate-identified', JSON.stringify(details));
        if (created.changes) writeHistory(id, 'candidate-identified', 'Registration evidence identified a possible account.');
      });
    }
  }

  function companyOperation(action) {
    const row = get(action.caseId);
    if (!row || row.company_id !== action.companyId) return { status: 'unavailable' };
    if (action.operation === 'policy') return { status: 'policy', data: simulatedPrivacyPolicy(row.company_id) };
    if (row.company_id !== 'fittrack' || action.digest !== row.approved_digest) return { status: 'unavailable' };
    return atomic(() => {
      const prior = db.prepare('SELECT * FROM company_privacy WHERE case_id=?').get(action.caseId);
      if (action.operation === 'submit') {
        if (!action.payload || digestFor(action.payload) !== row.approved_digest ||
            !['approved', 'awaiting-response', 'provider-reports-completion'].includes(row.status) ||
            (prior && prior.digest !== action.digest)) return { status: 'unavailable' };
        const reference = prior?.reference ?? `FIT-${action.digest.slice(0, 12).toUpperCase()}`;
        const submittedDay = prior?.submitted_day ?? action.day;
        if (!prior) db.prepare('INSERT INTO company_privacy (case_id,digest,reference,submitted_day) VALUES (?,?,?,?)')
          .run(action.caseId, action.digest, reference, submittedDay);
        return { status: 'received', data: { reference, dueDay: submittedDay + responseDelay } };
      }
      if (action.operation !== 'status' || prior?.digest !== action.digest) return { status: 'unavailable' };
      if (action.day < prior.submitted_day + responseDelay && prior.erased_day === null) return { status: 'pending' };
      if (prior.erased_day === null) {
        db.prepare('UPDATE company_privacy SET erased_day=? WHERE case_id=?').run(action.day, action.caseId);
      }
      return { status: 'reported-complete', data: { reference: prior.reference, note: 'FitTrack reports removing the simulated account’s stored personal data.' } };
    });
  }

  async function advance({ profiles, day, sessionId, generation, baseUrl, actionToken, signal }) {
    signal?.throwIfAborted();
    discover(profiles, day);
    for (const { id } of list()) {
      signal?.throwIfAborted();
      let row = get(id);
      const context = { baseUrl, actionToken, sessionId, generation, day, companyId: row.company_id, caseId: id, signal };
      if (['candidate-identified', 'research-pending'].includes(row.status)) {
        if (row.status === 'candidate-identified') {
          transition(row, 'research-pending', {}, 'Agent started research through the controlled company endpoint.');
          row = get(id);
        }
        const result = await requestPrivacyOperation({ ...context, operation: 'policy', digest: '-' });
        signal?.throwIfAborted();
        const policy = result.status === 'policy' && result.data;
        const expectedPolicy = policies[row.company_id];
        if (!policy || digestFor(policy) !== digestFor(expectedPolicy)) continue;
        if (row.company_id === 'wander-club') {
          transition(row, 'manual-intervention', { policy, nextAction: 'The account owner must review rewards and reservations.' },
            'Remaining rewards may be valuable. GhostMe escalated this account to the owner.');
        } else {
          const payload = draftFor(policy);
          transition(row, 'awaiting-approval', { policy, payload, digest: digestFor(payload), nextAction: 'Review and approve this exact deletion request.' },
            'Retrieved the simulated privacy policy and prepared a draft.');
        }
      } else if (row.status === 'approved') {
        if (row.submission_attempts >= 3) {
          transition(row, 'manual-intervention', { nextAction: 'Check the simulated company for a prior submission.' },
            'GhostMe could not confirm delivery after bounded attempts.');
          continue;
        }
        db.prepare('UPDATE privacy_cases SET submission_attempts=submission_attempts+1 WHERE id=?').run(id);
        const result = await requestPrivacyOperation({ ...context, operation: 'submit', digest: row.approved_digest, payload: row.details.payload });
        signal?.throwIfAborted();
        if (result.status === 'received' && typeof result.data?.reference === 'string' && Number.isSafeInteger(result.data.dueDay)) {
          transition(row, 'awaiting-response', { submission: result.data, nextAction: 'Agent will check the simulated case response.' },
            'Controlled company confirmed receipt of the approved deletion request.');
        }
      } else if (row.status === 'awaiting-response' && day >= row.details.submission.dueDay) {
        const result = await requestPrivacyOperation({ ...context, operation: 'status', digest: row.approved_digest });
        signal?.throwIfAborted();
        if (result.status === 'reported-complete' && result.data?.reference === row.details.submission.reference) {
          transition(row, 'provider-reports-completion', { response: result.data, nextAction: 'No additional action scheduled.' },
            'The simulated company reported completion. No independent deletion verification was performed.');
        }
      }
    }
  }

  return { list, approve, decline, keepAccount, advance, companyOperation, close: () => db.close() };
}
