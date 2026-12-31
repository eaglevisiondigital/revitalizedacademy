'use strict';
const assert = require('node:assert/strict');
const {test,before,after,beforeEach,afterEach} = require('node:test');
const {readFileSync} = require('node:fs');
const {randomUUID} = require('node:crypto');
const {Client} = require('pg');
if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE||'') ||
  process.env.PGDATABASE!==process.env.RVA_TEST_DATABASE ||
  !/^(127\.0\.0\.1|\/tmp\/rva-live-catalog-[A-Za-z0-9]+)$/.test(process.env.PGHOST||'')) {
  throw Error('Disposable local database required');
}
const db=new Client();
const q=(sql,params)=>db.query(sql,params);
const row=async(sql,params)=>(await q(sql,params)).rows[0];
const run=async(action,data={})=>(await row(['due','retry'].includes(action)
  ? 'select public.managed_cad_renewal_claim($1,$2) result'
  : 'select public.managed_cad_command($1,$2) result',[action,data])).result;
const script=name=>readFileSync('scripts/billing/'+name+'.sql','utf8');
before(()=>db.connect());
after(()=>db.end());
beforeEach(async()=>{
  await q('begin');
  await q("set local timezone='UTC'");
  await q("update private.payment_configuration set enabled=true,provider_mode='live',canadian_currency_verified=false");
  await q(script('nmi-receipt-outbox'));
  // The audited baseline predates this rule. No positive signature supplied.
  if(!(await row("select to_regprocedure('private.agreement_requirement_matches_price(public.program_agreement_requirements,uuid)') available")).available)
    await q("create function private.agreement_requirement_matches_price(public.program_agreement_requirements,uuid) returns boolean language sql as 'select false'");
  await q(script('managed-cad-collection').replace(/^BEGIN;$/m,'').replace(/^COMMIT;$/m,''));
  assert.equal((await row('select canadian_currency_verified from private.payment_configuration')).canadian_currency_verified,false);
  await q('update private.payment_configuration set canadian_currency_verified=true');
});
afterEach(()=>q('rollback'));
beforeEach(async()=>{
  await q(script('managed-cad-renewals').replace(/^BEGIN;$/m,'').replace(/^COMMIT;$/m,''));
});
test('empty by default, no worker grant, no direct application role access',async()=>{
  assert.equal(await run('due'),null);
  for(const role of ['anon','authenticated','service_role']) {
    const access=await row(`select has_function_privilege($1,'public.managed_cad_command(text,jsonb)','EXECUTE') rpc,
      has_function_privilege($1,'public.managed_cad_renewal_claim(text,jsonb)','EXECUTE') renewal,
      has_table_privilege($1,'private.managed_cad_permits','SELECT,INSERT,UPDATE') direct,
      has_function_privilege($1,'private.managed_cad_outcome(jsonb)','EXECUTE') internal`,[role]);
    assert.deepEqual(access,{rpc:role==='service_role',renewal:role==='service_role',direct:false,internal:false});
  }
});

