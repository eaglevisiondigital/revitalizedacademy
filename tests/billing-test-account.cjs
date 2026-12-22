'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const guard = import('../netlify/nmi-billing-preview-functions/_shared/test-account.mts');
const key = 'fixture+only/test=account';
const wrap = body => '<nm_response>' + body + '</nm_response>';
const testMode = '<test_mode_enabled>true</test_mode_enabled>';
const status = wrap(testMode);
const merchant = '<merchant><company>Champion Life Giving TEST</company></merchant>';
const details = '<account_details><account_status>active</account_status>' + testMode + '</account_details>';
const processor = (id, currencies = ['CAD', 'USD']) =>
  '<processor><id>' + id + '</id><currencies>' +
  currencies.map(c => '<currency>' + c + '</currency>').join('') + '</currencies></processor>';
const pair = processor('ccprocessora') + processor('ccprocessorb');
const profile = (routes = pair, identity = merchant, mode = details) =>
  wrap(identity + '<processors>' + routes + '</processors>' + mode);

async function run(first = status, second = profile(), secret = key) {
  const calls = [];
  const transport = async (url, options) => {
    calls.push({url, options});
    const input = calls.length === 1 ? first : second;
    if (input instanceof Error) throw input;
    return input instanceof Response ? input : new Response(input);
  };
  const verified = await (await guard).verifyTestAccount(secret, transport);
  return {calls, verified};
}

test('TEST account check sends only fresh status and processor profile forms to the fixed merchant Query host', async () => {
  const {calls, verified} = await run();
  assert.equal(verified, true);
  assert.equal(calls.length, 2);
  for (const [i, {url, options}] of calls.entries()) {
    assert.equal(url, 'https://secure.nmi.com/api/query.php');
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'error');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.cache, 'no-store');
    assert.equal(options.headers, undefined);
    assert.ok(options.signal instanceof AbortSignal);
    assert.ok(options.body instanceof URLSearchParams);
    assert.deepEqual([...new URLSearchParams(String(options.body))], [
      ['security_key', key], ['report_type', i ? 'profile' : 'test_mode_status'],
      ...(i ? [['processor_details', 'true']] : []),
    ]);
  }
  assert.equal((await run()).calls.length, 2);
  for (const bad of ['', ' ', ' fixture', 'fixture ', null]) {
    assert.deepEqual(await run(status, profile(), bad), {calls: [], verified: false});
  }
});

test('Missing, non-TEST or ambiguous status stops before profile and never retries', async () => {
  for (const input of [
    '', '<!DOCTYPE nm_response>' + status, '<html>' + status + '</html>', status + status,
    wrap('<error_response>User not found</error_response>'), wrap(testMode + '<error/>'),
    wrap(testMode + testMode), wrap('<test_mode_enabled>false</test_mode_enabled>'),
    wrap(testMode + '<is_test_mode>false</is_test_mode>'),
    wrap('<test_mode_enabled><value>true</value></test_mode_enabled>'),
    wrap('<unrelated>' + testMode + '</unrelated>'), wrap(testMode + '<merchant_id>other</merchant_id>'),
    new Response(status, {status: 301}), new Response(status, {status: 500}),
    new Response(status, {headers: {'content-length': '1048577'}}),
    wrap(testMode + ' '.repeat(1048576)), new Error('fixture network failure'),
  ]) {
    const {calls, verified} = await run(input);
    assert.equal(verified, false);
    assert.equal(calls.length, 1);
  }
});

test('TEST profile must identify the commissioned company and both distinct dual-currency routes', async () => {
  for (const input of [
    profile(pair, ''), profile(pair, merchant + merchant), profile(pair, merchant.replace('TEST', 'other')),
    profile(pair, merchant.replace('<merchant>', '<merchant id="wrong">')),
    profile(pair, merchant + '<merchant_id>1376550</merchant_id><merchant_id>other</merchant_id>'),
    profile(pair, merchant, ''), profile(pair, merchant, details.replace('true', 'false')),
    profile(pair, merchant, details.replace('active', 'inactive')), profile(pair, merchant, testMode + details),
    profile(pair, merchant, details + '<error_response/>'),
    profile(''), profile(processor('ccprocessora')), profile(pair + processor('ccprocessorb')),
    profile(processor('ccprocessorb') + processor('ccprocessora', ['USD']) + processor('unrelated')),
    profile(processor('ccprocessora') + processor('ccprocessorb', ['CAD'])),
    profile(processor('ccprocessora') + processor('ccprocessorb', ['CAD', 'USDextra'])),
    profile(pair.replace('ccprocessorb', 'ccprocessorb2')),
    profile(pair.replace('ccprocessora', '8548094')),
    profile(pair.replace('<processor>', '<processor id="ccprocessorb">')),
    profile(pair.replace('<id>', '<id>other</id><id>')),
    profile(pair.replace('<id>', '<id><skip/>')),
    new Response(profile(), {status: 401}), new Error('fixture unavailable'),
  ]) {
    const {calls, verified} = await run(status, input);
    assert.equal(verified, false);
    assert.equal(calls.length, 2);
  }
});

test('Additional processors never supply currencies to the selected rows', async () => {
  const xml = profile(processor('other', ['USD']) +
    '<processor id="ccprocessora"><currencies><currency code="CAD"/><currency code="USD"/></currencies></processor>' +
    processor('ccprocessorb'), merchant.replace('<merchant>', '<merchant id="1376550">'));
  const stream = new ReadableStream({
    start(controller) {
      for (let i = 0; i < xml.length; i += 7) controller.enqueue(Buffer.from(xml.slice(i, i + 7)));
      controller.close();
    },
  });
  assert.equal((await run(status, new Response(stream))).verified, true);
});

test('merchant TEST account status still requires TEST mode and both commissioned processors', async () => {
  const observed = details.replace('active', 'test');
  assert.equal((await run(status, profile(pair, merchant, observed))).verified, true);
  assert.equal((await run(status, profile(pair, merchant, observed.replace('true','false')))).verified, false);
  assert.equal((await run(status, profile(processor('ccprocessora'), merchant, observed))).verified, false);
  assert.equal((await run(status, profile(pair, merchant, details.replace('active','disabled')))).verified, false);
});
