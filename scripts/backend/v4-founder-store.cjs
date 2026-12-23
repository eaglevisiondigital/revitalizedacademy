'use strict';

// Server only. A dedicated TEST PostgreSQL connection and a live session
// verifier are mandatory. The browser never chooses its role, subject,
// source versions, model, calibration or output destination.
const {isDeepStrictEqual} = require('node:util');
const {approvedDirections} = require('./v4-approved-writing.cjs');
const {createCitedFounderRead} = require('./v4-cited-draft.cjs');
const deny = () => { throw Error('V4_FOUNDER_DENIED'); };
const uuid = value => typeof value === 'string' && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
const join = `
  FROM rva_v4_test.requests r
  JOIN rva_v4_test.grants g USING(report_id,revision)
  JOIN rva_v4_test.founders f ON f.actor=g.actor`;
const eligible = `
  WHERE g.actor=$1 AND r.active AND f.active AND g.active
    AND g.expires_at>clock_timestamp()
    AND r.revision=(SELECT max(revision) FROM rva_v4_test.requests WHERE report_id=r.report_id)`;

const active = eligible + ' AND r.report_id=$2';

// Match the hosted TEST assessment_status binding, including PostgreSQL's
// jsonb serialization and null source. A different Founder may read a draft.
// Bind the original generation grant and check the reader's grant separately.
const requestDigest = grant => `encode(sha256(convert_to(jsonb_build_array(
  ${grant},r.report_id,r.revision,r.contact_id,r.member_user,r.source,
  r.intake_revision,r.assessment_revision,r.projection_digest,r.calibration_digest
)::text,'UTF8')),'hex')`;
const boundDraft = `${join} JOIN rva_v4_test.drafts d USING(report_id,revision,calibration_digest)
  ${active} AND r.revision=$3 AND d.document_hash=$4
    AND d.request_digest=${requestDigest('d.generated_by')}`;

function createFounderStore({mode, pool, verifySession}) {
  if (mode !== 'TEST' || typeof pool?.query !== 'function' || typeof verifySession !== 'function') deny();

  async function row(sql, args) {
    let result;
    try { result = await pool.query(sql, args); }
    catch { throw Error('V4_PRIVATE_STORE_UNAVAILABLE'); }
    if (result.rows.length !== 1) deny();
    return result.rows[0];
  }
  async function authenticatedActor(session) {
    if (typeof session !== 'string' || !session.trim()) deny();
    let actor;
    try { actor = await verifySession(session); } catch { deny(); }
    if (!uuid(actor)) deny();
    return actor;
  }
  async function identity(session, reportId) {
    if (!uuid(reportId)) deny();
    return [await authenticatedActor(session),reportId];
  }

  // Discover keys server-side only. Each read rechecks the session, grant,
  // latest revision, stored bytes and calibration before returning content.
  async function inbox(session) {
    const actor = await authenticatedActor(session);
    await row('SELECT actor FROM rva_v4_test.founders WHERE actor=$1 AND active',[actor]);
    const {rows} = await pool.query(`
      SELECT r.report_id AS "reportId",r.revision,d.document_hash AS "documentHash"
      ${join} JOIN rva_v4_test.drafts d USING(report_id,revision,calibration_digest)
      ${eligible}
      ORDER BY d.created_at DESC,r.report_id`,[actor]);
    const reports = [];
    for (const key of rows) reports.push(await read({session,...key}));
    return reports;
  }
  async function request({session,reportId}) {
    const result = await row(`
      SELECT g.actor, g.id AS "grantId", r.report_id AS "reportId", r.revision,
        r.calibration_bytes AS "calibrationBytes", r.calibration_digest AS digest,
        r.projection_digest AS "projectionDigest",
        r.contact_id, r.member_user, r.source, r.intake_revision, r.assessment_revision
      ${join} ${active} AND g.can_generate
        AND NOT EXISTS (SELECT FROM rva_v4_test.drafts d
          WHERE d.report_id=r.report_id AND d.revision=r.revision)`, await identity(session, reportId));
    const {contact_id,member_user,source,intake_revision,assessment_revision,...authorization} = result;
    return {...authorization, binding:{contact_id,member_user,source,revision:intake_revision,
      roadmap_revision:assessment_revision}};
  }
  async function recheck(target, expected) {
    if (!isDeepStrictEqual(await request(target), expected)) deny();
  }

  async function save(target, expected, {documentHash, documentBytes, planBytes}) {
    await recheck(target, expected);
    const {actor, reportId, revision, grantId, digest, binding} = expected;
    const doc = JSON.parse(documentBytes);
    if (doc.sourceRevisions?.assessment !== binding.roadmap_revision ||
      doc.sourceRevisions?.intake !== binding.revision) deny();
    // Repeat every predicate in the writing statement. No transaction or
    // row lock is held while awaiting evidence, the member or OpenAI.
    return row(`
      INSERT INTO rva_v4_test.drafts (report_id,revision,generated_by,calibration_digest,
        request_digest,source_digest,document_hash,document_bytes,plan_bytes)
      SELECT r.report_id,r.revision,g.id,r.calibration_digest,${requestDigest('g.id')},$11,$12,$13,$14
      ${join} JOIN rva_v4_test.member_snapshots s USING(report_id,revision,projection_digest)
      ${active} AND s.active AND s.expires_at>clock_timestamp() AND s.projection_digest=$15
        AND g.can_generate AND g.id=$3 AND r.revision=$4 AND r.calibration_digest=$5
        AND r.contact_id=$6 AND r.member_user=$7 AND r.source IS NOT DISTINCT FROM $8
        AND r.intake_revision=$9 AND r.assessment_revision=$10
      ON CONFLICT DO NOTHING
      RETURNING report_id AS "reportId",revision,document_hash AS "documentHash"`,
    [actor, reportId, grantId, revision, digest, binding.contact_id, binding.member_user,
      binding.source, binding.revision, binding.roadmap_revision, doc.sourceDigest,
      documentHash, documentBytes, planBytes, expected.projectionDigest]);
  }

  async function read(target) {
    let saved;
    const readDraft = createCitedFounderRead({
      async authorizeFounder(session, key) {
        const args = await identity(session, key.reportId);
        const proof = await row(`
          SELECT g.actor, g.id AS "grantId", d.source_digest AS "sourceDigest",
            d.calibration_digest AS "calibrationDigest"
          ${boundDraft}`, [...args,key.revision,key.documentHash]);
        return {...key,...proof,scope:'v4-draft',audience:'founder'};
      },
      async readCalibrationBytes(hash) {
        const args = await identity(target.session, target.reportId);
        saved = await row(`
          SELECT r.calibration_bytes, d.document_bytes, d.plan_bytes
          ${boundDraft} AND d.calibration_digest=$5`,
        [...args,target.revision,target.documentHash,hash]);
        const lock = JSON.parse(saved.calibration_bytes);
        if (lock.synthetic === true || lock.scope !== 'private_founder_review' || lock.complete !== true ||
          approvedDirections(lock).digest !== JSON.parse(saved.document_bytes).generation?.editorialDigest) deny();
        return Buffer.from(saved.calibration_bytes);
      },
      readPrivateV4: key => ({...key,documentBytes:saved.document_bytes,planBytes:saved.plan_bytes})
    });
    return readDraft(target);
  }
  return Object.freeze({request,recheck,save,read,inbox});
}

module.exports = {createFounderStore};
