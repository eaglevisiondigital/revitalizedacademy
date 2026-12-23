'use strict';
const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const {registerHooks} = require('node:module');
const {randomUUID} = require('node:crypto');
const {hash} = require('../netlify/functions/_shared/payment-domain.mjs');
const {billingDelivery} = require('../netlify/nmi-billing-preview-functions/_shared/delivery.mts');
const scope = require('../config/nmi-billing-preview.json');
// In a shared Node test process, load common dependencies synchronously
// before importing the isolated command to avoid mixed require/import races.
require('../netlify/functions/_shared/nmi-outcomes.mjs');
require('../netlify/functions/_shared/payment-rpc.mjs');
require('../netlify/nmi-billing-preview-functions/_shared/test-reversal-transport.mts');

const payer = 'payer@example.invalid', mailbox = 'inbox@example.invalid';
const origin = 'https://deploy-preview-350--' + scope.host;
const db = 'https://' + scope.projectRef + '.supabase.co';
const pin = scope.acceptance.testFieldsKeySha256;
const originalFetch = global.fetch;
let testReversal, sendTestReversalNotice, requireSmallest, managedRefundReceipt, external = 0;

before(async () => {
  scope.acceptance.testFieldsKeySha256 = hash('fake-public-fields');
  global.fetch = async () => { external++; throw Error('External network prohibited'); };
  // Only the fixture identity is synthetic. Scope the mock to these two
  // test module instances. Exercise the actual recipient rewrite, RPC
  // bridge, account checks, settlement parser, command and mail renderer.
  const hook = registerHooks({resolve(specifier, context, next) {
    if (!context.parentURL?.endsWith('?offline-command')) return next(specifier, context);
    if (specifier === './delivery.mts') return {shortCircuit:true, url:'data:text/javascript,' +
      encodeURIComponent('export const isFixturePayer = value => value === ' + JSON.stringify(payer))};
    if (specifier === './reversal-receipt.mts') return next(specifier + '?offline-command', context);
    return next(specifier, context);
  }});
  try {
    ({testReversal, sendTestReversalNotice, requireSmallest, managedRefundReceipt} =
      await import('../netlify/nmi-billing-preview-functions/_shared/test-reversal.mts?offline-command'));
  } finally {
    hook.deregister();
  }
});
after(() => {
  global.fetch = originalFetch;
  scope.acceptance.testFieldsKeySha256 = pin;
  assert.equal(external,0);
});

const mode = '<test_mode_enabled>true</test_mode_enabled>';
const profile = '<merchant id="1376550"><company>Champion Life Giving TEST</company></merchant>' +
  '<account_details><account_status>active</account_status>' + mode + '</account_details>' +
  '<processors>' + ['ccprocessora','ccprocessorb'].map(id => '<processor><id>' + id +
    '</id><currencies>CAD USD</currencies></processor>').join('') + '</processors>';
const action = (type, amount) => '<action><action_type>' + type + '</action_type><amount>' + amount +
  '</amount><success>1</success><response_code>100</response_code></action>';
const xml = data => new Response('<nm_response>' + data + '</nm_response>');

