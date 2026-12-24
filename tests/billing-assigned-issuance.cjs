'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {setImmediate:tick}=require('node:timers/promises');
const {JSDOM}=require('jsdom');
const {paymentApp}=require('../netlify/functions/_shared/payments.mjs');
const scope=require('../config/nmi-billing-preview.json');
const origin='https://deploy-preview-350--'+scope.host;
const db='https://'+scope.projectRef+'.supabase.co';

// Exercise the actual portal and request handler. Supabase operations are
// in-memory stubs. No payment, user, external request, stored link or email.
async function open(t, fault=''){
 const id=randomUUID(),actor=randomUUID(),journey=randomUUID(),activation=randomUUID();
 const dom=new JSDOM(readFileSync('portal/index.html','utf8'),{url:origin+'/portal/',runScripts:'outside-only'});
 const w=dom.window,d=w.document,session={userId:actor},calls=[],issued=[],unexpected=[];
 t.after(()=>{w.close();assert.deepEqual(unexpected,[]);});
 w.RVA_ENV={environment:'staging',appOrigin:origin,paymentMode:'synthetic',projectRef:scope.projectRef};
 w.RVA_PUBLIC_CONFIG={managedBillingOnly:true};
 w.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};
 w.HTMLElement.prototype.scrollIntoView=()=>{};
 const row={id:activation,contact_id:id,journey_id:journey,program_code:'holistic-foundations',
  plan_code:'holistic_foundations_3_month',commitment_months:3,payment_status:'pending'};
 const terms={id:activation,program_code:row.program_code,commitment_months:3,payment_status:'pending',
  billing_choice:'monthly',currency:'CAD',amount_cents:9900};
 let active=true;
 w.RA_PORTAL={currentStaffRole:()=> 'financial',hasPermission:key=>key==='finance.manage'||(key==='crm.view'&&fault!=='missing-crm'),
  captureStaffSession:()=>session,isStaffSessionCurrent:s=>s===session&&active,
  authClient:{
   auth:{getSession:async()=>({data:{session:{user:{id:fault==='different-user'?randomUUID():actor},access_token:'local-only'}}})},
   from(table){
    calls.push(table);
    return {select(fields){
     assert.equal(fields,'id,contact_id,journey_id,program_code,plan_code,commitment_months,payment_status');
     return this;
    },eq(col,val){assert.equal(col,'contact_id');assert.equal(val,id);return this;},
    limit(max){
     assert.equal(max,2);
     if(fault==='empty')return {data:[]};
     if(fault==='duplicate')return {data:[row,row]};
     if(fault==='scope')return {data:[{...row,contact_id:randomUUID()}]};
     if(fault==='plan')return {data:[{...row,plan_code:'other'}]};
     if(fault==='paid')return {data:[{...row,payment_status:'paid'}]};
     return {data:[row]};
    }};
   },
   async rpc(name,args){
    calls.push(name);
    if(name!=='staff_enrollment_billing_summary'){unexpected.push(name);return {error:Error()};}
    assert.equal(args.p_journey_id,journey);
    if(fault==='denied')return {error:{code:'42501'}};
    if(fault==='session')active=false;
    if(fault==='wrong-id')return {data:{...terms,id:randomUUID()}};
    if(fault==='changed-price')return {data:{...terms,amount_cents:26700}};
    if(fault==='currency')return {data:{...terms,currency:'USD'}};
    if(fault==='commitment')return {data:{...terms,commitment_months:6}};
    if(fault==='cadence')return {data:{...terms,billing_choice:'one_time'}};
    return {data:terms};
   },
  }};
 const bindings={CONTEXT:'deploy-preview',SITE_ID:scope.siteId,DEPLOY_PRIME_URL:origin,RVA_BILLING_PREVIEW_REVIEW_ID:scope.review,
  RVA_PAYMENTS_ORIGIN:origin,RVA_PAYMENTS_PREVIEW_ORIGIN:origin,RVA_PAYMENTS_SUPABASE_URL:db,
  RVA_PAYMENTS_MODE:'sandbox',RVA_PAYMENTS_ENABLED:'true',RVA_PAYMENT_GATEWAY:'nmi',
  RVA_PAYMENTS_SUPABASE_ANON_KEY:'local-anon',RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY:'local-server',
  RVA_NMI_SANDBOX_CAD_PROCESSOR_ID:'ccprocessora',RVA_NMI_SANDBOX_API_KEY:'unused',
  RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY:'unused',RVA_NMI_SANDBOX_TOKENIZATION_KEY:'unused'};
 const app=paymentApp({get:k=>bindings[k]},{
  prepareCheckout(){unexpected.push('checkout');throw Error();},
  fetcher:async(url,opts)=>{
   if(url===db+'/auth/v1/user'){
    assert.equal(opts.headers.Authorization,'Bearer local-only');
    return Response.json({id:actor,email_confirmed_at:'2026-12-23'});
   }
   const input=JSON.parse(opts.body);
   if(url===db+'/rest/v1/rpc/staff_list_payment_requests'){
    assert.equal(opts.headers.Authorization,'Bearer local-only');
    assert.equal(input.p_contact,id);
    return Response.json([]);
   }
   if(url===db+'/rest/v1/rpc/payment_service_command'&&input.p_action==='configuration'){
    return Response.json({enabled:true,provider_mode:fault==='live'?'live':'sandbox'});
   }
   if(url===db+'/rest/v1/rpc/staff_create_enrollment_payment_request'){
    issued.push(input);
    if(fault==='reassigned')return Response.json({message:'Not authorized'},{status:403});
    return Response.json(randomUUID());
   }
   unexpected.push('external transport');throw Error();
  }});
 w.fetch=(path,opts)=>{
  calls.push(path);
  return app.handle(new Request(origin+path,{...opts,headers:{...opts.headers,Origin:origin}}));
 };
 w.eval(readFileSync('portal/portal-test-financial.js','utf8'));
 w.eval(readFileSync('portal/portal-payment-requests.js','utf8'));
 d.dispatchEvent(new w.CustomEvent('ra:contact-opened',{detail:{contact:{id,country:'CA',state:fault==='province'?'':'ON'}}}));
 await tick();
 d.getElementById('payment-request-create').click();
 await tick();await tick();
 const form=d.querySelector('dialog.payment-request-dialog form');
 const submit=async()=>{
  form.dispatchEvent(new w.Event('submit',{cancelable:true}));
  form.dispatchEvent(new w.Event('submit',{cancelable:true}));
  await tick(); await tick();
 };
 return {id,activation,actor,form,calls,issued,submit,reset:()=>{active=false;}};
}
test('assigned TEST Financial uses scoped reads and one normal staff-create on double submit', async t=>{
 const {id,activation,actor,form,calls,issued,submit}=await open(t);
 assert.equal(form.querySelector('[type=submit]').disabled,false);
 assert.equal(form.elements.total.value,'99.00');
 assert.equal(form.elements.total.readOnly,true);
 assert.equal(form.elements.plan.value,'monthly');
 assert.match(form.textContent,/TEST · No live funds/);
 await submit();
 assert.deepEqual(calls,['/api/payments/staff-list','journey_enrollment_activations','staff_enrollment_billing_summary',
  '/api/payments/staff-checkout-safety','/api/payments/staff-create','/api/payments/staff-list']);
 assert.equal(issued.length,1);
 const {p_data,p_contact,p_token_hash}=issued[0];
 assert.equal(p_contact,id);
 assert.equal(p_data.activation_id,activation);
 assert.equal(p_data.actor_id,actor);
 assert.equal(p_data.total_cents,9900);
 assert.equal(p_data.currency,'CAD');
 assert.equal(p_data.plan_code,'holistic_foundations_3_month');
 assert.equal(p_data.provider_mode,'sandbox');
 assert.deepEqual(p_data.schedule.map(x=>x.amount_cents),[9900]);
 assert.match(p_token_hash,/^[a-f0-9]{64}$/);
 assert.equal(form.querySelector('a').origin,origin);
 assert.match(form.querySelector('a').pathname,/^\/pay\/[A-Za-z0-9_-]{43}$/);
});
for(const fault of ['missing-crm','empty','duplicate','scope','paid','plan','denied','session','wrong-id','changed-price',
 'currency','commitment','cadence','live','province','reset','different-user']){
 test('assigned TEST Financial blocks issuance for '+fault, async t=>{
  const {form,calls,issued,submit,reset}=await open(t,fault);
  if(fault==='reset')reset();
  else if(fault!=='different-user')assert.equal(form.querySelector('[type=submit]').disabled,true);
  await submit();
  assert.equal(issued.length,0);
  assert.ok(!calls.includes('/api/payments/staff-create'));
  assert.equal(form.querySelector('a'),null);
 });
}
test('Financial role losing assignment at creation sees no private link',async t=>{
 const {form,issued,submit}=await open(t,'reassigned');
 await submit();
 assert.equal(issued.length,1);
 assert.equal(form.querySelector('a'),null);
 assert.match(form.textContent,/Payment request unavailable/);
});