async function refuses(action,data,pattern){
  await q('savepoint negative');
  await assert.rejects(run(action,data),pattern);
  await q('rollback to negative');
}
const staff={actor_id:randomUUID(),actor_email:'staff@example.invalid'};
const payer={actor_id:randomUUID(),actor_email:'payer@example.invalid'};
async function prepare([plan_code,amount_cents,months]){
  for(const who of [staff,payer])
    await q('insert into auth.users(id,email,email_confirmed_at) values ($1,$2,now())',[who.actor_id,who.actor_email]);
  await q("insert into public.staff_access(user_id,role,status,onboarding_status,contact_scope) values ($1,'owner','active','complete','all')",[staff.actor_id]);
  await q("update public.staff_access set onboarding_status='complete' where user_id=$1",[staff.actor_id]);
  for (const permission of ['finance.view', 'finance.manage', 'crm.view']) {
    await q("insert into public.staff_permission_catalog(permission_key,label,category) values($1,$1,'Finance') on conflict do nothing", [permission]);
    await q("insert into public.staff_role_permission_defaults(role,permission_key,allowed) values('owner',$1,true) on conflict(role,permission_key) do update set allowed=true", [permission]);
  }
  const {id:contact}=await row("update public.contacts set first_name='Local',country='CA',state='ON' where email=$1 returning id",[payer.actor_email]);
  const {id:membership_id}=await row("insert into public.client_memberships(primary_contact_id,program_code,currency) values ($1,'holistic-foundations','CAD') returning id",[contact]);
  const {id:template}=await row("insert into public.agreement_templates(agreement_key,name,version,content_text,content_hash) values('local-test','Template','1','Synthetic',repeat('b',64)) returning id");
  const {id:agreement_id}=await row("insert into public.client_agreements(contact_id,membership_id,agreement_template_id,agreement_key,template_version,content_hash) values($1,$2,$3,'local-test','1',repeat('b',64)) returning id",[contact,membership_id,template]);
  const identifiers={membership_id,agreement_id};
  await refuses('assign',{...staff,...identifiers},/no rows/);
  // A disposable fixture supplies ONLY the eligibility result. No one is signed.
  await q(`create or replace function private.managed_cad_terms(p_member uuid,p_agreement uuid)
     returns table(contact_id uuid,payer_id uuid,payer_email text,region text,plan_code text,cents int,months int)
     language sql stable security definer set search_path='' as $$
     select '${contact}'::uuid,'${payer.actor_id}'::uuid,'payer@example.invalid'::text,'ON'::text,
     '${plan_code}'::text,${amount_cents},${months} $$`);
  await refuses('assign',{...payer,...identifiers},/verified_sign_in_required/);
  const {schedule_id}=await run('assign',{...staff,...identifiers});
  return {schedule_id,plan_code,amount_cents,months,...payer,consent:true,saved_method_consent:true};
}
const permit=(args,cycle,action,decline=null)=>q(`insert into private.managed_cad_permits
  (schedule_id,cycle,action,cents,prior_decline,expires_at) values ($1,$2,$3,$4,$5,now()+interval '10 min')`,
  [args.schedule_id,cycle,action,args.amount_cents,decline]);
async function settle(claim,first=false){
  const a=claim.attempt;
  const event={reference:a.reference,currency:'CAD',provider_mode:'live',amount_cents:a.amount_cents,
    operation:'sale',status:'paid',provider_transaction_id:String(11233+claim.cycle),event_id:randomUUID()};
  const webhook=()=>q("select public.nmi_payment_command('webhook',$1)",[event]);
  const result={...event,query_verified:true,...claim.cycle===1?{vault_id:'local'}:{}};
  if(first) await webhook();
  await run('outcome',result);
  if(!first){
    assert.equal((await run('summary',{...payer,schedule_id:claim.schedule_id})).state,'processing');
    await webhook();
  }
  await webhook();
}
const plans=[
  ['holistic_foundations_monthly_99',9900,1],['holistic_foundations_3_month',26700,3],
  ['holistic_foundations_6_month',47400,6],['holistic_foundations_annual',82800,12],
];
for(const plan of plans) test(`schedule + decline + protected retry + cancel ${plan[1]}`,async()=>{
  const args=await prepare(plan);
  const {schedule_id}=args;
  const summary=()=>run('summary',{...payer,schedule_id});
  assert.equal((await run('summary',payer)).schedule_id,schedule_id);
  await refuses('summary',staff,/no rows/);
  await refuses('summary',{...staff,schedule_id},/verified_sign_in_required/);
  assert.equal((await summary()).can_start,false);
  await refuses('start',args,/nothing_due/);
  await permit(args,1,'start');
  assert.equal((await summary()).can_start,true);
  await refuses('start',{...args,saved_method_consent:false},/consent_required/);
  await refuses('start',{...args,consent:false},/consent_required/);
  await refuses('start',{...args,amount_cents:8900},/consent_required/);
  const start=await run('start',args);
  await refuses('start',args,/nothing_due/);
  await settle(start,args.months===3);
  assert.equal((await summary()).state,'active');
  assert.equal((await summary()).cycle,2);
  await permit(args,2,'due');
  assert.equal(await run('due'),null);
  await q("update private.managed_cad_schedules set anchor_at=now()-make_interval(months=>months)-interval '1 day', due_at=(now()-make_interval(months=>months)-interval '1 day')+make_interval(months=>months)");
  // Move the synthetic consent with its anchor when simulating elapsed calendar time.
  await refuses('due',{},/nothing_due/);
  await q("update private.managed_cad_schedules set consent_at=anchor_at,saved_method_consent_at=anchor_at");
  await run('pause',{...staff,schedule_id});
  assert.equal(await run('due'),null);
  await run('resume',{...staff,schedule_id});
  const renewal=await run('due');
  assert.equal(renewal.vault_id,'local');
  assert.equal(renewal.prior_decline,null);
  assert.ok(Date.parse(renewal.deadline)>Date.parse(renewal.due_at));
  assert.equal(await run('due'),null);
  const a=renewal.attempt;
  await run('outcome',{reference:a.reference,currency:'CAD',provider_mode:'live',amount_cents:a.amount_cents,status:'failed',failure_code:'nmi_200'});
  assert.equal((await summary()).state,'past_due');
  await permit(args,2,'retry',a.id);
  await refuses('retry',{...staff,schedule_id,prior_decline:randomUUID()},/nothing_due/);
  const retry=await run('retry',{...staff,schedule_id,prior_decline:a.id});
  assert.equal(retry.prior_decline,a.id);
  assert.equal(retry.attempt.payment_request_id,a.payment_request_id);
  assert.equal(retry.attempt.installment_id,a.installment_id);
  await refuses('retry',{...staff,schedule_id,prior_decline:a.id},/nothing_due/);
  await settle(retry,args.months===6);
  assert.equal((await summary()).cycle,3);
  assert.deepEqual(await row(`select (select count(*)::int from private.managed_cad_cycles where paid_attempt is not null) invoices,
    (select count(*)::int from private.nmi_payment_ledger where status='succeeded') postings,
     due_at=anchor_at+make_interval(months=>2*months) correct from private.managed_cad_schedules`),
    {invoices:2,postings:2,correct:true});
  if(script('nmi-receipt-outbox').includes('managed-cad:')){
    assert.deepEqual((await q('select kind from private.payment_receipt_outbox order by kind')).rows,
      [{kind:'membership'},{kind:'renewal'}]);
  }
  await run('cancel',{...payer,schedule_id});
  assert.equal((await summary()).state,'cancelled');
  await refuses('resume',{...staff,schedule_id},/payment_processing/);
});

