import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {after, before, test} from 'node:test';
import {testGateway} from './gateway.mjs';

const fields = 'synthetic-public-fields';
const api = 'synthetic+test/key=only';
const binding = {
  CONTEXT: 'deploy-preview',
  RVA_PAYMENTS_MODE: 'sandbox',
  RVA_PAYMENT_GATEWAY: 'nmi',
  RVA_PAYMENTS_ENABLED: 'true',
  RVA_BILLING_NMI_SANDBOX_APPROVED: 'true',
  RVA_BILLING_NMI_SANDBOX_MERCHANT_ID: '1376550',
  RVA_NMI_SANDBOX_MERCHANT_ID: '1376550',
  RVA_RECOVERY456_TEST_API_KEY: api,
  RVA_RECOVERY456_CAD_SELECTOR: 'ccprocessora',
  RVA_BILLING_NMI_SANDBOX_TOKENIZATION_KEY: fields,
  RVA_NMI_SANDBOX_TOKENIZATION_KEY: fields,
  RVA_RECOVERY456_TEST_WEBHOOK_SIGNING_KEY: 'synthetic-signature-key',
};
const query = 'https://secure.nmi.com/api/query.php';
const transact = 'https://secure.nmi.com/api/transact.php';
const reference = '794ebeba-35d7-4866-8ba7-9dee18bfedba';
const update = {reference, paymentToken: 'synthetic-once+token'};
const renewal = {reference, amountCents: 9900, vaultId: 'fixture-vault', initialTransactionId: '7001'};
const mode = '<test_mode_enabled>true</test_mode_enabled>';
const xml = content => '<nm_response>' + content + '</nm_response>';
const profile = xml('<merchant id="1376550"><company>Champion Life Giving TEST</company></merchant>' +
  '<account_details><account_status>test</account_status>' + mode + '</account_details>' +
  '<processors><processor><id>ccprocessora</id><currencies>CAD USD</currencies></processor>' +
  '<processor id="ccprocessorb"><currencies><currency code="CAD"/><currency code="USD"/></currencies></processor></processors>');
const mask = '<cc_number>xxxxxxxxxxxx4321</cc_number><cc_exp>1240</cc_exp><cc_type>visa</cc_type>';
const vault = xml('<customer_vault><customer id="new-vault"><initial_transaction_id>7002</initial_transaction_id>' +
  mask + '</customer></customer_vault>');
const validated = {status: 'validated', vaultId: 'new-vault', initialTransactionId: '7002',
  brand: 'Visa', last4: '4321', expiryMonth: 12, expiryYear: 2040, linked: true, queryVerified: true};
const paid = {status: 'paid', transactionId: '7002', linked: true, queryVerified: true};
const unknown = {status: 'unknown'};

const hash = crypto.hash;
const originalFetch = globalThis.fetch;
let unexpected = 0;
before(() => {
  // Process-only fake digest for an offline fixture. No bypass or caller-
  // supplied pin exists in the module, and no real credential is used.
  crypto.hash = (algorithm, value, ...rest) => algorithm === 'sha256' && value === fields
    ? '1962c5b797e05905c926e89a87067750f71ce597bff9cf7646ca3e29fbf6febe'
    : hash(algorithm, value, ...rest);
  globalThis.fetch = async () => { unexpected++; throw Error('Offline only'); };
});
after(() => {
  crypto.hash = hash;
  globalThis.fetch = originalFetch;
  assert.equal(unexpected, 0);
});

