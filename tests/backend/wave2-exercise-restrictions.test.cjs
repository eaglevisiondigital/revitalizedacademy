'use strict';

const { before, after, test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE || process.env.PGHOST !== '127.0.0.1') {
  throw Error('Disposable loopback database required');
}

const db = new Client();
let owner, coach, unaffiliated, contact, otherContact, program;
const sql = (text, values) => db.query(text, values);
const scalar = async (text, values) => Object.values((await sql(text, values)).rows[0])[0];
const denied = { code: '42501' };

async function asUser(uid, text, values) {
  await sql('SAVEPOINT exercise_actor');
  try {
    await sql(uid ? 'SET LOCAL ROLE authenticated' : 'SET LOCAL ROLE anon');
    await sql("select set_config('request.jwt.claim.sub', $1, true)", [uid || '']);
    const value = await scalar(text, values);
    await sql('RESET ROLE');
    await sql("select set_config('request.jwt.claim.sub', '', true)");
    return value;
  } catch (error) {
    await sql('ROLLBACK TO SAVEPOINT exercise_actor');
    throw error;
  } finally {
    await sql('RELEASE SAVEPOINT exercise_actor');
  }
}

async function authUser() {
  const id = randomUUID();
  await sql('insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())', [id, `${id}@example.invalid`]);
  return id;
}

const review = (actor = coach, target = contact, selected = null) =>
  asUser(actor, 'select public.wave2_workout_recommendations($1, $2)', [target, selected]);
const record = (actor, id, kind, label, movements, muscles, notes = '') =>
  asUser(actor, 'select public.wave2_record_exercise_restriction($1, $2, $3, $4, $5, $6, $7)',
    [contact, id, kind, label, movements, muscles, notes]);
const resolve = (actor, id) => asUser(actor,
  'select public.wave2_resolve_exercise_restriction($1, $2)', [contact, id]);

before(async () => {
  await db.connect();
  await sql('begin');
  await sql(`insert into public.staff_permission_catalog (permission_key, label, category) values
    ('crm.view', 'View CRM', 'CRM'), ('health.private.view', 'View private health', 'Health'),
    ('health.progress.manage', 'Manage progress', 'Health') on conflict do nothing`);
  await sql(`insert into public.staff_role_permission_defaults (role, permission_key, allowed)
    select role, permission_key, true from unnest(array['owner','coach']) as role
    cross join unnest(array['crm.view','health.private.view','health.progress.manage']) as permission_key
    on conflict (role, permission_key) do update set allowed = excluded.allowed`);
  owner = await authUser();
  coach = await authUser();
  unaffiliated = await authUser();
  await sql(`insert into public.staff_access (user_id, role, status, onboarding_status, contact_scope)
    values ($1, 'owner', 'active', 'complete', 'all'), ($2, 'coach', 'active', 'complete', 'assigned')`, [owner, coach]);
  contact = await scalar("insert into public.contacts (first_name) values ('Assigned test contact') returning id");
  otherContact = await scalar("insert into public.contacts (first_name) values ('Unassigned test contact') returning id");
  await sql(`insert into public.client_coach_assignments (contact_id, coach_user_id, assigned_by)
    values ($1, $2, $3)`, [contact, coach, owner]);

  const method = await scalar(`insert into public.fitness_methodologies (methodology_key, name)
    values ($1, 'Wave 2 test method') returning id`, [randomUUID()]);
  program = await scalar(`insert into public.fitness_programs (methodology_id, title, status)
    values ($1, 'Wave 2 test program', 'published') returning id`, [method]);
  let day = 1;
  for (const [title, name, movement, muscles, state, inProgram] of [
    ['Overhead workout', 'Overhead Press', 'Push', ['Shoulders'], 'published', true],
    ['Hinge workout', 'Deadlift', 'Hinge', ['Spinal / Lower Back'], 'published', true],
    ['Walking workout', 'Walking', 'Cardio', ['Calves & Lower Leg'], 'published', false],
    ['Legacy workout', 'Older Exercise', null, [], 'published', true],
    ['Draft workout', 'Draft Exercise', 'Push', ['Shoulders'], 'draft', false]
  ]) {
    const exercise = await scalar(`insert into public.exercise_catalog (methodology_id, name, category, status, functional_movement, rva_muscles)
      values ($1, $2, 'strength', $3, $4, $5) returning id`, [method, name, state, movement, muscles]);
    const workout = await scalar(`insert into public.workout_templates (methodology_id, title, status)
      values ($1, $2, $3) returning id`, [method, title, state]);
    await sql('insert into public.workout_template_exercises (workout_id, exercise_id) values ($1, $2)', [workout, exercise]);
    if (inProgram) await sql(`insert into public.fitness_program_workouts (program_id, workout_id, week_number, day_number)
      values ($1, $2, 1, $3)`, [program, workout, day++]);
  }
});

