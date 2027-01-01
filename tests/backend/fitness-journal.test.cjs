'use strict';

const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { Client } = require('pg');
const metadata = require(resolve(process.env.RVA_BACKEND_FIXTURE_ROOT || resolve(__dirname, '../..'),
  'supabase/baselines/2026-09-26/metadata.json'));

if (process.env.PGHOST !== '127.0.0.1' || process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE ||
    !/^rva_gate_\d+_\d+$/.test(process.env.PGDATABASE)) throw Error('Disposable loopback database required');

const db = new Client();
const query = (sql, args) => db.query(sql, args);
const first = async (sql, args) => (await query(sql, args)).rows[0];
const owner = randomUUID(), coach = randomUUID(), member = randomUUID(), other = randomUUID();
const concurrentMember = randomUUID();
const denied = { code: '42501' }, invalid = { code: '22023' };
let one, two, movement, draft, method;

async function as(user, sql, args) {
  await query('savepoint actor');
  try {
    const role = user ? 'authenticated' : 'anon';
    await query('set local role ' + role);
    await query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.role',$2,true)",
      [user || '', role]);
    const result = await query(sql, args);
    await query('reset role');
    await query("select set_config('request.jwt.claim.sub','',true),set_config('request.jwt.claim.role','',true)");
    return result.rows;
  } catch (error) {
    await query('rollback to actor');
    throw error;
  } finally {
    await query('release actor');
  }
}

const rpc = async (user, call, args) => (await as(user, 'select public.' + call + ' as result', args))[0].result;
const log = (user = member, offset = 0) => rpc(user, 'get_my_fitness_log($1)', [offset]);
const review = (user = coach, contact = one.contact, offset = 0) => rpc(user, 'coach_get_fitness_log($1,$2)', [contact, offset]);
const ranks = (user = member) => rpc(user, 'get_my_fitness_ranks()');
const saved = (user = member) => rpc(user, 'get_my_saved_exercises()');
const add = (item, user = member) => rpc(user, 'save_my_exercise($1)', [JSON.stringify(item)]);
const record = (entry, user = member, zone = 'America/Chicago') =>
  rpc(user, 'record_my_fitness($1,$2)', [JSON.stringify(entry), zone]);
const walk = () => ({ id: randomUUID(), kind: 'activity', title: 'Walking', duration_minutes: 20 });
const workout = () => ({ id: randomUUID(), kind: 'workout', title: 'Leg day',
  exercises: [{ exercise_id: movement, sets: 3, reps: 8, weight_lb: 22.5 }] });

// Use the existing enrollment and payment checks with a synthetic program,
// local receipt and signed fixture. Nothing calls a provider.
async function enroll(user, entitlement, template) {
  const email = user + '@example.invalid';
  const { id: contact } = await first(`insert into contacts(first_name,last_name,email,country)
    values('Test','Client',$1,'CA') returning id`, [email]);
  const plan = 'catalog:total-wellness-6:one_time';
  const { activation_id: activation } = await rpc(owner, 'save_production_client_plan_intent($1,$2)', [contact, plan]);
  await query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [user, email]);
  const { membership_id: membership } = await first(`update client_access set user_id=$2,needs_onboarding_claim=false
    where contact_id=$1 returning membership_id`, [contact, user]);
  const agreement = await rpc(owner, 'assign_enrollment_agreement($1,$2,$3,false)', [contact, template, { client_name: 'Test Client' }]);
  assert.equal(await rpc(user, 'member_paid_access_allowed()'), false);
  await assert.rejects(record(walk(), user), denied);
  await rpc(owner, "record_external_enrollment_deposit($1,$2,$3,300000,'monthly',5,current_date+30,null,null,0,null)",
    [contact, activation, plan]);
  const context = await rpc(user, 'my_onboarding_context()');
  await rpc(user, 'sign_client_agreement_atomic($1,$2,$3)', [agreement,
    JSON.stringify([{ signer_role: 'primary_client', signer_name: 'Test Client' }]), context.agreements[0].content_hash]);
  assert.equal(await rpc(user, 'member_paid_access_allowed()'), true);
  await query("update membership_entitlements set status='inactive' where membership_id=$1", [membership]);
  await query(`insert into membership_entitlements(membership_id,entitlement_key,label) values ($1,$2,'Exercise log')
    on conflict(membership_id,entitlement_key) do update set status='active'`, [membership, entitlement]);
  return { contact, membership };
}