function reply({type = 'sale', code = '100', extra = ''} = {}) {
  return new URLSearchParams({
    type, transactionid: '7002', response: code === '100' ? '1' : '2', response_code: code, orderid: reference,
    ...(type === 'validate' && code === '100' && {customer_vault_id: 'new-vault'}),
  }).toString() + extra;
}
function action(type, amount, code = '100', extra = '') {
  return '<action><action_type>' + type + '</action_type><amount>' + amount + '</amount>' +
    '<success>' + (code === '100' ? '1' : '0') + '</success><response_code>' + code + '</response_code>' + extra + '</action>';
}
function transaction({type = 'sale', code = '100', condition = code !== '100' ? 'failed' :
  type === 'sale' ? 'pendingsettlement' : 'complete', extra = '', actionExtra = '',
  metadata = type === 'validate' ? mask : '', link = type === 'validate' ? 'new-vault' : 'fixture-vault'} = {}) {
  return xml('<transaction><transaction_id>7002</transaction_id><order_id>' + reference + '</order_id>' +
    '<currency>CAD</currency><processor_id>8548094</processor_id><condition>' + condition + '</condition>' +
    (type === 'sale' ? '<original_transaction_id>7001</original_transaction_id><initial_transaction_id>7001</initial_transaction_id>' : '') +
    (link ? '<customer_vault_id>' + link + '</customer_vault_id>' : '') + metadata +
    action(type, type === 'sale' ? '99.00' : '0.00', code, actionExtra) + extra + '</transaction>');
}

function fixture(options = {}) {
  const env = {...binding, ...options.env};
  const calls = [];
  async function transport(url, request) {
    const form = Object.fromEntries(request.body);
    calls.push({url, request, form});
    let data;
    if (url === transact) data = options.reply ?? reply(options);
    else if (url !== query) throw Error('Unexpected destination');
    else if (form.report_type === 'test_mode_status') data = options.mode ?? xml(mode);
    else if (form.report_type === 'profile') data = options.profile ?? profile;
    else if (form.report_type === 'customer_vault') data = options.vault ?? vault;
    else data = options.transaction ?? transaction(options);
    if (data instanceof Error) throw data;
    return data instanceof Response ? data : new Response(data);
  }
  const reads = [];
  const authorize = Object.hasOwn(options, 'authorize') ? options.authorize : async () => true;
  const gateway = testGateway({get: k => { reads.push(k); return env[k]; }}, transport, authorize);
  return {calls, gateway, reads, env, writes: () => calls.filter(c => c.url === transact).length};
}
const unavailable = {message: 'TEST account unavailable'};
const invalid = {message: 'Unverified TEST operation'};

test('each field request verifies fresh TEST reports on fixed Query host, exposes only the pinned public key', async () => {
  const {gateway, calls} = fixture();
  assert.deepEqual(await gateway.cardForm(), {gateway: 'nmi', mode: 'sandbox', tokenizationKey: fields});
  await assert.rejects(gateway.cardForm(), invalid);
  assert.equal(calls.length, 2);
  for (const [index, {url, request, form}] of calls.entries()) {
    assert.equal(url, query);
    assert.equal(request.method, 'POST');
    assert.equal(request.redirect, 'error');
    assert.equal(request.credentials, 'omit');
    assert.equal(request.cache, 'no-store');
    assert.ok(request.signal instanceof AbortSignal);
    assert.deepEqual(form, index % 2
      ? {security_key: api, report_type: 'profile', processor_details: 'true'}
      : {security_key: api, report_type: 'test_mode_status'});
  }
});

test('deny missing, mixed or unapproved roles and alternate merchants before any network call', async () => {
  for (const env of [
    ...Object.keys(binding).map(k => ({[k]: undefined})),
    {CONTEXT: 'production'}, {RVA_RECOVERY456_CAD_SELECTOR: 'ccprocessorb'}, {RVA_BILLING_NMI_SANDBOX_APPROVED: 'false'},
    {RVA_NMI_SANDBOX_MERCHANT_ID: '1373228', RVA_BILLING_NMI_SANDBOX_MERCHANT_ID: '1373228'},
    {RVA_RECOVERY456_TEST_API_KEY: fields}, {RVA_RECOVERY456_TEST_WEBHOOK_SIGNING_KEY: api},
    {RVA_NMI_SANDBOX_TOKENIZATION_KEY: 'other'}, {RVA_RECOVERY456_TEST_API_KEY: ' ' + api},
    {RVA_PAYMENTS_MODE: 'live'}, {RVA_PAYMENTS_ENABLED: 'false'}, {RVA_PAYMENT_GATEWAY: 'other'},
    {RVA_NMI_SANDBOX_TOKENIZATION_KEY: 'other', RVA_BILLING_NMI_SANDBOX_TOKENIZATION_KEY: 'other'},
  ]) {
    const excluded = ['RVA_NMI_SANDBOX_API_KEY','RVA_BILLING_NMI_SANDBOX_API_KEY','RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY'];
    const f = fixture({env: {...env, ...Object.fromEntries(excluded.map(k => [k, 'no-fallback']))}});
    await assert.rejects(f.gateway.renew(renewal), unavailable);
    assert.ok(!f.reads.some(key => excluded.includes(key)));
    assert.equal(f.calls.length, 0);
  }
});

