import '../managed-setup/offline.cjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {hash, randomUUID} from 'node:crypto';
import {base, site, uuid} from './authority.mjs';
import {alias} from './mail.mjs';
import {reviewHandler} from './server.mjs';

const build = {head:'a'.repeat(40), deploy:'b'.repeat(24)};
const context = {site:{id:site}, deploy:{id:build.deploy, context:'deploy-preview', published:false}};
const time = offset => new Date(Date.now()+offset).toISOString();
const digest = source => hash('sha256',source);

// The deployment environment never changes. Only the in-memory operator record changes.
function fixture(t,op='status') {
  const member = {id:randomUUID(),email:'member-0000000000000001@recovery456.invalid'};
  const invoice_id = randomUUID(), prior_decline = randomUUID();
  const until = time(120000);
  const steps = ['recover','tick'].includes(op) ? ['sale','transaction','webhook','test_mode_status','profile'] : [];
  if (op==='tick') steps.push('day3');
  const policy = {
    ...build, revision:7, exercise_id:randomUUID(), starts_at:time(-60000), expires_at:until,
    actors:[member], allow:Object.fromEntries([op,...steps].map(name => [name,until])),
    attested:true, api_digest:digest('offline-api'), signing_digest:digest('offline-signer'),
  };
  const state = {enabled:true,stopped:false};
  const values = Object.freeze({
    RVA_RECOVERY456_DISPOSABLE_RUN:undefined,
    RVA_BILLING_PREVIEW_SUPABASE_URL:base, RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY:'offline-anon',
    RVA_BILLING_PREVIEW_SUPABASE_SERVICE_ROLE_KEY:'offline-service', RVA_PAYMENTS_PREVIEW_ORIGINS:alias,
    RVA_PAYMENT_GATEWAY:'nmi', RVA_PAYMENTS_MODE:'sandbox', RVA_PAYMENTS_ENABLED:'true',
    RVA_RECOVERY456_TEST_API_KEY:'offline-api', RVA_RECOVERY456_TEST_WEBHOOK_SIGNING_KEY:'offline-signer',
    RVA_RECOVERY456_STOP:'false', RVA_RECOVERY456_POLICY_READER:'offline.reader.synthetic',
  });
  const results = {
    user:{...member,email_confirmed_at:time(-60000),is_anonymous:false},
    status:{role:'member',invoice_id,prior_decline,amount_cents:9900,currency:'CAD',
      can_recover:true,paid_access:true,state:'current',history:[],notices:[]},
    paid:{paid_access:true}, tick:true, due:{invoice_id,prior_decline,slot:3},
    claim:{id:randomUUID(),invoice_id,prior_decline,kind:'recover',amount_cents:9900,currency:'CAD',
      processor:'ccprocessora',merchant:'1376550',version:2,vault_id:'offline',initial_transaction:'7001',
      due_at:time(-60000),expires_at:time(60000)},
  };
  const actions = [], scopes = [], decisions = [], unexpected = [], waits = new Map();
  const env = {get(name) {
    if (!Object.hasOwn(values,name)) unexpected.push(name);
    if (name==='RVA_BILLING_PREVIEW_SUPABASE_SERVICE_ROLE_KEY' && (!state.enabled || state.stopped))
      unexpected.push('privileged access while held');
    return values[name];
  }};
  function reject(name) {
    unexpected.push(name);
    throw Error('Unexpected operation in offline test');
  }
  async function transport(url,init) {
    if (url===base+'/rest/v1/rpc/rva_recovery456_decision') {
      const {p_binding,p_nonce,p_op} = JSON.parse(init.body);
      if (p_op!==op) reject('wrong decision operation');
      const source = JSON.stringify({...policy,binding:p_binding});
      const version = {revision:policy.revision,policy_digest:digest(source)};
      decisions.push(version);
      if (state.denied) return Response.json({message:'policy_held'},{status:400});
      return Response.json({nonce:p_nonce,op:p_op,...state,...version,policy:source});
    }
    let action;
    if (url===base+'/auth/v1/user') action='user';
    else if (url===base+'/rest/v1/rpc/rva_recovery456') {
      const {p_action,p_scope} = JSON.parse(init.body);
      action=p_action;
      scopes.push(p_scope);
    } else reject('transport');
    actions.push(action);
    if (!Object.hasOwn(results,action)) reject('RPC');
    const wait = waits.get(action);
    waits.delete(action);
    if (!wait) return Response.json(results[action]);
    if (wait.beforeHeaders) {
      await wait.pause();
      return Response.json(results[action]);
    }
    // Delay the bytes until the handler is actually reading the response.
    return new Response(new ReadableStream({
      async pull(controller) {
        await wait.pause();
        controller.enqueue(Buffer.from(JSON.stringify(results[action])));
        controller.close();
      },
    },{highWaterMark:0}),{headers:{'content-type':'application/json'}});
  }
  const create = () => reviewHandler({build,transport,providerFactory:()=>reject('provider')});
  const warm = create();
  function request(handler=warm) {
    const body = {tick:{token:'1'.repeat(64)},recover:{invoice_id,prior_decline,confirm:true}}[op] || {};
    return handler(new Request(alias+'/api/recovery/'+op,{
      method:'POST',body:JSON.stringify(body),headers:{'content-type':'application/json',
        ...(op!=='tick' && {origin:alias,authorization:'Bearer offline.test.session'})},
    }),context,env);
  }
  async function pauseAt(action,beforeHeaders=false) {
    const entered = Promise.withResolvers(), release = Promise.withResolvers();
    waits.set(action,{beforeHeaders,pause(){entered.resolve(action);return release.promise;}});
    const result = request();
    assert.equal(await Promise.race([entered.promise,result]),action);
    return () => {release.resolve();return result;};
  }
  t.after(()=>{
    // The handler catches transport exceptions, so assert the tripwires outside it.
    assert.deepEqual(unexpected,[]);
    if (scopes.length) {
      const {request_id} = scopes[0];
      assert.ok(uuid(request_id));
      for (const scope of scopes) assert.deepEqual(scope,{
        ...build,exercise_id:policy.exercise_id,op,request_id,...decisions[0],
      });
    }
  });
  return {state,policy,request,create,pauseAt,actions,decisions,invoice_id};
}

