import {test} from 'node:test';import assert from 'node:assert/strict';import {createHmac} from 'node:crypto';
import {cents,decimal,equalSplit,validatePlan,verifySignature,nextMonth,transactionMetadata,newToken,tokenHash,PaymentError} from '../netlify/functions/_shared/payment-domain.mjs';
import {gateway} from '../netlify/functions/_shared/authorize-net.mjs';import {paymentApp} from '../netlify/functions/_shared/payments.mjs';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import {nmiGateway,validNmiToken} from '../netlify/functions/_shared/nmi.mjs';
import {nmiWebhook} from '../netlify/functions/_shared/nmi-webhook.mjs';
import {recordNmiOutcome} from '../netlify/functions/_shared/nmi-outcomes.mjs';
import {runNmiEnrollmentRenewal} from '../netlify/functions/_shared/nmi-enrollment-renewals.mjs';
import {gateway as paymentGateway,gatewayName,requireEnrollmentNmi} from '../netlify/functions/_shared/payment-gateway.mjs';
import {paymentEnvironment,paymentMode} from '../netlify/functions/_shared/payment-rpc.mjs';
import {config as backofficePaymentRoutes} from '../netlify/backoffice-enrollment-preview-functions/payments.mts';
const origin='https://beta.revitalizedacademy.com',values={RVA_PAYMENTS_ORIGIN:origin,RVA_PAYMENTS_SUPABASE_URL:'https://bvooallokgfktssadsrv.supabase.co',RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY:'local-service-fixture',RVA_PAYMENTS_SUPABASE_ANON_KEY:'local-public-fixture',RVA_PAYMENTS_MODE:'sandbox',RVA_PAYMENTS_SANDBOX_RECIPIENTS:'local@example.invalid',RVA_PAYMENTS_ENABLED:'true',RVA_CA_ANET_SANDBOX_API_LOGIN_ID:'local-login-fixture',RVA_CA_ANET_SANDBOX_TRANSACTION_KEY:'local-key-fixture',RVA_CA_ANET_SANDBOX_SIGNATURE_KEY:'ab'.repeat(64)},env={get:k=>values[k]};
const json=j=>new Response(JSON.stringify(j),{status:200,headers:{'Content-Type':'application/json'}});
const req=(action,body={},headers={})=>new Request(origin+'/api/payments/'+action,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
const plan={product:'coaching',country:'CA',currency:'CAD',route:'CA_AUTHORIZE_NET',mode:'installments',total_cents:10001,schedule:[{amount_cents:5001,due_at:new Date().toISOString()},{amount_cents:5000,due_at:new Date(Date.now()+86400000).toISOString()}]};
test('cent conversion rejects rounding, malformed and negative amounts',()=>{assert.equal(cents('89.00'),8900);assert.equal(decimal(5000),'50.00');for(const v of ['0','1.001','-1','1e3',null,'',NaN])assert.throws(()=>cents(v));});
test('equal splits balance every approved count without fractional cents',()=>{for(const n of [2,3,4])assert.equal(equalSplit(10001,n).reduce((a,b)=>a+b),10001);assert.deepEqual(equalSplit(10001,3),[3334,3334,3333]);});
test('plans enforce exact sum, ordering and market-route isolation',()=>{assert.equal(validatePlan(plan).total_cents,10001);for(const extra of [{total_cents:10000},{country:'US'},{currency:'USD'},{product:'webinar'},{schedule:[...plan.schedule].reverse()}])assert.throws(()=>validatePlan({...plan,...extra}));const us={...plan,country:'US',currency:'USD',route:'US_AUTHORIZE_NET'};assert.equal(validatePlan(us).currency,'USD');const gb={...plan,country:'GB',currency:'GBP',route:'GB_PAYMENT_PROVIDER_PENDING'};assert.equal(validatePlan(gb).currency,'GBP');});
test('secure payment credentials are random 256-bit tokens hashed for persistence',()=>{const a=newToken(),b=newToken();assert.notEqual(a,b);assert.equal(tokenHash(a).length,64);assert.throws(()=>tokenHash('guess'));});
test('webhook HMAC validates exact raw bytes, rejects missing/wrong signatures',()=>{const body='{"id":"1"}',signature='sha512='+createHmac('sha512',Buffer.from(values.RVA_CA_ANET_SANDBOX_SIGNATURE_KEY,'hex')).update(body).digest('hex');assert(verifySignature(body,signature,values.RVA_CA_ANET_SANDBOX_SIGNATURE_KEY));assert(!verifySignature(body+' ',signature,values.RVA_CA_ANET_SANDBOX_SIGNATURE_KEY));assert(!verifySignature(body,null,values.RVA_CA_ANET_SANDBOX_SIGNATURE_KEY));});
test('next monthly ARB date clamps month end and preserves UTC date',()=>{assert.equal(nextMonth('2027-01-31T12:00:00.000Z'),'2027-02-28T12:00:00.000Z');});
test('transaction normalization discards provider secrets, raw card/address fields and preserves only last four',()=>{const t=transactionMetadata({transId:'123',transactionStatus:'capturedPendingSettlement',settleAmount:'50.00',payment:{creditCard:{cardNumber:'XXXX1111',cardType:'Visa',expirationDate:'2030-01',cardCode:'123'}},billTo:{address:'private'},secret:'must-not-persist'},'sandbox');assert.equal(t.amount_cents,5000);assert.equal(t.last_four,'1111');assert(!JSON.stringify(t).includes('must-not-persist'));assert(!JSON.stringify(t).includes('XXXX'));assert(!('payment'in t));assert.throws(()=>transactionMetadata({transId:'123',transactionStatus:'capturedPendingSettlement',settleAmount:50,payment:{creditCard:{cardNumber:'4111111111111111'}}},'sandbox'),/unexpected_card_data/);});
test('void/authorization metadata uses auth amount when settlement is zero',()=>{assert.equal(transactionMetadata({transId:'123',transactionStatus:'voided',settleAmount:0,authAmount:'50.00'},'sandbox').amount_cents,5000);});
test('Accept Hosted card-entry request has no application card fields and uses explicit sandbox host',async()=>{let body,url;const p=gateway(env,async(u,o)=>{url=u;body=JSON.parse(o.body);return json({messages:{resultCode:'Ok'},token:'provider-hosted-fixture'});});const form=await p.hosted({request:{description:'Webinar',payer_email:'local@example.invalid',plan:'one_time'},installment:{amount_cents:5000},attempt:{reference:'abc123'}},origin,newToken());assert.equal(url,'https://apitest.authorize.net/xml/v1/request.api');assert.equal(form.url,'https://test.authorize.net/payment/payment');assert.equal(body.getHostedPaymentPageRequest.transactionRequest.amount,'50.00');assert(!('payment'in body.getHostedPaymentPageRequest.transactionRequest));});
test('Holistic Foundations 3-month monthly cadence uses ARB with next-month start after first capture; future-first starts on chosen date',async()=>{const calls=[],p=gateway(env,async(u,o)=>{calls.push(JSON.parse(o.body));return json({messages:{resultCode:'Ok'},subscriptionId:'123'});});const r={id:'00000000-0000-0000-0000-000000000001',description:'Holistic Foundations Monthly',total_cents:8900,customer_profile_id:'11',payment_profile_id:'22'};await p.subscription(r,'2027-01-15T12:00:00Z',true);await p.subscription(r,'2027-01-15T12:00:00Z',false);assert.equal(calls[0].ARBCreateSubscriptionRequest.subscription.paymentSchedule.startDate,'2027-02-15');assert.equal(calls[1].ARBCreateSubscriptionRequest.subscription.paymentSchedule.startDate,'2027-01-15');assert.equal(calls[0].ARBCreateSubscriptionRequest.subscription.amount,'89.00');});
test('provider timeout or malformed response reports uncertainty, never raw response',async()=>{const p=gateway(env,async()=>{throw Error('secret/raw-provider-body');});await assert.rejects(p.details('1'),e=>e.code==='provider_response_uncertain'&&!e.message.includes('secret'));});
test('environment mismatch prevents any network call or cross-environment service credential use',()=>{assert.throws(()=>paymentApp({get:k=>k==='RVA_PAYMENTS_SUPABASE_URL'?'https://voalfpxiyznnqfcqcymd.supabase.co':values[k]}),/environment_mismatch/);});
test('sandbox and live credential namespaces and origins cannot be crossed',async()=>{const production={...values,RVA_PAYMENTS_ORIGIN:'https://revitalizedacademy.com',RVA_PAYMENTS_SUPABASE_URL:'https://voalfpxiyznnqfcqcymd.supabase.co'};const app=paymentApp({get:k=>production[k]},{fetcher:async(u,o)=>{const b=JSON.parse(o.body);return json(b.p_action==='configuration'?{enabled:true,canadian_currency_verified:true,provider_mode:'sandbox'}:{});}});assert.equal((await app.handle(new Request('https://revitalizedacademy.com/api/payments/begin',{method:'POST',headers:{Origin:'https://revitalizedacademy.com','Content-Type':'application/json'},body:JSON.stringify({token:newToken(),consent:true})}))).status,503);assert.throws(()=>gateway({get:k=>k==='RVA_PAYMENTS_MODE'?'live':k==='RVA_PAYMENTS_ENABLED'?'true':values[k]}),/provider_not_configured/);});
test('foreign origin rejected before database/provider request',async()=>{let calls=0;const a=paymentApp(env,{fetcher:async()=>{calls++;throw Error();}});assert.equal((await a.handle(req('summary',{token:newToken()},{Origin:'https://other.invalid'}))).status,403);assert.equal(calls,0);});
test('staff action requires independently verified identity and uses user JWT for database authorization',async()=>{const calls=[],app=paymentApp(env,{fetcher:async(u,o)=>{calls.push({u,o});if(u.endsWith('/auth/v1/user'))return json({id:'local-user',email:'local@example.invalid',email_confirmed_at:'2026-01-01'});return json([]);}});assert.equal((await app.handle(req('staff-list',{contact_id:'local'}))).status,401);assert.equal((await app.handle(req('staff-list',{contact_id:'local'},{Authorization:'Bearer local-user-jwt'}))).status,200);assert.equal(calls[1].o.headers.Authorization,'Bearer local-user-jwt');});
test('hosted response is emitted once only after the server has claimed its attempt',async()=>{const actions=[],token=newToken(),ctx={request:{payer_email:'local@example.invalid'},installment:{},attempt:{id:'attempt'}};const app=paymentApp(env,{fetcher:async(u,o)=>{const b=JSON.parse(o.body);actions.push(b.p_action);return json(b.p_action==='configuration'?{enabled:true,canadian_currency_verified:true,provider_mode:'sandbox'}:['poll','begin'].includes(b.p_action)?ctx:{});},providerFactory:()=>({hosted:async()=>({url:'https://test.authorize.net/payment/payment',token:'hosted-fixture'})})});assert.equal((await app.handle(req('begin',{token,consent:true}))).status,200);assert.deepEqual(actions,['summary','configuration','poll','begin','attempt_state']);});
test('uncertain provider response marks durable attempt for review and cannot be represented as paid',async()=>{const actions=[],app=paymentApp(env,{fetcher:async(u,o)=>{const b=JSON.parse(o.body);actions.push(b);return json(b.p_action==='configuration'?{enabled:true,canadian_currency_verified:true,provider_mode:'sandbox'}:b.p_action==='poll'?{request:{payer_email:'local@example.invalid'}}:b.p_action==='begin'?{attempt:{id:'a'}}:{});},providerFactory:()=>({hosted:async()=>{throw new PaymentError('provider_response_uncertain',503);}})});const r=await app.handle(req('begin',{token:newToken(),consent:true}));assert.equal(r.status,503);assert.equal(actions.at(-1).p_data.status,'review');assert(!actions.some(x=>x.p_action==='reconcile'));});
test('invalid webhook never enters durable inbox and valid webhook ignores claimed paid amount',async()=>{const actions=[],app=paymentApp(env,{fetcher:async(u,o)=>{const b=JSON.parse(o.body);actions.push(b);return json(b.p_action==='configuration'?{enabled:true,canadian_currency_verified:true,provider_mode:'sandbox'}:{});}});const event={notificationId:'local-event-1',eventType:'net.authorize.payment.authcapture.created',payload:{id:'123',amount:99999}},raw=JSON.stringify(event);assert.equal((await app.webhook(req('webhook',event))).status,401);assert.equal(actions.length,0);const signature='sha512='+createHmac('sha512',Buffer.from(values.RVA_CA_ANET_SANDBOX_SIGNATURE_KEY,'hex')).update(raw).digest('hex');assert.equal((await app.webhook(req('webhook',event,{'x-anet-signature':signature}))).status,200);assert.deepEqual(actions.at(-1).p_data,{notification_id:'local-event-1',event_type:event.eventType,entity_id:'123'});});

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

test('gateway switch defaults to NMI and can explicitly select or pin Authorize.Net', () => {
  assert.equal(gatewayName(nmiEnv()), 'nmi');
  assert.equal(paymentGateway(nmiEnv()).name, 'nmi');
  assert.equal(paymentGateway(nmiEnv({RVA_PAYMENT_GATEWAY: 'authorize_net'})).name, 'authorize_net');
  assert.equal(paymentGateway(nmiEnv(), () => assert.fail('unexpected gateway call'), 'authorize_net').name, 'authorize_net');
  assert.throws(() => gatewayName(nmiEnv({RVA_PAYMENT_GATEWAY: ''})), /provider_not_configured/);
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

test('enrollment invoice draft is preview-only and forwards only server-owned identifiers', async () => {
  const preview = 'https://deploy-preview-301--revitalizedacademy.netlify.app';
  const previewBindings = {
    ...values, CONTEXT: 'deploy-preview', SITE_ID: 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06', DEPLOY_PRIME_URL: preview,
    RVA_PAYMENTS_ORIGIN: preview, RVA_PAYMENTS_PREVIEW_ORIGIN: preview,
    RVA_PAYMENTS_SUPABASE_URL: 'https://ferlxtisjxdvkjkgkqiy.supabase.co',
    RVA_BACKOFFICE_ENROLLMENT: 'true',
  };
  const body = {
    contact_id: '07c0cc47-1d39-4dbc-8b4b-65067154a0b0', activation_id: '0709ebcb-5d1b-476b-8679-571c152725f8',
    nonce: '2ca72eb7-943b-4684-86de-e1c40c339500',
  };
  const calls = [];
  const fetcher = async (url, options) => {
    if (url.endsWith('/auth/v1/user')) return json({id: 'verified-owner', email_confirmed_at: '2026-01-01'});
    assert.match(url, /\/rest\/v1\/rpc\/payment_invoice_command$/);
    calls.push(JSON.parse(options.body));
    return json({id: 'draft-id', total_cents: 26700, status: 'draft'});
  };
  const app = paymentApp({get: name => previewBindings[name]}, {fetcher});
  const post = payload => new Request(preview + '/api/payments/staff-invoice-create', {
    method: 'POST', headers: {Origin: preview, Authorization: 'Bearer staff-fixture'}, body: JSON.stringify(payload),
  });
  assert.equal((await app.handle(post({...body, total_cents: 1}))).status, 400);
  assert.equal((await app.handle(post({contact_id: body.contact_id, nonce: body.nonce, description: 'Manual', total_cents: 1}))).status, 403);
  const staging = paymentApp(env, {fetcher});
  assert.equal((await staging.handle(req('staff-invoice-create', body, {Authorization: 'Bearer staff-fixture'}))).status, 403);
  assert.equal(calls.length, 0);

  const response = await app.handle(post(body));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).total_cents, 26700);
  assert.deepEqual(calls, [{p_action: 'create_enrollment_draft',
    p_data: {...body, actor_id: 'verified-owner', provider_mode: 'sandbox'}}]);
});

test('enrollment invoice send requires a signed test checkout and records the Resend receipt', async () => {
  const alias = 'https://deploy-preview-301--revitalizedacademy.netlify.app';
  const immutable = 'https://0123456789abcdef01234567--revitalizedacademy.netlify.app';
  const route = '/api/payments/staff-invoice-send';
  const recipient = 'local@example.invalid';
  const invoiceId = '07c0cc47-1d39-4dbc-8b4b-65067154a0b0';
  const claimId = '0709ebcb-5d1b-476b-8679-571c152725f8';
  const messageId = '2ca72eb7-943b-4684-86de-e1c40c339500';
  const sentAt = '2026-12-08T04:00:00.000Z';
  const pending = {payer_email: recipient, currency: 'CAD', gateway: 'nmi'};
  const sent = {id: invoiceId, status: 'sent', mail_provider: 'resend', mail_message_id: messageId, sent_at: sentAt};
  const previewBindings = {
    CONTEXT: 'deploy-preview', SITE_ID: 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',
    DEPLOY_PRIME_URL: alias, DEPLOY_URL: immutable, RVA_BACKOFFICE_ENROLLMENT: 'true',
    RVA_PAYMENTS_SUPABASE_URL: 'https://ferlxtisjxdvkjkgkqiy.supabase.co',
    RVA_NMI_SANDBOX_CAD_PROCESSOR_ID: 'elavonemv', RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY: 'test-sandbox-webhook',
    RVA_BACKOFFICE_RESEND_API_KEY: 'preview-resend-fixture', RVA_BACKOFFICE_EMAIL_FROM: 'preview@example.invalid',
  };

  const dbCalls = [], mailCalls = [];
  let agreementSigned = false, sentToProvider = false, acceptReceipt = false;
  const fetcher = async (url, options) => {
    if (url.endsWith('/auth/v1/user')) return json({id: 'verified-owner', email_confirmed_at: sentAt});
    if (url === 'https://api.resend.com/emails') {
      mailCalls.push({headers: new Headers(options.headers), body: JSON.parse(options.body)});
      return json({id: acceptReceipt ? messageId : 'unusable-mail-id'});
    }
    assert.match(url, /\/rest\/v1\/rpc\/payment_invoice_command$/);
    const {p_action: action, p_data: data} = JSON.parse(options.body);
    dbCalls.push({action, data});
    if (action === 'delivery_context') {
      if (!agreementSigned) return Response.json({message: 'enrollment_agreement_required'}, {status: 409});
      return json(sentToProvider ? {invoice: sent} : pending);
    }
    if (action === 'claim_send') return json({...pending, claim_id: claimId, description: 'Enrollment', total_cents: 26700});
    if (action === 'release_send') return json({id: invoiceId, status: 'sending'});
    assert.equal(action, 'sent');
    sentToProvider = true;
    return json(sent);
  };
  const invoke = (host = alias, overrides = {}, headers = {Authorization: 'Bearer owner-fixture'}) => {
    const app = paymentApp(nmiEnv({
      ...previewBindings, RVA_PAYMENTS_ORIGIN: host, RVA_PAYMENTS_PREVIEW_ORIGIN: host, ...overrides,
    }), {fetcher, nmiProviderFactory: (bindings, transport) => nmiGateway(bindings, transport, {merchantTest: true})});
    return app.handle(new Request(host + route, {
      method: 'POST', headers: {Origin: host, ...headers}, body: JSON.stringify({invoice_id: invoiceId}),
    }));
  };

  assert.ok(backofficePaymentRoutes.path.includes(route));
  assert.equal((await invoke(alias, {}, {})).status, 401);
  const unsigned = await invoke();
  assert.equal(unsigned.status, 409);
  assert.deepEqual(await unsigned.json(), {error: 'enrollment_agreement_required'});
  agreementSigned = true;
  assert.equal((await invoke(alias, {RVA_PAYMENTS_SANDBOX_RECIPIENTS: 'other@example.invalid'})).status, 403);
  assert.deepEqual(await (await invoke(alias, {RVA_NMI_SANDBOX_CAD_PROCESSOR_ID: 'wrong-processor'})).json(),
    {error: 'provider_not_configured'});
  assert.deepEqual(await (await invoke(alias, {RVA_BACKOFFICE_RESEND_API_KEY: undefined})).json(),
    {error: 'invoice_email_unavailable'});
  assert.equal(mailCalls.length, 0);
  assert.ok(dbCalls.every(({action}) => action === 'delivery_context'));

  const failed = await invoke(immutable);
  assert.equal(failed.status, 503);
  assert.deepEqual(await failed.json(), {error: 'invoice_email_unavailable'});
  assert.equal(dbCalls.at(-1).action, 'release_send');
  acceptReceipt = true;
  const successful = await invoke();
  assert.equal(successful.status, 200);
  assert.deepEqual(await successful.json(), sent);
  assert.equal(mailCalls.length, 2);
  assert.deepEqual(mailCalls[0].body, mailCalls[1].body);
  assert.equal(mailCalls[1].headers.get('idempotency-key'), 'rva-invoice-' + invoiceId);
  assert.deepEqual(mailCalls[1].body.to, [recipient]);
  const link = new URL(mailCalls[1].body.text.split('Pay your invoice at ')[1]);
  assert.equal(link.origin, alias);
  assert.match(link.pathname, /^\/pay\/[A-Za-z\d_-]{43}$/);
  const input = {actor_id: 'verified-owner', invoice_id: invoiceId, preview_origin: alias};
  assert.deepEqual(dbCalls.at(-2), {action: 'claim_send', data: {
    ...input, gateway: 'nmi', provider_mode: 'sandbox', token_hash: tokenHash(link.pathname.split('/').at(-1)),
    payer_email: recipient,
  }});
  assert.deepEqual(dbCalls.at(-1), {action: 'sent', data: {
    ...input, claim_id: claimId, mail_provider: 'resend', mail_message_id: messageId,
  }});
  assert.deepEqual(await (await invoke()).json(), sent);
  assert.equal(mailCalls.length, 2);
});

test('enrollment link creation uses an explicit NMI flag and verified staff identity', async () => {
  const auth = {Authorization: 'Bearer local-staff-jwt'};
  const body = {
    product: 'program_plan', plan: 'one_time', plan_code: 'holistic_foundations_annual_established',
    contact_id: 'local-contact', activation_id: 'local-activation', actor_id: 'ignore-client-actor',
    country: 'CA', currency: 'CAD', merchant_route: 'CA_AUTHORIZE_NET', total_cents: 94800,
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

  assert.equal((await app({}).handle(req('staff-create', body, auth))).status, 200);
  assert.match(writes[1].url, /\/staff_create_payment_request$/);
  assert.equal(writes[1].authorization, 'Bearer local-staff-jwt');

  const monthly = {
    ...body, plan: 'monthly', plan_code: 'holistic_foundations_3_month', total_cents: 8900,
    schedule: [{amount_cents: 8900, due_at: new Date().toISOString()}],
  };
  assert.equal((await app(nmi).handle(req('staff-create', monthly, auth))).status, 200);
  assert.match(writes[2].url, /\/staff_create_enrollment_payment_request$/);
  assert.equal(writes[2].data.p_data.plan, 'monthly');
  assert.equal(writes[2].data.p_data.total_cents, 8900);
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

test('monthly enrollment requires explicit recurring consent and submits an initial $89 vault sale in each market', async () => {
  for (const [currency, country, region] of [['CAD', 'CA', 'ON'], ['USD', 'US', null]]) {
    const calls = [];
    const context = {product: 'program_plan', plan: 'monthly', currency, country, region, payer_email: 'local@example.invalid'};
    const attempt = {reference: 'recurring-order', currency, amount_cents: 8900, provider_mode: 'sandbox'};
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
    assert.equal(calls[2].amount, '89.00');
    assert.equal(calls[2].currency, currency);
    assert.equal(calls[2].processor_id, recurringConfiguration[`RVA_NMI_SANDBOX_${currency}_PROCESSOR_ID`]);
    assert.equal(calls[3].p_data.vault_id, 'vault-1');
    assert.equal(calls[3].p_data.provider_transaction_id, '1234');
    assert.equal((await approved.json()).recurring_state, 'active');
  }
});

test('CAD enrollment charges the database-quoted payment option and vaults for later monthly billing', async () => {
  for (const [requested, expected, cents] of [[undefined, 'monthly', 8900], ['prepaid', 'prepaid', 26700]]) {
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
    const env = nmiEnv({...recurringConfiguration, RVA_PAYMENT_GATEWAY: 'authorize_net'});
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

test('NMI merchant test transport refuses other processors and currencies before contacting the provider', async () => {
  const stub = nmiStub();
  const wrongProcessor = nmiGateway(nmiEnv(), stub.fetcher, {merchantTest: true});
  const merchantTest = nmiGateway(nmiEnv({RVA_NMI_SANDBOX_CAD_PROCESSOR_ID: 'elavonemv'}), stub.fetcher, {merchantTest: true});
  await assert.rejects(wrongProcessor.sale(nmiSale), /provider_not_configured/);
  await assert.rejects(merchantTest.sale({...nmiSale, currency: 'USD'}), /provider_not_configured/);
  await assert.rejects(merchantTest.refund({...nmiSale, transactionId: '91599'}), /provider_not_configured/);
  assert.equal(stub.calls.length, 0);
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
    assert.equal(script.src, 'https://secure.nmi.com/token/Collect.js');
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

test('item checkout starts with verified identity and the database price without calling a provider', async () => {
  const itemId = '10000000-0000-4000-8000-000000000001';
  const nonce = '10000000-0000-4000-8000-000000000002';
  const user = '10000000-0000-4000-8000-000000000003';
  const calls = [];
  const app = paymentApp(nmiEnv({RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY:'local-webhook-fixture'}), {
    fetcher: async (url, options) => {
      if(url.endsWith('/auth/v1/user'))return json({id:user,email:'local@example.invalid',email_confirmed_at:'2026-12-07'});
      const data = JSON.parse(options.body);
      calls.push({url, authorization:options.headers.Authorization, data});
      if(url.endsWith('/selfserve_catalog'))return json({items:[{id:itemId,amount_cents:1234,currency:'CAD'}]});
      assert.match(url, /\/start_catalog_item_checkout$/);
      return json('request-id');
    },
    nmiProviderFactory: () => assert.fail('Purchase start must not send a payment to NMI'),
  });
  const body = {item_id:itemId,nonce,amount_cents:1,currency:'USD',actor_id:'forged'};
  assert.equal((await app.handle(req('item-start', body))).status,401);
  const result = await app.handle(req('item-start', body, {Authorization:'Bearer local-buyer-jwt'}));
  assert.equal(result.status,200);
  assert.match((await result.json()).url, /\/pay\/[A-Za-z0-9_-]{43}$/);
  assert.equal(calls[0].authorization,'Bearer local-buyer-jwt');
  const {p_token_hash, ...spec} = calls[1].data;
  assert.match(p_token_hash, /^[a-f\d]{64}$/);
  assert.deepEqual(spec,{p_item_id:itemId,p_nonce:nonce,p_actor:user,p_provider_mode:'sandbox',p_currency:'CAD',p_amount_cents:1234});
});

test('staff enrollment send checks the preview recipient and reconstructs the verified member link without a gateway call', async () => {
  const alias = 'https://deploy-preview-321--revitalizedacademy.netlify.app';
  const immutable = 'https://0123456789abcdef01234567--revitalizedacademy.netlify.app';
  const staff = '10000000-0000-4000-8000-000000000011';
  const member = '10000000-0000-4000-8000-000000000012';
  const contact = '10000000-0000-4000-8000-000000000013';
  const activation = '10000000-0000-4000-8000-000000000014';
  const invoicedActivation = '10000000-0000-4000-8000-000000000015';
  const invoiceId = '10000000-0000-4000-8000-000000000016';
  const invoiceToken = createHmac('sha256', values.RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY)
    .update(`rva-payment-invoice-link-v1\0${alias}\0${invoiceId}`)
    .digest('base64url');
  const recipient = 'local@example.invalid';
  const api = (preview, action, data, jwt) => new Request(`${preview}/api/payments/${action}`, {
    method: 'POST', headers: {Origin: preview, ...(jwt && {Authorization: `Bearer ${jwt}`})}, body: JSON.stringify(data),
  });
  const calls = [];
  let sent, contactEmail = 'not-allowed@example.invalid';
  function app(preview, flag = 'true') {
    return paymentApp(nmiEnv({
      CONTEXT: 'deploy-preview', SITE_ID: 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',
      DEPLOY_PRIME_URL: alias, DEPLOY_URL: immutable,
      RVA_PAYMENTS_ORIGIN: preview, RVA_PAYMENTS_PREVIEW_ORIGIN: preview,
      RVA_PAYMENTS_SUPABASE_URL: 'https://ferlxtisjxdvkjkgkqiy.supabase.co', RVA_PAYMENT_GATEWAY: 'nmi',
      RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY: 'fixture-key', RVA_BACKOFFICE_ENROLLMENT: flag,
    }), {
      fetcher: async (url, options) => {
        assert.equal(new URL(url).hostname, 'ferlxtisjxdvkjkgkqiy.supabase.co');
        if (url.endsWith('/auth/v1/user')) {
          return json({id: options.headers.Authorization === 'Bearer staff' ? staff : member,
            email: recipient, email_confirmed_at: '2026-12-07'});
        }
        const operation = url.split('/').at(-1);
        const payload = JSON.parse(options.body);
        calls.push(operation);
        if (operation === 'staff_enrollment_delivery_context') {
          assert.deepEqual(payload, {p_contact: contact, p_activation: activation, p_actor: staff});
          return json({currency: 'CAD', recipient: contactEmail});
        }
        if (operation === 'staff_send_enrollment_payment_delivery') {
          sent = payload;
          return json({status: 'sent'});
        }
        assert.equal(operation, 'member_enrollment_payment_deliveries');
        assert.deepEqual(payload, {p_actor: member, p_origin: alias});
        return json([
          {activation_id: activation, nonce: sent.p_nonce, token_hash: sent.p_token_hash},
          {activation_id: invoicedActivation, invoice_id: invoiceId, token_hash: tokenHash(invoiceToken)},
        ]);
      },
      nmiProviderFactory: () => assert.fail('Enrollment delivery must not initiate payment'),
    });
  }
  const data = {contact_id: contact, activation_id: activation, actor_id: 'caller-controlled', total_cents: 1};
  assert.equal((await app(alias).handle(api(alias, 'staff-enrollment-send', data))).status, 401);
  assert.equal((await app(alias, 'false').handle(api(alias, 'staff-enrollment-send', data, 'staff'))).status, 503);
  assert.equal((await app(alias).handle(api(alias, 'staff-enrollment-send', data, 'staff'))).status, 403);
  assert.deepEqual(calls, ['staff_enrollment_delivery_context']);

  contactEmail = recipient;
  const result = await app(alias).handle(api(alias, 'staff-enrollment-send', data, 'staff'));
  assert.deepEqual(await result.json(), {status: 'sent'});
  const {p_token_hash, p_nonce, ...details} = sent;
  assert.match(p_token_hash, /^[a-f0-9]{64}$/);
  assert.deepEqual(details, {p_contact: contact, p_activation: activation, p_actor: staff, p_origin: alias, p_recipient: recipient});
  const response = await app(immutable).handle(api(immutable, 'enrollment-deliveries', {}, 'member'));
  const [delivery, invoicedDelivery] = await response.json();
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(Object.keys(delivery), ['activation_id', 'url']);
  assert.equal(delivery.activation_id, activation);
  assert.equal(new URL(delivery.url).origin, immutable);
  assert.equal(tokenHash(new URL(delivery.url).pathname.split('/').at(-1)), p_token_hash);
  assert.deepEqual(invoicedDelivery, {activation_id: invoicedActivation, url: `${immutable}/pay/${invoiceToken}`});
});