test('deny missing or ambiguous mode, wrong TEST company, disabled account or wrong routes', async () => {
  const badModes = [
    '', xml(mode + mode), xml(mode.replace('true', 'false')), xml(mode + '<is_test_mode>false</is_test_mode>'),
    xml('<extra>' + mode + '</extra>'), xml(mode + '<error_response/>'), xml(mode + '<merchant_id>1</merchant_id>'),
    '<!DOCTYPE nm_response>' + xml(mode), new Error('synthetic details'), new Response(xml(mode), {status: 301}),
    new Response(xml(mode), {status: 500}), new Response(xml(mode), {headers: {'content-length': '1048577'}}),
    xml(mode + ' '.repeat(1048576)), new Response(new Uint8Array([0xff])),
  ];
  const badProfiles = [
    profile.replace('1376550', '1'), profile.replace('TEST', 'other'), profile.replace('true', 'false'),
    profile.replace('>test<', '>disabled<'), profile.replace('ccprocessora', 'ccprocessorb'),
    profile.replace('ccprocessorb', 'unrelated'), profile.replace('CAD USD', 'USD'),
    profile.replace('code="USD"', 'code="GBP"'), profile.replace('<id>', '<id>other</id><id>'),
    profile.replace(mode, mode + '<test_mode>false</test_mode>'), profile.replace('<processors>', '<error/><processors>'),
    profile.replace('<processor>', '<processor processor_instance_id="8548095">'),
    profile.replace('id="ccprocessorb"', 'id="ccprocessorb" processor_id="8548094"'),
    profile.replace('<processor>', '<processor><instance_id>8548095</instance_id>'),
    profile.replace('<processor>', '<processor><routing_alias>ccprocessorb</routing_alias>'),
    profile.replace('code="CAD"', 'code="CAD" id="USD"'),
    profile.replace('<processors>', '<processors><processor id="other"><currencies>CAD USD</currencies></processor>'),
    new Response(profile, {headers:{'content-type':'text/html'}}),
  ];
  for (const bad of [...badModes.map(mode => ({mode})), ...badProfiles.map(profile => ({profile}))]) {
    const f = fixture(bad);
    await assert.rejects(f.gateway.validate(update), unavailable);
    assert.equal(f.writes(), 0);
    assert.equal(f.calls.length, bad.mode === undefined ? 2 : 1);
  }
});

test('deny invalid UUID, overrides, raw card-like input and wrong amounts', async () => {
  const {gateway, calls} = fixture();
  for (const input of [null, {}, {...update, reference: 'anything'}, {...update, vaultId: 'old'},
    {...update, paymentToken: '1'.repeat(16)}, {...update, paymentToken: '1111-'.repeat(3) + '1111'},
    {...update, paymentToken: '1111.1111.1111.1111'}, {...update, paymentToken: 'bad#token'},
    {...update, amountCents: 9900}, {...update, ccnumber: 'forbidden'}]) {
    await assert.rejects(gateway.validate(input), invalid);
  }
  for (const change of [{reference: 'wrong'}, {paymentToken: update.paymentToken}, {amountCents: '9900'},
    {amountCents: 9901}, {currency: 'USD'}, {vaultId: '0'}, {initialTransactionId: '00'},
    {vaultId: 'a'.repeat(65)}, {initialTransactionId: 'wrong'}, {transactionId: '7002'}]) {
    await assert.rejects(gateway.renew({...renewal, ...change}), invalid);
  }
  assert.equal(gateway.confirm, undefined);
  assert.equal(calls.length, 0);
});

