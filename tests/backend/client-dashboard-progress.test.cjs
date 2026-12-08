const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { resolve } = require('node:path');
const { Client } = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE || process.env.PGHOST !== '127.0.0.1') {
  throw Error('Disposable loopback database required');
}

const fixtureRoot = process.env.RVA_BACKEND_FIXTURE_ROOT || resolve(__dirname, '../..');
const metadata = require(resolve(fixtureRoot, 'supabase/baselines/2026-09-26/metadata.json'));
const db = new Client();
const q = (sql, args = []) => db.query(sql, args);
const value = async (sql, args) => Object.values((await q(sql, args)).rows[0])[0];

let owner, coach, member, other, held, contact, otherContact, minor, day, previous, recent, course, thread;
let scheduledStart;

async function asUser(user, sql, args = [], retainChanges = false) {
  const role = user ? 'authenticated' : 'anon';
  await q('SAVEPOINT surface_actor');
  let succeeded = false;
  try {
    await q('SET LOCAL ROLE ' + role);
    await q("SELECT set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claim.role',$2,true)", [user || '', role]);
    const result = await value(sql, args);
    succeeded = true;
    return result;
  } finally {
    if (!retainChanges || !succeeded) await q('ROLLBACK TO SAVEPOINT surface_actor');
    else {
      await q('RESET ROLE');
      await q("SELECT set_config('request.jwt.claim.sub','',true), set_config('request.jwt.claim.role','',true)");
    }
    await q('RELEASE SAVEPOINT surface_actor');
  }
}

const dashboard = user => asUser(user, 'SELECT public.get_my_client_dashboard($1::date)', [day]);
const progress = (user, days = 7, end = day) =>
  asUser(user, 'SELECT public.get_my_client_progress($1::integer,$2::date)', [days, end]);
const coaching = (user, target = contact) =>
  asUser(user, 'SELECT public.get_coaching_client_progress($1::uuid,7,$2::date)', [target, day]);
const denied = { code: '42501' };

async function user(name) {
  const id = randomUUID();
  await q('INSERT INTO auth.users(id,email,email_confirmed_at) VALUES($1,$2,now())', [id, id + '@example.invalid']);
  await q('UPDATE public.contacts SET first_name=$2 WHERE id=(SELECT contact_id FROM public.profiles WHERE user_id=$1)', [id, name]);
  return id;
}

async function enrollment(uid, name) {
  const id = await value('SELECT contact_id FROM public.profiles WHERE user_id=$1', [uid]);
  const journey = await value("INSERT INTO public.contact_journeys(contact_id,journey_key) VALUES($1,'surface-fixture') RETURNING id", [id]);
  await q(`INSERT INTO public.journey_enrollment_activations
    (contact_id,journey_id,program_code,program_name,amount_cents,created_by,agreement_status)
    VALUES($1,$2,'surface-fixture',$3,100,$4,'waived')`, [id, journey, name, owner]);
  await q('UPDATE public.client_access SET user_id=$1,needs_onboarding_claim=false WHERE contact_id=$2', [uid, id]);
  await q('SELECT private.refresh_client_lifecycle(id) FROM public.journey_enrollment_activations WHERE journey_id=$1', [journey]);
  return id;
}

async function conversation(target, type, title, body) {
  const id = await value(`INSERT INTO public.member_conversations(contact_id,conversation_type,title)
    VALUES($1,$2,$3) RETURNING id`, [target, type, title]);
  await q(`INSERT INTO public.member_conversation_participants(conversation_id,user_id,participant_type,contact_id)
    VALUES($1,$2,'member',$3)`, [id, member, contact]);
  await q(`INSERT INTO public.member_messages(conversation_id,sender_user_id,body) VALUES($1,$2,$3)`, [id, coach, body]);
  return id;
}

