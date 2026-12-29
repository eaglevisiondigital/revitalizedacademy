import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {eventGateway, prices} from './gateway.mjs';

const reference = 'a619d880-df99-440a-8257-c597938e946f';
const validation = {reference, paymentToken: 'fixture-once'};
const purchase = {reference, plan: '1', amountCents: 9900, vaultId: 'card-b', initialTransactionId: '1001'};
const fields = 'event-fixture-fields';
const bindings = {
  CONTEXT: 'deploy-preview',
  RVA_BILLING_NMI_SANDBOX_APPROVED: 'true',
  RVA_BILLING_NMI_SANDBOX_MERCHANT_ID: '1376550',
  RVA_NMI_SANDBOX_MERCHANT_ID: '1376550',
  RVA_NMI_SANDBOX_API_KEY: 'event-fixture-api',
  RVA_NMI_SANDBOX_CAD_PROCESSOR_ID: 'ccprocessora',
  RVA_BILLING_NMI_SANDBOX_TOKENIZATION_KEY: fields,
  RVA_NMI_SANDBOX_TOKENIZATION_KEY: fields,
  RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY: 'event-fixture-signing',
};
const mode = '<test_mode_enabled>true</test_mode_enabled>';
const xml = body => '<nm_response>' + body + '</nm_response>';
const profile = xml('<merchant id="1376550"><company>Champion Life Giving TEST</company></merchant>' + mode +
  '<processors><processor id="ccprocessora"><currencies>CAD USD</currencies></processor>' +
  '<processor id="ccprocessorb"><currencies>CAD USD</currencies></processor></processors>');

function offline(t) {
  // Scope the synthetic tokenization digest override to this offline test.
  const hash = crypto.hash;
  t.mock.method(crypto, 'hash', (alg, data, ...args) => alg === 'sha256' && data === fields
    ? '1962c5b797e05905c926e89a87067750f71ce597bff9cf7646ca3e29fbf6febe' : hash(alg, data, ...args));
}

function fixture(options = {}) {
  const env = {...bindings, ...options.env};
  const calls = [];
  const code = options.code || '100';
  const ok = code === '100';
  let sale;
  const transport = async (url, request) => {
    const data = Object.fromEntries(request.body);
    calls.push({url, data, request});
    if (url === 'https://secure.nmi.com/api/transact.php') {
      if (options.lost) throw Error('unconfirmed');
      sale = data;
      const reply = new URLSearchParams({response: ok ? '1' : '2', response_code: code,
        type: sale.type, orderid: reference, transactionid: '1002', customer_vault_id: 'card-b'});
      return new Response(reply.toString() + (options.extra || ''));
    }
    assert.equal(url, 'https://secure.nmi.com/api/query.php');
    if (data.report_type === 'profile') return new Response(options.profile ?? profile);
    if (data.report_type === 'test_mode_status') return new Response(options.mode ?? xml(mode));
    const validating = sale.type === 'validate';
    const tx = xml('<transaction><transaction_id>1002</transaction_id><order_id>' + reference + '</order_id>' +
      '<currency>CAD</currency><processor_id>ccprocessora</processor_id><customer_vault_id>card-b</customer_vault_id>' +
      (validating ? '<cc_number>xxxx4321</cc_number><cc_exp>1240</cc_exp><cc_type>visa</cc_type>'
        : '<initial_transaction_id>1001</initial_transaction_id><initiated_by>customer</initiated_by>') +
      '<condition>' + (ok ? 'complete' : 'declined') + '</condition>' +
      '<action><action_type>' + sale.type + '</action_type><amount>' + (sale.amount || '0.00') + '</amount>' +
      '<success>' + (ok ? '1' : '0') + '</success><response_code>' + code + '</response_code></action></transaction>');
    return new Response(options.edit ? options.edit(tx) : tx);
  };
  const maySubmit = Object.hasOwn(options, 'permit') ? options.permit : () => true;
  return {gateway: eventGateway({get: name => env[name]}, transport, maySubmit), calls};
}

test('event price pins reject substitutions, extra fields and stale IDs before any network request', async t => {
  offline(t);
  assert.deepEqual(prices, {'1': 9900, '3': 26700, '6': 47400, '12': 82800});
  assert.ok(Object.isFrozen(prices));
  const {gateway, calls} = fixture();
  assert.deepEqual(Object.keys(gateway).sort(), ['cardForm', 'pay', 'validate']);
  for (const overrides of [
    {plan: 1}, {plan: '01'}, {plan: 'constructor'}, {plan: '3'}, {plan: '9'}, {plan: undefined},
    {amountCents: 8900}, {amountCents: 26700}, {amountCents: '9900'}, {currency: 'USD'},
    {vaultId: '0'}, {initialTransactionId: 'bad'}, {reference: 'bad'}, {paymentToken: 'unknown'},
    {initiated_by: 'merchant'}, {processor_id: 'ccprocessorb'},
  ]) await assert.rejects(gateway.pay({...purchase, ...overrides}));
  assert.equal(calls.length, 0);
});

