const {test,before,after,beforeEach,afterEach}=require('node:test'),assert=require('node:assert/strict'),{randomUUID,createHash}=require('node:crypto'),{Client}=require('pg');
if(!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE||'')||process.env.PGHOST!=='127.0.0.1')throw Error('Isolated local database required');
const db=new Client(),q=(s,p=[])=>db.query(s,p),val=async(s,p=[])=>Object.values((await q(s,p)).rows[0])[0],digest=()=>createHash('sha256').update(randomUUID()).digest('hex');
let owner,admin,coach,member,inactive,pending,contact,other,event;
async function user(role,status='active',onboarding='complete'){const id=randomUUID();await q('insert into auth.users(id,email) values($1,$2)',[id,id+'@example.invalid']);if(role){await q('insert into public.staff_access(user_id,role,status,onboarding_status,contact_scope) values($1,$2,$3,$4,$5)',[id,role,status,onboarding,role==='coach'?'assigned':'all']);await q('update public.staff_access set onboarding_status=$2 where user_id=$1',[id,onboarding]);}return id;}
async function actor(uid,sql,args=[],role='authenticated'){await q('savepoint actor');try{await q('set local role '+role);await q("select set_config('request.jwt.claim.sub',$1,true)",[uid||'']);const r=await q(sql,args);await q('reset role');await q('release actor');return r;}catch(e){await q('rollback to actor');await q('release actor');throw e;}}
const service=(action,data={})=>actor(null,'select public.payment_service_command($1,$2) result',[action,data],'service_role').then(r=>r.rows[0].result);
const spec=(extra={})=>({product:'coaching',description:'Approved Local Coaching',plan:'one_time',country:'CA',currency:'CAD',merchant_route:'CA_AUTHORIZE_NET',total_cents:400000,schedule:[{amount_cents:400000,due_at:new Date().toISOString()}],...extra});
const programSpec=(code='holistic_foundations_3_month',amount=8900,mode='monthly',extra={})=>spec({product:'program_plan',plan_code:code,description:'Browser value is not authoritative',plan:mode,total_cents:amount,schedule:[{amount_cents:amount,due_at:new Date().toISOString()}],...extra});
// Exercise the retired checkout logic against synthetic historical rows without reopening its RPC grant.
async function create(u=owner,c=contact,data=spec()){const hash=digest();const id=(await actor(u,'select public.staff_create_payment_request($1,$2,$3,$4) id',[c,data,hash,randomUUID()],'postgres')).rows[0].id;return{id,hash};}
async function activateProgramPlan(code='holistic_foundations_3_month'){await q("update public.payment_merchant_routes set configuration_state='live_ready',payment_enabled=true where route_key='CA_AUTHORIZE_NET'");await q("update public.program_plan_prices set checkout_state='live_ready' where market_code='CA'");return actor(owner,'select public.save_production_client_plan_intent($1,$2)',[contact,code]);}
const begin=r=>service('begin',{token_hash:r.hash,consent_version:'payments-v1'});
const transaction=(ctx,extra={})=>({provider_transaction_id:'1234567',reference:ctx.attempt.reference,amount_cents:ctx.installment.amount_cents,status:'paid',provider_mode:'sandbox',merchant_route:'CA_AUTHORIZE_NET',currency:'CAD',last_four:'1111',card_brand:'Visa',occurred_at:new Date().toISOString(),...extra});
before(()=>db.connect());after(()=>db.end());beforeEach(async()=>{
 await q('begin');
 // Payments v1 is intentionally held in the lifecycle foundation. Disable only
 // the record guard inside this rolled-back fixture so the unreleased payment
 // engine can be verified without weakening the shipped fail-closed contract.
 await q('alter table public.payment_records disable trigger a_production_payment_record_hold');
 await q("insert into public.journey_definitions(journey_key,name,audience) values('direct_membership','Local membership','client') on conflict do nothing");
 await q("insert into public.journey_step_definitions(journey_key,step_key,step_order,name,step_type,required) values('direct_membership','application_capture',1,'Contact','form',true),('direct_membership','payment_agreement',2,'Agreement','form',true) on conflict do nothing");
 for(const key of ['finance.view','finance.manage','crm.view']){await q('insert into public.staff_permission_catalog(permission_key,label,category) values($1,$1,$2) on conflict do nothing',[key,'Finance']);for(const role of ['owner','admin','coach'])await q('insert into public.staff_role_permission_defaults(role,permission_key,allowed) values($1,$2,true) on conflict(role,permission_key) do update set allowed=true',[role,key]);}
 owner=await user('owner');admin=await user('admin');coach=await user('coach');member=await user(null);inactive=await user('coach','inactive');pending=await user('coach','active','pending');
 contact=await val("insert into public.contacts(first_name,last_name,email,country,assigned_to,sales_rep_name,referral_source,first_source) values('Local','Client',$1,'CA',$2,'Approved Rep','Sales Rep','Local Campaign') returning id",[randomUUID()+'@example.invalid',coach]);
 other=await val("insert into public.contacts(first_name,email,country) values('Other',$1,'CA') returning id",[randomUUID()+'@example.invalid']);
 event=await val("insert into public.webinar_events(slug,title,starts_at,capacity) values($1,'Local Webinar',now()+interval '1 day',50) returning id",[randomUUID()]);
 await q("update private.payment_configuration set enabled=true,provider_mode='sandbox',canadian_currency_verified=true,webinar_event_id=$1",[event]);
});afterEach(()=>q('rollback'));
test('retired request construction retains scope in historical fixtures while the portal RPC is closed',async()=>{
 const sql='select public.staff_create_payment_request($1,$2,$3,$4)';
 for(const role of ['anon','authenticated','service_role'])await assert.rejects(actor(owner,sql,[contact,spec(),digest(),randomUUID()],role),/permission denied/);
 for(const u of [owner,admin,coach])assert((await create(u)).id);
 for(const u of [member,inactive,pending])await assert.rejects(create(u),/Not authorized/);
 await assert.rejects(create(coach,other),/Not authorized/);
});
test('explicit financial deny override defeats Owner default',async()=>{await q("insert into public.staff_permission_overrides(user_id,permission_key,allowed,updated_by) values($1,'finance.manage',false,$1)",[owner]);await assert.rejects(create(),/Not authorized/);});
test('staff list requires Manage Financial and contact scope; a financial viewer cannot inspect billing',async()=>{
 await create();
 assert.equal((await actor(coach,'select public.staff_list_payment_requests($1) r',[contact])).rows[0].r.length,1);
 for(const[u,c]of[[member,contact],[coach,other],[inactive,contact]])await assert.rejects(actor(u,'select public.staff_list_payment_requests($1)',[c]),/Not authorized/);
 await q("insert into public.staff_permission_overrides(user_id,permission_key,allowed,updated_by) values($1,'finance.manage',false,$2)",[coach,owner]);
 await assert.rejects(actor(coach,'select public.staff_list_payment_requests($1)',[contact]),/Not authorized/);
});
test('public service and private tables deny direct anonymous/authenticated access',async()=>{for(const role of ['anon','authenticated']){await assert.rejects(actor(member,"select public.payment_service_command('configuration','{}')",[],role),/permission denied/);for(const table of ['payment_requests','payment_attempts','payment_configuration','payment_provider_transactions','payment_webhook_inbox','payment_receipt_outbox'])await assert.rejects(actor(member,'select * from private.'+table,[],role),/permission denied/);}});
test('valid token returns sanitized request; invalid/expired/other-client tokens denied',async()=>{const r=await create();const summary=await service('summary',{token_hash:r.hash});assert(!JSON.stringify(summary).includes(contact));assert(!('payer_email'in summary));assert.equal(summary.contract_total_cents,400000);await assert.rejects(service('summary',{token_hash:digest()}),/link_unavailable/);await assert.rejects(service('summary',{token_hash:r.hash,actor_id:member,actor_email:'other@example.invalid'}),/link_unavailable/);await q("update private.payment_requests set expires_at=now()-interval '1 second' where id=$1",[r.id]);await assert.rejects(begin(r),/link_unavailable/);});
test('fixed plans require 2–4 positive integer installments and exact total',async()=>{for(const count of [2,3,4]){const values=Array.from({length:count},(_,i)=>({amount_cents:Math.floor(400000/count)+(i<400000%count?1:0),due_at:new Date(Date.now()+i*86400000).toISOString()}));assert((await create(owner,contact,spec({plan:'installments',schedule:values}))).id);}for(const schedule of [[{amount_cents:399999,due_at:new Date().toISOString()}],[{amount_cents:0,due_at:new Date().toISOString()}]])await assert.rejects(create(owner,contact,spec({schedule})),/unbalanced_plan|invalid_amount/);});
test('program-plan price, name, route and cadence are server authoritative',async()=>{await activateProgramPlan();await assert.rejects(create(owner,contact,programSpec('holistic_foundations_3_month',8901,'monthly')),/unbalanced_plan/);const monthly=await create(owner,contact,programSpec('holistic_foundations_3_month',8900,'one_time'));const row=(await q('select product,plan_code,description,total_cents,currency,merchant_route,plan,minimum_commitment_months,minimum_contract_amount_cents from private.payment_requests where id=$1',[monthly.id])).rows[0];assert.deepEqual(row,{product:'program_plan',plan_code:'holistic_foundations_3_month',description:'Holistic Foundations 3-Month Commitment',total_cents:8900,currency:'CAD',merchant_route:'CA_AUTHORIZE_NET',plan:'monthly',minimum_commitment_months:3,minimum_contract_amount_cents:26700});});
test('annual plan uses one 948 payment only after eligibility and webinar disclosure remains authoritative',async()=>{await q("update public.payment_merchant_routes set configuration_state='live_ready',payment_enabled=true where route_key='CA_AUTHORIZE_NET'");await q("update public.program_plan_prices set checkout_state='live_ready' where market_code='CA'");await actor(owner,'select public.set_program_plan_eligibility_override($1,$2,true,$3,null)',[contact,'holistic_foundations_annual_established','Documented local annual test eligibility']);await actor(owner,'select public.save_production_client_plan_intent($1,$2)',[contact,'holistic_foundations_annual_established']);const annual=await create(owner,contact,programSpec('holistic_foundations_annual_established',94800,'one_time',{sales_rep:'Assigned Rep',referral_source:'Friend / Family',campaign_source:'October Webinar'}));const row=(await q('select product,plan_code,description,total_cents,coverage_months from private.payment_requests where id=$1',[annual.id])).rows[0];assert.deepEqual(row,{product:'program_plan',plan_code:'holistic_foundations_annual_established',description:'Established Member Annual',total_cents:94800,coverage_months:12});const webinar=await create(owner,other,spec({product:'webinar',description:'Wrong webinar name',total_cents:5000,schedule:[{amount_cents:5000,due_at:new Date().toISOString()}]}));const summary=await service('summary',{token_hash:webinar.hash});assert.equal(summary.description,'ReVitalized Roadmap to a Healthy You — October 17, 2026');assert.equal(summary.event_date_label,'October 17, 2026');assert.match(summary.checkout_disclosure,/non-refundable unless ReVitalized Academy cancels the event/);});
test('disabled engine never creates a provider attempt',async()=>{const r=await create();await q('update private.payment_configuration set enabled=false');await assert.rejects(begin(r),/payments_unavailable/);assert.equal(Number(await val('select count(*) from private.payment_attempts')),0);});
test('double begin fails closed and uncertain attempt cannot be retried',async()=>{const r=await create(),ctx=await begin(r);await assert.rejects(begin(r),/payment_processing/);await service('attempt_state',{attempt_id:ctx.attempt.id,status:'review'});await assert.rejects(begin(r),/payment_processing/);assert.equal(Number(await val('select count(*) from private.payment_attempts')),1);});
test('future first payment captures profile only; no charge attempt before due date',async()=>{const r=await create(owner,contact,spec({schedule:[{amount_cents:400000,due_at:new Date(Date.now()+86400000).toISOString()}]}));const ctx=await begin(r);assert.equal(ctx.profile_only,true);assert.equal(Number(await val('select count(*) from private.payment_attempts')),0);});
test('ledger, webinar and receipt reconciliation is idempotent; no enrollment activation',async()=>{const r=await create(owner,contact,spec({product:'webinar',total_cents:5000,schedule:[{amount_cents:5000,due_at:new Date().toISOString()}]})),ctx=await begin(r),tx=transaction(ctx);for(let n=0;n<3;n++)await service('reconcile',tx);assert.equal(Number(await val('select count(*) from public.payment_records where payment_request_id=$1',[r.id])),1);assert.equal(Number(await val('select count(*) from public.webinar_registrations where event_id=$1 and contact_id=$2 and payment_status=$3',[event,contact,'paid'])),1);assert.equal(Number(await val('select count(*) from private.payment_receipt_outbox where request_id=$1',[r.id])),1);const row=(await q('select activation_id,journey_id,sales_rep,referral_source,campaign_source from public.payment_records where payment_request_id=$1',[r.id])).rows[0];assert.deepEqual(row,{activation_id:null,journey_id:null,sales_rep:'Approved Rep',referral_source:'Sales Rep',campaign_source:'Local Campaign'});});
test('amount, route, currency and mode mismatch never marks a request paid',async()=>{const ctx=await begin(await create());for(const extra of [{amount_cents:1},{currency:'USD'},{provider_mode:'live'},{merchant_route:'US_AUTHORIZE_NET'}])await assert.rejects(service('reconcile',transaction(ctx,extra)),/transaction_mismatch/);assert.equal(Number(await val('select count(*) from public.payment_records')),0);});
test('authorization is not a paid ledger entry; settlement cannot be downgraded by stale events',async()=>{const r=await create(),ctx=await begin(r);await service('reconcile',transaction(ctx,{status:'authorized'}));assert.equal(Number(await val('select count(*) from public.payment_records')),0);await service('reconcile',transaction(ctx,{status:'settled'}));await service('reconcile',transaction(ctx,{status:'authorized'}));assert.equal((await service('summary',{token_hash:r.hash})).status,'settled');});
test('verified void/refund reverses balance without duplicate registrations/ledger entries',async()=>{const r=await create(),ctx=await begin(r);await service('reconcile',transaction(ctx));await service('reconcile',transaction(ctx,{status:'refunded'}));assert.equal((await service('summary',{token_hash:r.hash})).paid_cents,0);await service('reconcile',transaction(ctx));assert.equal((await service('summary',{token_hash:r.hash})).status,'refunded');});
test('duplicate different provider transaction for the same installment requires review',async()=>{const ctx=await begin(await create());await service('reconcile',transaction(ctx));await assert.rejects(service('reconcile',transaction(ctx,{provider_transaction_id:'987654321'})),/duplicate_charge/);});
test('declined transaction allows explicit retry after independently verified failure',async()=>{const r=await create(),ctx=await begin(r);await service('reconcile',transaction(ctx,{status:'failed'}));const retry=await begin(r);assert.notEqual(retry.attempt.reference,ctx.attempt.reference);});
test('ARB setup is claimed once; same-day first payment cannot be charged a second time',async()=>{await activateProgramPlan();const r=await create(owner,contact,programSpec()),ctx=await begin(r);await service('reconcile',transaction(ctx));assert(await service('profile_claim',{request_id:r.id}));assert.equal(await service('profile_claim',{request_id:r.id}),null);await service('profile_saved',{request_id:r.id,customer_profile_id:'123',payment_profile_id:'456'});assert(await service('subscription_claim',{request_id:r.id}));assert.equal(await service('subscription_claim',{request_id:r.id}),null);await service('subscription_saved',{request_id:r.id,subscription_id:'789',first_number:2,start_at:'2027-01-15T00:00:00Z'});await assert.rejects(begin(r),/subscription_managed/);await service('reconcile',transaction(ctx,{provider_transaction_id:'7654321',reference:null,subscription_id:'789',pay_number:1}));assert.equal(Number(await val('select count(*) from public.payment_records where payment_request_id=$1',[r.id])),2);});
test('stored card management requires verified signed-in matching payer',async()=>{const r=await create();await assert.rejects(service('card_context',{token_hash:r.hash}),/verified_sign_in_required/);await assert.rejects(service('card_context',{token_hash:r.hash,actor_id:member,actor_email:'other@example.invalid'}),/link_unavailable/);});
test('webinar capacity blocks a new checkout without charging',async()=>{await q('update public.webinar_events set capacity=1 where id=$1',[event]);const data=spec({product:'webinar',total_cents:5000,schedule:[{amount_cents:5000,due_at:new Date().toISOString()}]});await begin(await create(owner,contact,data));await assert.rejects(begin(await create(owner,other,data)),/webinar_full/);});
test('webhook inbox deduplicates event ID and stores no raw payload',async()=>{const e={notification_id:randomUUID(),event_type:'net.authorize.payment.authcapture.created',entity_id:'123'};await service('inbox',e);await service('inbox',e);assert.equal(Number(await val('select count(*) from private.payment_webhook_inbox')),1);assert.equal((await service('inbox_claim')).length,1);assert.equal((await service('inbox_claim')).length,0);});
test('receipt claims are stable, exclusive and never automatically retry beyond provider idempotency window',async()=>{const ctx=await begin(await create());await service('reconcile',transaction(ctx));const jobs=await service('receipts_claim');assert.equal(jobs.length,1);assert.equal((await service('receipts_claim')).length,0);await q("update private.payment_receipt_outbox set created_at=now()-interval '25 hours',claimed_at=null");assert.equal((await service('receipts_claim')).length,0);});
test('missing payment consent cannot claim an attempt',async()=>{const r=await create();await assert.rejects(service('begin',{token_hash:r.hash}),/consent_required/);assert.equal(Number(await val('select count(*) from private.payment_attempts')),0);});
test('public webinar start reuses an existing contact without overwriting private attribution',async()=>{const email=await val('select email from public.contacts where id=$1',[contact]);const data={...spec({product:'webinar',total_cents:5000,schedule:[{amount_cents:5000,due_at:new Date().toISOString()}]}),email,first_name:'Submitted',last_name:'Name',token_hash:digest(),nonce:randomUUID(),ip_hash:digest()};const r=await service('webinar_start',data);assert.equal(await val('select contact_id from private.payment_requests where id=$1',[r.request_id]),contact);assert.equal(await val('select first_name from public.contacts where id=$1',[contact]),'Local');await assert.rejects(service('webinar_start',{...data,token_hash:digest(),nonce:randomUUID()}),/existing_request_requires_recovery/);assert.equal(Number(await val('select count(*) from public.contacts where lower(email)=lower($1)',[email])),1);});
test('public webinar intake rejects missing identity before creating any contact',async()=>{const before=Number(await val('select count(*) from public.contacts'));await assert.rejects(service('webinar_start',{email:'local@example.invalid',ip_hash:digest()}),/invalid_contact/);assert.equal(Number(await val('select count(*) from public.contacts')),before);});
test('webinar intake throttles trusted IP hash without storing the IP or creating a sixth lead',async()=>{const ip=digest(),data=spec({product:'webinar',total_cents:5000,schedule:[{amount_cents:5000,due_at:new Date().toISOString()}]});for(let n=0;n<5;n++)await service('webinar_start',{...data,email:randomUUID()+'@example.invalid',first_name:'Local',last_name:'Test',token_hash:digest(),nonce:randomUUID(),ip_hash:ip});await assert.rejects(service('webinar_start',{...data,email:randomUUID()+'@example.invalid',first_name:'Local',last_name:'Test',token_hash:digest(),nonce:randomUUID(),ip_hash:ip}),/request_rate_limited/);assert.equal(Number(await val('select count(*) from private.payment_requests')),5);});
test('future-first ARB reconciles its first charge into installment one and advances next due date',async()=>{await activateProgramPlan();const r=await create(owner,contact,programSpec('holistic_foundations_3_month',8900,'monthly',{schedule:[{amount_cents:8900,due_at:'2027-01-15T00:00:00Z'}]}));await begin(r);await service('profile_claim',{request_id:r.id});await service('profile_saved',{request_id:r.id,customer_profile_id:'123',payment_profile_id:'456'});await service('subscription_claim',{request_id:r.id});await service('subscription_saved',{request_id:r.id,subscription_id:'789',first_number:1,start_at:'2027-01-15T00:00:00Z'});const tx={provider_transaction_id:'777',reference:null,subscription_id:'789',pay_number:1,amount_cents:8900,status:'paid',provider_mode:'sandbox',merchant_route:'CA_AUTHORIZE_NET',currency:'CAD',occurred_at:'2027-01-15T00:00:00Z'};await service('reconcile',tx);await service('reconcile',tx);assert.equal(Number(await val('select count(*) from private.payment_installments where request_id=$1',[r.id])),1);assert.equal(new Date((await service('summary',{token_hash:r.hash})).next_due_at).toISOString(),'2027-02-15T00:00:00.000Z');});
test('settlement reconciliation has an exclusive periodic server claim independent of browser return',async()=>{const ctx=await begin(await create());await service('reconcile',transaction(ctx));await q("update private.payment_provider_transactions set updated_at=now()-interval '6 minutes'");assert.equal((await service('transaction_due')).transaction_id,'1234567');assert.equal(await service('transaction_due'),null);});
test('parallel checkout callers create exactly one charge boundary',async()=>{const r=await create();await q('alter table public.payment_records enable trigger a_production_payment_record_hold');await q('commit');const clients=Array.from({length:4},()=>new Client());try{await Promise.all(clients.map(c=>c.connect()));const results=await Promise.allSettled(clients.map(c=>c.query("select public.payment_service_command('begin',$1) r",[{token_hash:r.hash,consent_version:'payments-v1'}])));assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(Number(await val('select count(*) from private.payment_attempts a join private.payment_installments i on i.id=a.installment_id where i.request_id=$1',[r.id])),1);}finally{await Promise.all(clients.map(c=>c.end()));await q('begin');}});

