import { createHash, randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { requestPrivacyOperation } from './companies.js';
import { companySites, investigateCompany, interpretReply } from './research.js';

const dayMs = 86_400_000;
const demoAnchor = Date.UTC(2026, 10, 27, 15);
const responseDelay = 7;
const digestFor = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

const provenance = 'synthetic-history';
const liveTransport = 'agentmail-controlled';

function draftFor(policy, correspondence) {
  const text = 'Please delete the personal data associated with this simulated account. If anything must be retained or verified, please explain through the existing account channel.';
  return {
    destination: policy.destination,
    requestType: 'personal-data-deletion',
    text: correspondence ? `${text}\n\nAccount name: Alex Morgan\nCase: ${correspondence.reference}` : text,
    ...(correspondence && { subject: `FitTrack data deletion · ${correspondence.reference}` }),
    identifiers: policy.identifiers,
    consequences: policy.consequences,
    authorizedFollowUp: { maxAttempts: correspondence ? 1 : 0,
      ...(correspondence && { afterDays: policy.processingDays, text: `Please share the status of this simulated FitTrack personal data deletion request.\n\nCase: ${correspondence.reference}` }) },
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

  function discover(profiles, day, live) {
    for (const companyId of Object.keys(companySites)) {
      const related = profiles.filter(profile => profile.domain === `${companyId}.example`);
      if (!related.some(profile => profile.registration)) continue;
      const dates = related.map(profile => profile.last).filter(Number.isFinite);
      const lastContact = dates.length ? Math.max(...dates) : null;
      if (companyId === 'fittrack' && (!lastContact || demoAnchor + day * dayMs - lastContact < 365 * dayMs)) continue;
      const id = `${companyId}-case`;
      const details = {
        lastContact, provenance,
        transport: live ? liveTransport : 'simulated',
        ...(live && { correspondence: { reference: 'GM-' + randomBytes(10).toString('hex').toUpperCase() }, messages: [] }),
        evidence: ['An account registration message was observed in Alex Morgan’s synthetic mailbox.'],
        uncertainty: 'Email history cannot establish whether the account is still in use.',
        nextAction: 'Investigate the simulated company privacy policy.',
      };
      atomic(() => {
        const created = db.prepare('INSERT OR IGNORE INTO privacy_cases (id,company_id,company,status,details) VALUES (?,?,?,?,?)')
          .run(id, companyId, companySites[companyId].name, 'candidate-identified', JSON.stringify(details));
        if (created.changes) writeHistory(id, 'candidate-identified', 'Registration evidence identified a possible account.');
      });
    }
  }

  function companyOperation(action) {
    const row = get(action.caseId);
    if (!row || row.company_id !== action.companyId) return { status: 'unavailable' };
    if (row.details.transport === liveTransport) return { status: 'unavailable' };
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

  async function advance({ profiles, day, sessionId, generation, baseUrl, actionToken, signal, choose, live, check = () => {} }) {
    signal?.throwIfAborted();
    discover(profiles, day, live);
    for (const { id } of list()) {
      signal?.throwIfAborted();
      check();
      let row = get(id);
      const context = { baseUrl, actionToken, sessionId, generation, day, companyId: row.company_id, caseId: id, signal };
      if (['candidate-identified', 'research-pending'].includes(row.status)) {
        if (row.status === 'candidate-identified') {
          transition(row, 'research-pending', {}, 'Agent opened the fictional company website and inspected its navigation.');
          row = get(id);
        }
        const policy = await investigateCompany({ ...context, choose, check });
        signal?.throwIfAborted();
        check();
        if (policy?.mechanism !== 'email' || policy.identifiers.length !== 2 ||
            (live && (policy.destination !== live.businessInbox || !policy.processingDays))) {
          transition(row, 'manual-intervention', { policy, nextAction: policy?.mechanism === 'portal' ?
            'The account owner must review rewards and sign in to the membership portal.' :
            'Review the sources and confirm a supported deletion procedure.' },
            'The published procedure requires owner review. GhostMe took no action.');
        } else {
          const payload = draftFor(policy, row.details.correspondence);
          transition(row, 'awaiting-approval', { policy, payload, digest: digestFor(payload), nextAction: 'Review and approve this exact deletion request.' },
            'GhostMe retrieved the published deletion procedure and prepared a draft.');
        }
      } else if (live) {
        await advanceLive(row, day, live, signal, check);
      } else if (row.status === 'approved') {
        if (row.submission_attempts >= 3) {
          transition(row, 'manual-intervention', { nextAction: 'Check the simulated company for a prior submission.' },
            'GhostMe could not confirm delivery after bounded attempts.');
          continue;
        }
        db.prepare('UPDATE privacy_cases SET submission_attempts=submission_attempts+1 WHERE id=?').run(id);
        check();
        const result = await requestPrivacyOperation({ ...context, operation: 'submit', digest: row.approved_digest, payload: row.details.payload });
        signal?.throwIfAborted();
        if (result.status === 'received' && typeof result.data?.reference === 'string' && Number.isSafeInteger(result.data.dueDay)) {
          const text = 'We received your personal data deletion request.';
          const interpretation = await interpretReply(text, choose);
          transition(row, 'awaiting-response', { submission: result.data, messages: [
            { direction: 'outbound', at: now(), text: row.details.payload.text, transport: 'simulated' },
            { direction: 'inbound', at: now(), text, transport: 'simulated', ...interpretation }
          ], nextAction: 'Agent will check the simulated case response.' },
            'Controlled company confirmed receipt of the approved deletion request.');
        }
      } else if (row.status === 'awaiting-response' && day >= row.details.submission.dueDay) {
        const result = await requestPrivacyOperation({ ...context, operation: 'status', digest: row.approved_digest });
        signal?.throwIfAborted();
        if (result.status === 'reported-complete' && result.data?.reference === row.details.submission.reference) {
          const text = 'We completed deletion of the simulated account’s stored personal data.';
          const interpretation = await interpretReply(text, choose);
          if (interpretation.category !== 'deletion-reported') {
            transition(row, 'manual-intervention', { nextAction: 'Review the simulated company’s response.' },
              'GhostMe could not confidently interpret the response.');
            continue;
          }
          transition(row, 'provider-reports-completion', { response: result.data, messages: [...(row.details.messages ?? []),
            { direction: 'inbound', at: now(), text, transport: 'simulated', ...interpretation }
          ], nextAction: 'No additional action scheduled.' },
            'The simulated company reported completion. No independent deletion verification was performed.');
        }
      }
    }
  }

  async function advanceLive(row, day, live, signal, check) {
    const { payload, correspondence, messages } = row.details;
    if (!payload || row.approved_digest !== digestFor(payload) || payload.destination !== live.businessInbox) return;
    const initial = row.status === 'approved';
    const followUp = row.status === 'awaiting-response' && Number.isSafeInteger(row.details.followUpDay) && row.details.followUpDay <= day && !row.details.followedUp;
    if (!initial && !followUp) return;
    const kind = initial ? 'initial' : 'follow-up';
    const text = initial ? payload.text : payload.authorizedFollowUp.text;
    if (!text || (!initial && payload.authorizedFollowUp.maxAttempts !== 1)) return;
    const attempt = row.details.deliveryAttempt?.kind === kind ? row.details.deliveryAttempt : { started: now(), tries: 0, kind };
    if (attempt.next > now()) return;
    if (attempt.tries >= 3 || now() - attempt.started > 12 * 60 * 60_000) {
      transition(row, 'manual-intervention', { nextAction: 'Verify the transport outcome before sending again.' },
        'GhostMe stopped retrying an unconfirmed email transmission.');
      return;
    }
    const deliveryAttempt = { ...attempt, tries: attempt.tries + 1, next: now() + 30_000 };
    db.prepare('UPDATE privacy_cases SET details=? WHERE id=?').run(JSON.stringify({ ...row.details, deliveryAttempt }), row.id);
    row = get(row.id);
    try {
      check();
      const sent = await live.send({
        to: payload.destination, subject: payload.subject, text,
        key: correspondence.reference + ':' + kind, parent: initial ? null : row.details.acknowledgment, signal
      });
      const outbound = { direction: 'outbound', at: now(), text, transport: liveTransport, ...sent };
      transition(row, 'awaiting-response', {
        messages: [...messages, outbound], followedUp: !initial, deliveryAttempt: null,
        nextAction: initial ? 'Wait for FitTrack’s acknowledgment.' : 'Wait for FitTrack’s response to the authorized follow-up.',
        ...(initial ? { submission: { reference: correspondence.reference, at: now() } } : { followUpSentAt: now() })
      }, initial ? 'Submitted the approved request through AgentMail.' : 'Sent the authorized follow-up through AgentMail.');
    } catch (error) {
      signal?.throwIfAborted();
      if (error.status && !error.retryable) {
        transition(row, 'manual-intervention', { nextAction: 'Check the AgentMail connector permissions and request delivery.' },
          `AgentMail could not submit the approved email (HTTP ${error.status}).`);
      }
    }
  }

  async function receiveLive(message, { day, choose, check }) {
    if (message.provenance !== liveTransport) return false;
    const references = [...new Set(String(message.subject ?? '').match(/\bGM-[A-F0-9]{20}\b/g) ?? [])];
    if (references.length !== 1) return false;
    const item = list().find(item => item.correspondence?.reference === references[0]);
    if (!item || item.status !== 'awaiting-response') return false;
    if (item.messages.some(entry => entry.messageId === message.message_id)) return true;
    const outbound = item.messages.filter(entry => entry.direction === 'outbound');
    const related = outbound.some(entry => entry.threadId === message.thread_id || entry.messageId === message.in_reply_to ||
      message.references?.includes(entry.messageId));
    // The case reference is unguessable and is accepted only from the authenticated controlled mailbox.
    const interpretation = await interpretReply(message.content, choose);
    check();
    if (!related && interpretation.references.join() !== item.correspondence.reference) return false;
    const row = get(item.id);
    if (row.status !== 'awaiting-response' || row.details.messages.some(entry => entry.messageId === message.message_id)) return true;
    const entry = { direction: 'inbound', at: now(), text: message.content, transport: liveTransport,
      messageId: message.message_id, threadId: message.thread_id, ...interpretation };
    const details = { messages: [...row.details.messages, entry] };
    const category = interpretation.category;
    if (category === 'privacy-acknowledged' || category === 'processing') {
      const days = interpretation.processingDays;
      const followUpDay = row.details.followUpDay ?? (days ? day + Math.max(days, row.details.payload.authorizedFollowUp.afterDays) : null);
      transition(row, 'awaiting-response', { ...details, ...(followUpDay !== null && { followUpDay }),
        acknowledgment: { message_id: message.message_id, thread_id: message.thread_id },
        nextAction: followUpDay !== null ? 'Follow up within the approved fictional-company scope.' : 'Wait for a processing estimate.'
      }, 'Interpreted FitTrack’s acknowledgment received through AgentMail.');
    } else if (category === 'deletion-reported') {
      transition(row, 'provider-reports-completion', { ...details,
        response: { reference: item.correspondence.reference, note: 'FitTrack reports completing deletion for the simulated account.' },
        nextAction: 'No additional action scheduled.'
      }, 'FitTrack reported simulated deletion completion through AgentMail.');
    } else {
      transition(row, 'manual-intervention', { ...details, nextAction: 'Review the company response before taking further action.' },
        'The company’s response requires owner review.');
    }
    return true;
  }

  return { list, approve, decline, keepAccount, advance, receiveLive, companyOperation, close: () => db.close() };
}