test('renewal RPC refuses extra payloads and non-renewal actions',async()=>{
  await refuses('due',{amount_cents:9900},/invalid_action/);
  await refuses('retry',{...staff,amount_cents:9900},/invalid_action/);
  await assert.rejects(q("select public.managed_cad_renewal_claim('start','{}')"),/invalid_action/);
});

test('a missed cycle cannot create another invoice or consume a permit',async()=>{
  const args=await prepare(plans[0]);
  await permit(args,1,'start');
  await settle(await run('start',args));
  await permit(args,2,'due');
  await q("update private.managed_cad_schedules set anchor_at=now()-interval '3 months'");
  await q("update private.managed_cad_schedules set consent_at=anchor_at,saved_method_consent_at=anchor_at,due_at=anchor_at+interval '1 month'");
  await refuses('due',{},/nothing_due/);
  assert.deepEqual(await row(`select
    (select count(*)::int from private.managed_cad_cycles) invoices,
    (select count(*)::int from private.nmi_payment_attempts) attempts,
    (select count(*)::int from private.managed_cad_permits where attempt_id is not null) consumed`),
    {invoices:1,attempts:1,consumed:1});
});

test('late contradictory payment evidence blocks retry and preserves the original claim',async()=>{
  const args=await prepare(plans[0]);
  await permit(args,1,'start');
  await settle(await run('start',args));
  await permit(args,2,'due');
  await q("update private.managed_cad_schedules set anchor_at=now()-interval '35 days'");
  await q("update private.managed_cad_schedules set consent_at=anchor_at,saved_method_consent_at=anchor_at,due_at=anchor_at+interval '1 month'");
  const {attempt}=await run('due');
  await run('outcome',{reference:attempt.reference,currency:'CAD',provider_mode:'live',
    amount_cents:args.amount_cents,status:'failed',failure_code:'nmi_201'});
  await permit(args,2,'retry',attempt.id);
  await q(`insert into private.nmi_webhook_inbox
    (provider_mode,event_id,operation,outcome,reference,amount_cents,currency)
    values ('live',$1,'sale','paid',$2,$3,'CAD')`,[randomUUID(),attempt.reference,args.amount_cents]);
  await refuses('retry',{...staff,schedule_id:args.schedule_id,prior_decline:attempt.id},/nothing_due/);
  assert.equal((await row('select count(*)::int n from private.nmi_payment_attempts')).n,2);
  assert.equal((await row("select attempt_id from private.managed_cad_permits where action='retry'")).attempt_id,null);
});

