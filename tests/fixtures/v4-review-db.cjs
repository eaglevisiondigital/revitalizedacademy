'use strict';

// Disposable PostgreSQL only. No hosted credentials, migrated review tables,
// caller-supplied identities or real member input. The two named reviewers
// model the either-Founder policy in the October 14 decisions, item 6.
const {PGlite} = require('@electric-sql/pglite');
const {readFileSync} = require('node:fs');
const {randomUUID} = require('node:crypto');
const {fictionalDraft, fictionalCalibrationBytes} = require('./v4-cited-draft.cjs');
const {createFounderReview, hasCurrentFounderApproval} = require('../../scripts/backend/v4-founder-review.cjs');

async function previewDatabase() {
  const db = new PGlite();
  const draft = await fictionalDraft();
  const doc = JSON.parse(draft.documentBytes);
  const target = {reportId: randomUUID(), revision: 1, documentHash: draft.documentHash};
  const contact = randomUUID(), workflow = randomUUID();
  const identities = Object.fromEntries(['Justyn','Elle','staff','member'].map(name =>
    [name, {session: randomUUID(), actor: randomUUID(), grantId: randomUUID()}]));
  await db.exec(`
    CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role;
    CREATE SCHEMA private; CREATE SCHEMA auth;
    CREATE TABLE auth.users(id uuid PRIMARY KEY);
    CREATE TABLE public.contacts(id uuid PRIMARY KEY);
    CREATE TABLE public.workflow_records(id uuid PRIMARY KEY);
    CREATE TABLE public.vitality_reports(id uuid PRIMARY KEY);
    CREATE TABLE private.preview_grants(
      id uuid PRIMARY KEY, actor uuid UNIQUE REFERENCES auth.users, sid uuid UNIQUE,
      report_id uuid REFERENCES public.vitality_reports, revision int, digest text,
      can_decide boolean NOT NULL DEFAULT false, expires timestamptz DEFAULT now()+interval '1 hour', active boolean DEFAULT true);
    ALTER TABLE private.preview_grants ENABLE ROW LEVEL SECURITY;
    CREATE TABLE private.preview_events(
      report_id uuid REFERENCES public.vitality_reports, revision int, sequence int,
      entry jsonb NOT NULL, recorded_at timestamptz DEFAULT clock_timestamp(),
      PRIMARY KEY(report_id,revision,sequence));
    ALTER TABLE private.preview_events ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON private.preview_events, private.preview_grants FROM PUBLIC, anon, authenticated, service_role;
  `);
  // Use the actual issued-results reader, release constraints and ACLs. Skip
  // the unrelated HHL section of the migration and its final COMMIT.
  const sql = readFileSync('supabase/migrations/20261215015537_restore_hhl_registrants_and_roadmap_results.sql','utf8');
  await db.exec(sql.slice(sql.indexOf('CREATE TABLE private.vitality_roadmap_versions'),sql.lastIndexOf('COMMIT;')));
  await db.query('INSERT INTO public.contacts VALUES ($1)', [contact]);
  await db.query('INSERT INTO public.workflow_records VALUES ($1)', [workflow]);
  await db.query('INSERT INTO public.vitality_reports VALUES ($1)', [target.reportId]);
  for (const [name, identity] of Object.entries(identities)) {
    await db.query('INSERT INTO auth.users VALUES ($1)', [identity.actor]);
    if (name === 'Justyn' || name === 'Elle') {
      await db.query('INSERT INTO private.preview_grants(id,actor,sid,report_id,revision,digest,can_decide) VALUES ($1,$2,$3,$4,$5,$6,true)',
        [identity.grantId,identity.actor,identity.session,target.reportId,target.revision,target.documentHash]);
    }
  }
  // Preserve the exact serialized bytes separately from the empty member
  // projection. A failed hash or plan check rolls back the whole revision.
  await db.exec(`
    CREATE TABLE private.preview_snapshots(
      report_id uuid, revision int, digest text NOT NULL,
      document_bytes text NOT NULL, plan_bytes text NOT NULL, calibration_bytes text NOT NULL,
      PRIMARY KEY(report_id,revision),
      FOREIGN KEY(report_id,revision) REFERENCES private.vitality_roadmap_versions(report_id,version),
      CHECK (encode(sha256(convert_to(document_bytes,'UTF8')),'hex') = digest),
      CHECK (encode(sha256(convert_to(plan_bytes,'UTF8')),'hex')
        IS NOT DISTINCT FROM (document_bytes::jsonb->>'planDigest')),
      CHECK (encode(sha256(convert_to(calibration_bytes,'UTF8')),'hex')
        IS NOT DISTINCT FROM (document_bytes::jsonb#>>'{calibrationRef,digest}')));
    ALTER TABLE private.preview_snapshots ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON private.preview_snapshots FROM PUBLIC, anon, authenticated, service_role;
  `);
  await db.transaction(async tx => {
    await tx.query(`INSERT INTO private.vitality_roadmap_versions
      (report_id, contact_id, source_workflow_id, version, state, scoring_version)
      VALUES ($1,$2,$3,$4,'under_review',$5)`, [target.reportId,contact,workflow,target.revision,doc.calibrationRef.version]);
    await tx.query(`INSERT INTO private.preview_snapshots
      (report_id,revision,digest,document_bytes,plan_bytes,calibration_bytes)
      VALUES ($1,$2,$3,$4,$5,$6)`, [target.reportId,target.revision,target.documentHash,
      draft.documentBytes,draft.planBytes,fictionalCalibrationBytes().toString('utf8')]);
  });

  function storeFor(tx) {
    const query = async (sql, args) => (await tx.query(sql,args)).rows[0];
    async function lockLatestVersion(reportId) {
      if (!await query('SELECT id FROM public.vitality_reports WHERE id=$1 FOR UPDATE',[reportId])) return null;
      const row = await query(`SELECT state, report_id AS "reportId", version AS revision,
        contact_id AS "contactId", source_workflow_id AS "workflowId", scoring_version AS "scoringVersion",
        approved_by AS "approvedBy", approved_at, released_at AS "releasedAt"
        FROM private.vitality_roadmap_versions WHERE report_id=$1 ORDER BY version DESC LIMIT 1 FOR UPDATE`,[reportId]);
      return row && {...row, approvedAt:row.approved_at?.toISOString()};
    }
    return {
      lockLatestVersion,
      async lockApprover(grantId) {
        const row = await query(`SELECT actor, id AS "grantId", report_id AS "reportId", revision,
            digest AS "documentHash", can_decide AS "canDecide", active, expires>clock_timestamp() AS unexpired
          FROM private.preview_grants WHERE id=$1 FOR UPDATE`,[grantId]);
        return row && {...row,scope:'v4-draft',audience:'founder'};
      },
      async authorizeFounder(session, key) {
        const head = await lockLatestVersion(key.reportId);
        if (head?.revision!==key.revision || !['under_review','approved'].includes(head.state)) return null;
        const grant = await query(`SELECT g.actor,g.id AS "grantId",g.can_decide AS "canDecide",
            s.document_bytes::jsonb->>'sourceDigest' AS "sourceDigest",
            s.document_bytes::jsonb#>>'{calibrationRef,digest}' AS "calibrationDigest"
          FROM private.preview_grants g JOIN private.preview_snapshots s USING(report_id,revision,digest)
          WHERE g.sid=$1 AND g.report_id=$2 AND g.revision=$3 AND g.digest=$4 AND g.active AND g.expires>clock_timestamp()
          FOR UPDATE`, [session,key.reportId,key.revision,key.documentHash]);
        return grant && {...key,...grant,scope:'v4-draft',audience:'founder'};
      },
      readPrivateV4: key => query(`SELECT report_id AS "reportId",revision,
          document_bytes AS "documentBytes",plan_bytes AS "planBytes"
        FROM private.preview_snapshots WHERE report_id=$1 AND revision=$2 AND digest=$3 FOR UPDATE`,
        [key.reportId,key.revision,key.documentHash]),
      async readCalibrationBytes(hash) {
        const row = await query(`SELECT calibration_bytes FROM private.preview_snapshots
          WHERE report_id=$1 AND revision=$2 AND digest=$3 AND document_bytes::jsonb#>>'{calibrationRef,digest}'=$4`,
          [target.reportId,target.revision,target.documentHash,hash]);
        return row && Buffer.from(row.calibration_bytes);
      },
      async latestDecision(key) {
        const row = await query(`SELECT sequence, entry, recorded_at FROM private.preview_events
          WHERE report_id=$1 AND revision=$2 ORDER BY sequence DESC LIMIT 1 FOR UPDATE`, [key.reportId,key.revision]);
        if (row && row.sequence!==row.entry.sequence) throw Error('V4_REVIEW_DENIED');
        return row ? {...row.entry, recordedAt:row.recorded_at.toISOString()} : null;
      },
      async appendDecision(entry) {
        // Keep the empty member snapshot held at every step. Only the
        // approval metadata on the synthetic version changes with its event.
        const row = await query(`INSERT INTO private.preview_events (report_id,revision,sequence,entry)
          SELECT report_id, revision, $3, $4 FROM private.preview_grants g
          WHERE report_id=$1 AND revision=$2 AND id=$5 AND actor=$6 AND digest=$7
            AND active AND can_decide AND expires>clock_timestamp()
            AND $3::int = 1 + (SELECT count(*) FROM private.preview_events e
              WHERE e.report_id=g.report_id AND e.revision=g.revision)
          RETURNING recorded_at`, [entry.reportId,entry.revision,entry.sequence,entry,entry.grantId,entry.actor,entry.documentHash]);
        if (!row) throw Error('V4_REVIEW_DENIED');
        const approving = entry.decision === 'approve';
        const updated = await query(`UPDATE private.vitality_roadmap_versions
          SET state=$3, approved_by=$4, approved_at=$5 WHERE report_id=$1 AND version=$2
          AND released_at IS NULL RETURNING state`, [entry.reportId,entry.revision,
          approving?'approved':'under_review',approving?entry.actor:null,approving?row.recorded_at:null]);
        if (!updated) throw Error('V4_REVIEW_DENIED');
      }
    };
  }

  const review = createFounderReview({transaction:fn => db.transaction(tx => fn(storeFor(tx)))});
  const candidate = {...target,contactId:contact,workflowId:workflow,sourceDigest:doc.sourceDigest,
    calibrationDigest:doc.calibrationRef.digest};
  const eligible = (tx, expected) => hasCurrentFounderApproval(storeFor(tx), expected);
  async function gate(changes={}) {
    return db.transaction(async tx => {
      const {rows:[row]} = await tx.query(`SELECT
          v.released_at IS NULL AS held,
          private.client_roadmap_issued_results(v.report_id,v.contact_id,v.source_workflow_id) AS issued,
          (SELECT max(sequence) FROM private.preview_events WHERE report_id=$1 AND revision=$4) AS sequence
        FROM private.vitality_roadmap_versions v
        WHERE v.report_id=$1 AND v.contact_id=$2 AND v.source_workflow_id=$3 AND v.version=$4`,
        [target.reportId,contact,workflow,target.revision]);
      const ready = await eligible(tx, {...candidate,sequence:row.sequence,...changes});
      return {ready,held:row.held,issued:row.issued};
    });
  }
  return {db,review,identities,target,gate,candidate,eligible,doc,plan:JSON.parse(draft.planBytes)};
}

module.exports = {previewDatabase};