before(async () => {
  await db.connect();
  const apply = file => query(readFileSync(resolve(__dirname, '../../supabase/environment-migrations/member-app', file), 'utf8'));
  // Only the diary references this helper from the separate nutrition track.
  // Coach review uses the original private.bowel_coach and its permission checks.
  await query(`create function private.client_nutrition_membership() returns public.client_access
    language sql stable security definer set search_path = '' as $$
      select ca from public.client_access ca where ca.user_id = auth.uid() and private.full_member_access()
    $$;
    revoke all on function private.client_nutrition_membership() from public, anon, authenticated`);
  await apply('20261221183943_bowel_logging.sql');
  method = (await first("insert into fitness_methodologies(methodology_key,name) values ($1,'Test') returning id", [randomUUID()])).id;
  await apply('20261231233956_fitness_library.sql');
  await apply('20261231234014_fitness_journal.sql');
  await query('begin');
  await query(`insert into staff_permission_catalog
    select * from jsonb_populate_recordset(null::staff_permission_catalog,$1) on conflict do nothing`,
  [JSON.stringify(metadata.permission_catalog)]);
  await query(`insert into staff_role_permission_defaults
    select * from jsonb_populate_recordset(null::staff_role_permission_defaults,$1) on conflict do nothing`,
  [JSON.stringify(metadata.permission_defaults)]);
  for (const id of [owner, coach]) {
    await query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [id, id + '@example.invalid']);
  }
  await query("insert into staff_access(user_id,role,contact_scope) values ($1,'owner','all'), ($2,'coach','assigned')", [owner, coach]);
  await query("update staff_access set onboarding_status='complete' where user_id=$1", [coach]);
  await query(`insert into journey_definitions(journey_key,name,audience) values('direct_membership','Test','client');
    insert into journey_step_definitions(journey_key,step_key,step_order,name,step_type,required)
    values('direct_membership','application_capture',1,'Contact','form',true),
      ('direct_membership','payment_agreement',2,'Agreement','form',true);
    insert into program_catalog(program_code,name,program_type,default_commitment_months,pricing)
      values('total-wellness-6','Test Wellness','coaching',6,'{"one_time_cents":900000,"currency":"CAD"}');
    update app_runtime_config set config_value='{"status":"released","reason":"local_test_only"}'
      where config_key='production_client_agreement_publication'`);
  const text = 'Test agreement for {{client_name}} in {{program_name}}. {{appendix_a_plan_structure}}';
  const { id: template } = await first(`insert into agreement_templates
    (agreement_key,name,version,content_text,content_hash,status,audience,document_type,merge_schema)
    values($1,'Test agreement','local',$2,$3,'published','client','client_contract',
      '{"required":["client_name","program_name","appendix_a_plan_structure"]}') returning id`,
  [randomUUID(), text, createHash('sha256').update(text).digest('hex')]);
  await query(`insert into program_agreement_requirements(program_code,agreement_template_id,required,active,currency)
    values('total-wellness-6',$1,true,true,'CAD')`, [template]);
  one = await enroll(member, 'fitness_plans', template);
  two = await enroll(other, 'tracking', template);
  await enroll(concurrentMember, 'tracking', template);
  await query('insert into client_coach_assignments(contact_id,coach_user_id,assigned_by) values($1,$2,$3)', [one.contact, coach, owner]);
  movement = (await first(`insert into exercise_catalog(methodology_id,name,category,status)
    values($1,'Test squat','strength','published') returning id`, [method])).id;
  draft = (await first(`insert into exercise_catalog(methodology_id,name,category,status)
    values($1,'Test draft','strength','draft') returning id`, [method])).id;
  await query('commit');
});
after(() => db.end());
beforeEach(() => query('begin'));
afterEach(() => query('rollback'));

