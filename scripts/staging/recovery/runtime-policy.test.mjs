import '../managed-setup/offline.cjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {hash,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {authority,AuthorityHeld,operations,uuid} from './authority.mjs';
import {decisionURL,offlineReader,reply} from './check/offline-policy.mjs';

const build=Object.freeze({head:'a'.repeat(40),deploy:'b'.repeat(24)});
const expected=Object.freeze({
  repository:'eaglevisiondigital/revitalizedacademy',pr:456,branch:'codex/rva-recovery-test-20261226',
  site:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',context:'deploy-preview',published:false,
  origin:'https://deploy-preview-456--revitalizedacademy.netlify.app',project:'nqijwrtgnivvkocwqkmh',
  mode:'sandbox',currency:'CAD',merchant:'1376550',processor:'ccprocessora',instance:'8548094',...build,
});
const base='https://nqijwrtgnivvkocwqkmh.supabase.co';
const context={site:{id:expected.site},deploy:{context:expected.context,id:build.deploy,published:false}};
const utc=ms=>new Date(Date.now()+ms).toISOString();

function fixture(){
  const until=utc(120000);
  const policy={...build,exercise_id:randomUUID(),starts_at:utc(-60000),expires_at:until,
    allow:{status:until},actors:[]};
  const values={
    RVA_PAYMENTS_PREVIEW_ORIGINS:expected.origin,RVA_PAYMENTS_MODE:'sandbox',RVA_PAYMENT_GATEWAY:'nmi',
    RVA_PAYMENTS_ENABLED:'true',RVA_RECOVERY456_STOP:'false',RVA_RECOVERY456_POLICY_READER:offlineReader,
    RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY:'synthetic',RVA_BILLING_PREVIEW_SUPABASE_URL:base,
    RVA_RECOVERY456_POLICY:JSON.stringify(policy), // old build setting must never confer permission
  };
  const reads=[],calls=[];
  const env={get(k){reads.push(k);return values[k];}};
  const f={values,reads,calls,policy,respond:options=>reply(options,policy)};
  const transport=async(url,options)=>{
    calls.push({url,options});
    return f.respond(options);
  };
  f.open=(stamp=build,ctx=context,op='status')=>authority(env,ctx,stamp,op,transport);
  return f;
}

test('runtime one decision per boundary, one revision per request and no operational secret reads',async()=>{
  const f=fixture();
  const gate=await f.open();
  await gate.requireOpen();
  await gate.requireOpen();
  assert.equal(f.calls.length,3);
  const nonces=new Set();
  for(const {url,options} of f.calls){
    assert.equal(url,base+'/rest/v1/rpc/rva_recovery456_decision');
    const {signal,body,...rest}=options;
    assert.equal(signal.aborted,false);
    assert.deepEqual(rest,{method:'POST',redirect:'error',cache:'no-store',credentials:'omit',
      headers:{'Content-Type':'application/json',apikey:'synthetic',Authorization:'Bearer '+offlineReader}});
    const {p_nonce}=JSON.parse(body);
    assert.ok(uuid(p_nonce));
    nonces.add(p_nonce);
    assert.deepEqual(JSON.parse(body),{p_nonce,p_binding:expected,p_op:'status'});
  }
  assert.equal(nonces.size,3);
  assert.ok(f.reads.every(key=>Object.hasOwn(f.values,key)&&key!=='RVA_RECOVERY456_POLICY'));
  const {request_id,...scope}=gate.scope;
  assert.ok(Object.isFrozen(gate.scope)&&uuid(request_id)&&!nonces.has(request_id));
  assert.deepEqual(scope,{...build,exercise_id:f.policy.exercise_id,revision:1,op:'status',
    policy_digest:hash('sha256',JSON.stringify({binding:expected,revision:1,...f.policy}))});
});