async function held(result) {
  const response = await result;
  assert.equal(response.status,403);
  assert.deepEqual(await response.json(),{code:'held'});
  assert.match(response.headers.get('cache-control'),/no-store/);
}

test('runtime enable and stop apply to the same warm handler and a new handler',async t=>{
  const f = fixture(t);
  f.state.enabled=false;
  await held(f.request());
  assert.deepEqual(f.actions,[]);
  f.state.enabled=true;
  const response = await f.request();
  assert.equal(response.status,200);
  assert.equal((await response.json()).invoice_id,f.invoice_id);
  assert.deepEqual(f.actions,['user','status']);
  f.state.stopped=true;
  for (const handler of [undefined,f.create()]) {
    const before = f.decisions.length;
    await held(f.request(handler));
    assert.ok(f.decisions.length>before);
    assert.deepEqual(f.actions,['user','status']);
  }
});

test('runtime no enabled record during a pending read holds both this and the next request',async t=>{
  const f = fixture(t);
  const resume = await f.pauseAt('user');
  f.state.denied=true;
  f.state.stopped=true;
  await held(resume());
  await held(f.request());
  assert.deepEqual(f.actions,['user']);
});

test('runtime stop holds concurrent requests awaiting Auth headers and status bytes',async t=>{
  const f = fixture(t);
  const resumeAuth = await f.pauseAt('user',true);
  const resumeStatus = await f.pauseAt('status');
  f.state.stopped=true;
  await Promise.all([held(resumeAuth()),held(resumeStatus())]);
  assert.deepEqual(f.actions,['user','user','status']);
});

test('runtime stop withholds an already authorized resource while reading the final RPC body',async t=>{
  const f = fixture(t,'paid');
  const resume = await f.pauseAt('paid');
  f.state.stopped=true;
  await held(resume());
  assert.deepEqual(f.actions,['user','status','paid']);
});

test('runtime revision rollback, advance or policy drift invalidates the original scope',async t=>{
  for (const change of [{revision:6},{revision:8},{starts_at:time(-30000)}]) {
    const f = fixture(t,'recover');
    const resume = await f.pauseAt('status');
    Object.assign(f.policy,change);
    await held(resume());
    assert.deepEqual(f.actions,['user','status']);
  }
});

test('runtime stop after a reservation prevents provider creation and all further RPCs',async t=>{
  const f = fixture(t,'recover');
  const resume = await f.pauseAt('claim');
  f.state.stopped=true;
  await held(resume());
  await held(f.request());
  assert.deepEqual(f.actions,['user','status','claim']);
});

test('runtime stop after ticket acceptance blocks selection, claim and ticket reuse',async t=>{
  for (const action of ['tick','due']) {
    const f = fixture(t,'tick');
    const resume = await f.pauseAt(action);
    f.state.stopped=true;
    await held(resume());
    await held(f.request());
    assert.deepEqual(f.actions,action==='tick'?['tick']:['tick','due']);
  }
});