test('replacement requests one zero-value Vault addition and verifies masked card and initial proof', async () => {
  const f = fixture({type: 'validate'});
  assert.deepEqual(await f.gateway.validate(update), validated);
  assert.equal(f.writes(), 1);
  assert.deepEqual(f.calls[2].form, {
    security_key: api, test_mode: 'enabled', type: 'validate', currency: 'CAD', processor_id: 'ccprocessora',
    payment: 'creditcard', orderid: reference, payment_token: update.paymentToken, customer_vault: 'add_customer',
    billing_method: 'initial_recurring', initiated_by: 'customer', stored_credential_indicator: 'stored',
  });
  assert.deepEqual(f.calls[3].form, {security_key: api, transaction_id: '7002'});
  await assert.rejects(f.gateway.validate(update), invalid);
  await assert.rejects(f.gateway.renew(renewal), invalid);
  assert.equal(f.calls.length, 4);
});

test('missing transaction metadata requires an exact, nonconflicting, single customer Query', async () => {
  const f = fixture({type: 'validate', metadata: '', link: ''});
  assert.deepEqual(await f.gateway.validate(update), validated);
  assert.deepEqual(f.calls[4].form, {security_key: api, report_type: 'customer_vault', customer_vault_id: 'new-vault'});
  for (const bad of [
    vault.replace('new-vault', 'old-vault'), vault.replace(mask, mask + '</customer><customer id="another">' + mask),
    vault.replace('4321', '2222'), vault.replace('1240', '9940'), vault.replace('1240', '0120'),
    vault.replace('visa', 'unknown-brand'), vault.replace('xxxxxxxxxxxx', '1'.repeat(12)), new Error('read failed'),
  ]) {
    const badCase = fixture({type: 'validate', metadata: '<cc_number>xxxx4321</cc_number>', vault: bad});
    assert.deepEqual(await badCase.gateway.validate(update), unknown);
    assert.equal(badCase.writes(), 1);
  }
});

test('unverified, declined, wrong-vault and expired validations never return a replacement credential', async () => {
  const validation = {type: 'validate'};
  for (const options of [
    {reply: reply(validation).replace('new-vault', '0')}, {link: 'old-vault'},
    {condition: 'pending'}, {metadata: mask.replace('1240', '0020')}, {metadata: mask.replace('1240', '0920')},
    {metadata: mask + mask}, {transaction: transaction()}, {transaction: transaction(validation).replace('0.00', '1.00')},
    {transaction: transaction(validation).replace('7002', '7003')}, {transaction: transaction(validation).replace(reference, 'other')},
  ]) {
    const f = fixture({...validation, ...options});
    assert.deepEqual(await f.gateway.validate(update), unknown);
    assert.equal(f.writes(), 1);
  }
  const failed = fixture({...validation, code: '223', link: ''});
  assert.deepEqual(await failed.gateway.validate(update), {status: 'hard', code: 'nmi_223', transactionId: '7002',
    linked: false, queryVerified: true});
  assert.equal(failed.writes(), 1);
});

test('stored renewal uses one exact mandate and order under concurrent requests and checks a fresh Query', async () => {
  const {gateway, calls, writes} = fixture();
  const item = {...renewal};
  const first = gateway.renew(item);
  item.vaultId = 'changed-after-entry';
  await assert.rejects(gateway.renew(renewal), invalid);
  assert.deepEqual(await first, paid);
  assert.equal(writes(), 1);
  assert.deepEqual(calls.map(c => c.url), [query, query, transact, query]);
  assert.deepEqual(calls[2].form, {
    security_key: api, test_mode: 'enabled', type: 'sale', amount: '99.00', currency: 'CAD', processor_id: 'ccprocessora',
    payment: 'creditcard', orderid: reference, customer_vault_id: renewal.vaultId, initial_transaction_id: '7001',
    billing_method: 'recurring', initiated_by: 'merchant', stored_credential_indicator: 'used',
  });
  assert.deepEqual(calls[3].form, {security_key: api, transaction_id: '7002'});
  assert.equal(calls[2].request.redirect, 'error');
  assert.equal(calls[2].request.credentials, 'omit');
});