test('runtime local guards reject bad stamps, contexts, reader, operation or stop before any transport',async()=>{
  const f=fixture();
  for(const stamp of [null,{...build,head:[build.head]},{...build,head:'abc'},{...build,deploy:'b'.repeat(23)}])
    await assert.rejects(f.open(stamp),AuthorityHeld);
  for(const drift of [{published:true},{id:'0'.repeat(24)},{context:'production'}])
    await assert.rejects(f.open(build,{...context,deploy:{...context.deploy,...drift}}),AuthorityHeld);
  await assert.rejects(f.open(build,{...context,site:{id:'different'}}),AuthorityHeld);
  await assert.rejects(f.open(build,context,'sale'),AuthorityHeld);
  for(const reader of [undefined,'','invalid','offline.anon.fake']){
    f.values.RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY='offline.anon.fake';
    f.values.RVA_RECOVERY456_POLICY_READER=reader;
    await assert.rejects(f.open(),AuthorityHeld);
  }
  f.values.RVA_RECOVERY456_POLICY_READER=offlineReader;
  for(const stop of [undefined,false,'','true']){
    f.values.RVA_RECOVERY456_STOP=stop;
    await assert.rejects(f.open(),AuthorityHeld);
  }
  assert.equal(f.calls.length,0);
  assert.ok(!f.reads.includes('RVA_RECOVERY456_POLICY'));
});

test('runtime every binding pin is required even with a consistent source digest',async()=>{
  const f=fixture();
  for(const key of Object.keys(expected)){
    for(const value of [undefined,'other']){
      f.policy.binding={...expected,[key]:value};
      await assert.rejects(f.open(),AuthorityHeld,key);
    }
  }
  f.policy.binding={...expected,override:true};
  await assert.rejects(f.open(),AuthorityHeld);
  assert.equal(f.calls.length,Object.keys(expected).length*2+1);
});

test('runtime old policy, extra permissions and noncanonical actor or revision fail closed',async()=>{
  for(const drift of [{binding:undefined},{revision:0},{revision:'1'},{revision:2},{revision:undefined},
    {override:true},{allow:{'*':utc(5000),status:utc(5000)}},
    {actors:[{id:randomUUID(),email:'member-0000000000000001@recovery456.invalid',admin:true}]}]){
    const f=fixture();
    Object.assign(f.policy,drift);
    await assert.rejects(f.open(),AuthorityHeld);
  }
});

test('runtime stopped, disabled, altered or misdirected decision is unusable',async()=>{
  for(const drift of [{stopped:true},{stopped:undefined},{enabled:false},{enabled:'true'},
    {nonce:randomUUID()},{op:'login'},{extra:true},{revision:0},{revision:1.5},{revision:2**53},
    {policy_digest:'0'.repeat(64)},{policy:' '.repeat(8193)}]){
    const f=fixture();
    f.respond=async o=>Response.json({...await reply(o,f.policy).json(),...drift});
    await assert.rejects(f.open(),AuthorityHeld);
  }
});

test('runtime stale reply cannot be replayed on the same or another request',async()=>{
  const f=fixture();
  let cached;
  f.respond=o=>(cached??=reply(o,f.policy)).clone();
  const gate=await f.open();
  await assert.rejects(gate.requireOpen(),AuthorityHeld);
  await assert.rejects(f.open(),AuthorityHeld);
  assert.equal(f.calls.length,3);
});

test('runtime reader outage, oversized body, timeout, wrong MIME, redirect or invalid JSON holds the request',async()=>{
  for(const respond of [()=>{throw new DOMException('offline','TimeoutError');},()=>Response.json(null),
    ()=>Response.json({},{status:503}),()=>new Response('{}'),()=>new Response('{',{headers:{'content-type':'application/json'}}),
    ()=>Response.json('x'.repeat(32768)),()=>Response.json({},{headers:{'content-length':'50000'}}),
    ()=>Response.redirect(expected.origin),()=>new Response(Uint8Array.of(255),{headers:{'content-type':'application/json'}})]){
    const f=fixture();
    const gate=await f.open();
    f.respond=respond;
    await assert.rejects(gate.requireOpen(),AuthorityHeld);
    f.respond=o=>reply(o,f.policy);
    await assert.rejects(gate.requireOpen(),AuthorityHeld);
    assert.equal(f.calls.length,2);
    assert.notEqual((await f.open()).scope.request_id,gate.scope.request_id);
  }
});

