const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE || process.env.PGHOST !== '127.0.0.1') {
  throw Error('Disposable loopback database required');
}

const db = new Client();
const query = (sql, args = []) => db.query(sql, args);
const scalar = async (sql, args) => Object.values((await query(sql, args)).rows[0])[0];
const denied = { code: '42501' };
const iso = value => new Date(value).toISOString();
let staff, member, other, empty, held, contact, otherContact, otherWorkflow, otherJourney;
let issuedReport, issuedWorkflow;

async function asUser(user, sql, args = []) {
  const role = user ? 'authenticated' : 'anon';
  await query('SAVEPOINT roadmap_actor');
  try {
    await query('SET LOCAL ROLE ' + role);
    await query("SELECT set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claim.role',$2,true)", [user || '', role]);
    return await scalar(sql, args);
  } finally {
    await query('ROLLBACK TO SAVEPOINT roadmap_actor');
    await query('RELEASE SAVEPOINT roadmap_actor');
  }
}

const roadmap = user => asUser(user, 'SELECT public.get_my_client_roadmap()');

async function user(label) {
  const id = randomUUID();
  await query('INSERT INTO auth.users(id,email,email_confirmed_at) VALUES($1,$2,now())', [id, `${label}-${id}@example.invalid`]);
  return id;
}

async function journey(contactId, key, status, progress, started) {
  return scalar(`INSERT INTO public.contact_journeys(contact_id,journey_key,status,progress_percent,started_at,metadata)
    VALUES($1,$2,$3,$4,$5,'{"private":"journey metadata"}') RETURNING id`, [contactId, key, status, progress, started]);
}

async function enroll(uid, programName) {
  const id = await scalar('SELECT contact_id FROM public.profiles WHERE user_id=$1', [uid]);
  const enrollmentJourney = await journey(id, 'roadmap-fixture', 'completed', 100, '2026-09-28');
  const activation = await scalar(`INSERT INTO public.journey_enrollment_activations
    (contact_id,journey_id,program_code,program_name,amount_cents,created_by,agreement_status)
    VALUES($1,$2,'roadmap-fixture',$3,100,$4,'waived') RETURNING id`, [id, enrollmentJourney, programName, staff]);
  await query('UPDATE public.client_access SET user_id=$1,needs_onboarding_claim=false WHERE contact_id=$2', [uid, id]);
  await query('SELECT private.refresh_client_lifecycle($1)', [activation]);
  return id;
}

async function workflow(contactId, type, status, progress, lastActivity, completed = null, uid = null) {
  return scalar(`INSERT INTO public.workflow_records
    (contact_id,workflow_type,status,completion_percent,started_at,completed_at,last_activity_at,current_step,user_id)
    VALUES($1,$2,$3,$4,'2026-10-01',$6,$5,'Private workflow step text',$7) RETURNING id`,
  [contactId, type, status, progress, lastActivity, completed, uid]);
}

async function report(contactId, { workflowId, journeyId, status = 'sent', message, approved = '2026-10-03', sent = '2026-10-05' }) {
  return scalar(`INSERT INTO public.vitality_reports
    (contact_id,workflow_id,journey_id,status,client_message,coach_summary,storage_path,approved_by,approved_at,sent_at)
    VALUES($1,$2,$3,$4,$5,'Private coach note','private-report.pdf',$6,$7,$8) RETURNING id`,
  [contactId, workflowId, journeyId, status, message, staff, approved, sent]);
}

function releaseVersion({ version, snapshot, recipient = contact, workflowId = issuedWorkflow,
  state = 'released', released = '2026-10-05' }) {
  return scalar(`INSERT INTO private.vitality_roadmap_versions
    (report_id,contact_id,source_workflow_id,version,state,scoring_version,approved_snapshot,approved_by,approved_at,released_at)
    VALUES($1,$2,$3,$4,$5,'synthetic-case-v1',$6,$7,'2026-10-03',$8) RETURNING id`,
  [issuedReport, recipient, workflowId, version, state, snapshot, staff, released]);
}

