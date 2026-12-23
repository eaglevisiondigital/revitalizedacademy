'use strict';

// Isolated browser checks. Supabase, Collect.js and HTTP are in-memory fixtures.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createHash,webcrypto}=require('node:crypto');
const {registerHooks}=require('node:module');
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM}=require('jsdom');
const read=file=>fs.readFileSync(path.join(__dirname,'../pay',file),'utf8');
const scope=require('../config/nmi-billing-preview.json');
const origin='https://deploy-preview-'+scope.acceptance.review+'--'+scope.host;
const key='fixture-public-key';
const token='x'.repeat(43);
const oneUse='fixture-synthetic-token';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const digest=createHash('sha256').update(key).digest('hex');

async function checkout(t,managed,{base=origin,staff=true,auth=true,summary={},form={},env={},lost=false,server,option}={}){
  const url=base+(managed?'/pay/subscription/#'+token:'/pay/'+token+(staff?'?staff_checkout=1':''));
  const {window:w}=new JSDOM(read(managed?'subscription/index.html':'index.html'),{url,runScripts:'outside-only'});
  t.after(()=>w.close());
  const d=w.document;
  const el=id=>d.getElementById(id);
  const status=el(managed?'subscription-payment-status':'payment-status');
  const start=el(managed?'subscription-payment-start':'payment-begin');
  const consent=el(managed?'subscription-payment-consent':'consent');
  const formScript=()=>d.querySelector('script[data-tokenization-key]');
  const calls=[];
  const sessions={user:auth?'member':null,reads:0};
  const setup=managed?{billing_plan_name:'Monthly plan',amount_cents:9900,interval_count:1,
    currency:'CAD',status:'pending',can_pay:true,payment_in_progress:false,...summary}:
    {product:'custom',plan:'one_time',merchant_route:'CA_NMI',currency:'CAD',provider_mode:'sandbox',
      status:'pending',paid_cents:0,scheduled_cents:9900,contract_total_cents:9900,invoice:{line_items:[]},
      schedule:[{number:1,amount_cents:9900,due_at:'2026-01-01T00:00:00Z',status:'pending'}],...summary};
  w.RVA_PUBLIC_CONFIG={appOrigin:base,environment:'staging',paymentMode:'synthetic',
    managedBillingOnly:true,testFieldsKeySha256:digest,...env};
  w.TextEncoder=TextEncoder;
  Object.defineProperty(w,'crypto',{value:webcrypto});
  w.supabase={createClient(){return {auth:{async getSession(){
    sessions.reads++;
    return {data:{session:sessions.user?{user:{id:sessions.user},access_token:'fixture-'+sessions.reads}:null}};
  }}};}};
  w.fetch=async (dest,options)=>{
    const action=dest.split('/').at(-1);
    const body=JSON.parse(options.body);
    calls.push({action,body,auth:options.headers.Authorization,cache:options.cache});
    if(server)return server(dest,options,setup);
    if(action==='summary'||action==='refresh')return Response.json(setup);
    if(action==='begin'||action==='checkout')return Response.json({gateway:'nmi',mode:'sandbox',
      tokenizationKey:key,testCaptureReady:true,...(!managed&&{invoice_amount_cents:9900}),...form});
    if(action==='complete'){
      if(lost)throw Error('unavailable');
      return Response.json(managed?{...setup,status:'active',next_charge_at:'2027-01-01',can_pay:false}:
        {...setup,status:'paid',paid_cents:9900,schedule:[{...setup.schedule[0],status:'paid'}]});
    }
    throw Error('unknown call');
  };
  let fields;
  w.CollectJS={configure(cfg){fields=cfg;cfg.fieldsAvailableCallback();},startPaymentRequest(){},clearInputs(){}};
  const wait=async fn=>{
    for(let i=0;i<100&&!fn();i++)await new Promise(resolve=>setTimeout(resolve,2));
    assert.ok(fn(),status.textContent);
  };
  w.eval(read('nmi-card.js'));
  w.eval(read(managed?'subscription/checkout.js':'payment.js'));
  await wait(()=>!el(managed?'subscription-payment-details':'payment-details').hidden||
    status.textContent.includes('review the current payment terms'));
  if(!managed&&el('payment-details').hidden)return {calls,button:null,status,w};
  if(option){
    el('payment-option-'+option).click();
    el('recurring-consent').click();
  }
  consent.click();
  start.click();
  await wait(()=>formScript()||!start.disabled);
  const src=formScript()?.src;
  if(src){
    formScript().dispatchEvent(new w.Event('load'));
    await wait(()=>fields&&d.querySelector('.nmi-card-entry button')&&!d.querySelector('.nmi-card-entry button').disabled);
    await tick();
  }
  const button=d.querySelector('.nmi-card-entry button');
  return {calls,fields,button,start,consent,sessions,status,src,w,wait};
}

