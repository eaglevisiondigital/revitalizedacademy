'use strict';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { Client } = require('pg');

if (process.env.PGHOST !== '127.0.0.1' || !/^rva_gate_\d+_\d+$/.test(process.env.PGDATABASE || '')) {
  throw new Error('Use a disposable local database with the Wave 2 preview migration.');
}

test('score reuses issued assessments, treats manual/device readings equally, caps movement and recalibrates', async t => {
  const db = new Client();
  await db.connect();
  await db.query('BEGIN');
  t.after(async () => {
    await db.query('ROLLBACK');
    await db.end();
  });

  async function scalar(sql, params = []) {
    const result = await db.query(sql, params);
    return Object.values(result.rows[0] || {})[0];
  }

  async function identity(uid) {
    await db.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [uid || '']);
  }

  const owner = randomUUID();
  await db.query('INSERT INTO auth.users (id, email, email_confirmed_at) VALUES ($1,$2,now())',
    [owner, `score-staff-${owner}@example.invalid`]);
  await db.query(`INSERT INTO public.program_catalog (program_code, name, program_type)
    VALUES ('wave2-score-fixture', 'Synthetic score program', 'membership')`);
  await db.query(`INSERT INTO public.journey_definitions (journey_key, name, audience)
    VALUES ('wave2-score-fixture', 'Synthetic score journey', 'client')`);
  await db.query(`CREATE OR REPLACE FUNCTION private.enrollment_payment_satisfied(a public.journey_enrollment_activations)
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
    AS $$ SELECT a.program_code = 'wave2-score-fixture' $$`);

  async function member() {
    const user = randomUUID();
    await db.query('INSERT INTO auth.users (id, email, email_confirmed_at) VALUES ($1,$2,now())',
      [user, `score-member-${user}@example.invalid`]);
    const contact = await scalar('SELECT contact_id FROM public.profiles WHERE user_id = $1', [user]);
    const journey = await scalar(`INSERT INTO public.contact_journeys(contact_id, journey_key)
      VALUES ($1, 'wave2-score-fixture') RETURNING id`, [contact]);
    const activation = await scalar(`INSERT INTO public.journey_enrollment_activations
      (contact_id, journey_id, program_code, program_name, amount_cents, agreement_status)
      VALUES ($1,$2,'wave2-score-fixture','Synthetic score program',100,'waived') RETURNING id`, [contact, journey]);
    await db.query('UPDATE public.client_access SET user_id = $1, needs_onboarding_claim = false WHERE contact_id = $2', [user, contact]);
    await db.query('SELECT private.refresh_client_lifecycle($1)', [activation]);
    await db.query("INSERT INTO public.contact_tags (contact_id, tag) VALUES ($1, 'client')", [contact]);
    return { user, contact, journey };
  }

  async function issue(subject) {
    subject.workflow = await scalar(`INSERT INTO public.workflow_records
      (contact_id, user_id, workflow_type, status, completion_percent, completed_at)
      VALUES ($1,$2,'vitality_assessment','completed',100,'2026-12-01T12:00Z') RETURNING id`,
    [subject.contact, subject.user]);
    subject.report = await scalar(`INSERT INTO public.vitality_reports
      (contact_id,workflow_id,journey_id,status,approved_by,approved_at,sent_at)
      VALUES ($1,$2,$3,'sent',$4,'2026-12-01T13:00Z','2026-12-01T14:00Z') RETURNING id`,
    [subject.contact, subject.workflow, subject.journey, owner]);
    return release(subject, 1, 50, '2026-12-01T14:00Z');
  }

  function release(subject, version, score, at) {
    return scalar(`INSERT INTO private.vitality_roadmap_versions
      (report_id,contact_id,source_workflow_id,version,state,scoring_version,approved_snapshot,approved_by,approved_at,released_at)
      VALUES ($1,$2,$3,$4,'released','synthetic-score',jsonb_build_object('score',$5::int),$6,$7,$7) RETURNING id`,
    [subject.report, subject.contact, subject.workflow, version, score, owner, at]);
  }

  async function calculate(subject, timestamp) {
    await identity(subject.user);
    const output = await scalar('SELECT private.wave2_calculate_score_movement($1,$2)', [subject.contact, timestamp]);
    await identity();
    return output;
  }

  async function configure(version, cap) {
    await db.query(`INSERT INTO private.wave2_score_configurations VALUES
      ($1,true,28,90,84,0,100,$2,12,1,1,0,0,0,0,7,8)`, [version, cap]);
    await db.query(`INSERT INTO private.wave2_score_factors VALUES
      ($1,'sleep_target_nights','Nights in range','%','behavior','activity','higher',1,40)`, [version]);
    await db.query('UPDATE private.wave2_score_activation SET config_version = $1', [version]);
  }

  await db.query(`INSERT INTO public.progress_metric_catalog
    (metric_key,label,category,unit,minimum_value,maximum_value,member_trackable)
    VALUES ('sleep_duration','Sleep duration','sleep','hours',0,24,true) ON CONFLICT DO NOTHING`);

  const manual = await member();
  const device = await member();
  await configure('score-fixture-1', 4);
  for (const [subject, source] of [[manual, 'member'], [device, 'integration']]) {
    await issue(subject);
    await db.query(`INSERT INTO public.progress_entries(contact_id,metric_key,value_numeric,recorded_at,source)
      VALUES ($1,'sleep_duration',5,'2026-11-30T08:00Z',$2)`, [subject.contact, source]);
    assert.equal((await calculate(subject, '2026-12-01T18:00Z')).score, 50);
    await db.query(`INSERT INTO public.progress_entries(contact_id,metric_key,value_numeric,recorded_at,source)
      VALUES ($1,'sleep_duration',2,'2026-12-02T08:00Z',$2), ($1,'sleep_duration',7.5,'2026-12-02T09:00Z',$3)`,
    [subject.contact, source === 'member' ? 'integration' : 'member', source]);
  }

  const manualScore = await calculate(manual, '2026-12-02T12:00Z');
  const deviceScore = await calculate(device, '2026-12-02T12:00Z');
  assert.deepEqual(manualScore, deviceScore);
  assert.equal(manualScore.baseline_score, 50);
  assert.equal(manualScore.score, 54);
  assert.equal(manualScore.adjustment, -8);
  assert.equal(manualScore.factors[0].current, 100);
  assert.equal(manualScore.factors[0].baseline, 0);
  assert.equal(manualScore.factors[0].change_points + manualScore.adjustment, manualScore.moved);
  assert.equal((await calculate(manual, '2026-12-03T12:00Z')).score, 54);

  const retakeVersion = await release(manual, 2, 73, '2026-12-05T14:00Z');
  await db.query(`INSERT INTO private.wave2_score_reassessments(roadmap_version_id,completed_at) VALUES ($1,'2026-12-05T12:00Z')`,
    [retakeVersion]);
  assert.equal((await calculate(manual, '2026-12-05T13:00Z')).baseline_score, 50);
  const recalibrated = await calculate(manual, '2026-12-05T15:00Z');
  assert.equal(recalibrated.score, 73);
  assert.equal(recalibrated.recalibrated, true);
  assert.equal(recalibrated.reassessment_due_on, '2027-03-05');
  assert.equal((await calculate(device, '2026-12-05T15:00Z')).baseline_score, 50);

  await configure('score-fixture-2', 2);
  const revised = await calculate(device, '2026-12-06T12:00Z');
  assert.equal(revised.config_version, 'score-fixture-2');
  assert.equal(revised.configuration_changed, true);
  assert.equal(revised.score, 56);
  assert.equal(revised.adjustment, revised.moved);
  assert.equal(await scalar("SELECT count(*)::int FROM public.wellness_score_snapshots WHERE contact_id = ANY($1::uuid[])",
    [[manual.contact, device.contact]]), 0);

  const unassessed = await member();
  await identity(unassessed.user);
  await db.query('SET LOCAL ROLE authenticated');
  assert.equal((await scalar('SELECT public.get_my_wave2_score_movement()')).status, 'awaiting_assessment');
  await db.query('SAVEPOINT private_score_denial');
  await assert.rejects(scalar('SELECT count(*) FROM private.wave2_score_daily'), { code: '42501' });
  await db.query('ROLLBACK TO SAVEPOINT private_score_denial');
  await db.query('RESET ROLE');
  const unauthorized = randomUUID();
  await identity(unauthorized);
  await db.query('SET LOCAL ROLE authenticated');
  await assert.rejects(scalar('SELECT public.get_my_wave2_score_movement()'), { code: '42501' });
});