before(async () => {
  await db.connect();
  await query('BEGIN');
  await query("SET LOCAL TIME ZONE 'UTC'");
  staff = await user('staff');
  member = await user('member');
  other = await user('other');
  empty = await user('empty');
  held = await user('held');
  await query("INSERT INTO public.staff_access(user_id,role,contact_scope,display_name) VALUES($1,'owner','all','Fixture Owner')", [staff]);

  // Simulate paid fixture accounts without changing the production payment hold.
  // The transaction rolls back the override with the synthetic records.
  await query(`CREATE OR REPLACE FUNCTION private.enrollment_payment_satisfied(a public.journey_enrollment_activations)
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
    AS $$ SELECT a.program_code='roadmap-fixture' AND a.program_name='Paid Roadmap fixture' $$`);
  await query(`INSERT INTO public.program_catalog(program_code,name,program_type)
    VALUES('roadmap-fixture','Synthetic Roadmap program','membership')`);
  await query(`INSERT INTO public.journey_definitions(journey_key,name,audience) VALUES
    ('roadmap-fixture','Unlinked enrollment','client'),
    ('assessment_first','Vitality Assessment First','client'),
    ('roadmap-linked','Report-linked path','client'),
    ('roadmap-secure-intake','Assessment-linked path','client'),
    ('roadmap-other','Other client path','client')`);
  await query(`INSERT INTO public.journey_step_definitions
    (journey_key,step_key,step_order,name,step_type,client_label,staff_label) VALUES
    ('assessment_first','vitality_assessment',1,'Staff assessment name','assessment','Complete your Vitality Assessment','Internal assessment review'),
    ('assessment_first','report_review',2,'Staff report name','coach_action','Your report is being reviewed','Internal report review'),
    ('assessment_first','private_lookup',3,'Staff-only task','system',NULL,'Internal case handling'),
    ('assessment_first','not_instantiated',4,'Template-only task','content','Template-only label',NULL),
    ('roadmap-linked','report_send',1,'Staff report send','coach_action','Receive your Vitality report',NULL),
    ('roadmap-secure-intake','vitality_assessment',1,'Staff intake title','assessment','Complete your Vitality Assessment',NULL),
    ('roadmap-other','other_step',1,'Other staff step','coach_action','Other client step',NULL)`);

  contact = await enroll(member, 'Paid Roadmap fixture');
  otherContact = await enroll(other, 'Paid Roadmap fixture');
  const emptyContact = await enroll(empty, 'Paid Roadmap fixture');
  await enroll(held, 'Held Roadmap fixture');

  const assessmentJourney = await journey(contact, 'assessment_first', 'completed', 100, '2026-10-01');
  const linkedJourney = await journey(contact, 'roadmap-linked', 'converted', 25, '2026-10-02');
  otherJourney = await journey(otherContact, 'roadmap-other', 'active', 77, '2026-10-02');
  await query(`INSERT INTO public.contact_journey_steps
    (journey_id,step_key,step_order,name,step_type,status,due_at,completed_at,metadata) VALUES
    ($1,'report_review',2,'Operational review title','coach_action','waiting_revit','2026-10-04',NULL,'{}'),
    ($1,'private_lookup',3,'Staff-only instantiated task','system','pending',NULL,NULL,'{}'),
    ($1,'vitality_assessment',1,'Operational assessment title','assessment','completed','2026-10-03','2026-10-02','{"private":"step metadata"}'),
    ($2,'report_send',1,'Operational send title','coach_action','completed',NULL,'2026-10-05','{}'),
    ($3,'other_step',1,'Other operational step','coach_action','pending',NULL,NULL,'{}')`,
  [assessmentJourney, linkedJourney, otherJourney]);

  issuedWorkflow = await workflow(contact, 'vitality_assessment', 'completed', 100, '2026-10-02', '2026-10-02');
  await workflow(contact, 'vitality_assessment', 'abandoned', 12, '2026-10-08');
  await workflow(contact, 'enrollment', 'in_progress', 30, '2026-10-09');
  const mismatchedWorkflow = await workflow(emptyContact, 'vitality_assessment', 'in_progress', 32, '2026-10-10', null, other);
  otherWorkflow = await workflow(otherContact, 'vitality_assessment', 'in_progress', 65, '2026-10-02', null, other);

  await report(contact, { message: 'Older delivered message', sent: '2026-10-04' });
  issuedReport = await report(contact, { workflowId: issuedWorkflow, journeyId: linkedJourney, message: 'Delivered member message' });
  await report(contact, { status: 'awaiting_review', message: 'Unreleased review message', approved: null, sent: null });
  await report(contact, { status: 'approved', message: 'Approved draft awaiting delivery', sent: null });
  await report(contact, { message: 'Sent without approval', approved: null, sent: '2026-10-06' });
  await report(contact, { message: 'Unverified release time', sent: null });
  await report(otherContact, { journeyId: otherJourney, message: 'Other member message' });
  await report(emptyContact, { workflowId: mismatchedWorkflow, message: 'Wrong user on linked workflow' });
});

