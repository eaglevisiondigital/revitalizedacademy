import {test} from 'node:test';import assert from 'node:assert/strict';import {createHmac} from 'node:crypto';
import {cents,decimal,equalSplit,validatePlan,newToken,tokenHash,PaymentError} from '../netlify/functions/_shared/payment-domain.mjs';
import {paymentApp} from '../netlify/functions/_shared/payments.mjs';
import {handleBillingSubscriptions} from '../netlify/functions/_shared/billing-subscriptions.mjs';
import {coachingMembershipApp} from '../netlify/functions/_shared/coaching-membership.mjs';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import {nmiGateway,validNmiToken} from '../netlify/functions/_shared/nmi.mjs';
import {nmiWebhook} from '../netlify/functions/_shared/nmi-webhook.mjs';
import {recordNmiOutcome} from '../netlify/functions/_shared/nmi-outcomes.mjs';
import {runNmiEnrollmentRenewal} from '../netlify/functions/_shared/nmi-enrollment-renewals.mjs';
import {gateway as paymentGateway,gatewayName,requireEnrollmentNmi} from '../netlify/functions/_shared/payment-gateway.mjs';
import {paymentEnvironment,paymentMode} from '../netlify/functions/_shared/payment-rpc.mjs';
const origin='https://beta.revitalizedacademy.com',values={RVA_PAYMENTS_ORIGIN:origin,RVA_PAYMENTS_SUPABASE_URL:'https://bvooallokgfktssadsrv.supabase.co',RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY:'local-service-fixture',RVA_PAYMENTS_SUPABASE_ANON_KEY:'local-public-fixture',RVA_PAYMENTS_MODE:'sandbox',RVA_PAYMENTS_SANDBOX_RECIPIENTS:'local@example.invalid',RVA_PAYMENTS_ENABLED:'true'},env={get:k=>values[k]};
const json=j=>new Response(JSON.stringify(j),{status:200,headers:{'Content-Type':'application/json'}});
const req=(action,body={},headers={})=>new Request(origin+'/api/payments/'+action,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
const plan={product:'coaching',country:'CA',currency:'CAD',route:'CA_NMI',mode:'installments',total_cents:10001,schedule:[{amount_cents:5001,due_at:new Date().toISOString()},{amount_cents:5000,due_at:new Date(Date.now()+86400000).toISOString()}]};
test('cent conversion rejects rounding, malformed and negative amounts',()=>{assert.equal(cents('89.00'),8900);assert.equal(decimal(5000),'50.00');for(const v of ['0','1.001','-1','1e3',null,'',NaN])assert.throws(()=>cents(v));});
test('equal splits balance every approved count without fractional cents',()=>{for(const n of [2,3,4])assert.equal(equalSplit(10001,n).reduce((a,b)=>a+b),10001);assert.deepEqual(equalSplit(10001,3),[3334,3334,3333]);});
test('plans enforce exact sum, ordering and market-route isolation',()=>{assert.equal(validatePlan(plan).total_cents,10001);for(const extra of [{total_cents:10000},{country:'US'},{currency:'USD'},{product:'webinar'},{schedule:[...plan.schedule].reverse()}])assert.throws(()=>validatePlan({...plan,...extra}));const us={...plan,country:'US',currency:'USD',route:'US_NMI'};assert.equal(validatePlan(us).currency,'USD');assert.throws(()=>validatePlan({...plan,country:'GB',currency:'GBP'}));assert.throws(()=>validatePlan({...plan,route:'external'}));});
test('secure payment credentials are random 256-bit tokens hashed for persistence',()=>{const a=newToken(),b=newToken();assert.notEqual(a,b);assert.equal(tokenHash(a).length,64);assert.throws(()=>tokenHash('guess'));});
test('environment mismatch prevents any network call or cross-environment service credential use',()=>{assert.throws(()=>paymentApp({get:k=>k==='RVA_PAYMENTS_SUPABASE_URL'?'https://voalfpxiyznnqfcqcymd.supabase.co':values[k]}),/environment_mismatch/);});
test('sandbox and live credential namespaces and origins cannot be crossed',async()=>{const production={...values,RVA_PAYMENTS_ORIGIN:'https://revitalizedacademy.com',RVA_PAYMENTS_SUPABASE_URL:'https://voalfpxiyznnqfcqcymd.supabase.co'};const app=paymentApp({get:k=>production[k]},{fetcher:async(u,o)=>{const b=JSON.parse(o.body);return json(b.p_action==='configuration'?{enabled:true,canadian_currency_verified:true,provider_mode:'sandbox'}:{});}});assert.equal((await app.handle(new Request('https://revitalizedacademy.com/api/payments/begin',{method:'POST',headers:{Origin:'https://revitalizedacademy.com','Content-Type':'application/json'},body:JSON.stringify({token:newToken(),consent:true})}))).status,503);assert.throws(()=>paymentGateway({get:k=>k==='RVA_PAYMENTS_MODE'?'live':k==='RVA_PAYMENTS_ENABLED'?'true':values[k]}),/provider_not_configured/);});
test('foreign origin rejected before database/provider request',async()=>{let calls=0;const a=paymentApp(env,{fetcher:async()=>{calls++;throw Error();}});assert.equal((await a.handle(req('summary',{token:newToken()},{Origin:'https://other.invalid'}))).status,403);assert.equal(calls,0);});
test('staff action requires independently verified identity and uses user JWT for database authorization',async()=>{const calls=[],app=paymentApp(env,{fetcher:async(u,o)=>{calls.push({u,o});if(u.endsWith('/auth/v1/user'))return json({id:'local-user',email:'local@example.invalid',email_confirmed_at:'2026-01-01'});return json([]);}});assert.equal((await app.handle(req('staff-list',{contact_id:'local'}))).status,401);assert.equal((await app.handle(req('staff-list',{contact_id:'local'},{Authorization:'Bearer local-user-jwt'}))).status,200);assert.equal(calls[1].o.headers.Authorization,'Bearer local-user-jwt');});

const nmiEnv = (overrides = {}) => ({get(name) {
  if (Object.hasOwn(overrides, name)) return overrides[name];
  if (/^RVA_NMI_SANDBOX_(API_KEY|TOKENIZATION_KEY|CAD_PROCESSOR_ID|USD_PROCESSOR_ID)$/.test(name)) return name;
  return env.get(name);
}});

function nmiStub(...replies) {
  const calls = [];
  const fetcher = async (url, options) => {
    calls.push({url, options, form: Object.fromEntries(options.body.entries())});
    return new Response(new URLSearchParams(replies.shift()));
  };
  return {calls, fetcher};
}

const nmiSale = {reference: 'rva-order-1', amountCents: 8900, currency: 'CAD', paymentToken: 'checkout-fixture-token'};
const nmiApproval = (type, id, extra = {}) => ({type, transactionid: id, response: '1', response_code: '100', ...extra});

test('the only gateway is NMI and invalid configuration fails closed', () => {
  assert.equal(gatewayName(nmiEnv()), 'nmi');
  assert.equal(paymentGateway(nmiEnv({RVA_PAYMENT_GATEWAY:'nmi'})).name, 'nmi');
  assert.throws(() => paymentGateway(nmiEnv(), () => assert.fail('unexpected gateway call'), 'authorize_net'), /provider_not_configured/);
  for (const value of ['', 'authorize_net', 'stripe', 'paypal', 'unknown']) {
    const config = nmiEnv({RVA_PAYMENT_GATEWAY:value});
    assert.throws(() => paymentGateway(config), /provider_not_configured/);
    assert.throws(() => requireEnrollmentNmi(config,'CAD'), /provider_not_configured/);
  }
});

function billingPreviewFixture() {
  const scope = JSON.parse(readFileSync(new URL('../config/nmi-billing-preview.json', import.meta.url)));
  const alias = 'https://deploy-preview-' + scope.review + '--' + scope.host;
  const preview = nmiEnv({
    CONTEXT:'deploy-preview', SITE_ID:scope.siteId, DEPLOY_PRIME_URL:alias,
    RVA_BILLING_PREVIEW_REVIEW_ID:scope.review, RVA_PAYMENTS_ORIGIN:alias, RVA_PAYMENTS_PREVIEW_ORIGIN:alias,
    RVA_PAYMENTS_SUPABASE_URL:'https://' + scope.projectRef + '.supabase.co', RVA_PAYMENT_GATEWAY:'nmi',
  });
  return {preview,alias};
}

test('provider overrides and discontinued operations cannot reach the network', async () => {
  const calls = [];
  const fetcher = async url => { calls.push(url); throw Error(); };
  const app = paymentApp(nmiEnv(), {fetcher});
  const memberships = coachingMembershipApp(nmiEnv(), {fetcher});
  const retired = await memberships.handle(req('coaching/staff-create', {contact_id: 'fixture'}, {Authorization: 'Bearer fixture'}));
  assert.equal(retired.status, 410);
  assert.deepEqual(await retired.json(), {error: 'subscription_managed'});
  const {preview,alias} = billingPreviewFixture();
  for (const field of ['gateway','provider','merchant_route','provider_mode','route','p_provider','provider_customer_id','processor_id']) {
    const request = new Request(alias + '/api/billing-subscriptions/staff-assign', {
      method:'POST',headers:{Origin:alias},body:JSON.stringify({[field]:'other'}),
    });
    assert.equal((await handleBillingSubscriptions(request,preview,{fetcher})).status,400);
    assert.equal((await memberships.handle(req('staff-create', {[field]:'other'}))).status, 400);
    for (const action of ['staff-create','staff-invoice-send','begin','complete']) {
      assert.equal((await app.handle(req(action, {[field]:'other'}))).status, 400);
    }
  }
  const {config} = await import('../netlify/functions/payments.mts');
  for (const action of ['webinar-start','update-card','webhook']) {
    assert(!config.path.includes('/api/payments/' + action));
    assert.equal((await app.handle(req(action))).status, 400);
  }
  assert.equal(app.webhook, undefined);
  assert.deepEqual(calls, []);
});

test('legacy and missing routes never enter checkout or poll a different processor', async () => {
  for (const route of ['CA_AUTHORIZE_NET', undefined]) {
    const actions = [];
    const app = paymentApp(nmiEnv(), {fetcher: async (url, {body}) => {
      actions.push(JSON.parse(body).p_action);
      return json({merchant_route:route});
    }});
    for (const action of ['summary','begin','refresh']) {
      assert.equal((await app.handle(req(action, {token:newToken(), consent:true}))).status, 503);
    }
    assert.deepEqual(actions,['summary','summary','summary']);
  }
});

test('invoice retries reject a foreign gateway or currency before claiming or emailing the link', async () => {
  const {preview,alias} = billingPreviewFixture();
  for (const details of [{gateway:'authorize_net',currency:'CAD'}, {gateway:'nmi',currency:'USD'}]) {
    const actions = [];
    const app = paymentApp(preview, {fetcher: async (url, {body}) => {
      if (url.endsWith('/auth/v1/user')) return json({id:'staff',email_confirmed_at:'2026-12-01'});
      actions.push(JSON.parse(body).p_action);
      return json({...details,payer_email:'local@example.invalid'});
    }});
    const response = await app.handle(req('staff-invoice-send',
      {invoice_id:'00000000-0000-0000-0000-000000000001'}, {Origin:alias,Authorization:'Bearer local'}));
    assert.equal(response.status,400);
    assert.deepEqual(await response.json(),{error:'invoice_market_unavailable'});
    assert.deepEqual(actions,['delivery_context']);
  }
});

test('the shared worker only handles receipts, leaving renewals to NMI', async () => {
  const actions = [];
  const app = paymentApp(nmiEnv(), {fetcher: async (url, {body}) => {
    const action = JSON.parse(body).p_action;
    actions.push(action);
    return json(action === 'configuration' ? {enabled:true,provider_mode:'sandbox'} : []);
  }});
  assert.deepEqual(await app.worker(),{processed:0});
  assert.deepEqual(actions,['configuration','receipts_claim']);
});

test('isolated payment preview requires an exact deploy origin and the preview database in sandbox mode', () => {
  const alias = 'https://deploy-preview-321--revitalizedacademy.netlify.app';
  const immutable = 'https://0123456789abcdef01234567--revitalizedacademy.netlify.app';
  const preview = {
    ...values, CONTEXT: 'deploy-preview', SITE_ID: 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',
    DEPLOY_PRIME_URL: alias, DEPLOY_URL: immutable,
    RVA_PAYMENTS_ORIGIN: alias, RVA_PAYMENTS_PREVIEW_ORIGIN: alias,
    RVA_PAYMENTS_SUPABASE_URL: 'https://ferlxtisjxdvkjkgkqiy.supabase.co',
  };
  const withOverrides = extra => ({get: key => ({...preview, ...extra})[key]});
  assert.equal(paymentEnvironment(withOverrides()).origin, alias);
  assert.equal(paymentMode(withOverrides()), 'sandbox');
  assert.equal(paymentEnvironment(withOverrides({
    RVA_PAYMENTS_ORIGIN: immutable, RVA_PAYMENTS_PREVIEW_ORIGIN: immutable,
  })).origin, immutable);
  assert.throws(() => paymentMode(withOverrides({RVA_PAYMENTS_MODE: 'live'})), /payments_unavailable/);
  assert.throws(() => paymentEnvironment(withOverrides({
    RVA_PAYMENTS_SUPABASE_URL: values.RVA_PAYMENTS_SUPABASE_URL,
  })), /environment_mismatch/);
  for (const extra of [
    {SITE_ID: 'other-site'}, {CONTEXT: undefined}, {CONTEXT: 'branch-deploy'},
    {RVA_PAYMENTS_PREVIEW_ORIGIN: immutable}, {DEPLOY_PRIME_URL: 'https://wrong-site.invalid'},
    {RVA_PAYMENTS_ORIGIN: 'https://revitalizedacademy.com', RVA_PAYMENTS_PREVIEW_ORIGIN: 'https://revitalizedacademy.com'},
  ]) assert.throws(() => paymentEnvironment(withOverrides(extra)), /environment_not_configured/);
});

test('enrollment configuration requires all three same-mode keys and the designated live CAD processor', () => {
  const production = {
    RVA_PAYMENTS_ORIGIN: 'https://revitalizedacademy.com', RVA_PAYMENTS_MODE: 'live',
    RVA_PAYMENTS_SUPABASE_URL: 'https://voalfpxiyznnqfcqcymd.supabase.co',
    RVA_NMI_LIVE_API_KEY: 'test-live-api', RVA_NMI_LIVE_TOKENIZATION_KEY: 'test-live-public',
    RVA_NMI_LIVE_WEBHOOK_SIGNING_KEY: 'test-live-webhook', RVA_NMI_LIVE_CAD_PROCESSOR_ID: '8520429',
  };
  assert.equal(requireEnrollmentNmi(nmiEnv(production), 'CAD'), 'live');
  assert.throws(() => requireEnrollmentNmi(nmiEnv(production), 'USD'), /provider_not_configured/);
  for (const name of ['API_KEY', 'TOKENIZATION_KEY', 'WEBHOOK_SIGNING_KEY', 'CAD_PROCESSOR_ID']) {
    assert.throws(() => requireEnrollmentNmi(nmiEnv({...production, [`RVA_NMI_LIVE_${name}`]: ''}), 'CAD'), /provider_not_configured/);
  }
  assert.throws(() => requireEnrollmentNmi(nmiEnv({...production, RVA_NMI_LIVE_CAD_PROCESSOR_ID: '1111'}), 'CAD'), /provider_not_configured/);
});

test('enrollment link creation uses only NMI and a verified staff identity', async () => {
  const auth = {Authorization: 'Bearer local-staff-jwt'};
  const body = {
    product: 'program_plan', plan: 'one_time', plan_code: 'holistic_foundations_annual_established',
    contact_id: 'local-contact', activation_id: 'local-activation', actor_id: 'ignore-client-actor',
    country: 'CA', currency: 'CAD', total_cents: 94800,
    schedule: [{amount_cents: 94800, due_at: new Date().toISOString()}],
  };
  const nmi = {
    RVA_PAYMENT_GATEWAY: 'nmi', RVA_NMI_SANDBOX_CAD_PROCESSOR_ID: '44444',
    RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY: 'test-sandbox-webhook',
  };
  const writes = [];
  const app = config => paymentApp(nmiEnv(config), {fetcher: async (url, options) => {
    if (url.endsWith('/auth/v1/user')) return json({id: 'verified-user', email_confirmed_at: '2026-12-01'});
    writes.push({url, data: JSON.parse(options.body), authorization: options.headers.Authorization});
    return json('local-request');
  }});

  assert.equal((await app({...nmi, RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY: ''}).handle(req('staff-create', body, auth))).status, 503);
  assert.equal(writes.length, 0);

  assert.equal((await app(nmi).handle(req('staff-create', body, auth))).status, 200);
  assert.match(writes[0].url, /\/staff_create_enrollment_payment_request$/);
  assert.equal(writes[0].authorization, 'Bearer local-service-fixture');
  const {actor_id, activation_id, gateway, provider_mode} = writes[0].data.p_data;
  assert.deepEqual({actor_id, activation_id, gateway, provider_mode}, {
    actor_id: 'verified-user', activation_id: 'local-activation', gateway: 'nmi', provider_mode: 'sandbox',
  });

  for (const value of ['authorize_net', undefined]) {
    assert.equal((await app({...nmi, RVA_PAYMENT_GATEWAY: value}).handle(req('staff-create', body, auth))).status, 503);
  }
  for (const product of ['webinar','custom','coaching']) {
    assert.equal((await app(nmi).handle(req('staff-create', {...body,product}, auth))).status, 503);
  }
  assert.equal(writes.length,1);
  assert.equal(writes[0].data.p_data.merchant_route,undefined);

  const monthly = {
    ...body, plan: 'monthly', plan_code: 'holistic_foundations_3_month', total_cents: 9900,
    schedule: [{amount_cents: 9900, due_at: new Date().toISOString()}],
  };
  assert.equal((await app(nmi).handle(req('staff-create', monthly, auth))).status, 200);
  assert.match(writes[1].url, /\/staff_create_enrollment_payment_request$/);
  assert.equal(writes[1].data.p_data.plan, 'monthly');
  assert.equal(writes[1].data.p_data.total_cents, 9900);
  for (const [tier, total] of [['monthly_99',9900],['3_month',26700],['6_month',47400],['annual',82800]]) {
    const plan_code = 'holistic_foundations_' + tier;
    const data = {...monthly, plan_code, total_cents:total, schedule:[{amount_cents:total,due_at:new Date().toISOString()}]};
    assert.equal((await app(nmi).handle(req('staff-create',data,auth))).status,200);
    assert.equal(writes.at(-1).data.p_data.plan_code,plan_code);
    assert.equal(writes.at(-1).data.p_data.gateway,'nmi');
  }
  assert.equal((await app(nmi).handle(req('staff-create',{...monthly,plan_code:'not_a_plan'},auth))).status,400);
  assert.equal(writes.length,6);
});

test('recovery preserves the locked portal contract without trusting client identity or routing', async () => {
  const calls = [];
  const auth = {Authorization:'Bearer staff'};
  const request = {recover_request_id:'00000000-0000-0000-0000-000000000001'};
  const app = paymentApp(nmiEnv({RVA_PAYMENT_GATEWAY:'nmi'}), {fetcher: async (url, init) => {
    if (url.endsWith('/auth/v1/user')) return json({id:'verified',email_confirmed_at:'2026-01-01'});
    calls.push({url, data:JSON.parse(init.body)});
    return new Response(null,{status:204});
  }});
  assert.equal((await app.handle(req('staff-create', request))).status,401);
  for (const extra of [{actor_id:'other'},{gateway:'other'},{recover_request_id:'bad'}]) {
    assert.equal((await app.handle(req('staff-create',{...request,...extra},auth))).status,400);
  }
  assert.equal(calls.length,0);
  const {url} = await (await app.handle(req('staff-create',request,auth))).json();
  assert.equal(new URL(url).origin,origin);
  assert.equal(calls.length,1);
  assert.match(calls[0].url,/\/staff_recover_enrollment_payment_link$/);
  assert.deepEqual(calls[0].data, {
    p_request_id:request.recover_request_id, p_actor:'verified',
    p_token_hash:tokenHash(new URL(url).pathname.slice(5)), p_mode:'sandbox',
  });
});

test('NMI enrollment checkout submits the claimed obligation and records its approved outcome', async () => {
  const context = {
    product: 'program_plan', plan: 'one_time', currency: 'CAD', country: 'CA', region: 'ON',
    payer_email: 'local@example.invalid', description: 'Holistic Foundations Annual',
  };
  const attempt = {reference: 'enrollment-order-1', currency: 'CAD', amount_cents: 94800, provider_mode: 'sandbox'};
  const calls = [];
  const app = paymentApp(nmiEnv({
    RVA_NMI_SANDBOX_CAD_PROCESSOR_ID: '44444', RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY: 'test-webhook',
  }), {fetcher: async (url, options) => {
    if (url === 'https://sandbox.nmi.com/api/transact.php') {
      calls.push(Object.fromEntries(options.body));
      return new Response(new URLSearchParams(nmiApproval('sale', '1234', {orderid: attempt.reference, amount: '948.00'})));
    }
    const command = JSON.parse(options.body);
    calls.push(command);
    if (command.p_action === 'context') return json(context);
    if (command.p_action === 'claim') return json({...context, attempt});
    if (command.p_action === 'outcome') return json({status: 'succeeded'});
    return json({product: 'program_plan', merchant_route: 'CA_NMI', paid_cents: attempt.amount_cents});
  }});
  const token = newToken();
  const start = await app.handle(req('begin', {token, consent: true}));
  assert.equal((await start.json()).gateway, 'nmi');
  assert.deepEqual(calls.map(call => call.p_action), ['summary', 'context']);
  calls.length = 0;
  const paid = await app.handle(req('complete', {
    token, consent: true, payment_token: 'collect-fixture-token', amount_cents: 1, currency: 'USD',
  }));
  assert.equal(paid.status, 200);
  assert.equal((await paid.json()).payment_outcome, 'succeeded');
  assert.deepEqual(calls.map(call => call.p_action ?? call.type), ['context', 'claim', 'sale', 'outcome', 'summary']);
  assert.equal(calls[2].processor_id, '44444');
  assert.equal(calls[2].amount, '948.00');
  assert.equal(calls[2].currency, 'CAD');
  assert.equal(calls[2].state, 'ON');
  assert.equal(calls[3].p_data.provider_transaction_id, '1234');
});

const recurringConfiguration = {
  RVA_NMI_SANDBOX_CAD_PROCESSOR_ID: 'sandbox-cad', RVA_NMI_SANDBOX_USD_PROCESSOR_ID: 'sandbox-usd',
  RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY: 'test-webhook',
};

test('monthly enrollment requires explicit recurring consent and submits each market’s quoted initial vault sale', async () => {
  for (const [currency, country, region, amount] of [['CAD', 'CA', 'ON', 9900], ['USD', 'US', null, 8900]]) {
    const calls = [];
    const context = {product: 'program_plan', plan: 'monthly', currency, country, region, payer_email: 'local@example.invalid'};
    const attempt = {reference: 'recurring-order', currency, amount_cents: amount, provider_mode: 'sandbox'};
    const app = paymentApp(nmiEnv(recurringConfiguration), {fetcher: async (url, options) => {
      if (url === 'https://sandbox.nmi.com/api/transact.php') {
        calls.push(Object.fromEntries(options.body));
        return new Response(new URLSearchParams(nmiApproval('sale', '1234', {customer_vault_id: 'vault-1'})));
      }
      const command = JSON.parse(options.body);
      calls.push(command);
      if (command.p_action === 'context') return json(context);
      if (command.p_action === 'claim') return json({...context, attempt});
      if (command.p_action === 'outcome') return json({status: 'succeeded'});
      return json({merchant_route: country + '_NMI', recurring_state: 'active'});
    }});

    const token = newToken();
    const checkout = {token, consent: true, payment_token: 'collect-fixture-token'};
    const missingConsent = await app.handle(req('complete', checkout));
    assert.equal(missingConsent.status, 400);
    assert.deepEqual(await missingConsent.json(), {error: 'consent_required'});
    assert.deepEqual(calls.map(call => call.p_action), ['context']);
    calls.length = 0;
    const approved = await app.handle(req('complete', {...checkout, recurring_consent: true}));
    assert.equal(approved.status, 200);
    assert.deepEqual(calls.map(call => call.p_action ?? call.type), ['context', 'claim', 'sale', 'outcome', 'summary']);
    assert.equal(calls[1].p_data.recurring_consent, true);
    assert.equal(calls[1].p_data.consent_version, 'payments-v1');
    assert.equal(calls[2].billing_method, 'initial_recurring');
    assert.equal(calls[2].customer_vault, 'add_customer');
    assert.equal(calls[2].initiated_by, 'customer');
    assert.equal(calls[2].amount, decimal(amount));
    assert.equal(calls[2].currency, currency);
    assert.equal(calls[2].processor_id, recurringConfiguration[`RVA_NMI_SANDBOX_${currency}_PROCESSOR_ID`]);
    assert.equal(calls[3].p_data.vault_id, 'vault-1');
    assert.equal(calls[3].p_data.provider_transaction_id, '1234');
    assert.equal((await approved.json()).recurring_state, 'active');
  }
});

test('CAD enrollment charges either $99 monthly or $267 up front for three months and vaults for later billing', async () => {
  for (const [requested, expected, cents] of [[undefined, 'monthly', 9900], ['monthly', 'monthly', 9900], ['prepaid', 'prepaid', 26700]]) {
    const calls = [];
    const context = {
      product: 'program_plan', plan: 'monthly', currency: 'CAD', country: 'CA', region: 'ON',
      payer_email: 'local@example.invalid', enrollment_payment_option: expected, amount_cents: cents,
    };
    const app = paymentApp(nmiEnv(recurringConfiguration), {fetcher: async (url, options) => {
      if (url === 'https://sandbox.nmi.com/api/transact.php') {
        calls.push(Object.fromEntries(options.body));
        return new Response(new URLSearchParams(nmiApproval('sale', '1234', {customer_vault_id: 'vault-1'})));
      }
      const command = JSON.parse(options.body);
      calls.push(command);
      if (command.p_action === 'context') return json(context);
      if (command.p_action === 'claim') return json({...context, attempt: {
        reference: 'cad-enrollment-option-fixture', currency: 'CAD', amount_cents: cents, provider_mode: 'sandbox',
      }});
      if (command.p_action === 'outcome') return json({status: 'succeeded'});
      return json({merchant_route: 'CA_NMI'});
    }});
    const checkout = {token: newToken(), consent: true, recurring_consent: true, enrollment_payment_option: requested};
    const form = await app.handle(req('begin', checkout));
    assert.equal(form.status, 200);
    const quote = await form.json();
    assert.equal(quote.enrollment_payment_option, expected);
    assert.equal(quote.initial_amount_cents, cents);
    assert(!calls.some(call => call.type === 'sale'));

    calls.length = 0;
    const paid = await app.handle(req('complete', {...checkout, amount_cents: 1, payment_token: 'collect-fixture-token'}));
    assert.equal(paid.status, 200);
    assert.deepEqual(calls.map(call => call.p_action ?? call.type), ['context', 'claim', 'sale', 'outcome', 'summary']);
    assert.equal(calls[1].p_data.enrollment_payment_option, requested);
    assert.equal(calls[2].amount, decimal(cents));
    assert.equal(calls[2].customer_vault, 'add_customer');
    assert.equal(calls[2].billing_method, 'initial_recurring');
    assert.equal(calls[2].currency, 'CAD');
    assert.equal(calls[3].p_data.vault_id, 'vault-1');
  }
});

test('checkout refuses unsupported payment options and amount mismatches before a provider sale', async () => {
  const checkout = {token: newToken(), consent: true, recurring_consent: true, payment_token: 'collect-fixture-token'};
  for (const fixture of [
    {paymentOption: '267', contextOption: 'prepaid', currency: 'CAD', amount: 26700, status: 400, actions: []},
    {paymentOption: 'prepaid', contextOption: 'monthly', currency: 'CAD', amount: 8900, status: 409, actions: ['context']},
    {paymentOption: 'prepaid', contextOption: 'prepaid', currency: 'USD', amount: 26700, status: 409, actions: ['context']},
    {paymentOption: 'prepaid', contextOption: 'prepaid', currency: 'CAD', amount: 8900, status: 409, actions: ['context', 'claim']},
  ]) {
    const actions = [];
    const context = {product: 'program_plan', plan: 'monthly', currency: fixture.currency, payer_email: 'local@example.invalid',
      enrollment_payment_option: fixture.contextOption, amount_cents: 26700};
    const app = paymentApp(nmiEnv(recurringConfiguration), {fetcher: async (url, options) => {
      assert(!url.startsWith('https://sandbox.nmi.com/'), 'unapproved charge must never reach NMI');
      const {p_action: action} = JSON.parse(options.body);
      actions.push(action);
      return json(action === 'context' ? context : {attempt: {currency: 'CAD', amount_cents: fixture.amount}});
    }});
    const response = await app.handle(req('complete', {...checkout, enrollment_payment_option: fixture.paymentOption}));
    assert.equal(response.status, fixture.status);
    assert.deepEqual(actions, fixture.actions);
  }
});

test('enrollment cancellation requires verified member identity even while payment processing is disabled', async () => {
  const calls = [];
  const app = paymentApp(nmiEnv({RVA_PAYMENTS_ENABLED: 'false'}), {fetcher: async (url, options) => {
    if (url.endsWith('/auth/v1/user')) return json({id: 'verified-member', email_confirmed_at: '2026-12-01'});
    calls.push({url, data: JSON.parse(options.body)});
    return json({recurring_state: 'cancelled', in_flight: false});
  }});
  const token = newToken();
  assert.equal((await app.handle(req('cancel-recurring', {token}))).status, 401);
  assert.equal(calls.length, 0);
  const cancelled = await app.handle(req('cancel-recurring', {token, actor_id: 'untrusted'}, {Authorization: 'Bearer local-member-jwt'}));
  assert.equal(cancelled.status, 200);
  assert.deepEqual(await cancelled.json(), {recurring_state: 'cancelled', in_flight: false});
  assert.match(calls[0].url, /\/nmi_enrollment_recurring_command$/);
  assert.deepEqual(calls[0].data, {
    p_action: 'cancel', p_data: {token_hash: tokenHash(token), actor_id: 'verified-member', provider_mode: 'sandbox'},
  });
});

test('enrollment renewal uses the claimed vault and persists ambiguity without sending another sale', async () => {
  for (const uncertain of [false, true]) {
    const attempts = [];
    const outcome = [];
    const attempt = {reference: 'renewal-order', currency: 'USD', amount_cents: 8900, provider_mode: 'sandbox'};
    let claimed = false;
    const fetcher = async (url, options) => {
      if (url === 'https://sandbox.nmi.com/api/transact.php') {
        attempts.push(Object.fromEntries(options.body));
        if (uncertain) throw new Error('connection dropped');
        return new Response(new URLSearchParams(nmiApproval('sale', '1235')));
      }
      const {p_action, p_data} = JSON.parse(options.body);
      if (p_action === 'review_stale') return json({reviewed: 0});
      if (p_action === 'due_claim') {
        assert.deepEqual(p_data, {provider_mode: 'sandbox', currencies: ['CAD', 'USD'], sandbox_recipients: ['local@example.invalid']});
        if (claimed) return json(null);
        claimed = true;
        return json({attempt, payer_email: 'local@example.invalid', country: 'US', vault_id: 'vault-1', initial_transaction_id: '1234'});
      }
      assert.equal(p_action, 'outcome');
      outcome.push(p_data);
      return json({status: uncertain ? 'review' : 'succeeded'});
    };
    const env = nmiEnv({...recurringConfiguration, RVA_PAYMENT_GATEWAY: 'nmi'});
    const concurrent = await Promise.allSettled([
      runNmiEnrollmentRenewal(env, fetcher), runNmiEnrollmentRenewal(env, fetcher),
    ]);
    assert.equal(concurrent.filter(result => result.status === 'rejected').length, uncertain ? 1 : 0);
    assert.equal(attempts.length, 1);
    assert.equal(attempts[0].amount, '89.00');
    assert.equal(attempts[0].currency, 'USD');
    assert.equal(attempts[0].processor_id, 'sandbox-usd');
    assert.equal(attempts[0].customer_vault_id, 'vault-1');
    assert.equal(attempts[0].initial_transaction_id, '1234');
    assert.equal(attempts[0].initiated_by, 'merchant');
    assert.equal(attempts[0].billing_method, 'recurring');
    assert.equal(attempts[0].payment_token, undefined);
    assert.equal(outcome.length, 1);
    assert.equal(outcome[0].status, uncertain ? 'review' : 'paid');
    assert.deepEqual(await runNmiEnrollmentRenewal(env, fetcher), {processed: 0});
    assert.equal(attempts.length, 1);
  }
});

test('enrollment worker runs on a schedule and claims nothing with unsafe sandbox configuration', async () => {
  const {config} = await import('../netlify/functions/nmi-enrollment-payment-worker.mts');
  assert.equal(config.schedule, '* * * * *');
  const unexpectedCall = () => assert.fail('unconfigured worker attempted network access');
  for (const overrides of [
    {RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY: undefined},
    {RVA_PAYMENTS_SANDBOX_RECIPIENTS: 'local@example.invalid, *@example.invalid'},
  ]) {
    assert.deepEqual(await runNmiEnrollmentRenewal(
      nmiEnv({...recurringConfiguration, ...overrides}), unexpectedCall,
    ), {processed: 0});
  }
});

test('NMI card form exposes only the mode-matched public key and requires the configured currency route', () => {
  const provider = nmiGateway(nmiEnv(), () => assert.fail('unexpected gateway call'));
  assert.deepEqual(provider.cardForm('CAD'), {gateway: 'nmi', mode: 'sandbox', tokenizationKey: 'RVA_NMI_SANDBOX_TOKENIZATION_KEY'});
  assert.throws(() => provider.cardForm('GBP'), /currency_not_supported/);
  assert.throws(() => nmiGateway(nmiEnv({RVA_PAYMENTS_MODE: 'live'})), /provider_not_configured/);
  assert.throws(() => nmiGateway(nmiEnv({RVA_NMI_SANDBOX_CAD_PROCESSOR_ID: undefined})).cardForm('CAD'), /provider_not_configured/);
});

test('NMI sale sends only the token and a currency-specific processor with no conversion', async () => {
  const stub = nmiStub(nmiApproval('sale', '91500'));
  const provider = nmiGateway(nmiEnv(), stub.fetcher);
  const outcome = await provider.sale({...nmiSale, billing: {country: 'CA', state: 'ON', card_number: 'never-forward-this'}});
  assert.equal(stub.calls[0].url, 'https://sandbox.nmi.com/api/transact.php');
  assert.equal(stub.calls[0].options.redirect, 'error');
  assert.deepEqual(stub.calls[0].form, {
    type: 'sale', security_key: 'RVA_NMI_SANDBOX_API_KEY', payment: 'creditcard', orderid: 'rva-order-1',
    amount: '89.00', currency: 'CAD', processor_id: 'RVA_NMI_SANDBOX_CAD_PROCESSOR_ID',
    state: 'ON', country: 'CA', payment_token: 'checkout-fixture-token',
  });
  assert.deepEqual(outcome, {status: 'paid', reference: 'rva-order-1', provider_transaction_id: '91500', amount_cents: 8900, currency: 'CAD', provider_mode: 'sandbox'});
  assert.equal(validNmiToken('1234567890123456'), false);
  assert.equal(validNmiToken('1234-5678-9012-3456'), false);
});

test('NMI merchant test transport rejects live payment mode before contacting the provider', async () => {
  const live = nmiEnv({
    RVA_PAYMENTS_MODE: 'live', RVA_NMI_LIVE_API_KEY: 'local-live-api-fixture',
    RVA_NMI_LIVE_CAD_PROCESSOR_ID: '8520429',
  });
  const stub = nmiStub(nmiApproval('sale', '91501'));
  assert.throws(() => nmiGateway(live, stub.fetcher, {merchantTest: true}), PaymentError);
  assert.equal(stub.calls.length, 0);

  const outcome = await nmiGateway(live, stub.fetcher).sale(nmiSale);
  assert.equal(stub.calls[0].url, 'https://secure.nmi.com/api/transact.php');
  assert.equal(stub.calls[0].form.test_mode, undefined);
  assert.equal(outcome.provider_mode, 'live');
});

test('NMI merchant test enrollment checks the merchant and exact CAD route before checkout or transport', async () => {
  const stub = nmiStub();
  const approved = {RVA_NMI_SANDBOX_MERCHANT_ID: '1376550', RVA_NMI_SANDBOX_CAD_PROCESSOR_ID: 'ccprocessora'};
  for (const mismatch of [
    {RVA_NMI_SANDBOX_MERCHANT_ID: undefined}, {RVA_NMI_SANDBOX_MERCHANT_ID: 'other'},
    ...[undefined, 'elavonemv', 'ccprocessorb', '8548094', '8548095', 'unknown'].map(
      value => ({RVA_NMI_SANDBOX_CAD_PROCESSOR_ID: value})),
  ]) {
    const wrongRoute = nmiGateway(nmiEnv({...approved, ...mismatch}), stub.fetcher, {merchantTest: true});
    assert.throws(() => wrongRoute.cardForm('CAD'), /provider_not_configured/);
    await assert.rejects(wrongRoute.sale(nmiSale), /provider_not_configured/);
  }
  const merchantTest = nmiGateway(nmiEnv(approved), stub.fetcher, {merchantTest: true});
  assert.throws(() => merchantTest.cardForm('USD'), /provider_not_configured/);
  await assert.rejects(merchantTest.sale({...nmiSale, currency: 'USD'}), /provider_not_configured/);
  await assert.rejects(merchantTest.refund({...nmiSale, transactionId: '91599'}), /provider_not_configured/);
  assert.equal(stub.calls.length, 0);
});

test('NMI merchant test reversal rejects before either claiming a reversal or sending it to the gateway', async () => {
  const actor = '00000000-0000-4000-8000-000000000021';
  const attempt = '00000000-0000-4000-8000-000000000022';
  const actions = [];
  const bindings = nmiEnv({RVA_PAYMENT_GATEWAY: 'nmi', RVA_NMI_SANDBOX_MERCHANT_ID: '1376550',
    RVA_NMI_SANDBOX_CAD_PROCESSOR_ID: 'ccprocessora'});
  const app = paymentApp(bindings, {
    fetcher: async (url, options) => {
      if (url.endsWith('/auth/v1/user')) return json({id: actor, email: 'owner@example.invalid', email_confirmed_at: '2026-01-01'});
      assert(url.endsWith('/rpc/nmi_payment_command'));
      const {p_action: action} = JSON.parse(options.body);
      actions.push(action);
      return json({payer_email: 'local@example.invalid', currency: 'CAD'});
    },
    nmiProviderFactory: (env, fetcher) => nmiGateway(env, fetcher, {merchantTest: true}),
  });
  const reply = await app.handle(req('staff-nmi-reverse', {
    attempt_id: attempt, purpose: 'refund', reason: 'Synthetic reversal proof',
  }, {Authorization: 'Bearer owner-fixture'}));
  assert.equal(reply.status, 503);
  assert.deepEqual(await reply.json(), {error: 'sandbox_reversal_unavailable'});
  assert.deepEqual(actions, ['reversal_context']);
});

test('NMI initial USD charge and monthly renewal use distinct stored-credential flags', async () => {
  const stub = nmiStub(nmiApproval('sale', '91510', {customer_vault_id: 'vault-1'}), nmiApproval('sale', '91511'));
  const provider = nmiGateway(nmiEnv(), stub.fetcher);
  const start = await provider.sale({...nmiSale, currency: 'USD', saveCard: true});
  assert.equal(start.vault_id, 'vault-1');
  assert.equal(stub.calls[0].form.customer_vault, 'add_customer');
  assert.equal(stub.calls[0].form.initiated_by, 'customer');
  assert.equal(stub.calls[0].form.stored_credential_indicator, 'stored');
  assert.equal(stub.calls[0].form.billing_method, 'initial_recurring');
  const renewal = await provider.sale({...nmiSale, reference: 'rva-order-2', paymentToken: undefined, currency: 'USD',
    vaultId: start.vault_id, initialTransactionId: start.provider_transaction_id});
  assert.equal(renewal.amount_cents, 8900);
  const form = stub.calls[1].form;
  assert.equal(form.amount, '89.00');
  assert.equal(form.currency, 'USD');
  assert.equal(form.processor_id, 'RVA_NMI_SANDBOX_USD_PROCESSOR_ID');
  assert.equal(form.customer_vault_id, 'vault-1');
  assert.equal(form.initial_transaction_id, '91510');
  assert.equal(form.initiated_by, 'merchant');
  assert.equal(form.stored_credential_indicator, 'used');
  assert.equal(form.billing_method, 'recurring');
  assert(!('payment_token' in form));
  await assert.rejects(provider.sale({...nmiSale, vaultId: 'vault-1'}), /invalid_payment_method/);
  assert.equal(stub.calls.length, 2);
});

test('NMI refund specifies exact amount while void cancels the linked original operation', async () => {
  const stub = nmiStub(nmiApproval('refund', '91521', {amount: '-50.00'}), nmiApproval('void', '91522'));
  const provider = nmiGateway(nmiEnv(), stub.fetcher);
  const refund = await provider.refund({reference: 'refund-1', transactionId: '91520', amountCents: 5000, currency: 'USD'});
  const voided = await provider.void({reference: 'void-1', transactionId: '91522', amountCents: 8900, currency: 'CAD'});
  assert.equal(refund.status, 'refunded');
  assert.equal(refund.original_transaction_id, '91520');
  assert.equal(refund.provider_transaction_id, '91521');
  assert.equal(voided.status, 'voided');
  assert.equal(voided.original_transaction_id, '91522');
  assert.equal(voided.provider_transaction_id, '91522');
  assert.deepEqual(stub.calls[0].form, {type: 'refund', security_key: 'RVA_NMI_SANDBOX_API_KEY', transactionid: '91520', amount: '50.00'});
  assert.deepEqual(stub.calls[1].form, {type: 'void', security_key: 'RVA_NMI_SANDBOX_API_KEY', transactionid: '91522'});
});

test('NMI only returns safe reversal failure categories and withholds raw processor responses', async () => {
  const replies = [
    {type: 'refund', responsetext: 'Transaction already voided. Private processor diagnostic.'},
    {type: 'refund', responsetext: 'The transaction has not been settled.'},
    {type: 'void', responsetext: 'The transaction has already settled.'},
  ].map(reply => ({...reply, response: '3', response_code: '300'}));
  const provider = nmiGateway(nmiEnv(), nmiStub(...replies).fetcher);
  const input = {reference: 'refund-fixture', transactionId: '91520', amountCents: 8900, currency: 'CAD'};
  const alreadyVoided = await provider.refund(input);
  assert.equal(alreadyVoided.status, 'failed');
  assert.equal(alreadyVoided.reason_category, 'already_voided');
  assert(!JSON.stringify(alreadyVoided).includes('Private processor diagnostic'));
  assert.equal((await provider.refund(input)).reason_category, 'not_settled');
  assert.equal((await provider.void(input)).reason_category, 'settled');
});

test('NMI safely distinguishes issuer declines, ambiguous duplicates and misrouted approvals', async () => {
  const stub = nmiStub(
    {type: 'sale', transactionid: '0', response: '2', response_code: '261', responsetext: 'private issuer text'},
    {type: 'sale', transactionid: '91531', response: '3', response_code: '300', responsetext: 'Duplicate transaction detected'},
    nmiApproval('sale', '91531', {currency: 'USD'}),
    nmiApproval('sale', '91532', {partial_payment_balance: '12.00'}),
    nmiApproval('sale', '91533', {orderid: 'another-order'}),
    {response: '1', response_code: '100', type: 'sale'},
  );
  const provider = nmiGateway(nmiEnv(), stub.fetcher);
  const declined = await provider.sale(nmiSale);
  assert.equal(declined.status, 'failed');
  assert.equal(declined.failure_code, 'nmi_261');
  assert.equal(declined.provider_transaction_id, null);
  assert(!JSON.stringify(declined).includes('private issuer text'));
  for (let call = 0; call < 5; call++) await assert.rejects(provider.sale(nmiSale), /provider_response_uncertain/);
});

test('NMI hosted card fields pass only one token to the application per submit', async () => {
  const {window} = new JSDOM('<main></main>', {runScripts: 'outside-only'});
  try {
    window.eval(readFileSync(new URL('../pay/nmi-card.js', import.meta.url), 'utf8'));
    let fields, requested = 0, complete;
    const tokens = [];
    window.CollectJS = {
      configure(options) { fields = options; options.fieldsAvailableCallback(); },
      startPaymentRequest() { requested++; },
    };
    const container = window.document.querySelector('main');
    const mounted = window.RVANmiCard.mount(container, nmiGateway(nmiEnv()).cardForm('CAD'), {
      onToken(...args) { tokens.push(args); return new Promise(resolve => { complete = resolve; }); },
    });
    const script = window.document.querySelector('script');
    assert.equal(script.src, 'https://sandbox.nmi.com/token/Collect.js');
    assert.equal(script.dataset.tokenizationKey, 'RVA_NMI_SANDBOX_TOKENIZATION_KEY');
    script.dispatchEvent(new window.Event('load'));
    const cleanup = await mounted;
    assert.equal(fields.variant, 'inline');
    assert.equal(Object.keys(fields.fields).length, 3);
    for (const field of Object.values(fields.fields)) assert(container.querySelector(field.selector));
    assert.equal(container.querySelectorAll('input').length, 0);
    const button = container.querySelector('button');
    button.click();
    button.click();
    assert.equal(requested, 1);
    const callback = fields.callback({token: 'checkout-fixture-token', card: {private: 'never-forward-this'}});
    await fields.callback({token: 'second-fixture-token'});
    assert.deepEqual(tokens, [['checkout-fixture-token']]);
    complete();
    await callback;
    cleanup();
    assert.equal(container.childElementCount, 0);
  } finally {
    window.close();
  }
});

test('NMI Classic webhook verifies exact raw bytes and submits only normalized transaction metadata', async () => {
  const key = 'local-webhook-fixture';
  const nonce = '1234567890';
  const calls = [];
  const handler = nmiWebhook({get: name => name === 'RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY' ? key : values[name]}, {
    fetcher: async (url, options) => {
      calls.push({url, data: JSON.parse(options.body)});
      return json({matched: true});
    },
  });
  const event = {
    event_id: 'event-123', event_type: 'transaction.refund.success',
    event_body: {
      transaction_id: '1000000', order_id: 'order-123', currency: 'CAD', transaction_type: 'cc',
      features: {is_test_mode: true}, action: {amount: '-89.00', action_type: 'refund'},
      billing_address: {first_name: 'personal fixture'},
    },
  };
  const raw = JSON.stringify(event);
  const header = body => `t=${nonce},s=${createHmac('sha256', key).update(`${nonce}.${body}`).digest('hex')}`;
  const submit = (body, signature) => handler(new Request(`${origin}/api/payments/nmi-webhook`, {
    method: 'POST', body, headers: signature ? {'Webhook-Signature': signature} : {},
  }));
  assert.equal((await submit(raw, null)).status, 401);
  assert.equal((await submit(`${raw}\n`, header(raw))).status, 401);
  assert.equal((await submit('x'.repeat(32001), null)).status, 413);
  const live = JSON.stringify({...event, event_body: {...event.event_body, features: {is_test_mode: false}}});
  assert.equal((await submit(live, header(live))).status, 400);
  assert.equal(calls.length, 0);

  assert.equal((await submit(raw, header(raw))).status, 200);
  assert.deepEqual(calls, [{
    url: `${values.RVA_PAYMENTS_SUPABASE_URL}/rest/v1/rpc/nmi_payment_command`,
    data: {p_action: 'webhook', p_data: {
      event_id: 'event-123', operation: 'refund', provider_mode: 'sandbox', provider_transaction_id: '1000000',
      currency: 'CAD', amount_cents: 8900, status: 'refunded', reference: 'order-123',
    }},
  }]);
  const failure = code => JSON.stringify({
    ...event, event_type: 'transaction.sale.failure',
    event_body: {...event.event_body, transaction_id: '0', action: {amount: '89.00', action_type: 'sale', response_code: code}},
  });
  for (const [code, status] of [['200', 'failed'], ['420', 'review']]) {
    const body = failure(code);
    assert.equal((await submit(body, header(body))).status, 200);
    assert.equal(calls.at(-1).data.p_data.status, status);
    assert.equal(calls.at(-1).data.p_data.provider_transaction_id, null);
  }
});

test('NMI sale, decline, refund, void and uncertain responses all enter one outcome command', async () => {
  const attempt = {reference: 'order-test', amount_cents: 8900, currency: 'USD', provider_mode: 'sandbox'};
  const calls = [];
  const command = async (action, data) => {
    calls.push({action, data});
    return data;
  };
  for (const status of ['paid', 'failed', 'refunded', 'voided']) {
    const result = await recordNmiOutcome(command, attempt, async () => ({
      ...attempt, status, provider_transaction_id: '123', privateProviderField: 'discard',
    }));
    assert.equal(result.status, status);
    assert.equal(result.privateProviderField, undefined);
  }
  await assert.rejects(recordNmiOutcome(command, attempt, async () => { throw new PaymentError('provider_response_uncertain'); }), /provider_response_uncertain/);
  await assert.rejects(recordNmiOutcome(command, attempt, async () => ({...attempt, amount_cents: 1})), /provider_response_uncertain/);
  assert.deepEqual(calls.map(call => [call.action, call.data.status]), [
    ['outcome', 'paid'], ['outcome', 'failed'], ['outcome', 'refunded'], ['outcome', 'voided'], ['outcome', 'review'], ['outcome', 'review'],
  ]);
  let writes = 0;
  let charges = 0;
  await recordNmiOutcome(async () => {
    if (++writes === 1) throw new PaymentError('database_unavailable', 503);
    return {};
  }, attempt, async () => {
    charges++;
    return {...attempt, status: 'paid', provider_transaction_id: '991'};
  });
  assert.equal(writes, 2);
  assert.equal(charges, 1);
});

test('checkout safety is read only, staff scoped, and requires matching enabled server and ledger modes', async () => {
  const actions = [];
  const auth = {Authorization:'Bearer local-staff-jwt'};
  const body = {contact_id:'client',currency:'CAD'};
  let configuration={enabled:true,provider_mode:'sandbox',unrelated:'never returned'};
  let allowed=true;
  const app=paymentApp(nmiEnv({RVA_PAYMENT_GATEWAY:'nmi',RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY:'fixture'}),{
    fetcher:async (url,options)=>{
      if(url.endsWith('/auth/v1/user'))return json({id:'staff',email_confirmed_at:'2026-01-01'});
      if(url.endsWith('/staff_list_payment_requests')){
        assert.equal(options.headers.Authorization,auth.Authorization);
        assert.deepEqual(JSON.parse(options.body),{p_contact:body.contact_id});
        actions.push('read');
        return allowed?json([]):Response.json({},{status:403});
      }
      assert(url.endsWith('/payment_service_command'));
      actions.push(JSON.parse(options.body).p_action);
      return json(configuration);
    },
  });
  const send=()=>app.handle(req('staff-checkout-safety',body,auth));
  assert.equal((await app.handle(req('staff-checkout-safety',body))).status,401);
  assert.deepEqual(await (await send()).json(),{checkout:'test'});
  configuration={enabled:true,provider_mode:'live'};
  assert.equal((await send()).status,503);
  configuration={enabled:false,provider_mode:'sandbox'};
  assert.equal((await send()).status,503);
  allowed=false;
  assert.equal((await send()).status,403);
  assert.deepEqual(actions,['read','configuration','read','configuration','read','configuration','read']);
});

test('customer receipt contains the amount and description but omits transaction references', async () => {
  const messages=[];
  const app=paymentApp(nmiEnv({RESEND_API_KEY:'fixture',REVITALIZED_EMAIL_FROM:'sender@example.invalid'}),{
    fetcher:async (url,{body})=>{
      if(url.endsWith('/emails')){
        messages.push(JSON.parse(body).html);
        return json({});
      }
      const {p_action}=JSON.parse(body);
      if(p_action==='configuration')return json({enabled:true,provider_mode:'sandbox'});
      if(p_action==='receipts_claim')return json([{
        id:'test-receipt',amount_cents:1500,transaction_id:'private-fixture',
        request:{product:'program_plan',currency:'CAD',payer_email:'local@example.invalid',description:'Local plan'},
      }]);
      assert.equal(p_action,'receipt_done');
      return json({});
    },
  });
  assert.deepEqual(await app.worker(),{processed:1});
  assert.match(messages[0],/CA\$15\.00.*Local plan/s);
  assert.doesNotMatch(messages[0],/transaction|private-fixture/i);
});
