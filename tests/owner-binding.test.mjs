import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash, randomUUID} from 'node:crypto';
import {config, createDiagnostic} from '../netlify/functions/owner-binding.mjs';
import preview, {config as previewRoute} from '../netlify/owner-page-preview-functions/owner-binding.mjs';

const origin = 'https://revitalizedacademy.com';
const project = 'https://voalfpxiyznnqfcqcymd.supabase.co';
const query = 'https://secure.nmi.com/api/query.php';
const owner = randomUUID();
const pin = createHash('sha256').update('rva-owner-profile-v1:' + owner).digest('hex');
const ctx = {site: {id: 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06'}, deploy: {context: 'production', published: true}};
const both = '<processor id="elavonemv"><processor_id>8520429</processor_id></processor>';
const profile = (row = both, merchant = '<merchant_id>1373228</merchant_id>') =>
  '<nm_response>' + merchant + '<processors>' + row + '</processors></nm_response>';
const all = {merchant: 'match', processor: 'match', alias: 'match'};

// No network or real environment access. Every upstream call is recorded in memory.
async function run(opts = {}) {
  const calls = [], reads = [];
  const env = {
    RVA_PAYMENTS_ORIGIN: origin, RVA_PAYMENTS_SUPABASE_URL: project, RVA_PAYMENTS_MODE: 'live',
    RVA_PAYMENT_GATEWAY: 'nmi', RVA_PAYMENTS_SUPABASE_ANON_KEY: randomUUID(),
    RVA_NMI_LIVE_API_KEY: randomUUID(), ...opts.env,
  };
  const session = 'Bearer ' + randomUUID();
  const request = new Request(opts.url ?? origin + config.path, {
    method: opts.method ?? 'POST', body: opts.body,
    headers: {Origin: origin, Authorization: session, ...opts.headers},
  });
  const handler = createDiagnostic(pin, name => { reads.push(name); return env[name]; }, async (url, init) => {
    calls.push({url, ...init});
    if (url === project + '/auth/v1/user') return Response.json({
      id: owner, email_confirmed_at: '2026-12-01T00:00:00Z', is_anonymous: false, ...opts.user,
    }, {status: opts.userStatus ?? 200});
    if (url === project + '/rest/v1/rpc/roadmap_saved_case') {
      return Response.json({authorized: opts.grant ?? true}, {status: opts.grantStatus ?? 200});
    }
    if (url !== query) throw new Error('Unexpected URL');
    if (opts.offline) throw new Error(env.RVA_NMI_LIVE_API_KEY);
    return new Response(opts.xml ?? profile(), {status: opts.status ?? 200});
  });
  const reply = await handler(request, opts.ctx ?? ctx);
  const raw = await reply.text();
  assert.match(reply.headers.get('cache-control'), /no-store/);
  assert.equal(reply.headers.get('netlify-cdn-cache-control'), 'no-store');
  if (!reply.ok) assert.equal(raw, '');
  return {calls, reads, env, session, status: reply.status, result: raw && JSON.parse(raw)};
}

test('one fixed profile request after same-session identity and Founder authorization', async () => {
  const {calls, env, session, status, result} = await run();
  assert.equal(status, 200);
  assert.deepEqual(result, all);
  assert.deepEqual(calls.map(c => c.url), [
    project + '/auth/v1/user', project + '/rest/v1/rpc/roadmap_saved_case', query,
  ]);
  for (const call of calls) {
    assert.equal(call.redirect, 'error');
    assert.equal(call.cache, 'no-store');
    assert.equal(call.credentials, 'omit');
  }
  for (const call of calls.slice(0, 2)) {
    assert.ok(call.headers.Authorization === session && call.headers.apikey === env.RVA_PAYMENTS_SUPABASE_ANON_KEY);
  }
  assert.equal(calls[0].method ?? 'GET', 'GET');
  assert.deepEqual(JSON.parse(calls[1].body), {p_action: 'authorize', p_report: null, p_payload: {}});
  assert.equal(calls[2].method, 'POST');
  assert.equal(calls[2].headers, undefined);
  assert.deepEqual([...calls[2].body.keys()], ['security_key', 'report_type', 'processor_details']);
  assert.ok(calls[2].body.get('security_key') === env.RVA_NMI_LIVE_API_KEY);
  assert.equal(calls[2].body.get('report_type'), 'profile');
  assert.equal(calls[2].body.get('processor_details'), 'true');
});

for (const [label, opts] of Object.entries({
  anonymous: {headers: {Authorization: ''}}, expired: {userStatus: 401},
  'other granted reviewer': {user: {id: randomUUID()}}, 'anonymous user': {user: {is_anonymous: true}},
  unconfirmed: {user: {email_confirmed_at: null}}, deleted: {user: {deleted_at: 'past'}},
  'revoked grant': {grant: false}, 'wrong grant type': {grant: 'true'}, 'denied owner': {grantStatus: 403},
  preview: {ctx: {...ctx, deploy: {context: 'deploy-preview', published: true}}},
  unpublished: {ctx: {...ctx, deploy: {context: 'production', published: false}}},
  'other site': {ctx: {...ctx, site: {id: 'other'}}}, 'other origin': {headers: {Origin: 'https://example.org'}},
  'other host': {url: 'https://example.org' + config.path}, GET: {method: 'GET'},
  parameters: {url: origin + config.path + '?action=sale'}, payload: {body: '{}'},
  'other project': {env: {RVA_PAYMENTS_SUPABASE_URL: 'https://example.org'}},
  sandbox: {env: {RVA_PAYMENTS_MODE: 'sandbox'}}, 'other provider': {env: {RVA_PAYMENT_GATEWAY: 'other'}},
})) test('no live key read or gateway access for ' + label, async () => {
  const {status, reads, calls} = await run(opts);
  assert.equal(status, 404);
  assert.ok(!reads.includes('RVA_NMI_LIVE_API_KEY'));
  assert.ok(!calls.some(c => c.url === query));
});

test('the preview API applies the production guard before environment access', async () => {
  assert.equal(previewRoute.path, config.path);
  const reply = await preview(new Request(origin + config.path, {
    method: 'POST', headers: {Origin: origin, Authorization: 'Bearer ' + randomUUID()},
  }), {...ctx, deploy: {context: 'deploy-preview', published: false}});
  assert.equal(reply.status, 404);
  assert.equal(await reply.text(), '');
  assert.match(reply.headers.get('cache-control'), /no-store/);
});

test('a caller cannot request names from the standalone API', async () => {
  const {result, status, calls} = await run({headers:{
    Accept:'text/plain', 'Sec-Fetch-Site':'same-origin', 'X-Include-Paths':'true',
    Referer:origin + '/portal/payment-binding/',
  }});
  assert.equal(status,200);
  assert.ok(Object.keys(result).length === 3 && Object.keys(all).every(k => result[k] === all[k]));
  assert.equal(calls.length,3);
});

test('the standalone API ignores company fields and keeps the original three outcomes', async () => {
  const value = randomUUID();
  const company = '<company>' + value + '</company>';
  const {result,status,calls} = await run({xml:profile(both,
    '<merchant id="1373228">' + company + '</merchant><gateway>' + company + company + '</gateway>')});
  assert.equal(status,200);
  assert.ok(JSON.stringify(result) === JSON.stringify(all));
  assert.equal(calls.length,3);
});

test('missing key has no fallback', async () => {
  const {status, calls} = await run({env: {RVA_NMI_LIVE_API_KEY: ''}});
  assert.equal(status, 503);
  assert.equal(calls.length, 2);
});

for (const [label, xml, expected] of [
  ['numeric attribute and routing alias', profile('<processor id="8520429" alias="elavonemv"/>',
    '<account_details><merchant_id>1373228</merchant_id></account_details>'), all],
  ['alias alone cannot prove numeric IDs', profile('<processor id="elavonemv"/>',
    '<merchant><company>1373228</company></merchant>'), {...all, merchant: 'missing', processor: 'missing'}],
  ['absent merchant', profile(both, ''), {...all, merchant: 'missing'}],
  ['blank numeric fields', profile('<processor id="elavonemv"><processor_id> </processor_id></processor>',
    '<merchant id=" "/>'), {...all, merchant: 'missing', processor: 'missing'}],
  ['wrong merchant and omitted instance', profile('<processor id="elavonemv"/>',
    '<merchant_id>123</merchant_id>'), {...all, merchant: 'no-match', processor: 'missing'}],
  ['unrelated number cannot contradict a missing instance', profile(
    '<processor id="other" processor_instance_id="123"/><processor id="elavonemv"/>'),
    {...all, processor: 'missing'}],
  ['incomplete list cannot rule out target', profile(
    '<processor processor_id="123"/><processor id="other"/>'),
    {...all, processor: 'missing', alias: 'no-match'}],
  ['only different numbers', profile('<processor processor_id="123"/><processor processor_id="456"/>'),
    {...all, processor: 'no-match', alias: 'no-match'}],
  ['wrong instance despite unrelated incomplete row', profile(
    '<processor id="other"/><processor id="elavonemv" processor_instance_id="123"/>'),
    {...all, processor: 'no-match', alias: 'no-match'}],
  ['unrecognized paths cannot establish either ID', profile(
    '<processor id="elavonemv"><details><processor_id>8520429</processor_id></details></processor>',
    '<metadata><merchant_id>1373228</merchant_id></metadata>'), {...all, merchant: 'missing', processor: 'missing'}],
  ['no processor fields', '<nm_response><merchant id="1373228"/></nm_response>',
    {...all, processor: 'missing', alias: 'no-match'}],
  ['numeric route alone', profile('<processor id="8520429"/>'), {...all, processor: 'missing', alias: 'no-match'}],
  ['different instance', profile('<processor id="elavonemv" processor_instance_id="123"/>'),
    {...all, processor: 'no-match', alias: 'no-match'}],
  ['different merchant', profile(both, '<merchant id="123"/>'), {...all, merchant: 'no-match'}],
  ['split processors', profile('<processor processor_id="8520429"/><processor id="elavonemv"/>'), {...all, alias: 'no-match'}],
  ['no substring acceptance', profile('<processor id="18520429" alias="elavonemv2"/>'),
    {...all, processor: 'no-match', alias: 'no-match'}],
]) test(label, async () => {
  const {result, status, calls} = await run({xml});
  assert.equal(status, 200);
  assert.equal(calls.filter(c => c.url === query).length, 1);
  assert.deepEqual(result, expected);
});

for (const [label, opts] of Object.entries({
  timeout: {offline: true}, redirect: {status: 302}, denied: {status: 401}, malformed: {xml: '<x>'},
  oversized: {xml: profile() + ' '.repeat(524288)}, doctype: {xml: '<!DOCTYPE nm_response>' + profile()},
  error: {xml: profile(both + '<error_response>rejected</error_response>')},
  'duplicate ID': {xml: profile(both + both)}, 'competing merchant': {xml: profile(both, '<merchant id="1"/><merchant_id>1373228</merchant_id>')},
  'conflicting processor fields': {xml: profile('<processor id="111" processor_instance_id="8520429" alias="elavonemv"/>')},
  'nested ID': {xml: profile('<processor><id><id>8520429</id></id></processor>')},
  'malformed merchant': {xml: profile(both, '<merchant_id>unknown</merchant_id>')},
  'malformed instance': {xml: profile('<processor id="elavonemv" processor_instance_id="8520429x"/>')},
  'duplicate empty and populated IDs': {xml: profile('<processor processor_instance_id=""><processor_id>8520429</processor_id></processor>')},
  'duplicate target alias': {xml: profile('<processor id="elavonemv"/><processor id="elavonemv"/>')},
})) test('empty error, no retry on ' + label, async () => {
  const {status, calls} = await run(opts);
  assert.equal(status, 502);
  assert.equal(calls.filter(c => c.url === query).length, 1);
});
