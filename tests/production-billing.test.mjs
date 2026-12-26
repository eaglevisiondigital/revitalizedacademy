import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checkoutAvailability,checkCadIssue,checkCadEnrollment} from '../netlify/functions/_shared/production-billing.mjs';
import {paymentApp} from '../netlify/functions/_shared/payments.mjs';

const origin='https://revitalizedacademy.com';
const route=origin+'/api/payments/availability';
const bindings={
  CONTEXT:'production', SITE_ID:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',
  RVA_PAYMENT_GATEWAY:'nmi', RVA_PAYMENTS_MODE:'live', RVA_PAYMENTS_ENABLED:'true',
  RVA_PAYMENTS_ORIGIN:origin,RVA_PAYMENTS_SUPABASE_URL:'https://voalfpxiyznnqfcqcymd.supabase.co',
  RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY:'role-fixture', RVA_PAYMENTS_SUPABASE_ANON_KEY:'public-fixture',
  RVA_NMI_LIVE_API_KEY:'api-fixture', RVA_NMI_LIVE_TOKENIZATION_KEY:'token-fixture',
  RVA_NMI_LIVE_WEBHOOK_SIGNING_KEY:'signing-fixture', RVA_NMI_LIVE_CAD_PROCESSOR_ID:'8520429',
};
const env=(overrides={})=>({get:k=>({...bindings,...overrides})[k]});
const runtime={site:{id:bindings.SITE_ID},deploy:{context:'production',published:true}};
test('availability requires a published production invocation even when build variables are present',()=>{
  const req=new Request(route);
  for(const untrusted of [undefined, {}, {site:runtime.site,deploy:{...runtime.deploy,published:false}},
    {site:{id:'another site'},deploy:runtime.deploy}, {site:runtime.site,deploy:{...runtime.deploy,context:'deploy-preview'}}]){
    assert.equal(checkoutAvailability(req,env(),untrusted).status,404);
  }
  assert.equal(checkoutAvailability(req,env({SITE_ID:undefined,CONTEXT:undefined}),runtime).status,204);
  assert.equal(checkoutAvailability(req,env({SITE_ID:'elsewhere'}),runtime).status,404);
  assert.equal(checkoutAvailability(req,env({CONTEXT:'branch-deploy'}),runtime).status,404);
});
test('checkout configuration status is origin-specific and never returns settings',async()=>{
  assert.equal(checkoutAvailability(new Request(route),env(),runtime).status,204);
  for (const key of Object.keys(bindings).filter(k=>!['SITE_ID','CONTEXT'].includes(k))){
    const r=checkoutAvailability(new Request(route),env({[key]:''}),runtime);
    assert.equal(r.ok,false,key);
    assert.equal(await r.text(),'');
    assert.match(r.headers.get('cache-control'),/no-store/);
  }
  assert.equal(checkoutAvailability(new Request(route),env({RVA_NMI_LIVE_CAD_PROCESSOR_ID:'1'}),runtime).status,503);
  assert.equal(checkoutAvailability(new Request('https://example.invalid/'),env(),runtime).status,404);
  assert.equal(checkoutAvailability(new Request(route,{method:'POST'}),env()).status,405);
});
const product='program_plan';
const terms=[
  ['monthly_99',9900,1,3],['3_month',26700,3,3],['6_month',47400,6,6],['annual',82800,12,12],
];
function quote([suffix,cents,months,minimum]){
  return {product,plan_code:'holistic_foundations_'+suffix,currency:'CAD',market_code:'CA',plan:'monthly',
    monthly_amount_cents:cents,billing_interval_months:months,minimum_commitment_months:minimum,
    minimum_contract_amount_cents:cents*minimum/months,provider_mode:'live',merchant_route:'CA_NMI'};
}
for(const row of terms)test('exact CAD price, period, minimum and claimed amount '+row[0],()=>{
  const s=quote(row);
  const c={amount_cents:row[1],product,currency:'CAD',country:'CA',plan:s.plan};
  checkCadIssue({plan_code:s.plan_code,total_cents:row[1],mode:s.plan});
  checkCadEnrollment(s,c);
  for(const k of Object.keys(s))assert.throws(()=>checkCadEnrollment({...s,[k]:null},c),/plan_not_available/);
  for(const k of Object.keys(c))assert.throws(()=>checkCadEnrollment(s,{...c,[k]:null}),/plan_not_available/);
  for(const wrong of [8900,0,1,10000,94800,row[1]+1]) {
    assert.throws(()=>checkCadIssue({plan_code:s.plan_code,total_cents:wrong,mode:s.plan}),/plan_not_available/);
    assert.throws(()=>checkCadEnrollment(s,{...c,amount_cents:wrong}),/plan_not_available/);
  }
});
const payer='fixture@example.invalid';
async function submit({identity=payer, consent=true, saved=true, changedQuote=false, changedClaim=false,quoteRow=terms[0]}={}){
  const calls=[];
  const context={product,plan:'monthly',payer_email:payer,country:'CA',currency:'CAD',amount_cents:quoteRow[1]};
  const app=paymentApp(env(),{
    fetcher:async(url,opts)=>{
      if(url.endsWith('/auth/v1/user'))return Response.json({email:identity,email_confirmed_at:'2026-11-01',id:'member-fixture'});
      const {p_action:action}=JSON.parse(opts.body);
      calls.push(action);
      if(action==='context')return Response.json(context);
      if(action==='summary')return Response.json({...quote(quoteRow),...(changedQuote?{minimum_contract_amount_cents:1}:{})});
      if(action==='claim')return Response.json({...context,attempt:{...context,provider_mode:'live',amount_cents:changedClaim?8900:context.amount_cents}});
      throw new Error('Unexpected call');
    },
    nmiProviderFactory:()=>({cardForm:()=>({}),sale:async()=>{calls.push('sale');throw Error('No submission permitted in this test');}}),
  });
  const res=await app.handle(new Request(origin+'/api/payments/complete',{method:'POST',headers:{Origin:origin,...(identity?{Authorization:'Bearer fixture'}:{})},
    body:JSON.stringify({token:'x'.repeat(43),payment_token:'local-token',consent,recurring_consent:saved})}));
  return {calls,status:res.status,reason:(await res.json()).error};
}
test('a link, a different member, missing consent or drift never reaches a sale',async()=>{
  for(const quoteRow of terms){
    for(const [overrides,expected] of [[{identity:''},403],[{identity:'other@example.invalid'},403],
        [{consent:false},400],[{saved:false},400],[{changedQuote:true},409],[{changedClaim:true},409]]){
      const result=await submit({...overrides,quoteRow});
      assert.equal(result.status,expected,result.reason);
      assert.equal(result.calls.includes('claim'),Boolean(overrides.changedClaim));
      assert.equal(result.calls.includes('sale'),false);
    }
  }
});

