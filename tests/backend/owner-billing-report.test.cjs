'use strict';
// Only scripts/test-payment-database.cjs creates this disposable local database.
// Fabricate historical rows in rolled-back transactions. No payment API is used.
const {test, before, after, beforeEach, afterEach} = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID, createHash} = require('node:crypto');
const {Client} = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGHOST !== '127.0.0.1' || process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE) {
  throw new Error('Isolated local database required');
}
const db = new Client();
const q = (sql,args=[]) => db.query(sql,args);
const first = async (sql,args) => Object.values((await q(sql,args)).rows[0])[0];
const day = '2026-11-02';
const permissions = ['analytics.view','crm.view','finance.view','finance.manage'];
let owner, contact;

async function user(role, status='active', scope='all'){
  const id=randomUUID();
  await q('insert into auth.users(id,email) values($1,$2)',[id,id+'@example.invalid']);
  if(role){
    await q("insert into public.staff_access(user_id,role,status,onboarding_status,contact_scope) values($1,$2,$3,'complete',$4)",[id,role,status,scope]);
    await q("update public.staff_access set onboarding_status='complete' where user_id=$1",[id]);
  }
  return id;
}
async function report(uid=owner,from=day,through=day,role='authenticated',action='read'){
  await q('savepoint actor');
  try{
    await q('set local role '+role);
    await q("select set_config('request.jwt.claim.sub',$1,true)", [uid]);
    if(action==='roster')return await first('select public.owner_billing_roster()');
    return await first('select public.owner_billing_report($1,$2,$3)',[from,through,action==='export']);
  }finally{
    await q('rollback to actor');
    await q('release actor');
  }
}
async function sale({amount,currency='CAD',source=null,mode='live',at=day+'T00:00:00Z',status='succeeded',invoice=false}){
  const country=currency==='CAD'?'CA':'US';
  const request=await first(`insert into private.payment_requests
    (contact_id,token_hash,nonce,product,description,payer_name,payer_email,country,currency,merchant_route,
      provider_mode,plan,total_cents,referral_source)
    values($1,$2,gen_random_uuid(),'custom','Synthetic','Synthetic','member@example.invalid',$3,$4,$5,$6,
      'one_time',$7,$8) returning id`,[contact,createHash('sha256').update(randomUUID()).digest('hex'),
      country,currency,country+'_NMI',mode,amount,source]);
  if(invoice)await q(`insert into private.payment_invoices
      (contact_id,created_by,nonce,description,total_cents,country,currency,payment_request_id)
    values($1,$2,gen_random_uuid(),'Synthetic invoice',$3,$4,$5,$6)`,[contact,owner,amount,country,currency,request]);
  const installment=await first(`insert into private.payment_installments(request_id,number,amount_cents,due_at)
    values($1,1,$2,$3) returning id`,[request,amount,at]);
  const entry=(purpose,state,when,parent=null)=>first(`insert into private.nmi_payment_attempts
      (contact_id,payment_request_id,installment_id,purpose,provider_mode,currency,amount_cents,status,occurred_at,
       provider_transaction_id,original_attempt_id)
    values($1,$2,$3,$4,$5,$6,$7,$8,$9,abs(hashtextextended(gen_random_uuid()::text,0))::text,$10) returning id`,
    [contact,request,installment,purpose,mode,currency,amount,state,when,parent]);
  const id=await entry('sale',status,at);
  return (purpose,state='succeeded',when=at)=>entry(purpose,state,when,id);
}

before(()=>db.connect());
after(()=>db.end());
beforeEach(async()=>{
  await q('begin');
  await q("set local timezone='Pacific/Tahiti'");
  owner=await user('owner');
  contact=await first("insert into public.contacts(first_name,email) values('Synthetic','private@example.invalid') returning id");
  for(const permission of permissions){
    await q("insert into public.staff_permission_catalog(permission_key,label,category) values($1,$1,'Finance') on conflict do nothing",[permission]);
    for(const role of ['owner','admin','coach']){
      await q(`insert into public.staff_role_permission_defaults(role,permission_key,allowed) values($1,$2,true)
        on conflict(role,permission_key) do update set allowed=true`,[role,permission]);
    }
  }
});
afterEach(()=>q('rollback'));