test('a signed event alone or ambiguous outcome never advances or grants a retry',async()=>{
  const args=await prepare(plans[0]);
  await permit(args,1,'start');
  const start=await run('start',args);
  const a=start.attempt;
  const event={reference:a.reference,currency:'CAD',provider_mode:'live',amount_cents:a.amount_cents,
    operation:'sale',status:'paid',provider_transaction_id:'33333',event_id:randomUUID()};
  await q("select public.nmi_payment_command('webhook',$1)",[event]);
  await refuses('outcome',{...event,vault_id:'fixture',query_verified:false},/transaction_mismatch/);
  assert.equal((await run('summary',args)).state,'processing');
  await run('outcome',{...event,status:'review',provider_transaction_id:null});
  assert.equal((await run('summary',args)).state,'review');
  assert.equal(await run('due'),null);
  await refuses('retry',{...staff,schedule_id:args.schedule_id,prior_decline:a.id},/nothing_due/);
});

test('expired or mismatched permission cannot claim a payment',async()=>{
  const args=await prepare(plans[1]);
  await q('savepoint mismatch');
  await assert.rejects(permit({...args,amount_cents:9900},1,'start'),{code:'23503'});
  await q('rollback to mismatch');
  await refuses('start',args,/nothing_due/);
  await permit(args,1,'start');
  await q(`update private.managed_cad_permits set approved_at=now()-interval '12 minutes',
    expires_at=now()-interval '1 minute'`);
  await refuses('start',args,/nothing_due/);
  assert.equal((await row('select count(*)::int n from private.nmi_payment_attempts')).n,0);
});

for(const plan of plans) test('pending assignment without collection, CAD '+plan[1],async()=>{
  await q('update private.payment_configuration set canadian_currency_verified=false');
  const args=await prepare(plan);
  const {schedule_id}=args;
  const ids=await row('select membership_id,agreement_id from private.managed_cad_schedules where id=$1',[schedule_id]);
  const retry=await run('assign',{...staff,...ids});
  assert.equal(retry.schedule_id,schedule_id);
  assert.equal(retry.state,'pending');
  assert.equal(retry.amount_cents,plan[1]);
  assert.equal(retry.months,plan[2]);
  await refuses('assign',{...staff,...ids,agreement_id:randomUUID()},/subscription_managed/);
  await q('savepoint wrong_price');
  const wrong=plan[1]===9900?26700:9900;
  await assert.rejects(permit({...args,amount_cents:wrong},1,'start'),{code:'23503'});
  await q('rollback to wrong_price');
  await assert.rejects(q(`insert into private.managed_cad_cycles
    (schedule_id,cycle,request_id,due_at,invoice_cents) values ($1,1,gen_random_uuid(),now(),$2)`,
    [schedule_id,wrong]),{code:'23503'});
  await q('rollback to wrong_price');
  await permit(args,1,'start');
  assert.equal((await run('summary',payer)).can_start,false);
  for(const action of ['start','due','retry','resume'])await refuses(action,args,/payments_unavailable/);
  assert.deepEqual(await row(`select (select count(*)::int from private.managed_cad_schedules) schedules,
    (select count(*)::int from private.managed_cad_cycles) invoices,
    (select count(*)::int from private.nmi_payment_attempts) attempts,
    consent_at is null and saved_method_consent_at is null and original_id is null and vault_id is null
      and due_at is null and state='pending' untouched from private.managed_cad_schedules`),
    {schedules:1,invoices:0,attempts:0,untouched:true});
  assert.equal((await run('cancel',{...payer,schedule_id})).state,'cancelled');
  await refuses('assign',{...staff,...ids},/subscription_managed/);
});