function fixture({operation='refund', managed=true, settled=true, fault} = {}) {
  const actor = randomUUID(), contact = randomUUID();
  const sale = {attemptId:randomUUID(), transactionId:'10000000001', order:randomUUID(),
    subscriptionId:managed ? randomUUID() : null, amountCents:managed ? 9900 : 300};
  const amount = managed ? '99.00' : '3.00';
  const claim = {id:randomUUID(), reference:randomUUID(), provider_mode:'sandbox', status:'processing',
    original_attempt_id:sale.attemptId, original_transaction_id:sale.transactionId, amount_cents:managed ? (fault==='full-claim'?9900:1) : sale.amountCents,
    purpose:operation, currency:'CAD', contact_id:contact, billing_subscription_id:sale.subscriptionId,
    reversal_actor_id:fault === 'claim-actor' ? randomUUID() : actor};
  const evidence = {job:claim.id, original:sale.attemptId, status:'succeeded', amountCents:managed?1:sale.amountCents,
    operation, reversalTransactionId:operation === 'void' ? sale.transactionId : '10000000002',
    matches:1, postings:1, net:managed?9899:0};
  const bindings = {
    CONTEXT:'deploy-preview', SITE_ID:scope.siteId, DEPLOY_PRIME_URL:origin, RVA_BILLING_PREVIEW_REVIEW_ID:scope.review,
    RVA_PAYMENTS_ORIGIN:origin, RVA_PAYMENTS_PREVIEW_ORIGIN:origin, RVA_PAYMENTS_SUPABASE_URL:db,
    RVA_PAYMENTS_MODE:'sandbox', RVA_PAYMENTS_ENABLED:'true', RVA_PAYMENT_GATEWAY:'nmi',
    RVA_PAYMENTS_SUPABASE_ANON_KEY:'fixture-anon', RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY:'fixture-service',
    RVA_PAYMENTS_SANDBOX_RECIPIENTS:payer, RVA_BILLING_PREVIEW_350_PAYER_EMAIL:payer,
    RVA_NMI_SANDBOX_MERCHANT_ID:'1376550', RVA_NMI_SANDBOX_CAD_PROCESSOR_ID:'ccprocessora',
    RVA_NMI_SANDBOX_TOKENIZATION_KEY:'fake-public-fields', RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY:'fixture-sign',
    RVA_BILLING_NMI_SANDBOX_APPROVED:'true', RVA_BILLING_NMI_SANDBOX_MERCHANT_ID:'1376550',
    RVA_BILLING_NMI_SANDBOX_API_KEY:'fixture-query', RVA_BILLING_NMI_SANDBOX_TOKENIZATION_KEY:'fake-public-fields',
    RESEND_API_KEY:fault === 'missing-mail' ? '' : 'fixture-mail', REVITALIZED_EMAIL_FROM:'academy@example.invalid',
  };
  const steps = [], rpc = [], messages = [];
  let locked = false, submitted = false;
  async function transport(url, options) {
    if (url === db + '/auth/v1/user') {
      steps.push('actor');
      return Response.json({id:fault === 'actor' ? randomUUID() : actor, email_confirmed_at:'2026-12-22'});
    }
    if (url.startsWith(db + '/rest/v1/rpc/')) {
      const {p_action:name,p_data:data} = JSON.parse(options.body);
      steps.push(name);
      rpc.push({endpoint:url.split('/').pop(),name,data});
      if (name==='receipt') return Response.json(fault==='wrong-net'?{...evidence,net:0}:evidence);
      if (name==='context'||name.endsWith('_context')) {
        if (fault === 'financial') return Response.json({message:'reversal_not_available'},{status:403});
        return Response.json({payer_email:fault === 'payer' ? 'other@example.invalid' : payer,currency:'CAD',amount_cents:fault==='price'?10000:9900});
      }
      if (name==='claim'||name.endsWith('_claim')) {
        if (locked) return Response.json({message:'payment_processing'},{status:409});
        locked = true;
        return Response.json(claim);
      }
      if (name === 'outcome') return Response.json({status:data.status === 'review' ? 'review' : 'succeeded'});
    }
    if (url === 'https://secure.nmi.com/api/query.php') {
      const report = options.body.get('report_type');
      if (report) {
        steps.push(report);
        return xml(report === 'profile' ? profile : mode);
      }
      const id = options.body.get('transaction_id');
      const reversal = id !== sale.transactionId || (operation === 'void' && submitted);
      steps.push(reversal ? 'verify-reversal' : 'verify-sale');
      const condition = reversal ? (operation === 'void' ? 'canceled' : 'pendingsettlement') :
        settled ? 'complete' : 'pendingsettlement';
      const actions = reversal ? (operation === 'void' ? action('sale',amount) + action('void','0.00') :
        action('refund', fault === 'wrong-refund' ? '-' + amount : '-0.01')) :
        action('sale',amount) + (settled && fault!=='missing-settle' ? action('settle',amount) : '');
      return xml('<transaction><transaction_id>' + id + '</transaction_id><original_transaction_id>' +
        sale.transactionId + '</original_transaction_id><currency>CAD</currency><processor_id>ccprocessora</processor_id>' +
        '<order_id>' + sale.order + '</order_id><condition>' + condition + '</condition>' + actions + '</transaction>');
    }
    if (url === 'https://secure.nmi.com/api/transact.php') {
      steps.push(options.body.get('type'));
      if (operation==='refund') {
        assert.equal(options.body.get('amount'),'0.01');
        assert.equal(options.body.get('transactionid'),sale.transactionId);
      }
      submitted = true;
      return new Response('response=1&response_code=100&type=' + operation + '&transactionid=' + evidence.reversalTransactionId);
    }
    if (url === 'https://api.resend.com/emails') {
      steps.push('mail');
      messages.push({key:new Headers(options.headers).get('idempotency-key'), body:JSON.parse(options.body)});
      return Response.json(fault === 'mail-unconfirmed' ? {} : {id:'offline'});
    }
    throw Error('Unexpected destination');
  }
  const env = {get:key=>bindings[key],transport:billingDelivery(payer,mailbox,[mailbox],transport)};
  const request = new Request(origin, {headers:{authorization:'Bearer offline'}});
  return {actor,contact,sale,steps,rpc,claim,evidence,messages,
    prior:(selected,sales,pins)=>requireSmallest(env,env,selected,sales,pins),
    recover:()=>managedRefundReceipt(env,env,sale,contact,actor),
    run:execute=>testReversal(env,env,request,sale,operation,contact,actor,execute),
    notice:change=>sendTestReversalNotice(env,env,sale,operation,{...evidence,...change})};
}

