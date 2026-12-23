'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');

if (process.env.PGHOST !== '127.0.0.1' || process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE ||
    !/^rva_gate_\d+_\d+$/.test(process.env.PGDATABASE)) throw Error('Disposable loopback database required');

const [owner, coach, member] = [1, 2, 3].map(i => '68141214-0000-4000-8000-00000000000' + i);
const partner = 'partner@example.invalid';

async function fixture(t) {
  const db = new Client();
  await db.connect();
  t.after(async () => { await db.query('rollback'); await db.end(); });
  await db.query(readFileSync(__dirname + '/team-calendar-fixture.sql', 'utf8'));
  const [{ contact_id, membership_id }] = (await db.query('select contact_id,membership_id from client_access where user_id=$1', [member])).rows;
  async function as(actor, sql, values = []) {
    await db.query('savepoint actor');
    try {
      const role = actor ? 'authenticated' : 'anon';
      await db.query('set local role ' + role);
      await db.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.role',$2,true)", [actor || '', role]);
      const result = await db.query(sql, values);
      await db.query('reset role');
      return result.rows;
    } catch (error) {
      await db.query('rollback to actor');
      throw error;
    } finally {
      await db.query('release actor');
    }
  }
  async function schedule({actor=owner,contact=contact_id,type='consultation',email=partner,
      start='2035-03-10 09:00-05',end='2035-03-10 10:00-05',frequency=null,count=null,until=null} = {}) {
    const [row] = await as(actor,`select schedule_calendar_appointment($1,$2,$3,'America/Toronto',$4,
      'Phone',null,$5,'Alex','Test','lead@example.invalid',$6,$7,$8,$9) id`,
      [owner,start,end,type,contact,email,frequency,count,until]);
    return row.id;
  }
  async function series(id) {
    return as(owner,`select item_type,item_id,contact_id,email,secondary_email,series_id,occurrence_number,
      occurrence_count,frequency,scheduled_start,scheduled_end from admin_team_calendar
      where series_id=(select series_id from admin_team_calendar where item_id=$1) order by occurrence_number`,[id]);
  }
  const move = (actor, row, start, email) => as(actor,`select reschedule_calendar_item(
    $1,$2,$3::timestamptz,$3::timestamptz+interval '1 hour','America/Toronto',$4,$5)`,
    [row.item_type,row.item_id,start,row.scheduled_start,email]);
  return { db, as, schedule, series, move, contact_id, membership_id };
}

test('monthly appointments anchor to the original date and moving one cannot change its siblings', async t => {
  const { db, as, schedule, series, move } = await fixture(t);
  const id = await schedule({contact:null, start:'2035-01-31 09:00-05', end:'2035-01-31 10:00-05',
    frequency:'monthly', count:3, email:'  Partner@example.INVALID  '});
  const before = await series(id);
  assert.equal(before[0].item_id, id);
  assert.equal(new Set(before.map(row => row.contact_id)).size, 1);
  assert.deepEqual(before.map(row => row.scheduled_start.toISOString()), [
    '2035-01-31T14:00:00.000Z','2035-02-28T14:00:00.000Z','2035-03-31T13:00:00.000Z'
  ]);
  assert.ok(before.every((row,i) => row.email === 'lead@example.invalid' && row.secondary_email === partner &&
    row.occurrence_count === 3 && row.occurrence_number === i+1 && row.frequency === 'monthly'));
  assert.deepEqual(await as(owner,'select id from contacts where email=$1',[partner]), []);
  await move(owner, before[1], '2035-02-22 10:00-05', '');
  const after = await series(id);
  assert.deepEqual([after[0],after[2]], [before[0],before[2]]);
  assert.deepEqual(after[1], {...before[1], scheduled_start:new Date('2035-02-22T15:00Z'),
    scheduled_end:new Date('2035-02-22T16:00Z'), secondary_email:null});
  await assert.rejects(move(owner, before[1], '2035-02-25 12:00-05', partner), {code:'42501'});
  assert.deepEqual(await as(coach,'select * from private.calendar_details'), []);
  await assert.rejects(move(coach, before[0], '2035-01-30 09:00-05', partner), {code:'42501'});
  await as(owner,"select update_team_calendar_item('journey_appointment',$1,'cancelled',null)",[id]);
  await assert.rejects(move(owner, before[0], '2035-01-30 09:00-05', partner), {code:'42501'});
  await db.query('set constraints all immediate');
  await db.query('delete from journey_appointments where id=$1',[id]);
  assert.deepEqual(await as(owner,'select * from private.calendar_details where item_id=$1',[id]), []);
});