for(const managed of [false,true]){
  const label=managed?'managed first payment':'staff invoice';
  test(label+' forwards the pinned token once, with matching consent and refreshed authorization',async t=>{
    const {button,calls,fields,status,src,w}=await checkout(t,managed);
    assert.equal(src,'https://secure.nmi.com/token/Collect.js');
    assert.match(button.textContent,/TEST · Pay/);
    assert.equal(w.location.hash,'');
    button.click();
    await Promise.all([fields.callback({token:oneUse}),fields.callback({token:'duplicate-token'})]);
    fields.fieldsAvailableCallback();
    button.click();
    await fields.callback({token:'late-token'});
    assert.deepEqual(calls.map(c=>c.action),managed?['summary','checkout','complete']:['refresh','begin','complete']);
    const final=calls.at(-1);
    assert.equal(final.cache,'no-store');
    assert.equal(final.auth,managed?'Bearer fixture-2':'Bearer fixture-3');
    assert.equal(calls[1].auth,managed?'Bearer fixture-1':'Bearer fixture-2');
    assert.deepEqual(final.body,{token,payment_token:oneUse,...(managed?
      {recurring_consent:true,consent_cents:9900,consent_interval_months:1}:
      {staff_checkout:true,consent:true,invoice_amount_cents:9900})});
    assert.match(status.textContent,/received/i);
    assert.equal(w.document.documentElement.outerHTML.includes(oneUse),false);
    assert.equal(w.location.href.includes(oneUse),false);
    assert.equal(w.localStorage.length+w.sessionStorage.length,0);
  });

  test(label+' needs a verified TEST response, exact preview and pinned public key',async t=>{
    const denied=[{base:'https://another.invalid'},{env:{testFieldsKeySha256:undefined}},
      {env:{paymentMode:'live'}},{env:{environment:'production'}},{form:{tokenizationKey:'wrong-key'}},
      {form:{mode:'live'}},...(managed?[{summary:{status:'past_due'}},{summary:{payment_in_progress:true}}]:
        [{staff:false},{form:{invoice_amount_cents:9800}},{summary:{invoice:null}},{summary:{paid_cents:1}}])];
    for(const options of denied){
      const {calls,button}=await checkout(t,managed,options);
      assert.equal(button,null,JSON.stringify(options));
      assert(!calls.some(c=>c.action==='complete'));
    }
    for(const testCaptureReady of [false,undefined,'true']){
      const {calls,button,fields}=await checkout(t,managed,{form:{testCaptureReady}});
      assert.match(button.textContent,/without paying/);
      button.click();
      await fields.callback({token:oneUse});
      assert(!calls.some(c=>c.action==='complete'));
    }
  });

  test(label+' stops after uncertainty, withdrawn consent, a timeout or loss of session',async t=>{
    for(const problem of ['withdraw','timeout','session','unknown','invalid']){
      const {calls,fields,status,button,start,sessions,consent}=await checkout(t,managed,{lost:problem==='unknown'});
      button.click();
      if(problem==='withdraw')consent.click();
      if(problem==='timeout')fields.timeoutCallback();
      if(problem==='session')sessions.user=null;
      if(problem==='invalid')await fields.callback({token:'1234567891234567'});
      await fields.callback({token:oneUse});
      fields.fieldsAvailableCallback();
      button.click();
      await fields.callback({token:oneUse});
      assert.equal(calls.filter(c=>c.action==='complete').length,problem==='unknown'?1:0,problem);
      if(problem==='unknown'){
        assert.ok(start.hidden||start.disabled);
        assert.match(status.textContent,/status/i);
      }
    }
  });
}

