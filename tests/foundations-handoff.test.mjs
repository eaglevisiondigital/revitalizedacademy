import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {setImmediate as settle} from 'node:timers/promises';
import {JSDOM} from 'jsdom';
import {paymentApp} from '../netlify/functions/_shared/payments.mjs';
import {tokenHash} from '../netlify/functions/_shared/payment-domain.mjs';

const read = path => readFileSync(new URL('../'+path, import.meta.url),'utf8');
const page = read('member/onboarding/index.html');
const script = read('member/onboarding/onboarding.js');
const origin = 'https://deploy-preview-42--revitalizedacademy.netlify.app';
const project = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
const id = '11111111-1111-4111-8111-111111111111';
const user = {id:'member-fixture', email:'member@example.invalid', email_confirmed_at:'2026-01-01'};
const config = {
  RVA_PAYMENTS_ORIGIN:origin, RVA_PAYMENTS_PREVIEW_ORIGIN:origin, DEPLOY_PRIME_URL:origin,
  SITE_ID:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06', CONTEXT:'deploy-preview',
  RVA_PAYMENTS_SUPABASE_URL:project, RVA_PAYMENT_GATEWAY:'nmi',
  RVA_PAYMENTS_MODE:'sandbox', RVA_PAYMENTS_ENABLED:'true', RVA_PAYMENTS_SANDBOX_RECIPIENTS:user.email,
  RVA_PAYMENTS_SUPABASE_ANON_KEY:'local', RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY:'local',
  RVA_NMI_SANDBOX_API_KEY:'local', RVA_NMI_SANDBOX_TOKENIZATION_KEY:'local',
  RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY:'local', RVA_NMI_SANDBOX_CAD_PROCESSOR_ID:'local', RVA_NMI_SANDBOX_USD_PROCESSOR_ID:'local',
};
const cases = [['monthly_99',9900],['3_month',26700],['6_month',47400],['annual',82800]];
const tier = ([suffix,cents])=>({
  program_code:'holistic-foundations',program_name:'Holistic Foundations',
  plan_code:'holistic_foundations_'+suffix,activation_id:id,amount_cents:cents,
  payment_satisfied:false,billing_choice:'monthly',currency:'CAD',payment_status:'pending'
});

async function render(t,{row=tier(cases[0]),settings={},rpc={},failure=false,changed=false,
    sessionUser=user,confirmed=true,access='onboarding',responsePath=null}={}){
  const dom=new JSDOM(page,{url:origin+'/member/onboarding/',runScripts:'outside-only'});
  const {window:w}=dom;
  t.after(()=>w.close());
  let requests=0,issued=0,other=0,digest,changedSession;
  const app=paymentApp({get:k=>({...config,...settings})[k]},{
    nmiProviderFactory(){other++; throw Error('no provider');},
    async fetcher(url,opts){
      if(url===project+'/auth/v1/user'&&opts.headers.Authorization==='Bearer synthetic')
        return Response.json(confirmed?user:{id:user.id});
      if(url!==project+'/rest/v1/rpc/foundations_checkout'){other++;throw Error('out of scope');}
      const input=JSON.parse(opts.body);
      assert.deepEqual(input,{p_actor:user.id,p_activation:id,p_mode:'sandbox',p_currencies:['CAD','USD'],p_token_hash:input.p_token_hash});
      assert.match(input.p_token_hash,/^[0-9a-f]{64}$/);
      issued++;
      digest=input.p_token_hash;
      if(failure)return Response.json({message:'plan_not_available'},{status:400});
      return Response.json({activation_id:id,plan_code:row.plan_code,amount_cents:row.amount_cents,
        currency:row.currency,merchant_route:row.currency==='CAD'?'CA_NMI':'US_NMI',provider_mode:'sandbox',...rpc});
    }
  });
  w.RVA_ENV={supabaseUrl:project,supabaseKey:'local'};
  w.supabase={createClient:()=>({
    auth:{getUser:async()=>({data:{user}}),onAuthStateChange:fn=>{changedSession=fn;},
       getSession:async()=>({data:{session:{user:sessionUser,access_token:'synthetic'}}})},
    rpc:async name=>({data:name==='my_onboarding_context'?{
      access_state:access,full_access:false,enrollments:[row],agreements:[]}:[]})
  })};
  w.fetch=async (path,opts)=>{
    requests++;
    assert.equal(path,'/api/payments/foundations-checkout');
    assert.deepEqual(JSON.parse(opts.body),{activation_id:id});
    const result=await app.handle(new Request(origin+path,{...opts,headers:{...opts.headers,Origin:origin}}));
    assert.match(result.headers.get('cache-control'),/no-store/);
    if(changed)changedSession('SIGNED_OUT',null);
    if(responsePath)return Response.json({...await result.json(),path:responsePath});
    return result;
  };
  w.eval(script);
  await settle();await settle();
  assert.equal(other,0);
  const path=w.document.querySelector('a.pay-now')?.getAttribute('href');
  return {requests,issued,digest,path};
}