const nmiLedgerCommand = (action, data, role = 'service_role') =>
  actor(null, 'select public.nmi_payment_command($1,$2) result', [action, data], role).then(response => response.rows[0].result);

async function nmiClaim(request) {
  await q("update private.payment_requests set merchant_route='CA_NMI' where id=$1", [request.id]);
  const installment = await val('select id from private.payment_installments where request_id=$1', [request.id]);
  return (await q(`select to_jsonb(private.nmi_claim_attempt($1,$2,$3,null,'sale','sandbox','CAD',400000)) attempt`,
    [contact, request.id, installment])).rows[0].attempt;
}

function nmiOutcome(attempt, status, transactionId, extra = {}) {
  return {
    reference: attempt.reference, provider_mode: 'sandbox', currency: attempt.currency,
    amount_cents: attempt.amount_cents, status, provider_transaction_id: transactionId, ...extra,
  };
}

test('the NMI trigger posts every outcome once and projects the reconciled balance', async () => {
  for (const [index, purpose] of ['refund', 'void'].entries()) {
    const request = await create();
    const declined = await nmiClaim(request);
    await nmiLedgerCommand('outcome', nmiOutcome(declined, 'failed', null, {failure_code: 'nmi_200'}));
    const sale = await nmiClaim(request);
    await nmiLedgerCommand('outcome', nmiOutcome(sale, 'review', null));
    const saleId = String(900 + index);
    const paid = nmiOutcome(sale, 'paid', saleId);
    await nmiLedgerCommand('outcome', paid);
    await nmiLedgerCommand('outcome', paid);
    assert.equal((await service('summary', {token_hash: request.hash})).paid_cents, 400000);
    const reversalInput = {actor_id: owner, attempt_id: sale.id, purpose, provider_mode: 'sandbox'};
    const reason = 'Test client requested a reversal';
    await assert.rejects(nmiLedgerCommand('reversal_claim', reversalInput), /invalid_reversal_reason/);
    await assert.rejects(nmiLedgerCommand('reversal_claim', {...reversalInput, reason, actor_id: member}), /reversal_not_available/);
    const reversal = await nmiLedgerCommand('reversal_claim', {...reversalInput, reason});
    assert.equal(reversal.original_transaction_id, saleId);
    await assert.rejects(nmiLedgerCommand('reversal_claim', {...reversalInput, reason}), /payment_processing/);
    const reversed = nmiOutcome(reversal, purpose === 'refund' ? 'refunded' : 'voided', purpose === 'void' ? saleId : '991');
    await nmiLedgerCommand('outcome', reversed);
    await nmiLedgerCommand('outcome', reversed);
    const ledger = await q(`select purpose,status,signed_amount_cents,failure_code from private.nmi_payment_ledger
      where payment_request_id=$1 order by signed_amount_cents desc`, [request.id]);
    assert.deepEqual(ledger.rows, [
      {purpose: 'sale', status: 'succeeded', signed_amount_cents: 400000, failure_code: null},
      {purpose: 'sale', status: 'failed', signed_amount_cents: 0, failure_code: 'nmi_200'},
      {purpose, status: 'succeeded', signed_amount_cents: -400000, failure_code: null},
    ]);
    const summary = await service('summary', {token_hash: request.hash});
    assert.equal(summary.paid_cents, 0);
    assert.equal(summary.status, reversed.status);
    const [audit] = await val('select private.invoice_reversal_history($1)', [request.id]);
    assert.equal(audit.issued_by, owner);
    assert.equal(audit.status, 'succeeded');
    assert.equal(audit.amount_cents, 400000);
    assert.equal(audit.reason, reason);
    assert.equal(audit.purpose, purpose);
    assert(Number.isFinite(Date.parse(audit.issued_at)));
    assert(!('provider_transaction_id' in audit));
  }
});

