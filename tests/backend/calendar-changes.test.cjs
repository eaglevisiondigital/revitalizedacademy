'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { Client } = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE || process.env.PGHOST !== '127.0.0.1') {
  throw new Error('Disposable loopback database required');
}

const [owner, coach, client, other] = [1,2,3,4].map(i=>'68141214-0000-4000-8000-00000000000'+i);
const first = '2035-03-12T14:00:00Z', second = '2035-03-13T15:30:00Z', third = '2035-03-14T21:30:00Z';
const zoom = 'https://us02web.zoom.us/j/00000000001?pwd=test';

async function setup(t) {
  const db = new Client();
  await db.connect();
  t.after(async()=>{ await db.query('rollback'); await db.end(); });
  for (const file of ['team-calendar-fixture.sql','calendar-changes-fixture.sql']) {
    await db.query(readFileSync(join(__dirname,file),'utf8'));
  }
  async function as(user,sql,args=[]) {
    await db.query('savepoint actor');
    try {
      if (user !== 'fixture') {
        const role = user ? 'authenticated' : 'anon';
        await db.query('set local role '+role);
        await db.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.role',$2,true)",
          [user || '',role]);
      }
      const result=await db.query(sql,args);
      await db.query('reset role');
      return result.rows;
    } catch (error) {
      await db.query('rollback to actor');
      throw error;
    } finally {
      await db.query('release actor');
    }
  }
  const row = async (...args)=>(await as(...args))[0];
  const book = async (type,staff=coach,person=client,slot=first)=>
    (await row(owner,`select public.schedule_calendar_appointment(
      $1,$2::timestamptz,$2::timestamptz+interval '45 minutes','UTC',$3,'Zoom / video',$4,
      (select contact_id from client_access where user_id=$5),null,null,null) id`,[staff,slot,type,zoom,person])).id;
  const get = (id,user=coach)=>row(user,
    'select *,updated_at::text as version from admin_team_calendar where item_id=$1',[id]);
  const edit = async (item,changes={},user=coach)=>{
    const values = {...item,...changes};
    const { id } = await row(user,`select public.edit_calendar_appointment(
      $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) id`, [values.item_type,values.item_id,values.version,
      values.staff_user_id,values.scheduled_start,values.scheduled_end,values.time_zone || 'UTC',
      values.appointment_type,values.format,values.location_url,values.location]);
    return id;
  };
  const request = async (item,start=second,user=client)=>(await row(user,
    'select public.request_calendar_reschedule($1,$2,$3) id',[item.item_type,item.item_id,start])).id;
  const accept = async (id,user=coach)=>(await row(user,
    'select public.accept_calendar_reschedule($1) id',[id])).id;
  const notices = (user,kind='appointment_scheduled')=>as(user,
    'select * from my_notifications where notification_type=$1',[kind]);
  return {as,row,book,get,edit,request,accept,notices};
}

const denied = promise=>assert.rejects(promise,{code:'42501'});

test('edit a calendar hold in place, reassign it and renew scoped booking notices', async t=>{
  const {as,book,get,edit,notices} = await setup(t);
  const id=await book('consultation');
  const original=await get(id);
  const [firstNotice]=await notices(client);
  assert.equal(firstNotice.title,'Consultation scheduled');
  assert.equal((await notices(coach)).length,1);
  const fields={scheduled_start:second,scheduled_end:'2035-03-13T16:15:00Z',
    appointment_type:'application_interview',format:'In person',location:'Room 2',
    location_url:null,staff_user_id:owner,time_zone:'America/Toronto'};
  assert.equal(await edit(original,fields),id);
  const changed=await get(id,owner);
  assert.equal(changed.appointment_type,'application_interview');
  assert.equal(changed.status,'scheduled');
  assert.equal(changed.staff_user_id,owner);
  assert.equal(changed.location,'Room 2');
  assert.equal(changed.contact_id,original.contact_id);
  assert.equal(+changed.scheduled_start,Date.parse(second));
  assert.equal((await as(owner,'select * from journey_appointments')).length,1);
  assert.equal((await as(owner,'select * from coaching_sessions')).length,0);
  for (const user of [client,owner]) {
    const list=await notices(user);
    assert.equal(list.length,1);
    assert.notEqual(list[0].id,firstNotice.id);
    assert.equal(list[0].title,'Interview scheduled');
    assert.match(list[0].body,/Mar 13, 2035 at 11:30 AM \(America\/Toronto\)/);
    assert.equal(list[0].link_url,null);
    assert.equal(list[0].status,'unread');
  }
  assert.equal((await notices(coach)).length,0);
  assert.equal((await notices(other)).length,0);
  const jobs=await as('fixture',`select j.status,j.recipient,j.contact_id
    from notification_delivery_jobs j join member_notifications n on n.id=j.notification_id
    where n.notification_type='appointment_scheduled' and j.channel='email'`);
  assert.equal(jobs.filter(j=>j.status==='cancelled').length,2);
  assert.deepEqual(jobs.filter(j=>j.status==='queued').map(j=>j.recipient).sort(),
    ['calendar-1@example.invalid','calendar-3@example.invalid']);
  assert.equal(jobs.find(j=>j.recipient==='calendar-1@example.invalid').contact_id,null);
  await assert.rejects(edit(original,fields),{code:'40001'});
});

