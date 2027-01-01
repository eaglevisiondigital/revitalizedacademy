'use strict';
const {test, before, after, beforeEach, afterEach} = require('node:test');
const {readFileSync} = require('node:fs');
const assert = require('node:assert/strict');
const {Client} = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGHOST !== '127.0.0.1' || process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE)
  throw Error('Local disposable database required');
const db = new Client();
const query = (sql,args) => db.query(sql,args);
const val = async(sql,args) => Object.values((await query(sql,args)).rows[0])[0];
const owner = '68141214-0000-4000-8000-000000000001';
const coach = '68141214-0000-4000-8000-000000000002';
const member = '68141214-0000-4000-8000-000000000003';
const slot = '2035-01-01 13:00-06';
let contact, membership;
const capacity = (person=contact,exclude=null) => val('select public.check_schedule_capacity($1,$2,$3,$4)',
  [owner,slot,person,exclude]);
const book = (person=contact,type='coaching_session') => val(`select public.schedule_calendar_appointment(
  $1,$2,'2035-01-01 13:20-06','America/Chicago',$3,'In person',null,$4,null,null,null)`,[owner,slot,type,person]);
async function login(user) {
  await query("set local role authenticated");
  await query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.role','authenticated',true)",[user]);
}
async function denied(run,reason) {
  await query('savepoint denied');
  try { await assert.rejects(run,reason); }
  finally { await query('rollback to denied; release denied'); }
}

before(async()=>{
  await db.connect();
  await query(readFileSync('tests/backend/team-calendar-fixture.sql','utf8'));
  contact = await val("select current_setting('calendar.member_id')");
  membership = await val("select membership_id from public.client_access where contact_id=$1",[contact]);
  await query(`insert into public.staff_role_permission_defaults(role,permission_key,allowed)
    select 'admin',permission_key,true from public.staff_permission_catalog
    where permission_key in ('coaching.manage','crm.view','crm.manage','coaching.view')
    on conflict (role,permission_key) do update set allowed=true`);
  await query(`insert into public.staff_access(user_id,role,display_name,contact_scope,onboarding_status)
    values ($1,'admin','Calendar member','assigned','complete')`,[member]);
  await query("update public.contacts set record_kind='crm',assigned_to=$1 where id=$2",[coach,contact]);
  await query(`insert into public.staff_capacity_settings(user_id,max_sessions_per_day,time_zone)
    values ($1,1,'America/Chicago')`,[owner]);
  assert.equal(await val('select private.staff_can_access_contact($1,$2)',[member,contact]),false);
});
beforeEach(()=>query('savepoint isolated'));
afterEach(()=>query('rollback to isolated; release isolated'));
after(async()=>{await query('rollback'); await db.end();});

test('assigned-only admin can preview and book a 20-minute in-person session for their own linked member',async()=>{
  await login(member);
  assert.equal(await val('select id from public.contacts where id=$1',[contact]),contact);
  const preview = await capacity();
  assert.deepEqual(preview.reasons,[]);
  assert.equal(preview.day,0);
  const id = await book();
  assert.equal((await capacity()).day,1);
  assert.ok((await capacity()).reasons.includes('Daily session limit reached'));
  await denied(()=>book(),/Over capacity/);
  await denied(()=>capacity(contact,id),/Scheduling access required/);
  await query('reset role');
  assert.equal(await val(`select count(*)::int from public.coaching_sessions
    where id=$1 and membership_id=$2 and coach_user_id=$3 and contact_id=$4 and created_by=$5
      and scheduled_start=$6 and scheduled_end=scheduled_start+interval '20 minutes'
      and format='In person' and location_url is null and status='scheduled'`,[id,membership,owner,contact,member,slot]),1);
  assert.equal(await val('select private.staff_can_access_contact($1,$2)',[member,contact]),false);
  await login(owner);
  assert.equal(await val('select item_id from public.admin_team_calendar where item_id=$1',[id]),id);
});

test('assigned coach retains normal access to an existing member',async()=>{
  await login(coach);
  assert.deepEqual((await capacity()).reasons,[]);
  assert.ok(await book());
});

test('assigned-only coach can book for self even when assigned to a different coach',async()=>{
  await query("update public.staff_access set role='coach' where user_id=$1",[member]);
  await query("update public.staff_access set onboarding_status='complete' where user_id=$1",[member]);
  await login(member);
  assert.deepEqual((await capacity()).reasons,[]);
  assert.ok(await book());
});

test('the new route does not grant consultations, edits, unrelated contacts or direct helper execution',async()=>{
  const unrelated = await val("insert into public.contacts(first_name) values('Unrelated') returning id");
  await login(member);
  await denied(()=>book(contact,'consultation'),/Contact access required/);
  await denied(()=>book(contact,'application_interview'),/Contact access required/);
  await denied(()=>capacity(unrelated),/Scheduling access required/);
  await denied(()=>book(unrelated),/Contact access required/);
  await denied(()=>val('select private.calendar_own_membership($1,$2)',[owner,contact]),/permission denied/);
});

for(const [name,sql] of [
  ['unclaimed account',"update public.client_access set needs_onboarding_claim=true where contact_id=$1"],
  ['inactive access',"update public.client_access set status='inactive' where contact_id=$1"],
  ['inactive membership',"update public.client_memberships set status='cancelled' where primary_contact_id=$1"],
  ['unlinked user',"update public.client_access set user_id=null where contact_id=$1"],
  ['non-CRM profile',"update public.contacts set record_kind='staff' where id=$1"]
]) test(name+' gets no new authorization',async()=>{
  await query(sql,[contact]);
  await login(member);
  await denied(()=>capacity(),/Scheduling access required/);
  await denied(()=>book(),/Contact access required/);
});

