import assert from 'node:assert/strict';
import {test} from 'node:test';
import crypto from 'node:crypto';
import {verifyWebhook} from './webhook.mjs';

// Fake identities and locally signed malformed messages only. No provider,
// inbox, HTTP transport, account, permit or database dependency.
const signer = crypto.randomBytes(32).toString('hex');
const fields = 'synthetic-456-fields';
const bindings = {
  CONTEXT: 'deploy-preview', RVA_PAYMENTS_MODE: 'sandbox',
  RVA_PAYMENT_GATEWAY: 'nmi', RVA_PAYMENTS_ENABLED: 'true',
  RVA_BILLING_NMI_SANDBOX_APPROVED: 'true',
  RVA_BILLING_NMI_SANDBOX_MERCHANT_ID: '1376550', RVA_NMI_SANDBOX_MERCHANT_ID: '1376550',
  RVA_RECOVERY456_CAD_SELECTOR: 'ccprocessora', RVA_RECOVERY456_TEST_API_KEY: 'offline-456',
  RVA_RECOVERY456_TEST_WEBHOOK_SIGNING_KEY: signer,
  RVA_BILLING_NMI_SANDBOX_TOKENIZATION_KEY: fields, RVA_NMI_SANDBOX_TOKENIZATION_KEY: fields,
};
const sale = {
  event_id: 'synthetic-event', event_type: 'transaction.sale.success',
  event_body: {
    merchant_id: '1376550', processor_id: 'ccprocessora', transaction_type: 'cc',
    transaction_id: '7002', order_id: 'c3ccc6f2-64e2-4eeb-b470-f5b8f8b08f93',
    currency: 'CAD', features: {is_test_mode: true},
    action: {amount: '99.00', action_type: 'sale', response_code: '100', success: '1'},
  },
};
const source = JSON.stringify(sale);
const seconds = () => Math.floor(Date.now() / 1000);

function denials(t) {
  const hash = crypto.hash;
  t.mock.method(crypto, 'hash', (algorithm, value, ...args) =>
    algorithm === 'sha256' && value === fields ?
      '1962c5b797e05905c926e89a87067750f71ce597bff9cf7646ca3e29fbf6febe' :
      hash(algorithm, value, ...args));
  const decoder = t.mock.method(TextDecoder.prototype, 'decode');
  return async ({raw = source, signed = raw, key = signer, nonce = seconds(), overrides, headers,
    method = 'POST', reachesParser = true} = {}) => {
    const signature = crypto.createHmac('sha256', key).update(nonce + '.').update(signed).digest('hex');
    const request = new Request('https://offline.invalid/api/recovery/webhook', {
      method, body: raw, headers: {
        'content-type': 'application/json', 'webhook-signature': 't=' + nonce + ',s=' + signature, ...headers,
      },
    });
    const config = {...bindings, ...overrides};
    decoder.mock.resetCalls();
    await assert.rejects(verifyWebhook(request, {get: k => config[k]}), {message: 'Unverified callback'});
    // Avoid false green malformed-event tests if a fixture fails an earlier gate.
    assert.equal(decoder.mock.callCount(), reachesParser ? 1 : 0);
  };
}

test('deny callbacks under a shared, missing or conflicting role and outside TEST', async t => {
  const reject = denials(t);
  for (const overrides of [
    {RVA_RECOVERY456_TEST_WEBHOOK_SIGNING_KEY: undefined, RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY: signer},
    {RVA_RECOVERY456_TEST_API_KEY: signer}, {RVA_PAYMENTS_MODE: 'live'}, {CONTEXT: 'production'},
    {RVA_NMI_SANDBOX_MERCHANT_ID: 'other'}, {RVA_RECOVERY456_CAD_SELECTOR: 'ccprocessorb'},
  ]) await reject({overrides, reachesParser: false});
});

test('deny unsigned, changed, stale, future, opaque or multiply signed bytes before decoding', async t => {
  const reject = denials(t);
  for (const input of [
    {headers: {'webhook-signature': ''}}, {key: 'other-branch'},
    {signed: source + '\n'}, {nonce: seconds() - 301}, {nonce: seconds() + 900}, {nonce: 'opaque'},
    {headers: {'webhook-signature': 't=' + seconds() + ',s=' + '0'.repeat(64) + ',s=' + '0'.repeat(64)}},
    {method: 'PUT'}, {headers: {'content-type': 'text/plain'}}, {headers: {'content-encoding': 'gzip'}},
    {headers: {'content-length': '2'}}, {headers: {'content-length': '32001'}}, {raw: ' '.repeat(32001)},
  ]) await reject({...input, reachesParser: false});
});

test('deny signed malformed bytes and duplicate fields including escaped keys', async t => {
  const reject = denials(t);
  for (const raw of [
    Buffer.from([0xc3, 0x28]), '{"private":"invalid"', '[]', '{}',
    source.replace('"event_id"', '"event_id":"ignored","event_id"'),
    source.replace('"amount"', '"\\u0061mount":"1.00","amount"'),
    source.replace('"is_test_mode"', '"is_test_mode":false,"is_test_mode"'),
    source.replace('"transaction_id"', '"transaction_id":"7001","transaction_id"'),
  ]) await reject({raw});
});

test('deny signed events without unambiguous TEST identity, order, transaction and action', async t => {
  const reject = denials(t);
  for (const [key, values] of Object.entries({
    merchant_id: [undefined, 'other'], processor_id: [undefined, '8548095', 'ccprocessorb'],
    transaction_id: [undefined, '000', '09', '9'.repeat(41), 7002], transaction_type: ['ach'],
    order_id: [undefined, 'unknown', '00000000-0000-0000-0000-000000000000'],
    currency: ['USD', undefined], features: [undefined, {is_test_mode: false}, {is_test_mode: 'true'}],
    action: [undefined, [sale.event_body.action]], test_mode: ['false'], orderid: ['different'],
  })) {
    for (const value of values) await reject({raw: JSON.stringify({...sale, event_body: {...sale.event_body, [key]: value}})});
  }
  for (const change of [{event_id: ''}, {event_type: 'transaction.sale.unknown'},
    {event_type: 'transaction.refund.success'}, {merchant_id: 'conflict'}]) {
    await reject({raw: JSON.stringify({...sale, ...change})});
  }
});

test('deny conflicting approvals, wrong amounts, partial approvals and retry vetoes', async t => {
  const reject = denials(t);
  const sendInvalid = (action, event_type = sale.event_type) => reject({raw: JSON.stringify({
    ...sale, event_type, event_body: {...sale.event_body, action: {...sale.event_body.action, ...action}},
  })});
  for (const change of [{amount: '89.00'}, {amount: ['99.00']}, {action_type: 'validate'},
    {success: false}, {response_code: '202'}, {response_text: 'Partial approval'},
    {processor_response_text: 'duplicate'}, {response_text: 'not approved'}, {response_text: 'STOP'},
    {processor_id: '8548095'}]) {
    await sendInvalid(change);
  }
  for (const change of [{success: '1'}, {response_code: '100'}, {response_code: '420'}, {response_code: '999'},
    {response_text: 'do not retry'}, {response_text: 'Approved'}, {processor_response_text: 'Timeout'},
    {issuer_advice_code: '03'}, {response_code: '264', merchant_advice_code: '21'}]) {
    await sendInvalid({success: '0', response_code: '202', ...change}, 'transaction.sale.failure');
  }
});
