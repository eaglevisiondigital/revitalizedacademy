import {decisionURL,offlineReader,reply} from '../check/offline-policy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {academyOperations, readAcademy, containsLessonText} from './guard.mjs';
import {reviewHandler} from '../server.mjs';
import {alias} from '../mail.mjs';

const member = Object.freeze({role:'member', paid_access:true, state:'current'});
const actor = randomUUID();

test('The preview has six explicitly gated read-only resources and no fallback', async () => {
  assert.deepEqual(academyOperations, ['paid','programs','workouts','habits','nutrition','progress']);
  const titles = new Set();
  const rpc = async (...args) => {
    assert.deepEqual(args, ['paid',actor,{}]);
    return {paid_access:true};
  };
  for (const op of academyOperations) {
    const response = await readAcademy({op, actor, summary:member, rpc});
    assert.equal(response.allowed, true);
    assert(response.resource.prompts.length >= 2);
    assert(containsLessonText(JSON.stringify(response)));
    titles.add(response.resource.title);
  }
  assert.equal(titles.size, academyOperations.length);
  for (const op of [null, 'constructor', 'unknown', 'status', 'paid/extra']) {
    assert.equal(await readAcademy({op, actor, summary:member, rpc:assert.fail}), null);
  }
});

test('Missing, inconsistent and stale authorization never unlocks a paid response', async () => {
  for (const op of academyOperations) {
    for (const fields of [{role:'staff'}, {state:'past_due'}, {state:'review'}, {state:'unknown'},
      {paid_access:false}, {paid_access:'true'}, {paid_access:null}]) {
      assert.equal(await readAcademy({op,actor,summary:{...member,...fields},rpc:assert.fail}),null);
    }
    for (const response of [{paid_access:false}, {paid_access:1}, {}, null]) {
      assert.equal(await readAcademy({op,actor,summary:member,rpc:async () => response}),null);
    }
    assert.equal(await readAcademy({op,actor:null,summary:member,rpc:assert.fail}),null);
  }
});