for(const currency of ['CAD','USD']) for(const c of cases)test('onboarding delivers same-origin checkout for '+currency+' '+c[0],async t=>{
  const result=await render(t,{row:{...tier(c),currency}});
  assert.equal(result.requests,1);assert.equal(result.issued,1);
  assert.match(result.path,/^\/pay\/[A-Za-z0-9_-]{43}$/);
  assert.equal(tokenHash(result.path.slice(5)),result.digest);
});
for(const [name,changes] of Object.entries({
  coaching:{program_code:'coaching'},unavailableCurrency:{currency:'GBP'},historical:{amount_cents:10000},
  paid:{payment_satisfied:true},catalog:{catalog_only:true},existing:{payment_url:'/pay/already-issued'},
  paused:{access_status:'suspended'},status:{payment_status:'failed'},noActivation:{activation_id:null}
}))test('no automatic issue for '+name,async t=>{
  assert.equal((await render(t,{row:{...tier(cases[0]),...changes}})).requests,0);
});
for(const [name,changes] of Object.entries({
  missingAgreement:{failure:true},changedSession:{changed:true},unconfirmed:{confirmed:false},
  differentAccount:{sessionUser:{id:'other'}},unavailable:{settings:{RVA_PAYMENTS_ENABLED:'false'}},
  wrongGateway:{settings:{RVA_PAYMENT_GATEWAY:'different'}},wrongRoute:{rpc:{merchant_route:'other'}},
  drift:{rpc:{amount_cents:26700}},wrongPlan:{rpc:{plan_code:'holistic_foundations_3_month',amount_cents:26700}},
  crossCurrency:{rpc:{currency:'USD',merchant_route:'US_NMI'}},wrongMode:{rpc:{provider_mode:'live'}},otherEnrollment:{rpc:{activation_id:'wrong'}},
  unsafeLink:{responsePath:'https://external.invalid/pay/'+'a'.repeat(43)},inactive:{access:'inactive'}
}))test('withholds link for '+name,async t=>{
  const result=await render(t,changes);
  assert.equal(result.path,undefined);
  if(['unconfirmed','differentAccount','unavailable','wrongGateway','inactive'].includes(name))
    assert.equal(result.issued,0);
});

for(const plan of ['holistic-foundations','coaching'])test('thank-you next step for '+plan, async t=>{
  const dom=new JSDOM(read('enrollment-thank-you.html'),{url:origin+'/enrollment-thank-you.html',runScripts:'outside-only'});
  const w=dom.window;
  t.after(()=>w.close());
  w.sessionStorage.setItem('ra_enrollment_context_v2',JSON.stringify({selected_plan_code:plan}));
  w.eval([...w.document.scripts].find(s=>s.textContent.includes('ra_enrollment_context_v2')).textContent);
  await settle();
  const next=w.document.querySelector('#ra-next-actions a');
  assert.equal(next.getAttribute('href'),plan==='coaching'?'/member/onboarding/':'/member/onboarding/#payment');
  assert.equal(next.textContent,plan==='coaching'?'Review issued agreements':'Continue to agreement and payment');
  assert.equal(w.document.querySelector('a[href^="/pay/"]'),null);
});

for(const currency of ['CAD','USD']) for(const [index,[suffix,cents]] of cases.entries())
test('checkout retains payer session for '+currency+' '+suffix+' and offers return after payment',async t=>{
  const market=currency==='CAD'?'CA':'US';
  const months=[1,3,6,12][index];
  const term=months===1?3:months;
  const summary={...tier([suffix,cents]),product:'program_plan',plan:'monthly',currency,market_code:market,
    merchant_route:market+'_NMI',provider_mode:'live',billing_interval_months:months,
    monthly_amount_cents:cents,minimum_commitment_months:term,minimum_contract_amount_cents:cents*term/months,
    recurring_state:'not_started',status:'pending',paid_cents:0,scheduled_cents:cents,contract_total_cents:null,
    schedule:[{number:1,status:'pending',amount_cents:cents,due_at:'2020-01-01'}]};
  const {window:w}=new JSDOM(read('pay/index.html'),{url:origin+'/pay/'+'x'.repeat(43),runScripts:'outside-only'});
  t.after(()=>w.close());
  const calls=[];
  let submit;
  w.RVA_PUBLIC_CONFIG={environment:'production'};
  w.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{access_token:'synthetic'}}})}})};
  w.RVANmiCard={mount:async(el,config,options)=>{submit=options.onToken;}};
  w.fetch=async(url,{headers,body})=>{
    const step=url.split('/').at(-1);
    calls.push([step,Boolean(headers.Authorization),Boolean(JSON.parse(body).recurring_consent)]);
    if(step==='summary')return Response.json(summary);
    if(step==='begin')return Response.json({gateway:'nmi'});
    if(step==='complete')return Response.json({...summary,status:'paid',paid_cents:cents,recurring_state:'active',
      schedule:[{...summary.schedule[0],status:'paid'}]});
    throw Error('Unexpected network call');
  };
  w.eval(read('js/foundations-pricing.js'));
  w.eval(read('pay/payment.js'));
  await settle();
  const el=id=>w.document.getElementById(id);
  assert.equal(el('payment-begin').hidden,false);
  assert.equal(el('payment-enrollment-return').hidden,true);
  el('consent').click();
  el('recurring-consent').click();
  el('payment-begin').click();
  await settle();
  await submit('synthetic');
  await settle();
  assert.deepEqual(calls,[['summary',false,false],['begin',true,true],['complete',true,true]]);
  assert.equal(el('payment-begin').hidden,true);
  assert.equal(el('payment-enrollment-return').hidden,false);
  assert.equal(el('payment-enrollment-return').getAttribute('href'),'/member/onboarding/');
});