for (const [permission,subject] of [['crm.view',member],['coaching.manage',member],['coaching.manage',owner]])
  test('explicit '+permission+' denial for '+(subject===member?'scheduler':'target coach')+' still applies',async()=>{
    await query(`insert into public.staff_permission_overrides(user_id,permission_key,allowed,reason,updated_by)
      values ($1,$2,false,'test',$3) on conflict(user_id,permission_key) do update set allowed=false`,[subject,permission,owner]);
    await login(member);
    await denied(()=>capacity(),/Scheduling access required/);
    await denied(()=>book(),/access required/);
  });

test('a self booking cannot make the scheduler their own coach through the automatic prep task',async()=>{
  await login(member);
  await denied(()=>val('select public.check_schedule_capacity($1,$2,$3,null)',[member,slot,contact]),
    /Scheduling access required/);
  await denied(()=>val(`select public.schedule_calendar_appointment($1,$2,'2035-01-01 13:20-06',
    'America/Chicago','coaching_session','In person',null,$3,null,null,null)`,[member,slot,contact]),
    /Contact access required/);
  await query('reset role');
  assert.equal(await val('select private.staff_can_access_contact($1,$2)',[member,contact]),false);
});

test('New appointment dialog resolves the existing contact, previews capacity and saves through the real RPCs',async t=>{
  const {JSDOM} = require('jsdom');
  const dom = new JSDOM(readFileSync('portal/index.html','utf8'),{runScripts:'outside-only'});
  const win = dom.window, doc = win.document;
  t.after(()=>win.close());
  const el = id=>doc.getElementById('calendar-'+id);
  const change = (id,value,event='change')=>{
    el(id).value=value;
    el(id).dispatchEvent(new win.Event(event));
  };
  const waitFor = async check=>{
    for(let step=0;step<300 && !check();step++) await new Promise(done=>setTimeout(done,20));
    assert.ok(check(),el('booking-status').textContent || el('capacity').textContent);
  };
  await login(member);
  const contacts = (await query(`select id,first_name,last_name,email from public.contacts
    where record_kind='crm' and email='calendar-3@example.invalid'`)).rows;
  assert.equal(contacts[0].id,contact);
  const calls=[];
  const authClient={
    from(table){
      const result={then(done){done({data:table==='contacts'?contacts:[]});}};
      for(const method of ['select','eq','order','gte','lt','in','limit','or']) result[method]=()=>result;
      return result;
    },
    async rpc(name,args){
      const keys = name==='check_schedule_capacity'
        ? ['p_staff_id','p_start','p_contact_id','p_exclude_id']
        : ['p_staff_id','p_start','p_end','p_zone','p_type','p_format','p_location_url','p_contact_id','p_first','p_last','p_email'];
      assert.ok(['check_schedule_capacity','schedule_calendar_appointment'].includes(name));
      calls.push({name,args});
      const sql='select public.'+name+'('+keys.map((k,i)=>k+'=> $'+(i+1)).join(',')+')';
      return {data:await val(sql,keys.map(key=>args[key]))};
    }
  };
  win.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  win.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new win.Event('close'));};
  win.RA_PORTAL={
    authClient, currentUserId:()=>member, loadDashboard:()=>{}, hasPermission:()=>true,
    staffDirectory:()=>[{user_id:owner,role:'owner',display_name:'Coach'},{user_id:member,role:'admin',display_name:'Member'}],
    captureStaffSession:()=>({userId:member}), isStaffSessionCurrent:token=>token.userId===member,
    showStatus:(target,message)=>{target.textContent=message;},formatDate:x=>x,titleCase:x=>x,
    createAuthenticatedTaskGuard(){
      let serial=0;
      return {begin:()=>++serial,current:task=>task===serial,cancel:()=>++serial};
    }
  };
  win.eval(readFileSync('portal/portal-team-calendar.js','utf8'));
  doc.dispatchEvent(new win.Event('ra:permissions-loaded'));
  el('create').click();
  change('booking-type','coaching_session');
  change('staff',owner);
  change('search','calendar-3@example.invalid','input');
  await waitFor(()=>el('contact').options.length===2);
  change('start','2035-01-01T13:00');
  change('end','2035-01-01T13:20');
  change('format','In person');
  change('link-choice','');
  change('contact',contact);
  await waitFor(()=>el('capacity').textContent.includes('Within capacity'));
  assert.equal(calls.at(-1).args.p_contact_id,contact);
  el('book').click();
  await waitFor(()=>el('result').textContent.includes('Appointment scheduled'));
  assert.equal(el('booking').open,false);
  const bookings=calls.filter(c=>c.name==='schedule_calendar_appointment');
  assert.equal(bookings.length,1);
  assert.equal(bookings[0].args.p_location_url,null);
  await query('reset role');
  assert.equal(await val(`select count(*)::int from public.coaching_sessions where coach_user_id=$1 and
    contact_id=$2 and membership_id=$3 and format='In person' and location_url is null
    and scheduled_end-scheduled_start=interval '20 minutes'`,[owner,contact,membership]),1);
});