test('a member can record their own weighted workout, walk and sport. Only the assigned coach sees the log', async () => {
  const session = workout();
  assert.equal(await record(session), session.id);
  await record(walk());
  await record({ ...walk(), title: 'Tennis', duration_minutes: 45 });
  const history = await log();
  assert.deepEqual(history.items.map(row => row.title), ['Tennis', 'Walking', 'Leg day']);
  assert.deepEqual(history.items[2].exercises, [{ ...session.exercises[0], name: 'Test squat' }]);
  assert.equal(history.items[0].duration_minutes, 45);
  assert.deepEqual(await review(), history);
  await assert.rejects(review(coach, two.contact), denied);
  await assert.rejects(review(other), denied);
  await assert.rejects(review(owner), denied);
  assert.deepEqual((await log(other)).items, []);
});

const manual = { name: 'My hold', category: 'mobility', metric: 'duration' };
const visible = user => as(user, 'select id from public.fitness_log order by id');

test('members and coaches can save catalog picks and custom exercises to separate working libraries', async () => {
  for (const user of [member, coach]) {
    const [count] = await as(user, `select count(distinct name)::int as total, count(distinct category)::int as categories
      from exercise_catalog where tags ? 'rva:library' and status='published' and methodology_id=$1`, [method]);
    assert.ok(count.total >= 3000);
    assert.ok(count.categories >= 4);
    const [pick] = await as(user, "select id from exercise_catalog where name='Dumbbell Bench Press'");
    assert.deepEqual(await saved(user), []);
    const item = await add({ exercise_id: pick.id }, user);
    assert.equal(item.id, pick.id);
    assert.equal(item.name, 'Dumbbell Bench Press');
    assert.ok(item.tags.includes('log:weight'));
    assert.deepEqual(await add({ exercise_id: pick.id }, user), item);
    const created = await add(manual, user);
    assert.deepEqual(created.tags, ['log:duration']);
    assert.equal((await add({ ...manual, name: '  MY hold ' }, user)).id, created.id);
    assert.equal((await saved(user)).length, 2);
    await assert.rejects(add({ exercise_id: draft }, user), invalid);
    await assert.rejects(as(user, 'select * from private.saved_exercises'), denied);
  }
  assert.deepEqual(await saved(other), []);
  assert.deepEqual(await as(other, 'select id from exercise_catalog where name=$1', [manual.name]), []);
});

test('a manual exercise belongs to one user. A historical log keeps its movement names after archival', async () => {
  const pick = await add({ exercise_id: movement });
  const personal = await add(manual);
  const session = workout();
  session.exercises.push({ exercise_id: personal.id, sets: 2, duration_seconds: 45 });
  await assert.rejects(record(session, other), invalid);
  await record(session);
  await query("update exercise_catalog set status='archived', name='Retired squat' where id=$1", [movement]);
  assert.deepEqual((await saved()).map(row => row.id), [personal.id]);
  await assert.rejects(add({ exercise_id: pick.id }), invalid);
  await assert.rejects(record(workout()), invalid);
  const exercises = (await log()).items[0].exercises;
  assert.equal(exercises[0].name, pick.name);
  assert.deepEqual(exercises[1], { ...session.exercises[1], name: 'My hold' });
  assert.deepEqual((await review()).items[0].exercises, exercises);
});