test('managed TEST checkout requires the same payer at setup and completion',async t=>{
  const anonymous=await checkout(t,true,{auth:false});
  assert.match(anonymous.status.textContent,/sign in/i);
  assert.deepEqual(anonymous.calls.map(c=>c.action),['summary']);
  const changed=await checkout(t,true);
  changed.button.click();
  changed.sessions.user='different-member';
  await changed.fields.callback({token:oneUse});
  assert.match(changed.status.textContent,/sign in/i);
  assert.deepEqual(changed.calls.map(c=>c.action),['summary','checkout']);
});

// Real browser callback, HTTP handlers, credential verifier, provider, Query
// parser and outcome writer. Only the external services are simulated.
const enrollment={
  product:'program_plan',plan:'monthly',plan_code:'holistic_foundations_3_month',invoice:undefined,
  recurring_state:'not_started',monthly_amount_cents:9900,minimum_commitment_months:3,
  minimum_contract_amount_cents:26700,post_commitment_behavior:'continues_month_to_month',
  enrollment_payment_option_locked:false,enrollment_payment_option:'monthly',scheduled_cents:9900,contract_total_cents:null,
  enrollment_payment_options:{monthly:{initial_amount_cents:9900,prepaid_months:1},
    prepaid:{initial_amount_cents:26700,prepaid_months:3}},
  schedule:[{number:1,amount_cents:9900,due_at:'2025-01-01T00:00:00Z',status:'pending'}],
};
const fixturePayer='fixture@example.invalid',proofMailbox='proof@example.invalid';
// Run the actual request gate and adapter with two offline identity digests.
// No shared module, site setting, private address or network is involved.
async function testCheckoutModule(){
  const hook=registerHooks({
    resolve(specifier,context,next){
      if(context.parentURL?.endsWith('test-sale.mts?offline-pair')&&specifier==='./delivery.mts')
        return next(specifier+'?offline-pair',context);
      return next(specifier,context);
    },
    load(url,context,next){
      const mod=next(url,context);
      if(!url.endsWith('/delivery.mts?offline-pair'))return mod;
      const pin=email=>createHash('sha256').update(email).digest('hex');
      return {...mod,source:Buffer.from(mod.source).toString()
        .replace(/const payerHash = '[a-f0-9]{64}'/,"const payerHash = '"+pin(fixturePayer)+"'")
        .replace(/const mailboxHash = '[a-f0-9]{64}'/,"const mailboxHash = '"+pin(proofMailbox)+"'")};
    },
  });
  try{return await import('../netlify/nmi-billing-preview-functions/_shared/test-sale.mts?offline-pair');}
  finally{hook.deregister();}
}
async function integrated(t,managed,issue='',option,pair=false) {
  const cents=option?enrollment.enrollment_payment_options[option].initial_amount_cents:9900;
  const {invoiceCheckout,managedCheckout,enrollmentCheckoutEnvironment}=pair?await testCheckoutModule():
    await import('../netlify/nmi-billing-preview-functions/_shared/test-sale.mts');
  const {paymentApp}=await import('../netlify/functions/_shared/payments.mjs');
  const {handleBillingSubscriptions}=await import('../netlify/functions/_shared/billing-subscriptions.mjs');
  const db='https://'+scope.projectRef+'.supabase.co';
  const payer=pair?(issue==='qa'?'qa@example.invalid':proofMailbox):fixturePayer, privateKey='dedicated+fixture/only=';
  const actor=crypto.randomUUID(),subscription_id=crypto.randomUUID();
  const pin=scope.acceptance.testFieldsKeySha256;
  scope.acceptance.testFieldsKeySha256=digest;
  t.after(()=>{scope.acceptance.testFieldsKeySha256=pin;});
  const values={
    CONTEXT:'deploy-preview',SITE_ID:scope.siteId,DEPLOY_PRIME_URL:origin,RVA_BILLING_PREVIEW_REVIEW_ID:scope.review,
    RVA_PAYMENTS_ORIGIN:origin,RVA_PAYMENTS_PREVIEW_ORIGIN:origin,RVA_PAYMENTS_SUPABASE_URL:db,
    RVA_PAYMENTS_MODE:'sandbox',RVA_PAYMENTS_ENABLED:'true',RVA_PAYMENT_GATEWAY:'nmi',
    RVA_PAYMENTS_SUPABASE_ANON_KEY:'anon',RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY:'service',
    RVA_PAYMENTS_SANDBOX_RECIPIENTS:fixturePayer,RVA_NMI_SANDBOX_CAD_PROCESSOR_ID:'ccprocessora',
    RVA_PAYMENTS_PROOF_RECIPIENTS:pair&&issue!=='unbound'?proofMailbox:undefined,
    RVA_NMI_SANDBOX_API_KEY:'wrong-shared-fixture',RVA_NMI_SANDBOX_TOKENIZATION_KEY:key,
    RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY:'signature-fixture',RVA_NMI_SANDBOX_MERCHANT_ID:'1376550',
    RVA_BILLING_NMI_SANDBOX_MERCHANT_ID:'1376550',RVA_BILLING_NMI_SANDBOX_APPROVED:'true',
    RVA_BILLING_NMI_SANDBOX_TOKENIZATION_KEY:key,RVA_BILLING_NMI_SANDBOX_API_KEY:privateKey,
    RVA_BILLING_PREVIEW_350_PAYER_EMAIL:fixturePayer,
  };
  const events=[],outcomes=[],forms=[],responses=[];
  const mode='<test_mode_enabled>true</test_mode_enabled>';
  const rows=['ccprocessora','ccprocessorb'].map(id=>'<processor><id>'+id+'</id><currencies>CAD USD</currencies></processor>').join('');
  const profile='<merchant><company>Champion Life Giving TEST</company></merchant><account_details>'+
    '<account_status>test</account_status>'+mode+'</account_details><processors>'+rows+'</processors>';
  const env={get:k=>values[k],async transport(url,options){
    const body=new URLSearchParams(String(options.body));
    assert.equal(options.redirect,'error');
    assert.equal(options.method,'POST');
    assert.equal(body.get('security_key'),privateKey);
    assert.equal(body.has('username'),false);
    if(url==='https://secure.nmi.com/api/transact.php'){
      forms.push(Object.fromEntries(body));
      events.push('sale');
      if(issue==='timeout')throw Error();
      const vault=(managed||option)&&issue!=='vault'?'&customer_vault_id=fixture-vault':'';
      return new Response('response=1&response_code=100&transactionid=1234&type=sale'+vault+
        (issue==='ambiguous'?'&transactionid=5678':''));
    }
    assert.equal(url,'https://secure.nmi.com/api/query.php');
    const report=body.get('report_type');
    events.push(report||'query');
    if(report){
      const xml=report==='profile'?profile:mode;
      return new Response('<nm_response>'+(issue==='mode'&&events.length>2?xml.replace('true','false'):xml)+'</nm_response>');
    }
    assert.deepEqual([...body.keys()],['security_key','transaction_id']);
    assert.equal(body.get('transaction_id'),'1234');
    const route=issue==='route'?'ccprocessorb':'ccprocessora';
    return new Response('<nm_response><transaction><transaction_id>1234</transaction_id><order_id>new-order</order_id>'+
      '<currency>CAD</currency><condition>pendingsettlement</condition><processor_id>'+route+'</processor_id>'+
      '<action><action_type>sale</action_type><amount>'+(cents/100).toFixed(2)+'</amount><success>1</success><response_code>100</response_code>'+
      '</action></transaction></nm_response>');
  }};
  async function server(dest,options,setup){
    const req=new Request(origin+dest,{...options,headers:{origin,...options.headers}});
    async function fetcher(url,init){
      if(url===db+'/auth/v1/user')return Response.json({id:actor,email:issue==='other'?'other@example.invalid':payer,
        email_confirmed_at:issue==='unverified'?null:'2026-12-22'});
      assert.ok(url.startsWith(db+'/rest/v1/rpc/'));
      const {p_action:a,p_data:d}=JSON.parse(init.body);
      const summary={...setup,subscription_id};
      const base=option?{payer_email:payer,amount_cents:cents,country:'CA',currency:'CAD',region:'ON',
        product:'program_plan',plan:'monthly',enrollment_payment_option:option}:
        {payer_email:payer,amount_cents:9900,country:'CA',currency:'CAD',region:'ON',
        product:'custom',plan:'one_time',invoice_expected_amount:9900};
      if(option&&(a==='context'||a==='claim')){
        const scoped=url.endsWith('/billing_test_enrollment_checkout');
        if(scoped){
          assert.equal(init.headers.apikey,'service');
          assert.equal(d.actor_id,actor);
          assert.equal(d.actor_email,payer);
          assert.equal(d.consent_version,'payments-v1');
          assert.equal(d.recurring_consent,true);
          assert.equal(d.enrollment_payment_option,option);
          assert.equal(d.enrollment_initial_cents,cents);
          assert.equal(d.enrollment_monthly_cents,9900);
          assert.equal(d.provider_mode,'sandbox');
          assert.equal(d.payment_token,undefined);
          assert.equal(d.jwt,undefined);
          if(a==='context'){
            events.push('permit');
            return Response.json({qualified:issue!=='unsigned'&&!(issue==='revoked'&&dest.endsWith('/complete'))});
          }
          if(issue==='consumed')return Response.json({message:'payments_unavailable'},{status:403});
        }else assert.equal(a,'context','a program claim must be scoped');
      }
      if(a==='staff_checkout_access')return Response.json({token_hash:'a'.repeat(64)});
      if(a==='summary')return Response.json(summary);
      if(a==='public_details')return Response.json({line_items:[],external_paid_cents:0});
      if(a==='checkout'||a==='context')return Response.json(base);
      if(a==='claim'||a==='token_claim'){
        events.push(a);
        return Response.json({...base,...(issue==='wrongClaim'?{payer_email:'other@example.invalid'}:{}),
          attempt:{reference:'new-order',provider_mode:'sandbox',amount_cents:cents,
          currency:'CAD',billing_subscription_id:subscription_id,purpose:managed?'membership_start':'sale'}});
      }
      if(a==='outcome'){
        events.push('outcome');outcomes.push(d);
        return Response.json({status:d.status==='paid'?'succeeded':'review'});
      }
      events.push('unexpected');assert.fail(a);
    }
    const local=await enrollmentCheckoutEnvironment(req,env);
    const result=managed?await handleBillingSubscriptions(req,env,{fetcher,prepareCheckout:managedCheckout(env,env)}):
      await paymentApp(local,{fetcher,prepareCheckout:invoiceCheckout(local,env)}).handle(req);
    assert.equal(env.get('RVA_PAYMENTS_SANDBOX_RECIPIENTS'),fixturePayer);
    responses.push(await result.clone().text());
    return result;
  }
  const {button,fields,status,sessions,w,calls}=await checkout(t,managed,
    option?{server,staff:false,option,summary:enrollment,auth:issue!=='anonymous'}:{server});
  if(pair&&!button)return {forms,outcomes,events,calls,label:null};
  assert.ok(button,status.textContent+' '+responses.at(-1));
  if(issue==='changed')sessions.user='other';
  if(issue==='withdraw')w.document.getElementById('recurring-consent').click();
  if(issue==='missing')delete values.RVA_BILLING_NMI_SANDBOX_API_KEY;
  button.click();
  await Promise.all([fields.callback({token:oneUse}),fields.callback({token:'duplicate-token'})]);
  assert.doesNotMatch(responses.join(''),/fixture-vault|fixture-synthetic-token|dedicated|wrong-shared/);
  return {forms,outcomes,events,calls,label:button.textContent};
}