test('a declined reversal keeps the invoice paid and records a safe reason for staff', async () => {
  const request = await create();
  const sale = await nmiClaim(request);
  await nmiLedgerCommand('outcome', nmiOutcome(sale, 'paid', '9821'));
  const reason = 'Synthetic client requested a refund';
  const reversal = await nmiLedgerCommand('reversal_claim', {
    actor_id: owner, attempt_id: sale.id, purpose: 'refund', reason, provider_mode: 'sandbox',
  });
  const result = await nmiLedgerCommand('outcome', nmiOutcome(reversal, 'failed', null, {
    failure_code: 'nmi_300', reason_category: 'not_settled',
  }));
  assert.equal(result.reversal_reason_category, 'not_settled');
  assert.equal((await service('summary', {token_hash: request.hash})).paid_cents, 400000);
  assert.equal(await val('select private.invoice_reversal_attempt_id($1)', [request.id]), sale.id);
  const [audit] = await val('select private.invoice_reversal_history($1)', [request.id]);
  assert.equal(audit.reason_category, 'not_settled');
  assert.equal(audit.reason, reason);
  assert(!('failure_code' in audit));
  await assert.rejects(nmiLedgerCommand('outcome', nmiOutcome(reversal, 'failed', null), 'authenticated'), /permission denied/);
});

test('NMI inbox deduplicates deliveries, keeps unknowns non-posting, and blocks stale or mismatched results', async () => {
  const request = await create();
  const sale = await nmiClaim(request);
  const event = nmiOutcome(sale, 'review', '989', {operation: 'sale', event_id: randomUUID()});
  for (let count = 0; count < 2; count++) assert.deepEqual(await nmiLedgerCommand('webhook', event), {matched: true});
  assert.equal(await val('select count(*)::int from private.nmi_webhook_inbox'), 1);
  assert.equal(await val('select signed_amount_cents from private.nmi_payment_ledger where attempt_id=$1', [sale.id]), 0);
  for (const extra of [{currency: 'USD'}, {provider_mode: 'live'}, {amount_cents: 1}])
    await assert.rejects(nmiLedgerCommand('outcome', nmiOutcome(sale, 'paid', '989', extra)), /transaction_mismatch/);
  await nmiLedgerCommand('webhook', {...event, event_id: randomUUID(), status: 'paid'});
  await nmiLedgerCommand('webhook', event);
  assert.equal(await val('select signed_amount_cents from private.nmi_payment_ledger where attempt_id=$1', [sale.id]), 400000);
  await assert.rejects(nmiLedgerCommand('outcome', nmiOutcome(sale, 'failed', '989')), /outcome_requires_review/);
  await assert.rejects(nmiLedgerCommand('outcome', nmiOutcome(sale, 'paid', '989'), 'authenticated'), /permission denied/);
});

const invoice = (action, input = {}, staff = owner) =>
  actor(null, 'select public.payment_invoice_command($1,$2) result', [action, {actor_id: staff, ...input}], 'service_role')
    .then(result => result.rows[0].result);
const nmiCheckout = (action, input) =>
  actor(null, 'select public.nmi_checkout_command($1,$2) result', [action, input], 'service_role')
    .then(result => result.rows[0].result);
const invoiceDraft = (extra = {}, staff = owner) => invoice('create', {
  contact_id: contact, nonce: randomUUID(), line_items: [{description: 'Local invoice', amount_cents: 10000},
    {description: 'Second line', amount_cents: 2345}], due_date: '2099-01-01', ...extra,
}, staff);
async function claimInvoiceSend(id, extra = {}) {
  const context = await invoice('delivery_context', {invoice_id: id});
  return invoice('claim_send', {
    invoice_id: id, token_hash: digest(), provider_mode: 'sandbox',
    payer_email: context.payer_email, ...extra,
  });
}
async function sendInvoice(id, extra = {}) {
  const token_hash = digest();
  const job = await claimInvoiceSend(id, {token_hash, ...extra});
  const sent = await invoice('sent', {invoice_id: id, claim_id: job.claim_id});
  return {sent, token_hash};
}