test('managed refund binds Financial context, settled original, single claim and checked child outcome', async () => {
  const f = fixture();
  assert.deepEqual(await f.run(true), {operation:'refund',condition:'complete',financial:true,
    allowed:true,status:'succeeded',after:'pendingsettlement',category:null});
  assert.deepEqual(f.steps,['actor','context','test_mode_status','profile','verify-sale',
    'claim','refund','verify-reversal','outcome']);
  for (const entry of f.rpc.slice(0,2)) {
    assert.equal(entry.endpoint,'preview_350_cent_refund');
    assert.deepEqual(entry.data,{actor_id:f.actor,attempt_id:f.sale.attemptId,provider_mode:'sandbox',purpose:'refund',
      currency:'CAD',amount_cents:1,sale:JSON.stringify(f.sale),
      ...(entry.name==='claim'?{condition:'complete',settleAction:true}:{}),
      contact_id:f.contact,subscription_id:f.sale.subscriptionId,sandbox_recipients:[payer]});
  }
  assert.deepEqual(f.rpc[2],{endpoint:'nmi_payment_command',name:'outcome',data:{
    provider_mode:'sandbox',currency:'CAD',amount_cents:1,reference:f.claim.reference,status:'refunded',
    provider_transaction_id:f.evidence.reversalTransactionId,vault_id:null,failure_code:null}});
  assert.equal(f.messages.length,0);
  await assert.rejects(f.run(true), {code:'payment_processing'});
  assert.equal(f.steps.filter(step=>step==='refund').length,1);
  assert.equal(f.steps.filter(step=>step==='outcome').length,1);
});

test('managed pending settlement is inspectable, with no claim, refund or void available', async () => {
  const f = fixture({settled:false});
  assert.deepEqual(await f.run(),{operation:'refund',financial:true,condition:'pendingsettlement',allowed:false});
  await assert.rejects(f.run(true), {code:'reversal_not_available'});
  assert.deepEqual(f.steps,Array(2).fill(['actor','context','test_mode_status','profile','verify-sale']).flat());
  const denied = fixture({operation:'void',settled:false});
  await assert.rejects(denied.run(true), {code:'reversal_not_available'});
  assert.deepEqual(denied.steps,[]);
});

test('wrong actor, missing Financial permission, unapproved payer or absent sender stop before Query', async () => {
  for (const fault of ['actor','financial','payer','missing-mail','price']) {
    const f = fixture({fault});
    await assert.rejects(f.run(true),{code:'reversal_not_available'});
    assert.deepEqual(f.steps,fault==='actor' ? ['actor'] : ['actor','context']);
  }
});

test('an actor mismatch on the locked claim persists review without calling transact', async () => {
  const f = fixture({fault:'claim-actor'});
  await assert.rejects(f.run(true),{code:'reversal_not_available'});
  assert.equal(f.rpc.at(-1).data.status,'review');
  assert.equal(f.steps.includes('refund'),false);
  assert.equal(f.messages.length,0);
});

test('one-off void uses the ordinary payment RPC then a separate checked receipt pass', async () => {
  const f = fixture({managed:false,operation:'void',settled:false});
  const result = await f.run(true);
  assert.equal(result.after,'canceled');
  assert.deepEqual(f.rpc.map(r=>r.name),['reversal_context','reversal_claim','outcome']);
  assert.ok(f.rpc.every(r=>r.endpoint==='nmi_payment_command'));
  assert.equal(f.rpc[2].data.status,'voided');
  assert.equal(f.messages.length,0);
  assert.deepEqual(await f.notice(),{condition:'canceled',operation:'void',accepted:true});
  assert.deepEqual(f.steps.slice(-4),['test_mode_status','profile','verify-reversal','mail']);
  assert.deepEqual(f.messages[0].body.to,[mailbox]);
  assert.equal(f.messages[0].body.subject,'TEST · Void confirmation');
});

