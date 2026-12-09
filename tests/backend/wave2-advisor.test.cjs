'use strict';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { after, afterEach, before, beforeEach, test } = require('node:test');
const { Client } = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE || process.env.PGHOST !== '127.0.0.1') {
  throw new Error('Disposable loopback database required');
}

const db = new Client();
const query = (sql, args = []) => db.query(sql, args);
const scalar = async (sql, args) => Object.values((await query(sql, args)).rows[0])[0];
const category = 'wave2-advisor-fixture';
let member, other, coachA, coachB, sourceId, chunkId;

async function asUser(user, sql, args = [], role = user ? 'authenticated' : 'anon') {
  await query('SAVEPOINT advisor_actor');
  try {
    await query('SET LOCAL ROLE ' + role);
    await query("SELECT set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.role',$2,true)",
      [user || '', role]);
    const result = await scalar(sql, args);
    await query('RESET ROLE');
    await query("SELECT set_config('request.jwt.claim.sub','',true),set_config('request.jwt.claim.role','',true)");
    await query('RELEASE SAVEPOINT advisor_actor');
    return result;
  } catch (error) {
    await query('ROLLBACK TO SAVEPOINT advisor_actor');
    await query('RELEASE SAVEPOINT advisor_actor');
    throw error;
  }
}

async function user() {
  const id = randomUUID();
  await query('INSERT INTO auth.users(id,email,email_confirmed_at) VALUES($1,$2,now())', [id, `${id}@example.invalid`]);
  return id;
}

async function enroll() {
  const id = await user();
  const contact = await scalar('SELECT contact_id FROM public.profiles WHERE user_id=$1', [id]);
  const journey = await scalar('INSERT INTO public.contact_journeys(contact_id,journey_key) VALUES($1,$2) RETURNING id',
    [contact, category]);
  const activation = await scalar(`INSERT INTO public.journey_enrollment_activations
    (contact_id,journey_id,program_code,program_name,amount_cents,agreement_status)
    VALUES($1,$2,$3,'Wave 2 advisor fixture',100,'waived') RETURNING id`, [contact, journey, category]);
  await query('UPDATE public.client_access SET user_id=$1,needs_onboarding_claim=false WHERE contact_id=$2', [id, contact]);
  await query('SELECT private.refresh_client_lifecycle($1)', [activation]);
  await query("INSERT INTO public.contact_tags(contact_id,tag) VALUES($1,'client') ON CONFLICT DO NOTHING", [contact]);
  const membership = await scalar('SELECT membership_id FROM public.client_access WHERE contact_id=$1', [contact]);
  await query(`INSERT INTO public.membership_entitlements(membership_id,entitlement_key,label,limit_value,status)
    VALUES($1,'ai_advisor','Fixture',20,'active') ON CONFLICT (membership_id, entitlement_key) DO NOTHING`, [membership]);
  return { id, contact, membership };
}

const dashboard = member => asUser(member.id, 'SELECT public.get_my_wave2_advisor()');
const submit = (member, question, parent = null, key = randomUUID()) => asUser(member.id,
  'SELECT public.submit_my_wave2_advisor_question($1,$2,$3,$4)', [key, category, question, parent]);
const context = (member, request) => asUser(member.id, 'SELECT public.get_my_wave2_advisor_context($1)', [request]);
const preferences = (member, enabled) => asUser(member.id,
  'SELECT public.save_my_wave2_advisor_preferences($1,$1,$1)', [enabled]);
const journal = (member, text, id = randomUUID()) => asUser(member.id,
  'SELECT public.save_my_wave2_advisor_journal($1,$2)', [id, text]);

before(() => db.connect());
after(() => db.end());
beforeEach(async () => {
  await query('BEGIN');
  await query(`CREATE OR REPLACE FUNCTION private.enrollment_payment_satisfied(a public.journey_enrollment_activations)
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
    AS $$ SELECT a.program_code='${category}' AND a.amount_cents=100 $$`);
  await query("INSERT INTO public.program_catalog(program_code,name,program_type) VALUES($1,'Wave 2 fixture','membership')", [category]);
  await query("INSERT INTO public.journey_definitions(journey_key,name,audience) VALUES($1,'Wave 2 fixture','client')", [category]);
  await query(`INSERT INTO public.coach_companion_question_types(question_type,label,handling_mode,allow_personal_context)
    VALUES($1,'General guidance','answer_if_supported',true)`, [category]);
  sourceId = await scalar(`INSERT INTO public.coach_companion_knowledge_sources
    (source_key,title,source_type,content_text,status) VALUES($1,'Approved source','other','Synthetic evidence','approved') RETURNING id`,
  [category]);
  chunkId = await scalar(`INSERT INTO public.coach_companion_knowledge_chunks(source_id,chunk_index,content,embedding)
    VALUES($1,0,'Synthetic evidence',array_fill(0.5::numeric, array[384])) RETURNING id`, [sourceId]);
  member = await enroll();
  other = await enroll();
  coachA = await user();
  coachB = await user();
  await query("INSERT INTO public.staff_directory(user_id,display_name,role) VALUES($1,'Trainer A','coach'),($2,'Trainer B','coach')", [coachA, coachB]);
});