test('invoice creation is scoped, binds currency to the contact, and replays the same draft once', async () => {
  const input = {nonce: randomUUID(), line_items: [{description: 'Completed service', amount_cents: 8900}]};
  const draft = await invoiceDraft(input, coach);
  assert.equal(draft.status, 'draft');
  assert.equal(draft.currency, 'CAD');
  assert.equal(draft.total_cents, 8900);
  assert.equal((await invoiceDraft(input, coach)).id, draft.id);
  await assert.rejects(invoiceDraft({...input, line_items: [{description: 'Changed', amount_cents: 8901}]}, coach), /invalid_invoice/);
  await assert.rejects(invoiceDraft({contact_id: other}, coach), /invoice_not_available/);
  await assert.rejects(invoice('list', {contact_id: contact}, member), /invoice_not_available/);
  await assert.rejects(actor(owner, "select public.payment_invoice_command('list','{}')"), /permission denied/);
  await q("update public.contacts set country='United States' where id=$1",[other]);
  await assert.rejects(invoiceDraft({contact_id: other, currency: 'CAD'}), /invoice_market_unavailable/);
  assert.equal(Number(await val('select count(*) from private.payment_requests where contact_id in ($1,$2)', [contact, other])), 0);
});

test('invoice delivery has one claim, retries with the same link, and records sent only after completion', async () => {
  const {id} = await invoiceDraft();
  await assert.rejects(invoice('reconcile', {invoice_id: id}), /invoice_not_sent/);
  const token_hash = digest();
  const job = await claimInvoiceSend(id, {token_hash});
  const list = () => invoice('list', {contact_id: contact});
  assert.equal((await list())[0].status, 'sending');
  await assert.rejects(claimInvoiceSend(id, {token_hash}), /invoice_delivery_in_progress/);
  await assert.rejects(invoice('sent', {invoice_id: id, claim_id: randomUUID()}), /invoice_delivery_in_progress/);
  await invoice('release_send', {invoice_id: id, claim_id: job.claim_id});
  await assert.rejects(claimInvoiceSend(id), /invoice_delivery_review/);
  const retry = await claimInvoiceSend(id, {token_hash});
  assert.notEqual(retry.claim_id, job.claim_id);
  const sent = await invoice('sent', {invoice_id: id, claim_id: retry.claim_id});
  assert.equal(sent.status, 'sent');
  assert(Number.isFinite(Date.parse(sent.sent_at)));
  assert.equal(sent.recipient, job.payer_email);
  assert.equal(sent.line_items.length, 2);
  await assert.rejects(invoice('edit', {invoice_id: id, line_items: sent.line_items, due_date: sent.due_date}), /invoice_locked/);
  assert.equal((await invoice('delivery_context', {invoice_id: id})).invoice.id, sent.id);
  assert.equal((await list())[0].id, sent.id);
  const paymentRequests = await actor(owner, 'select public.staff_list_payment_requests($1) result', [contact]);
  assert.deepEqual(paymentRequests.rows[0].result, []);
  assert.equal(Number(await val('select count(*) from private.payment_requests where token_hash=$1', [token_hash])), 1);
});

test('verified invoice payment auto-marks paid and enqueues one receipt only', async () => {
  const {id} = await invoiceDraft();
  const {token_hash} = await sendInvoice(id);
  const listed = async () => (await invoice('list', {contact_id: contact}))[0];
  const claim = (amount = 12345) => nmiCheckout('claim', {token_hash, provider_mode: 'sandbox', consent_version: 'payments-v1', invoice_amount_cents: amount});
  await assert.rejects(claim(12344), /invoice_amount_changed/);
  assert.equal((await invoice('public_details', {token_hash})).line_items.length, 2);
  const declined = await claim();
  const outcome = (checkout, status, provider_transaction_id) => nmiLedgerCommand('outcome', {
    reference: checkout.attempt.reference, amount_cents: checkout.amount_cents, currency: 'CAD',
    provider_mode: 'sandbox', status, provider_transaction_id,
  });
  await outcome(declined, 'failed', '1001');
  assert.equal((await listed()).status, 'payment_failed');
  assert.equal((await listed()).ledger_paid_cents, 0);
  await assert.rejects(invoice('reconcile', {invoice_id: id}), /invoice_ledger_unmatched/);
  const approved = await claim();
  await outcome(approved, 'paid', '1002');
  const received = await listed();
  assert.equal(received.status, 'paid');
  assert.equal(received.payments[0].method, 'card');
  assert.equal(received.ledger_paid_cents, 12345);
  assert.equal(received.attempt_id, approved.attempt.id);
  await assert.rejects(invoice('mark_paid', {invoice_id: id}), /invoice_reconcile_required/);
  assert.equal((await invoice('reconcile', {invoice_id: id})).status, 'paid');
  const paid = await invoice('mark_paid', {invoice_id: id});
  assert.equal(paid.status, 'paid');
  assert.equal((await invoice('mark_paid', {invoice_id: id})).paid_at, paid.paid_at);
  assert.equal((await service('summary', {token_hash})).paid_cents, 12345);

  await outcome(approved, 'paid', '1002');
  assert.equal(await val('select count(*)::int from private.payment_receipt_outbox'), 1);
  assert.equal(await invoice('receipt_claim', {recipients: ['wrong@example.invalid']}), null);
  const recipients = [received.recipient];
  const receipt = await invoice('receipt_claim', {recipients});
  assert.equal(receipt.amount_cents, 12345);
  assert.equal(await invoice('receipt_claim', {recipients}), null);
  await invoice('receipt_done', {id: receipt.id, claim: receipt.claim, delivered: true});
  assert.equal(await val('select count(*)::int from private.payment_receipt_outbox where sent_at is not null'), 1);

  const reverse = await nmiLedgerCommand('reversal_claim', {
    actor_id: owner, attempt_id: approved.attempt.id, purpose: 'refund', provider_mode: 'sandbox', reason: 'Synthetic test refund',
  });
  await nmiLedgerCommand('outcome', {
    reference: reverse.reference, amount_cents: reverse.amount_cents, currency: 'CAD', provider_mode: 'sandbox',
    status: 'refunded', provider_transaction_id: '1003',
  });
  assert.equal((await listed()).status, 'refunded');
  assert.equal((await listed()).ledger_paid_cents, 0);
  await assert.rejects(invoice('mark_paid', {invoice_id: id}), /invoice_ledger_unmatched/);
});

test('global and per-record invoice actions enforce finance scope, and external payment posts exactly once', async () => {
  await q("alter table public.payment_records enable trigger a_production_payment_record_hold");
  const draft = await invoiceDraft();
  const edited = await invoice('edit', {invoice_id: draft.id, due_date: '2099-09-01', note: 'Test note',
    line_items: [{description: 'Test revised line', amount_cents: 6000}, {description: 'Test additional line', amount_cents: 4000}]});
  assert.equal(edited.total_cents, 10000);
  const nonce = randomUUID();
  const external = {invoice_id: draft.id, amount_cents: 2200, received_date: '2026-01-01', method_note: 'Test e-transfer', nonce};
  const partial = await invoice('external', external);
  assert.equal(partial.status, 'partially_paid');
  assert.equal(partial.ledger_paid_cents, 2200);
  assert.equal(partial.payments[0].method_note, 'Test e-transfer');
  assert.equal((await invoice('external', external)).ledger_paid_cents, 2200);
  assert.equal(await val('select count(*)::int from private.payment_invoice_external_payments'), 1);
  await assert.rejects(invoice('external', {...external, amount_cents: 2201}), /invalid_invoice/);
  await assert.rejects(invoice('external', {...external, nonce: randomUUID(), amount_cents: 7801}), /invoice_amount_changed/);

  const {token_hash} = await sendInvoice(draft.id);
  assert.equal((await invoice('public_details', {token_hash})).external_paid_cents, 2200);
  const checkout = await nmiCheckout('context', {token_hash, provider_mode: 'sandbox',
    consent_version: 'payments-v1', invoice_amount_cents: 7800});
  assert.equal(checkout.amount_cents, 7800);
  const full = await invoice('external', {...external, nonce: randomUUID(), amount_cents: 7800});
  assert.equal(full.status, 'paid');
  assert.equal(full.ledger_paid_cents, 10000);
  await assert.rejects(nmiCheckout('claim', {token_hash, provider_mode: 'sandbox',
    consent_version: 'payments-v1', invoice_amount_cents: 7800}), /nothing_due/);
  assert.equal(await val('select count(*)::int from public.payment_records'), 0);

  const voidable = await invoiceDraft({contact_id: other});
  const voided = await invoice('void', {invoice_id: voidable.id, reason: 'Test draft void'});
  assert.equal(voided.status, 'voided');
  assert.equal(voided.void_reason, 'Test draft void');
  assert.equal(voided.voided_by, owner);
  const global = await invoice('global_list', {limit: 1});
  assert.equal(global.invoices.length, 1);
  assert(global.has_more);
  assert.equal((await invoice('global_list', {status: 'paid'})).invoices[0].id, full.id);
  assert.equal((await invoice('global_list', {contact_id: other})).invoices[0].id, voidable.id);
  await q("insert into public.staff_permission_overrides(user_id,permission_key,allowed,updated_by) values($1,'finance.manage',false,$2)", [coach, owner]);
  await assert.rejects(invoice('global_list', {}, coach), /invoice_not_available/);
  await assert.rejects(invoice('list', {contact_id: contact}, coach), /invoice_not_available/);
  await assert.rejects(invoice('external', external, coach), /invoice_not_available/);
});

