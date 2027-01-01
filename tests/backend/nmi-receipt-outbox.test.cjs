'use strict';
// Run with node scripts/test-payment-database.cjs tests/backend/nmi-receipt-outbox.test.cjs
const assert = require('node:assert/strict');
const {randomUUID, createHash} = require('node:crypto');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const {test, before, after, beforeEach, afterEach} = require('node:test');
const {Client} = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE ||
    !/^(127\.0\.0\.1|\/tmp\/rva-live-catalog-[A-Za-z0-9]+)$/.test(process.env.PGHOST || '')) {
  throw new Error('Disposable local database required');
}

const db = new Client();
const q = (text, values) => db.query(text, values);
const first = async (text, values) => (await q(text, values)).rows[0];
const sql = readFileSync(resolve(__dirname, '../../scripts/billing/nmi-receipt-outbox.sql'), 'utf8');
const hash = value => createHash('sha256').update(value).digest('hex');
const jobs = async () => (await q('select * from private.payment_receipt_outbox')).rows;
const command = async (action, data = {}) =>
  (await first('select public.nmi_payment_command($1,$2) result', [action, data])).result;
const dispatch = async (action='claim',data={}) =>
  (await first('select public.nmi_receipt_command($1,$2) result', [action,data])).result;
const install = () => q(sql);
const email = 'recipient@example.invalid';

before(() => db.connect());
after(() => db.end());
beforeEach(async () => {
  await q('begin');
  await q("update private.payment_configuration set enabled=true, provider_mode='live',canadian_currency_verified=false");
});
afterEach(() => q('rollback'));

async function sale(mode='live', address=email) {
  const token_hash=hash(randomUUID());
  const {id}=await first("insert into public.contacts(first_name,last_name,email,country,state) values('Local','Receipt',$1,'CA','ON') returning id",[address]);
  const request=await first(`insert into private.payment_requests
    (contact_id,token_hash,nonce,product,description,payer_name,payer_email,country,currency,merchant_route,
     provider_mode,plan,total_cents,expires_at)
    values ($1,$2,gen_random_uuid(),'coaching','Request','Example',$3,'CA','CAD','CA_NMI',$4,'one_time',9900,now()+interval '1 day')
    returning id`,[id,token_hash,address,mode]);
  await q("insert into private.payment_installments(request_id,number,amount_cents,due_at) values ($1,1,9900,now())",[request.id]);
  return (await first("select public.nmi_checkout_command('claim',$1) result",
    [{token_hash,provider_mode:mode,consent_version:'payments-v1'}])).result.attempt;
}
function event(a, operation='sale', transaction='1234') {
  return {event_id:randomUUID(),reference:a.reference,amount_cents:a.amount_cents,currency:a.currency,
    provider_mode:a.provider_mode,provider_transaction_id:transaction,operation,
    status:{sale:'paid',refund:'refunded',void:'voided'}[operation]};
}
async function reverse(a, purpose) {
  return first(`select * from private.nmi_claim_attempt($1,$2,$3,null,$4,$5,$6,$7,$8)`,
    [a.contact_id,a.payment_request_id,a.installment_id,purpose,a.provider_mode,a.currency,a.amount_cents,a.id]);
}