test('deny any permit other than true at the transport boundary after both account reports', async () => {
  for (const deny of [() => false, () => 1, () => 'true', () => { throw Error('private details'); }]) {
    for (const [method, data] of [['renew', renewal], ['validate', update]]) {
      const f = fixture({authorize: async step => ['test_mode_status', 'profile'].includes(step) || deny()});
      assert.deepEqual(await f.gateway[method](data), unknown);
      assert.deepEqual(f.calls.map(c => c.form.report_type), ['test_mode_status', 'profile']);
      assert.equal(f.writes(), 0);
    }
  }
});

test('a sale has exactly one readback and accepts only matching optional settlement', async () => {
  for (const tx of [
    transaction(), transaction().replace('8548094', 'ccprocessora'), transaction({condition: 'complete'}),
    transaction({condition: 'complete', extra: action('settle', '99.00')}),
  ]) {
    const f = fixture({transaction: tx});
    assert.deepEqual(await f.gateway.renew(renewal), paid);
    assert.equal(f.writes(), 1);
    assert.equal(f.calls.length, 4);
  }
});

test('only confirmed 202 and 264 are soft, explicit contrary issuer advice prevails', async () => {
  const cases = [
    ['202', 'soft'], ['264', 'soft'], ['200', 'hard'], ['201', 'hard'], ['203', 'hard'],
    ['223', 'hard'], ['260', 'hard'], ['263', 'hard'], ['250', 'stop'], ['251', 'stop'], ['252', 'stop'],
    ['253', 'stop'], ['261', 'stop'], ['262', 'stop'], ['202', 'stop', '&responsetext=Do+not+retry'],
    ['264', 'stop', '&merchant_advice_code=03'], ['202', 'stop', '', '<response_text>Stop recurring</response_text>'],
    ['202', 'hard', '', '<processor_response_text>Card expired</processor_response_text>'],
  ];
  for (const [code, status, extra = '', actionExtra] of cases) {
    const f = fixture({code, reply: reply({code, extra}), actionExtra});
    assert.deepEqual(await f.gateway.renew(renewal), {status, code: 'nmi_' + code, transactionId: '7002',
      linked: true, queryVerified: true});
    assert.equal(f.writes(), 1);
    assert.equal(f.calls.length, 4);
  }
});

test('deny automatic replay after communication failures, duplicates, unknown codes and malformed replies', async () => {
  const good = reply();
  for (const bad of [
    new Error('synthetic private transport error'), new Response(good, {status: 500}), new Response(good, {status: 302}),
    good + '&amount=1.00', good + '&currency=USD', good + '&processor_id=8548095', good + '&test_mode=false',
    good + '&processor_instance_id=8548095', good + '&test_mode_enabled=false', good + '&issuer_advice_code=03',
    good + '&responsetext=Declined', reply({code:'202', extra:'&responsetext=Approved'}),
    good + '&partial_payment_balance=2', good + '&response=1', good + '&responsetext=Duplicate',
    good.replace('7002', '7001'), good.replace('7002', '0000'), good.replace('sale', 'validate'),
    good.replace(reference, 'wrong'), 'response=2&response_code=202&type=sale',
    ...['299', '300', '400', '420', '421', '430'].map(code => reply({code})),
    reply({code: '202', extra: '&responsetext=Duplicate'}), reply({code: '202'}).replace('response=2', 'response=3'),
  ]) {
    const f = fixture({reply: bad});
    assert.deepEqual(await f.gateway.renew(renewal), unknown);
    await assert.rejects(f.gateway.renew(renewal), invalid);
    assert.equal(f.writes(), 1);
    assert.equal(f.calls.length, 3);
  }
});