test('member proposes a time, assigned coach accepts once, original session and credit survive', async t=>{
  const {as,book,get,edit,request,accept,notices}=await setup(t);
  const id=await book('coaching_session');
  const original=await get(id);
  const newLink='https://zoom.us/j/00000000002?pwd=test';
  assert.equal(await edit(original,{location_url:newLink}),id);
  const [notice]=await notices(client);
  assert.equal(notice.link_url,newLink);
  const stale=await request(original);
  assert.equal(await request(original),stale);
  const proposal=await request(original,third);
  assert.notEqual(proposal,stale);
  const pending=await get(id);
  assert.equal(pending.request_id,proposal);
  assert.equal(+pending.scheduled_start,Date.parse(first));
  assert.equal(+pending.requested_start,Date.parse(third));
  const [own]=await as(client,'select * from my_calendar_appointments');
  assert.equal(own.item_id,id);
  assert.equal(own.request_id,proposal);
  assert.equal((await notices(coach,'appointment_reschedule_requested')).length,1);
  assert.deepEqual(await as(other,'select * from my_calendar_appointments'),[]);
  assert.deepEqual(await as(other,'select * from calendar_reschedule_requests'),[]);
  await denied(accept(stale));
  await denied(accept(proposal,client));
  await denied(accept(proposal,other));
  assert.equal(await accept(proposal),id);
  await denied(accept(proposal));
  const final=await get(id);
  assert.equal(final.request_id,null);
  assert.equal(+final.scheduled_start,Date.parse(third));
  assert.equal(final.scheduled_end-final.scheduled_start,45*60000);
  assert.equal(final.location_url,newLink);
  assert.equal((await notices(coach,'appointment_reschedule_requested')).length,0);
  const [member]=await as(client,'select * from my_coaching_sessions');
  assert.equal(member.session_id,id);
  assert.equal(+member.scheduled_start,Date.parse(third));
  assert.equal(member.request_id,null);
  for (const user of [client,coach]) {
    const list=await notices(user);
    assert.equal(list.length,1);
    assert.match(list[0].body,/Mar 14, 2035 at 9:30 PM/);
  }
  const usage=await as('fixture','select coaching_session_id,status from coaching_entitlement_usage');
  assert.deepEqual(usage,[{coaching_session_id:id,status:'reserved'}]);
  const tasks=await as('fixture',"select due_at from follow_up_tasks where task_type='coaching' and status='open'");
  assert.equal(tasks.length,1);
  assert.equal(+tasks[0].due_at,Date.parse(third)-86400000);
});

test('calendar edits and proposals enforce actor, scope, active access, status and validation', async t=>{
  const {as,book,get,edit,request,accept}=await setup(t);
  const id=await book('consultation');
  const original=await get(id);
  const foreign=await get(await book('coaching_session',owner,other),owner);
  assert.deepEqual(await as(coach,'select link_url from member_notifications where source_id=$1',[foreign.item_id]),[]);
  await denied(edit(foreign));
  await denied(edit(original,{},client));
  await denied(edit(original,{},null));
  await denied(edit(original,{staff_user_id:other}));
  await denied(edit(foreign,{staff_user_id:coach},owner));
  await denied(request(original,second,other));
  await denied(request(original,second,null));
  await denied(request(original,second,coach));
  await denied(as(client,'delete from calendar_reschedule_requests'));
  await denied(as(client,'select private.lock_calendar_booking($1,$2,false)',[original.item_type,id]));
  await assert.rejects(edit(original,{appointment_type:'coaching_session'}),/appointment type/);
  await assert.rejects(edit(foreign,{appointment_type:'consultation'},owner),/appointment type/);
  for (const bad of [{location_url:'javascript:alert(1)'},{location:'x'.repeat(251)},
    {scheduled_end:first},{scheduled_start:'infinity'},{time_zone:'Not/Real'},{format:'impossible'}]) {
    await assert.rejects(edit(original,bad),/Check the future time/);
  }
  for (const time of [null,first,'-infinity','2000-01-01T00:00Z']) {
    await assert.rejects(request(original,time),/different future time/);
  }
  const proposal=await request(original);
  await as('fixture',"update client_access set status='payment_suspended' where user_id=$1",[client]);
  await denied(request(original,third));
  await assert.rejects(accept(proposal),{code:'40001'});
  await as(coach,"select public.update_team_calendar_item($1,$2,'cancelled')",[original.item_type,id]);
  assert.equal((await get(id)).request_id,null);
  await denied(accept(proposal));
  await assert.rejects(edit(original),{code:'40001'});
});