for(const managed of [true,false])test((managed?'vault setup':'one-off')+' through protected TEST handlers and verified sale',async t=>{
  const {forms,outcomes,events}=await integrated(t,managed);
  assert.deepEqual(events,['test_mode_status','profile','test_mode_status','profile',
    managed?'token_claim':'claim','sale','query','outcome']);
  assert.equal(forms.length,1);
  const f=forms[0];
  assert.equal(f.payment_token,oneUse);
  assert.equal(f.test_mode,'enabled');
  assert.equal(f.type,'sale');
  assert.equal(f.orderid,'new-order');
  assert.equal(f.email,undefined);
  assert.equal(f.customer_vault,managed?'add_customer':undefined);
  assert.equal(f.processor_id,'ccprocessora');
  assert.equal(outcomes.length,1);
  assert.equal(outcomes[0].status,'paid');
  assert.equal(outcomes[0].vault_id,managed?'fixture-vault':null);
  assert.equal(outcomes[0].provider_transaction_id,'1234');
  assert.ok(!JSON.stringify(outcomes).includes(oneUse));
});

for(const issue of ['missing','mode','vault','ambiguous','route','timeout']){
  test('TEST setup fails closed on '+issue+' without replay',async t=>{
    const {forms,outcomes,events}=await integrated(t,true,issue);
    const early=issue==='missing'||issue==='mode';
    assert.equal(forms.length,early?0:1);
    assert.equal(events.includes('token_claim'),!early);
    assert.deepEqual(outcomes.map(v=>v.status),early?[]:['review']);
  });
}