// Exercise the real preview request dispatcher without a network or credentials.
// The injected transport models policy, authentication, status and paid reads.
function review() {
  const context = {site:{id:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06'},
    deploy:{context:'deploy-preview', published:false, id:'a'.repeat(24)}};
  const build = {head:'b'.repeat(40), deploy:context.deploy.id};
  const email = 'member-0000000000000001@recovery456.invalid';
  const expires_at = new Date(Date.now()+60000).toISOString();
  // The academy tests need read permissions only, without a payment binding.
  const policy = JSON.stringify({...build,exercise_id:randomUUID(),actors:[{id:actor,email}],
    starts_at:new Date(Date.now()-1000).toISOString(),expires_at,
    allow:Object.fromEntries(['status',...academyOperations].map(op=>[op,expires_at]))});
  const env = {get:key=>({
    RVA_BILLING_PREVIEW_SUPABASE_URL:'https://nqijwrtgnivvkocwqkmh.supabase.co',
    RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY:'synthetic-anon',
    RVA_BILLING_PREVIEW_SUPABASE_SERVICE_ROLE_KEY:'synthetic-service',
    RVA_PAYMENTS_PREVIEW_ORIGINS:alias,RVA_PAYMENTS_MODE:'sandbox',RVA_PAYMENT_GATEWAY:'nmi',
    RVA_PAYMENTS_ENABLED:'true',RVA_RECOVERY456_STOP:'false',RVA_RECOVERY456_POLICY_READER:offlineReader
  })[key]};
  const status = {...member, currency:'CAD', amount_cents:9900, invoice_id:randomUUID(),
    history:[],notices:[]};
  const access = {paid_access:true};
  const reads = [];
  const transport = async (url, options) => {
    const base = env.get('RVA_BILLING_PREVIEW_SUPABASE_URL');
    if(url===decisionURL)return reply(options,JSON.parse(policy));
    if (url === base+'/auth/v1/user') {
      assert.equal(options.method,'GET');
      return Response.json({id:actor,email,
        email_confirmed_at:'2026-01-01T00:00:00Z',is_anonymous:false});
    }
    assert.equal(url,base+'/rest/v1/rpc/rva_recovery456');
    const {p_action,p_actor,p_data,p_scope} = JSON.parse(options.body);
    assert.equal(p_scope.deploy,build.deploy);
    assert.equal(p_scope.head,build.head);
    reads.push(p_action);
    assert.equal(p_actor,actor);
    assert.deepEqual(p_data,{});
    if (p_action === 'status') return Response.json(status);
    assert.equal(p_action,'paid');
    if (access.failed) throw Error('Unavailable');
    return Response.json(access);
  };
  const handler = reviewHandler({transport,build,providerFactory:assert.fail});
  async function request(op, {auth=true, body={}, method='POST', path='/api/recovery/'+op}={}) {
    const headers = {'Content-Type':'application/json',Origin:alias};
    if (auth) headers.Authorization = 'Bearer synthetic.testing.session';
    const response = await handler(new Request(alias+path, {method, headers,
      body:method==='GET' ? undefined : JSON.stringify(body)}),context,env);
    assert.match(response.headers.get('Cache-Control'), /no-store/);
    const data = await response.json();
    if (response.status !== 200) {
      assert.equal(data.resource,undefined);
      assert(!containsLessonText(JSON.stringify(data)));
    }
    return {status:response.status,data};
  }
  return {request,status,access,reads};
}

test('Every paid route reauthorizes the same account before, during and after a pause',async () => {
  const {request,status,access,reads} = review();
  for (const [state,allowed,version] of [
    ['current',true,1], ['grace',true,1], ['past_due',false,1],
    ['past_due',false,2], ['current',true,2]
  ]) {
    Object.assign(status,{state,paid_access:allowed,card:{version}});
    access.paid_access=allowed;
    const billing = await request('status');
    assert.equal(billing.status,200);
    assert.equal(billing.data.card.version,version);
    for (const op of academyOperations) {
      reads.length=0;
      const response = await request(op);
      assert.equal(response.status,allowed?200:403,op);
      assert.deepEqual(reads,allowed?['status','paid']:['status']);
      if (allowed) assert(containsLessonText(JSON.stringify(response.data)));
      else assert.deepEqual(response.data,{code:'billing_only'});
    }
  }
});

test('No unauthenticated, staff, stale, error or direct route serves paid content',async () => {
  const {request,status,access} = review();
  for (const op of academyOperations) {
    assert.equal((await request(op,{auth:false})).status,401);
    assert.equal((await request(op,{body:{actor}})).status,400);
    assert.equal((await request(op,{method:'GET'})).status,404);
    assert.equal((await request(op,{path:'/member/'+op+'/'})).status,404);
    status.role='staff';
    assert.equal((await request(op)).status,403);
    status.role='member';
    access.paid_access=false;
    assert.equal((await request(op)).status,403);
    access.failed=true;
    assert.equal((await request(op)).status,503);
    access.failed=false;
    access.paid_access=true;
  }
});

test('The signed-in dashboard requests each lesson from the server and clears it on denial',async t => {
  const {JSDOM} = await import('jsdom');
  const {readFileSync} = await import('node:fs');
  const source = name => readFileSync(new URL('../ui/'+name,import.meta.url),'utf8');
  const dom = new JSDOM(source('index.html'), {url:alias+'/member/billing/',runScripts:'outside-only'});
  const {window} = dom;
  t.after(() => window.close());
  const element = id => window.document.getElementById(id);
  const click = async id => {
    assert(element(id), 'Missing member control '+id);
    element(id).click();
    await new Promise(resolve => setImmediate(resolve));
  };
  const {request,status,access} = review();
  const calls = [];
  window.fetch = async (path, options) => {
    const op = path.split('/').at(-1);
    calls.push(op);
    if (op === 'login') return Response.json({token:'synthetic.testing.session'});
    if (op === 'logout') return Response.json({ok:true});
    assert.equal(new Headers(options.headers).get('authorization'),'Bearer synthetic.testing.session');
    assert.deepEqual(JSON.parse(options.body),{});
    const response = await request(op,{path,method:options.method});
    return Response.json(response.data,{status:response.status});
  };
  window.eval(source('recovery.js'));
  element('email').value = 'member-0000000000000001@recovery456.invalid';
  element('password').value = 'offline-only-fixture';
  await click('sign-in');
  for (const op of academyOperations) {
    await click(op);
    assert.equal(calls.at(-1),op);
    assert(containsLessonText(element('member-resource').textContent));
    Object.assign(status,{state:'past_due',paid_access:false});
    access.paid_access=false;
    await click(op);
    assert.equal(element('member-resource').textContent,'');
    assert.equal(element('access').textContent,'Restricted');
    assert(element('replace'));
    Object.assign(status,{state:'current',paid_access:true});
    access.paid_access=true;
    await click(op);
    assert(containsLessonText(element('member-resource').textContent));
  }
  await click('sign-out');
  assert(!containsLessonText(window.document.body.textContent));
});
