'use strict';
const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {hash} = require('../netlify/functions/_shared/payment-domain.mjs');
const {handleBillingSubscriptions} = require('../netlify/functions/_shared/billing-subscriptions.mjs');
const {managedRenewal, authorizedCycle} = require('../netlify/nmi-billing-preview-functions/_shared/managed-renewal.mts');
const scheduled = require('../netlify/nmi-billing-preview-functions/managed-due.mts');
const scope = require('../config/nmi-billing-preview.json');
const pin = scope.acceptance.testFieldsKeySha256;
const original = global.fetch;
let unexpected = 0;
// Process-local fixtures. No real credentials, database, gateway or mailbox.
before(() => {
  scope.acceptance.testFieldsKeySha256 = hash('fake-public-fields');
  global.fetch = async () => { unexpected++; throw Error('External transport prohibited'); };
});
after(() => {
  scope.acceptance.testFieldsKeySha256 = pin;
  global.fetch = original;
  assert.equal(unexpected, 0);
});
const origin = 'https://deploy-preview-350--' + scope.host;
const db = 'https://' + scope.projectRef + '.supabase.co';
const payer = 'payer@example.invalid';
const worker = 'offline-only'.repeat(4);
const mode = '<test_mode_enabled>true</test_mode_enabled>';
const profile = '<merchant id="1376550"><company>Champion Life Giving TEST</company></merchant>' +
  '<account_details><account_status>active</account_status>' + mode + '</account_details>' +
  '<processors>' + ['ccprocessora','ccprocessorb'].map(id => '<processor><id>' + id +
    '</id><currencies>CAD USD</currencies></processor>').join('') + '</processors>';

async function exercise(action, fault) {
  const job = action === 'run-due' || action === 'scheduled';
  const actor = randomUUID(), reference = randomUUID(), subscription = randomUUID();
  const cycle = {subscription, cycle:2, cents:9900, action:job ? 'due_claim' : action.replaceAll('-','_'),
    initialAttempt:randomUUID(), expires:Date.now() + (fault === 'expired' ? -1000 : 60000),
    previousDecline:action === 'staff-retry' && fault !== 'missing-decline' ? randomUUID() : undefined};
  const env = {get: k => bindings[k], transport};
  const bindings = {
    CONTEXT:'deploy-preview', SITE_ID:scope.siteId, DEPLOY_PRIME_URL:origin, RVA_BILLING_PREVIEW_REVIEW_ID:scope.review,
    RVA_PAYMENTS_ORIGIN:origin, RVA_PAYMENTS_PREVIEW_ORIGIN:origin, RVA_PAYMENTS_SUPABASE_URL:db,
    RVA_PAYMENTS_MODE:'sandbox', RVA_PAYMENTS_ENABLED:'true', RVA_PAYMENT_GATEWAY:'nmi',
    RVA_PAYMENTS_SUPABASE_ANON_KEY:'anon', RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY:'service',
    RVA_PAYMENTS_SANDBOX_RECIPIENTS:payer, RVA_BILLING_PREVIEW_350_PAYER_EMAIL:payer,
    RVA_NMI_SANDBOX_MERCHANT_ID:'1376550', RVA_NMI_SANDBOX_CAD_PROCESSOR_ID:'ccprocessora',
    RVA_NMI_SANDBOX_API_KEY:'unused', RVA_NMI_SANDBOX_TOKENIZATION_KEY:'fake-public-fields',
    RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY:'unused-sign', RVA_BILLING_NMI_SANDBOX_APPROVED:'true',
    RVA_BILLING_NMI_SANDBOX_MERCHANT_ID:'1376550', RVA_BILLING_NMI_SANDBOX_API_KEY:'fake-dedicated',
    RVA_BILLING_NMI_SANDBOX_TOKENIZATION_KEY:'fake-public-fields', RVA_BILLING_PREVIEW_WORKER_TOKEN:worker,
  };
  const calls = [];
  let outbound, outcome, claim;
  const xml = data => new Response('<nm_response>' + data + '</nm_response>');
  async function transport(url, opts) {
    if (url === db + '/auth/v1/user') {
      calls.push('auth');
      return Response.json({id:actor,email_confirmed_at:'2026-12-22'});
    }
    if (url === db + '/rest/v1/rpc/billing_test_claim_renewal') {
      claim = JSON.parse(opts.body);
      calls.push(claim.p_action);
      if (fault === 'empty') return Response.json(null);
      if (fault === 'forbidden') return Response.json({}, {status:403});
      return Response.json({vault_id:'offline-vault',initial_transaction_id:'1001',payer_email:payer,
        attempt:{reference,id:randomUUID(),currency:'CAD',provider_mode:'sandbox',status:'processing',
          purpose:'membership_renewal',amount_cents:9900,billing_subscription_id:subscription,
          membership_cycle:fault === 'stale' ? 3 : 2}});
    }
    if (url === db + '/rest/v1/rpc/nmi_payment_command') {
      const operation = JSON.parse(opts.body);
      calls.push(operation.p_action);
      outcome = operation.p_data;
      return Response.json({status:outcome.status === 'paid' ? 'succeeded' : outcome.status});
    }
    if (url === 'https://secure.nmi.com/api/query.php') {
      const report = opts.body.get('report_type');
      calls.push(report || 'check');
      if(report === 'test_mode_status') return xml(mode);
      if(report === 'profile') return xml(fault === 'wrong-account' ? profile.replace('1376550','999') : profile);
      return xml('<transaction><transaction_id>1002</transaction_id><order_id>' + reference +
        '</order_id><original_transaction_id>' + (fault === 'wrong-initial' ? '1000' : '1001') +
        '</original_transaction_id><currency>CAD</currency><processor_id>' + (fault === 'wrong-route' ? 'ccprocessorb' : 'ccprocessora') +
        '</processor_id><condition>pendingsettlement</condition><action><amount>99.00</amount>' +
        '<action_type>sale</action_type><success>1</success></action></transaction>');
    }
    if (url !== 'https://secure.nmi.com/api/transact.php') throw Error('Unexpected destination');
    calls.push('boundary');
    outbound = Object.fromEntries(opts.body);
    if (fault === 'stop') throw Error('Dry run ended before network');
    if (fault === 'decline') return new Response('response=2&response_code=202&type=sale');
    return new Response('response=1&response_code=100&type=sale&transactionid=1002');
  }
  const body = {subscription_id:subscription, ...(fault === 'override' && {vault_id:'other'})};
  const request = new Request(origin + '/api/billing-subscriptions/' + action, {method:'POST',
    headers:{origin, ...(fault !== 'anonymous' && {Authorization:'Bearer ' + (job ? worker : 'test')})},
    body:job ? ({json:'{}',emptyStream:'',override:'{"amount":1}'})[fault] : JSON.stringify(body)});
  const grant = fault === 'locked' ? authorizedCycle() : cycle;
  const result = action === 'scheduled'
    ? await scheduled.scheduledCycle(env,env,grant).catch(error => Response.json({error:error.code},{status:error.status}))
    : await handleBillingSubscriptions(request, env, {fetcher:transport, prepareCheckout:async()=>{},
      collectRenewal:managedRenewal(env,env,grant)});
  const reply = await result.json();
  assert.doesNotMatch(JSON.stringify(reply), /vault|@|100[12]|secret|dedicated|attempt|subscription_id|token/i);
  if (outbound) {
    assert.deepEqual(outbound,{type:'sale',payment:'creditcard',security_key:'fake-dedicated',test_mode:'enabled',
      processor_id:'ccprocessora',currency:'CAD',amount:'99.00',orderid:reference,customer_vault_id:'offline-vault',
      initial_transaction_id:'1001',initiated_by:'merchant',stored_credential_indicator:'used',billing_method:'recurring'});
    assert.equal(claim.p_previous, cycle.previousDecline ?? null);
    assert.equal(claim.p_data.actor_id, job ? undefined : actor);
    assert.deepEqual(claim.p_data.sandbox_recipients, [payer]);
    assert.equal(claim.p_subscription,subscription);
    assert.equal(outcome.reference,reference);
  }
  return {calls,reply,status:result.status,outcome};
}