test('capacity rejects competing edit or acceptance atomically and excludes the session itself', async t=>{
  const {as,row,book,get,edit,request,accept,notices}=await setup(t);
  const id=await book('coaching_session');
  const original=await get(id);
  await book('consultation',coach,client,second);
  await as(owner,`insert into staff_capacity_settings(user_id,max_sessions_per_day,time_zone)
    values($1,1,'UTC')`,[coach]);
  const {usage}=await row(coach,'select public.check_schedule_capacity($1,$2,$3,$4) usage',
    [coach,first,original.contact_id,id]);
  assert.deepEqual(usage.reasons,[]);
  const proposal=await request(original);
  const before=await notices(client);
  await assert.rejects(edit(original,{scheduled_start:second,scheduled_end:'2035-03-13T16:15Z'}),/Over capacity/);
  await assert.rejects(accept(proposal),/Over capacity/);
  const unchanged=await get(id);
  assert.equal(+unchanged.scheduled_start,Date.parse(first));
  assert.equal(unchanged.request_id,proposal);
  assert.deepEqual(await notices(client),before);
});

test('a pending request follows a reassignment and keeps the existing booking channels', async t=>{
  const {as,row,book,get,edit,request,accept,notices}=await setup(t);
  const id=await book('coaching_session');
  const initial=await get(id);
  const proposal=await request(initial);
  const kind='appointment_reschedule_requested';
  const task=await row('fixture',"select id from follow_up_tasks where task_type='coaching'");
  await as('fixture','update notification_preferences set email_coaching_reminders=false where user_id=$1',[client]);
  await edit(initial,{staff_user_id:owner});
  assert.equal((await notices(coach,kind)).length,0);
  assert.equal((await notices(owner,kind)).length,1);
  const current=await get(id,owner);
  assert.equal(current.request_id,proposal);
  assert.equal(await accept(proposal,owner),id);
  const tasks=await as('fixture',"select id,assigned_to from follow_up_tasks where task_type='coaching'");
  assert.deepEqual(tasks,[{id:task.id,assigned_to:owner}]);
  assert.equal((await notices(owner,kind)).length,0);
  assert.equal((await notices(client)).length,1);
  const jobs=await as('fixture',`select j.user_id from notification_delivery_jobs j
    join member_notifications n on n.id=j.notification_id
    where n.source_id=$1 and j.channel='email' and j.status='queued'`,[id]);
  assert.deepEqual(jobs,[{user_id:owner}]);
});

test('converted coaching requests expose only the session, even if the two dates diverge',async t=>{
  const {as,book,get,edit,request,accept}=await setup(t);
  const hold=await book('consultation');
  await as('fixture', "insert into journey_definitions(journey_key,name,audience) values ('calendar_test','Calendar','client')");
  await as('fixture',`with journey as (
    insert into contact_journeys(journey_key,contact_id)
      select 'calendar_test',contact_id from journey_appointments where id=$1 returning id
  ) update journey_appointments set appointment_type='coaching_session',journey_id=journey.id
      from journey where journey_appointments.id=$1`,[hold]);
  const original=await get(hold);
  await assert.rejects(edit(original,{appointment_type:'consultation'}),/appointment type/);
  const session=await book('coaching_session',coach,client,second);
  await as('fixture','update coaching_sessions set appointment_id=$1 where id=$2',[hold,session]);
  await denied(request(original,third));
  await denied(edit(original));
  assert.equal(await accept(await request(await get(session),third)),session);
  for(const [user,view] of [[client,'my_calendar_appointments'],[coach,'admin_team_calendar']]){
    const rows=await as(user,'select item_id,scheduled_start from '+view);
    assert.deepEqual(rows.map(row=>row.item_id),[session]);
    assert.equal(+rows[0].scheduled_start,Date.parse(third));
  }
});
