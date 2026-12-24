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
test('checkout configuration status is origin-specific and never returns settings',async()=>{
  assert.equal(checkoutAvailability(new Request(route),env()).status,204);
  for (const key of Object.keys(bindings)){
    const r=checkoutAvailability(new Request(route),env({[key]:''}));
    assert.equal(r.ok,false,key);
    assert.equal(await r.text(),'');
    assert.match(r.headers.get('cache-control'),/no-store/);
  }
  assert.equal(checkoutAvailability(new Request(route),env({RVA_NMI_LIVE_CAD_PROCESSOR_ID:'1'})).status,503);
  assert.equal(checkoutAvailability(new Request('https://example.invalid/'),env()).status,404);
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
