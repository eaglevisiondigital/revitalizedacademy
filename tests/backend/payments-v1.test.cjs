const {test,before,after,beforeEach,afterEach}=require('node:test'),assert=require('node:assert/strict'),{randomUUID,createHash}=require('node:crypto'),{Client}=require('pg');
if(!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE||'')||process.env.PGHOST!=='127.0.0.1')throw Error('Isolated local database required');
const db=new Client(),q=(s,p=[])=>db.query(s,p),val=async(s,p=[])=>Object.values((await q(s,p)).rows[0])[0],digest=()=>createHash('sha256').update(randomUUID()).digest('hex');
let owner,admin,coach,member,inactive,pending,contact,other,event;
async function user(role,status='active',onboarding='complete'){const id=randomUUID();await q('insert into auth.users(id,email) values($1,$2)',[id,id+'@example.invalid']);if(role){await q('insert into public.staff_access(user_id,role,status,onboarding_status,contact_scope) values($1,$2,$3,$4,$5)',[id,role,status,onboarding,role==='coach'?'assigned':'all']);await q('update public.staff_access set onboarding_status=$2 where user_id=$1',[id,onboarding]);}return id;}
async function actor(uid,sql,args=[],role='authenticated'){await q('savepoint actor');try{await q('set local role '+role);await q("select set_config('request.jwt.claim.sub',$1,true)",[uid||'']);const r=await q(sql,args);await q('reset role');await q('release actor');return r;}catch(e){await q('rollback to actor');await q('release actor');throw e;}}
const service=(action,data={})=>actor(null,'select public.payment_service_command($1,$2) result',[action,data],'service_role').then(r=>r.rows[0].result);
const spec=(extra={})=>({product:'coaching',description:'Approved Local Coaching',plan:'one_time',country:'CA',currency:'CAD',merchant_route:'CA_AUTHORIZE_NET',total_cents:400000,schedule:[{amount_cents:400000,due_at:new Date().toISOString()}],...extra});
const programSpec=(code='holistic_foundations_3_month',amount=8900,mode='monthly',extra={})=>spec({product:'program_plan',plan_code:code,description:'Browser value is not authoritative',plan:mode,total_cents:amount,schedule:[{amount_cents:amount,due_at:new Date().toISOString()}],...extra});
async function create(u=owner,c=contact,data=spec()){const hash=digest();const id=(await actor(u,'select public.staff_create_payment_request($1,$2,$3,$4) id',[c,data,hash,randomUUID()])).rows[0].id;return{id,hash};}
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
test('Owner/Admin and authorized assigned Coach create; member/inactive/pending/out-of-scope denied',async()=>{for(const u of [owner,admin,coach])assert((await create(u)).id);for(const u of [member,inactive,pending])await assert.rejects(create(u),/Not authorized/);await assert.rejects(create(coach,other),/Not authorized/);});
test('explicit financial deny override defeats Owner default',async()=>{await q("insert into public.staff_permission_overrides(user_id,permission_key,allowed,updated_by) values($1,'finance.manage',false,$1)",[owner]);await assert.rejects(create(),/Not authorized/);});
test('staff list requires finance.view and contact scope; member cannot inspect billing',async()=>{await create();assert.equal((await actor(coach,'select public.staff_list_payment_requests($1) r',[contact])).rows[0].r.length,1);for(const[u,c]of[[member,contact],[coach,other],[inactive,contact]])await assert.rejects(actor(u,'select public.staff_list_payment_requests($1)',[c]),/Not authorized/);});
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
    const reversal = await nmiLedgerCommand('reversal_claim', {actor_id: owner, attempt_id: sale.id, purpose, provider_mode: 'sandbox'});
    assert.equal(reversal.original_transaction_id, saleId);
    await assert.rejects(nmiLedgerCommand('reversal_claim', {actor_id: owner, attempt_id: sale.id, purpose, provider_mode: 'sandbox'}), /payment_processing/);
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
  }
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
  actor(null, input.gift_code_hash ? 'select public.gift_card_checkout_command($1,$2) result' :
    'select public.nmi_checkout_command($1,$2) result', [action, input], 'service_role')
    .then(result => result.rows[0].result);
