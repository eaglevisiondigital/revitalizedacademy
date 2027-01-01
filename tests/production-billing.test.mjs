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
  RVA_NMI_LIVE_MERCHANT_ID:'1373228', RVA_NMI_LIVE_WEBHOOK_SIGNING_KEY:'signing-fixture', RVA_NMI_LIVE_CAD_PROCESSOR_ID:'8520429',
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

for(const currency of ['CAD','USD']) for(const row of terms)test('verified '+currency+' agreement through first sale and saved method outcome '+row[0],async()=>{
  const session='Bearer signed-fixture';
  const submitted=[], recorded=[], calls=[];
  const country=currency==='CAD'?'CA':'US';
  const context={product,plan:'monthly',payer_email:payer,country,region:country==='US'?'NY':'ON',currency,amount_cents:row[1]};
  const app=paymentApp(env({RVA_NMI_LIVE_USD_PROCESSOR_ID:'fixture-us'}),{fetcher:async(url,opts)=>{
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
    if(action==='summary')return Response.json({...quote(row),currency,market_code:country,merchant_route:country+'_NMI'});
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
  assert.equal(submitted[0].currency,currency);
  assert.equal(submitted[0].processor_id,currency==='USD'?'fixture-us':'elavonemv');
  assert.equal(submitted[0].customer_vault,'add_customer');
  assert.equal(submitted[0].billing_method,'initial_recurring');
  assert.equal(recorded.length,1);
  assert.equal(recorded[0].vault_id,'private-fixture');
  assert.equal(recorded[0].amount_cents,row[1]);
  assert.equal(calls.filter(action=>action==='claim').length,1);
});

async function invoiceFixture({settings = {}, claim = {}, token = 'fixture-checkout-token',
  reply = {response: '1', response_code: '100', transactionid: '12345'}, currency = 'CAD'} = {}) {
  const wire = [], writes = [], steps = [];
  const context = {product: 'custom', plan: 'one_time', currency, amount_cents: 100,
    country: currency === 'CAD' ? 'CA' : 'US', payer_email: payer};
  const attempt = {provider_mode: 'live', reference: 'invoice-fixture', currency, amount_cents: 100};
  const app = paymentApp(env({RVA_NMI_LIVE_MERCHANT_ID: '1373228', RVA_NMI_LIVE_USD_PROCESSOR_ID: 'usd-fixture', ...settings}), {
    fetcher: async (url, options) => {
      if (options.body instanceof URLSearchParams) {
        steps.push('sale');
        wire.push({url, fields: Object.fromEntries(options.body)});
        return new Response(new URLSearchParams({type: 'sale', ...reply}));
      }
      const {p_action, p_data} = JSON.parse(options.body);
      steps.push(p_action);
      if (p_action === 'context') return Response.json(context);
      if (p_action === 'claim') return Response.json({...context, attempt: {...attempt, ...claim}});
      if (p_action === 'outcome') {
        writes.push(p_data);
        return Response.json({...p_data, status: p_data.status === 'paid' ? 'succeeded' : p_data.status});
      }
      if (p_action === 'summary') return Response.json({
        ...context, merchant_route: context.country + '_NMI', status: writes[0].status,
      });
      throw Error('Unexpected fixture request');
    },
  });
  const result = await app.handle(new Request(origin + '/api/payments/complete', {
    method: 'POST', headers: {Origin: origin},
    body: JSON.stringify({token: 'x'.repeat(43), consent: true, payment_token: token,
      currency: 'USD', amount_cents: 9999, liveCadInvoice: false}),
  }));
  return {status: result.status, body: await result.json(), wire, writes, steps};
}

test('Canadian invoice maps the configured instance to the sale processor ID once', async () => {
  const {status, body, wire, steps, writes} = await invoiceFixture();
  assert.equal(status, 200);
  assert.deepEqual(steps, ['context', 'claim', 'sale', 'outcome', 'summary']);
  assert.equal(wire[0].url, 'https://secure.nmi.com/api/transact.php');
  assert.deepEqual(wire[0].fields, {
    type: 'sale', security_key: 'api-fixture', payment: 'creditcard', orderid: 'invoice-fixture',
    amount: '1.00', currency: 'CAD', processor_id: 'elavonemv', country: 'CA', email: payer,
    payment_token: 'fixture-checkout-token',
  });
  assert.equal(writes[0].provider_transaction_id, '12345');
  assert.equal(body.payment_outcome, 'succeeded');
  assert.equal(body.payment_issue, undefined);
  assert.equal(writes[0].gateway_diagnostics, undefined);
});

test('a USD invoice keeps its own processor', async () => {
  const {wire, body} = await invoiceFixture({currency: 'USD'});
  assert.equal(wire[0].fields.processor_id, 'usd-fixture');
  assert.equal(body.payment_outcome, 'succeeded');
});

test('unknown CAD merchant or instance stops before claim', async () => {
  for (const settings of [{RVA_NMI_LIVE_MERCHANT_ID: undefined}, {RVA_NMI_LIVE_MERCHANT_ID: 'other'},
    {RVA_NMI_LIVE_CAD_PROCESSOR_ID: undefined}, {RVA_NMI_LIVE_CAD_PROCESSOR_ID: 'elavonemv'},
    {RVA_NMI_LIVE_CAD_PROCESSOR_ID: 'other'}]) {
    const result = await invoiceFixture({settings});
    assert.equal(result.status, 503);
    assert.deepEqual(result.steps, ['context']);
  }
});

test('a changed CAD invoice claim cannot be submitted', async () => {
  for (const claim of [{amount_cents: 101}, {currency: 'USD'}, {provider_mode: 'sandbox'}]) {
    const result = await invoiceFixture({claim});
    assert.equal(result.status, 409);
    assert.deepEqual(result.steps, ['context', 'claim']);
  }
});

test('a USD quote cannot turn into a CAD invoice during claim', async () => {
  const result = await invoiceFixture({currency: 'USD', claim: {currency: 'CAD'}});
  assert.equal(result.status, 409);
  assert.deepEqual(result.steps, ['context', 'claim']);
});

test('a missing payment token does not create an attempt', async () => {
  const result = await invoiceFixture({token: ''});
  assert.equal(result.status, 400);
  assert.deepEqual(result.steps, []);
});

for (const [response, code, text, kind, hint] of [
  ['3', '300', 'Invalid processor ID', 'processing_error', 'processor'],
  ['3', '300', 'Invalid payment_token', 'processing_error', 'tokenization'],
  ['3', '300', 'Invalid security key', 'processing_error', 'account'],
  ['3', '300', 'Unsupported currency', 'processing_error', 'currency'],
  ['3', '300', 'Missing field', 'processing_error', 'request_fields'],
  ['3', '300', '', 'processing_error', 'unspecified'],
  ['2', '300', 'Error', 'processing_error', 'unspecified'],
  ['3', '200', 'Error', 'processing_error', 'unspecified'],
  ['2', '200', 'Declined', 'decline', 'unspecified'],
]) test('invoice response ' + response + '/' + code + ' stores only ' + kind + ' and ' + hint, async () => {
  const {wire, writes, body, status} = await invoiceFixture({reply: {
    response, response_code: code, transactionid: '0', responsetext: text + ' private-fixture',
  }});
  assert.equal(status, 200);
  assert.equal(wire.length, 1);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].failure_code, 'nmi_' + code);
  assert.equal(writes[0].provider_transaction_id, null);
  assert.deepEqual(writes[0].gateway_diagnostics, {response, kind, hint});
  assert.equal(body.payment_issue, kind);
  assert.equal(body.gateway_diagnostics, undefined);
  assert.doesNotMatch(JSON.stringify([writes, body]), /private-fixture|fixture-checkout-token|api-fixture/);
});

test('a possible duplicate goes to review without another sale', async () => {
  const {wire, status, writes} = await invoiceFixture({reply: {
    response: '3', response_code: '300', responsetext: 'Duplicate transaction',
  }});
  assert.equal(status, 503);
  assert.equal(wire.length, 1);
  assert.equal(writes[0].status, 'review');
  assert.equal(writes[0].gateway_diagnostics, undefined);
});
