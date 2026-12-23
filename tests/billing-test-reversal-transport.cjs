'use strict';
const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {hash} = require('../netlify/functions/_shared/payment-domain.mjs');
const {recordNmiOutcome} = require('../netlify/functions/_shared/nmi-outcomes.mjs');
const {inspectTestSale, inspectTestReversal} =
  require('../netlify/nmi-billing-preview-functions/_shared/test-reversal-transport.mts');
const scope = require('../config/nmi-billing-preview.json');
const pin = scope.acceptance.testFieldsKeySha256;
const initialFetch = global.fetch;
let external = 0;
before(() => {
  scope.acceptance.testFieldsKeySha256 = hash('fake-public-fields');
  global.fetch = () => { external++; throw Error('No external calls'); };
});
after(() => {
  scope.acceptance.testFieldsKeySha256 = pin;
  global.fetch = initialFetch;
  assert.equal(external, 0);
});

const origin = 'https://deploy-preview-350--' + scope.host;
const mode = '<test_mode_enabled>true</test_mode_enabled>';
const profile = '<merchant id="1376550"><company>Champion Life Giving TEST</company></merchant>' +
  '<account_details><account_status>active</account_status>' + mode + '</account_details>' +
  '<processors>' + ['ccprocessora','ccprocessorb'].map(id => '<processor><id>' + id +
    '</id><currencies>CAD USD</currencies></processor>').join('') + '</processors>';
const action = (type, amount) => '<action><action_type>' + type + '</action_type><amount>' + amount +
  '</amount><success>1</success><response_code>100</response_code></action>';
const sale = action('sale', '3.00');
const settle = action('settle','3.00');

function fixture(operation, fault = {}) {
  const refund = operation === 'refund';
  const original = {attemptId:randomUUID(), transactionId:'10000000001', order:randomUUID(), amountCents:300};
  const reversalTransactionId = refund || fault.split ? '10000000002' : original.transactionId;
  const claim = {id:randomUUID(), reference:randomUUID(), status:'processing', provider_mode:'sandbox',
    purpose:operation, currency:'CAD', amount_cents:refund?1:300, original_attempt_id:original.attemptId,
    original_transaction_id:original.transactionId};
  const account = {
    CONTEXT:'deploy-preview', DEPLOY_PRIME_URL:origin, RVA_PAYMENTS_ORIGIN:origin,
    RVA_PAYMENTS_SUPABASE_URL:'https://' + scope.projectRef + '.supabase.co',
    RVA_PAYMENTS_ENABLED:'true', RVA_PAYMENTS_MODE:'sandbox', RVA_PAYMENT_GATEWAY:'nmi',
    RVA_NMI_SANDBOX_MERCHANT_ID:'1376550', RVA_NMI_SANDBOX_CAD_PROCESSOR_ID:'ccprocessora',
    RVA_NMI_SANDBOX_TOKENIZATION_KEY:'fake-public-fields', RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY:'fake-sign',
    RVA_NMI_SANDBOX_API_KEY:'wrong-key', ...fault.env,
  };
  const runtime = {
    RVA_BILLING_NMI_SANDBOX_APPROVED:'true', RVA_BILLING_NMI_SANDBOX_MERCHANT_ID:'1376550',
    RVA_BILLING_NMI_SANDBOX_API_KEY:'fake-dedicated', RVA_BILLING_NMI_SANDBOX_TOKENIZATION_KEY:'fake-public-fields',
    ...fault.runtime,
  };
  const envelope = data => '<nm_response>' + data + '</nm_response>';
  const transaction = (id, condition, actions) => envelope('<transaction><transaction_id>' + id +
    '</transaction_id><processor_id>8548094</processor_id><currency>CAD</currency><order_id>' + original.order +
    '</order_id><original_transaction_id>' + original.transactionId + '</original_transaction_id><condition>' +
    condition + '</condition>' + actions + '</transaction>');
  const before = transaction(original.transactionId, refund ? 'complete' : 'pendingsettlement', sale + (refund ? settle : ''));
  const after = transaction(reversalTransactionId, refund ? 'pendingsettlement' : 'canceled',
    (original.transactionId === reversalTransactionId ? sale : '') + action(operation, refund ? '-0.01' : '0.00'));
  const calls = [];
  const transport = async (url, opts) => {
    const fields = Object.fromEntries(opts.body);
    calls.push({url, fields, redirect:opts.redirect, method:opts.method});
    if (url === 'https://secure.nmi.com/api/query.php') {
      if (fields.report_type === 'test_mode_status') return new Response(envelope(fault.mode ?? mode));
      if (fields.report_type === 'profile') return new Response(envelope(fault.profile ?? profile));
      const post = fault.recover || calls.some(c => c.fields.type);
      if (fault.queryFailure === (post ? 'post' : 'pre')) throw Error('fake-dedicated');
      const xml = post ? after : before;
      return new Response((post ? fault.post : fault.pre)?.(xml) ?? xml);
    }
    if (url !== 'https://secure.nmi.com/api/transact.php' || fault.timeout) throw Error('fake-dedicated');
    return new Response(fault.reply ?? 'response=1&response_code=100&type=' + operation + '&transactionid=' + reversalTransactionId);
  };
  const env = {get:name => account[name], transport};
  const bindings = {get:name => runtime[name]};
  const args = [env, bindings, original];
  return {original, claim, calls, reversalTransactionId, inspect:() => inspectTestSale(...args),
    recover:() => inspectTestReversal(env, bindings, {...original, operation, reversalTransactionId})};
}