before(async () => {
  await db.connect();
  await q('BEGIN');
  await q("SET LOCAL TIME ZONE 'UTC'");
  day = await value('SELECT current_date::text');
  previous = await value('SELECT (current_date-1)::text');
  recent = await value('SELECT (current_date-3)::text');

  for (const permission of metadata.permission_catalog) {
    const keys = Object.keys(permission);
    const values = keys.map((_, index) => '$' + (index + 1)).join(',');
    await q(`INSERT INTO public.staff_permission_catalog(${keys.join(',')}) VALUES(${values}) ON CONFLICT DO NOTHING`,
      Object.values(permission));
  }
  for (const entry of metadata.permission_defaults) {
    await q(`INSERT INTO public.staff_role_permission_defaults(role,permission_key,allowed)
      VALUES($1,$2,$3) ON CONFLICT DO NOTHING`, [entry.role, entry.permission_key, entry.allowed]);
  }
  await q(`INSERT INTO public.achievement_catalog(achievement_key,title,description)
    VALUES('first_checkin','First check-in','Synthetic achievement fixture') ON CONFLICT DO NOTHING`);
  owner = await user('Owner');
  coach = await user('Fixture Coach');
  member = await user('Own Member');
  other = await user('Other Member');
  held = await user('Held Member');
  await q(`INSERT INTO public.staff_access(user_id,role,contact_scope,display_name)
    VALUES($1,'owner','all','Fixture Owner'),($2,'coach','all','Fixture Coach')`, [owner, coach]);
  await q("UPDATE public.staff_access SET onboarding_status='complete' WHERE user_id=$1", [coach]);

  // The production payment hold remains intact in source. Simulate a paid activation
  // only in this rolled-back fixture, keeping real caller checks and RLS active.
  await q(`CREATE OR REPLACE FUNCTION private.enrollment_payment_satisfied(a public.journey_enrollment_activations)
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS
    $$ SELECT a.program_code='surface-fixture' AND a.program_name='Paid dashboard fixture' $$`);
  await q(`INSERT INTO public.program_catalog(program_code,name,program_type)
    VALUES('surface-fixture','Synthetic client surface program','membership')`);
  await q(`INSERT INTO public.journey_definitions(journey_key,name,audience)
    VALUES('surface-fixture','Synthetic client surface journey','client')`);
  contact = await enrollment(member, 'Paid dashboard fixture');
  otherContact = await enrollment(other, 'Paid dashboard fixture');
  await enrollment(held, 'Held dashboard fixture');
  await q('INSERT INTO public.client_coach_assignments(contact_id,coach_user_id,assigned_by) VALUES($1,$2,$3)', [contact, coach, owner]);

  const habit = await value(`INSERT INTO public.client_habits(contact_id,title,target_per_period,unit,starts_on,created_by)
    VALUES($1,'Walk after lunch',2,'walks',current_date-1,$2) RETURNING id`, [contact, owner]);
  await q(`INSERT INTO public.client_habits(contact_id,title,starts_on,ends_on,created_by)
    VALUES($1,'Expired routine',current_date-30,current_date-15,$3),($2,'Other member habit',current_date,NULL,$3)`, [contact, otherContact, owner]);
  const pausedHabit = await value(`INSERT INTO public.client_habits(contact_id,title,starts_on,status,created_by)
    VALUES($1,'Paused routine',current_date-4,'paused',$2) RETURNING id`, [contact, owner]);
  await q(`INSERT INTO public.habit_checkins(habit_id,contact_id,checkin_date,value,created_by)
    VALUES($1,$2,current_date-1,1,$3),($1,$2,current_date,2,$3),
      ($4,$2,current_date-3,1,$3),($4,$2,current_date,1,$3)`, [habit, contact, member, pausedHabit]);
  await q(`INSERT INTO public.progress_metric_catalog(metric_key,label,category,unit) VALUES('weight','Weight','body','lb')
    ON CONFLICT(metric_key) DO UPDATE SET unit=excluded.unit`);
  await q(`INSERT INTO public.progress_entries(contact_id,metric_key,value_numeric,recorded_at,note)
    VALUES($1,'weight',181,current_date-interval '3 days','private note'),
      ($1,'weight',180,current_date-interval '1 day','private note'),
      ($1,'weight',179,current_date-interval '1 day'+interval '1 hour','private note'),
      ($1,'weight',190,current_date-interval '12 days','older'),
      ($2,'weight',235,current_date-interval '2 days','unrelated')`, [contact, otherContact]);

  const mealPlan = await value(`INSERT INTO public.client_meal_plans(contact_id,assigned_by,title,starts_on)
    VALUES($1,$2,'Local meal plan',current_date-7) RETURNING id`, [contact, owner]);
  await q(`INSERT INTO public.client_meal_plan_items(meal_plan_id,contact_id,scheduled_date,meal_slot,custom_title,status,sort_order)
    VALUES($1,$2,current_date-1,'lunch','Vegetable bowl','completed',2),
      ($1,$2,current_date,'breakfast','Oats','completed',1),
      ($1,$2,current_date,'dinner','Rice bowl','planned',3)`, [mealPlan, contact]);
  await q(`INSERT INTO public.nutrition_logs(contact_id,log_date,meal_slot,adherence_percent,created_by,source)
    VALUES($1,current_date,'breakfast',80,$3,'member'),($1,current_date,'dinner',NULL,$3,'member'),
      ($1,current_date-1,'lunch',40,$3,'member'),($2,current_date,'lunch',100,$4,'member'),
      ($1,current_date,'breakfast',10,$5,'staff')`, [contact, otherContact, member, other, coach]);

  course = await value(`INSERT INTO public.learning_courses(course_key,title,status)
    VALUES('surface-fixture','Local foundations','published') RETURNING id`);
  await q(`INSERT INTO public.client_course_enrollments(contact_id,course_id,progress_percent,last_activity_at)
    VALUES($1,$3,63,now()),($2,$3,11,now())`, [contact, otherContact, course]);
  await q(`INSERT INTO public.wellness_score_snapshots(contact_id,score,methodology_version)
    VALUES($1,92,'fixture'),($2,37,'fixture')`, [contact, otherContact]);

  scheduledStart = await value(`INSERT INTO public.coaching_sessions(contact_id,coach_user_id,scheduled_start,format)
    VALUES($1,$2,now()+interval '2 days','video') RETURNING scheduled_start`, [contact, coach]);
  await q(`INSERT INTO public.coaching_sessions(contact_id,coach_user_id,scheduled_start,status,format)
    VALUES($1,$3,now()+interval '1 day','cancelled','in_person'),
      ($1,$3,now()+interval '3 days','scheduled','in_person'),
      ($2,$3,now()+interval '1 day','scheduled','in_person')`, [contact, otherContact, coach]);

  thread = await conversation(contact, 'coach_client', 'My coaching conversation', 'Your next check-in');
  await conversation(otherContact, 'coach_client', 'Other contact conversation', 'Other member message');
  await conversation(contact, 'family', 'Family conversation', 'Family message');

  minor = await value("INSERT INTO public.contacts(first_name,last_name) VALUES('Synthetic','Minor') RETURNING id");
  const household = await value('SELECT household_id FROM public.client_access WHERE contact_id=$1', [contact]);
  await q("UPDATE public.households SET household_type='family' WHERE id=$1", [household]);
  await q("UPDATE public.household_members SET relationship_type='husband',sex='male' WHERE contact_id=$1", [contact]);
  await q(`INSERT INTO public.household_members(household_id,contact_id,relationship_type,date_of_birth,guardian_contact_id)
    VALUES($1,$2,'child',(current_date-interval '10 years')::date,$3)`, [household, minor, contact]);
  await q('INSERT INTO public.client_coach_assignments(contact_id,coach_user_id,assigned_by) VALUES($1,$2,$3)', [minor, coach, owner]);
});