for (const [plan, amountCents] of Object.entries(prices)) {
  test('one explicit customer purchase for plan ' + plan + ', no subscription or second attempt', async t => {
    offline(t);
    const {gateway, calls} = fixture();
    const data = {...purchase, plan, amountCents};
    const result = gateway.pay(data);
    data.vaultId = 'late-change';
    await assert.rejects(gateway.pay({...purchase, plan, amountCents}));
    assert.deepEqual(await result, {status: 'paid', transactionId: '1002'});
    assert.deepEqual(calls.map(c => c.data.report_type || c.data.type || c.data.transaction_id),
      ['test_mode_status', 'profile', 'sale', '1002']);
    assert.deepEqual(calls[2].data, {
      security_key: bindings.RVA_NMI_SANDBOX_API_KEY, type: 'sale', amount: (amountCents / 100).toFixed(2),
      payment: 'creditcard', test_mode: 'enabled', processor_id: 'ccprocessora', orderid: reference, currency: 'CAD',
      customer_vault_id: 'card-b', initial_transaction_id: '1001', initiated_by: 'customer',
      stored_credential_indicator: 'used',
    });
    assert.equal(calls[2].request.redirect, 'error');
    assert.equal(calls[2].request.credentials, 'omit');
  });
}

test('an explicit card change validates only, without recurring instruction or payment', async t => {
  offline(t);
  const {gateway, calls} = fixture();
  assert.deepEqual(await gateway.cardForm(), {gateway: 'nmi', mode: 'sandbox', tokenizationKey: fields});
  assert.deepEqual(await gateway.validate(validation), {status:'validated', vaultId:'card-b',
    initialTransactionId:'1002', brand:'Visa', last4:'4321', expiryMonth:12, expiryYear:2040});
  await assert.rejects(gateway.pay(purchase));
  const writes = calls.filter(c => c.data.type);
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0].data, {
    security_key: bindings.RVA_NMI_SANDBOX_API_KEY, type: 'validate', payment_token: validation.paymentToken,
    payment: 'creditcard', test_mode: 'enabled', processor_id: 'ccprocessora', orderid: reference, currency: 'CAD',
    customer_vault: 'add_customer', initiated_by: 'customer', stored_credential_indicator: 'stored',
  });
});

test('bad TEST binding or expired permission stops before any submission', async t => {
  offline(t);
  for (const options of [
    {env:{CONTEXT:'production'}}, {env:{RVA_NMI_SANDBOX_MERCHANT_ID:'1373228'}},
    {env:{RVA_NMI_SANDBOX_CAD_PROCESSOR_ID:'ccprocessorb'}},
    {env:{RVA_NMI_SANDBOX_API_KEY:undefined,RVA_BILLING_NMI_SANDBOX_API_KEY:'no-fallback'}},
    {mode:xml(mode.replace('true','false'))}, {profile:profile.replace('1376550','1370202')},
    {permit:undefined}, {permit:()=>false}, {permit:()=>1}, {permit:async()=>true},
  ]) {
    const {gateway, calls} = fixture(options);
    await assert.rejects(gateway.pay(purchase));
    assert.ok(!calls.some(c => c.data.type));
  }
});

test('an ambiguous response or mismatched evidence locks this attempt without exposing provider data', async t => {
  offline(t);
  for (const options of [
    {lost:true}, {extra:'&response=1'}, {extra:'&currency=USD'}, {extra:'&initiated_by=merchant'},
    {extra:'&billing_method=recurring'}, {extra:'&stored_credential_indicator=stored'},
    {edit:s=>s.replace('card-b','card-a')}, {edit:s=>s.replace('1001','1005')},
    {edit:s=>s.replace('99.00','1.00')}, {edit:s=>s.replace('customer</initiated_by>','merchant</initiated_by>')},
    {edit:s=>s.replace('ccprocessora','ccprocessorb')}, {edit:s=>s.replace(reference,'mismatch')},
    {edit:s=>s.replace('<customer_vault_id>card-b</customer_vault_id>','').replace('<initial_transaction_id>1001</initial_transaction_id>','')},
    {edit:s=>s.replace('</transaction>','<billing_method>recurring</billing_method></transaction>')},
  ]) {
    const {gateway, calls} = fixture(options);
    assert.deepEqual(await gateway.pay(purchase), {status:'unknown'});
    await assert.rejects(gateway.pay(purchase));
    assert.equal(calls.filter(c => c.data.type).length, 1);
  }
});

test('confirmed declines expose only classification and response code', async t => {
  offline(t);
  for (const [code,status] of [['202','soft'],['201','hard'],['250','stop']]) {
    const {gateway} = fixture({code});
    assert.deepEqual(await gateway.pay(purchase), {status, code:'nmi_'+code});
  }
});