for (const operation of ['refund','void']) {
  test('TEST ' + operation + ' requires the matching settlement, full linked original and one protected POST', async () => {
    const f = fixture(operation);
    const proof = await f.inspect();
    assert.equal(f.calls.length, 3);
    assert.equal(proof.operation, operation);
    assert.equal(proof.condition, operation === 'refund' ? 'complete' : 'pendingsettlement');
    assert.equal(proof.settleAction, operation === 'refund');
    const result = proof.reverse(f.claim);
    await assert.rejects(proof.reverse(f.claim), {code:'reversal_not_available'});
    const outcome = await result;
    assert.equal(outcome.condition, operation === 'refund' ? 'pendingsettlement' : 'canceled');
    assert.equal(outcome.status, operation === 'refund' ? 'refunded' : 'voided');
    assert.equal(outcome.provider_transaction_id, f.reversalTransactionId);
    assert.equal(outcome.original_transaction_id, f.original.transactionId);
    assert.equal(f.calls.length, 5);
    for (const [i, call] of f.calls.entries()) {
      assert.equal(call.url, 'https://secure.nmi.com/api/' + (i === 3 ? 'transact.php' : 'query.php'));
      assert.equal(call.fields.security_key,'fake-dedicated');
      assert.equal(call.method,'POST');
      assert.equal(call.redirect,'error');
    }
    assert.equal(f.calls[2].fields.transaction_id, f.original.transactionId);
    assert.deepEqual(f.calls[3].fields, {type:operation, transactionid:f.original.transactionId,
      test_mode:'enabled', security_key:'fake-dedicated', ...(operation === 'refund' && {amount:'0.01'})});
    assert.equal(f.calls[4].fields.transaction_id, f.reversalTransactionId);
  });

  test('TEST ' + operation + ' recovery is read-only and proves the original link', async () => {
    const f = fixture(operation, {recover:true, split:true});
    const result = await f.recover();
    assert.deepEqual(result, {operation, condition:operation === 'refund' ? 'pendingsettlement' : 'canceled'});
    assert.equal(f.calls.length,3);
    assert.equal(f.calls[2].fields.transaction_id,f.reversalTransactionId);
    assert.ok(f.calls.every(c => c.url.endsWith('/query.php')));
    const missing = fixture(operation, {recover:true,split:true,post:x=>x.replace(/<original_transaction_id>.*?<\/original_transaction_id>/,'')});
    await assert.rejects(missing.recover(), {code:'test_query_original_transaction_id_mismatch'});
    assert.equal(missing.calls.length,3);
  });
}

test('TEST credentials and both Query identity reports are mandatory before transaction inspection', async () => {
  for (const fault of [{mode:mode.replace('true','false')}, {profile:profile.replace('1376550','123')},
    {profile:profile.replace('ccprocessorb','ccprocessora')}, {runtime:{RVA_BILLING_NMI_SANDBOX_API_KEY:''}},
    {env:{RVA_PAYMENTS_MODE:'live'}}, {env:{RVA_PAYMENTS_SUPABASE_URL:'https://other.invalid'}},
    {env:{RVA_NMI_SANDBOX_CAD_PROCESSOR_ID:'ccprocessorb'}}, {env:{DEPLOY_PRIME_URL:'https://other.invalid'}}]) {
    const f = fixture('refund',fault);
    await assert.rejects(f.inspect(), {code:'test_identity_unavailable'});
    assert.ok(f.calls.every(c => c.fields.report_type));
  }
});

