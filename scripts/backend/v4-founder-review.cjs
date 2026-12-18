'use strict';

const {createHash} = require('node:crypto');
const {createCitedFounderRead} = require('./v4-cited-draft.cjs');

const check = ok => { if (!ok) throw Error('V4_REVIEW_DENIED'); };
const uuid = v => typeof v === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
const choices = ['approve', 'hold'];

// Server-only. The store locks the current head and grant for the transaction.
// appendDecision atomically checks the predecessor and appends one timestamped
// event to the private audit trail. No edits to the draft or member projection.
// A release worker would still need to recheck this prerequisite in its own
// issuance transaction. The status returned to a browser is never authority.
function createFounderReview({transaction}) {
  async function review({session, reportId, revision, documentHash}, change) {
    const target = Object.freeze({reportId, revision, documentHash});
    return transaction(async store => {
      let actor, grantId, canDecide = true;
      const read = createCitedFounderRead({
        ...store,
        async authorizeFounder(...args) {
          const proof = await store.authorizeFounder(...args);
          // A read grant alone must never authorize a review decision.
          canDecide &&= proof?.canDecide === true;
          actor = proof?.actor;
          grantId = proof?.grantId;
          return proof;
        }
      });
      const draft = await read({...target, session});
      const binding = {...target, sourceDigest: draft.document.sourceDigest,
        calibrationDigest: draft.document.calibrationRef.digest};
      async function latest() {
        const event = await store.latestDecision(target);
        if (event === null) return {sequence: 0, decision: 'pending'};
        check(Object.entries(binding).every(([k, v]) => event[k] === v) &&
          Number.isSafeInteger(event.sequence) && event.sequence > 0 &&
          uuid(event.actor) && uuid(event.grantId) && choices.includes(event.decision) &&
          Number.isFinite(Date.parse(event.recordedAt)));
        return event;
      }

      let head = await latest();
      if (change !== null) {
        check(canDecide && choices.includes(change.decision) && change.sequence === head.sequence);
        const sequence = head.sequence + 1;
        const entry = Object.freeze({...binding, actor, grantId, sequence, decision: change.decision});
        await store.appendDecision(entry);
        head = await latest();
        check(Object.entries(entry).every(([k, v]) => head[k] === v));
      }
      return {draft, canDecide, sequence: head.sequence, decision: head.decision};
    });
  }

  return Object.freeze({
    view: request => review(request, null),
    decide(request, {decision, sequence}) {
      return review(request, {decision, sequence});
    }
  });
}

// Server-only prerequisite, called INSIDE the caller's transaction. Lock
// the parent before resolving its latest revision. The store holds all locks
// (including event and approver grant) through transaction end. No result
// survives that boundary as permission to release. No issued data is written.
async function hasCurrentFounderApproval(store, expected) {
  const sha = bytes => createHash('sha256').update(bytes).digest('hex');
  try {
    const {reportId, contactId, workflowId, revision, documentHash, sourceDigest, calibrationDigest, sequence} = expected;
    if (![reportId, contactId, workflowId].every(uuid) ||
        ![revision, sequence].every(n => Number.isSafeInteger(n) && n > 0) ||
        ![documentHash, sourceDigest, calibrationDigest].every(v => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v))) return false;
    const head = await store.lockLatestVersion(reportId);
    if (head?.state !== 'approved' || head.releasedAt !== null ||
        head.reportId !== reportId || head.contactId !== contactId || head.workflowId !== workflowId ||
        head.revision !== revision || !uuid(head.approvedBy) || !Number.isFinite(Date.parse(head.approvedAt))) return false;
    const target = Object.freeze({reportId, revision, documentHash});
    const event = await store.latestDecision(target);
    if (event?.decision !== 'approve' || event.sequence !== sequence || event.actor !== head.approvedBy ||
        event.recordedAt !== head.approvedAt || !uuid(event.grantId) ||
        event.reportId !== reportId || event.revision !== revision || event.documentHash !== documentHash ||
        event.sourceDigest !== sourceDigest || event.calibrationDigest !== calibrationDigest) return false;
    const saved = await store.readPrivateV4(target);
    if (saved.reportId !== reportId || saved.revision !== revision || sha(saved.documentBytes) !== documentHash) return false;
    const doc = JSON.parse(saved.documentBytes);
    if (doc.sourceDigest !== sourceDigest || doc.calibrationRef.digest !== calibrationDigest ||
        doc.calibrationRef.version !== head.scoringVersion || doc.planDigest !== sha(saved.planBytes) ||
        sha(await store.readCalibrationBytes(calibrationDigest)) !== calibrationDigest) return false;
    // Verify the approver's original named grant, not the current viewer's.
    const grant = await store.lockApprover(event.grantId);
    return grant?.active === true && grant.unexpired === true && grant.canDecide === true &&
      grant.audience === 'founder' && grant.scope === 'v4-draft' && grant.actor === event.actor &&
      grant.grantId === event.grantId && grant.reportId === reportId &&
      grant.revision === revision && grant.documentHash === documentHash;
  } catch { return false; }
}

module.exports = {createFounderReview, hasCurrentFounderApproval};