for(const option of ['monthly','prepaid'])test('signed ordinary TEST link, '+option+' uses one protected claim',async t=>{
  const {events,calls,forms,outcomes}=await integrated(t,false,'',option);
  assert.deepEqual(events,['permit','test_mode_status','profile','permit','test_mode_status','profile',
    'claim','sale','query','outcome']);
  assert.deepEqual(calls.map(c=>c.auth),[undefined,'Bearer fixture-1','Bearer fixture-2']);
  assert.deepEqual(calls.at(-1).body,{token,consent:true,recurring_consent:true,
    enrollment_payment_option:option,payment_token:oneUse,enrollment_initial_cents:option==='monthly'?9900:26700,
    enrollment_monthly_cents:9900});
  assert.equal(forms.length,1);
  assert.equal(forms[0].amount,option==='monthly'?'99.00':'267.00');
  assert.equal(forms[0].customer_vault,'add_customer');
  assert.equal(forms[0].test_mode,'enabled');
  assert.equal(forms[0].processor_id,'ccprocessora');
  assert.equal(forms[0].email,undefined);
  assert.equal(outcomes[0].vault_id,'fixture-vault');
  assert.equal(outcomes[0].status,'paid');
  assert.equal(JSON.stringify(outcomes).includes(oneUse),false);
});