test('abandoned NMI claims move to review without retry and can later reconcile', async () => {
  const request = await create();
  const sale = await nmiClaim(request);
  assert.deepEqual(await nmiLedgerCommand('review_stale', {provider_mode: 'sandbox'}), {reviewed: 0});
  await q("update private.nmi_payment_attempts set created_at=now()-interval '3 minutes' where id=$1", [sale.id]);
  assert.deepEqual(await nmiLedgerCommand('review_stale', {provider_mode: 'live'}), {reviewed: 0});
  assert.deepEqual(await nmiLedgerCommand('review_stale', {provider_mode: 'sandbox'}), {reviewed: 1});
  assert.deepEqual(await nmiLedgerCommand('review_stale', {provider_mode: 'sandbox'}), {reviewed: 0});
  assert.equal(await val('select status from private.nmi_payment_ledger where attempt_id=$1', [sale.id]), 'review');
  assert.equal((await service('summary', {token_hash: request.hash})).status, 'review');
  await nmiLedgerCommand('webhook', nmiOutcome(sale, 'failed', null, {operation: 'sale', event_id: randomUUID(), failure_code: 'nmi_200'}));
  assert.equal(await val('select status from private.nmi_payment_ledger where attempt_id=$1', [sale.id]), 'failed');
  assert.equal((await service('summary', {token_hash: request.hash})).status, 'failed');
});

