import {decisionURL,offlineReader,reply} from './check/offline-policy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {hash, randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {authority, base, operations, site} from './authority.mjs';
import {alias} from './mail.mjs';
import {reviewHandler} from './server.mjs';

// No Netlify environment or external I/O. Only denial paths are exercised.
const build = {head: 'a'.repeat(40), deploy: 'b'.repeat(24)};
const context = {site: {id: site}, deploy: {id: build.deploy, context: 'deploy-preview', published: false}};
const member = {id: randomUUID(), email:'member-0000000000000001@recovery456.invalid'};
const staff = {id: randomUUID(), email:'financial-0000000000000002@recovery456.invalid'};
const invoice_id = randomUUID(), prior_decline = randomUUID(), id = randomUUID();
const bill = {invoice_id, prior_decline, confirm: true};
const replaceBody = {token: 'synthetic-widget-token', version: 1, consent: true};
const tickBody = {token: '1'.repeat(64)};
const operator = {identity:'2'.repeat(64), deliver:'3'.repeat(64)};
const envelope = {retry: bill, recover: bill, resend: {prior_decline}, tick: tickBody, replace: replaceBody};
const digest = value => hash('sha256', value);
const time = offset => new Date(Date.now()+offset).toISOString();
const gateway = ['test_mode_status','profile'];
const sale = [...gateway, 'sale','transaction','webhook'];
const required = {
  fields: gateway, identity: gateway, replace: [...gateway,'validate','transaction'],
  tick: [...sale,'day3'], retry: sale, recover: sale, deliver: ['mail_claim','mail_send'],
};

function fixture(op, options = {}) {
  const actor = ['resend','retry'].includes(op) ? staff : member;
  const until = time(120000);
  const allow = Object.fromEntries([op,...(required[op] || [])].map(k => [k,until]));
  const policy = {
    ...build, exercise_id: randomUUID(), starts_at: time(-60000), expires_at: until, allow,
    actors: [member,staff], identity_digest: digest(operator.identity), deliver_digest: digest(operator.deliver),
    attested: true, api_digest: digest('offline-api'), signing_digest: digest('offline-signer'),
    ...options.policy,
  };
  if (options.omit) delete policy.allow[options.omit];
  const values = {
    RVA_BILLING_PREVIEW_SUPABASE_URL: base, RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY: 'offline-anon',
    RVA_BILLING_PREVIEW_SUPABASE_SERVICE_ROLE_KEY: 'offline-service',
    RVA_PAYMENT_GATEWAY: 'nmi', RVA_PAYMENTS_MODE: 'sandbox', RVA_PAYMENTS_ENABLED: 'true',
    RVA_PAYMENTS_PREVIEW_ORIGINS: alias, RVA_RECOVERY456_TEST_API_KEY: 'offline-api',
    RVA_RECOVERY456_TEST_WEBHOOK_SIGNING_KEY: 'offline-signer',
    RVA_RECOVERY456_STOP: 'false', RVA_RECOVERY456_POLICY_READER:offlineReader, decision:policy, ...options.values,
  };
  const reads = [], actions = [], unexpected = [], providers = [];
  const env = {get(name) {reads.push(name); return values[name];}};
  const claim = {
    id, invoice_id, prior_decline, kind: ({retry:'manual',recover:'recover',tick:'auto'})[op],
    amount_cents: 9900, currency:'CAD', processor:'ccprocessora', merchant:'1376550',
    vault_id:'offline-vault', initial_transaction:'7001', version: op==='replace' ? 1 : 2,
    expires_at: time(60000), due_at: time(-60000), ...options.claim,
  };
  const results = {
    status:{role: actor===staff ? 'staff':'member', invoice_id, prior_decline, amount_cents:9900,
      currency:'CAD', can_resend:true, can_retry:true, can_recover:true, history:[], notices:[]},
    tick:true, due:{invoice_id, prior_decline, slot:3}, claim, replace_claim:claim, fields:true,
    finish:{ok:false}, replace_finish:{ok:false}, resend:{ok:false}, ...options.results,
  };
  async function transport(url, init) {
    if (url === decisionURL) return reply(init,values.decision);
    if (url === base + '/auth/v1/user') {
      actions.push({p_action:'user'});
      return Response.json({...actor,email_confirmed_at:time(-10000),is_anonymous:false,...options.user});
    }
    if (url === base + '/rest/v1/rpc/rva_recovery456') {
      const data = JSON.parse(init.body), {p_action, p_scope} = data;
      actions.push(data);
      if (p_scope?.op===op && p_scope.exercise_id===policy.exercise_id &&
          p_scope.deploy===build.deploy && p_scope.head===build.head && Object.hasOwn(results,p_action)) {
        options.interrupt?.(p_action,values);
        return Response.json(results[p_action]);
      }
    }
    unexpected.push('unapproved request');
    throw Error('Offline only');
  }
  function providerFactory(_env,_transport,authorize) {
    providers.push(op);
    const result = async input => {
      if (options.authorize) await options.authorize(authorize,input);
      return options.result || {status:'unknown'};
    };
    return {renew:result,validate:result};
  }
  const handler = reviewHandler({transport,providerFactory,build:options.build || build});
  async function deny(expected) {
    const machine = ['identity','deliver','webhook','tick'].includes(op);
    const authorization = operator[op] ? 'Bearer '+operator[op] : 'Bearer offline.test.session';
    const req = new Request((options.origin || alias)+'/api/recovery/'+op,{
      method:'POST', body: JSON.stringify(options.body ?? envelope[op] ?? {}),
      headers:{'content-type':'application/json',...(!machine && {origin:alias}),
        ...(!['login','tick','webhook'].includes(op) && {authorization}),...options.headers},
    });
    const response = await handler(req,options.context || context,env);
    assert.deepEqual(unexpected,[]);
    assert.ok(response.status >= 400,op);
    if (expected) assert.equal(response.status,expected,op);
    assert.deepEqual(Object.keys(await response.json()),['code']);
    assert.match(response.headers.get('cache-control'),/no-store/);
    return actions.map(a=>a.p_action);
  }
  return {env,values,deny,providers,reads,actions};
}