test('a repeated movement earns one credit per workout, with Bronze, Silver and Gold medals at 1, 5 and 10', async () => {
  const [pushup] = await as(member, "select id from exercise_catalog where name='Push-Up'");
  assert.deepEqual(await ranks(), { ranks: [], achievements: [] });
  const receipt = new Map();
  for (let i = 1; i <= 10; i++) {
    const session = workout();
    if (i % 2 === 0) session.title = ' LEG   Day ';
    session.exercises.push({ exercise_id: movement, sets: 1, reps: 5, weight_lb: 25 });
    if (i === 1) session.exercises.push({ exercise_id: pushup.id, sets: 2, reps: 10 });
    assert.equal(await record(session), session.id);
    assert.equal(await record(session), session.id);
    if (i === 1) receipt.set('fitness_first_workout', session.id);
    if (i === 5) receipt.set('fitness_five_workouts', session.id);
    if (i === 10) receipt.set('fitness_ten_workouts', session.id);
    const state = await ranks();
    assert.equal(state.ranks.length, 3);
    assert.deepEqual(state.ranks.find(r => r.name === 'Push-Up'),
      { kind: 'exercise', name: 'Push-Up', sessions: 1, tier: 'Bronze' });
    for (const row of state.ranks.filter(r => r.name !== 'Push-Up')) {
      assert.equal(row.kind, row.name === 'Test squat' ? 'exercise' : 'workout');
      assert.equal(row.sessions, i);
      assert.equal(row.tier, i < 5 ? 'Bronze' : i < 10 ? 'Silver' : 'Gold');
    }
    assert.deepEqual(state.achievements.map(a => a.key).sort(), [...receipt.keys()].sort());
  }
  const badges = await as(member, 'select achievement_key, source_type, source_id from public.my_achievements');
  assert.equal(badges.length, 3);
  for (const row of badges) {
    assert.equal(row.source_type, 'fitness_log');
    assert.equal(row.source_id, receipt.get(row.achievement_key));
  }
  await record({ ...workout(), title: 'Second routine' });
  const updated = (await ranks()).ranks;
  assert.equal(updated.find(r => r.name === 'Second routine').sessions, 1);
  assert.equal(updated.find(r => r.name === 'Test squat').sessions, 11);
  assert.deepEqual(await ranks(other), { ranks: [], achievements: [] });
});

test('a completed assigned workout adds rank credit but does not award a personal workout medal', async () => {
  const { id: program } = await first(`insert into fitness_programs(methodology_id,title,status)
    values($1,'Strength','published') returning id`, [method]);
  const { id: template } = await first(`insert into workout_templates(methodology_id,title,status)
    values($1,'Coach session','published') returning id`, [method]);
  await query("insert into workout_template_exercises(workout_id,exercise_id,sets,reps) values($1,$2,1,'5')", [template, movement]);
  const { id: plan } = await first(`insert into client_fitness_plans(contact_id,membership_id,program_id,title,assigned_by)
    values($1,$2,$3,'Strength',$4) returning id`, [one.contact, one.membership, program, owner]);
  const { id: assignment } = await first(`insert into client_workout_assignments(fitness_plan_id,contact_id,workout_id,scheduled_date,assigned_by)
    values($1,$2,$3,current_date,$4) returning id`, [plan, one.contact, template, owner]);
  assert.deepEqual((await ranks()).ranks, []);
  await as(member, "update client_workout_assignments set status='completed' where id=$1", [assignment]);
  const completed = await ranks();
  assert.deepEqual(completed.ranks.map(r => r.name).sort(), ['Coach session', 'Test squat']);
  assert.deepEqual(completed.achievements, []);
  assert.deepEqual((await ranks(other)).ranks, []);
  await record(workout());
  const state = await ranks();
  assert.equal(state.ranks.find(r => r.name === 'Test squat').sessions, 2);
  assert.equal(state.ranks.filter(r => r.kind === 'workout').length, 2);
});

