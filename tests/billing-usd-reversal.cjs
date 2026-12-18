'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');

const gateway = 'https://sandbox.nmi.com/api/';
const original = {transactionId:'1001', order:'test-order-350', amountCents:8900,
  securityKey:'test-fixture-key', processorId:'ccprocessora'};

function action(type, amount) {
  return `<action><action_type>${type}</action_type><amount>${amount}</amount>
    <success>1</success><response_code>100</response_code></action>`;
}

function sale(condition = 'complete') {
  return `<nm_response><transaction><transaction_id>1001</transaction_id><currency>USD</currency>
    <processor_id>8548094</processor_id><order_id>test-order-350</order_id>
    <condition>${condition}</condition>${action('sale', '89.00')}</transaction></nm_response>`;
}

function result(operation) {
  if (operation === 'void') return sale('canceled').replace('</transaction>', action('void', '0.00') + '</transaction>');
  return sale().replace('<transaction_id>1001', '<original_transaction_id>1001</original_transaction_id><transaction_id>1002')
    .replace(action('sale', '89.00'), action('refund', '-89.00'));
}

async function fixture(operation, {before = sale(operation === 'refund' ? 'complete' : 'pendingsettlement'),
    after = result(operation), duplicate = false} = {}) {
  const {sandboxNmiEvidence} = await import('../netlify/nmi-billing-preview-functions/_shared/sandbox-transport.mts');
  const {nmiGateway} = await import('../netlify/functions/_shared/nmi.mjs');
  const {recordNmiOutcome} = await import('../netlify/functions/_shared/nmi-outcomes.mjs');
  const calls = [], outcomes = [];
  const proof = sandboxNmiEvidence(async (url, options) => {
    calls.push([url, options.redirect, Object.fromEntries(options.body)]);
    if (url === gateway + 'query.php') {
      const xml = calls.length === 1 ? before : after;
      if (xml === null) throw Error('sensitive-fixture');
      return new Response(xml);
    }
    if (url !== gateway + 'transact.php') throw Error('Unexpected request');
    return new Response('response=1&response_code=100&type=' + operation + '&transactionid=' +
      (operation === 'void' ? '1001' : '1002') + (duplicate ? '&transactionid=1002' : ''));
  });
  const provider = nmiGateway({get:key => ({
    RVA_PAYMENTS_MODE:'sandbox', RVA_PAYMENTS_ENABLED:'true', RVA_NMI_SANDBOX_API_KEY:original.securityKey,
  })[key]}, proof.fetcher);
  const attempt = {currency:'USD', amount_cents:8900, reference:'test-reversal', original_transaction_id:'1001',
    provider_mode:'sandbox'};
  const perform = () => recordNmiOutcome(async (_, data) => outcomes.push(data), attempt,
    () => provider[operation]({transactionId:'1001', amountCents:8900, currency:'USD', reference:attempt.reference}));
  return {proof, calls, perform, outcomes, check: overrides => proof.preflightUsdReversal({...original, operation, ...overrides})};
}