test('all-contact owner only, including explicit permission denials and direct table protection',async()=>{
  const denied={code:'42501'};
  assert.deepEqual((await report()).rows,[]);
  for(const role of ['anon','service_role'])await assert.rejects(report(owner,day,day,role),denied);
  for(const uid of [await user(null),await user('coach'),await user('admin'),await user('owner','inactive'),
      await user('owner','active','assigned')])await assert.rejects(report(uid),denied);
  for(const permission of permissions){
    await q('insert into public.staff_permission_overrides(user_id,permission_key,allowed,updated_by) values($1,$2,false,$1)',[owner,permission]);
    await assert.rejects(report(),denied);
    await q('delete from public.staff_permission_overrides where user_id=$1',[owner]);
  }
  assert.equal(await first("select has_table_privilege('authenticated','private.nmi_payment_ledger','select')"),false);
  assert.equal(await first("select has_function_privilege('anon','private.owner_billing_report(date,date,boolean)','execute')"),false);
});

test('rejects empty, unbounded, reversed and oversized dates',async()=>{
  for(const dates of [[null,day],[day,null],[day,'infinity'],['2026-12-31',day],['2024-01-01','2025-01-01']]){
    await assert.rejects(report(owner,...dates),{code:'22023'});
  }
  assert.deepEqual((await report(owner,'2024-01-01','2024-12-31')).rows,[]);
});

test('UTC window, lead source, currencies, reversals and exclusions reconcile',async()=>{
  await q("update public.contacts set referral_source='Facebook' where id=$1",[contact]);
  const refund=await sale({amount:600,source:'Facebook',at:'2026-11-01T23:59:59Z'});
  await refund('refund','succeeded',day+'T00:00:00Z');
  const cancel=await sale({amount:1250,source:'Facebook'});
  await cancel('void');
  const failed=await sale({amount:879,source:'Private text',invoice:true,at:day+'T23:59:59.999999Z'});
  await failed('refund','failed');
  await sale({amount:250,currency:'USD'});
  await sale({amount:2000,status:'failed'});
  await sale({amount:3000,status:'review'});
  await sale({amount:4000,mode:'sandbox'});
  await sale({amount:5000,at:'2026-11-03T00:00:00Z'});
  const result=await report();
  const rows=result.rows;
  assert.equal(result.under_review,1);
  assert.equal(result.failed_reversals,1);
  assert.deepEqual(rows.filter(row=>row.kind==='total'),[
    {kind:'total',label:'Period total',clients:1,currency:'CAD',incoming:2129,refunds:600,voids:1250,net:279},
    {kind:'total',label:'Period total',clients:1,currency:'USD',incoming:250,refunds:0,voids:0,net:250},
  ]);
  assert.equal(result.ledger.length,8);
  assert.deepEqual(result.ledger.map(row=>row.event).sort(),['Charge','Charge','Charge','Charge','Charge','Refund','Refund','Void']);
  assert.equal(rows.find(row=>row.label==='Invoice').net,879);
  assert.equal(rows.find(row=>row.label==='Facebook'&&row.currency==='CAD').net,279);
  for(const total of rows.filter(row=>row.kind==='total')){
    for(const kind of ['source','category','day','plan','book']){
      for(const field of ['incoming','refunds','voids','net']){
        assert.equal(rows.filter(r=>r.kind===kind&&r.currency===total.currency).reduce((n,r)=>n+r[field],0),total[field]);
      }
    }
  }
  assert.doesNotMatch(JSON.stringify(result),/Private text|Synthetic|@|_id|provider|merchant|sandbox|live|reference|token/i);
});