test('inclusive end dates and daily, weekly, biweekly starts keep the local hour across DST', async t => {
  const { schedule, series } = await fixture(t);
  for (const [frequency,days] of [['daily',1],['weekly',7],['biweekly',14]]) {
    const until = new Date(Date.UTC(2035,2,10+days*2)).toISOString().slice(0,10);
    const dates = await series(await schedule({frequency,until,type:'application_interview',email:null}));
    assert.equal(dates.length, 3);
    dates.forEach((row,i) => {
      assert.equal(row.scheduled_start.getTime(), Date.UTC(2035,2,10+i*days,i===0?14:13));
      assert.equal(row.scheduled_end-row.scheduled_start, 3600000);
      assert.equal(row.secondary_email, null);
    });
  }
  await assert.rejects(schedule({frequency:'daily',count:2,start:'2035-03-10 02:00-05',end:'2035-03-10 03:00-05'}), /clock changes/);
});

test('invalid or duplicate addresses and invalid recurrence bounds reject the entire request', async t => {
  const { schedule, as } = await fixture(t);
  for (const email of ['missing-at','a@bad','a@example.invalid,b@test.invalid','a@x.invalid\nBcc: b@x.invalid',
    'CALENDAR-3@EXAMPLE.INVALID','a'.repeat(320)+'@example.invalid']) {
    await assert.rejects(schedule({email}), /email address/);
  }
  for (const rule of [{frequency:'annually',count:3},{frequency:'weekly'},{count:1},{count:3},
    {frequency:'weekly',count:1},{frequency:'daily',count:53},{frequency:'daily',until:'2035-07-01'},
    {frequency:'weekly',count:2,until:'2035-04-10'},{frequency:'weekly',until:'2035-03-10'}]) {
    await assert.rejects(schedule({...rule,contact:null}), /repeat pattern|end date/);
  }
  assert.deepEqual(await as(owner,'select * from admin_team_calendar'), []);
  assert.deepEqual(await as(owner,"select id from contacts where email='lead@example.invalid'"), []);
});

test('capacity rejection on a later date rolls back the lead, recipient and all bookings', async t => {
  const { db, as, schedule, series, move, contact_id } = await fixture(t);
  await db.query("insert into staff_capacity_settings(user_id,max_sessions_per_day,time_zone) values($1,1,'America/Toronto')",[owner]);
  const first = await schedule({type:'coaching_session',frequency:'weekly',count:2});
  const sessions = await series(first);
  assert.equal(sessions.length, 2);
  assert.deepEqual(await as(owner,'select session_number from coaching_sessions order by session_number'), [{session_number:1},{session_number:2}]);
  const [preview] = await as(owner,'select check_schedule_capacity($1,$2,$3,$4) limits',[owner,sessions[0].scheduled_start,contact_id,first]);
  assert.deepEqual(preview.limits.reasons, []);
  await assert.rejects(schedule({contact:null,frequency:'daily',count:3,start:'2035-03-08 11:00-05',end:'2035-03-08 12:00-05'}),/Over capacity/);
  assert.deepEqual(await as(owner,"select id from contacts where email='lead@example.invalid'"), []);
  assert.equal((await as(owner,'select * from private.calendar_details')).length,2);
  await assert.rejects(move(owner, sessions[1], '2035-03-10 11:00-05', null),/Over capacity/);
  assert.deepEqual(await series(first),sessions);
  await move(owner, sessions[1], '2035-03-18 14:00-04', 'new@example.invalid');
  const changed = await series(first);
  assert.deepEqual(changed[0],sessions[0]);
  assert.equal(changed[1].secondary_email,'new@example.invalid');
  const prep = () => as(owner,`select d.item_id,t.due_at,t.status from private.calendar_details d
    join follow_up_tasks t on d.prep_task_id=t.id order by d.occurrence_number`);
  assert.deepEqual(await prep(), changed.map(row => ({
    item_id:row.item_id, due_at:new Date(row.scheduled_start-86400000), status:'open'
  })));
  assert.equal((await as(owner,"select id from follow_up_tasks where task_type='coaching'")).length,2);
  await as(owner,"select update_team_calendar_item('coaching_session',$1,'cancelled',null)",[first]);
  assert.deepEqual((await prep()).map(row => row.status),['completed','open']);
});