after(async () => {
  await q('ROLLBACK');
  await db.end();
});
beforeEach(() => q('SAVEPOINT surface_case'));
afterEach(async () => {
  await q('ROLLBACK TO SAVEPOINT surface_case');
  await q('RELEASE SAVEPOINT surface_case');
});

test('member dashboard composes the signed-in contact’s daily records', async () => {
  const data = await dashboard(member);
  assert.equal(data.first_name, 'Own Member');
  assert.equal(data.date, day);
  assert.deepEqual(data.habits.map(({ name, completed, value, target, unit }) => ({ name, completed, value, target, unit })), [
    { name: 'Walk after lunch', completed: true, value: 2, target: 2, unit: 'walks' },
  ]);
  assert.deepEqual(data.nutrition.meals.map(({ name, completed }) => [name, completed]), [['Oats', true], ['Rice bowl', false]]);
  assert.equal(data.nutrition.planned, 2);
  assert.equal(data.nutrition.completed, 1);
  assert.equal(data.nutrition.logged_entries, 2);
  assert.equal(data.nutrition.average_logged_adherence, 80);
  assert.equal(data.course.course_id, course);
  assert.equal(data.course.title, 'Local foundations');
  assert.equal(data.course.progress_percent, 63);
  assert.equal(data.health_score, 92);
  assert.equal(data.streak, 1);
  assert.equal(new Date(data.next_coaching.date).toISOString(), scheduledStart.toISOString());
  assert.equal(data.next_coaching.format, 'video');
  assert.equal((await dashboard(other)).course.progress_percent, 11);
});

