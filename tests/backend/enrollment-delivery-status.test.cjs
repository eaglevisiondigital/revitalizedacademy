// node scripts/test-payment-database.cjs tests/backend/enrollment-delivery-status.test.cjs
'use strict';
const {test,before,beforeEach,after,afterEach}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {Client}=require('pg');
const {PGHOST,PGDATABASE,RVA_TEST_DATABASE}=process.env;
if (PGHOST!=='127.0.0.1'||PGDATABASE!==RVA_TEST_DATABASE||!/^rva_gate_\d+_\d+$/.test(PGDATABASE))
  throw Error('Run in the disposable PostgreSQL test harness only.');

const db=new Client(), q=(sql,args)=>db.query(sql,args);
let member, contact, membership;
const move=status=>q('UPDATE client_access SET status=$1 WHERE contact_id=$2',[status,contact]);
const rows=async()=> (await q(`SELECT n.notification_type AS kind,d.id,d.status,d.block_reason,
  isfinite(d.scheduled_for) AS scheduled,d.sent_at IS NOT NULL AS accepted
  FROM notification_delivery_jobs d JOIN member_notifications n ON n.id=d.notification_id
  WHERE d.user_id=$1 AND d.channel='email' AND n.notification_type IN
  ('account_active','billing_onboarding_required','billing_access_restored','billing_access_suspended')
  ORDER BY n.notification_type`,[member])).rows;
const scheduled=async()=> (await rows()).filter(r=>r.status==='queued'&&r.scheduled).map(r=>r.kind);
const welcome=async()=> (await rows()).find(r=>r.kind==='account_active');

before(async()=>{await db.connect();assert.equal((await q('select current_database() AS name')).rows[0].name,PGDATABASE);});
after(()=>db.end());
beforeEach(async()=>{
  await q('BEGIN');
  member=randomUUID();
  await q("INSERT INTO auth.users(id,email,email_confirmed_at) VALUES($1,$2,now())",[member,member+'@example.invalid']);
  contact=(await q('SELECT contact_id FROM profiles WHERE user_id=$1',[member])).rows[0].contact_id;
  membership=(await q(`INSERT INTO client_memberships(primary_contact_id,program_code,status)
    VALUES($1,'holistic-foundations','pending') RETURNING id`,[contact])).rows[0].id;
  await q(`INSERT INTO client_access(contact_id,membership_id,user_id,status)
    VALUES($1,$2,$3,'onboarding')`,[contact,membership,member]);
});
afterEach(()=>q('ROLLBACK'));

test('rapid activation, refund and restored access leave only current mail scheduled',async()=>{
  assert.deepEqual(await scheduled(),['billing_onboarding_required']);
  await move('active');
  assert.deepEqual(await scheduled(),['account_active','billing_access_restored']);
  const original=await welcome();
  await move('payment_suspended');
  assert.deepEqual(await scheduled(),['billing_access_suspended']);
  assert.equal((await welcome()).block_reason,'awaiting_active_membership');
  await move('active');
  await move('active');
  assert.deepEqual(await scheduled(),['account_active','billing_access_restored']);
  assert.deepEqual(await welcome(),original);
});

test('identity and preference changes cannot revive an obsolete welcome',async()=>{
  await move('active');
  await move('suspended');
  assert.deepEqual(await scheduled(),[]);
  await q("UPDATE notification_preferences SET email_program_updates=false WHERE user_id=$1",[member]);
  await move('active');
  assert.deepEqual(await scheduled(),['billing_access_restored']);
  await move('suspended');
  await q("UPDATE notification_preferences SET email_program_updates=true WHERE user_id=$1",[member]);
  await q("UPDATE auth.users SET email='new@example.invalid' WHERE id=$1",[member]);
  await move('active');
  assert.deepEqual(await scheduled(),['billing_access_restored']);
});

test('already accepted and leased access jobs are preserved across suspension',async()=>{
  await move('active');
  await q(`UPDATE notification_delivery_jobs SET status='sent',provider_message_id='simulated',sent_at=now(),
    attempt_count=1 WHERE id=$1`,[(await welcome()).id]);
  await q(`UPDATE notification_delivery_jobs d SET status='processing',attempt_count=1,last_attempt_at=now()
    FROM member_notifications n WHERE n.id=d.notification_id AND n.notification_type='billing_access_restored'`);
  const original=await rows();
  await move('payment_suspended');
  assert.deepEqual((await rows()).filter(r=>r.kind!=='billing_access_suspended'),original);
  assert.ok((await welcome()).accepted);
});