for(const row of terms)test('verified CAD agreement through first sale and saved method outcome '+row[0],async()=>{
  const session='Bearer signed-fixture';
  const submitted=[], recorded=[], calls=[];
  const context={product,plan:'monthly',payer_email:payer,country:'CA',region:'ON',currency:'CAD',amount_cents:row[1]};
  const app=paymentApp(env(),{fetcher:async(url,opts)=>{
    if(url.endsWith('/auth/v1/user')){
      assert.equal(opts.headers.Authorization,session);
      return Response.json({email:payer,email_confirmed_at:'2026-11-01',id:'fixture-member'});
    }
    if(url.endsWith('/api/transact.php')){
      submitted.push(Object.fromEntries(opts.body));
      return new Response('response=1&response_code=100&type=sale&transactionid=12345&orderid=local-fixture&customer_vault_id=private-fixture');
    }
    const {p_action:action,p_data:data}=JSON.parse(opts.body);
    calls.push(action);
    if(action==='summary')return Response.json(quote(row));
    if(action==='context'||action==='claim'){
      assert.equal(data.actor_id,'fixture-member');
      assert.equal(data.actor_email,payer);
      assert.equal(data.consent_version,'payments-v1');
      assert.equal(data.recurring_consent,true);
      if(action==='context')return Response.json(context);
      return Response.json({...context,attempt:{...context,reference:'local-fixture',provider_mode:'live'}});
    }
    if(action==='outcome'){
      recorded.push(data);
      return Response.json({status:data.status});
    }
    throw Error('unexpected outbound call');
  }});
  for(const step of ['begin','complete']){
    const res=await app.handle(new Request(origin+'/api/payments/'+step,{method:'POST',
      headers:{Origin:origin,Authorization:session},
      body:JSON.stringify({token:'a'.repeat(43),payment_token:'local-token',consent:true,recurring_consent:true})}));
    const response=await res.json();
    assert.equal(res.status,200,response.error);
    if(step==='begin')assert.equal(submitted.length,0);
    assert.ok(!JSON.stringify(response).includes('private-fixture'));
  }
  assert.equal(submitted.length,1);
  assert.equal(submitted[0].amount,(row[1]/100).toFixed(2));
  assert.equal(submitted[0].currency,'CAD');
  assert.equal(submitted[0].customer_vault,'add_customer');
  assert.equal(submitted[0].billing_method,'initial_recurring');
  assert.equal(recorded.length,1);
  assert.equal(recorded[0].vault_id,'private-fixture');
  assert.equal(recorded[0].amount_cents,row[1]);
  assert.equal(calls.filter(action=>action==='claim').length,1);
});