test('unread messages require active participation in the signed-in contact’s conversation', async () => {
  const data = await dashboard(member);
  assert.equal(data.unread_messages, 1);
  assert.deepEqual(data.messages.map(({ id, title, unread_count, preview }) => ({ id, title, unread_count, preview })), [
    { id: thread, title: 'My coaching conversation', unread_count: 1, preview: 'Your next check-in' },
  ]);
  await q('UPDATE public.member_conversation_participants SET left_at=now() WHERE conversation_id=$1', [thread]);
  const afterLeaving = await dashboard(member);
  assert.equal(afterLeaving.unread_messages, 0);
  assert.deepEqual(afterLeaving.messages, []);
});

test('progress uses scoped readings and bounded habit and nutrition summaries', async () => {
  const data = await progress(member);
  assert.equal(data.start_date, await value('SELECT (current_date-6)::text'));
  assert.equal(data.end_date, day);
  assert.deepEqual(data.weight.map(({ date, value, unit }) => ({ date, value, unit })), [
    { date: recent, value: 181, unit: 'lb' }, { date: previous, value: 179, unit: 'lb' },
  ]);
  assert.equal(new Date(data.weight[1].recorded_at).toISOString(), previous + 'T01:00:00.000Z');
  assert.deepEqual(data.habits.filter(row => row.total > 0), [
    { date: recent, completed: 1, total: 1 }, { date: previous, completed: 0, total: 1 }, { date: day, completed: 2, total: 2 },
  ]);
  assert.deepEqual(data.nutrition, { planned: 3, completed: 2, days_with_plan: 2, days_with_completion: 2,
    logged_entries: 3, average_logged_adherence: 60 });
  const oneDay = await progress(member, 1);
  assert.deepEqual(oneDay.weight, []);
  assert.equal(oneDay.nutrition.planned, 2);
  assert.equal((await progress(other)).weight[0].value, 235);
});

test('synced weight retains its recorded unit without a duplicate mirror in the catalog unit', async () => {
  await q(`INSERT INTO public.health_integration_providers(provider_key,name,provider_type,connection_mode)
    VALUES('surface-fixture','Local fixture','wearable','manual')`);
  await q(`INSERT INTO public.health_observations(contact_id,provider_key,metric_key,value_numeric,unit,observed_at)
    VALUES($1,'surface-fixture','weight',81.2,'kg',current_date-interval '1 day'+interval '2 hours')`, [contact]);
  const manualAndSynced = (await progress(member)).weight.filter(row => row.date === previous);
  assert.deepEqual(manualAndSynced.map(({ value, unit, recorded_at }) => [value, unit, new Date(recorded_at).toISOString()]),
    [[179, 'lb', previous + 'T01:00:00.000Z'], [81.2, 'kg', previous + 'T02:00:00.000Z']]);
});

test('weight range boundaries follow the viewer’s calendar date', async () => {
  await q(`INSERT INTO public.progress_entries(contact_id,metric_key,value_numeric,recorded_at)
    VALUES($1,'weight',178,current_date+interval '2 hours')`, [contact]);
  const data = await asUser(member, 'SELECT public.get_my_client_progress(1,$1,$2)', [previous, 'America/New_York']);
  assert.equal(data.start_date, previous);
  assert.equal(data.end_date, previous);
  assert.equal(data.weight[0].date, previous);
  assert.equal(data.weight[0].value, 178);
  assert.equal(new Date(data.weight[0].recorded_at).toISOString(), day + 'T02:00:00.000Z');
});