test('ordinary TEST enrollment is fields-only unless signed and individually permitted for its payer',async t=>{
  for(const issue of ['unsigned','anonymous','changed','withdraw','consumed','missing']){
    const {calls,events,label,forms,outcomes}=await integrated(t,false,issue,'monthly');
    assert.deepEqual(forms,[],issue);
    assert.deepEqual(outcomes,[],issue);
    assert(!events.includes('claim'),issue);
    if(['unsigned','anonymous'].includes(issue)){
      assert.match(label,/without paying/);
      assert(!events.includes('profile'));
    }
    if(!['consumed','missing'].includes(issue))assert(!calls.some(c=>c.action==='complete'),issue);
  }
});

for(const option of ['monthly','prepaid'])test('approved proof mailbox '+option+' uses a fresh permit at both steps',async t=>{
  const {events,forms,outcomes,calls}=await integrated(t,false,'',option,true);
  assert.deepEqual(events,['permit','test_mode_status','profile','permit','test_mode_status','profile',
    'claim','sale','query','outcome']);
  assert.deepEqual(calls.map(c=>c.auth),[undefined,'Bearer fixture-1','Bearer fixture-2']);
  assert.equal(forms.length,1);
  assert.equal(forms[0].amount,option==='monthly'?'99.00':'267.00');
  assert.equal(forms[0].customer_vault,'add_customer');
  assert.equal(forms[0].email,undefined);
  assert.equal(forms[0].test_mode,'enabled');
  assert.equal(outcomes.length,1);
  assert.equal(outcomes[0].status,'paid');
});