test('TEST original Query rejects mismatches, prior attempts, ambiguous XML and wrong settlement without posting', async () => {
  for (const [pre,reason] of [
    [x=>x.replace('8548094','8548095'),'processor_id_mismatch'], [x=>x.replace('CAD','USD'),'currency_mismatch'],
    [x=>x.replace('<transaction_id>','<transaction_id>2'),'transaction_id_mismatch'],
    [x=>x.replace('<order_id>','<order_id>x'),'order_id_mismatch'],
    [x=>x.replace('<transaction>','<transaction><test_mode_enabled>false</test_mode_enabled>'),'mode_mismatch'],
    [x=>x.replace('complete','canceled'),'condition_mismatch'], [x=>x.replace('3.00','3.01'),'amount_mismatch'],
    [x=>x.replace(sale,sale+action('refund','-3.00')),'state_or_actions_mismatch'],
    [x=>x.replace('<currency>', '<currency>CAD</currency><currency>'),'malformed'],
    [x=>x.replace('<transaction>', '<transaction><nested>'+sale+'</nested>'),'malformed'],
    [x=>x.replace('complete','pendingsettlement'),'state_or_actions_mismatch'],
  ]) {
    const f = fixture('refund',{pre});
    await assert.rejects(f.inspect(), {code:'test_query_'+reason});
    assert.equal(f.calls.length,3);
  }
  await assert.rejects(fixture('void',{queryFailure:'pre'}).inspect(), {code:'test_query_transport'});
});

test('TEST sale cannot authorize a substituted claim or operation', async () => {
  const f = fixture('void');
  const proof = await f.inspect();
  for (const change of [{purpose:'refund'},{original_attempt_id:randomUUID()},{original_transaction_id:'2'},
    {currency:'USD'},{amount_cents:301},{status:'succeeded'},{reference:f.original.order},{provider_mode:'live'}]) {
    await assert.rejects(proof.reverse({...f.claim,...change}), {code:'reversal_not_available'});
  }
  assert.equal(f.calls.length,3);
});

test('TEST ambiguous approval or post-Query mismatch is persisted for review, with zero financial retries', async () => {
  const reply = 'response=1&response_code=100&type=refund&transactionid=10000000002';
  for (const fault of [{timeout:true},{queryFailure:'post'},{reply:reply+'&response=1'},{reply:reply+'&currency=USD'},
    {reply:reply+'&partial_payment_balance=2.00'}, {reply:reply+'&amount=2.99'}, {reply:reply+'&processor_id=ccprocessorb'},
    {reply:reply.replace('refund','void')},{reply:reply.replace('00002','00001')},
    {reply:'response=3&response_code=420&responsetext=duplicate'}, {post:x=>x.replace('-0.01','-3.00')},
    {post:x=>x.replace('8548094','8548095')}, {post:x=>x.replace('pendingsettlement','canceled')},
    {post:x=>x.replace('<original_transaction_id>','<original_transaction_id>2')}]) {
    const f = fixture('refund',fault);
    const proof = await f.inspect();
    const saved = [];
    await assert.rejects(recordNmiOutcome(async (_,data)=>saved.push(data), f.claim, ()=>proof.reverse(f.claim)),
      {code:'provider_response_uncertain'});
    assert.deepEqual(saved,[{reference:f.claim.reference,provider_mode:'sandbox',amount_cents:1,currency:'CAD',status:'review'}]);
    await assert.rejects(proof.reverse(f.claim), {code:'reversal_not_available'});
    assert.equal(f.calls.filter(c=>c.fields.type).length,1);
  }
});

test('TEST void must match the same unsettled sale, canceled condition and full void amount', async () => {
  for (const post of [x=>x.replace(sale,''),x=>x.replace('0.00','2.00'),x=>x.replace('canceled','complete'),
    x=>x.replace(sale,sale+settle),x=>x.replace('<order_id>','<order_id>x')]) {
    const f = fixture('void',{post});
    const proof = await f.inspect();
    await assert.rejects(proof.reverse(f.claim), {code:'provider_response_uncertain'});
  }
});

test('TEST gateway decline exposes only a normalized reason and code', async () => {
  const f = fixture('refund',{reply:'response=2&response_code=202&type=refund&responsetext=Not+yet+settled'});
  const proof = await f.inspect();
  const outcome = await proof.reverse(f.claim);
  assert.equal(outcome.status,'failed');
  assert.equal(outcome.failure_code,'nmi_202');
  assert.equal(outcome.reason_category,'not_settled');
  assert.equal(f.calls.length,4);
});