test('anonymous, unpaid, and deactivated accounts cannot load member surfaces', async () => {
  for (const user of [null, held, coach]) {
    await assert.rejects(dashboard(user), denied);
    await assert.rejects(progress(user), denied);
  }
  await q("UPDATE public.client_access SET status='inactive' WHERE contact_id=$1", [contact]);
  await assert.rejects(dashboard(member), denied);
  await assert.rejects(progress(member), denied);
});

test('coach progress requires assignment, private permission, and eligible client scope', async () => {
  assert.deepEqual((await coaching(coach)).weight, (await progress(member)).weight);
  await assert.rejects(coaching(null), denied);
  await assert.rejects(coaching(member), denied);
  await assert.rejects(coaching(coach, otherContact), denied);
  await assert.rejects(coaching(coach, minor), denied);
  await q(`INSERT INTO public.staff_permission_overrides(user_id,permission_key,allowed,updated_by)
    VALUES($1,'health.private.view',false,$2)`, [coach, owner]);
  await assert.rejects(coaching(coach), denied);
  await q("DELETE FROM public.staff_permission_overrides WHERE user_id=$1 AND permission_key='health.private.view'", [coach]);
  await q("UPDATE public.client_coach_assignments SET status='inactive',ended_at=now() WHERE contact_id=$1", [contact]);
  await assert.rejects(coaching(coach), denied);
});

test('progress rejects an oversized range and an unbounded date', async () => {
  await assert.rejects(progress(member, 91), { code: '22023' });
  await assert.rejects(progress(member, 7, 'infinity'), { code: '22023' });
  await assert.rejects(asUser(member, 'SELECT public.get_my_client_progress(7,$1,$2)', [day, 'Synthetic/Unknown']), { code: '22023' });
});


