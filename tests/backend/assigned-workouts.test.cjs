'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');

if (process.env.PGHOST !== '127.0.0.1' || process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE ||
    !/^rva_gate_\d+_\d+$/.test(process.env.PGDATABASE)) throw Error('Disposable loopback database required');

test('members can read only their assigned templates, exercises and schedule notes', async t => {
  const db = new Client();
  await db.connect();
  t.after(async () => { await db.query('rollback'); await db.end(); });
  const query = (sql, args) => db.query(sql, args);
  const first = async (sql, args) => (await query(sql, args)).rows[0];
  async function as(user, sql, args) {
    await query('savepoint actor');
    try {
      const role = user ? 'authenticated' : 'anon';
      await query('set local role ' + role);
      await query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.role',$2,true)",
        [user || '', role]);
      const result = await query(sql, args);
      await query('reset role');
      return result.rows;
    } catch (error) {
      await query('rollback to actor');
      throw error;
    } finally {
      await query('release actor');
    }
  }

  const [owner, coach, a, b, none] = Array.from({ length: 5 }, () => randomUUID());
  await query('begin');
  // This transaction isolates paid access. Assignment, entitlement and content
  // policies run under the two actual Postgres roles with separate Auth IDs.
  await query(`
    create or replace function private.full_member_access() returns boolean
      language sql stable security definer set search_path='' as $$
        select auth.uid() in ('${a}', '${b}', '${none}') $$;
    insert into staff_permission_catalog(permission_key,label,category)
      values ('learning.manage','Manage content','Learning'), ('crm.view','View contacts','CRM'),
        ('coaching.view','View coaching','Coaching'), ('coaching.manage','Manage coaching','Coaching'),
        ('health.private.view','View health','Health') on conflict do nothing;
    insert into staff_role_permission_defaults(role,permission_key,allowed)
      values ('owner','learning.manage',true),('coach','crm.view',true),('coach','learning.manage',false),
        ('coach','coaching.view',true),('coach','coaching.manage',false),('coach','health.private.view',true)
      on conflict(role,permission_key) do update set allowed = excluded.allowed;
  `);
  for (const id of [owner, coach, a, b, none]) {
    await query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [id, id + '@example.invalid']);
  }
  await query("insert into staff_access(user_id,role,contact_scope) values ($1,'owner','all'), ($2,'coach','assigned')", [owner, coach]);
  await query("update staff_access set onboarding_status='complete' where user_id=$1", [coach]);
  const { id: method } = await first("insert into fitness_methodologies(methodology_key,name) values($1,'Training') returning id", [randomUUID()]);
  const { id: movement } = await first(`insert into exercise_catalog(methodology_id,name,category,status)
    values($1,'Squat','strength','published') returning id`, [method]);
  async function createMember(id, title, entitlement) {
    const { contact_id: contact } = await first('select contact_id from profiles where user_id=$1', [id]);
    const { id: membership } = await first(`insert into client_memberships(primary_contact_id,program_code,status)
      values($1,'holistic-foundations','active') returning id`, [contact]);
    await query("insert into client_access(membership_id,contact_id,user_id,status) values($1,$2,$3,'active')", [membership, contact, id]);
    await query("update membership_entitlements set status='inactive' where membership_id=$1", [membership]);
    await query(`insert into membership_entitlements(membership_id,entitlement_key,label) values($1,$2,'Workout access')
      on conflict(membership_id,entitlement_key) do update set status='active'`, [membership, entitlement]);
    const { id: program } = await first("insert into fitness_programs(methodology_id,title,status) values($1,$2,'published') returning id", [method, title]);
    const { id: workout } = await first("insert into workout_templates(methodology_id,title,status) values($1,$2,'published') returning id", [method, title]);
    await query("insert into workout_template_exercises(workout_id,exercise_id,sets,reps) values($1,$2,5,'15')", [workout, movement]);
    await query('insert into fitness_program_workouts(program_id,workout_id,week_number,day_number,notes) values($1,$2,1,1,$3)', [program, workout, title]);
    const { id: plan } = await first(`insert into client_fitness_plans(contact_id,membership_id,program_id,title,assigned_by)
      values($1,$2,$3,$4,$5) returning id`, [contact, membership, program, title, owner]);
    const { id: assignment } = await first(`insert into client_workout_assignments(fitness_plan_id,contact_id,workout_id,scheduled_date,assigned_by)
      values($1,$2,$3,current_date,$4) returning id`, [plan, contact, workout, owner]);
    return { contact, program, workout, membership, plan, assignment };
  }
  const one = await createMember(a, '5x15', 'tracking');
  const two = await createMember(b, 'Core', 'fitness_plans');
  await query('insert into client_coach_assignments(contact_id,coach_user_id,assigned_by) values($1,$2,$3)', [one.contact, coach, owner]);
  await query("insert into workout_templates(methodology_id,title,status) values($1,'Unassigned','published'), ($1,'Draft','draft')", [method]);
  await query(`insert into fitness_program_workouts(program_id,workout_id,week_number,day_number,notes)
    values($1,$2,2,1,'Unassigned')`, [two.program, one.workout]);

  const templates = user => as(user, 'select title from workout_templates order by title');
  for (const [user, own, other, title] of [[a, one, two, '5x15'], [b, two, one, 'Core']]) {
    assert.deepEqual(await templates(user), [{ title }]);
    assert.deepEqual(await as(user, 'select title from workout_templates where id=$1', [other.workout]), []);
    assert.deepEqual(await as(user, 'select workout_id from workout_template_exercises'), [{ workout_id: own.workout }]);
    assert.deepEqual(await as(user, 'select notes from fitness_program_workouts'), [{ notes: title }]);
    assert.deepEqual(await as(user, 'select title from my_upcoming_workouts'), [{ title }]);
    assert.deepEqual(await as(user, 'select id from client_workout_assignments'), [{ id: own.assignment }]);
    await assert.rejects(as(user, 'update client_workout_assignments set workout_id=$1 where id=$2',
      [other.workout, own.assignment]), { code: '42501' });
  }
  assert.deepEqual(await templates(none), []);
  await assert.rejects(templates(null), { code: '42501' });
  assert.deepEqual(await templates(coach), [{ title: '5x15' }]);
  assert.equal((await templates(owner)).length, 4);
  // Scheduling staff need the published catalog before they assign the first workout.
  await query(`insert into staff_permission_overrides(user_id,permission_key,allowed,updated_by)
    values ($1,'coaching.manage',true,$2)`, [coach, owner]);
  assert.deepEqual((await templates(coach)).map(row => row.title).sort(), ['5x15', 'Core', 'Unassigned']);

  await as(a, "update client_workout_assignments set status='completed' where id=$1", [one.assignment]);
  assert.deepEqual(await templates(a), [{ title: '5x15' }]);
  await query("update membership_entitlements set status='inactive' where membership_id=$1", [one.membership]);
  assert.deepEqual(await templates(a), []);
  await query("update client_fitness_plans set status='paused' where id=$1", [two.plan]);
  assert.deepEqual(await templates(b), []);
  await query("update client_fitness_plans set status='active' where id=$1", [two.plan]);
  await query("update client_workout_assignments set status='cancelled' where id=$1", [two.assignment]);
  assert.deepEqual(await templates(b), []);
  await assert.rejects(as(b, "update client_workout_assignments set status='assigned' where id=$1", [two.assignment]), { code: '42501' });
});