for (const operation of ['refund', 'void']) {
  test('USD ' + operation + ' checks settlement first and confirms one linked result before recording it', async t => {
    const logs = t.mock.method(console, 'info', () => {});
    const {proof, check, calls, perform, outcomes} = await fixture(operation);
    assert.equal(await check(), true);
    await perform();
    await proof.verify();
    assert.deepEqual(calls.map(([url, redirect]) => [url, redirect]), [
      [gateway + 'query.php', 'error'], [gateway + 'transact.php', 'error'], [gateway + 'query.php', 'error'],
    ]);
    assert.equal(calls[0][2].transaction_id, '1001');
    assert.equal(calls[1][2].transactionid, '1001');
    assert.equal(calls[1][2].type, operation);
    assert.equal(calls[1][2].amount, operation === 'refund' ? '89.00' : undefined);
    assert.equal(calls[2][2].transaction_id, operation === 'refund' ? '1002' : '1001');
    assert.deepEqual(outcomes.map(x => x.status), [operation === 'refund' ? 'refunded' : 'voided']);
    assert.equal(await check(), false);
    await assert.rejects(perform(), /provider_response_uncertain/);
    assert.equal(calls.length, 3);
    assert.doesNotMatch(JSON.stringify(logs.mock.calls.map(x => x.arguments)), /test-fixture|test-order|1001|1002/);
  });

  test('USD ' + operation + ' rejects an uncertain or ineligible original without sending a reversal', async () => {
    const expected = sale(operation === 'refund' ? 'complete' : 'pendingsettlement');
    for (const before of [
      sale(operation === 'void' ? 'complete' : 'pendingsettlement'), sale('pending'), sale('canceled'), null,
      expected.replace('USD', 'CAD'), expected.replace('1001', '1002'), expected.replace('89.00', '88.99'),
      expected.replace('test-order-350', 'other'), expected.replace('8548094', '8548095'),
      expected.replace('8548094', ''), expected.replace('sale', 'auth'), expected.replace('>100<', '>300<'),
      expected.replace('</transaction>', '<original_transaction_id>1002</original_transaction_id></transaction>'),
      expected.replace('</transaction>', action('void', '0.00') + '</transaction>'),
      expected.replace('</transaction>', action('refund', '-89.00').replace('>1<', '>0<') + '</transaction>'),
      expected.replace('</transaction>', '<processor_id>8548094</processor_id></transaction>'),
    ]) {
      const {check, calls, perform} = await fixture(operation, {before});
      assert.equal(await check(), false);
      await assert.rejects(perform(), /provider_response_uncertain/);
      assert.deepEqual(calls.map(([url]) => url), [gateway + 'query.php']);
    }
  });

  test('USD ' + operation + ' quarantines uncertain gateway replies without retrying', async t => {
    t.mock.method(console, 'info', () => {});
    const xml = result(operation);
    for (const options of [
      {after:null}, {after:xml.replace('USD', 'CAD')}, {after:xml.replace('8548094', 'other')},
      {after:xml.replace('1001', '2345')}, {after:xml.replace('89.00', '88.99')},
      {after:xml.replace('test-order-350', 'other')}, {after:xml.replace('>100<', '>300<')}, {duplicate:true},
    ]) {
      const {check, calls, perform, outcomes} = await fixture(operation, options);
      assert.equal(await check(), true);
      await assert.rejects(perform(), /provider_response_uncertain/);
      assert.deepEqual(outcomes.map(x => x.status), ['review']);
      assert.equal(calls.filter(([url]) => url === gateway + 'transact.php').length, 1);
    }
  });
}

test('USD preflight binds the exact TEST amount, processor, operation, key and original transaction', async () => {
  for (const invalid of [{amountCents:1}, {order:''}, {processorId:'unapproved'}, {securityKey:''},
    {transactionId:'000'}, {operation:'sale'}]) {
    const {check, calls} = await fixture('refund');
    assert.equal(await check(invalid), false);
    assert.deepEqual(calls, []);
  }
  for (const mismatch of [{type:'void'}, {amount:'1.00'}, {transactionid:'1002'}, {security_key:'wrong-key'},
    {processor_id:'injected'}]) {
    const {proof, check, calls} = await fixture('refund', {before:sale().replace('8548094','ccprocessorb')});
    assert.equal(await check({processorId:'8548095'}), true);
    const body = new URLSearchParams({security_key:original.securityKey, amount:'89.00', type:'refund',
      transactionid:original.transactionId, ...mismatch});
    await assert.rejects(proof.fetcher(gateway + 'transact.php', {method:'POST', body}), /Unverified USD reversal/);
    assert.deepEqual(calls.map(([url]) => url), [gateway + 'query.php']);
  }
});

test('USD sale requires the approved processor, Ontario billing country and exact price on both requests', async t => {
  t.mock.method(console, 'info', () => {});
  const {sandboxNmiEvidence} = await import('../netlify/nmi-billing-preview-functions/_shared/sandbox-transport.mts');
  const fields = {type: 'sale', processor_id: 'ccprocessora', amount: '89.00', payment_token: 'fixture-only',
    currency: 'USD', country: 'CA', orderid: original.order, security_key: original.securityKey};
  for (const [overrides, response, expectedCalls] of [
    [{country:'US'}, sale(), 0], [{processor_id:'unexpected'}, sale(), 0], [{amount:'88.00'}, sale(), 0],
    [{customer_vault:'add_customer'}, sale(), 0], [{}, sale().replace('8548094','8548095'), 2],
    [{}, sale().replace('8548094',''), 2], [{}, sale().replace('89.00','88.00'), 2],
  ]) {
    const calls = [];
    const proof = sandboxNmiEvidence(async url => {
      calls.push(url);
      return new Response(url.endsWith('/query.php') ? response : 'response=1&response_code=100&type=sale&transactionid=1001');
    });
    await assert.rejects(proof.fetcher(gateway + 'transact.php', {
      method:'POST', body:new URLSearchParams({...fields, ...overrides}),
    }));
    assert.equal(calls.length, expectedCalls);
  }
});