test('contact coaching and Journey save one scoped address without allowing member or anonymous access', async t => {
  const { db, as, schedule, contact_id, membership_id } = await fixture(t);
  const booking = { id:randomUUID(),contact_id,membership_id,coach_user_id:coach,client_agenda:'Test',
    status:'scheduled',scheduled_start:'2035-04-12T14:00:00Z',session_number:1,created_by:owner };
  const save = async (actor,type,payload,email=partner) =>
    (await as(actor,'select save_contact_appointment($1,$2,$3) result',[type,payload,email]))[0].result;
  const session = await save(coach,'coaching_session',booking);
  assert.equal(session.id,booking.id);
  assert.equal(session.created_by,coach);
  assert.equal(session.secondary_email,partner);
  assert.deepEqual(await as(coach,'select secondary_email from staff_coaching_sessions'), [{secondary_email:partner}]);
  await assert.rejects(save(coach,'coaching_session',{...booking,id:randomUUID(),membership_id:randomUUID()}),{code:'42501'});
  await db.query("insert into journey_definitions(journey_key,name,audience) values('test','Test','test')");
  const journey_id=randomUUID(), journey_step_id=randomUUID();
  await db.query("insert into contact_journeys(id,contact_id,journey_key) values($1,$2,'test')",[journey_id,contact_id]);
  await db.query(`insert into contact_journey_steps(id,journey_id,step_key,step_order,name,step_type)
    values($1,$2,'consultation_schedule',1,'Test','test')`,[journey_step_id,journey_id]);
  const appointment = { journey_id,journey_step_id,contact_id,appointment_type:'consultation',status:'requested',assigned_to:owner };
  const hold = await save(owner,'journey_appointment',appointment);
  const confirmed = { ...appointment,id:hold.id,status:'scheduled',scheduled_start:'2035-05-01T09:00:00Z' };
  await save(owner,'journey_appointment',confirmed,'other@example.invalid');
  assert.deepEqual(await as(owner,'select id,secondary_email from staff_journey_appointments'),[{id:hold.id,secondary_email:'other@example.invalid'}]);
  await assert.rejects(save(owner,'journey_appointment',{...confirmed,journey_id:randomUUID()}),{code:'42501'});
  for (const actor of [member,null]) {
    await assert.rejects(schedule({actor,frequency:'daily',count:2}),{code:'42501'});
    await assert.rejects(save(actor,'coaching_session',booking),{code:'42501'});
  }
  for (const table of ['private.calendar_details','staff_journey_appointments','staff_coaching_sessions']) {
    assert.deepEqual(await as(member,'select * from '+table),[]);
    await assert.rejects(as(null,'select * from '+table),{code:'42501'});
  }
  await assert.rejects(as(owner,'update private.calendar_details set secondary_email=null'),{code:'42501'});
  await db.query('set constraints all immediate');
});