const invoiceDraft = (extra = {}, staff = owner) => invoice('create', {
  contact_id: contact, nonce: randomUUID(), description: 'Local invoice', total_cents: 12345, ...extra,
}, staff);
async function claimInvoiceSend(id, extra = {}) {
  const context = await invoice('delivery_context', {invoice_id: id});
  return invoice('claim_send', {
    invoice_id: id, token_hash: digest(), provider_mode: 'sandbox', gateway: 'nmi',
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
  const input = {nonce: randomUUID(), total_cents: 8900};
  const draft = await invoiceDraft(input, coach);
  assert.equal(draft.status, 'draft');
  assert.equal(draft.currency, 'CAD');
  assert.equal(draft.total_cents, 8900);
  assert.equal((await invoiceDraft(input, coach)).id, draft.id);
  await assert.rejects(invoiceDraft({...input, total_cents: 8901}, coach), /invalid_invoice/);
  await assert.rejects(invoiceDraft({contact_id: other}, coach), /invoice_not_available/);
  await assert.rejects(invoice('list', {contact_id: contact}, member), /invoice_not_available/);
  await assert.rejects(actor(owner, "select public.payment_invoice_command('list','{}')"), /permission denied/);
  await q("update public.contacts set country='United States' where id=$1",[other]);
  assert.equal((await invoiceDraft({contact_id: other, currency: 'CAD'})).currency, 'USD');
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
  assert.equal((await invoice('delivery_context', {invoice_id: id})).invoice.id, sent.id);
  assert.equal((await list())[0].id, sent.id);
  const paymentRequests = await actor(owner, 'select public.staff_list_payment_requests($1) result', [contact]);
  assert.deepEqual(paymentRequests.rows[0].result, []);
  assert.equal(Number(await val('select count(*) from private.payment_requests where token_hash=$1', [token_hash])), 1);
});

test('invoice payment reconciles only a matching successful ledger entry, then marks paid idempotently', async () => {
  const {id} = await invoiceDraft();
  const {token_hash} = await sendInvoice(id);
  const listed = async () => (await invoice('list', {contact_id: contact}))[0];
  const claim = () => nmiCheckout('claim', {token_hash, provider_mode: 'sandbox', consent_version: 'payments-v1'});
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
  assert.equal(received.status, 'payment_received');
  assert.equal(received.ledger_paid_cents, 12345);
  assert.equal(received.attempt_id, approved.attempt.id);
  await assert.rejects(invoice('mark_paid', {invoice_id: id}), /invoice_reconcile_required/);
  assert.equal((await invoice('reconcile', {invoice_id: id})).status, 'reconciled');
  const paid = await invoice('mark_paid', {invoice_id: id});
  assert.equal(paid.status, 'paid');
  assert.equal((await invoice('mark_paid', {invoice_id: id})).paid_at, paid.paid_at);
  assert.equal((await service('summary', {token_hash})).paid_cents, 12345);

  const reverse = await nmiLedgerCommand('reversal_claim', {
    actor_id: owner, attempt_id: approved.attempt.id, purpose: 'refund', provider_mode: 'sandbox',
  });
  await nmiLedgerCommand('outcome', {
    reference: reverse.reference, amount_cents: reverse.amount_cents, currency: 'CAD', provider_mode: 'sandbox',
    status: 'refunded', provider_transaction_id: '1003',
  });
  assert.equal((await listed()).status, 'refunded');
  assert.equal((await listed()).ledger_paid_cents, 0);
  await assert.rejects(invoice('mark_paid', {invoice_id: id}), /invoice_ledger_unmatched/);
});

test('Authorize.Net invoices keep the legacy CAD payment and reconciliation path', async () => {
  const {id} = await invoiceDraft();
  const {sent, token_hash} = await sendInvoice(id, {gateway: 'authorize_net'});
  assert.equal(sent.merchant_route, 'CA_AUTHORIZE_NET');
  const context = await begin({hash: token_hash});
  await service('reconcile', transaction(context));
  const reconciled = await invoice('reconcile', {invoice_id: id});
  assert.equal(reconciled.status, 'reconciled');
  assert.equal(reconciled.ledger_paid_cents, 12345);
  assert.equal(reconciled.attempt_id, null);
  assert.equal((await invoice('mark_paid', {invoice_id: id})).status, 'paid');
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
    actor_id: owner, attempt_id: checkout.attempt.id, purpose: 'refund', provider_mode: 'sandbox',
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
    select r.next_subscription_due_at=b.billing_anchor_at+interval '1 month'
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
  assert.equal(await val(`
    select r.next_subscription_due_at=b.billing_anchor_at+interval '3 months'
    from private.payment_requests r join private.nmi_enrollment_billing b on b.payment_request_id=r.id
    where r.id=$1
  `, [fixture.requestId]), true);
  assert.equal(await fixture.claimDue(), null);
  assert.equal((await actor(fixture.payer, 'select public.member_paid_access_allowed() result')).rows[0].result, true);
  const onboarding = (await actor(fixture.payer, 'select public.my_onboarding_context() result')).rows[0].result;
  assert.equal(onboarding.enrollments[0].net_paid_cents, 26700);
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
    select r.next_subscription_due_at=b.billing_anchor_at+interval '4 months'
    from private.payment_requests r join private.nmi_enrollment_billing b on b.payment_request_id=r.id
    where r.id=$1
  `, [fixture.requestId]), true);

  const reversal = await nmiLedgerCommand('reversal_claim', {
    actor_id: owner, attempt_id: claim.attempt.id, purpose: 'refund', provider_mode: 'sandbox',
  });
  await nmiLedgerCommand('outcome', nmiOutcome(reversal, 'refunded', '20203'));
  assert.equal((await actor(fixture.payer, 'select public.member_paid_access_allowed() result')).rows[0].result, false);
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

// Synthetic payments in the disposable database exercise the same service boundary as /pay/.
// Keep the production record guard enabled in all gift scenarios.
async function checkoutGift(amount_cents, currency = 'CAD') {
  await q('alter table public.payment_records enable trigger a_production_payment_record_hold');
  const code_hash = digest();
  const {rows: [{result: {card}}]} = await actor(null, "select public.gift_card_command('issue',$1) result", [{
    actor_id: owner, request_id: randomUUID(), reason: 'Fixture', code_hash, code_last4: 'TEST',
    recipient_name: 'Fixture', recipient_email: 'fixture@example.invalid', amount_cents, currency,
  }], 'service_role');
  const balance = async () => (await actor(null, "select public.gift_card_command('balance',$1) result",
    [{code_hash}], 'service_role')).rows[0].result;
  const redemptions = async () => (await q(`
    select reference_type,reference_id,amount_cents,balance_after_cents from private.gift_card_ledger
    where gift_card_id=$1 and entry_type='redeem' order by created_at
  `, [card.id])).rows;
  return {gift_code_hash: code_hash, balance, redemptions};
}

async function giftInvoice(gift, total, applied) {
  const {id} = await invoiceDraft({total_cents: total});
  const {token_hash} = await sendInvoice(id);
  const input = {
    provider_mode: 'sandbox', token_hash, consent_version: 'payments-v1',
    invoice_amount_cents: total, gift_code_hash: gift.gift_code_hash, gift_applied_cents: applied, gift_due_cents: total - applied,
  };
  return {id, input, summary: () => service('summary', {token_hash})};
}

test('gift card CAD prepayment charges only the $167 remainder and unlocks a signed enrollment once', async () => {
  const gift = await checkoutGift(10000);
  const fixture = await recurringEnrollmentFixture();
  const input = {
    ...fixture.checkoutInput, enrollment_payment_option: 'prepaid', gift_code_hash: gift.gift_code_hash,
    gift_applied_cents: 10000, gift_due_cents: 16700,
  };
  assert.equal((await fixture.summary()).gift_card_eligible, true);
  const quote = await nmiCheckout('gift-quote', {...input, recurring_consent: false});
  assert.deepEqual(quote.gift_card, {applied_cents: 10000, due_cents: 16700, balance_after_cents: 0});
  assert.equal((await fixture.summary()).enrollment_payment_option_locked, false);
  await assert.rejects(nmiCheckout('claim', {...input, recurring_consent: false}), /consent_required/);
  await assert.rejects(nmiCheckout('claim', {...input, gift_due_cents: 1}), /gift_card_changed/);
  const {attempt} = await nmiCheckout('claim', input);
  assert.equal(attempt.amount_cents, 16700);
  assert.equal((await gift.balance()).balance_cents, 10000);
  assert.equal((await fixture.summary()).paid_cents, 0);
  const paidAccess = async () => (await actor(fixture.payer, 'select public.member_paid_access_allowed() result')).rows[0].result;
  assert.equal(await paidAccess(), false);
  await assert.rejects(nmiLedgerCommand('outcome', nmiOutcome(attempt, 'paid', '63001', {amount_cents: 26700})), /transaction_mismatch/);
  const paid = nmiOutcome(attempt, 'paid', '63001', {vault_id: 'test-vault'});
  await nmiLedgerCommand('outcome', paid);
  await nmiLedgerCommand('outcome', paid);
  assert.equal(await paidAccess(), true);
  const result = await fixture.summary();
  assert.equal(result.paid_cents, 26700);
  assert.deepEqual(result.gift_card, quote.gift_card);
  assert.deepEqual(result.schedule.map(i => i.amount_cents), [26700, 8900]);
  assert.deepEqual(await gift.redemptions(), [{
    reference_type: 'enrollment', reference_id: fixture.enrollment.activation_id, amount_cents: -10000, balance_after_cents: 0,
  }]);
  await fixture.makeDue();
  const renewal = await fixture.claimDue();
  assert.equal(renewal.attempt.amount_cents, 8900);
  const reverse = await nmiLedgerCommand('reversal_claim', {
    actor_id: owner, attempt_id: attempt.id, purpose: 'refund', provider_mode: 'sandbox',
  });
  assert.equal(reverse.amount_cents, 16700);
  await nmiLedgerCommand('outcome', nmiOutcome(reverse, 'refunded', '63002'));
  assert.equal(await paidAccess(), false);
  assert.equal((await gift.balance()).balance_cents, 0);
});

test('gift card USD pays a signed enrollment without a charge, then splits the next invoice and rejects reuse', async () => {
  const gift = await checkoutGift(10000, 'USD');
  const fixture = await recurringEnrollmentFixture('US');
  const input = {
    ...fixture.checkoutInput, gift_code_hash: gift.gift_code_hash, gift_applied_cents: 8900, gift_due_cents: 0,
  };
  const first = await nmiCheckout('claim', input);
  assert.equal(first.attempt, undefined);
  assert.equal(await val('select count(*)::int from private.nmi_payment_attempts where payment_request_id=$1', [fixture.requestId]), 0);
  assert.equal((await actor(fixture.payer, 'select public.member_paid_access_allowed() result')).rows[0].result, true);
  const paid = await fixture.summary();
  assert.equal(paid.status, 'paid');
  assert.equal(paid.paid_cents, 8900);
  assert.equal(paid.recurring_state, 'payment_method_required');
  assert.deepEqual(paid.gift_card, {applied_cents: 8900, due_cents: 0, balance_after_cents: 1100});
  assert.deepEqual(await gift.balance(), {currency: 'USD', balance_cents: 1100, status: 'active'});
  const second = await giftInvoice(gift, 3000, 1100);
  const {attempt} = await nmiCheckout('claim', second.input);
  assert.equal(attempt.amount_cents, 1900);
  assert.equal(attempt.currency, 'USD');
  await nmiLedgerCommand('outcome', nmiOutcome(attempt, 'review', null));
  const third = await giftInvoice(gift, 3000, 1100);
  await assert.rejects(nmiCheckout('claim', third.input), /gift_card_in_use/);
  assert.equal((await second.summary()).paid_cents, 0);
  const event = nmiOutcome(attempt, 'paid', '63003', {operation: 'sale', event_id: randomUUID()});
  await nmiLedgerCommand('webhook', event);
  await nmiLedgerCommand('webhook', event);
  assert.deepEqual(await gift.balance(), {currency: 'USD', balance_cents: 0, status: 'fully_redeemed'});
  assert.deepEqual(await gift.redemptions(), [
    {reference_type: 'enrollment', reference_id: fixture.enrollment.activation_id, amount_cents: -8900, balance_after_cents: 1100},
    {reference_type: 'invoice', reference_id: second.id, amount_cents: -1100, balance_after_cents: 0},
  ]);
  assert.equal((await second.summary()).paid_cents, 3000);
  assert.equal((await invoice('reconcile', {invoice_id: second.id})).ledger_paid_cents, 3000);
  assert.equal((await invoice('mark_paid', {invoice_id: second.id})).status, 'paid');
  await assert.rejects(nmiCheckout('claim', third.input), /gift_card_invalid/);
});

test('gift card invoice validates currency, denies direct callers, releases a decline and closes a covered retry', async () => {
  const gift = await checkoutGift(5000);
  const wrong = await checkoutGift(5000, 'USD');
  const first = await giftInvoice(gift, 7500, 5000);
  await assert.rejects(nmiCheckout('claim', {...first.input, gift_code_hash: wrong.gift_code_hash}), /gift_card_currency/);
  await assert.rejects(nmiCheckout('claim', {...first.input, provider_mode: 'live'}), /gift_card_unavailable/);
  await assert.rejects(nmiCheckout('claim', {...first.input, invoice_amount_cents: 7400}), /invoice_amount_changed/);
  for (const role of ['anon', 'authenticated']) {
    await assert.rejects(actor(member, "select public.gift_card_checkout_command('claim',$1)", [first.input], role), /permission denied/);
    await assert.rejects(actor(member, 'select * from private.gift_card_payments', [], role), /permission denied/);
  }
  const {attempt} = await nmiCheckout('claim', first.input);
  await nmiLedgerCommand('outcome', nmiOutcome(attempt, 'failed', null, {failure_code: 'nmi_200'}));
  assert.equal((await gift.balance()).balance_cents, 5000);
  assert.deepEqual(await gift.redemptions(), []);
  const covered = await giftInvoice(gift, 2500, 2500);
  assert.equal((await nmiCheckout('claim', covered.input)).attempt, undefined);
  assert.equal((await covered.summary()).paid_cents, 2500);
  assert.equal((await invoice('reconcile', {invoice_id: covered.id})).attempt_id, null);
  assert.equal((await invoice('mark_paid', {invoice_id: covered.id})).status, 'paid');
  await assert.rejects(nmiCheckout('claim', covered.input), /nothing_due/);
  await assert.rejects(nmiCheckout('claim', first.input), /gift_card_changed/);
  assert.equal((await gift.balance()).balance_cents, 2500);
  assert.equal((await gift.redemptions()).length, 1);
});

test('fully covered CAD prepayment respects the three-month term and permits the verified payer to use the remaining gift', async () => {
  const gift = await checkoutGift(30000);
  const fixture = await recurringEnrollmentFixture();
  const first = {
    ...fixture.checkoutInput, gift_code_hash: gift.gift_code_hash, enrollment_payment_option: 'prepaid',
    gift_applied_cents: 26700, gift_due_cents: 0,
  };
  assert.equal((await nmiCheckout('claim', first)).attempt, undefined);
  assert.equal((await fixture.summary()).paid_cents, 26700);
  assert.equal(await val(`
    select r.next_subscription_due_at=b.billing_anchor_at+interval '3 months'
    from private.payment_requests r join private.nmi_enrollment_billing b on b.payment_request_id=r.id
    where r.id=$1
  `, [fixture.requestId]), true);
  assert.equal((await actor(fixture.payer, 'select public.member_paid_access_allowed() result')).rows[0].result, true);
  await fixture.makeDue();
  assert.equal(await fixture.claimDue(), null);
  const next = {
    ...fixture.checkoutInput, gift_code_hash: gift.gift_code_hash, gift_applied_cents: 3300, gift_due_cents: 5600,
  };
  await assert.rejects(nmiCheckout('claim', next), /verified_sign_in_required/);
  const {attempt} = await nmiCheckout('claim', {...next, actor_id: fixture.payer});
  assert.equal(attempt.amount_cents, 5600);
  await nmiLedgerCommand('outcome', nmiOutcome(attempt, 'paid', '63004', {vault_id: 'next-cycle-vault'}));
  assert.equal((await fixture.summary()).paid_cents, 35600);
  assert.equal((await fixture.summary()).recurring_state, 'active');
  assert.equal((await gift.balance()).status, 'fully_redeemed');
  assert.deepEqual((await gift.redemptions()).map(r => r.amount_cents), [-26700, -3300]);
});

test('gift checkout refuses a nonmonthly enrollment interval unsupported by the installed scheduler', async () => {
  const gift = await checkoutGift(10000);
  const fixture = await recurringEnrollmentFixture();
  await q(`update public.journey_enrollment_activations
    set metadata=jsonb_set(metadata,'{enrollment_plan,billing_interval_months}','3'::jsonb)
    where id=$1`, [fixture.enrollment.activation_id]);
  assert.equal((await fixture.summary()).gift_card_eligible, false);
  const input = {...fixture.checkoutInput, gift_code_hash: gift.gift_code_hash,
    gift_applied_cents: 8900, gift_due_cents: 0};
  for (const action of ['gift-quote', 'context', 'claim']) {
    await assert.rejects(nmiCheckout(action, input), /gift_card_unavailable/);
  }
  assert.equal((await gift.balance()).balance_cents, 10000);
  assert.deepEqual(await gift.redemptions(), []);
  assert.equal(await val('select count(*)::int from private.nmi_payment_attempts'), 0);
});

test('two simultaneous service-role invoice checkouts can spend a gift only once', async () => {
  const gift = await checkoutGift(2500);
  const invoices = [await giftInvoice(gift, 2500, 2500), await giftInvoice(gift, 2500, 2500)];
  // As with parallel provider checkout above, fixtures must be visible to the
  // two sessions. The test runner drops this isolated loopback database.
  await q('commit');
  const sessions = invoices.map(() => new Client());
  try {
    await Promise.all(sessions.map(async session => {
      await session.connect();
      await session.query('set role service_role');
    }));
    const claims = await Promise.allSettled(sessions.map((session, index) =>
      session.query("select public.gift_card_checkout_command('claim',$1)", [invoices[index].input])));
    assert.equal(claims.filter(result => result.status === 'fulfilled').length, 1);
    assert.match(claims.find(result => result.status === 'rejected').reason.message, /gift_card_(invalid|in_use)/);
  } finally {
    await Promise.all(sessions.map(session => session.end()));
    await q('begin');
  }
  assert.equal((await gift.redemptions()).length, 1);
  assert.equal((await gift.balance()).balance_cents, 0);
  const results = [await invoices[0].summary(), await invoices[1].summary()];
  assert.deepEqual(results.map(r => r.status).sort(), ['paid', 'pending']);
});