afterEach(() => query('ROLLBACK'));

test('live context uses current released Roadmap, authorized latest score, own journal and coach changes', async () => {
  await preferences(member, true);
  const request = await submit(member, 'How is my weekly routine progressing?');
  await journal(member, 'A private journal about my weekly routine');
  await journal(other, 'Another client journal');
  await query(`INSERT INTO public.vitality_reports(contact_id,status,client_message,approved_by,approved_at,sent_at)
    VALUES($1,'sent','Latest issued Roadmap',$2,now(),now())`, [member.contact, coachA]);
  await query(`INSERT INTO public.wellness_score_snapshots(contact_id,score,methodology_version,calculated_at)
    VALUES($1,54,'fixture-v1',now()-interval '1 day'),($1,71,'fixture-v1',now()),($2,98,'fixture-v1',now())`,
  [member.contact, other.contact]);
  await query(`INSERT INTO public.client_coach_assignments(contact_id,coach_user_id) VALUES($1,$2)`, [member.contact, coachA]);
  await query(`UPDATE public.client_coach_assignments SET status='inactive' WHERE contact_id=$1 AND coach_user_id=$2`,
    [member.contact, coachA]);
  await query(`INSERT INTO public.client_coach_assignments(contact_id,coach_user_id) VALUES($1,$2),($3,$4)`,
    [member.contact, coachB, other.contact, coachA]);

  const data = await context(member, request);
  assert.equal(data.roadmap.report.message, 'Latest issued Roadmap');
  assert.deepEqual(data.scores.map(item => item.score), [71]);
  assert.deepEqual(data.journals.map(item => item.entry), ['A private journal about my weekly routine']);
  assert.deepEqual(data.coach_changes.map(item => [item.event, item.coach_name]), [
    ['assigned', 'Trainer A'], ['ended', 'Trainer A'], ['assigned', 'Trainer B'],
  ]);
  assert.equal(data.coach_changes[0].id, undefined);
  await assert.rejects(context(other, request), { code: '42501' });

  await preferences(member, false);
  const revoked = await context(member, request);
  for (const source of ['roadmap', 'scores', 'journals', 'coach_changes', 'conversation']) {
    assert.equal(revoked[source], undefined);
  }
});

test('durable follow-up links visible history and retries without another entitlement use', async () => {
  await preferences(member, true);
  const first = await submit(member, 'My first coaching question');
  const repeat = randomUUID();
  const next = await submit(member, 'A follow-up question', first, repeat);
  assert.equal(await submit(member, 'A follow-up question', first, repeat), next);
  await assert.rejects(submit(member, 'Another question', first, repeat), { code: '22023' });
  assert.deepEqual((await dashboard(member)).history.map(row => [row.id, row.follow_up_to]),
    [[first, null], [next, first]].sort((a, b) => a[0].localeCompare(b[0])));
  assert.deepEqual((await context(member, next)).conversation.map(turn => turn.question), ['My first coaching question']);
  await assert.rejects(submit(other, 'A cross-member follow-up', first), { code: '42501' });
  assert.deepEqual((await dashboard(other)).history, []);
  assert.equal(await scalar(`SELECT used_value::int FROM public.membership_entitlements
    WHERE membership_id=$1 AND entitlement_key='ai_advisor'`, [member.membership]), 2);
});

test('private storage and privileged generation methods deny member or anonymous access', async () => {
  const request = await submit(member, 'Can I view the coaching material?');
  await assert.rejects(asUser(null, 'SELECT public.get_my_wave2_advisor()'), { code: '42501' });
  await assert.rejects(asUser(member.id, 'SELECT count(*) FROM private.wave2_advisor_journal'), { code: '42501' });
  await assert.rejects(asUser(member.id, 'SELECT public.claim_wave2_advisor_generation($1,$2)', [request, member.id]),
    { code: '42501' });
  assert.equal(await asUser(null, 'SELECT public.claim_wave2_advisor_generation($1,$2)', [request, other.id], 'service_role'), false);
  assert.equal(await asUser(null, 'SELECT public.claim_wave2_advisor_generation($1,$2)', [request, member.id], 'service_role'), true);
  assert.equal(await asUser(null, 'SELECT public.claim_wave2_advisor_generation($1,$2)', [request, member.id], 'service_role'), false);
  await asUser(null, 'SELECT public.finish_wave2_advisor_generation($1,$2,$3,$4,$5)',
    [request, member.id, 'Draft for review only', [chunkId], [0.9]], 'service_role');
  const row = (await query('SELECT status,draft_answer,final_answer FROM public.coach_companion_requests WHERE id=$1', [request])).rows[0];
  assert.deepEqual(row, { status: 'coach_review', draft_answer: 'Draft for review only', final_answer: null });
  assert.equal((await dashboard(member)).history[0].answer, null);
  assert.equal(await scalar('SELECT count(*)::int FROM public.member_notifications WHERE source_id=$1', [request]), 0);
});