test('Workouts exposes the current client plan and writes completion and progress once', async () => {
  await q(`INSERT INTO public.progress_metric_catalog(metric_key,label,category)
    VALUES('workouts','Workouts','fitness') ON CONFLICT DO NOTHING`);
  await q(`INSERT INTO public.membership_entitlements(membership_id,entitlement_key,label)
    SELECT membership_id,'fitness_plans','Workouts' FROM public.client_access WHERE contact_id IN ($1,$2)
    ON CONFLICT DO NOTHING`, [contact, otherContact]);

  const method = await value(`INSERT INTO public.fitness_methodologies(methodology_key,name,status)
    VALUES('workouts-fixture','Synthetic fitness','published') RETURNING id`);
  const program = await value(`INSERT INTO public.fitness_programs(methodology_id,title,status,weeks)
    VALUES($1,'Own strength plan','published',2) RETURNING id`, [method]);
  const template = await value(`INSERT INTO public.workout_templates(methodology_id,title,status,duration_minutes)
    VALUES($1,'Assigned strength session','published',20) RETURNING id`, [method]);
  const exercise = await value(`INSERT INTO public.exercise_catalog(methodology_id,name,category,status,video_url)
    VALUES($1,'Synthetic curl','strength','published','https://youtu.be/abcdefghijk') RETURNING id`, [method]);
  await q('INSERT INTO public.workout_template_exercises(workout_id,exercise_id,sets,reps) VALUES($1,$2,3,$3)', [template, exercise, '8']);
  const ownPlan = await value(`INSERT INTO public.client_fitness_plans(contact_id,program_id,assigned_by,title)
    VALUES($1,$2,$3,'Own strength plan') RETURNING id`, [contact, program, owner]);
  const otherPlan = await value(`INSERT INTO public.client_fitness_plans(contact_id,program_id,assigned_by,title)
    VALUES($1,$2,$3,'Other client plan') RETURNING id`, [otherContact, program, owner]);
  const assignment = await value(`INSERT INTO public.client_workout_assignments(fitness_plan_id,contact_id,workout_id,scheduled_date)
    VALUES($1,$2,$3,current_date) RETURNING id`, [ownPlan, contact, template]);
  const otherAssignment = await value(`INSERT INTO public.client_workout_assignments(fitness_plan_id,contact_id,workout_id,scheduled_date)
    VALUES($1,$2,$3,current_date) RETURNING id`, [otherPlan, otherContact, template]);

  const snapshot = async actor => asUser(actor, 'SELECT public.get_my_client_workouts()');
  const detail = (actor, id) => asUser(actor, 'SELECT public.get_my_client_workout_detail($1)', [id]);
  const complete = (actor, id) => asUser(actor, 'SELECT public.complete_my_client_workout($1)', [id], true);
  const totals = actor => asUser(actor, 'SELECT public.get_my_client_workout_progress()');

  assert.deepEqual((await snapshot(member)).workouts[0].joints_used, []);
  await q(`INSERT INTO public.staff_permission_overrides(user_id,permission_key,allowed,updated_by)
    VALUES($1,'learning.manage',true,$2)
    ON CONFLICT(user_id,permission_key) DO UPDATE SET allowed=excluded.allowed`, [coach, owner]);
  const update = `UPDATE public.workout_templates
    SET muscle_groups=$2::jsonb, joints_used=$3::jsonb WHERE id=$1 RETURNING joints_used`;
  assert.deepEqual(await asUser(coach, update, [template, '["biceps"]', '["elbows","shoulders"]'], true),
    ['elbows', 'shoulders']);
  assert.deepEqual(await asUser(coach, 'SELECT joints_used FROM public.workout_templates WHERE id=$1', [template]),
    ['elbows', 'shoulders']);
  assert.equal(await asUser(member, `WITH attempted AS (
    UPDATE public.workout_templates SET joints_used='[]'::jsonb WHERE id=$1 RETURNING id
  ) SELECT count(*)::int FROM attempted`, [template], true), 0);

  const active = await snapshot(member);
  assert.deepEqual(active.workouts[0].muscle_groups, ['biceps']);
  assert.deepEqual(active.workouts[0].joints_used, ['elbows', 'shoulders']);
  assert.equal(active.available, true);
  assert.deepEqual(active.plans.map(row => row.id), [ownPlan]);
  assert.deepEqual(active.workouts.map(row => [row.id, row.status]), [[assignment, 'assigned']]);
  assert.ok(active.week_start <= day && active.week_end >= day);
  assert.deepEqual((await detail(member, assignment)).exercises.map(row => [row.name, row.sets, row.reps]),
    [['Synthetic curl', 3, '8']]);
  assert.equal(await detail(member, otherAssignment), null);
  assert.equal(await detail(other, assignment), null);
  assert.equal((await snapshot(other)).workouts[0].id, otherAssignment);
  await assert.rejects(snapshot(null), denied);
  await assert.rejects(complete(held, assignment), denied);
  await assert.rejects(complete(other, assignment), denied);
  assert.equal(await totals(member), 0);

  assert.equal(await complete(member, assignment), true);
  assert.equal(await complete(member, assignment), true);
  assert.equal((await snapshot(member)).workouts[0].status, 'completed');
  assert.equal(await totals(member), 1);
  assert.equal(await totals(other), 0);
  assert.equal(await value('SELECT count(*)::int FROM public.workout_completions WHERE assignment_id=$1', [assignment]), 1);
  assert.equal(await value(`SELECT count(*)::int FROM public.progress_entries WHERE contact_id=$1
    AND metric_key='workouts' AND metadata->>'assignment_id'=$2`, [contact, assignment]), 1);
  await q("UPDATE public.client_fitness_plans SET status='paused' WHERE id=$1", [ownPlan]);
  assert.equal((await snapshot(member)).workouts.length, 0);
  await assert.rejects(complete(member, assignment), denied);
  await q("UPDATE public.membership_entitlements SET status='inactive' WHERE entitlement_key='fitness_plans'");
  assert.equal((await snapshot(member)).available, false);
  assert.equal(await totals(member), null);
});