test('receipt requires one matching webhook and posting, exact amount, residual balance and successful child', async () => {
  const f = fixture();
  for (const bad of [{job:f.sale.attemptId},{original:randomUUID()},{status:'review'},{net:1},{net:0},{net:0,amountCents:9900},{matches:0},{matches:2},
    {postings:0},{postings:2},{amountCents:9899},{operation:'void'}]) {
    await assert.rejects(f.notice(bad),{code:'reversal_not_available'});
  }
  assert.deepEqual(f.steps,[]);
  for (const fault of ['wrong-refund','missing-mail','mail-unconfirmed']) {
    const denied = fixture({fault});
    if (fault === 'missing-mail') assert.equal((await denied.notice()).accepted,false);
    else await assert.rejects(denied.notice());
    assert.equal(denied.messages.length,fault === 'mail-unconfirmed' ? 1 : 0);
    assert.equal(denied.steps.includes('refund'),false);
  }
});

test('receipt recovery rechecks the child and uses a stable idempotency key for duplicate evidence', async () => {
  const f = fixture();
  for (let i=0;i<2;i++) assert.equal((await f.notice()).accepted,true);
  assert.deepEqual(f.messages[0],f.messages[1]);
  assert.equal(f.messages[0].key,'rva-test-reversal-refund-' + f.claim.id);
  assert.deepEqual(f.messages[0].body.to,[mailbox]);
  assert.equal(f.messages[0].body.subject,'TEST · Refund receipt');
  assert.match(f.messages[0].body.html,/CA\$99\.00/);
  assert.match(f.messages[0].body.html,/CA\$0\.01/);
  assert.match(f.messages[0].body.html,/CA\$98\.99/);
  assert.doesNotMatch(f.messages[0].body.html,/full TEST payment/);
  assert.match(f.messages[0].body.html,/revitalized-logo-dark-approved-v69/);
  assert.ok(f.steps.every(step=>['test_mode_status','profile','verify-reversal','mail'].includes(step)));
});

test('complete without successful settlement, full-amount claim or unverified child never authorize refund or mail', async () => {
  for (const fault of ['missing-settle','full-claim']) {
    const f=fixture({fault});
    await assert.rejects(f.run(true),{code:'reversal_not_available'});
    if (fault==='missing-settle') assert.ok(!f.steps.includes('claim'));
    assert.ok(!f.steps.includes('refund'));
  }
  const denied=fixture({fault:'wrong-net'});
  await assert.rejects(denied.recover(),{code:'reversal_not_available'});
  assert.deepEqual(denied.steps,['receipt']);
  const receipt=fixture();
  assert.equal((await receipt.recover()).accepted,true);
  assert.deepEqual(receipt.steps,['receipt','test_mode_status','profile','verify-reversal','mail']);
  assert.equal(receipt.rpc[0].endpoint,'preview_350_cent_refund');
});

test('require all six original pins and refuse a larger sale when the smaller one has settled', async () => {
  const settled=fixture(), pending=fixture({settled:false});
  const sales=[9900,10000,26700,47400,82800,94800].map(amountCents=>({...settled.sale,amountCents}));
  const pins=sales.map(s=>hash(JSON.stringify(s)));
  await settled.prior(sales[0],sales,pins);
  for (const invalid of [sales.slice(1),[...sales].reverse(),[...sales,sales[0]],
    [{...sales[0],transactionId:'456'},...sales.slice(1)]]) {
    await assert.rejects(settled.prior(sales[1],invalid,pins),{code:'reversal_not_available'});
  }
  assert.equal(settled.steps.length,0);
  await assert.rejects(settled.prior(sales[1],sales,pins),{code:'reversal_not_available'});
  const pendingSales=[pending.sale,...sales.slice(1)];
  await pending.prior(pendingSales[1],pendingSales,pendingSales.map(s=>hash(JSON.stringify(s))));
  assert.deepEqual(pending.steps,['test_mode_status','profile','verify-sale']);
  assert.deepEqual(settled.steps,pending.steps);
});
