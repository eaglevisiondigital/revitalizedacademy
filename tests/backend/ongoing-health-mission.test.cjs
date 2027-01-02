'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {readFileSync} = require('node:fs');
const {Client} = require('pg');
if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE || process.env.PGHOST !== '127.0.0.1')
  throw Error('Disposable local database required');

test('upgrade an existing Day 12 mission, revise its logged habit and read it as the member', async t => {
  const db = new Client();
  await db.connect();
  t.after(() => db.end());
  const query = (sql,args) => db.query(sql,args);
  const first = async (sql,args) => (await query(sql,args)).rows[0];
  const apply = file => query(readFileSync(file,'utf8'));
  const path = 'supabase/environment-migrations/member-app/';
  await apply('tests/fixtures/member-days.sql');
  await apply(path+'20261214232415_challenge_detail_progress.sql');
  await apply(path+'20261216155252_member_local_days.sql');
  await apply('tests/fixtures/ongoing-mission-staff.sql');

  const [owner, coach, other, member] = Array.from({length:4}, () => randomUUID());
  await query(`set time zone 'UTC';
    insert into staff_permission_catalog(permission_key,label,category) values
      ('crm.view','View contacts','CRM'),('coaching.view','View coaching','Coaching'),
      ('coaching.manage','Manage coaching','Coaching'),('health.private.view','View health','Health')
      on conflict do nothing;
    insert into staff_role_permission_defaults(role,permission_key,allowed)
      values ('coach','crm.view',true),('coach','coaching.view',true),
      ('coach','coaching.manage',true),('coach','health.private.view',true)
      on conflict(role,permission_key) do update set allowed=true;`);
  for (const id of [owner,coach,other,member]) {
    await query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[id,id+'@example.invalid']);
  }
  await query(`insert into staff_access(user_id,role,contact_scope) values
    ($1,'owner','all'),($2,'coach','assigned'),($3,'coach','assigned')`,[owner,coach,other]);
  await query("update staff_access set onboarding_status='complete' where role='coach'");
  const {contact_id:contact} = await first('select contact_id from profiles where user_id=$1',[member]);
  const {id:membership} = await first(`insert into client_memberships(primary_contact_id,program_code,status)
    values ($1,'holistic-foundations','active') returning id`,[contact]);
  await query(`insert into client_access(membership_id,contact_id,user_id,status,needs_onboarding_claim)
    values ($1,$2,$3,'active',false)`,[membership,contact,member]);
  await query('insert into client_coach_assignments(contact_id,coach_user_id,assigned_by) values($1,$2,$3)',[contact,coach,owner]);
  const {id:mission} = await first(`insert into private.health_missions(membership_id,contact_id,starts_on,created_by)
    values($1,$2,current_date-11,$3) returning id`,[membership,contact,coach]);
  await query("insert into private.health_mission_milestones select $1, d, 'Goal '||d from generate_series(10,40,10)d",[mission]);
  await query(`insert into private.health_mission_habits(mission_id,end_day,position,title)
    select $1,d,n,'Habit '||n from generate_series(10,40,10)d cross join generate_series(1,4)n`,[mission]);
  const {id:habit} = await first('select id from private.health_mission_habits where end_day=20 and position=1');
  async function as(user,sql,args) {
    await query('set role authenticated');
    try {
      await query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.role','authenticated',false)",[user]);
      return (await first(sql,args))?.result;
    } finally {
      await query('reset role');
    }
  }
  const staffRead = () => as(coach,'select public.get_client_health_mission($1) result',[contact]);
  const memberRead = () => as(member,"select public.get_my_health_mission('UTC') result");
  const save = (actor,data) => as(actor,'select public.set_client_health_mission($1,current_date-11,$2) result',
    [contact,JSON.stringify(data)]);
  const payload = state => state.milestones.map(m => ({day:m.day,revision:state.revision,target:m.target,
    habits:m.habits.map(h=>h.title),focus_areas:m.focus_areas,recommendations:m.recommendations}));
  const logs = async () => (await query('select to_jsonb(c) entry from private.health_mission_checkins c order by habit_id,checkin_date')).rows;
  const empty = await staffRead();
  assert.equal(empty.current_day,12);
  assert.equal(empty.revision,undefined);
  assert.equal(empty.milestones[1].can_edit,true);
  await query(`insert into private.health_mission_checkins(habit_id,checkin_date,completed,member_user_id,local_calendar)
    select id, current_date - case end_day when 10 then 5 else 1 end,true,$1,true
    from private.health_mission_habits where position=1 and end_day in(10,20)`,[member]);
  await as(member,"select public.set_my_health_mission_habit($1,true,current_date,'UTC') result",[habit]);
  const before = await staffRead();
  assert.equal(before.milestones[1].can_edit,false);
  const attempted = payload(before);
  attempted[1].habits[0]='After breakfast';
  await assert.rejects(save(coach,attempted),{code:'22023'});
  const original = await memberRead();
  const recorded = await logs();
  assert.equal(recorded.length,3);

  await apply(path+'20270102031009_ongoing_health_mission_edits.sql');
  const editable = await staffRead();
  assert.ok(editable.revision);
  assert.equal(editable.id,mission);
  assert.deepEqual(editable.milestones.map(m=>m.can_revise),[false,true,true,true]);
  const edit = payload(editable);
  Object.assign(edit[1],{target:'Revised goal',focus_areas:'Routine',recommendations:'Daily walk'});
  edit[1].habits[0]='After breakfast';
  edit[2].recommendations='Walk after lunch';
  for (const actor of [other,member]) await assert.rejects(save(actor,edit),{code:'42501'});
  const saved = await save(coach,edit);
  assert.notEqual(saved.revision,editable.revision);
  assert.deepEqual(await staffRead(),saved);
  await assert.rejects(save(coach,edit),{code:'PT409'});
  const again = payload(saved);
  again[0].habits[0]='Past habit';
  await assert.rejects(save(coach,again),{code:'22023'});

  const live = await memberRead();
  assert.equal(live.id,mission);
  assert.equal(live.current_day,12);
  assert.equal(live.starts_on,original.starts_on);
  assert.equal(live.ends_on,original.ends_on);
  assert.equal(live.revision,null);
  const stage = live.milestones[1];
  assert.equal(stage.target,edit[1].target);
  assert.equal(stage.focus_areas,edit[1].focus_areas);
  assert.equal(stage.recommendations,edit[1].recommendations);
  assert.equal(live.milestones[2].recommendations,edit[2].recommendations);
  assert.equal(stage.habits[0].id,habit);
  assert.equal(stage.habits[0].title,'After breakfast');
  assert.equal(stage.habits[0].done_today,true);
  assert.equal(stage.habits[0].completed_days,2);
  const progress = state => state.milestones.flatMap(m=>m.habits.map(({title,...rest})=>rest));
  assert.deepEqual(progress(live),progress(original));
  assert.deepEqual(await logs(),recorded);
  const history = (await query('select * from private.health_mission_edits order by id')).rows;
  assert.deepEqual(history.map(r=>r.end_day),[20,30]);
  assert.ok(history.every(r=>r.mission_id===mission && r.changed_by===coach && r.changed_at));
  assert.equal(history[0].previous_content.habits[0],'Habit 1');
  for (const actor of [coach,member]) {
    await assert.rejects(as(actor,'select * from private.health_mission_edits'),{code:'42501'});
  }
  // Reproduce the shipped writer with a coach who manages the plan but
  // cannot see private progress. Keep the same assignment and check-ins.
  await query(`update staff_role_permission_defaults set allowed=false
    where role='coach' and permission_key='health.private.view'`);
  const locked = await staffRead();
  assert.equal(locked.can_manage,true);
  assert.equal(locked.can_view_completion,false);
  assert.equal(locked.milestones[1].can_revise,false);
  const correction = payload(locked);
  correction[1].target='Morning routine';
  correction[1].habits[0]='Take a morning walk';
  await assert.rejects(save(coach,correction),{code:'42501'});
  await apply(path+'20270102153653_assigned_coach_mission_content.sql');
  const reopened = await staffRead();
  assert.equal(reopened.can_edit_content,true);
  assert.equal(reopened.can_edit_start,false);
  const change = payload(reopened);
  change[1].target='Morning routine';
  change[1].habits[0]='Take a morning walk';
  change[2].target='Evening routine';
  change[2].habits[1]='Stretch before dinner';
  const notes = structuredClone(change);
  notes[1].recommendations='Unauthorized note';
  await assert.rejects(save(coach,notes),{code:'42501'});
  for (const actor of [other,member]) await assert.rejects(save(actor,change),{code:'42501'});
  const past = structuredClone(change);
  past[0].habits[0]='Rewrite history';
  await assert.rejects(save(coach,past),{code:'22023'});
  await assert.rejects(as(coach,'select public.set_client_health_mission($1,current_date-12,$2) result',
    [contact,JSON.stringify(change)]),{code:'42501'});
  assert.deepEqual(await staffRead(),reopened);
  const result = await save(coach,change);
  assert.deepEqual(await staffRead(),result);
  assert.equal(result.can_view_completion,false);
  assert.equal(result.milestones[1].target,change[1].target);
  assert.equal(result.milestones[1].habits[0].title,change[1].habits[0]);
  assert.ok(result.milestones.every(m=>m.habits.every(h=>h.done_today===null && h.completed_days===null)));
  await assert.rejects(save(coach,change),{code:'PT409'});
  const updated = await memberRead();
  assert.equal(updated.can_edit_content,false);
  for (const index of [1,2]) {
    assert.equal(updated.milestones[index].target,change[index].target);
    assert.deepEqual(updated.milestones[index].habits.map(h=>h.title),change[index].habits);
  }
  assert.deepEqual(progress(updated),progress(original));
  assert.deepEqual(await logs(),recorded);
  t.diagnostic('Same Day 12 mission, 16 habit IDs and 3 check-ins. Day 20 shows 2 of 10 and checked today. Coach edits without private progress access verified.');
});