test('reject nonproduction origin before any change', async () => {
  await q("update public.app_runtime_config set active=false where config_key='client_onboarding'");
  await assert.rejects(install(), /Verify the project owner/);
});
test('private registry starts empty and has no exposed commands or table access', async () => {
  await install();
  for (const role of ['anon','authenticated','service_role']) {
    const row=await first(`select has_function_privilege($1,'private.register_nmi_receipt_claim()','execute') register,
      has_function_privilege($1,'private.enqueue_nmi_receipt()','execute') enqueue,
      has_table_privilege($1,'private.nmi_receipt_claims','select,insert,update,delete') direct`,[role]);
    assert.deepEqual(row, {register:false,enqueue:false,direct:false});
  }
  assert.equal((await jobs()).length,0);
});
test('no historical claims, including delayed sync, newly matched events and later reversals', async () => {
  const oldAttempt=await sale();
  await install();
  assert.equal((await command('webhook',event(oldAttempt))).matched,true);
  const reversal=await reverse(oldAttempt,'void');
  await command('webhook',event(reversal,'void'));
  assert.equal((await jobs()).length,0);
});
test('synchronous success alone never queues a receipt, linked webhook queues exactly once on replay', async () => {
  await install();
  const a=await sale(), e=event(a);
  await command('outcome',e);
  assert.equal((await jobs()).length,0);
  assert.equal((await command('webhook',e)).matched,true);
  await command('webhook',e);
  await command('webhook',event(a));
  const rows=await jobs();
  assert.equal(rows.length,1);
  assert.equal(rows[0].kind,'receipt');
  assert.equal(rows[0].nmi_attempt_id,a.id);
  assert.equal(rows[0].amount_cents,9900);
  const job=await dispatch();
  assert.equal(job.id,rows[0].id);
  assert.equal(job.request.payer_email,email);
  assert.equal(job.nmi_binding_sha256,hash([a.id,a.payment_request_id,a.contact_id,email,'CAD',9900,'receipt'].join('\n')));
  assert.equal(await dispatch(),null);
  await dispatch('sent',{id:job.id,lease:job.lease,dispatch_id:'offline-accepted'});
  await command('webhook',event(a));
  assert.equal(await dispatch(),null);
});
for (const operation of ['refund','void']) {
  test('webhook-first sale plus matching '+operation+' issue separate notices once',async () => {
    await install();
    const a=await sale();
    await command('webhook',event(a));
    await command('outcome',event(a));
    const reversal=await reverse(a,operation);
    const e={...event(reversal,operation,operation==='void'?'1234':'5678'),reference:a.reference};
    assert.equal((await command('webhook',e)).matched,true);
    await command('webhook',{...e,event_id:randomUUID()});
    assert.deepEqual((await jobs()).map(j=>j.kind).sort(),['receipt',operation]);
    assert.equal((await first('select sum(signed_amount_cents)::int total from private.nmi_payment_ledger')).total,0);
  });
}
test('no consent, changed recipient, unmatched reference and missing configuration fail closed', async () => {
  await install();
  const a=await sale();
  await q('update private.payment_requests set consent_at=null where id=$1',[a.payment_request_id]);
  await command('webhook',event(a));
  const b=await sale('live','second@example.invalid');
  await q("update private.payment_requests set payer_email='changed@example.invalid' where id=$1",[b.payment_request_id]);
  await command('webhook',event(b,'sale','2234'));
  const c=await sale('live','third@example.invalid');
  await command('outcome',event(c,'sale','3234'));
  await command('webhook',{...event(c,'sale','3234'),reference:randomUUID()});
  await q('update private.payment_configuration set enabled=false');
  await command('webhook',event(c,'sale','3234'));
  assert.deepEqual(await jobs(),[]);
});
test('no sandbox, failure, review or gift dispatch through the live worker', async () => {
  await install();
  for (const [index,status] of ['failed','review'].entries()) {
    const a=await sale('live',status+'@example.invalid');
    await command('webhook',{...event(a,'sale','923'+index),status});
  }
  const gift=await sale('live','gift@example.invalid');
  gift.reference='gift-'+randomUUID();
  await q('update private.nmi_payment_attempts set reference=$1 where id=$2',[gift.reference,gift.id]);
  await command('webhook',event(gift));
  await command('webhook',event(await reverse(gift,'void'),'void'));
  await q("update private.payment_configuration set provider_mode='sandbox'");
  const sandbox=await sale('sandbox');
  await command('webhook',event(sandbox));
  assert.deepEqual(await jobs(),[]);
});