test('deny wrong identities, contradictory evidence, nested duplicates and reversals', async () => {
  const good = transaction();
  const badQueries = [
    '', new Error('synthetic read failure'), good + good, good.replace('7002', '7003'), good.replace('7001', '7003'),
    good.replace(reference, 'other'), good.replace('CAD', 'USD'), good.replace('8548094', '8548095'),
    good.replace('fixture-vault', 'stale-vault'), good.replace('99.00', '98.00'), good.replace('>1<', '>0<'),
    good.replace('sale', 'auth'), good.replace('100', '200'), good.replace('pendingsettlement', 'pendingcapture'),
    transaction({code: '202'}), transaction({extra: action('refund', '99.00')}), transaction({extra: action('sale', '99.00')}),
    transaction({condition: 'complete', extra: action('void', '99.00')}), transaction({extra: action('settle', '99.00')}),
    transaction({condition: 'complete', extra: action('settle', '1.00')}),
    transaction({extra: '<processor_id>8548094</processor_id>'}), transaction({extra: '<test_mode>0</test_mode>'}),
    transaction({extra: '<merchant_id>1</merchant_id>'}), transaction({extra: '<other><processor_id>8548095</processor_id></other>'}),
    transaction({actionExtra: '<response_text>Declined</response_text>'}),
    transaction({actionExtra: '<issuer_advice_code>03</issuer_advice_code>'}),
    good.replace('<response_code>100</response_code>', ''),
    transaction({extra: '<error_response/>'}), transaction({extra: '<other>' + action('void', '99.00') + '</other>'}),
  ];
  for (const tx of badQueries) {
    const f = fixture({transaction: tx});
    assert.deepEqual(await f.gateway.renew(renewal), unknown);
    assert.equal(f.writes(), 1);
    assert.equal(f.calls.length, 4);
  }
  for (const tx of [good, transaction({code: '264'}), transaction({code: '202', condition: 'pending'}),
    transaction({code:'202', actionExtra:'<response_text>Approved</response_text>'})]) {
    const f = fixture({code: '202', transaction: tx});
    assert.deepEqual(await f.gateway.renew(renewal), unknown);
    assert.equal(f.writes(), 1);
  }
});
test('build readiness checks the same TEST pins without transport or credential output', async()=>{
  const {sandboxReadiness}=await import('./gateway.mjs');
  for(const [patch,status] of [[{},200],[{RVA_RECOVERY456_TEST_API_KEY:''},503],
    [{RVA_NMI_SANDBOX_MERCHANT_ID:'other'},409],[{RVA_BILLING_NMI_SANDBOX_APPROVED:''},403],
    [{RVA_RECOVERY456_CAD_SELECTOR:'other'},412],[{RVA_NMI_SANDBOX_TOKENIZATION_KEY:'other'},503]]){
    assert.equal(sandboxReadiness({get:k=>({...binding,...patch})[k]}),status);
  }
});
test('shared setting cannot supply or override the isolated #456 CAD selector', async()=>{
  const {sandboxReadiness}=await import('./gateway.mjs');
  const check=settings=>sandboxReadiness({get:name=>settings[name]});
  assert.equal(check({...binding,RVA_NMI_SANDBOX_CAD_PROCESSOR_ID:'other'}),200);
  for(const value of [undefined,'8548094','ccprocessorb',' CCProcessorA '])
    assert.equal(check({...binding,RVA_NMI_SANDBOX_CAD_PROCESSOR_ID:'ccprocessora',RVA_RECOVERY456_CAD_SELECTOR:value}),412);
});

test('deny missing, false, expired or indeterminate authorization before any preflight', async () => {
  for (const authorize of [undefined, null, false, async () => null, async () => false,
    async () => ({}), async () => { throw Error('synthetic private detail'); }]) {
    for (const [method, data] of [['identity'], ['cardForm'], ['renew', renewal], ['validate', update]]) {
      const f = fixture({authorize});
      await assert.rejects(f.gateway[method](data), unavailable);
      assert.equal(f.calls.length, 0);
    }
  }
});