test('the browser day is stored once, retries do not duplicate medals, and IDs are scoped to the member', async () => {
  const east = 'Pacific/Kiritimati', west = 'Pacific/Pago_Pago';
  const session = walk();
  await query("select set_config('rva.browser_zone',$1,true)", [west]);
  await record(session, member, east);
  await record(session, member, west);
  await assert.rejects(record({ ...session, duration_minutes: 40 }), invalid);
  await record(session, other, west);
  const { prior } = await first("select current_setting('rva.browser_zone',true) as prior");
  assert.equal(prior, west);
  const original = (await log()).items;
  assert.equal(original.length, 1);
  assert.notEqual(original[0].log_date, (await log(other)).items[0].log_date);
  assert.deepEqual((await review()).items, original);
  await record(walk());
  const state = await ranks();
  assert.deepEqual(state.ranks, []);
  assert.deepEqual(state.achievements.map(a => a.key), ['fitness_first_activity']);
  assert.equal((await visible(other)).length, 1);
});

test('bad catalog references, invalid manual definitions and unverifiable workouts leave no records', async () => {
  for (const bad of [
    null, {}, { exercise_id: randomUUID() }, { exercise_id: movement, ...manual },
    { ...manual, metric: 'distance' }, { ...manual, category: 'custom' }, { ...manual, name: ' ' },
    { ...manual, name: 'a'.repeat(81) }, { ...manual, name: 'a\nb' }, { ...manual, user_id: other },
  ]) await assert.rejects(add(bad), invalid);
  const session = workout(), good = session.exercises[0];
  for (const bad of [
    null, {}, { ...session, id: null }, { ...session, title: '' }, { ...session, title: 'a'.repeat(81) },
    { ...session, contact_id: two.contact }, { ...session, tier: 'Gold' }, { ...session, exercises: [] },
    { ...session, exercises: [null] }, { ...session, exercises: new Array(31).fill(good) },
    { ...session, duration_minutes: 10 }, { ...walk(), kind: 'sport' }, { ...walk(), exercises: [] },
    { ...walk(), duration_minutes: 0 }, { ...walk(), duration_minutes: 1441 }, { ...walk(), duration_minutes: 0.25 },
    { ...walk(), duration_minutes: '15' }, { ...walk(), log_date: '2026-01-01' },
  ]) await assert.rejects(record(bad), invalid);
  for (const change of [
    { exercise_id: draft }, { exercise_id: randomUUID() }, { exercise_id: null }, { name: 'Spoofed exercise' },
    { sets: 0 }, { sets: 101 }, { sets: 2.5 }, { reps: 0 }, { reps: 1001 }, { reps: '10' }, { reps: null },
    { weight_lb: -5 }, { weight_lb: 0 }, { weight_lb: 3001 }, { weight_lb: 1.125 }, { weight_lb: '10' },
    { duration_seconds: 45 }, ...[0, 86401, null, 1.5].map(duration_seconds => ({ reps: undefined, weight_lb: undefined, duration_seconds })),
  ]) await assert.rejects(record({ ...session, exercises: [good, { ...good, ...change }] }), invalid);
  for (const zone of ['CST', 'Not/AZone', null]) await assert.rejects(record(session, member, zone), invalid);
  assert.deepEqual(await saved(), []);
  assert.deepEqual(await visible(member), []);
  assert.deepEqual(await ranks(), { ranks: [], achievements: [] });
});

test('anonymous and staff cannot write a member log. Neither role nor ownership allows direct changes', async () => {
  const id = await record(workout());
  await assert.rejects(saved(null), denied);
  await assert.rejects(add(manual, null), denied);
  await assert.rejects(review(null), denied);
  await assert.rejects(visible(null), denied);
  for (const user of [null, owner, coach]) {
    await assert.rejects(log(user), denied);
    await assert.rejects(ranks(user), denied);
    await assert.rejects(record(workout(), user), denied);
  }
  for (const user of [member, other, owner, coach]) {
    await assert.rejects(as(user, 'insert into public.fitness_log default values'), denied);
    await assert.rejects(as(user, "update public.fitness_log set title='Edited' where id=$1", [id]), denied);
    await assert.rejects(as(user, 'delete from public.fitness_log where id=$1', [id]), denied);
    await assert.rejects(as(user, 'insert into private.saved_exercises default values'), denied);
  }
  assert.deepEqual(await visible(member), [{ id }]);
  assert.deepEqual(await visible(coach), [{ id }]);
  assert.deepEqual(await visible(other), []);
  assert.deepEqual(await visible(owner), []);
});