test('standalone workout programs require the member tag and complete published content', async () => {
  await q(`INSERT INTO public.membership_entitlements(membership_id,entitlement_key,label)
    SELECT membership_id,'fitness_plans','Workouts' FROM public.client_access WHERE contact_id IN ($1,$2)
    ON CONFLICT DO NOTHING`, [contact, otherContact]);
  const method = await value(`INSERT INTO public.fitness_methodologies(methodology_key,name,status)
    VALUES('workout-library-fixture','Synthetic fitness','published') RETURNING id`);
  const program = await value(`INSERT INTO public.fitness_programs(methodology_id,title,status,weeks,access_tag)
    VALUES($1,'Synthetic strength program','published',2,'fitness-program:qa-strength') RETURNING id`, [method]);
  const template = await value(`INSERT INTO public.workout_templates(methodology_id,title,status,joints_used)
    VALUES($1,'Synthetic strength session','published','["shoulders"]') RETURNING id`, [method]);
  const exercise = await value(`INSERT INTO public.exercise_catalog(methodology_id,name,category,status)
    VALUES($1,'Synthetic curl','strength','published') RETURNING id`, [method]);
  await q(`INSERT INTO public.workout_template_exercises(workout_id,exercise_id,sets,reps,rest_seconds)
    VALUES($1,$2,3,'8',30)`, [template, exercise]);
  const second = await value(`INSERT INTO public.fitness_program_workouts(program_id,workout_id,week_number,day_number,notes)
    VALUES($1,$2,2,3,'Second session') RETURNING id`, [program, template]);
  const first = await value(`INSERT INTO public.fitness_program_workouts(program_id,workout_id,week_number,day_number,notes)
    VALUES($1,$2,1,2,'First session') RETURNING id`, [program, template]);
  const snapshot = actor => asUser(actor, 'SELECT public.get_my_client_workouts()');
  const detail = (actor, programId, sessionId) => asUser(actor,
    'SELECT public.get_my_client_program_workout_detail($1,$2)', [programId, sessionId]);

  await q("INSERT INTO public.contact_tags(contact_id,tag) VALUES($1,' FITNESS-PROGRAM:QA-STRENGTH ')", [contact]);
  const programs = (await snapshot(member)).programs;
  assert.deepEqual(programs.map(row => [row.id, row.title]), [[program, 'Synthetic strength program']]);
  assert.deepEqual(programs[0].workouts.map(row => [row.id, row.week_number, row.day_number, row.joints_used]),
    [[first, 1, 2, ['shoulders']], [second, 2, 3, ['shoulders']]]);
  const session = await detail(member, program, second);
  assert.equal(session.plan_note, 'Second session');
  assert.deepEqual(session.exercises.map(row => [row.name, row.sets, row.reps, row.rest_seconds]),
    [['Synthetic curl', 3, '8', 30]]);
  assert.equal(await detail(member, program, template), null);
  assert.equal(await detail(member, randomUUID(), second), null);
  assert.deepEqual((await snapshot(other)).programs, []);
  assert.equal(await detail(other, program, second), null);
  await assert.rejects(detail(null, program, second), denied);
  assert.equal(await asUser(other, 'SELECT count(*)::int FROM public.fitness_programs WHERE id=$1', [program]), 0);
  assert.equal(await asUser(other, 'SELECT count(*)::int FROM public.fitness_program_workouts WHERE program_id=$1', [program]), 0);

  await q("UPDATE public.exercise_catalog SET status='archived' WHERE id=$1", [exercise]);
  assert.deepEqual((await snapshot(member)).programs, []);
  assert.equal(await detail(member, program, first), null);
  await q("UPDATE public.exercise_catalog SET status='published' WHERE id=$1", [exercise]);
  await q("UPDATE public.membership_entitlements SET status='inactive' WHERE entitlement_key='fitness_plans'");
  assert.deepEqual((await snapshot(member)).programs, []);
  assert.equal(await detail(member, program, first), null);
  await q("UPDATE public.membership_entitlements SET status='active' WHERE entitlement_key='fitness_plans'");
  await q("DELETE FROM public.contact_tags WHERE contact_id=$1 AND lower(btrim(tag))='fitness-program:qa-strength'", [contact]);
  assert.deepEqual((await snapshot(member)).programs, []);
  assert.equal(await detail(member, program, first), null);
});