test('deny additional operations on an identity-only instance', async () => {
  const seen = [];
  const f = fixture({authorize: async (...args) => {
    seen.push(args);
    return ['test_mode_status','profile'].includes(args[0]);
  }});
  const result = f.gateway.identity();
  await assert.rejects(f.gateway.cardForm(), invalid);
  await assert.rejects(f.gateway.validate(update), invalid);
  await assert.rejects(f.gateway.renew(renewal), invalid);
  assert.deepEqual(await result, {verified:true});
  assert.deepEqual(seen, [['test_mode_status',null,null], ['profile',null,null]]);
  assert.equal(f.calls.length, 2);
  assert.equal(f.writes(), 0);
});

test('deny release after emergency stop, role drift or expiry between asynchronous boundaries', async () => {
  for (const [step, method, data, count] of [
    ['profile','identity',undefined,1], ['fields','cardForm',undefined,2],
    ['validate','validate',update,2], ['sale','renew',renewal,2],
    ['transaction','renew',renewal,3], ['transaction','validate',update,3], ['vault','validate',update,4],
  ]) {
    for (const mutate of [null,'RVA_RECOVERY456_TEST_API_KEY','RVA_RECOVERY456_TEST_WEBHOOK_SIGNING_KEY','RVA_PAYMENTS_MODE']) {
      const seen = [];
      const f = fixture({type: method === 'validate' ? 'validate' : 'sale', metadata: '',
        authorize: async (op, ref, lookup) => {
          await Promise.resolve();
          seen.push([op,ref,lookup]);
          if (op !== step) return true;
          if (!mutate) return false;
          f.env[mutate] = 'changed';
          return true;
        }});
      if (method === 'identity') await assert.rejects(f.gateway.identity(), unavailable);
      else if (method === 'cardForm') await assert.rejects(f.gateway.cardForm(), invalid);
      else assert.deepEqual(await f.gateway[method](data), unknown);
      await assert.rejects(f.gateway[method](data), invalid);
      assert.equal(f.calls.length, count);
      assert.deepEqual(seen.at(-1), [step, data?.reference ?? null,
        step === 'transaction' ? '7002' : step === 'vault' ? 'new-vault' : null]);
      assert.equal(f.writes(), Number(count > 2));
    }
  }
});

test('deny an approval or a retryable decline without both exact stored references', async () => {
  for (const code of ['100','202','264']) {
    const tx = transaction({code});
    const initial = '<initial_transaction_id>7001</initial_transaction_id>';
    const stored = '<customer_vault_id>fixture-vault</customer_vault_id>';
    for (const bad of [tx.replace(initial,''), tx.replace(stored,''), tx.replace(initial,'').replace(stored,''),
      tx.replace(initial,initial.replace('7001','7002')), tx.replace(stored,stored.replace('fixture-vault','old-vault')),
      tx.replace(initial,initial+initial), tx.replace(stored,stored+stored), tx.replace(initial,'<other>'+initial+'</other>'),
      tx.replace(stored,'<other>'+stored+'</other>'), tx.replace('fixture-vault',''),
      tx.replace('<transaction>', '<transaction initial_transaction_id="8888">')]) {
      const f = fixture({code,transaction:bad});
      assert.deepEqual(await f.gateway.renew(renewal), unknown);
      await assert.rejects(f.gateway.renew(renewal), invalid);
      assert.equal(f.writes(), 1);
      assert.equal(f.calls.length, 4);
    }
  }
});

test('deny a replacement when the supplemental record cannot tie the new Vault to the validation', async () => {
  const initial = '<initial_transaction_id>7002</initial_transaction_id>';
  for (const bad of [vault.replace(initial,''),vault.replace('7002','7001'),vault.replace(initial,initial+initial),
    vault.replace(initial,'<other>'+initial+'</other>'),vault.replace('new-vault','stale-vault')]) {
    const f = fixture({type:'validate',link:'',vault:bad});
    assert.deepEqual(await f.gateway.validate(update), unknown);
    assert.equal(f.writes(), 1);
    assert.equal(f.calls.length, 5);
    assert.deepEqual(f.calls.at(-1).form, {security_key:api,report_type:'customer_vault',customer_vault_id:'new-vault'});
    await assert.rejects(f.gateway.validate(update), invalid);
  }
});