for (const action of ['run-due','staff-charge-due','staff-retry']) {
  test(action + ' stops before any I/O without authorization, dry run reaches one fake stored sale', async () => {
    const locked = await exercise(action,'locked');
    assert.equal(locked.status,403);
    assert.deepEqual(locked.calls,[]);
    const stop = await exercise(action,'stop');
    assert.equal(stop.status,503);
    assert.equal(stop.outcome.status,'review');
    assert.deepEqual(stop.calls,[...(action==='run-due'?[]:['auth']), 'test_mode_status','profile',
      action==='run-due'?'due_claim':action.replaceAll('-','_'),'boundary','outcome']);
  });
}
test('denied access, changed cycle and malformed permit cannot reach a transaction',async () => {
  for (const [route, fault] of [['run-due','expired'],['staff-retry','missing-decline'],
    ['staff-charge-due','anonymous'],['run-due','anonymous'],['staff-retry','override'],
    ['run-due','wrong-account'],['staff-charge-due','forbidden'],['staff-charge-due','stale']]) {
    const result = await exercise(route,fault);
    assert.ok(result.status>=400,fault);
    assert.ok(!result.calls.includes('boundary'),fault);
  }
  const empty = await exercise('run-due','empty');
  assert.deepEqual(empty.reply,{processed:0});
  assert.ok(!empty.calls.includes('boundary'));
});
test('only an exact simulated Query can record success, no automatic retry after a decline or ambiguous response',async () => {
  for (const [fault,expected] of [['approved','paid'],['decline','failed'],['wrong-route','review'],['wrong-initial','review']]) {
    const result = await exercise('staff-retry',fault);
    assert.equal(result.outcome.status,expected);
    assert.equal(result.calls.filter(c=>c==='boundary').length,1);
    assert.equal(result.calls.filter(c=>c==='outcome').length,1);
  }
});
test('scheduled entry has no collection permit even for an exact preview tick',async () => {
  assert.equal(authorizedCycle(),undefined);
  assert.ok(scheduled.config.schedule);
  for (const published of [true,false]) {
    const res=await scheduled.default(new Request(origin),{deploy:{context:'deploy-preview',published}});
    assert.deepEqual(await res.json(),{processed:0,disabled:true});
  }
  const stop=await exercise('scheduled','stop');
  assert.equal(stop.status,503);
  assert.equal(stop.outcome.status,'review');
  assert.deepEqual(stop.calls,['test_mode_status','profile','due_claim','boundary','outcome']);
});
test('worker accepts empty scheduler envelopes only after authentication', async () => {
  for (const code of ['json','emptyStream']) {
    const result=await exercise('run-due',code);
    assert.equal(result.outcome.status,'paid');
    assert.equal(result.calls.filter(c=>c==='boundary').length,1);
  }
  const blocked=await exercise('run-due','override');
  assert.equal(blocked.status,400);
  assert.deepEqual(blocked.calls,[]);
});
