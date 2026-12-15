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
async function report(uid=owner,from=day,through=day,role='authenticated'){
  await q('savepoint actor');
  try{
    await q('set local role '+role);
    await q("select set_config('request.jwt.claim.sub',$1,true)", [uid]);
    return await first('select public.owner_billing_report($1,$2)',[from,through]);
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
  assert.equal(await first("select has_function_privilege('anon','private.owner_billing_report(date,date)','execute')"),false);
});

test('rejects empty, unbounded, reversed and oversized dates',async()=>{
  for(const dates of [[null,day],[day,null],[day,'infinity'],['2026-12-31',day],['2024-01-01','2025-01-01']]){
    await assert.rejects(report(owner,...dates),{code:'22023'});
  }
  assert.deepEqual((await report(owner,'2024-01-01','2024-12-31')).rows,[]);
});

test('UTC window, immutable source categories, currencies, reversals and exclusions reconcile',async()=>{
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
    {kind:'total',label:'Online payments',currency:'CAD',incoming:2129,refunds:600,voids:1250,net:279},
    {kind:'total',label:'Online payments',currency:'USD',incoming:250,refunds:0,voids:0,net:250},
  ]);
  assert.equal(rows.find(row=>row.label==='Unrecorded').net,250);
  assert.equal(rows.find(row=>row.label==='Unclassified').net,879);
  assert.equal(rows.find(row=>row.label==='Invoice').net,879);
  assert.equal(rows.find(row=>row.label==='Facebook').net,-600);
  for(const total of rows.filter(row=>row.kind==='total')){
    for(const kind of ['source','channel']){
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
  assert.deepEqual((await report()).rows,[
    {kind:'manual',label:'Manual receipts',currency:'CAD',incoming:560,refunds:80,voids:0,net:480}
  ]);
});