test('deny every operational route by default, on missing permission, expiry or emergency stop', async () => {
  for (const op of operations) {
    for (const options of [
      {values:{decision:undefined}}, {omit:op},
      {policy:{allow:{[op]:time(-1000)}}}, {values:{RVA_RECOVERY456_STOP:'true'}},
      {values:{RVA_RECOVERY456_STOP:undefined}},
    ]) {
      const f=fixture(op,options);
      assert.deepEqual(await f.deny(403),[]);
      assert.deepEqual(f.providers,[]);
      assert(!f.reads.includes('RVA_BILLING_PREVIEW_SUPABASE_SERVICE_ROLE_KEY'));
    }
  }
});

test('deny front doors outside the exact unpublished review and obsolete rehearsal routes', async () => {
  for (const options of [
    {origin:'https://elsewhere.invalid'}, {origin:'https://'+build.deploy+'--revitalizedacademy.netlify.app'},
    {context:{...context,site:{id:'other'}}},
    {context:{...context,deploy:{...context.deploy,published:true}}},
    {context:{...context,deploy:{...context.deploy,context:'production'}}},
  ]) {
    const f=fixture('fields',options);
    assert.deepEqual(await f.deny(404),[]);
    assert.deepEqual(f.reads,[]);
  }
  for (const op of ['exercise-login','exercise-tick','exercise-replace','exercise-retry','exercise-resend']) {
    assert.deepEqual(await fixture(op).deny(404),[]);
  }
  const entry=readFileSync(new URL('./functions/recovery.mjs',import.meta.url),'utf8');
  assert.doesNotMatch(entry,/exercise|rehearsal|check\/hosted/);
  const plugin=readFileSync(new URL('./check/index.js',import.meta.url),'utf8');
  assert.doesNotMatch(plugin,/onSuccess|fetch\(|exercise\(/);
});

test('deny stale builds, wildcard policy, future windows and missing independent role attestation', async () => {
  for (const policy of [
    {head:'f'.repeat(40)}, {deploy:'d'.repeat(24)}, {starts_at:time(2000)},
    {expires_at:time(-1000)}, {allow:{'*':time(60000)}}, {actors:[member,member]},
    {actors:[{...member,email:'other@example.invalid'}]}, {attested:false},
    {api_digest:digest('unreviewed')}, {signing_digest:digest('other')},
  ]) assert.deepEqual(await fixture('fields',{policy}).deny(403),[]);
  for (const values of [{RVA_RECOVERY456_TEST_API_KEY:undefined},
    {RVA_RECOVERY456_TEST_WEBHOOK_SIGNING_KEY:undefined},{decision:'{' }]) {
    assert.deepEqual(await fixture('identity',{values}).deny(403),[]);
  }
  const f=fixture('status');
  await assert.rejects(()=>authority(f.env,context,null,'status'));
  await assert.rejects(()=>authority(f.env,{...context,deploy:{...context.deploy,id:'1'.repeat(24)}},build,'status'));
});

test('deny policy drift or stop during an in-flight permission check', async () => {
  for (const [name,value] of [
    ['decision','{}'],['RVA_RECOVERY456_STOP','true'],['RVA_PAYMENTS_MODE','live'],
    ['RVA_RECOVERY456_TEST_API_KEY','rotated'],['RVA_RECOVERY456_TEST_WEBHOOK_SIGNING_KEY','changed'],
  ]) {
    const f=fixture('recover',{interrupt(action,values){if(action==='claim')values[name]=value;}});
    assert.deepEqual(await f.deny(),['user','status','claim']);
    assert.deepEqual(f.providers,[]);
  }
});

test('deny authorization on wrong reference, missing step, rejected ticket or stop at the operation boundary', async () => {
  for (const op of ['replace','retry','tick','recover']) {
    const step=op==='replace'?'validate':'sale';
    const first=op==='replace'?'replace_claim':'claim', last=op==='replace'?'replace_finish':'finish';
    const before=op==='tick'?['tick','due',first]:['user','status',first];
    for (const denial of ['reference','permission','ticket','stop']) {
      let decision='unreached';
      const f=fixture(op,{
        results:{authorize:denial==='stop'},
        interrupt(action,values){if(action==='authorize'&&denial==='stop')values.RVA_RECOVERY456_STOP='true';},
        async authorize(check,input){
          try {
            decision=await check(denial==='permission'?'vault':step,
              denial==='reference'?randomUUID():input.reference,null);
          } catch { decision='denied'; }
        },
      });
      const checks=[...before];
      if(['ticket','stop'].includes(denial)) checks.push('authorize');
      if(denial!=='stop') checks.push(last);
      assert.deepEqual(await f.deny(),checks);
      assert.equal(decision,denial==='ticket'?false:'denied');
      if(checks.includes('authorize')) {
        const call=f.actions.find(a=>a.p_action==='authorize');
        assert.deepEqual(call.p_data,{step,id,lookup:null});
        assert.deepEqual(call.p_scope,f.actions.find(a=>a.p_action===first).p_scope);
      }
    }
  }
});

test('deny actor substitution, arbitrary sign-in targets, unconfirmed identities and stale member consent',async()=>{
  for(const user of [{id:randomUUID()},{email:staff.email},{is_anonymous:true},{email_confirmed_at:null}]) {
    assert.deepEqual(await fixture('replace',{user}).deny(),['user']);
  }
  const body={email:'member-0000000000000003@recovery456.invalid',password:'synthetic-negative-only'};
  assert.deepEqual(await fixture('login',{body}).deny(),[]);
  assert.deepEqual(await fixture('replace',{body:{...replaceBody,consent:false}}).deny(400),['user','status']);
  assert.deepEqual(await fixture('recover',{body:{...bill,prior_decline:randomUUID()}}).deny(409),['user','status']);
  assert.deepEqual(await fixture('retry',{body:{...bill,amount_cents:9900}}).deny(400),['user','status']);
});

test('deny operator crossover, browser machine calls, and sales, fields or delivery missing any prerequisite',async()=>{
  assert.deepEqual(await fixture('identity',{headers:{authorization:'Bearer '+operator.deliver}}).deny(),[]);
  assert.deepEqual(await fixture('deliver',{headers:{authorization:'Bearer '+operator.identity}}).deny(),[]);
  for (const op of ['identity','deliver','webhook','tick']) {
    assert.deepEqual(await fixture(op,{headers:{origin:alias}}).deny(403),[]);
  }
  for (const [op,dependencies] of Object.entries(required)) {
    for (const omit of dependencies) {
      const f=fixture(op,{omit});
      const expected = op==='tick'?['tick','due']:operator[op]?[]:['user','status'];
      assert.deepEqual(await f.deny(),expected,op+' without '+omit);
      assert.deepEqual(f.providers,[]);
    }
  }
});

test('deny wrong scheduled day, rejected tickets and an expired, substituted or mismatched claim',async()=>{
  assert.deepEqual(await fixture('tick',{results:{tick:false}}).deny(403),['tick']);
  for(const slot of [0,7,4]) {
    assert.deepEqual(await fixture('tick',{results:{due:{invoice_id,prior_decline,slot}}}).deny(),['tick','due']);
  }
  for (const claim of [
    {prior_decline:randomUUID()},{invoice_id:randomUUID()},{amount_cents:1},{currency:'USD'},
    {processor:'ccprocessorb'},{merchant:'other'},{due_at:time(60000)},{expires_at:time(-1000)},
    {expires_at:time(150000)},{version:0},{vault_id:''},{initial_transaction:undefined},
  ]) {
    const f=fixture('retry',{claim});
    assert.deepEqual(await f.deny(409),['user','status','claim']);
    assert.deepEqual(f.providers,[]);
  }
});

test('deny replacement adoption when the verified method binding or card evidence is absent',async()=>{
  const card={status:'validated',vaultId:'unverified',initialTransactionId:'7002',
    last4:'0000',brand:'Visa',expiryYear:2040,expiryMonth:12,linked:true,queryVerified:true};
  for (const drift of [{linked:false},{linked:undefined},{queryVerified:false},{brand:null}]) {
    const f=fixture('replace',{result:{...card,...drift}});
    assert.deepEqual(await f.deny(409),['user','status','replace_claim','replace_finish']);
    assert.deepEqual(f.actions.at(-1).p_data,{id,status:'unknown'});
    assert(!JSON.stringify(f.actions).includes(replaceBody.token));
  }
});

test('deny renewal and retry advancement without positive linkage, a fresh sale ID and verified Query',async()=>{
  for (const status of ['paid','soft']) {
    for (const drift of [{linked:false},{queryVerified:undefined},{transactionId:'7001'},{transactionId:null}]) {
      const f=fixture('recover',{result:{status,code:'nmi_202',transactionId:'7002',linked:true,queryVerified:true,...drift}});
      assert.deepEqual(await f.deny(409),['user','status','claim','finish']);
      assert.deepEqual(f.actions.at(-1).p_data,{id,status:'unknown'});
    }
  }
});

test('deny delivery from staff retry, staff resend, recovery and scheduler even with unrelated mail permissions',async()=>{
  for (const op of ['retry','resend','recover','tick']) {
    const f=fixture(op);
    const policy=f.values.decision;
    for (const key of ['deliver','mail_claim','mail_send']) policy.allow[key]=policy.expires_at;
    const actions=await f.deny(409);
    assert.equal(actions.at(-1),op==='resend'?'resend':'finish');
    assert(!actions.some(k=>k.startsWith('mail_')));
    assert(!f.reads.some(k=>/RESEND|RECIPIENTS/.test(k)));
  }
  const server=readFileSync(new URL('./server.mjs',import.meta.url),'utf8');
  assert.doesNotMatch(server,/sendNext/);
  assert.equal(server.match(/\bsendApproved\(/g)?.length,1);
});

test('deny synthetic login before Auth when the case or assigned actor is no longer active',async()=>{
  const body={email:member.email,password:'synthetic-negative-only'};
  const f=fixture('login',{body,results:{login_check:false}});
  assert.deepEqual(await f.deny(403),['login_check']);
  assert.equal(f.actions[0].p_actor,member.id);
  assert.deepEqual(f.actions[0].p_data,{});
});

test('deny mail selection without the separately pinned job and reject a substituted acknowledgement',async()=>{
  const delivery={invoice_id,attempt_id:id,job_id:randomUUID(),kind:'failure'};
  for(const grant of [undefined,{...delivery,kind:'expiry'},{...delivery,job_id:null},
    {...delivery,recipient:'unauthorized@example.invalid'}]) {
    assert.deepEqual(await fixture('deliver',{policy:{delivery:grant}}).deny(),[]);
  }
  const exercise_id=randomUUID();
  for(const changed of [{exercise_id:randomUUID()},{attempt_id:randomUUID()},
    {job_id:randomUUID()},{invoice_id:randomUUID()},{kind:'resend'}]) {
    const f=fixture('deliver',{policy:{delivery,exercise_id},
      results:{mail_select:{exercise_id,...delivery,...changed}}});
    assert.deepEqual(await f.deny(),['mail_select']);
    assert.deepEqual(f.actions[0].p_data,{exercise_id,...delivery});
    assert(!f.reads.some(name=>/RESEND|RECIPIENTS/.test(name)));
  }
});
