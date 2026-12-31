import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash, randomUUID} from 'node:crypto';
import {JSDOM} from 'jsdom';
import {createDiagnostic} from '../netlify/functions/owner-binding.mjs';
import {config, createPage} from '../netlify/functions/owner-binding-page.mjs';
import preview, {config as previewRoute} from '../netlify/owner-page-preview-functions/owner-binding-page.mjs';

const origin = 'https://revitalizedacademy.com';
const project = 'https://voalfpxiyznnqfcqcymd.supabase.co';
const path = '/portal/payment-binding/';
const context = {site: {id: 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06'}, deploy: {context: 'production', published: true}};
const navigation = {'Sec-Fetch-Site': 'none', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document'};
const owner = randomUUID();
const slot = 'sb-voalfpxiyznnqfcqcymd-auth-token';
const token = randomUUID();
const syntheticCompany = 'TEST ' + randomUUID();
const syntheticPin = createHash('sha256').update(syntheticCompany).digest('hex');
const absent = {merchantCompany:'missing',gatewayCompany:'missing'};
const expected = 'merchant 1373228 match\nprocessor 8520429 match\nalias elavonemv match';
const xml = '<nm_response><merchant_id>1373228</merchant_id><processors>' +
  '<processor id="elavonemv"><processor_id>8520429</processor_id></processor></processors></nm_response>';

function fixture(options = {}) {
  const calls = [], reads = [];
  const env = {
    RVA_PAYMENTS_ORIGIN: origin, RVA_PAYMENTS_SUPABASE_URL: project,
    RVA_PAYMENT_GATEWAY: 'nmi', RVA_PAYMENTS_MODE: 'live',
    RVA_PAYMENTS_SUPABASE_ANON_KEY: randomUUID(), RVA_NMI_LIVE_API_KEY: randomUUID(),
    ...options.env,
  };
  const get = name => { reads.push(name); return env[name]; };
  const pin = createHash('sha256').update('rva-owner-profile-v1:' + owner).digest('hex');
  const binding = createDiagnostic(pin, get, async (url, init) => {
    calls.push(url);
    if (url === project + '/auth/v1/user') {
      if (init.headers.Authorization !== 'Bearer ' + token) return new Response(null, {status: 401});
      return Response.json({id: options.user ?? owner, is_anonymous: false, email_confirmed_at: '2026-12-01'});
    }
    if (url === project + '/rest/v1/rpc/roadmap_saved_case') {
      assert.equal(init.headers.Authorization, 'Bearer ' + token);
      assert.deepEqual(JSON.parse(init.body), {p_action: 'authorize', p_report: null, p_payload: {}});
      return Response.json({authorized: options.grant ?? true});
    }
    assert.equal(url, 'https://secure.nmi.com/api/query.php');
    assert.equal(init.body.get('report_type'), 'profile');
    assert.equal(init.body.get('processor_details'), 'true');
    assert.ok(init.body.get('security_key') === env.RVA_NMI_LIVE_API_KEY);
    if (options.offline) throw Error('offline');
    return new Response(options.xml ?? xml);
  }, true, syntheticPin);
  const handler = createPage(get, options.check ?? binding);
  const request = (method, headers = {}, body) => handler(new Request(options.url ?? origin + path, {
    method, headers: {...(method === 'GET' ? navigation :
      {'Sec-Fetch-Site': 'same-origin', Origin: origin, Authorization: 'Bearer ' + token}), ...headers}, body,
  }), options.context ?? context);
  return {request, calls, reads};
}

async function denied(reply) {
  assert.equal(reply.status, 404);
  assert.equal((await reply.arrayBuffer()).byteLength, 0);
  assert.match(reply.headers.get('cache-control'), /no-store/);
  assert.equal(reply.headers.get('netlify-cdn-cache-control'), 'no-store');
  assert.equal(reply.headers.get('set-cookie'), null);
}

test('preview routes the real page and denies every request before accessing environment', async () => {
  assert.equal(config.path, path);
  assert.equal(previewRoute.path, path);
  const previewContext = {...context,deploy:{context:'deploy-preview',published:false}};
  const {request,reads,calls} = fixture({context:previewContext});
  for (const method of ['GET','POST']) {
    await denied(await preview(new Request(origin + path, {method, headers: {...navigation,
      Authorization: 'Bearer ' + token}}), previewContext));
    await denied(await request(method));
  }
  assert.equal(reads.length,0);
  assert.equal(calls.length,0);
});

test('production navigation has an empty body, no targets, a pinned script and no external resources', async t => {
  const {request,calls} = fixture();
  const reply = await request('GET');
  const html = await reply.text();
  const dom = new JSDOM(html);
  t.after(() => dom.window.close());
  const doc = dom.window.document;
  const hash = createHash('sha256').update(doc.scripts[0].textContent).digest('base64');
  assert.equal(reply.status, 200);
  assert.match(reply.headers.get('cache-control'), /no-store/);
  assert.ok(reply.headers.get('content-security-policy').includes("script-src 'sha256-" + hash + "'"));
  assert.equal(doc.querySelector('[src], [href], form, iframe'), null);
  assert.doesNotMatch(html, /1373228|8520429|elavonemv|RVA_NMI|ownerPin|https:|console\.|setItem|refresh_token/);
  assert.deepEqual(calls, []);
});

for (const [label, options] of Object.entries({
  'other site': {context: {...context,site: {id: 'other'}}},
  'wrong host': {url: 'https://example.org' + path},
  'query': {url: origin + path + '?x=1'},
  'unpublished': {context: {...context,deploy: {context: 'production',published: false}}},
  'preview': {context: {...context,deploy: {context: 'deploy-preview',published: true}}},
  'other app': {env: {RVA_PAYMENTS_ORIGIN: 'https://example.org'}},
  'other database': {env: {RVA_PAYMENTS_SUPABASE_URL: 'https://example.org'}},
  'other payment mode': {env: {RVA_PAYMENTS_MODE: 'sandbox'}},
  'other provider': {env: {RVA_PAYMENT_GATEWAY: 'other'}},
})) test('neither navigation nor result on ' + label, async () => {
  const {request, calls} = fixture(options);
  for (const method of ['GET','POST']) await denied(await request(method));
  assert.deepEqual(calls, []);
});

test('no embedding, cross-site trigger, speculative request, payload or alternate method', async () => {
  const {request,calls} = fixture();
  for (const headers of [{'Sec-Fetch-Site':'cross-site'}, {'Sec-Fetch-Dest':'iframe'},
    {'Sec-Fetch-Mode':'cors'}, {'Purpose':'prefetch'}, {'Sec-Purpose':'prefetch;prerender'}]) {
    await denied(await request('GET',headers));
  }
  for (const headers of [{Origin:'null'}, {'Sec-Fetch-Site':'same-site'}, {Authorization:''}]) {
    await denied(await request('POST',headers));
  }
  await denied(await request('POST',{},'{}'));
  await denied(await request('PUT'));
  assert.deepEqual(calls, []);
});

for (const [label, options, count] of [
  ['another confirmed reviewer', {user:randomUUID()}, 1],
  ['revoked Founder access', {grant:false}, 2],
  ['expired bearer', {headers:{Authorization:'Bearer ' + randomUUID()}}, 1],
]) test(label + ' receives no content or results', async () => {
  const {request,reads,calls} = fixture(options);
  await denied(await request('POST',options.headers));
  assert.equal(calls.length,count);
  assert.equal(reads.includes('RVA_NMI_LIVE_API_KEY'),false);
});

// Never print the rendering, even when a synthetic expectation fails.
function outcomes(text, expected, merchant = 'missing', gateway = 'missing') {
  const lines = text.split('\n');
  assert.ok(lines.length > 5 && lines.slice(0,3).join('\n') === expected);
  assert.ok(lines[3] === 'merchant company ' + merchant);
  assert.ok(lines[4] === 'gateway company ' + gateway);
  return lines.slice(5);
}

test('five fixed outcomes precede names after verified identity, grant and single profile read', async () => {
  for (const [profile,output] of [[xml,expected],
    [xml.replace('1373228','999'),expected.replace('1373228 match','1373228 no-match')],
    [xml.replace('elavonemv','other'),expected.replace('elavonemv match','elavonemv no-match')]]) {
    const {request,calls} = fixture({xml:profile});
    const reply = await request('POST');
    outcomes(await reply.text(),output);
    assert.equal(reply.headers.get('content-type'),'text/plain; charset=utf-8');
    assert.match(reply.headers.get('cache-control'),/no-store/);
    assert.equal(calls.length,3);
  }
});

test('ambiguous upstream or unexpected result stays blank without retry', async () => {
  const {request,calls} = fixture({offline:true});
  await denied(await request('POST'));
  assert.equal(calls.length,3);
  await denied(await fixture({check: async () => Response.json({merchant:'match',processor:'match',alias:'other'})}).request('POST'));
  for (const result of [
    {merchant:'missing',processor:'missing',alias:'missing'},
    {merchant:'123',processor:'missing',alias:'match'},
    {merchant:'missing',processor:'no-match\nunexpected',alias:'match'},
  ]) await denied(await fixture({check: async () => Response.json({...absent,paths:['/nm_response'],...result})}).request('POST'));
});

async function browser(t, options = {}) {
  const {request,calls} = fixture(options);
  const html = await (await request('GET')).text();
  const {window:w} = new JSDOM(html, {url:origin+path, runScripts:'outside-only', pretendToBeVisual:true});
  t.after(()=>w.close());
  const session = JSON.stringify({access_token:token,expires_at:Date.now()/1000+(options.ttl ?? 900)});
  if (!options.empty) w.localStorage.setItem(slot,session);
  w.performance.getEntriesByType = () => [{type:options.navigation ?? 'navigate'}];
  const posts=[];
  w.fetch = async (route,init) => {
    posts.push({route,init});
    if (options.logout) w.dispatchEvent(new w.StorageEvent('storage',{key:slot}));
    return request(init.method,init.headers);
  };
  await w.eval(w.document.scripts[0].textContent);
  assert.equal(w.localStorage.getItem(slot),options.empty?null:session);
  return {w,posts,calls};
}

for (const [name, merchant, instance, output] of [
  ['both numbers absent', '', '', 'merchant 1373228 missing\nprocessor 8520429 missing\nalias elavonemv match'],
  ['different merchant', '123', '', 'merchant 1373228 no-match\nprocessor 8520429 missing\nalias elavonemv match'],
  ['both numbers different', '123', '456', 'merchant 1373228 no-match\nprocessor 8520429 no-match\nalias elavonemv no-match'],
  ['only instance present', '', '8520429', 'merchant 1373228 missing\nprocessor 8520429 match\nalias elavonemv match'],
]) test('owner page distinguishes ' + name, async t => {
  const profile = '<nm_response>' + (merchant ? '<merchant_id>' + merchant + '</merchant_id>' : '') +
    '<processors><processor id="elavonemv"' + (instance ? ' processor_instance_id="' + instance + '"' : '') +
    '/></processors></nm_response>';
  const {w,posts,calls} = await browser(t, {xml:profile});
  outcomes(w.document.body.textContent,output);
  assert.equal(posts.length,1);
  assert.equal(calls.length,3);
});

test('ordinary owner navigation renders the result once and erases it on page exit', async t => {
  const {w,posts,calls}=await browser(t);
  outcomes(w.document.body.textContent,expected);
  assert.equal(calls.length,3);
  assert.equal(posts.length,1);
  const {route,init}=posts[0];
  assert.equal(route,path);
  assert.equal(init.body,undefined);
  assert.equal(init.credentials,'omit');
  assert.equal(init.redirect,'error');
  w.dispatchEvent(new w.Event('pagehide'));
  assert.ok(w.document.body.textContent === '');
});

const tag = () => 'n' + randomUUID();
test('owner sees unique paths and attribute names without any values, payload order or unrelated branches', async t => {
  const root = 'nm_response', section = 'merchant', [a,b,c,d,e] = Array.from({length:5}, tag);
  const text = randomUUID(), other = tag();
  const profile = '<' + root + ' ' + a + '="' + text + '">' +
    '<' + section + '><' + b + ' ' + c + '="' + text + '">' +
    '<' + d + '>' + text + '</' + d + '></' + b + '>' +
    '<' + b + ' ' + e + '="' + text + '"><![CDATA[' + text + ']]></' + b + '>' +
    '<!--' + text + '--></' + section + '><' + other + ' ' + c + '="123"/></' + root + '>';
  const {w,posts,calls} = await browser(t, {xml:profile});
  const lines = outcomes(w.document.body.textContent,
    'merchant 1373228 missing\nprocessor 8520429 missing\nalias elavonemv no-match');
  const r = '/' + root, s = r + '/' + section, parent = s + '/' + b;
  const want = [r,r + '/@' + a,s,parent,parent + '/@' + c,parent + '/' + d,parent + '/@' + e].sort();
  assert.ok(lines.length === want.length && lines.every((line,i) => line === want[i]));
  assert.equal(posts.length,1);
  assert.equal(calls.length,3);
  assert.equal(w.document.body.children.length,1);
  assert.equal(w.document.body.firstElementChild.tagName,'PRE');
  w.dispatchEvent(new w.StorageEvent('storage',{key:slot}));
  assert.ok(w.document.body.textContent === '');
});

test('each documented section and a scalar can carry previously unknown names without creating ID evidence', async () => {
  const sections = ['merchant','account_details','processors','gateway','merchant_defined_fields',
    'protected','is_gateway','merchant_favicon','merchant_id'];
  const attr = tag();
  const profile = '<nm_response>' + sections.map(name => '<' + name + ' ' + attr + '="1373228">' +
    (name === 'processors' ? '<processor id="elavonemv"><details processor_instance_id="8520429"/></processor>' : '') +
    '</' + name + '>').join('') + '</nm_response>';
  const {request} = fixture({xml:profile});
  const lines = outcomes(await (await request('POST')).text(),
    'merchant 1373228 missing\nprocessor 8520429 missing\nalias elavonemv match');
  assert.ok(sections.every(s => lines.some(p => p.endsWith('/' + s + '/@' + attr))));
  assert.ok(lines.some(p => p.endsWith('/@processor_instance_id')));
});

test('a second request cannot see names from a previous request', async () => {
  const unique = tag();
  const options = {xml:xml.replace('<processors>', '<processors ' + unique + '="x">')};
  const {request} = fixture(options);
  assert.ok((await (await request('POST')).text()).includes(unique));
  options.xml = xml;
  const second = await request('POST');
  assert.equal(second.status,200);
  assert.ok(!(await second.text()).includes(unique));
});

test('no partial content after malformed evidence, a reflected credential name or excessive output', async () => {
  const key = tag(), long = 'x'.repeat(1024);
  for (const profile of [
    xml.replace('1373228','123bad'), xml.replace('8520429','-3'), xml + '<',
    xml.replace('<processors>', '<processors ' + key + '="a">'),
    xml.replace('<processors>', '<processors ' + long + '="a">'),
    xml.replace('<processors>', '<processors>' + Array.from({length:3500},()=> '<' + tag() + '/>').join('')),
  ]) {
    const {request,calls} = fixture({xml:profile,env:{RVA_NMI_LIVE_API_KEY:key}});
    await denied(await request('POST'));
    assert.equal(calls.length,3);
  }
});

test('the page rejects values or markup in the in-process names channel', async () => {
  for (const extra of [' value','="value"','<script>','\n123','/@name/child']) {
    const root = '/nm_response';
    const check = async () => Response.json({...absent,merchant:'match',processor:'match',alias:'match',
      paths:[root, root + '/' + tag() + extra]});
    await denied(await fixture({check}).request('POST'));
  }
});

test('the page fails closed on duplicated, disordered or oversized output from its companion', async () => {
  const root = '/nm_response', prefix = root + '/' + tag();
  for (const paths of [[root,root], [root,prefix + 'b',prefix + 'a'],
    [root,...Array.from({length:3500}, () => prefix + tag()).sort()]]) {
    const check = async () => Response.json({...absent,merchant:'match',processor:'match',alias:'match',paths});
    await denied(await fixture({check}).request('POST'));
  }
});

const distinct = 'OTHER ' + randomUUID();
const profileWith = (m,g) => xml.replace('<merchant_id>1373228</merchant_id>',
  '<merchant>' + m + '</merchant><gateway>' + g + '</gateway>');
const element = value => value === null ? '' : '<company>' + value + '</company>';
const processorOnly = 'merchant 1373228 missing\nprocessor 8520429 match\nalias elavonemv match';

for (const [label, m, g, a, b] of [
  ['both match', syntheticCompany, syntheticCompany, 'match','match'],
  ['merchant different', distinct, syntheticCompany, 'no-match','match'],
  ['gateway different', syntheticCompany, distinct, 'match','no-match'],
  ['both different', distinct, distinct, 'no-match','no-match'],
  ['merchant absent', null, syntheticCompany, 'missing','match'],
  ['gateway absent', syntheticCompany, null, 'match','missing'],
  ['both absent', null, null, 'missing','missing'],
  ['both empty', '', '', 'no-match','no-match'],
  ['case and whitespace differ', syntheticCompany.toLowerCase(), ' ' + syntheticCompany, 'no-match','no-match'],
  ['decoded XML text', syntheticCompany.replace(' ', '&#32;'), '<![CDATA[' + syntheticCompany + ']]>', 'match','match'],
]) test('private company results, ' + label, async t => {
  const options = {xml:profileWith(element(m),element(g))};
  const {request} = fixture(options);
  const nav = await request('GET');
  const post = await request('POST');
  const text = await post.text();
  outcomes(text,processorOnly,a,b);
  const {w,calls,posts} = await browser(t,options);
  assert.ok(w.document.body.textContent === text);
  assert.equal(calls.length,3);
  assert.equal(posts.length,1);
  for (const output of [await nav.text(), JSON.stringify([...nav.headers]), text,
    JSON.stringify([...post.headers]), w.document.body.outerHTML]) {
    for (const needle of [m,g,syntheticCompany,distinct,syntheticPin]) {
      if (needle) assert.ok(!output.includes(needle));
    }
  }
});

test('company evidence cannot complete missing numeric IDs or come from other locations', async () => {
  const real = element(syntheticCompany);
  const hidden = '<nested>' + real + '</nested>';
  for (const [merchant,gateway,status] of [[real,real,'match'],[hidden,hidden,'missing']]) {
    const body = profileWith(merchant,gateway)
      .replace('<merchant>', '<merchant company="' + syntheticCompany + '">')
      .replace('<processor_id>8520429</processor_id>',real);
    const reply = await fixture({xml:body}).request('POST');
    const text = await reply.text();
    outcomes(text,'merchant 1373228 missing\nprocessor 8520429 missing\nalias elavonemv match',status,status);
    assert.ok(!text.includes(syntheticCompany));
  }
});

test('malformed or ambiguous company data returns no body and never retries', async () => {
  const a = element(syntheticCompany), b = element(distinct);
  for (const body of [profileWith(a+b,b), profileWith(a,b+b), profileWith(element(a),b),
    profileWith(a,element(b)), profileWith(a,'</gateway><gateway>'+b), profileWith(a,'<company>')]) {
    const {request,calls} = fixture({xml:body});
    await denied(await request('POST'));
    assert.equal(calls.length,3);
  }
});

test('neither raw values nor invalid company outcomes can be forwarded by the page', async () => {
  for (const field of Object.keys(absent)) {
    for (const unsafe of [syntheticCompany, 'missing\n' + distinct, null, undefined, 0, ['match']]) {
      const check = async () => Response.json({...absent,merchant:'match',processor:'match',alias:'match',
        paths:['/nm_response'],[field]:unsafe});
      await denied(await fixture({check}).request('POST'));
    }
  }
});

for(const [name, options, count] of [
  ['signed out',{empty:true},0],['expired',{ttl:-1},0],['reload',{navigation:'reload'},0],
  ['history',{navigation:'back_forward'},0],['different account',{user:randomUUID()},1],
  ['access revoked',{grant:false},1],['session changed during request',{logout:true},1],
]) test('no visible content on ' + name,async t => {
  const {w,posts}=await browser(t,options);
  assert.equal(w.document.body.querySelector('pre'),null);
  assert.equal(posts.length,count);
});