test('historical manual receipts exclude waivers, withdrawals and processor mirrors',async()=>{
  // As in the payment suite, seed only the isolated historical fixture and restore the write hold before reading.
  await q('alter table public.payment_records disable trigger a_production_payment_record_hold');
  await q(`insert into public.payment_records(contact_id,transaction_type,status,amount_cents,currency,payment_method,received_at,recorded_by)
    select $1,v.kind,v.status,v.cents,'CAD',v.method,'2026-11-02T04:30:00Z',$2 from (values
      ('payment','recorded',560,'cash'),('refund','recorded',80,'cash'),('payment','reversed',520,'cash'),
      ('payment','recorded',1000,'integrated_processor'),('waiver','recorded',0,'complimentary_waived')
    ) v(kind,status,cents,method)`,[contact,owner]);
  await q('alter table public.payment_records enable trigger a_production_payment_record_hold');
  const data=await report();
  assert.equal(data.ledger.length,3);
  assert.equal(data.rows.find(row=>row.kind==='day').label,day+' · Manual receipts');
  assert.equal(data.ledger.find(row=>row.status==='reversed').net,0);
  assert.deepEqual(data.rows.filter(row=>row.kind==='book'),[
    {kind:'book',label:'Manual receipts',clients:1,currency:'CAD',incoming:560,refunds:80,voids:0,net:480}
  ]);
});

test('export requires an explicit people.export grant in addition to owner billing access',async()=>{
  await q("insert into public.staff_permission_catalog(permission_key,label,category) values('people.export','Export','Finance') on conflict do nothing");
  await q("insert into public.staff_permission_overrides(user_id,permission_key,allowed,updated_by) values($1,'people.export',false,$1)",[owner]);
  const csv = () => report(owner,day,day,'authenticated','export');
  await sale({amount:900});
  await assert.rejects(csv(),{code:'42501'});
  const visible=await report();
  assert.equal(visible.ledger[0].source,'Unrecorded');
  await q("update public.staff_permission_overrides set allowed=true where user_id=$1 and permission_key='people.export'",[owner]);
  assert.deepEqual(await csv(),visible);
  await assert.rejects(report(await user('admin'),day,day,'authenticated','export'),{code:'42501'});
});

test('roster preserves active, pending and paused plan states without arbitrary matches or exported names',async()=>{
  const roster=uid=>report(uid,day,day,'authenticated','roster');
  const member=await first(`insert into public.client_memberships(primary_contact_id,program_code,status,plan_code)
    values($1,'holistic-foundations','active','holistic_foundations_3_month') returning id`,[contact]);
  await q(`insert into public.membership_subscriptions(membership_id,contact_id,status)
    values($1,$2,'past_due')`,[member,contact]);
  const data=await roster(owner);
  assert.equal(data.length,1);
  assert.equal(data[0].name,'Synthetic');
  assert.match(data[0].plan,/3-Month/);
  assert.equal(data[0].payment,null);
  assert.deepEqual(data[0].subscriptions,[{name:null,status:'past_due'}]);
  assert.doesNotMatch(JSON.stringify(data),/@|_id|provider|merchant|reference|token/i);
  assert.doesNotMatch(JSON.stringify(await report()),/Synthetic/);
  for(const role of ['admin','coach',null])await assert.rejects(roster(await user(role)),{code:'42501'});
  for(const status of ['paused','pending','completed']){
    await q('update public.client_memberships set status=$2 where id=$1',[member,status]);
    const rows=await roster(owner);
    if(status==='completed')assert.equal(rows.length,0);
    else assert.equal(rows[0].membership,status);
  }
});

test('plan totals use the purchased plan, members are distinct and event dates stay separate',async()=>{
  await sale({amount:250});
  await sale({amount:600,at:'2026-11-03T00:00:00Z'});
  await q(`update private.payment_requests set product='program_plan',plan_code='holistic_foundations_3_month',
    plan_price_id=(select id from public.program_plan_prices where plan_code='holistic_foundations_3_month' and market_code='CA'),
    market_code='CA' where contact_id=$1`,[contact]);
  const {rows}=await report(owner,day,'2026-11-03');
  const plan=rows.find(row=>row.kind==='plan');
  assert.match(plan.label,/3-Month/);
  assert.equal(plan.clients,1);
  assert.equal(plan.net,850);
  assert.deepEqual(rows.filter(row=>row.kind==='day').map(r=>[r.label,r.net]),[[day+' · Online payments',250],['2026-11-03 · Online payments',600]]);
});