test('enrollment requires an exact verified first payment and a real signature from the claimed account', async () => {
  const annualPlan = 'holistic_foundations_annual_established';
  const amount = 94800;
  const payerEmail = await val('select email from public.contacts where id=$1', [contact]);

  // Local, rolled-back configuration for a published synthetic contract and sandbox price.
  await q('alter table public.payment_records enable trigger a_production_payment_record_hold');
  await q("update public.contacts set state='ON' where id=$1", [contact]);
  await q("update public.app_runtime_config set config_value='{\"status\":\"released\"}' where config_key='production_client_agreement_publication'");
  await q("update public.program_plan_prices set checkout_state='sandbox_ready' where plan_code=$1 and market_code='CA'", [annualPlan]);
  const content = 'Local enrollment test for {{client_name}}';
  const template = await val(`
    insert into public.agreement_templates(
      agreement_key,name,version,content_text,content_hash,status,audience,document_type,merge_schema
    ) values ($1,'Test contract','test',$2,$3,'published','client','client_contract','{"required":["client_name"],"optional":[]}')
    returning id
  `, [randomUUID(), content, createHash('sha256').update(content).digest('hex')]);
  await q(`
    insert into public.program_agreement_requirements(
      program_code,agreement_template_id,required,active,billing_choice,currency,plan_code
    ) values ('holistic-foundations',$1,true,true,'one_time','CAD',$2)
  `, [template, annualPlan]);
  await actor(owner, 'select public.set_program_plan_eligibility_override($1,$2,true,$3,null)',
    [contact, annualPlan, 'Documented local annual eligibility']);
  const enrollment = (await actor(owner, 'select public.save_production_client_plan_intent($1,$2) result',
    [contact, annualPlan])).rows[0].result;
  assert.equal(enrollment.payment_satisfied, false);
  assert.equal(await val(`
    select count(*)::int from public.contact_journeys j
    join public.journey_enrollment_activations a on a.journey_id=j.id where a.id=$1 and j.contact_id=$2
  `, [enrollment.activation_id, contact]), 1);

  const agreement = (await actor(owner, 'select public.prepare_client_contract($1,$2,$3,true) result',
    [contact, template, {client_name: 'Local Client'}])).rows[0].result;
  const invitation = await val('select body from public.notification_delivery_jobs where client_agreement_id=$1', [agreement]);
  const token = invitation.match(/#enroll=([a-f0-9]{64})/)[1];
  const payer = randomUUID();
  await q('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [payer, payerEmail]);
  await actor(payer, 'select public.claim_onboarding_enrollment($1)', [token]);

  async function readiness() {
    return (await actor(payer, `
      select activation_id,payment_status,agreement_status,enrollment_requirements_complete
      from public.my_enrollment_readiness
    `)).rows[0];
  }

  assert.equal((await readiness()).enrollment_requirements_complete, false);
  assert.equal((await actor(member, 'select * from public.my_enrollment_readiness')).rows.length, 0);
  const signedHash = await val('select rendered_content_hash from public.client_agreements where id=$1', [agreement]);
  const paymentStepStatus = () => val(`
    select s.status from public.contact_journey_steps s
    join public.journey_enrollment_activations a on a.journey_step_id=s.id where a.id=$1
  `, [enrollment.activation_id]);
  assert.notEqual(await paymentStepStatus(), 'completed');

  const data = programSpec(annualPlan, amount, 'one_time', {
    actor_id: owner, gateway: 'nmi', provider_mode: 'sandbox', activation_id: enrollment.activation_id,
    schedule: [{amount_cents: amount, due_at: (await val('select now()')).toISOString()}],
  });
  const createLink = (input, role = 'service_role', tokenHash = digest()) =>
    actor(role === 'authenticated' ? owner : null,
      'select public.staff_create_enrollment_payment_request($1,$2,$3,$4) id',
      [contact, input, tokenHash, randomUUID()], role);

  await assert.rejects(createLink(data, 'authenticated'), /permission denied/);
  await assert.rejects(createLink({...data, currency: 'USD'}), /country_route_unavailable/);
  await assert.rejects(createLink({...data, actor_id: member}), /Not authorized/);
  await assert.rejects(createLink({...data, activation_id: randomUUID()}), /plan_not_available/);
  const tokenHash = digest();
  const request = (await createLink(data, 'service_role', tokenHash)).rows[0].id;
  await assert.rejects(createLink(data), /enrollment_payment_request_exists/);
  assert.equal(await val('select activation_id from private.payment_requests where id=$1', [request]), enrollment.activation_id);
  const checkout = await nmiCheckout('claim', {token_hash: tokenHash, provider_mode: 'sandbox', consent_version: 'payments-v1'});
  await assert.rejects(nmiLedgerCommand('outcome', nmiOutcome(checkout.attempt, 'paid', '10001', {amount_cents: 1})), /transaction_mismatch/);
  await assert.rejects(nmiLedgerCommand('outcome', nmiOutcome(checkout.attempt, 'paid', '10001', {provider_mode: 'live'})), /transaction_mismatch/);
  assert.equal((await readiness()).enrollment_requirements_complete, false);

  const webhook = nmiOutcome(checkout.attempt, 'paid', '10001', {operation: 'sale', event_id: randomUUID()});
  assert.deepEqual(await nmiLedgerCommand('webhook', webhook), {matched: true});
  assert.deepEqual(await nmiLedgerCommand('webhook', webhook), {matched: true});
  assert.equal((await readiness()).payment_status, 'paid');
  assert.equal((await readiness()).enrollment_requirements_complete, false);
  assert.notEqual(await paymentStepStatus(), 'completed');
  await actor(payer, "select public.sign_my_client_agreement($1,'Local Client','typed',null,$2)", [agreement, signedHash]);
  assert.deepEqual(await readiness(), {
    activation_id: enrollment.activation_id,
    payment_status: 'paid',
    agreement_status: 'signed',
    enrollment_requirements_complete: true,
  });
  assert.equal((await actor(payer, 'select public.member_paid_access_allowed() result')).rows[0].result, true);
  assert.equal(await paymentStepStatus(), 'completed');
  const onboarding = (await actor(payer, 'select public.my_onboarding_context() result')).rows[0].result;
  assert.equal(onboarding.enrollments[0].net_paid_cents, amount);

  const reversal = await nmiLedgerCommand('reversal_claim', {
    actor_id: owner, attempt_id: checkout.attempt.id, purpose: 'refund', provider_mode: 'sandbox', reason: 'Synthetic enrollment refund',
  });
  await nmiLedgerCommand('outcome', nmiOutcome(reversal, 'refunded', '10002'));
  assert.deepEqual(await nmiLedgerCommand('webhook', {...webhook, event_id: randomUUID()}), {matched: true});
  assert.equal((await readiness()).payment_status, 'refunded');
  assert.equal((await readiness()).enrollment_requirements_complete, false);
  assert.equal((await actor(payer, 'select public.member_paid_access_allowed() result')).rows[0].result, false);
  assert.equal(await val('select status from public.client_access where contact_id=$1', [contact]), 'payment_suspended');
});

test('legacy program payment reconciliation updates the exact enrollment without opening an unsigned gate', async () => {
  const enrollment = (await activateProgramPlan()).rows[0].save_production_client_plan_intent;
  const paymentFor = (activationId) => create(owner, contact, {...programSpec(), activation_id: activationId});
  await assert.rejects(paymentFor(randomUUID()), /plan_not_available/);
  const request = await paymentFor(enrollment.activation_id);
  assert.equal(await val('select activation_id from private.payment_requests where id=$1', [request.id]), enrollment.activation_id);
  const checkout = await begin(request);
  await q('alter table public.payment_records enable trigger a_production_payment_record_hold');
  await q("select set_config('request.jwt.claim.role','service_role',true)");

  await service('reconcile', transaction(checkout));
  const activation = () => q(`
    select payment_status,private.enrollment_gates_complete(a) as ready
    from public.journey_enrollment_activations a where id=$1
  `, [enrollment.activation_id]).then(({rows}) => rows[0]);
  assert.deepEqual(await activation(), {payment_status: 'paid', ready: false});

  await service('reconcile', transaction(checkout, {status: 'refunded'}));
  assert.deepEqual(await activation(), {payment_status: 'refunded', ready: false});
});

async function recurringEnrollmentFixture(country = 'CA') {
  const currency = country === 'CA' ? 'CAD' : 'USD';
  const planCode = 'holistic_foundations_3_month';
  const tokenHash = digest();
  const payerEmail = await val('select email from public.contacts where id=$1', [contact]);
  await q("update public.contacts set country=$1,state=$2 where id=$3", [country, country === 'CA' ? 'ON' : 'NY', contact]);
  await q("update public.app_runtime_config set config_value='{\"status\":\"released\"}' where config_key='production_client_agreement_publication'");
  await q("update public.program_plan_prices set checkout_state='sandbox_ready' where plan_code=$1 and currency=$2", [planCode, currency]);
  const content = 'Local recurring enrollment for {{client_name}}';
  const template = await val(`
    insert into public.agreement_templates(
      agreement_key,name,version,content_text,content_hash,status,audience,document_type,merge_schema
    ) values($1,'Test agreement','test',$2,$3,'published','client','client_contract','{"required":["client_name"],"optional":[]}')
    returning id
  `, [randomUUID(), content, createHash('sha256').update(content).digest('hex')]);
  await q(`
    insert into public.program_agreement_requirements(
      program_code,agreement_template_id,required,active,billing_choice,currency,plan_code
    ) values('holistic-foundations',$1,true,true,'monthly',$2,$3)
  `, [template, currency, planCode]);

  const enrollment = (await actor(owner, 'select public.save_production_client_plan_intent($1,$2) result',
    [contact, planCode])).rows[0].result;
  const agreement = (await actor(owner, 'select public.prepare_client_contract($1,$2,$3,true) result',
    [contact, template, {client_name: 'Local Client'}])).rows[0].result;
  const invitation = await val('select body from public.notification_delivery_jobs where client_agreement_id=$1', [agreement]);
  const payer = randomUUID();
  await q('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [payer, payerEmail]);
  await actor(payer, 'select public.claim_onboarding_enrollment($1)', [invitation.match(/#enroll=([a-f0-9]{64})/)[1]]);
  const signedHash = await val('select rendered_content_hash from public.client_agreements where id=$1', [agreement]);
  await actor(payer, "select public.sign_my_client_agreement($1,'Local Client','typed',null,$2)", [agreement, signedHash]);

  const schedule = [{amount_cents: 8900, due_at: (await val('select now()')).toISOString()}];
  const data = programSpec(planCode, 8900, 'monthly', {
    actor_id: owner, gateway: 'nmi', provider_mode: 'sandbox', activation_id: enrollment.activation_id, currency, schedule,
  });
  const requestId = (await actor(null, 'select public.staff_create_enrollment_payment_request($1,$2,$3,$4) result',
    [contact, data, tokenHash, randomUUID()], 'service_role')).rows[0].result;

  const checkoutInput = {token_hash: tokenHash, provider_mode: 'sandbox', consent_version: 'payments-v1', recurring_consent: true};
  const recurringCommand = (action, extra) => actor(null,
    'select public.nmi_enrollment_recurring_command($1,$2) result', [action, {provider_mode: 'sandbox', ...extra}], 'service_role')
    .then(({rows}) => rows[0].result);
  const claimDue = (extra = {}) => recurringCommand('due_claim', {currencies: [currency], sandbox_recipients: [payerEmail], ...extra});
  const makeDue = async () => {
    await q(`
      with changed as (
        update private.payment_installments
        set due_at=now()-interval '1 second'
        where request_id=$1 and status='pending' and number>1 returning due_at
      )
      update private.payment_requests set next_subscription_due_at=(select due_at from changed) where id=$1
    `, [requestId]);
  };
  const summary = () => service('summary', {token_hash: tokenHash});
  return {payer, enrollment, requestId, checkoutInput, recurringCommand, claimDue, makeDue, summary};
}

const memberInvoices = (uid, role = 'authenticated') =>
  actor(uid, 'select public.my_transaction_invoices() result', [], role).then(({rows}) => rows[0].result);

test('member invoices follow the active payer and omit drafts, staff notes, capabilities and other contacts', async () => {
  const fixture = await recurringEnrollmentFixture();
  const read = () => memberInvoices(fixture.payer);
  const issued = await invoiceDraft({note: 'Private fixture note'});
  const external = {amount_cents: 2000, received_date: '2026-01-01', method_note: 'Private staff memo', nonce: randomUUID()};
  await invoice('external', {...external, invoice_id: issued.id});
  const unrelated = await invoiceDraft({contact_id: other, line_items: [{description: 'Other member', amount_cents: 2200}]});
  await invoice('external', {...external, invoice_id: unrelated.id, nonce: randomUUID()});
  await invoiceDraft({line_items: [{description: 'Unissued draft', amount_cents: 3500}]});
  assert.deepEqual(await read(), []);
  for (const role of ['anon', 'service_role']) {
    await assert.rejects(memberInvoices(fixture.payer, role), {code: '42501'});
  }
  await assert.rejects(actor(fixture.payer, 'select * from private.payment_invoices'), {code: '42501'});
  const {attempt} = await nmiCheckout('claim', fixture.checkoutInput);
  const payment = nmiOutcome(attempt, 'paid', '88001', {vault_id: 'private-test-vault'});
  await nmiLedgerCommand('outcome', payment);
  await nmiLedgerCommand('outcome', payment);
  const rows = await read();
  assert.equal(rows.length, 2);
  const first = rows.find(row => row.cycle === 1);
  assert.equal(first.total_cents, 8900);
  assert.equal(first.status, 'paid');
  const partial = rows.find(row => row.status === 'partially_paid');
  assert.equal(partial.ledger_paid_cents, 2000);
  assert.deepEqual(partial.line_items, issued.line_items);
  assert.doesNotMatch(JSON.stringify(rows), /Private|Other member|Unissued draft|_id|_url|_hash|_note|provider|vault|token|recipient/i);
  assert.deepEqual(await memberInvoices(member), []);
  assert.deepEqual(await memberInvoices(owner), []);
  await q("update public.client_access set needs_onboarding_claim=true where user_id=$1", [fixture.payer]);
  assert.deepEqual(await read(), []);
});

test('NMI $89 CAD consent creates one anchored subscription and continues beyond three unchanged installments', async () => {
  const fixture = await recurringEnrollmentFixture();
  await assert.rejects(nmiCheckout('claim', {...fixture.checkoutInput, recurring_consent: false}), /consent_required/);
  const first = (await nmiCheckout('claim', fixture.checkoutInput)).attempt;
  assert.equal(first.amount_cents, 8900);
  assert.equal((await fixture.summary()).enrollment_payment_option, 'monthly');
  await assert.rejects(nmiCheckout('claim', fixture.checkoutInput), /payment_processing/);
  const sale = nmiOutcome(first, 'paid', '20001');
  const event = {...sale, operation: 'sale', event_id: randomUUID()};
  await nmiLedgerCommand('webhook', event);
  assert.equal((await fixture.summary()).recurring_state, 'attention');
  assert.equal(await fixture.claimDue(), null);
  await nmiLedgerCommand('outcome', {...sale, vault_id: 'test-vault-ca'});
  await nmiLedgerCommand('outcome', {...sale, vault_id: 'test-vault-ca'});
  assert.equal((await fixture.summary()).recurring_state, 'active');
  assert.equal(await val(`
    select r.next_subscription_due_at=date_add(b.billing_anchor_at, interval '1 month', 'UTC')
    from private.payment_requests r join private.nmi_enrollment_billing b on b.payment_request_id=r.id
    where r.id=$1
  `, [fixture.requestId]), true);

  assert.equal(await fixture.claimDue(), null);
  for (const transaction of ['20002', '20003', '20004']) {
    await fixture.makeDue();
    assert.equal(await fixture.claimDue({currencies: ['USD']}), null);
    assert.equal(await fixture.claimDue({sandbox_recipients: []}), null);
    const claim = await fixture.claimDue();
    assert.equal(claim.vault_id, 'test-vault-ca');
    assert.equal(claim.initial_transaction_id, '20001');
    assert.equal(claim.attempt.amount_cents, 8900);
    assert.equal(claim.attempt.currency, 'CAD');
    assert.equal(await fixture.claimDue(), null);
    await nmiLedgerCommand('outcome', nmiOutcome(claim.attempt, 'paid', transaction));
  }
  const summary = await fixture.summary();
  assert.equal(summary.minimum_commitment_months, 3);
  assert.equal(summary.minimum_contract_amount_cents, 26700);
  assert.equal(summary.post_commitment_behavior, 'continues_month_to_month');
  assert.equal(summary.monthly_amount_cents, 8900);
  assert.equal(summary.recurring_state, 'active');
  assert.equal('vault_id' in summary, false);
  assert.equal(await val('select count(*)::int from private.nmi_payment_ledger where payment_request_id=$1 and signed_amount_cents=8900',
    [fixture.requestId]), 4);
  assert.equal(await val('select count(*)::int from private.coaching_memberships where contact_id=$1', [contact]), 0);
  const receipts = await memberInvoices(fixture.payer);
  assert.deepEqual(receipts.map(row => row.cycle).sort(), [1,2,3,4]);
  assert(receipts.every(row => row.total_cents === 8900 && row.status === 'paid'));
  const [staffInvoice] = await invoice('list', {contact_id: contact});
  assert.deepEqual(staffInvoice.renewal_invoices.map(row => row.cycle), [4,3,2]);
  assert.deepEqual((await invoice('global_list', {contact_id: contact})).invoices, [staffInvoice]);
});

test('CAD prepayment charges $267 once and does not draw from the vault until the fourth month', async () => {
  const fixture = await recurringEnrollmentFixture();
  const prepaid = {...fixture.checkoutInput, enrollment_payment_option: 'prepaid'};

  const before = await fixture.summary();
  assert.deepEqual(before.enrollment_payment_options, {
    monthly: {initial_amount_cents: 8900, prepaid_months: 1},
    prepaid: {initial_amount_cents: 26700, prepaid_months: 3},
  });
  assert.equal(before.enrollment_payment_option, 'monthly');
  assert.equal(before.enrollment_payment_option_locked, false);
  const quote = await nmiCheckout('context', prepaid);
  assert.equal(quote.amount_cents, 26700);
  assert.equal(quote.enrollment_payment_option, 'prepaid');
  assert.equal((await fixture.summary()).schedule[0].amount_cents, 8900);
  assert.equal((await nmiCheckout('context', fixture.checkoutInput)).amount_cents, 8900);
  await assert.rejects(nmiCheckout('claim', {...prepaid, recurring_consent: false}), /consent_required/);
  await assert.rejects(nmiCheckout('claim', {...prepaid, enrollment_payment_option: '26700'}), /option_unavailable/);

  const claim = await nmiCheckout('claim', prepaid);
  assert.equal(claim.attempt.amount_cents, 26700);
  assert.equal(claim.attempt.currency, 'CAD');
  assert.equal(claim.enrollment_payment_option, 'prepaid');
  await assert.rejects(nmiCheckout('claim', prepaid), /payment_processing/);
  assert.equal((await fixture.summary()).enrollment_payment_option_locked, true);
  await assert.rejects(nmiLedgerCommand('outcome', nmiOutcome(claim.attempt, 'paid', '20201', {
    amount_cents: 8900, vault_id: 'test-prepaid-vault',
  })), /transaction_mismatch/);
  assert.equal(await val('select amount_cents from public.journey_enrollment_activations where id=$1',
    [fixture.enrollment.activation_id]), 8900);

  const paid = nmiOutcome(claim.attempt, 'paid', '20201', {vault_id: 'test-prepaid-vault'});
  await nmiLedgerCommand('outcome', paid);
  await nmiLedgerCommand('outcome', paid);
  assert.deepEqual((await fixture.summary()).schedule.map(item => item.amount_cents), [26700, 8900]);
  // The renewal trigger adds calendar months in UTC, even when the test session crosses a DST change.
  assert.equal(await val(`
    select r.next_subscription_due_at=date_add(b.billing_anchor_at, interval '3 months', 'UTC')
    from private.payment_requests r join private.nmi_enrollment_billing b on b.payment_request_id=r.id
    where r.id=$1
  `, [fixture.requestId]), true);
  assert.equal(await fixture.claimDue(), null);
  assert.equal((await actor(fixture.payer, 'select public.member_paid_access_allowed() result')).rows[0].result, true);
  const onboarding = (await actor(fixture.payer, 'select public.my_onboarding_context() result')).rows[0].result;
  assert.equal(onboarding.enrollments[0].net_paid_cents, 26700);
  assert.deepEqual((await memberInvoices(fixture.payer)).map(row => row.total_cents), [26700]);
  assert.equal('vault_id' in (await fixture.summary()), false);

  await fixture.makeDue();
  const monthFour = await fixture.claimDue();
  assert.equal(monthFour.attempt.amount_cents, 8900);
  assert.equal(monthFour.vault_id, 'test-prepaid-vault');
  assert.equal(monthFour.initial_transaction_id, '20201');
  assert.equal(await fixture.claimDue(), null);
  await nmiLedgerCommand('outcome', nmiOutcome(monthFour.attempt, 'failed', null, {failure_code: 'nmi_200'}));

  const retryQuote = await nmiCheckout('context', {...prepaid, actor_id: fixture.payer});
  assert.equal(retryQuote.amount_cents, 8900);
  assert.equal('enrollment_payment_option' in retryQuote, false);
  const retry = await nmiCheckout('claim', {...prepaid, actor_id: fixture.payer});
  assert.equal(retry.attempt.amount_cents, 8900);
  assert.equal('enrollment_payment_option' in retry, false);
  await nmiLedgerCommand('outcome', nmiOutcome(retry.attempt, 'paid', '20202', {vault_id: 'test-prepaid-renewal-vault'}));
  assert.equal(await val(`
    select r.next_subscription_due_at=date_add(b.billing_anchor_at, interval '4 months', 'UTC')
    from private.payment_requests r join private.nmi_enrollment_billing b on b.payment_request_id=r.id
    where r.id=$1
  `, [fixture.requestId]), true);

  const reversal = await nmiLedgerCommand('reversal_claim', {
    actor_id: owner, attempt_id: claim.attempt.id, purpose: 'refund', provider_mode: 'sandbox', reason: 'Synthetic prepayment refund',
  });
  await nmiLedgerCommand('outcome', nmiOutcome(reversal, 'refunded', '20203'));
  assert.equal((await actor(fixture.payer, 'select public.member_paid_access_allowed() result')).rows[0].result, false);
  assert.deepEqual(await memberInvoices(fixture.payer), []);
  assert.equal(await fixture.claimDue(), null);
});

test('a declined CAD prepayment retains the first amount for an authenticated retry', async () => {
  const fixture = await recurringEnrollmentFixture();
  const prepaid = {...fixture.checkoutInput, enrollment_payment_option: 'prepaid'};
  const first = (await nmiCheckout('claim', prepaid)).attempt;
  await nmiLedgerCommand('outcome', nmiOutcome(first, 'failed', null, {failure_code: 'nmi_200'}));
  await assert.rejects(nmiCheckout('claim', prepaid), /verified_sign_in_required/);
  const verified = {...fixture.checkoutInput, actor_id: fixture.payer};
  await assert.rejects(nmiCheckout('context', {...verified, enrollment_payment_option: 'monthly'}), /option_locked/);
  const quote = await nmiCheckout('context', verified);
  assert.equal(quote.enrollment_payment_option, 'prepaid');
  assert.equal(quote.amount_cents, 26700);
  assert.equal((await nmiCheckout('claim', verified)).attempt.amount_cents, 26700);
});

test('a ledger-verified partial prepaid refund cannot satisfy the monthly enrollment amount', async () => {
  const fixture = await recurringEnrollmentFixture();
  const first = (await nmiCheckout('claim', {...fixture.checkoutInput, enrollment_payment_option: 'prepaid'})).attempt;
  await nmiLedgerCommand('outcome', nmiOutcome(first, 'paid', '20211', {vault_id: 'test-partial-refund-vault'}));

  // Simulate a reconciled provider adjustment below the full-refund staff command.
  const partial = (await q(`
    insert into private.nmi_payment_attempts(contact_id,payment_request_id,installment_id,purpose,
      provider_mode,currency,amount_cents,original_attempt_id)
    values($1,$2,$3,'refund','sandbox','CAD',17800,$4)
    returning *
  `, [first.contact_id, first.payment_request_id, first.installment_id, first.id])).rows[0];
  await nmiLedgerCommand('outcome', nmiOutcome(partial, 'refunded', '20212'));

  const onboarding = (await actor(fixture.payer, 'select public.my_onboarding_context() result')).rows[0].result;
  assert.equal(onboarding.enrollments[0].net_paid_cents, 8900);
  assert.equal(onboarding.enrollments[0].payment_satisfied, false);
  assert.equal((await actor(fixture.payer, 'select public.member_paid_access_allowed() result')).rows[0].result, false);
  assert.equal(await fixture.claimDue(), null);
});

test('NMI USD renewal declines recover with a verified new card, unknowns stop retries, and payer cancellation remains closed', async () => {
  const fixture = await recurringEnrollmentFixture('US');
  assert.equal('enrollment_payment_options' in (await fixture.summary()), false);
  await assert.rejects(nmiCheckout('claim', {...fixture.checkoutInput, enrollment_payment_option: 'prepaid'}),
    /option_unavailable/);
  const first = (await nmiCheckout('claim', fixture.checkoutInput)).attempt;
  assert.equal(first.amount_cents, 8900);
  assert.equal(first.currency, 'USD');
  await nmiLedgerCommand('outcome', nmiOutcome(first, 'paid', '20101', {vault_id: 'test-vault-us'}));

  await fixture.makeDue();
  const decline = await fixture.claimDue();
  await nmiLedgerCommand('outcome', nmiOutcome(decline.attempt, 'failed', null, {failure_code: 'nmi_200'}));
  assert.equal((await fixture.summary()).recurring_state, 'payment_method_required');
  assert.equal(await fixture.claimDue(), null);
  await assert.rejects(nmiCheckout('claim', fixture.checkoutInput), /verified_sign_in_required/);
  const retry = (await nmiCheckout('claim', {...fixture.checkoutInput, actor_id: fixture.payer})).attempt;
  await nmiLedgerCommand('outcome', nmiOutcome(retry, 'paid', '20102', {vault_id: 'test-vault-replaced'}));

  await fixture.makeDue();
  const uncertain = await fixture.claimDue();
  assert.equal(uncertain.attempt.amount_cents, 8900);
  assert.equal(uncertain.attempt.currency, 'USD');
  assert.equal(uncertain.vault_id, 'test-vault-replaced');
  assert.equal(uncertain.initial_transaction_id, '20102');
  await q("update private.nmi_payment_attempts set created_at=now()-interval '3 minutes' where id=$1", [uncertain.attempt.id]);
  assert.deepEqual(await nmiLedgerCommand('review_stale', {provider_mode: 'sandbox'}), {reviewed: 1});
  assert.equal((await fixture.summary()).recurring_state, 'attention');
  assert.equal(await fixture.claimDue(), null);

  const cancellation = {activation_id: fixture.enrollment.activation_id, actor_id: fixture.payer};
  await assert.rejects(fixture.recurringCommand('cancel', {...cancellation, actor_id: member}), /link_unavailable/);
  assert.deepEqual(await fixture.recurringCommand('cancel', cancellation), {recurring_state: 'cancelled', in_flight: true});
  await nmiLedgerCommand('outcome', nmiOutcome(uncertain.attempt, 'paid', '20103'));
  assert.deepEqual(await fixture.recurringCommand('cancel', cancellation), {recurring_state: 'cancelled', in_flight: false});
  assert.equal(await fixture.claimDue(), null);
  assert.equal((await fixture.summary()).minimum_contract_amount_cents, 26700);
  assert.equal(await val('select count(*)::int from private.nmi_payment_ledger where payment_request_id=$1 and signed_amount_cents=8900',
    [fixture.requestId]), 3);
});

async function enablePayerCreation() {
  await q("insert into public.staff_permission_catalog(permission_key,label,category) values('crm.manage','Manage clients','CRM') on conflict do nothing");
  await q(`insert into public.staff_role_permission_defaults(role,permission_key,allowed)
    values('owner','crm.manage',true),('coach','crm.manage',true)
    on conflict(role,permission_key) do update set allowed=true`);
}

const singleItem = {description: 'One-off consult', amount_cents: 2950};

test('one-off creation is atomic, contact-scoped and idempotent for named and existing payers', async () => {
  await q('alter table public.payment_records enable trigger a_production_payment_record_hold');
  const payer = {first_name:'New',last_name:'Payer',email:'new-payer@example.invalid'};
  const input = {nonce:randomUUID(), payer, line_items:[singleItem]};
  await assert.rejects(invoice('one_off', input, coach), /invoice_not_available/);
  await enablePayerCreation();
  await assert.rejects(invoice('one_off', input, inactive), /invoice_not_available/);
  await assert.rejects(invoice('one_off', {...input, contact_id:contact}), /invalid_invoice/);
  await assert.rejects(invoice('one_off', {...input, line_items:[{...singleItem,amount_cents:0}]}), /invalid_invoice/);
  const count = () => val('select count(*)::int from public.contacts where lower(email)=$1',[payer.email]);
  assert.equal(await count(), 0);
  const draft = await invoice('one_off',input,coach);
  assert.equal(draft.kind,'one_off');
  assert.equal(draft.status,'draft');
  assert.equal(draft.client_name,'New Payer');
  assert.equal(draft.can_checkout,true);
  assert.equal(draft.can_send,true);
  assert.equal((await invoice('one_off',input,coach)).id,draft.id);
  assert.equal(await count(),1);
  assert.equal(await val('select assigned_to from public.contacts where id=$1',[draft.contact_id]),coach);
  assert.equal(await val('select count(*)::int from public.client_memberships where primary_contact_id=$1',[draft.contact_id]),0);
  await assert.rejects(invoice('one_off',{...input,nonce:randomUUID()}),/invoice_payer_unavailable/);
  await assert.rejects(invoice('one_off',{...input,payer:{...payer,last_name:'Different'}},coach),/invalid_invoice/);
  await assert.rejects(invoice('one_off',{...input,line_items:[{...singleItem,amount_cents:10}]},coach),/invalid_invoice/);
  const existing = {nonce:randomUUID(),contact_id:other,line_items:[singleItem]};
  await assert.rejects(invoice('one_off',existing,coach),/invoice_not_available/);
  const another = await invoice('one_off',existing);
  assert.equal(another.contact_id,other);
  assert.equal((await invoice('one_off',existing)).id,another.id);
  await assert.rejects(invoice('checkout_context',{invoice_id:another.id},coach),/invoice_not_available/);
  await assert.rejects(invoice('checkout_context',{invoice_id:(await invoiceDraft()).id}),/invoice_not_available/);
  const {sent} = await sendInvoice(another.id);
  assert.equal(sent.delivery_method,'email');
  assert.equal(sent.can_checkout,false);
  await assert.rejects(invoice('checkout_context',{invoice_id:another.id}),/invoice_locked/);
  await assert.rejects(actor(owner,"select private.payment_invoice_command('one_off','{}')",[], 'service_role'),/permission denied/);
});

test('staff checkout rechecks scope, keeps the payer token private and records exactly one charge and refund', async () => {
  await q('alter table public.payment_records enable trigger a_production_payment_record_hold');
  await enablePayerCreation();
  const {paymentApp} = await import('../../netlify/functions/_shared/payments.mjs');
  const scope = require('../../config/nmi-billing-preview.json');
  const origin = 'https://deploy-preview-' + scope.review + '--' + scope.host;
  const project = 'https://' + scope.projectRef + '.supabase.co';
  const payer = {first_name:'Checkout',last_name:'Client',email:'local-checkout@example.invalid'};
  const runtime = {
    CONTEXT:'deploy-preview', SITE_ID:scope.siteId, DEPLOY_PRIME_URL:origin, RVA_PAYMENTS_SUPABASE_URL:project,
    RVA_PAYMENTS_ORIGIN:origin, RVA_PAYMENTS_PREVIEW_ORIGIN:origin, RVA_BILLING_PREVIEW_REVIEW_ID:scope.review,
    RVA_PAYMENTS_MODE:'sandbox', RVA_PAYMENTS_ENABLED:'true', RVA_PAYMENT_GATEWAY:'nmi',
    RVA_PAYMENTS_SUPABASE_ANON_KEY:'anon-fixture', RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY:'service-fixture',
    RVA_PAYMENTS_SANDBOX_RECIPIENTS:payer.email, RVA_NMI_SANDBOX_API_KEY:'transaction-fixture',
    RVA_NMI_SANDBOX_TOKENIZATION_KEY:'tokenize-fixture', RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY:'webhook-fixture',
    RVA_NMI_SANDBOX_CAD_PROCESSOR_ID:'processor-fixture',
  };
  const transactions = [];
  const app = paymentApp({get:key=>runtime[key]}, {fetcher:async (url,options) => {
    if (url===project+'/auth/v1/user') {
      const id = new Headers(options.headers).get('authorization')==='Bearer staff' ? owner : coach;
      return Response.json({id,email:'staff@example.invalid',email_confirmed_at:'2026-01-01'});
    }
    if (url.startsWith(project+'/rest/v1/rpc/')) {
      const name=url.split('/').at(-1);
      assert(['payment_invoice_command','payment_service_command','nmi_checkout_command','nmi_payment_command'].includes(name));
      const {p_action,p_data}=JSON.parse(options.body);
      try {
        const result=await actor(null,'select public.'+name+'($1,$2) r',[p_action,p_data],'service_role');
        return Response.json(result.rows[0].r);
      } catch (err) {
        return Response.json({message:err.message},{status:err.code==='42501'?403:409});
      }
    }
    assert.equal(url,'https://sandbox.nmi.com/api/transact.php');
    const form=options.body;
    transactions.push(form);
    return new Response(new URLSearchParams({type:form.get('type'),response:'1',response_code:'100',
      transactionid:String(7000+transactions.length),amount:form.get('amount'),currency:'CAD'}));
  }});
  async function run(action,data,who='staff',expected=200) {
    const res=await app.handle(new Request(origin+'/api/payments/'+action,{method:'POST',
      headers:{origin,...(who&&{Authorization:'Bearer '+who})},body:JSON.stringify(data)}));
    const result=await res.json();
    assert.equal(res.status,expected,action+' '+(result?.error||''));
    return result;
  }
  const body = {payer,nonce:randomUUID(),...singleItem};
  await run('staff-invoice-one-off',body,null,401);
  await run('staff-invoice-one-off',{...body,contact_id:contact},'staff',400);
  await run('staff-invoice-one-off',{...body,payer:{...payer,email:'other@example.invalid'}},'staff',403);
  const draft=await run('staff-invoice-one-off',body);
  const issue={invoice_id:draft.id};
  const {url,checkout}=await run('staff-invoice-checkout',issue);
  assert.equal(checkout,'test');
  assert.equal((await run('staff-invoice-checkout',issue)).url,url);
  assert.equal(new URL(url).origin,origin);
  assert.equal(new URL(url).search,'?staff_checkout=1');
  const token=new URL(url).pathname.split('/').at(-1);
  const access={token,staff_checkout:true};
  await run('summary',access,null,401);
  await run('summary',access,'scoped',403);
  await run('summary',{token},null,409);
  const summary=await run('refresh',access);
  assert.equal(summary.invoice.line_items[0].description,singleItem.description);
  assert(!JSON.stringify(summary).includes('token_hash'));
  const consent={...access,consent:true,invoice_amount_cents:singleItem.amount_cents};
  const form=await run('begin',consent);
  assert.equal(form.invoice_amount_cents,2950);
  const pay={...consent,payment_token:'synthetic-card-token'};
  await run('complete',pay,'scoped',403);
  await run('complete',{...pay,invoice_amount_cents:1},'staff',409);
  assert.equal(transactions.length,0);
  const paid=await run('complete',pay);
  assert.equal(paid.payment_outcome,'succeeded');
  assert.equal(paid.paid_cents,2950);
  await run('complete',pay,'staff',409);
  await run('staff-invoice-checkout',issue,'staff',409);
  assert.equal(transactions.length,1);
  assert.equal(transactions[0].get('amount'),'29.50');
  assert.equal(transactions[0].get('customer_vault'),null);
  const list=()=>run('staff-invoice-list',{contact_id:draft.contact_id});
  const [receipt]=await list();
  assert.equal(receipt.status,'paid');
  assert.equal(receipt.delivery_method,'checkout');
  assert.equal(receipt.description,singleItem.description);
  assert.equal(receipt.payments[0].method,'card');
  assert.deepEqual((await run('staff-invoice-global-list',{status:'paid'})).invoices,[receipt]);
  const reverse={attempt_id:receipt.attempt_id,purpose:'refund',reason:'Synthetic checkout correction'};
  assert.equal((await run('staff-nmi-reverse',reverse)).status,'succeeded');
  assert.equal(transactions.length,2);
  assert.equal(transactions[1].get('transactionid'),'7001');
  const [refunded]=await list();
  assert.equal(refunded.status,'refunded');
  assert.equal(refunded.reversals[0].issued_by,owner);
  assert.equal(refunded.reversals[0].reason,reverse.reason);
  await q("insert into public.client_access(contact_id,user_id,status) values($1,$2,'active')",[draft.contact_id,member]);
  const history = userId => actor(userId,'select * from public.my_payment_history order by event_type');
  const entries = (await history(member)).rows;
  assert.deepEqual(entries.map(row => row.event_type),['payment_succeeded','refund']);
  assert(entries.every(row => row.description===singleItem.description && row.amount_cents===2950 && row.provider===null));
  assert(!JSON.stringify(entries).includes(reverse.reason));
  assert.equal((await history(coach)).rowCount,0);
});