test('runtime expiry during a decision invalidates a step, including at the exact deadline',async t=>{
  const start=Date.now();
  let now=start;
  t.mock.method(Date,'now',()=>now);
  const f=fixture();
  f.policy.allow.profile=utc(5000);
  const gate=await f.open();
  f.respond=o=>{now=start+5000;return reply(o,f.policy);};
  await assert.rejects(gate.requireOpen('profile'),AuthorityHeld);
  await assert.rejects(gate.requireOpen(),AuthorityHeld);
  assert.equal(f.calls.length,2);
});

// Static drift checks only. Never install or run the SQL from this test.
test('runtime uninstalled authority source mirrors the decision, dispatcher, stop and privilege boundaries',()=>{
  const sql=readFileSync(new URL('./runtime-authority.sql',import.meta.url),'utf8');
  const binding=sql.slice(sql.indexOf('create function recovery26.runtime_binding'),sql.indexOf('create function recovery26.policy_time'));
  for(const [key,value] of Object.entries(expected)){
    const literal=['head','deploy'].includes(key)?'(e).'+key:typeof value==='string'?"'"+value+"'":String(value);
    assert.ok(binding.includes("'"+key+"',"+literal),key);
  }
  const ops=sql.match(/and op in \(([^)]+)\)/)[1].match(/[a-z_]+/g);
  assert.deepEqual(ops.sort(),[...operations].sort());
  assert.match(sql,/before update or delete on recovery26.exercises/);
  assert.match(sql,/new.policy_revision:=old.policy_revision\+1/);
  assert.match(sql,/rev>e.policy_revision/);
  assert.match(sql,/update recovery26.clock set ticket=null,ticket_expires=null where deploy=e.deploy/);
  assert.match(sql,/update recovery26.tick_requests t set expires_at=least/);
  assert.match(sql,/policy_text is json object with unique keys/);
  assert.match(sql,/p_scope is distinct from .*'revision',p.revision,'policy_digest',p.policy_digest/);
  assert.match(sql,/perform recovery26.current_policy\(e,'tick'/);
  assert.match(sql,/select \* into strict e from recovery26.exercises where id=\(p_scope->>'exercise_id'\)::uuid for update/);
  assert.deepEqual(sql.split('\n').filter(line=>/^grant /i.test(line)),[
    'grant execute on function public.rva_recovery456_decision(jsonb,text,uuid) to rva456_policy_reader;',
    'grant execute on function public.rva_recovery456(jsonb,text,uuid,jsonb) to service_role;',
  ]);
});

test('runtime malformed or missing reader pair is held before the decision transport',async()=>{
  for(const [key,values] of [
    ['RVA_RECOVERY456_POLICY_READER',[null,42,{},' ', 'reader.part.', 'x.y.z\r', 'offline.reader.synthetic ']],
    ['RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY',[undefined,null,42,{},'', ' ', '...', 'part.part', ' synthetic','synthetic\r','x y','x\0y', offlineReader]],
  ]){
    for(const value of values){
      const f=fixture();
      f.values[key]=value;
      await assert.rejects(f.open(),AuthorityHeld);
      assert.equal(f.calls.length,0);
    }
  }
});

test('runtime reader or project input changes during a decision disallow even an otherwise valid reply',async()=>{
  for(const [key,other] of [['RVA_RECOVERY456_POLICY_READER','another.reader.synthetic'],
    ['RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY','other-project']]){
    for(const value of [undefined,other]){
      const f=fixture();
      f.respond=options=>{
        const response=reply(options,f.policy);
        f.values[key]=value;
        return response;
      };
      await assert.rejects(f.open(),AuthorityHeld);
      assert.equal(f.calls.length,1);
    }
  }
});

test('runtime role or project denials cannot fall back to an operational source or retry another reader',async()=>{
  for(const status of [401,403]){
    const f=fixture();
    f.values.RVA_RECOVERY456_POLICY_READER='other.project.synthetic';
    f.respond=async options=>new Response((await reply(options,f.policy)).body,
      {status,headers:{'content-type':'application/json'}});
    await assert.rejects(f.open(),AuthorityHeld);
    assert.equal(f.calls.length,1);
    assert.equal(f.calls[0].url,decisionURL);
    assert.ok(!f.reads.some(k=>/SERVICE_ROLE|TEST_API_KEY|^RVA_RECOVERY456_POLICY$/.test(k)));
  }
});