test('proof mailbox cannot qualify a different payer, missing consent, missing permit or stale claim',async t=>{
  for(const issue of ['anonymous','unverified','other','qa','unbound','unsigned','revoked','changed','withdraw','consumed','wrongClaim']){
    const {events,forms,outcomes,label}=await integrated(t,false,issue,'monthly',true);
    assert.deepEqual(forms,[],issue);
    assert.deepEqual(outcomes,[],issue);
    if(['anonymous','unverified','other','qa','unbound','unsigned'].includes(issue)){
      assert.equal(label,null,issue);
      assert.deepEqual(events,issue==='unsigned'?['permit']:[],issue);
    }
    if(issue!=='wrongClaim')assert(!events.includes('claim'),issue);
  }
});

test('the mailbox exception only changes the two protected TEST enrollment calls',async()=>{
  const {enrollmentCheckoutEnvironment}=await testCheckoutModule();
  const config={CONTEXT:'deploy-preview',DEPLOY_PRIME_URL:origin,RVA_PAYMENTS_ORIGIN:origin,
    RVA_PAYMENTS_SUPABASE_URL:'https://'+scope.projectRef+'.supabase.co',RVA_PAYMENT_GATEWAY:'nmi',
    RVA_NMI_SANDBOX_MERCHANT_ID:'1376550',RVA_PAYMENTS_MODE:'sandbox',
    RVA_PAYMENTS_PROOF_RECIPIENTS:'qa@example.invalid,'+proofMailbox.toUpperCase(),
    RVA_PAYMENTS_SANDBOX_RECIPIENTS:fixturePayer};
  const body={consent:true,recurring_consent:true,enrollment_payment_option:'monthly',
    enrollment_initial_cents:9900,enrollment_monthly_cents:9900};
  const transport=()=>assert.fail('request gate must not call a network service');
  async function check(path,change={},overrides={},allowed=false){
    const values={...config,...overrides};
    const env={get:k=>values[k],transport};
    const req=new Request(origin+'/api/'+path,{method:'POST',headers:{origin,authorization:'Bearer offline'},
      body:JSON.stringify({...body,...change})});
    const result=await enrollmentCheckoutEnvironment(req,env);
    assert.equal(req.bodyUsed,false);
    assert.equal(result.transport,transport);
    assert.equal(result.get('RVA_PAYMENTS_PROOF_RECIPIENTS'),values.RVA_PAYMENTS_PROOF_RECIPIENTS);
    if(!allowed)assert.equal(result,env,path);
    else assert.equal(result.get('RVA_PAYMENTS_SANDBOX_RECIPIENTS'),fixturePayer+','+proofMailbox);
  }
  for(const action of ['begin','complete']) {
    const path='payments/'+action;
    await check(path,{}, {},true);
    for(const change of [{staff_checkout:true},{invoice_amount_cents:9900},{consent:false},{recurring_consent:false},
      {enrollment_initial_cents:26700},{enrollment_payment_option:'prepaid'},{enrollment_monthly_cents:10000}])
      await check(path,change);
    for(const overrides of [{CONTEXT:'production'},{DEPLOY_PRIME_URL:'https://other.invalid'},
      {RVA_PAYMENTS_ORIGIN:'https://other.invalid'},{RVA_PAYMENTS_MODE:'live'},
      {RVA_PAYMENT_GATEWAY:'other'},{RVA_NMI_SANDBOX_MERCHANT_ID:'other'},
      {RVA_PAYMENTS_SUPABASE_URL:'https://other.invalid'},{RVA_PAYMENTS_SANDBOX_RECIPIENTS:'qa@example.invalid'},
      {RVA_PAYMENTS_PROOF_RECIPIENTS:proofMailbox+','+proofMailbox}])await check(path,{},overrides);
  }
  for(const path of ['payments/summary','payments/refresh','payments/begin?staff_checkout=1',
    'payments/nmi-webhook','payments/staff-nmi-reverse','billing-subscriptions/checkout',
    'billing-subscriptions/complete'])await check(path);
});