after(async () => {
  await query('ROLLBACK');
  await db.end();
});
beforeEach(() => query('SAVEPOINT roadmap_case'));
afterEach(async () => {
  await query('ROLLBACK TO SAVEPOINT roadmap_case');
  await query('RELEASE SAVEPOINT roadmap_case');
});

test('Roadmap shows the latest actual assessment and ordered client-facing journey steps', async () => {
  const data = await roadmap(member);
  assert.deepEqual({ ...data.assessment, started_at: iso(data.assessment.started_at), completed_at: iso(data.assessment.completed_at) }, {
    status: 'completed', completion_percent: 100,
    started_at: '2026-10-01T00:00:00.000Z', completed_at: '2026-10-02T00:00:00.000Z',
  });
  assert.deepEqual(data.journeys.map(({ name, status, progress_percent }) => [name, status, progress_percent]), [
    ['Report-linked path', 'converted', 25], ['Vitality Assessment First', 'completed', 100],
  ]);
  assert.deepEqual(data.journeys[0].steps.map(({ name, status }) => [name, status]), [['Receive your Vitality report', 'completed']]);
  const steps = data.journeys[1].steps;
  assert.deepEqual(steps.map(({ name, status }) => [name, status]), [
    ['Complete your Vitality Assessment', 'completed'], ['Your report is being reviewed', 'waiting_revit'],
  ]);
  assert.equal(iso(steps[0].completed_at), '2026-10-02T00:00:00.000Z');
  assert.equal(iso(steps[1].due_at), '2026-10-04T00:00:00.000Z');
  assert.deepEqual(Object.keys(steps[0]).sort(), ['completed_at', 'due_at', 'name', 'status']);
});

test('Roadmap returns only the latest sent and approved client message', async () => {
  await report(contact, { journeyId: otherJourney, message: 'Wrong recipient journey link', sent: '2026-10-07' });
  await report(contact, { workflowId: otherWorkflow, message: 'Wrong recipient workflow link', sent: '2026-10-08' });
  const { report: delivered } = await roadmap(member);
  assert.deepEqual({ ...delivered, sent_at: iso(delivered.sent_at) }, {
    status: 'sent', sent_at: '2026-10-05T00:00:00.000Z', message: 'Delivered member message',
  });
  assert.equal(await asUser(member, 'SELECT count(*)::int FROM public.vitality_reports'), 0);
  await assert.rejects(asUser(member, 'SELECT count(*) FROM private.vitality_assessment_drafts'), denied);
});