after(async () => { await sql('rollback'); await db.end(); });

test('published workout suggestions adapt to active restrictions and explain exact exercise matches', async () => {
  const shoulder = randomUUID();
  const back = randomUUID();
  const baseline = await review();
  assert.ok(baseline.candidates.some(row => row.title === 'Overhead workout'));
  assert.ok(!baseline.candidates.some(row => row.title === 'Draft workout'));
  assert.equal(await record(coach, shoulder, 'injury', 'Shoulder impingement', ['Push'], ['Shoulders']), shoulder);
  assert.equal(await record(coach, shoulder, 'injury', 'Shoulder impingement', ['Push'], ['Shoulders']), shoulder);
  assert.equal(await record(coach, back, 'imbalance', 'Weak low back', ['Hinge'], ['Spinal / Lower Back']), back);
  const data = await review();
  assert.equal(data.restrictions.length, 2);
  assert.ok(data.candidates.some(row => row.title === 'Walking workout'));
  assert.ok(!data.candidates.some(row => row.title === 'Overhead workout'));
  assert.deepEqual(data.review.find(row => row.title === 'Overhead workout').reasons,
    [{ exercise: 'Overhead Press', restriction: 'Shoulder impingement', matched: 'Push, Shoulders' }]);
  assert.equal(data.review.find(row => row.title === 'Hinge workout').review_status, 'conflict');
  assert.equal(data.review.find(row => row.title === 'Legacy workout').review_status, 'incomplete');
  const selected = await review(coach, contact, program);
  assert.equal(selected.candidate_count, 0);
  assert.equal(selected.review_count, 3);
  await resolve(coach, shoulder);
  await resolve(coach, shoulder);
  assert.ok((await review()).candidates.some(row => row.title === 'Overhead workout'));
  assert.equal(await scalar('select count(*)::int from private.wave2_exercise_restrictions where id=$1 and resolved_at is not null', [shoulder]), 1);
});

test('RPCs enforce assigned contact, active staff, read and write permissions, and input validation', async () => {
  await assert.rejects(review(coach, otherContact), denied);
  await assert.rejects(review(unaffiliated), denied);
  await assert.rejects(review(null), denied);
  await assert.rejects(asUser(coach, 'select count(*) from private.wave2_exercise_restrictions'), denied);
  await assert.rejects(record(coach, randomUUID(), 'injury', 'Missing restrictions', [], []), { code: '22023' });
  await assert.rejects(record(coach, randomUUID(), 'injury', 'Invalid tag', ['unknown'], []), { code: '23514' });
  await sql(`insert into public.staff_permission_overrides (user_id, permission_key, allowed, updated_by)
    values ($1, 'health.progress.manage', false, $2)`, [coach, owner]);
  assert.ok((await review()).restrictions.length);
  await assert.rejects(record(coach, randomUUID(), 'injury', 'Read-only actor', ['Hinge'], []), denied);
  await sql(`insert into public.staff_permission_overrides (user_id, permission_key, allowed, updated_by)
    values ($1, 'health.private.view', false, $2)`, [coach, owner]);
  await assert.rejects(review(), denied);
  await sql("update public.staff_access set status = 'inactive' where user_id=$1", [coach]);
  await assert.rejects(review(), denied);
});
