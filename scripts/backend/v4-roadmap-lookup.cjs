'use strict';

const {createHash} = require('node:crypto');
const {mapMemberInput} = require('./v4-member-input.cjs');

const bindingKeys = ['contact_id', 'member_user', 'source', 'revision', 'roadmap_revision'];
const recordKeys = [...bindingKeys, 'completed', 'roadmap_missing', 'roadmap', 'answers', 'carried', 'reported_age', 'mk4_edition'];
const uuid = value => typeof value === 'string' && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
const revision = value => Number.isSafeInteger(value) && value > 0;

// Internal TEST reader. Scope is supplied only by the live, authenticated
// Founder store after session revalidation. Never set auth.uid to the member,
// proxy a member RPC or substitute a report, person search or service key.
function createSnapshotReader({mode, pool}) {
  const deny = () => { throw Error('V4_MEMBER_UNAVAILABLE'); };
  if (mode !== 'TEST' || typeof pool?.query !== 'function') deny();
  return async function readMemberHealthQuestions(target, scope) {
    if (!uuid(scope?.actor) || !uuid(scope.grantId) || !uuid(scope.reportId) ||
        !revision(scope.revision) || typeof scope.projectionDigest !== 'string' ||
        !/^[a-f0-9]{64}$/.test(scope.projectionDigest)) deny();
    const {actor, grantId, reportId, revision: reportRevision, projectionDigest} = scope;
    let row;
    try {
      const {rows} = await pool.query(`
        SELECT s.projection_bytes
        FROM rva_v4_test.requests r
        JOIN rva_v4_test.grants g USING (report_id, revision)
        JOIN rva_v4_test.founders f ON f.actor = g.actor
        JOIN rva_v4_test.member_snapshots s USING (report_id, revision, projection_digest)
        WHERE g.actor = $1 AND g.id = $2 AND r.report_id = $3 AND r.revision = $4
          AND r.projection_digest = $5 AND r.contact_id = $6 AND r.member_user = $7
          AND r.source IS NOT DISTINCT FROM $8
          AND r.intake_revision = $9 AND r.assessment_revision = $10
          AND f.active AND r.active AND g.active AND g.can_generate AND s.active
          AND g.expires_at > clock_timestamp() AND s.expires_at > clock_timestamp()
          AND r.revision = (SELECT max(revision) FROM rva_v4_test.requests WHERE report_id = $3)
          AND NOT EXISTS (SELECT FROM rva_v4_test.drafts WHERE report_id = $3 AND revision = $4)`,
      [actor, grantId, reportId, reportRevision, projectionDigest,
        target.contact_id, target.member_user, target.source, target.revision, target.roadmap_revision]);
      if (rows.length !== 1 || createHash('sha256').update(rows[0].projection_bytes).digest('hex') !== projectionDigest) deny();
      row = JSON.parse(rows[0].projection_bytes);
    } catch { deny(); } // Never propagate query details or JSON fragments with member data.
    if (!row || !bindingKeys.every(key => Object.hasOwn(row, key) && row[key] === target[key])) deny();
    return row;
  };
}

// Private Founder generator port. The server reader must authorize this exact
// target and return the member_health_questions('read') projection with both
// identities independently established. The target is never proof of access.
// A null source means no linked free assessment. The enrolled questionnaire
// has its own revision, independent of both the intake and any issued result.
function createRoadmapLookup({readMemberHealthQuestions}) {
  if (typeof readMemberHealthQuestions !== 'function') throw Error('V4_MEMBER_READER_UNAVAILABLE');
  return async function readBoundInput(binding) {
    const target = Object.freeze(Object.fromEntries(bindingKeys.map(key => [key, binding?.[key]])));
    if (!uuid(target.contact_id) || !uuid(target.member_user) ||
        !(target.source === null || uuid(target.source)) ||
        !revision(target.revision) || !revision(target.roadmap_revision)) {
      throw Error('V4_MEMBER_BINDING_MISMATCH');
    }
    const row = await readMemberHealthQuestions(target);
    if (!row || typeof row !== 'object' || Array.isArray(row)) throw Error('V4_MEMBER_UNAVAILABLE');
    const record = structuredClone(Object.fromEntries(
      recordKeys.filter(key => Object.hasOwn(row, key)).map(key => [key, row[key]])));
    // Recheck ownership, both revisions, consent, active questions, final
    // accuracy and intake. Do not accept a completion percentage as evidence.
    mapMemberInput(record, target);
    return record;
  };
}

module.exports = {createRoadmapLookup, createSnapshotReader};