test('Roadmap projects one immutable issued version and rejects another recipient or unpublished draft', async () => {
  await releaseVersion({ version: 1, snapshot: { score: 53 } });
  const snapshotId = await releaseVersion({ version: 2, snapshot: {
    score: 78,
    chart: [
      { label: 'Nutrition', score: 81, trace: 'Private evidence' },
      { label: 'Sleep', score: 0 },
      { label: 'Invalid', score: 120 },
    ],
    recommendations: [{ title: 'Keep a sleep routine', description: 'Reviewed recommendation', ref: 'Private citation' }],
    internal: 'Private report trace',
  } });
  await releaseVersion({ version: 3, snapshot: { score: 30 }, state: 'approved', released: null });
  await releaseVersion({ version: 4, snapshot: { score: 40 }, recipient: otherContact });
  await releaseVersion({ version: 5, snapshot: { score: 50 }, workflowId: otherWorkflow });
  await releaseVersion({ version: 6, snapshot: { score: 60 }, released: '2999-01-01' });

  const { report: delivered } = await roadmap(member);
  assert.deepEqual({ ...delivered, sent_at: iso(delivered.sent_at) }, {
    status: 'sent', sent_at: '2026-10-05T00:00:00.000Z', message: 'Delivered member message', score: 78,
    chart: [{ label: 'Nutrition', score: 81 }, { label: 'Sleep', score: 0 }],
    recommendations: [{ title: 'Keep a sleep routine', description: 'Reviewed recommendation' }],
  });
  assert.equal((await roadmap(other)).report.score, undefined);
  await assert.rejects(asUser(member, 'SELECT count(*) FROM private.vitality_roadmap_versions'), denied);
  await assert.rejects(asUser(member, 'SELECT private.client_roadmap_issued_results($1,$2,$3)',
    [issuedReport, contact, issuedWorkflow]), denied);

  await query('SAVEPOINT before_immutable_write');
  await assert.rejects(query("UPDATE private.vitality_roadmap_versions SET approved_snapshot='{}' WHERE id=$1", [snapshotId]),
    { code: '55000' });
  await query('ROLLBACK TO SAVEPOINT before_immutable_write');
  await query('RELEASE SAVEPOINT before_immutable_write');
});

test('a secure assessment can link a stored journey before any report exists', async () => {
  const intakeJourney = await journey(contact, 'roadmap-secure-intake', 'active', 40, '2026-10-10');
  await query("UPDATE public.workflow_records SET status='abandoned' WHERE contact_id=$1 AND workflow_type='vitality_assessment'", [contact]);
  const intakeWorkflow = await workflow(contact, 'vitality_assessment', 'in_progress', 40, '2026-10-10');
  await query(`INSERT INTO private.vitality_assessment_drafts(contact_id,workflow_id,journey_id,recipient,identity,snapshot)
    VALUES($1,$2,$3,'fixture@example.invalid','{}','{"fields":{"private":"Assessment answer"}}')`,
  [contact, intakeWorkflow, intakeJourney]);
  await query(`INSERT INTO public.contact_journey_steps(journey_id,step_key,step_order,name,step_type,status)
    VALUES($1,'vitality_assessment',1,'Staff-only intake title','assessment','in_progress')`, [intakeJourney]);
  assert.equal(await scalar('SELECT count(*)::int FROM public.vitality_reports WHERE journey_id=$1', [intakeJourney]), 0);
  const data = await roadmap(member);
  assert.equal(data.assessment.status, 'in_progress');
  assert.equal(data.assessment.completion_percent, 40);
  assert.equal(data.journeys[0].name, 'Assessment-linked path');
  assert.equal(data.journeys[0].steps[0].name, 'Complete your Vitality Assessment');
  assert.doesNotMatch(JSON.stringify(data), /Assessment answer|fixture@example.invalid|Staff-only intake title/);
});

test('each client sees their own Roadmap and cannot supply another client as a target', async () => {
  const data = await roadmap(other);
  assert.equal(data.assessment.status, 'in_progress');
  assert.equal(data.assessment.completion_percent, 65);
  assert.equal(data.assessment.completed_at, null);
  assert.equal(data.report.message, 'Other member message');
  assert.deepEqual(data.journeys.map(row => row.name), ['Other client path']);
  assert.equal(data.journeys[0].steps[0].name, 'Other client step');
  assert.doesNotMatch(JSON.stringify(await roadmap(member)), /Other client|Other member|Private|private|Staff-only|Template-only/);
  await assert.rejects(asUser(member, 'SELECT public.get_my_client_roadmap($1::uuid)', [otherContact]), { code: '42883' });
});

test('a paid client with only a mismatched workflow user and report sees the empty contract', async () => {
  assert.deepEqual(await roadmap(empty), { assessment: null, report: null, journeys: [] });
});

test('anonymous, staff-only, held, and unclaimed accounts cannot load Roadmap records', async () => {
  for (const uid of [null, staff, held]) await assert.rejects(roadmap(uid), denied);
  await query('UPDATE public.client_access SET needs_onboarding_claim=true WHERE contact_id=$1', [contact]);
  await assert.rejects(roadmap(member), denied);
});