test('revoked fitness access hides a paid member’s entries, exercise list and medals', async () => {
  await record(workout());
  await add(manual);
  await query("update membership_entitlements set status='inactive' where membership_id=$1", [one.membership]);
  assert.equal(await rpc(member, 'member_paid_access_allowed()'), true);
  assert.deepEqual(await visible(member), []);
  assert.deepEqual(await saved(), []);
  await assert.rejects(add(manual), denied);
  await assert.rejects(record(walk()), denied);
  await assert.rejects(log(), denied);
  await assert.rejects(ranks(), denied);
});

test('payment suspension removes existing fitness history from the member and coach', async () => {
  await record(workout());
  await add(manual);
  await query("update client_access set status='payment_suspended' where user_id=$1", [member]);
  assert.equal(await rpc(member, 'member_paid_access_allowed()'), false);
  assert.deepEqual(await visible(member), []);
  assert.deepEqual(await visible(coach), []);
  assert.deepEqual(await saved(), []);
  await assert.rejects(add(manual), denied);
  await assert.rejects(record(workout()), denied);
  await assert.rejects(log(), denied);
  await assert.rejects(ranks(), denied);
  await assert.rejects(review(), denied);
});

for (const permission of ['crm.view', 'coaching.view', 'health.private.view']) {
  test('coach review needs ' + permission + ' even with a current assignment', async () => {
    await record(walk());
    await query('insert into staff_permission_overrides(user_id,permission_key,allowed,updated_by) values($1,$2,false,$3)',
      [coach, permission, owner]);
    await assert.rejects(review(), denied);
    assert.deepEqual(await visible(coach), []);
  });
}

test('the member and coach see the same newest-first pages. An ended assignment no longer grants access', async () => {
  const ids = [];
  for (let i = 0; i < 21; i++) ids.unshift(await record(walk()));
  const recent = await log();
  assert.deepEqual(recent.items.map(row => row.id), ids.slice(0, 20));
  assert.ok(recent.has_more);
  assert.deepEqual(await review(), recent);
  const older = await log(member, 20);
  assert.deepEqual(older.items.map(row => row.id), ids.slice(20));
  assert.equal(older.has_more, false);
  assert.deepEqual(await review(coach, one.contact, 20), older);
  await assert.rejects(log(member, -1), invalid);
  await assert.rejects(review(coach, one.contact, null), invalid);
  await query("update client_coach_assignments set status='inactive',ended_at=now() where coach_user_id=$1", [coach]);
  await assert.rejects(review(), denied);
  assert.deepEqual(await visible(coach), []);
});

test('concurrent retries and the fifth workout create one log per ID and one receipt per milestone', async t => {
  // This identity is used only here. The writes must commit across connections.
  const clients = [new Client(), new Client()];
  for (const client of clients) {
    await client.connect();
    t.after(() => client.end());
    await client.query('set role authenticated');
    await client.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.role','authenticated',false)",
      [concurrentMember]);
  }
  const save = (client, entry = workout()) => client.query("select public.record_my_fitness($1,'UTC')", [entry]);
  const duplicate = workout();
  await Promise.all(clients.map(client => save(client, duplicate)));
  for (let pair = 0; pair < 2; pair++) await Promise.all(clients.map(client => save(client)));
  assert.equal((await log(concurrentMember)).items.length, 5);
  const state = await ranks(concurrentMember);
  assert.deepEqual(state.achievements.map(row => row.key).sort(), ['fitness_first_workout', 'fitness_five_workouts']);
  assert.deepEqual(state.ranks.map(row => row.tier), ['Silver', 'Silver']);
});