test('ordinary TEST enrollment rejects nonmatching markers, prices, path, terms and absent auth',async t=>{
  const offer={invoice_amount_cents:undefined,testEnrollmentReady:true,enrollment_payment_option:'monthly',initial_amount_cents:9900};
  for(const [form,summary,options] of [
    [{testEnrollmentReady:false}], [{initial_amount_cents:26700}], [{enrollment_payment_option:'prepaid'}],
    [{invoice_amount_cents:9900}], [{},{post_commitment_behavior:'other'}], [{},{plan_code:'other'}],
    [{},{},{auth:false}], [{},{},{base:'https://another.invalid'}]
  ]){
    const {button,calls}=await checkout(t,false,{staff:false,option:'monthly',
      form:{...offer,...form},summary:{...enrollment,...summary},...options});
    assert.equal(button,null);
    assert(!calls.some(c=>c.action==='complete'));
  }
});

test('ordinary TEST enrollment shows the two prices independently and consents to the selected amount',async t=>{
  for(const option of ['monthly','prepaid']){
    const initial=option==='monthly'?9900:26700;
    const {w,button,calls}=await checkout(t,false,{staff:false,option,summary:enrollment,form:{
      invoice_amount_cents:undefined,testEnrollmentReady:true,enrollment_payment_option:option,initial_amount_cents:initial,
    }});
    const text=id=>w.document.getElementById(id).textContent;
    assert.ok(button);
    assert.match(text('payment-option-monthly-text'),/\$99\.00 CAD per month/);
    assert.match(text('payment-option-prepaid-text'),/\$267\.00 CAD up front for the first three months, then \$99\.00 CAD per month/);
    assert.match(text('payment-recurring-consent-text'),/\$99\.00 CAD each month/);
    assert.match(text('payment-consent-text'),option==='prepaid'?/\$267\.00 CAD for the first three months/:/\$99\.00 CAD/);
    if(option==='prepaid'){
      assert.match(text('payment-enrollment-terms'),/\$99\.00 CAD per month start in month four/);
      assert.match(text('payment-recurring-consent-text'),/after the first 3 months/);
    }
    assert.doesNotMatch(text('payment-details'),/deposit|267\.00 CAD (?:each|per) month|monthly payments totaling/i);
    assert.equal(calls.at(-1).body.enrollment_initial_cents,initial);
    assert.equal(calls.at(-1).body.enrollment_monthly_cents,9900);
  }
});

test('stale CAD enrollment prices are not payable and cannot be silently repriced',async t=>{
  const obsolete=8900;
  const stale={...enrollment,monthly_amount_cents:obsolete,scheduled_cents:obsolete,
    schedule:[{...enrollment.schedule[0],amount_cents:obsolete}],
    enrollment_payment_options:{...enrollment.enrollment_payment_options,
      monthly:{initial_amount_cents:obsolete,prepaid_months:1}}};
  const {calls,w}=await checkout(t,false,{staff:false,option:'monthly',summary:stale});
  assert.equal(w.document.getElementById('payment-details').hidden,true);
  assert.deepEqual(calls.map(c=>c.action),['summary']);

  const {invoiceCheckout}=await import('../netlify/nmi-billing-preview-functions/_shared/test-sale.mts');
  const env={get:k=>['DEPLOY_PRIME_URL','RVA_PAYMENTS_ORIGIN'].includes(k)?origin:undefined};
  const checkoutHandler=invoiceCheckout(env,env);
  let permits=0;
  for(const [option,initial,monthly] of [['monthly',obsolete,obsolete],['prepaid',26700,obsolete],
    ['prepaid',26700,undefined],['prepaid',9900,9900]]){
    await assert.rejects(checkoutHandler({action:'complete',staffCheckout:false,
      context:{product:'program_plan',plan:'monthly',country:'CA',currency:'CAD',payer_email:'fixture@example.invalid',
        amount_cents:initial,enrollment_payment_option:option},
      checkoutInput:{actor_id:crypto.randomUUID(),actor_email:'fixture@example.invalid',provider_mode:'sandbox',
        recurring_consent:true,enrollment_payment_option:option,enrollment_monthly_cents:monthly,enrollment_initial_cents:initial},
      rpc:async()=>{permits++;return {qualified:false};},
    }),/payments_unavailable/);
  }
  assert.equal(permits,0);
});