function localTransport(a) {
  // Only this local disposable PostgreSQL connection and a fake HTTP transport.
  const {nmiWebhook}=require('../../netlify/functions/_shared/nmi-webhook.mjs');
  const entry=require('../../netlify/functions/payment-worker.mts');
  assert.equal(entry.config.schedule,'* * * * *');
  const {createHmac}=require('node:crypto');
  const origin='https://revitalizedacademy.com', url='https://voalfpxiyznnqfcqcymd.supabase.co';
  const invocation={site:{id:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06'},deploy:{context:'production',published:true}};
  const fixture={RVA_PAYMENTS_ORIGIN:origin,RVA_PAYMENTS_SUPABASE_URL:url,
    RVA_PAYMENTS_MODE:'live',RVA_PAYMENTS_ENABLED:'true',RVA_PAYMENT_GATEWAY:'nmi',
    RVA_NMI_LIVE_WEBHOOK_SIGNING_KEY:randomUUID(),RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY:randomUUID(),
    RESEND_API_KEY:'fixture',REVITALIZED_EMAIL_FROM:'billing@example.invalid'};
  const env={get:k=>fixture[k]}, letters=[];
  async function fetcher(path,init) {
    const body=JSON.parse(init.body);
    if (path==='https://api.resend.com/emails') {
      letters.push({body,key:init.headers['Idempotency-Key']});
      return Response.json({id:'fixture'});
    }
    const handler=path===url+'/rest/v1/rpc/nmi_payment_command'?command:
      path===url+'/rest/v1/rpc/nmi_receipt_command'?dispatch:null;
    assert(handler,'No remote calls allowed');
    await q('set local role service_role');
    try { return Response.json(await handler(body.p_action,body.p_data)); }
    finally { await q('reset role'); }
  }
  const webhook=nmiWebhook(env,{fetcher});
  const worker=async()=>{
    const originalFetch=globalThis.fetch,originalEnv=globalThis.Netlify;
    globalThis.fetch=fetcher;
    globalThis.Netlify={env};
    try {
      const res=await entry.default(new Request(origin,{method:'POST'}),invocation);
      assert.equal(res.status,200);
      return res.json();
    } finally {
      globalThis.fetch=originalFetch;
      if(originalEnv===undefined) delete globalThis.Netlify;
      else globalThis.Netlify=originalEnv;
    }
  };
  const body=JSON.stringify({event_type:'transaction.sale.success',event_id:randomUUID(),
    event_body:{transaction_id:'1234',order_id:a.reference,transaction_type:'cc',currency:a.currency,
      features:{is_test_mode:false},action:{amount:(a.amount_cents/100).toFixed(2),action_type:'sale',response_code:'100'}}});
  const signature=createHmac('sha256',fixture.RVA_NMI_LIVE_WEBHOOK_SIGNING_KEY).update('nonce.'+body).digest('hex');
  const notify=s=>webhook(new Request(origin+'/api/payments/nmi-webhook',{method:'POST',body,
    headers:{'webhook-signature':'t=nonce,s='+s}}));
  return {worker,notify,letters,signature};
}

test('local signed event through deployed receiver code, PG ledger, branded worker and duplicate suppression',async () => {
  await install();
  const a=await sale();
  const {worker,notify,letters,signature}=localTransport(a);
  assert.equal((await notify('0'.repeat(64))).status,401);
  assert.equal((await jobs()).length,0);
  assert.equal((await notify(signature)).status,200);
  const [job]=await jobs();
  assert.equal((await worker()).processed,1);
  assert.equal((await notify(signature)).status,200);
  assert.equal((await worker()).processed,0);
  assert.equal(letters.length,1);
  assert.equal(letters[0].key,'rva-payment-receipt-'+job.id);
  assert.deepEqual(letters[0].body.to,[email]);
  assert.match(letters[0].body.html,/ReVitalized Academy/);
  assert(letters[0].body.html.includes('CA$99.00'));
  assert((await jobs())[0].sent_at);
  assert.equal((await jobs())[0].nmi_dispatch_id,'fixture');
});

test('short-lived claims are private, exclusive and never release stale or contradictory evidence',async()=>{
  await install();
  for(const role of ['anon','authenticated','service_role']){
    const row=await first(`select
      has_function_privilege($1,'public.nmi_receipt_command(text,jsonb)','execute') as command,
      has_function_privilege($1,'private.nmi_receipt_context(uuid,text)','execute') as detail`,[role]);
    assert.deepEqual(row,{command:role==='service_role',detail:false});
  }
  const a=await sale();
  await command('webhook',event(a));
  for(const mismatch of [
    "update private.payment_requests set payer_email='other@example.invalid'",
    "update public.contacts set email='other@example.invalid'",
    "update private.payment_requests set consent_version=null",
    "update private.nmi_webhook_inbox set outcome='review'",
    "update private.nmi_payment_ledger set status='failed'",
    "update private.payment_receipt_outbox set created_at=now()-interval '24 hours'",
    "update private.payment_receipt_outbox set amount_cents=1",
    "update private.payment_receipt_outbox set kind='refund'",
    "update private.payment_receipt_outbox set attempts=5,claimed_at=now(),nmi_lease_id=gen_random_uuid()",
    "update private.payment_receipt_outbox set cancelled_at=now()",
  ]){
    await q('savepoint hold');
    await q(mismatch);
    assert.equal(await dispatch(),null,mismatch);
    await q('rollback to hold');
  }
  await q('savepoint old_worker');
  await assert.rejects(q("select public.payment_service_command('receipts_claim','{}')"),/nmi_receipt_fields/);
  await q('rollback to old_worker');
  const job=await dispatch();
  assert(!JSON.stringify(job).includes('token_hash'));
  assert(!JSON.stringify(job).includes('provider_transaction_id'));
  assert(!JSON.stringify(job).includes('vault_id'));
  assert.equal(await dispatch(),null);
  await q("update private.payment_receipt_outbox set claimed_at=now()-interval '6 minutes'");
  const retry=await dispatch();
  assert.equal(retry.id,job.id);
  assert.notEqual(retry.lease,job.lease);
  await q('savepoint stale');
  await assert.rejects(dispatch('sent',{id:job.id,lease:job.lease,dispatch_id:'stale'}),/receipt_claim_lost/);
  await q('rollback to stale');
  await assert.rejects(dispatch('sent',{id:job.id,lease:retry.lease}),/invalid_dispatch_id/);
  await q('rollback to stale');
  await dispatch('sent',{id:job.id,lease:retry.lease,dispatch_id:'accepted'});
  assert.equal(await dispatch(),null);
  assert.equal((await jobs())[0].nmi_dispatch_id,'accepted');
});

test('invoice receipt requires the issued invoice and its full matching ledger entry',async()=>{
  await install();
  const a=await sale();
  const actor=randomUUID();
  await q("insert into auth.users(id,email) values($1,'staff@example.invalid')",[actor]);
  await q("update private.payment_requests set product='custom' where id=$1",[a.payment_request_id]);
  await q(`insert into private.payment_invoices(contact_id,created_by,nonce,description,total_cents,country,currency,payment_request_id,sent_at)
    values ($1,$2,gen_random_uuid(),'Private line item',9900,'CA','CAD',$3,now())`,[a.contact_id,actor,a.payment_request_id]);
  await command('webhook',event(a));
  for(const mismatch of ["update private.payment_invoices set total_cents=9901",
    "update private.payment_invoices set sent_at=null","update private.payment_requests set total_cents=9901"]){
    await q('savepoint hold');
    await q(mismatch);
    assert.equal(await dispatch(),null);
    await q('rollback to hold');
  }
  assert.equal((await dispatch()).kind,'invoice_paid');
});

test('ordinary managed first and later cycle references classify without a duplicate renewal sender',async()=>{
  await install();
  await q('create table private.managed_cad_cycles(schedule_id uuid,cycle int,request_id uuid,paid_attempt uuid)');
  await q('create table private.managed_cad_permits(schedule_id uuid,cycle int,attempt_id uuid,query_transaction text)');
  for (const [index,kind] of ['membership','renewal'].entries()){
    const a=await sale('live','managed'+index+'@example.invalid');
    const schedule=randomUUID();
    const ref='managed-cad:'+schedule+':'+(index+1);
    await q('update private.payment_requests set internal_reference=$1 where id=$2',[ref,a.payment_request_id]);
    await command('webhook',event(a,'sale','872'+index));
    assert.equal(await dispatch(),null);
    await q('insert into private.managed_cad_cycles values($1,$2,$3,null)',[schedule,index+1,a.payment_request_id]);
    await q('insert into private.managed_cad_permits values($1,$2,$3,$4)',[schedule,index+1,a.id,'wrong']);
    await q('update private.managed_cad_cycles set paid_attempt=$1 where schedule_id=$2',[a.id,schedule]);
    assert.equal(await dispatch(),null);
    await q('update private.managed_cad_permits set query_transaction=$1 where attempt_id=$2',['872'+index,a.id]);
    const claim=await dispatch();
    assert.equal(claim.kind,kind);
    await dispatch('sent',{id:claim.id,lease:claim.lease,dispatch_id:'managed-'+index});
    assert.equal(await dispatch(),null);
  }
});

for(const operation of ['refund','void']){
  test(operation+' only claims the verified reversal, suppressing a stale positive notice',async()=>{
    await install();
    const a=await sale();
    await command('webhook',event(a));
    const b=await reverse(a,operation);
    assert.equal(await dispatch(),null);
    const notice={...event(b,operation,operation==='refund'?'7744':'1234'),reference:a.reference};
    await command('outcome',{...notice,reference:b.reference});
    assert.equal(await dispatch(),null);
    await command('webhook',notice);
    const job=await dispatch();
    assert.equal(job.kind,operation);
    assert.equal(job.amount_cents,9900);
    assert.equal(job.request.payer_email,email);
    assert.equal(job.nmi_attempt_id,b.id);
    await dispatch('sent',{id:job.id,lease:job.lease,dispatch_id:'accepted'});
    await command('webhook',{...notice,event_id:randomUUID()});
    assert.equal(await dispatch(),null);
  });
}

test('synthetic enrollment ledger fixtures bind all four CAD tiers to the exact payment, rejecting a different rate',async()=>{
  await install();
  // Start at a payment request fixture. This exercises receipt projection,
  // independently of issuing contracts or obtaining real payer consent.
  const tiers=[['holistic_foundations_monthly_99',9900],['holistic_foundations_3_month',26700],
    ['holistic_foundations_6_month',47400],['holistic_foundations_annual',82800]];
  for(const [index,[code,cents]] of [...tiers,['holistic_foundations_monthly_99',9800]].entries()){
    const email='enrollment'+index+'@example.invalid';
    const contact=await first("insert into public.contacts(first_name,last_name,email,country,state) values('Local','Enrollment',$1,'CA','ON') returning id",[email]);
    await q(`insert into public.program_product_plans(plan_code,program_code,display_name,billing_cadence,minimum_commitment_months,
      minimum_contract_amount_cents,post_commitment_behavior,active)
      values ($1,'holistic-foundations',$1,'monthly',3,29700,'continues_month_to_month',true)
      on conflict(plan_code) do nothing`,[code]);
    const price=await first(`insert into public.program_plan_prices(plan_code,market_code,country_code,currency,amount_cents,merchant_route,checkout_state)
      select $1,'CA','CA','CAD',$2,route_key,'live_ready' from public.payment_merchant_routes where market_code='CA'
      on conflict(plan_code,market_code,currency) do update set amount_cents=excluded.amount_cents returning id`,[code,cents]);
    const request=await first(`insert into private.payment_requests
      (contact_id,token_hash,nonce,product,plan_code,plan_price_id,market_code,description,payer_name,payer_email,country,currency,
       merchant_route,provider_mode,plan,total_cents,consent_at,consent_version)
      values($1,$2,gen_random_uuid(),'program_plan',$3,$4,'CA','Local enrollment','Local',$5,'CA','CAD','CA_NMI',
       'live','one_time',$6,now(),'payments-v1') returning id`,[contact.id,hash(randomUUID()),code,price.id,email,cents]);
    const installment=await first(`insert into private.payment_installments(request_id,number,amount_cents,due_at)
      values ($1,1,$2,now()) returning id`,[request.id,cents]);
    const a=await first(`select * from private.nmi_claim_attempt($1,$2,$3,null,'sale','live','CAD',$4)`,
      [contact.id,request.id,installment.id,cents]);
    await command('webhook',event(a,'sale','993'+index));
    const job=await dispatch();
    if(index===tiers.length){assert.equal(job,null);continue;}
    assert.equal(job.kind,'enrollment');
    assert.equal(job.amount_cents,cents);
    assert.equal(job.request.payer_email,email);
    await dispatch('sent',{id:job.id,lease:job.lease,dispatch_id:'enrollment-'+index});
  }
  assert.equal((await jobs()).length,4);
});

test('managed receipt waits for the separate reconciliation schema without blocking an unrelated sale',async()=>{
  await install();
  const a=await sale();
  await q('update private.payment_requests set internal_reference=$1 where id=$2',['managed-cad:'+randomUUID()+':1',a.payment_request_id]);
  await command('webhook',event(a));
  assert.equal(await dispatch(),null);
  assert.equal((await jobs())[0].attempts,0);
  const b=await sale('live','another@example.invalid');
  await command('webhook',event(b,'sale','7777'));
  assert.equal((await dispatch()).nmi_attempt_id,b.id);
});

test('external installment only passes current signed terms and matching due snapshot',async()=>{
  await install();
  const activation={market_code:'CA',currency:'CAD',agreement_status:'signed',agreement_signed_at:'2026-12-01T00:00:00Z',
    payment_completion_method:'external_deposit',payment_status:'paid',access_status:'active',
    plan_code:'holistic_foundations_monthly_99',amount_cents:9900,minimum_contract_amount_cents:29700};
  const terms={supersession:true,threshold_met:true,paid_cents:9900,due_today_cents:9900,balance_cents:19800,total_cents:29700};
  const allow=async (a={},t={},cents=9900)=>(await first(`select private.receipt_installment_terms(
    jsonb_populate_record(null::public.journey_enrollment_activations,$1),$2,9900,9900,$3) ok`,
    [{...activation,...a},{...terms,...t},cents])).ok;
  assert.equal(await allow(),true);
  for(const a of [{amount_cents:8900},{agreement_status:'pending'},{agreement_signed_at:null},{access_status:'pending'}])
    assert.equal(await allow(a),false);
  for(const t of [{threshold_met:false},{due_today_cents:8900},{balance_cents:200},{paid_cents:0}])
    assert.equal(await allow({},t),false);
  for(const amount of [0,8900,9901])assert.equal(await allow({},{},amount),false);
});

// The schema-only restore omits the current recurring offers. Supply those
// exact rows, an isolated route check and a synthetic request with or without
// a staff invoice. Keep signing, activation, ledger, webhook and dispatch intact.
async function enrollmentFixture(code,cents,months,{market='CA',invoiced=true}={}){
  const currency=market==='CA'?'CAD':'USD';
  const staff=randomUUID(), member=randomUUID(), address=member+'@example.invalid';
  const minimum=months===1?29700:cents;
  await q(`INSERT INTO journey_definitions(journey_key,name,audience)
      VALUES ('direct_membership','TEST membership','client') ON CONFLICT DO NOTHING;
    INSERT INTO journey_step_definitions(journey_key,step_key,step_order,name,step_type,required)
      VALUES ('direct_membership','application_capture',1,'Contact','form',true),
        ('direct_membership','payment_agreement',2,'Agreement','form',true) ON CONFLICT DO NOTHING;
    INSERT INTO staff_permission_catalog(permission_key,label,category)
      SELECT k,k,'Finance' FROM unnest(ARRAY['finance.manage','finance.view','crm.view']) k ON CONFLICT DO NOTHING;
    INSERT INTO staff_role_permission_defaults(role,permission_key,allowed)
      SELECT 'owner',k,true FROM unnest(ARRAY['finance.manage','finance.view','crm.view']) k
      ON CONFLICT(role,permission_key) DO UPDATE SET allowed=true;
    UPDATE app_runtime_config SET config_value='{"status":"released"}' WHERE config_key='production_client_agreement_publication';
    ALTER TABLE private.payment_requests DROP CONSTRAINT payment_requests_market_route;
    ALTER TABLE private.payment_requests ADD CONSTRAINT receipt_fixture_check CHECK(
      activation_id IS NOT NULL AND plan_price_id IS NOT NULL
      AND (market_code,country,currency) IN (('CA','CA','CAD'),('US','US','USD'))
      AND product='program_plan' AND plan='monthly' AND (plan_code,total_cents) IN
      (('holistic_foundations_monthly_99',9900),('holistic_foundations_3_month',26700),
       ('holistic_foundations_6_month',47400),('holistic_foundations_annual',82800)));
  `);
  await q('insert into auth.users(id,email,email_confirmed_at) values ($1,$2,now()),($3,$4,now())',
    [staff,staff+'@example.invalid',member,address]);
  await q(`insert into staff_access(user_id,role,status,onboarding_status,contact_scope)
    values ($1,'owner','active','complete','all')`,[staff]);
  await q("update staff_access set onboarding_status='complete' where user_id=$1",[staff]);
  const {id:contact}=await first(`update contacts set first_name='Fixture',last_name='Adult',
    country=$2,state=$3,record_kind='crm' where email=$1 returning id`,[address,market,market==='CA'?'ON':'NY']);
  await q(`insert into public.program_product_plans(plan_code,program_code,display_name,billing_cadence,
    minimum_commitment_months,minimum_contract_amount_cents,post_commitment_behavior,active)
    values ($1,'holistic-foundations',$1,'monthly',$2,$3,'continues_month_to_month',true)
    on conflict(plan_code) do nothing`,[code,Math.max(3,months),minimum]);
  const {id:price}=await first(`insert into program_plan_prices(plan_code,market_code,country_code,currency,
      amount_cents,merchant_route,checkout_state,metadata)
    select $1,market_code,country_code,currency,$2,route_key,'live_ready',$3
      from payment_merchant_routes where market_code=$4
    on conflict (plan_code,market_code,currency) do update set amount_cents=excluded.amount_cents,
      checkout_state=excluded.checkout_state,metadata=excluded.metadata returning id`,
    [code,cents,{nmi_billing_interval_months:months},market]);
  const {id:template}=await first(`insert into agreement_templates
    (agreement_key,name,version,content_text,content_hash,audience,document_type,status,merge_schema,published_at)
    values($1,'TEST agreement','local','TEST ONLY {{client_name}}','computed','client','client_contract',
      'published','{"required":["client_name","billing_interval_months"]}',now()) returning id`,[randomUUID()]);
  await q(`insert into program_agreement_requirements(program_code,plan_code,billing_choice,currency,
      agreement_template_id,required,active) values('holistic-foundations',$1,'monthly',$3,$2,true,true)`,[code,template,currency]);
  const actor=uid=>q("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.role',$2,true)",
    [uid||'',uid?'authenticated':'']);
  await actor(staff);
  const {state}=await first('select public.save_production_client_plan_intent($1,$2) state',[contact,code]);
  await q('update client_access set user_id=$1,needs_onboarding_claim=false where contact_id=$2',[member,contact]);
  const {id:agreement}=await first('select public.prepare_client_contract($1,$2,$3,true) id',
    [contact,template,{client_name:'Fixture Adult',billing_interval_months:months}]);
  await actor(member);
  await q(`select public.sign_client_agreement_atomic(id,$2,rendered_content_hash) from client_agreements where id=$1`,
    [agreement,JSON.stringify([{signer_role:'primary_client',signer_name:'Fixture Adult'}])]);
  assert.equal((await first('select public.member_paid_access_allowed() as enabled')).enabled,false);
  await actor(null);
  const {id:request}=await first(`insert into private.payment_requests
    (contact_id,activation_id,created_by,token_hash,nonce,product,plan_code,plan_price_id,market_code,description,payer_name,
      payer_email,country,currency,merchant_route,provider_mode,plan,total_cents,consent_at,consent_version,
      minimum_commitment_months,minimum_contract_amount_cents,post_commitment_behavior,internal_reference)
    select $1,$2,$3,$4,gen_random_uuid(),'program_plan',$5,id,market_code,'TEST ONLY','Fixture Adult',$6,
      country_code,currency,market_code||'_NMI','live','monthly',amount_cents,now(),'payments-v1',$7,$8,'continues_month_to_month',$10
      from program_plan_prices where id=$9 returning id`,
    [contact,state.activation_id,invoiced?staff:member,hash(randomUUID()),code,address,Math.max(3,months),minimum,price,
      invoiced?null:'foundations-self-service-v1']);
  if(invoiced) await q(`insert into private.payment_invoices(contact_id,created_by,nonce,description,total_cents,country,currency,payment_request_id,sent_at)
    values($1,$2,gen_random_uuid(),'TEST ONLY',$3,'CA','CAD',$4,now())`,[contact,staff,cents,request]);
  const attempt=async number=>{
    const {id}=await first(`insert into private.payment_installments(request_id,number,amount_cents,due_at)
      values ($1,$2,$3,now()) returning id`,[request,number,cents]);
    return first(`select * from private.nmi_claim_attempt($1,$2,$3,null,'sale','live',$5,$4)`,
      [contact,request,id,cents,currency]);
  };
  return {attempt,member,address,actor,request};
}

const offers=[
  ['holistic_foundations_monthly_99',9900,1],['holistic_foundations_3_month',26700,3],
  ['holistic_foundations_6_month',47400,6],['holistic_foundations_annual',82800,12]
];

for (const [code,cents,months] of offers) test('signed '+code+' staff invoice queues one paid receipt and a separate renewal',async()=>{
  await install();
  const {attempt,member,address,actor}=await enrollmentFixture(code,cents,months);
  const a=await attempt(1);
  const e=event(a);
  await command('outcome',e);
  assert.equal((await jobs()).length,0);
  await actor(member);
  assert.equal((await first('select public.member_paid_access_allowed() as enabled')).enabled,true);
  await actor(null);
  assert.equal((await first(`select count(*)::int as welcome from notification_delivery_jobs d
    join member_notifications n on n.id=d.notification_id where d.user_id=$1 and n.notification_type='account_active'
    and d.channel='email' and d.status='queued' and d.recipient=$2 and d.sent_at is null`,[member,address])).welcome,1);
  const {worker,notify,letters,signature}=localTransport(a);
  assert.equal((await notify(signature)).status,200);
  assert.equal((await notify(signature)).status,200);
  assert.equal((await jobs()).length,1);
  for(const drift of ['update private.payment_invoices set sent_at=null','update private.payment_invoices set total_cents=1']){
    await q('savepoint drift');
    await q(drift);
    assert.equal(await dispatch(),null);
    await q('rollback to drift');
  }
  const [job]=await jobs();
  assert.equal(job.kind,'invoice_paid');
  assert.equal(job.amount_cents,cents);
  assert.equal(job.sent_at,null);
  assert.equal((await worker()).processed,1);
  assert.equal((await worker()).processed,0);
  assert.equal(letters.length,1);
  assert.deepEqual(letters[0].body.to,[address]);
  assert.ok(letters[0].body.html.includes('CA$'+(cents/100).toFixed(2)));
  assert.ok((await jobs())[0].sent_at);
  const renewal=await attempt(2);
  await command('webhook',event(renewal,'sale','8922'));
  assert.equal((await dispatch()).kind,'renewal');
  assert.equal((await jobs()).length,2);
});

for (const market of ['CA','US']) for (const [code,cents,months] of offers) {
  test('unlinked self-service '+market+' '+code+' matches a signed event once across replays',async()=>{
    await install();
    const {attempt,member,address,actor,request}=await enrollmentFixture(code,cents,months,{market,invoiced:false});
    const a=await attempt(1);
    assert.equal(a.currency,market==='CA'?'CAD':'USD');
    assert.equal(a.amount_cents,cents);
    assert.equal((await first(`select count(*)::int n from private.payment_invoices where payment_request_id=$1`,
      [request])).n,0);
    await command('outcome',event(a));
    const {worker,notify,letters,signature}=localTransport(a);
    assert.equal((await jobs()).length,0);
    assert.equal((await worker()).processed,0);
    assert.equal((await notify(signature)).status,200);
    const queued=await jobs();
    assert.equal(queued.length,1);
    const [job]=queued;
    assert.equal(job.kind,'enrollment');
    assert.equal(job.request_id,request);
    assert.equal(job.nmi_attempt_id,a.id);
    assert.equal(job.amount_cents,cents);
    assert.equal(job.sent_at,null);
    assert.equal((await notify(signature)).status,200);
    assert.equal((await worker()).processed,1);
    assert.equal((await notify(signature)).status,200);
    assert.equal((await worker()).processed,0);
    const matched=await q(`select event_id,currency,amount_cents,failure_code from private.nmi_webhook_inbox
      where attempt_id=$1`,[a.id]);
    assert.deepEqual(matched.rows,[{event_id:job.nmi_event_id,currency:a.currency,amount_cents:cents,failure_code:null}]);
    assert.equal(letters.length,1);
    assert.equal(letters[0].key,'rva-payment-receipt-'+job.id);
    assert.deepEqual(letters[0].body.to,[address]);
    assert.match(letters[0].body.subject,/Enrollment payment receipt/);
    assert.ok(letters[0].body.html.includes(market+'$'+(cents/100).toFixed(2)));
    const sent=await jobs();
    assert.equal(sent.length,1);
    assert.ok(sent[0].sent_at);
    await actor(member);
    assert.equal((await first('select public.member_paid_access_allowed() as enabled')).enabled,true);
    await actor(null);
    assert.equal((await first(`select count(*)::int as welcome from notification_delivery_jobs d
      join member_notifications n on n.id=d.notification_id where d.user_id=$1 and n.notification_type='account_active'
      and d.channel='email' and d.status='queued' and d.recipient=$2 and d.sent_at is null`,[member,address])).welcome,1);
  });
}

test('issuing an invoice after claim cannot make the earlier collection receipt-eligible',async()=>{
  await install();
  const {attempt}=await enrollmentFixture('holistic_foundations_monthly_99',9900,1);
  await q('update private.payment_invoices set sent_at=null');
  const a=await attempt(1);
  await q('update private.payment_invoices set sent_at=now()');
  await command('webhook',event(a));
  assert.equal((await jobs()).length,0);
});

test('a repeat installation fails closed before changing any receipt jobs',async()=>{
  await install();
  await assert.rejects(install(),/Review the installed receipt functions/);
});
