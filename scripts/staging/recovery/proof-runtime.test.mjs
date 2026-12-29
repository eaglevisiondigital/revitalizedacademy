import '../managed-setup/offline.cjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID,hash} from 'node:crypto';
import {reviewHandler} from './server.mjs';
import {authority,base,site,uuid} from './authority.mjs';
import {alias} from './mail.mjs';
import {decisionURL,offlineReader} from './check/offline-policy.mjs';
import {verifyProof,verifyProofRecords,verifyProofUse} from './check/proof-evidence.mjs';
import {syntheticHistory,fixturePin,fixtureSource,fixtureSeal,fixtureRegister} from './check/history-fixture.mjs';

const clockAtImport=Date.now;
const digest=s=>hash('sha256',s);
// Synthetic clock and transaction model only. No data files, platform
// environment, SQL, Auth, network or real operator material.
function setup(t,deploy=randomBytes(12).toString('hex')){
  const start=Date.parse('2000-01-01T00:00:00.000Z');
  let ms=1000;
  const clock={read:()=>start+ms};
  // A test can create consecutive independent exercises. Replace the
  // mock's clock source without stacking wrappers on the global method.
  if(Date.now===clockAtImport) t.mock.method(Date,'now',()=>clock.read());
  else Date.now.mock.mockImplementation(()=>clock.read());
  const utc=offset=>new Date(start+offset).toISOString();
  const build=Object.freeze({head:'a'.repeat(40),deploy,proofRun:randomUUID()});
  const context={site:{id:site},deploy:{id:build.deploy,context:'deploy-preview',published:false}};
  const binding={repository:'eaglevisiondigital/revitalizedacademy',pr:456,
    branch:'codex/rva-recovery-test-20261226',site,context:'deploy-preview',published:false,origin:alias,
    project:'nqijwrtgnivvkocwqkmh',mode:'sandbox',currency:'CAD',merchant:'1376550',
    processor:'ccprocessora',instance:'8548094',head:build.head,deploy:build.deploy,proof_run:build.proofRun};
  const operator=randomBytes(32).toString('hex');
  const settings=Object.freeze({RVA_RECOVERY456_DISPOSABLE_RUN:build.proofRun,
    RVA_RECOVERY456_PROOF_DIGEST:digest(operator),RVA_RECOVERY456_STOP:'false',
    RVA_RECOVERY456_POLICY_READER:offlineReader,RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY:'synthetic',
    RVA_BILLING_PREVIEW_SUPABASE_URL:base,RVA_PAYMENT_GATEWAY:'nmi',RVA_PAYMENTS_MODE:'sandbox',
    RVA_PAYMENTS_ENABLED:'true',RVA_PAYMENTS_PREVIEW_ORIGINS:alias});
  const unexpected=[],calls=[],nonces=new Set();
  function trip(reason){unexpected.push(reason);throw Error('Unexpected activity');}
  const changes=new Map();
  const env=Object.freeze({get(k){
    const value=changes.has(k)?changes.get(k):
      Object.hasOwn(settings,k)?settings[k]:trip('unapproved setting '+k);
    if(value instanceof Error) throw value;
    return value;
  }});
  const state={enabled:false,revision:0};
  let policy,commit=null,pending=null,barrier=null;
  function publish(revision,changes={}){
    assert.ok(!commit && revision===state.revision+1 && revision<=2);
    policy=JSON.stringify({head:build.head,deploy:build.deploy,exercise_id:build.proofRun,
      starts_at:utc(0),expires_at:utc(600000),actors:[],allow:{proof:utc(590000)},
      revision,binding,proof_digest:digest(operator),...changes});
    state.revision=revision;
    state.policy_digest=digest(policy);
  }
  function stageStop(){
    assert.ok(state.enabled && !pending && !commit);
    pending={...state,enabled:false,revision:state.revision+1,stopped_at:utc(ms)};
  }
  function commitStop(){
    assert.ok(pending && !commit);
    commit=Object.freeze({head:build.head,deploy:build.deploy,exercise_id:build.proofRun,
      ...pending,committed_at:utc(++ms)});
    Object.assign(state,pending);
    pending=null;
    return commit;
  }
  async function transport(url,o){
    if(url!==decisionURL) trip('unexpected endpoint');
    const {p_nonce,p_op,p_binding}=JSON.parse(o.body);
    if(!uuid(p_nonce) || nonces.has(p_nonce)) trip('nonce reuse');
    nonces.add(p_nonce);
    calls.push({p_nonce,p_op,p_binding,init:o});
    if(barrier && calls.length===barrier.at){
      const b=barrier;
      barrier=null;
      b.entered.resolve();
      await b.resume.promise;
    }
    if(!commit && (!state.enabled || !policy)) return Response.json({message:'policy_held'},{status:400});
    const value={nonce:p_nonce,op:p_op,revision:state.revision,policy_digest:state.policy_digest,
      enabled:state.enabled,stopped:Boolean(commit),
      ...(commit?{stopped_at:commit.stopped_at,committed_at:commit.committed_at,observed_at:utc(++ms)}:{policy})};
    const n=calls.length;
    const json=JSON.stringify(f.adjust(value,n));
    const response=new Response(f.serialize?f.serialize(json,n):json,{
      status:f.status??200,headers:{'content-type':'application/json',...f.headers?.(n)},
    });
    // Node's synthetic Response has no URL. Model the actual fetch response
    // explicitly so production requires the exact final decision endpoint.
    Object.defineProperty(response,'url',{get:()=>f.replyURL?f.replyURL(url,n):url});
    if(f.fragments) Object.defineProperty(response,'body',{value:f.fragments(Buffer.from(json),n)});
    f.observeResponse?.(response,n);
    return response;
  }
  const create=()=>reviewHandler({build,transport,providerFactory:()=>trip('provider')});
  const warm=create();
  async function request(handler=warm,caller=operator,input='{}',headers={},route='proof'){
    const req=new Request(alias+'/api/recovery/'+route,{method:'POST',body:input,duplex:'half',
      headers:{'Content-Type':'application/json',authorization:'Bearer '+caller,...headers}});
    const res=await handler(req,context,env);
    assert.match(res.headers.get('cache-control'),/no-store/);
    const body=await res.json();
    const encoded=JSON.stringify(body);
    for(const forbidden of [offlineReader,operator,digest(operator),'actors','allow":','proof_digest','RVA_'])
      assert.ok(!encoded.includes(forbidden));
    return {status:res.status,body};
  }
  async function pauseSecondRead(handler=warm){
    const b=barrier={entered:Promise.withResolvers(),resume:Promise.withResolvers(),at:calls.length+2};
    const result=request(handler);
    await Promise.race([b.entered.promise,result.then(()=>assert.fail('request ended before its final read'))]);
    return ()=>{b.resume.resolve();return result;};
  }
  t.after(()=>{
    assert.deepEqual(unexpected,[]);
    for(const {p_nonce,p_op,p_binding,init} of calls){
      assert.deepEqual(p_binding,binding);
      assert.equal(p_op,'proof');
      assert.deepEqual(JSON.parse(init.body),{p_nonce,p_op,p_binding});
      assert.deepEqual(init.headers,{'Content-Type':'application/json',apikey:'synthetic',Authorization:'Bearer '+offlineReader});
      assert.equal(init.cache,'no-store');
      assert.equal(init.redirect,'error');
      assert.equal(init.credentials,'omit');
      assert.equal(init.method,'POST');
    }
  });
  // Give independent synthetic exercises fresh opaque IDs. Repeated numbers
  // within one exercise still produce exactly the same transport observation.
  const trace=n=>({'sb-request-id':'synthetic-request-'+build.proofRun+'-'+n});
  // Isolate the last handoff between an authenticated proof and delivery.
  // Only the in-memory fixture can produce this synthetic request.
  // Match reviewHandler's one generated worker identity per guard.
  const workers=new WeakMap();
  async function pendingDecision(guard,worker){
    if(worker===undefined){
      if(!workers.has(guard)) workers.set(guard,randomUUID());
      worker=workers.get(guard);
    }
    const {nonbillingProof}=await import('./proof.mjs');
    const input={headers:new Headers({authorization:'Bearer '+operator})};
    return nonbillingProof(input,env,context,build,transport,worker,guard);
  }
  async function pendingReceipt(guard){
    const result=await pendingDecision(guard);
    assert.equal(result.status,200);
    return result.body.reads.at(-1);
  }
  const f={trace,warm,clock,request,create,publish,stageStop,commitStop,pauseSecondRead,state,calls,build,context,env,changes,pendingDecision,pendingReceipt,
    binding,transport,utc,adjust:v=>v,advance:n=>{ms+=n;}};
  return f;
}

async function trace(t,adjust){
  const f=setup(t);
  const denied={status:403,body:{code:'held'}};
  assert.deepEqual(await f.request(),denied);
  f.publish(1);
  // Record expected values from synthetic policy publication, independently
  // of the decision responses and the later stopped-row readback.
  const review={head:f.build.head,deploy:f.build.deploy,exercise_id:f.build.proofRun,
    starts_at:f.utc(0),expires_at:f.utc(600000),
    first:{policy_digest:f.state.policy_digest,starts_at:f.utc(0),expires_at:f.utc(600000),valid_until:f.utc(590000)}};
  assert.deepEqual(await f.request(),denied);
  f.state.enabled=true;
  const first=await f.request();
  assert.equal(first.status,200);
  const afterRotate=await f.pauseSecondRead();
  f.advance(1000);
  f.publish(2,{starts_at:f.utc(1500),expires_at:f.utc(580000),allow:{proof:f.utc(550000)}});
  review.second={policy_digest:f.state.policy_digest,starts_at:f.utc(1500),expires_at:f.utc(580000),
    valid_until:f.utc(550000)};
  const rotation=await afterRotate();
  assert.equal(rotation.status,403);
  const second=await f.request();
  assert.equal(second.status,200);
  const afterStop=await f.pauseSecondRead();
  f.advance(1000);
  f.stageStop();
  // Readers see the old revision until the synthetic operator commits.
  assert.equal((await f.request()).status,200);
  const commit=f.commitStop();
  if(adjust) f.adjust=adjust;
  const interrupted=await afterStop(),warm=await f.request(),cold=await f.request(f.create());
  for(const denial of [interrupted,warm,cold]) assert.equal(denial.status,403);
  assert.throws(()=>f.publish(3));
  assert.equal(f.calls.length,14);
  return {transcript:{first,rotation,second,interrupted,warm,cold,commit},review,build:f.build};
}

test('proof same stamp rotates in flight and stops before expiry with a separate synthetic commit readback',async t=>{
  const {transcript,review}=await trace(t);
  assert.equal(verifyProof(transcript,review),true);
  // Sanitized synthetic trace can be verified independently of HTTP status.
  t.diagnostic('SYNTHETIC_PROOF '+JSON.stringify(transcript));
});

test('proof unavailable commit time still denies but cannot close the stop evidence',async t=>{
  const result=await trace(t,v=>({...v,committed_at:null}));
  assert.equal(verifyProof(result.transcript,result.review),false);
});

test('proof uncorrelated or malformed stop evidence never escapes as a verified result',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;f.publish(2);
  f.stageStop();f.commitStop();
  for(const drift of [{nonce:randomUUID()},{op:'status'},{enabled:true},{revision:1},{policy_digest:'bad'},
    {observed_at:f.utc(0)},{stopped_at:null},{committed_at:f.utc(9000)},{policy:'unexpected'}]){
    f.adjust=v=>({...v,...drift});
    assert.deepEqual(await f.request(),{status:403,body:{code:'held'}});
  }
});

test('proof requires an actor-free exact policy with an independent operator and a bounded window',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  const until=f.utc(590000);
  for(const patch of [{actors:[{id:randomUUID()}]},{allow:{proof:until,status:until}},
    {allow:{proof:until,identity:until}},{allow:{proof:until,sale:until}},{allow:{proof:until,mail_send:until}},
    {allow:{status:until}},{allow:{proof:f.utc(1000)}},{allow:{proof:f.utc(600001)}},
    {allow:{proof:'invalid'}},{starts_at:f.utc(1500)},{expires_at:f.utc(600001)},
    {attested:true},{signing_digest:'a'.repeat(64)},{delivery:{}},{proof_digest:'f'.repeat(64)},
    {exercise_id:randomUUID()},{deploy:'d'.repeat(24)},{head:'e'.repeat(40)},
    {binding:{...f.binding,proof_run:randomUUID()}},{binding:{...f.binding,proof_run:undefined}}]){
    f.adjust=v=>{
      const policy=JSON.stringify({...JSON.parse(v.policy),...patch});
      return {...v,policy,policy_digest:digest(policy)};
    };
    assert.deepEqual(await f.request(),{status:403,body:{code:'held'}});
  }
});

test('proof switched source bytes at the same revision invalidate the operation',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  f.adjust=(v,n)=>n===1?v:{...v,policy:v.policy+' ',policy_digest:digest(v.policy+' ')};
  assert.equal((await f.request()).status,403);
});

test('proof expiry on the second decision cannot release the proof result',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  const resume=await f.pauseSecondRead();
  f.advance(589000);
  const result=await resume();
  assert.deepEqual(result,{status:403,body:{code:'held'}});
});

test('proof no operator or billing gate is acquired from a disposable stamp',async t=>{
  const f=setup(t);
  for(const op of ['proof','status','login','identity','tick','fields','deliver','recover'])
    await assert.rejects(authority(f.env,f.context,f.build,op,f.transport));
  assert.equal(f.calls.length,0);
});

const denied={status:403,body:{code:'held'}};

test('proof missing or mismatched reader inputs on the final response prevent release',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  for(const [key,other] of [['RVA_RECOVERY456_POLICY_READER','different.reader.synthetic'],
    ['RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY','different-project']]){
    for(const value of [undefined,other]){
      const resume=await f.pauseSecondRead(f.create());
      f.changes.set(key,value);
      assert.deepEqual(await resume(),denied);
      f.changes.clear();
    }
  }
  assert.equal(f.calls.length,8);
});

test('proof invalid nonce or policy digest on either read cannot return a grant',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  for(const patch of [{nonce:randomUUID()},{nonce:null},{policy_digest:'f'.repeat(64)},
    {policy_digest:null},{revision:2},{op:'status'}]){
    for(const boundary of [1,2]){
      const start=f.calls.length;
      f.adjust=(v,n)=>n===start+boundary?{...v,...patch}:v;
      assert.deepEqual(await f.request(),denied);
      assert.equal(f.calls.length,start+boundary);
    }
  }
});

test('proof the prior decision cannot be replayed within a request, across requests or across handlers',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  let first;
  f.adjust=v=>first??=v;
  assert.deepEqual(await f.request(),denied);
  assert.deepEqual(await f.request(),denied);
  assert.deepEqual(await f.request(f.create()),denied);
  assert.equal(f.calls.length,4);
});

test('proof an older revision with a fresh nonce cannot replace a newer observed revision',async t=>{
  const f=setup(t);
  let original;
  f.publish(1);f.state.enabled=true;
  f.adjust=v=>{original=v;return v;};
  assert.equal((await f.request()).status,200);
  f.publish(2);
  f.adjust=v=>v;
  assert.equal((await f.request()).status,200);
  f.adjust=v=>({...original,nonce:v.nonce});
  assert.deepEqual(await f.request(),denied);
  assert.equal(f.calls.length,5);
});

test('proof interrupted rotation raises the revision floor even before a new request succeeds',async t=>{
  const f=setup(t);
  let previous;
  f.publish(1);f.state.enabled=true;
  f.adjust=v=>{previous??=v;return v;};
  const resume=await f.pauseSecondRead();
  f.publish(2);
  assert.deepEqual((await resume()).body.reads.map(r=>r.revision),[1,2]);
  f.adjust=v=>({...previous,nonce:v.nonce});
  assert.deepEqual(await f.request(),denied);
  f.adjust=v=>v;
  assert.equal((await f.request()).status,200);
});

test('proof reusing a revision with different self-consistent bytes across requests is held',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  assert.equal((await f.request()).status,200);
  f.adjust=v=>{
    const policy=v.policy+' ';
    return {...v,policy,policy_digest:digest(policy)};
  };
  assert.deepEqual(await f.request(),denied);
});

test('proof terminal stop after revision one rules out a later rotation or an older grant',async t=>{
  const f=setup(t);
  let prior;
  f.publish(1);f.state.enabled=true;
  f.adjust=v=>{prior??=v;return v;};
  assert.equal((await f.request()).status,200);
  f.stageStop();
  const stop=f.commitStop();
  assert.equal(stop.revision,2);
  assert.throws(()=>f.publish(2));
  assert.equal((await f.request()).body.reads[0].committed_at,stop.committed_at);
  for(const revision of [2,1]){
    const policy=JSON.stringify({...JSON.parse(prior.policy),revision});
    f.adjust=v=>({...prior,nonce:v.nonce,policy,policy_digest:digest(policy),revision});
    assert.deepEqual(await f.request(),denied);
  }
  f.adjust=v=>v;
  assert.equal((await f.request()).body.reads[0].revision,2);
});

test('proof a terminal observation holds an older in-flight grant even when commit time is unavailable',async t=>{
  const f=setup(t);
  let prior;
  f.publish(1);f.state.enabled=true;f.publish(2);
  f.adjust=v=>{prior??=v;return v;};
  const resume=await f.pauseSecondRead();
  f.stageStop();f.commitStop();
  f.adjust=v=>({...v,committed_at:null});
  assert.equal((await f.request()).body.reads[0].committed_at,null);
  f.adjust=v=>({...prior,nonce:v.nonce});
  assert.deepEqual(await resume(),denied);
  assert.deepEqual(await f.request(),denied);
});

test('proof contradictory terminal revision, digest or timestamp cannot count as correlated stop evidence',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;f.publish(2);
  assert.equal((await f.request()).status,200);
  f.stageStop();f.commitStop();
  assert.equal((await f.request()).body.reads[0].revision,3);
  for(const drift of [{revision:2},{policy_digest:'4'.repeat(64)},
    {stopped_at:f.utc(999)},{committed_at:f.utc(1002)}]){
    f.adjust=v=>({...v,...drift});
    assert.deepEqual(await f.request(),denied);
  }
});

test('proof a reader rejection suppresses a well-formed response without fallback or retry',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  for(const status of [401,403]){
    const start=f.calls.length;
    f.status=status;
    assert.deepEqual(await f.request(),denied);
    assert.equal(f.calls.length,start+1);
    f.status=200;
    const resume=await f.pauseSecondRead();
    f.status=status;
    assert.deepEqual(await resume(),denied);
    assert.equal(f.calls.length,start+3);
  }
});

test('proof loss of the reader after a success denies the next request before transport',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  const response=await f.request();
  assert.equal(response.status,200);
  const key='RVA_RECOVERY456_POLICY_READER';
  f.changes.set(key,undefined);
  assert.deepEqual(await f.request(),denied);
  assert.equal(f.calls.length,2);
});

test('proof reader endpoint drift on either decision is held without retry',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  for(const bad of ['',decisionURL+'?cached=1','https://reader.invalid/decision']){
    for(const step of [1,2]){
      const start=f.calls.length;
      f.replyURL=(url,n)=>n===start+step?bad:url;
      assert.deepEqual(await f.request(),denied);
      assert.equal(f.calls.length,start+step);
    }
  }
});

test('proof final reply cannot come from cache or include contradictory framing',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  for(const patch of [{age:'1'},{'content-length':'-1'},{'content-length':'2'},
    {'content-type':'application/json; charset=iso-8859-1'}]){
    const start=f.calls.length;
    f.headers=n=>n===start+2?patch:{};
    assert.deepEqual(await f.request(),denied);
    assert.equal(f.calls.length,start+2);
  }
});

test('proof a duplicate flag in the raw reply denies even if the last flag grants',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  for(const step of [1,2]){
    const start=f.calls.length;
    f.serialize=(source,n)=>n===start+step?'{"enabled":false,'+source.slice(1):source;
    assert.deepEqual(await f.request(),denied);
    assert.equal(f.calls.length,start+step);
  }
});

test('proof a matching digest cannot make repeated policy or binding keys acceptable',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  for(const [from,into] of [
    ['"revision":1','"revision":2,"revision":1'],
    ['"allow":{','"allow":{"proof":"expired",'],
    ['"binding":{','"binding":{"pr":457,'],
  ]){
    const start=f.calls.length;
    f.adjust=v=>{
      const policy=v.policy.replace(from,into);
      return {...v,policy,policy_digest:digest(policy)};
    };
    assert.deepEqual(await f.request(),denied);
    assert.equal(f.calls.length,start+1);
  }
});

test('proof rotation cannot extend the one exercise by moving both policy bounds',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  const resume=await f.pauseSecondRead();
  f.publish(2,{starts_at:f.utc(1),expires_at:f.utc(600001)});
  assert.deepEqual(await resume(),denied);
  assert.deepEqual(await f.request(),denied);
  assert.equal(f.calls.length,3);
});

test('proof reader, local stop and binding disagreement at completion deny without fallback',async t=>{
  // Each fault needs an independent exercise. An observed stop now also
  // closes the other handlers sharing that exercise.
  for(const [name,value] of [
    ['RVA_RECOVERY456_POLICY_READER',offlineReader+'x'],
    ['RVA_RECOVERY456_DISPOSABLE_RUN',randomUUID()],
    ['RVA_BILLING_PREVIEW_SUPABASE_URL','https://mismatch.invalid'],
    ['RVA_RECOVERY456_PROOF_DIGEST','0'.repeat(64)],
    ['RVA_RECOVERY456_STOP','true'],
    ['RVA_PAYMENTS_PREVIEW_ORIGINS',''],
  ]){
    const f=setup(t);
    f.publish(1);f.state.enabled=true;
    const start=f.calls.length;
    const resume=await f.pauseSecondRead(f.create());
    f.changes.set(name,value);
    assert.deepEqual(await resume(),denied);
    assert.equal(f.calls.length,start+2);
    f.changes.clear();
  }
});

test('proof a terminal receipt with duplicate stop fields cannot corroborate a stop',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  f.stageStop();f.commitStop();
  f.serialize=json=>'{"stopped":false,'+json.slice(1);
  assert.deepEqual(await f.request(),denied);
  assert.equal(f.calls.length,1);
});

test('proof a new reader on a warm worker is denied locally even after an earlier success',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  assert.equal((await f.request()).status,200);
  f.changes.set('RVA_RECOVERY456_POLICY_READER','different.reader.synthetic');
  assert.deepEqual(await f.request(),denied);
  assert.equal(f.calls.length,2);
  f.changes.clear();
  assert.deepEqual(await f.request(),denied);
  assert.equal(f.calls.length,2);
});

// Each configuration fault is observed by a separate disposable worker.
// Restoring the local setting cannot erase a denial already seen in flight.
for(const [name,key,value] of [
  ['missing operator pin','RVA_RECOVERY456_PROOF_DIGEST',undefined],
  ['malformed operator pin','RVA_RECOVERY456_PROOF_DIGEST','invalid'],
  ['changed operator pin','RVA_RECOVERY456_PROOF_DIGEST',digest('different synthetic operator')],
  ['unreadable operator pin','RVA_RECOVERY456_PROOF_DIGEST',new Error('Synthetic unavailable pin')],
  ['missing reader','RVA_RECOVERY456_POLICY_READER',undefined],
  ['malformed reader','RVA_RECOVERY456_POLICY_READER','malformed'],
  ['missing project input','RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY',undefined],
  ['collapsed reader roles','RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY',offlineReader],
  ['local emergency stop','RVA_RECOVERY456_STOP','true'],
  ['unavailable stop flag','RVA_RECOVERY456_STOP',undefined],
  ['unreadable reader','RVA_RECOVERY456_POLICY_READER',new Error('Synthetic unavailable input')],
  ['changed disposable exercise','RVA_RECOVERY456_DISPOSABLE_RUN',randomUUID()],
]){
  test('proof interruption stays held after restoration of '+name,async t=>{
    const f=setup(t);
    f.publish(1);f.state.enabled=true;
    const resume=await f.pauseSecondRead();
    f.changes.set(key,value);
    const deniedWhilePaused=await f.request();
    f.changes.clear();
    const pending=await resume();
    assert.deepEqual(deniedWhilePaused,denied);
    assert.deepEqual(pending,denied);
    assert.deepEqual(await f.request(),denied);
    assert.equal(f.calls.length,2);
  });
}

test('proof final reader drift closes the worker even after the original reader returns',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  const resume=await f.pauseSecondRead();
  f.changes.set('RVA_RECOVERY456_POLICY_READER','different.reader.synthetic');
  assert.deepEqual(await resume(),denied);
  f.changes.clear();
  assert.deepEqual(await f.request(),denied);
  assert.equal(f.calls.length,2);
});

test('proof a rejected decision cannot hide a simultaneous local stop',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  const resume=await f.pauseSecondRead();
  f.changes.set('RVA_RECOVERY456_STOP','true');
  f.status=403;
  assert.deepEqual(await resume(),denied);
  f.status=200;
  f.changes.clear();
  assert.deepEqual(await f.request(),denied);
  assert.equal(f.calls.length,2);
});

test('proof a transport error cannot hide a missing public project input',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  f.adjust=v=>{
    f.changes.set('RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY',undefined);
    throw Error('Synthetic reader unavailable');
  };
  assert.deepEqual(await f.request(),denied);
  f.adjust=v=>v;
  f.changes.clear();
  assert.deepEqual(await f.request(),denied);
  assert.equal(f.calls.length,1);
});

test('proof project input drift blocks a concurrent request and its older pending grant',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  const resume=await f.pauseSecondRead();
  f.changes.set('RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY','other-project');
  const concurrent=await f.request();
  f.changes.clear();
  const pending=await resume();
  assert.deepEqual(concurrent,denied);
  assert.deepEqual(pending,denied);
  assert.equal(f.calls.length,2);
});

test('proof clock rollback between matching reads cannot complete a grant',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  const resume=await f.pauseSecondRead();
  f.advance(-1);
  assert.deepEqual(await resume(),denied);
  assert.equal(f.calls.length,2);
});

test('proof a decision already observed at expiry cannot reopen on a clock rollback',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  f.advance(589000);
  assert.deepEqual(await f.request(),denied);
  f.advance(-1);
  assert.deepEqual(await f.request(),denied);
});

test('proof expired rotation still prevents a fresh nonce from restoring the earlier grant',async t=>{
  const f=setup(t);
  let old;
  f.publish(1);f.state.enabled=true;
  f.adjust=v=>{old??=v;return v;};
  assert.equal((await f.request()).status,200);
  f.publish(2,{allow:{proof:f.utc(2000)}});
  f.advance(1000);
  assert.deepEqual(await f.request(),denied);
  f.adjust=v=>({...old,nonce:v.nonce});
  assert.deepEqual(await f.request(),denied);
  assert.equal(f.calls.length,4);
});

test('proof in-flight decisions cannot fall back behind a newer expired revision',async t=>{
  const f=setup(t);
  let old;
  f.publish(1);f.state.enabled=true;
  f.adjust=v=>{old??=v;return v;};
  const resume=await f.pauseSecondRead();
  f.publish(2,{allow:{proof:f.utc(2000)}});
  f.advance(1000);
  const expired=await f.request();
  f.adjust=v=>({...old,nonce:v.nonce});
  const pending=await resume();
  assert.deepEqual(expired,denied);
  assert.deepEqual(pending,denied);
  assert.equal(f.calls.length,3);
});

test('proof the decision revision cannot be rounded to a valid revision on either read',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  for(const step of [1,2]){
    const start=f.calls.length;
    f.serialize=(json,n)=>n===start+step?json.replace('"revision":1','"revision":1.00000000000000001'):json;
    assert.deepEqual(await f.request(),denied);
    assert.equal(f.calls.length,start+step);
  }
});

test('proof a matching digest cannot legitimize a rounded PR number inside a binding',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  f.adjust=v=>{
    const policy=v.policy.replace('"pr":456','"pr":456.000000000000001');
    return {...v,policy,policy_digest:digest(policy)};
  };
  assert.deepEqual(await f.request(),denied);
  assert.equal(f.calls.length,1);
});

test('proof an incomplete or ambiguously encoded reader response denies on either read',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  for(const patch of [{'content-range':'bytes 0-9/500'},{'content-encoding':'unknown'},
    {'transfer-encoding':'chunked, chunked'}]){
    for(const step of [1,2]){
      const start=f.calls.length;
      f.headers=n=>n===start+step?patch:{};
      assert.deepEqual(await f.request(),denied);
      assert.equal(f.calls.length,start+step);
    }
  }
});

for(const [fault,value] of [
  ['missing',undefined],['mismatched','https://wrong.invalid'],['unreadable',new Error('Synthetic unavailable target')],
]){
  test('proof the project check interrupts a pending read when the TEST target is '+fault,async t=>{
    const f=setup(t);
    f.publish(1);f.state.enabled=true;
    const resume=await f.pauseSecondRead();
    f.changes.set('RVA_BILLING_PREVIEW_SUPABASE_URL',value);
    const other=await f.request();
    f.changes.clear();
    const pending=await resume();
    assert.equal(other.status,503);
    assert.deepEqual(pending,denied);
    assert.deepEqual(await f.request(),denied);
    assert.equal(f.calls.length,2);
  });
}

for(const outcome of ['success','rejection','exception']){
  test('proof an operator change at reader '+outcome+' holds the worker after restoration',async t=>{
    const f=setup(t);
    f.publish(1);f.state.enabled=true;
    f.adjust=(v,n)=>{
      if(n===2){
        f.changes.set('RVA_RECOVERY456_PROOF_DIGEST',digest('different synthetic operator'));
        if(outcome==='exception') throw Error('Synthetic interrupted read');
        if(outcome==='rejection') f.status=403;
      }
      return v;
    };
    assert.deepEqual(await f.request(),denied);
    f.changes.clear();
    f.status=200;
    f.adjust=v=>v;
    assert.deepEqual(await f.request(),denied);
    assert.equal(f.calls.length,2);
  });
}

test('proof a rejected caller cannot interrupt another request or trigger its own read',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  const resume=await f.pauseSecondRead();
  const other=await f.request(undefined,randomBytes(32).toString('hex'));
  const result=await resume();
  assert.deepEqual(other,denied);
  assert.equal(result.status,200);
  assert.equal(f.calls.length,2);
});

test('proof the worker records both grant checks at their own evaluation times',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  const resume=await f.pauseSecondRead();
  f.advance(27);
  const result=await resume();
  assert.equal(result.status,200);
  assert.deepEqual(result.body.reads.map(read=>read.observed_at),[f.utc(1000),f.utc(1027)]);
});

// The reader matched this request and reported a stop. A damaged receipt
// cannot prove the stop, but it must still prevent a competing stale grant.
for(const [fault,patch] of [
  ['missing stop time',{stopped_at:undefined}],
  ['omitted commit field',{committed_at:undefined}],
  ['invalid observation time',{observed_at:'invalid'}],
  ['reversed commit time',{committed_at:'1999-12-31T23:59:59.000Z'}],
  ['missing policy digest',{policy_digest:undefined}],
  ['missing revision',{revision:undefined}],
  ['contradictory enable flag',{enabled:true}],
  ['extra payload',{policy:'unexpected'}],
]){
  test('proof a correlated stop with '+fault+' blocks pending and later grants',async t=>{
    const f=setup(t);
    let prior;
    f.publish(1);f.state.enabled=true;f.publish(2);
    f.adjust=v=>{prior??=v;return v;};
    const resume=await f.pauseSecondRead();
    f.stageStop();f.commitStop();
    f.adjust=v=>({...v,...patch});
    const damaged=await f.request();
    f.adjust=v=>({...prior,nonce:v.nonce});
    const pending=await resume();
    assert.deepEqual(damaged,denied);
    assert.deepEqual(pending,denied);
    assert.deepEqual(await f.request(),denied);
    // A fresh, complete terminal observation can still report a denial.
    f.adjust=v=>v;
    const receipt=await f.request();
    assert.equal(receipt.status,403);
    assert.equal(receipt.body.reads[0].revision,3);
    assert.equal(f.calls.length,5);
  });
}

test('proof a stop predating the latest observed grant is denied without evidence',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  assert.equal((await f.request()).status,200);
  f.stageStop();f.commitStop();
  f.adjust=v=>({...v,stopped_at:f.utc(999)});
  assert.deepEqual(await f.request(),denied);
});

test('proof repeated stop observations cannot move backwards on a warm worker',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  f.stageStop();f.commitStop();
  const first=await f.request();
  assert.equal(first.body.reads[0].observed_at,f.utc(1002));
  f.adjust=v=>({...v,observed_at:f.utc(1001)});
  assert.deepEqual(await f.request(),denied);
  f.adjust=v=>v;
  assert.equal((await f.request()).body.reads[0].observed_at,f.utc(1004));
});

test('proof terminal times must use the authority four-digit UTC year format',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  f.stageStop();f.commitStop();
  const time='+010000-01-01T00:00:00.000Z';
  f.adjust=v=>({...v,stopped_at:time,committed_at:time,observed_at:time});
  assert.deepEqual(await f.request(),denied);
});

test('proof a stop from a different operation or nonce denies only the unrelated read',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  for(const other of [{op:'status'},{nonce:randomUUID()}]){
    const resume=await f.pauseSecondRead();
    f.adjust=v=>({nonce:v.nonce,op:v.op,enabled:false,stopped:true,revision:2,
      policy_digest:v.policy_digest,stopped_at:f.utc(1000),committed_at:f.utc(1001),
      observed_at:f.utc(1002),...other});
    const unrelated=await f.request();
    f.adjust=v=>v;
    const pending=await resume();
    assert.deepEqual(unrelated,denied);
    assert.equal(pending.status,200);
  }
  assert.equal(f.calls.length,6);
});

// Malformed numbers invalidate the receipt. The explicit stop flag and
// its operation and nonce can still be unique and match this reader call.
for(const [kind,token] of [
  ['zero','0'],['negative','-1'],['fractional','2.5'],['rounded','3.0000000000000001'],
  ['exponential','3e0'],['unsafe','9007199254740992'],['overflowing','1e999'],
]){
  test('proof a matched stop holds pending and later grants when the revision is '+kind,async t=>{
    const f=setup(t);
    f.publish(1);f.state.enabled=true;f.publish(2);
    let prior;
    f.adjust=v=>{prior??=v;return v;};
    const resume=await f.pauseSecondRead();
    f.stageStop();f.commitStop();
    f.serialize=raw=>raw.replace('"revision":3','"revision":'+token);
    const damaged=await f.request();
    f.serialize=undefined;
    f.adjust=v=>({...prior,nonce:v.nonce});
    const pending=await resume();
    assert.deepEqual(damaged,denied);
    assert.deepEqual(pending,denied);
    assert.deepEqual(await f.request(),denied);
    f.adjust=v=>v;
    const later=await f.request();
    assert.equal(later.status,403);
    assert.equal(later.body.reads[0].revision,3);
    assert.equal(f.calls.length,5);
  });
}

test('proof a malformed number in a stop from another reader call cannot interrupt a pending grant',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  for(const patch of [{nonce:randomUUID()},{op:'status'}]){
    const resume=await f.pauseSecondRead();
    f.adjust=v=>({...v,...patch,stopped:true,enabled:false,revision:0});
    const other=await f.request();
    f.adjust=v=>v;
    const pending=await resume();
    assert.deepEqual(other,denied);
    assert.equal(pending.status,200);
  }
  assert.equal(f.calls.length,6);
});

test('proof disconnected handler observations correlate as eight independent byte records',async t=>{
  const {transcript:{commit,...stages},review}=await trace(t);
  const encode=value=>Buffer.from(JSON.stringify(value));
  const responses=Object.fromEntries(Object.entries(stages).map(([name,result])=>[name,encode(result)]));
  assert.equal(verifyProofRecords(responses,encode(commit),encode(review)),true);
  const damaged=encode({...commit,committed_at:null});
  assert.equal(verifyProofRecords(responses,damaged,encode(review)),false);
});

// The reader can signal an unambiguous stop in a damaged envelope. Only a
// complete receipt can be reported. A stale grant cannot outlive that signal.
for(const [kind,mutate] of [
  ['leading byte order mark',s=>'\ufeff'+s],
  ['deeply nested unexpected data',s=>s.slice(0,-1)+',"extra":'+'['.repeat(6000)+'null'+']'.repeat(6000)+'}'],
]){
  test('proof a matching stop with '+kind+' blocks outstanding grants without yielding evidence',async t=>{
    const f=setup(t);
    f.publish(1);f.state.enabled=true;f.publish(2);
    let previous;
    f.adjust=v=>{previous??=v;return v;};
    const resume=await f.pauseSecondRead();
    f.stageStop();f.commitStop();
    f.serialize=mutate;
    const damaged=await f.request();
    f.serialize=undefined;
    f.adjust=v=>({...previous,nonce:v.nonce});
    const pending=await resume();
    const later=await f.request();
    assert.deepEqual([damaged,pending,later],[denied,denied,denied]);
    f.adjust=v=>v;
    const confirmation=await f.request();
    assert.equal(confirmation.status,403);
    assert.equal(confirmation.body.reads[0].revision,3);
  });
}

test('proof marked JSON cannot grant on either read even with an otherwise exact decision',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  for(const step of [1,2]){
    const start=f.calls.length;
    f.serialize=(s,n)=>n===start+step?'\ufeff'+s:s;
    assert.deepEqual(await f.request(),denied);
    assert.equal(f.calls.length,start+step);
  }
});

test('proof conflicting single decision range metadata denies on both reads',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  for(const change of [{'content-range':'0-0/2'},{'content-range':'0-0/*, bytes 0-1/2'},
    {'content-range':'1-1/2'},{'content-range':'0-0/*','range-unit':'bytes'}]){
    for(const step of [1,2]){
      const start=f.calls.length;
      f.headers=n=>n===start+step?change:{};
      assert.deepEqual(await f.request(),denied);
      assert.equal(f.calls.length,start+step);
    }
  }
});

test('proof a malformed response unrelated to the paused request does not latch a stop',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  const resume=await f.pauseSecondRead();
  f.adjust=v=>({...v,nonce:randomUUID(),stopped:true,revision:0});
  f.serialize=s=>'\ufeff'+s;
  const other=await f.request();
  f.serialize=undefined;
  f.adjust=v=>v;
  const pending=await resume();
  assert.deepEqual(other,denied);
  assert.equal(pending.status,200);
});

test('proof a disconnected rotation and stop match their own build exactly once in supplied history',async t=>{
  const {transcript:{commit,...stages},review,build}=await trace(t);
  const encode=o=>Buffer.from(JSON.stringify(o));
  const responses=Object.fromEntries(Object.entries(stages).map(([k,v])=>[k,encode(v)]));
  const prior=syntheticHistory();
  const before=fixtureSeal(fixtureRegister(review,prior));
  const checkpoint=fixtureRegister(review,prior.slice(0,-1));
  checkpoint.through=new Date(Date.parse(checkpoint.through)-1000).toISOString();
  const saved=fixtureSeal(checkpoint);
  const pin=fixturePin(encode(build),encode(review),prior,[],before[1],saved[1]);
  const source=fixtureSeal(fixtureSource(build,review,prior));
  const matches=history=>verifyProofUse(responses,encode(commit),encode(review),encode(build),history,pin,...source,...before,...saved);
  assert.equal(matches(prior),true);
  assert.equal(matches([...prior,encode(build)]),false);
  responses.cold=responses.warm;
  assert.equal(matches(prior),false);
});

for(const [name,flag] of [['active','true'],['absent',undefined],['invalid','FALSE'],
  ['unreadable',new Error('Synthetic stop unavailable')]]){
  for(const [kind,caller,body] of [['rejected caller','bad','{}'],['truncated body',undefined,'{']]){
    test('proof a trusted '+name+' local stop interrupts a pending read even with a '+kind,async t=>{
      const f=setup(t);
      f.publish(1);f.state.enabled=true;
      const resume=await f.pauseSecondRead();
      f.changes.set('RVA_RECOVERY456_STOP',flag);
      const other=await f.request(undefined,caller,body);
      f.changes.clear();
      const pending=await resume();
      assert.ok(other.status>=400);
      assert.deepEqual(pending,denied);
      assert.deepEqual(await f.request(),denied);
      assert.equal(f.calls.length,2);
    });
  }
}

test('proof interruption is observed after consuming an invalid request stream',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  const resume=await f.pauseSecondRead();
  const input={async *[Symbol.asyncIterator](){
    f.changes.set('RVA_RECOVERY456_STOP','true');
    yield Buffer.from('{');
  }};
  const other=await f.request(undefined,undefined,input);
  f.changes.clear();
  assert.deepEqual(await resume(),denied);
  assert.ok(other.status>=400);
  assert.deepEqual(await f.request(),denied);
  assert.equal(f.calls.length,2);
});

test('proof invalid input alone cannot permanently interrupt another proof',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  const resume=await f.pauseSecondRead();
  assert.equal((await f.request(undefined,undefined,'{')).status,400);
  assert.equal((await resume()).status,200);
  assert.equal(f.calls.length,2);
});

for(const [name,change] of [
  ['cache hit despite age zero',{age:'0','cf-cache-status':'HIT'}],
  ['merged cache outcomes',{'x-cache':'MISS, HIT'}],
  ['stale revalidation',{'cf-cache-status':'UPDATING'}],
  ['stale warning',{warning:'110 edge "Response is stale"'}],
  ['ambiguous status',{'cache-status':'edge; fwd=uri-miss, prior; hit'}],
  ['unknown cache outcome',{'cf-cache-status':''}],
  ['trailing metadata',{trailer:'Age'}],
  ['invalid media whitespace',{'content-type':'application/json;\u00a0charset=utf-8'}],
]){
  test('proof a reader reporting '+name+' cannot grant on either read',async t=>{
    const f=setup(t);
    f.publish(1);f.state.enabled=true;
    for(const step of [1,2]){
      const start=f.calls.length;
      f.headers=n=>n===start+step?change:{};
      assert.deepEqual(await f.request(),denied);
      assert.equal(f.calls.length,start+step);
    }
  });
}

// Only the already bound worker should react to changes in trusted inputs.
// Invalid callers never start a reader request or establish a new binding.
for(const [name,key,value] of [
  ['a missing reader','RVA_RECOVERY456_POLICY_READER',undefined],
  ['an unreadable reader','RVA_RECOVERY456_POLICY_READER',new Error('Reader unavailable')],
  ['a changed reader','RVA_RECOVERY456_POLICY_READER','other.reader.synthetic'],
  ['a changed public input','RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY','new-project'],
  ['a collapsed role pair','RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY',offlineReader],
  ['a missing public input','RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY',undefined],
  ['a different exercise','RVA_RECOVERY456_DISPOSABLE_RUN',randomUUID()],
  ['a lost sandbox binding','RVA_PAYMENTS_MODE','unavailable'],
  ['a removed origin','RVA_PAYMENTS_PREVIEW_ORIGINS',''],
]){
  for(const [kind,caller,input] of [['rejected caller','bad','{}'],['broken body',undefined,'{']]){
    test('proof a bound worker retains '+name+' interruption across a '+kind,async t=>{
      const f=setup(t);
      f.publish(1);f.state.enabled=true;
      const resume=await f.pauseSecondRead();
      f.changes.set(key,value);
      const other=await f.request(undefined,caller,input);
      f.changes.clear();
      const pending=await resume();
      assert.ok(other.status>=400);
      assert.deepEqual(pending,denied);
      assert.deepEqual(await f.request(),denied);
      assert.equal(f.calls.length,2);
    });
  }
}

for(const fault of ['truncated','exception']){
  test('proof reader loss during input stream '+fault+' failure holds prior decisions',async t=>{
    const f=setup(t);
    f.publish(1);f.state.enabled=true;
    const resume=await f.pauseSecondRead();
    const input={async *[Symbol.asyncIterator](){
      f.changes.set('RVA_RECOVERY456_POLICY_READER',undefined);
      if(fault==='exception') throw new Error('Synthetic input unavailable');
      yield Buffer.from('{');
    }};
    const other=await f.request(undefined,undefined,input);
    f.changes.clear();
    const pending=await resume();
    assert.ok(other.status>=400);
    assert.deepEqual(pending,denied);
    assert.deepEqual(await f.request(),denied);
    assert.equal(f.calls.length,2);
  });
}

for(const [section,key,drift] of [
  ['site','id',randomUUID()],['deploy','published',true],
  ['deploy','context','branch-deploy'],['deploy','id','c'.repeat(24)],
]){
  test('proof a trusted '+section+' '+key+' mismatch at reader completion retires that worker',async t=>{
    const f=setup(t);
    f.publish(1);f.state.enabled=true;
    const resume=await f.pauseSecondRead(),saved=f.context[section][key];
    f.context[section][key]=drift;
    const held=await resume();
    f.context[section][key]=saved;
    assert.deepEqual(held,denied);
    assert.deepEqual(await f.request(),denied);
    assert.equal(f.calls.length,2);
    assert.equal((await f.request(f.create())).status,200);
    assert.equal(f.calls.length,4);
  });
}

test('proof a rejected first caller cannot enroll a different reader or disable a fresh worker',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  f.changes.set('RVA_RECOVERY456_POLICY_READER','different.reader.synthetic');
  assert.deepEqual(await f.request(undefined,'bad'),denied);
  assert.equal(f.calls.length,0);
  f.changes.clear();
  assert.equal((await f.request()).status,200);
  assert.equal(f.calls.length,2);
});

test('proof a rejected caller on a bound worker never acquires the decision transport',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  assert.equal((await f.request()).status,200);
  assert.deepEqual(await f.request(undefined,'bad'),denied);
  assert.equal(f.calls.length,2);
  assert.equal((await f.request()).status,200);
  assert.equal(f.calls.length,4);
});

for(const [kind,headers] of [['origin',{origin:alias}],['media type',{'Content-Type':'text/plain'}]]){
  test('proof a bound worker checks reader continuity on rejected '+kind,async t=>{
    const f=setup(t);
    f.publish(1);f.state.enabled=true;
    const resume=await f.pauseSecondRead();
    f.changes.set('RVA_RECOVERY456_POLICY_READER',undefined);
    const other=await f.request(undefined,undefined,'{}',headers);
    f.changes.clear();
    const pending=await resume();
    assert.equal(other.status,403);
    assert.deepEqual(pending,denied);
    assert.deepEqual(await f.request(),denied);
    assert.equal(f.calls.length,2);
  });
}

for(const [section,key,drift] of [
  ['site','id',randomUUID()],['deploy','published',true],['deploy','context','branch-deploy'],
]){
  test('proof a bound worker retains a trusted '+section+' '+key+' change across a route rejection',async t=>{
    const f=setup(t);
    f.publish(1);f.state.enabled=true;
    const resume=await f.pauseSecondRead(),saved=f.context[section][key];
    f.context[section][key]=drift;
    const other=await f.request();
    f.context[section][key]=saved;
    const pending=await resume();
    assert.ok(other.status>=400);
    assert.deepEqual(pending,denied);
    assert.deepEqual(await f.request(),denied);
    assert.equal(f.calls.length,2);
  });
}

test('proof rejected headers alone leave a pending decision and its bound worker intact',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  const resume=await f.pauseSecondRead();
  const other=await f.request(undefined,undefined,'{}',{origin:alias});
  const pending=await resume();
  assert.equal(other.status,403);
  assert.equal(pending.status,200);
  assert.equal((await f.request()).status,200);
  assert.equal(f.calls.length,4);
});

// A disposable handler is shared by all recovery paths. No other path
// may start a transport, register a reader or obscure a trusted stop.
for(const [label,route] of [
  ['readiness','ready'],['unknown route','unknown'],['scheduled route','tick'],
  ['member route','status'],['empty route',''],
]){
  for(const [name,key,value] of [
    ['a local stop','RVA_RECOVERY456_STOP','true'],
    ['a changed reader','RVA_RECOVERY456_POLICY_READER','different.reader.synthetic'],
    ['lost project access','RVA_BILLING_PREVIEW_SUPABASE_URL',undefined],
    ['a replaced exercise','RVA_RECOVERY456_DISPOSABLE_RUN',randomUUID()],
  ]){
    test('proof shared worker retains '+name+' observed on the '+label,async t=>{
      const f=setup(t);
      f.publish(1);f.state.enabled=true;
      const resume=await f.pauseSecondRead();
      f.changes.set(key,value);
      const rejected=await f.request(undefined,'bad','{}',{},route);
      f.changes.clear();
      const pending=await resume();
      assert.ok(rejected.status>=400);
      assert.deepEqual(pending,denied);
      assert.deepEqual(await f.request(),denied);
      assert.equal(f.calls.length,2);
    });
  }
}

test('proof shared worker with healthy inputs retains its pending grant across unrelated requests',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  const resume=await f.pauseSecondRead();
  for(const route of ['ready','tick','status','other','proof/']){
    const rejected=await f.request(undefined,'bad','{}',{},route);
    assert.ok(rejected.status>=400);
  }
  assert.equal((await resume()).status,200);
  assert.equal(f.calls.length,2);
});

test('proof shared worker denies unrelated routes before parsing their bodies',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  assert.equal((await f.request()).status,200);
  let consumed=0;
  const handler=f.create();
  assert.equal((await f.request(handler)).status,200);
  for(const route of ['tick','deliver','identity','status','ready']){
    const req=new Request(alias+'/api/recovery/'+route,{method:'POST',body:'{}',
      headers:{'Content-Type':'application/json',...(['status','ready'].includes(route)?{origin:alias}:{})}});
    Object.defineProperty(req,'text',{value:async()=>{consumed++;return '{}';}});
    assert.ok((await handler(req,f.context,f.env)).status>=400);
  }
  assert.equal(consumed,0);
  assert.equal(f.calls.length,4);
});

// The transport and clock are synthetic. A setting can be unavailable
// only while the decision headers or one fragment are being processed.
// Restoring it before the next fragment must not erase that observation.
for(const [name,key,value] of [
  ['local stop','RVA_RECOVERY456_STOP','true'],
  ['missing reader','RVA_RECOVERY456_POLICY_READER',undefined],
  ['reader change','RVA_RECOVERY456_POLICY_READER','other.reader.synthetic'],
  ['unreadable reader','RVA_RECOVERY456_POLICY_READER',new Error('Offline interruption')],
  ['project change','RVA_BILLING_PREVIEW_SUPABASE_URL','https://other.invalid'],
  ['public input change','RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY','other-project'],
  ['exercise change','RVA_RECOVERY456_DISPOSABLE_RUN',randomUUID()],
  ['operator setting change','RVA_RECOVERY456_PROOF_DIGEST','f'.repeat(64)],
]){
  for(const phase of ['headers','body']){
    for(const step of [1,2]){
      test('proof streamed decision holds '+name+' during '+phase+' on read '+step,async t=>{
        const f=setup(t);
        f.publish(1);f.state.enabled=true;
        let consumed=false;
        f.fragments=(bytes,n)=>{
          if(n!==step) return [bytes];
          if(phase==='headers') f.changes.set(key,value);
          return {async *[Symbol.asyncIterator](){
            try {
              if(phase==='headers') f.changes.clear();
              yield bytes.subarray(0,1);
              if(phase==='body') f.changes.set(key,value);
              yield bytes.subarray(1,10);
              f.changes.clear();
              consumed=true;
              yield bytes.subarray(10);
            } finally {f.changes.clear();}
          }};
        };
        const result=await f.request();
        f.changes.clear();
        f.fragments=undefined;
        assert.deepEqual(result,denied);
        assert.equal(consumed,false);
        assert.deepEqual(await f.request(),denied);
        assert.equal(f.calls.length,step);
      });
    }
  }
}

test('proof streamed decision interruption also holds a different pending grant on this worker',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  const resume=await f.pauseSecondRead();
  f.fragments=bytes=>({async *[Symbol.asyncIterator](){
    try {
      f.changes.set('RVA_RECOVERY456_STOP','true');
      yield bytes.subarray(0,1);
    } finally {f.changes.clear();}
    yield bytes.subarray(1);
  }});
  const other=await f.request();
  f.fragments=undefined;
  const first=await resume();
  assert.deepEqual(first,denied);
  assert.deepEqual(other,denied);
  assert.equal(f.calls.length,3);
});

for(const step of [1,2]){
  test('proof streamed decision uses bytes as received on read '+step,async t=>{
    const f=setup(t);
    f.publish(1);f.state.enabled=true;
    f.fragments=(bytes,n)=>({async *[Symbol.asyncIterator](){
      const first=Buffer.from(bytes.subarray(0,1));
      if(n===step) first[0]=33;
      yield first;
      first[0]=bytes[0]; // Reuse after consumption cannot repair a bad prefix.
      yield bytes.subarray(1);
    }});
    assert.deepEqual(await f.request(),denied);
    assert.equal(f.calls.length,step);
  });
}

test('proof streamed decision preserves a healthy reader across split replies and terminal evidence',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  f.fragments=bytes=>[bytes.subarray(0,1),bytes.subarray(1,27),bytes.subarray(27)];
  assert.equal((await f.request()).status,200);
  f.publish(2);
  assert.equal((await f.request()).status,200);
  f.stageStop();f.commitStop();
  const stopped=await f.request();
  assert.equal(stopped.status,403);
  assert.equal(stopped.body.reads[0].revision,3);
  assert.equal(f.calls.length,5);
});

test('proof streamed decision fixtures restore the original clock for subsequent suites',()=>{
  assert.equal(Date.now,clockAtImport);
});

// Give the handler one fragment at a time. A prefetched second fragment
// would clear the synthetic interruption before the handler could see it.
function splitRequest(onSplit,restore,closing='}'){
  const parts=['{',' ',closing];
  return new ReadableStream({
    pull(controller){
      if(parts.length===2) onSplit();
      if(parts.length===1) restore();
      if(parts.length) controller.enqueue(Buffer.from(parts.shift()));
      else controller.close();
    },
    cancel:restore,
  },{highWaterMark:0});
}

for(const [label,key,changed] of [
  ['stop','RVA_RECOVERY456_STOP','true'],
  ['unknown stop','RVA_RECOVERY456_STOP',undefined],
  ['missing reader','RVA_RECOVERY456_POLICY_READER',undefined],
  ['unavailable reader','RVA_RECOVERY456_POLICY_READER',new Error('Reader unavailable')],
  ['different reader','RVA_RECOVERY456_POLICY_READER','other.reader.synthetic'],
  ['public role change','RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY','changed'],
  ['collapsed roles','RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY',offlineReader],
  ['project change','RVA_BILLING_PREVIEW_SUPABASE_URL','https://other.invalid'],
  ['mode change','RVA_PAYMENTS_MODE','unknown'],
  ['removed origin','RVA_PAYMENTS_PREVIEW_ORIGINS',''],
  ['operator change','RVA_RECOVERY456_PROOF_DIGEST','f'.repeat(64)],
  ['exercise change','RVA_RECOVERY456_DISPOSABLE_RUN',randomUUID()],
]){
  for(const [kind,caller,end] of [['valid',undefined,'}'],['rejected','bad','}'],['malformed',undefined,'x']]){
    test('proof split request holds an observed '+label+' during a '+kind+' request',async t=>{
      const f=setup(t);
      f.publish(1);f.state.enabled=true;
      const resume=await f.pauseSecondRead();
      const body=splitRequest(()=>f.changes.set(key,changed),()=>f.changes.delete(key),end);
      const other=await f.request(undefined,caller,body);
      f.changes.clear();
      const pending=await resume();
      assert.deepEqual(pending,denied);
      assert.deepEqual(other,denied);
      assert.deepEqual(await f.request(),denied);
      assert.equal(f.calls.length,2);
    });
  }
}

for(const [section,key,value] of [
  ['site','id',randomUUID()],['deploy','id','c'.repeat(24)],
  ['deploy','context','branch-deploy'],['deploy','published',true],
]){
  test('proof split request cannot switch '+section+' '+key+' on a bound worker',async t=>{
    const f=setup(t);
    f.publish(1);f.state.enabled=true;
    assert.equal((await f.request()).status,200);
    const ctx=f.context[section],saved=ctx[key];
    const body=splitRequest(()=>{ctx[key]=value;},()=>{ctx[key]=saved;});
    const changed=await f.request(undefined,undefined,body);
    ctx[key]=saved;
    assert.deepEqual(changed,denied);
    assert.deepEqual(await f.request(),denied);
    assert.equal(f.calls.length,2);
    assert.equal((await f.request(f.create())).status,200);
  });
}

test('proof split request observes a stop before the first reader is enrolled',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  const body=splitRequest(()=>f.changes.set('RVA_RECOVERY456_STOP','true'),()=>f.changes.clear());
  const result=await f.request(undefined,undefined,body);
  f.changes.clear();
  assert.deepEqual(result,denied);
  assert.deepEqual(await f.request(),denied);
  assert.equal(f.calls.length,0);
});

test('proof split request from a rejected first caller never binds a reader',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  const body=splitRequest(()=>f.changes.set('RVA_RECOVERY456_POLICY_READER','other.reader.synthetic'),
    ()=>f.changes.clear());
  assert.deepEqual(await f.request(undefined,'bad',body),denied);
  assert.equal(f.calls.length,0);
  assert.equal((await f.request()).status,200);
});

test('proof split request preserves pending authority when only client input is invalid',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  const resume=await f.pauseSecondRead();
  const body=end=>splitRequest(()=>{},()=>{},end);
  assert.equal((await f.request(undefined,undefined,body('x'))).status,400);
  assert.deepEqual(await f.request(undefined,'bad',body('}')),denied);
  assert.equal((await resume()).status,200);
  assert.equal(f.calls.length,2);
  assert.equal((await f.request(undefined,undefined,body('}'))).status,200);
});

// The handler can receive a rejected request before a route is known.
// Only trusted context or binding drift can interrupt another caller.
for(const [label,key,changed] of [
  ['reader loss','RVA_RECOVERY456_POLICY_READER',undefined],
  ['reader rotation','RVA_RECOVERY456_POLICY_READER','synthetic.changed.reader'],
  ['public input loss','RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY',undefined],
  ['operator loss','RVA_RECOVERY456_PROOF_DIGEST',undefined],
  ['a local stop','RVA_RECOVERY456_STOP','true'],
  ['exercise drift','RVA_RECOVERY456_DISPOSABLE_RUN',randomUUID()],
  ['project drift','RVA_BILLING_PREVIEW_SUPABASE_URL','https://wrong.invalid'],
  ['an unavailable setting','RVA_PAYMENTS_MODE',new Error('unavailable')],
]){
  test('proof reader entry retains '+label+' before route parsing',async t=>{
    const f=setup(t);
    f.publish(1);f.state.enabled=true;
    const resume=await f.pauseSecondRead();
    f.changes.set(key,changed);
    const rejected=await f.warm({url:'invalid'},f.context,f.env);
    f.changes.clear();
    assert.deepEqual(await resume(),denied);
    assert.ok(rejected.status>=400);
    assert.deepEqual(await f.request(),denied);
    assert.equal(f.calls.length,2);
  });
}

for(const route of ['proof','ready']){
  test('proof reader entry retains unavailable deployment metadata on '+route,async t=>{
    const f=setup(t);
    f.publish(1);f.state.enabled=true;
    const resume=await f.pauseSecondRead();
    const req=new Request(alias+'/api/recovery/'+route,{method:'POST'});
    const failed=await f.warm(req,{site:f.context.site,get deploy(){throw Error('unavailable');}},f.env);
    assert.deepEqual(await resume(),denied);
    assert.ok(failed.status>=400);
    assert.deepEqual(await f.request(),denied);
    assert.equal(f.calls.length,2);
  });
}

test('proof reader entry rejects an invalid route alone without poisoning the reader',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  const resume=await f.pauseSecondRead();
  assert.ok((await f.warm({url:'invalid'},f.context,f.env)).status>=400);
  assert.equal((await resume()).status,200);
  assert.equal(f.calls.length,2);
});

for(const [label,delta] of [['exact expiry',589000],['late delivery',589001],
  ['clock rollback',-1],['fractional clock',0.25],['unavailable clock',NaN]]){
  test('proof final reader grant denies '+label+' after the second observation',async t=>{
    const f=setup(t);
    f.publish(1);f.state.enabled=true;
    const initial=f.clock.read();
    let ticks=0;
    f.clock.read=()=>initial+(++ticks<=2?0:delta);
    assert.deepEqual(await f.request(),denied);
    assert.equal(f.calls.length,2);
    f.clock.read=()=>initial;
    assert.deepEqual(await f.request(),denied);
  });
}

test('proof final reader grant retains the latest delivery time as a clock floor',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  const initial=f.clock.read();
  let ticks=0;
  f.clock.read=()=>initial+(++ticks<=2?0:1);
  assert.equal((await f.request()).status,200);
  f.clock.read=()=>initial;
  assert.deepEqual(await f.request(),denied);
});

for(const [key,value] of [['id','c'.repeat(24)],['context','branch-deploy'],['published',true],['id',Error('unavailable')]]){
  const label=value instanceof Error?'unavailable ID':key;
  test('proof reader entry remembers transient deployment '+label+' loss',async t=>{
    const f=setup(t);
    f.publish(1);f.state.enabled=true;
    const resume=await f.pauseSecondRead();
    const deploy={...f.context.deploy};
    let first=true;
    Object.defineProperty(deploy,key,{get(){
      if(!first) return f.context.deploy[key];
      first=false;
      if(value instanceof Error) throw value;
      return value;
    }});
    const req=new Request(alias+'/api/recovery/proof',{method:'POST'});
    const result=await f.warm(req,{...f.context,deploy},f.env);
    assert.ok(result.status>=400);
    assert.deepEqual(await resume(),denied);
    assert.deepEqual(await f.request(),denied);
    assert.equal(f.calls.length,2);
  });
}

// Simulate elapsed time without sleeping, firing a real timeout or moving
// the policy wall clock. A delayed timer cannot extend the reader deadline.
for(const read of [1,2]){
  for(const [step,delta] of [['headers',3000],['fragment',3001],['end',3000],
    ['backwards',-1],['unavailable',NaN]]){
    test('proof reader deadline denies '+step+' on read '+read,async t=>{
      const f=setup(t);
      f.publish(1);f.state.enabled=true;
      let tick=100;
      t.mock.method(performance,'now',()=>tick);
      f.fragments=(bytes,n)=>{
        if(n!==read) return [bytes];
        if(step==='headers') tick+=delta;
        return {async *[Symbol.asyncIterator](){
          if(step!=='end' && step!=='headers') tick+=delta;
          yield bytes;
          if(step==='end') tick+=delta;
          else tick=100;
        }};
      };
      assert.deepEqual(await f.request(),denied);
      assert.equal(f.calls.length,read);
      assert.equal(f.calls.at(-1).init.signal.aborted,false);
    });
  }

  test('proof reader deadline rejects time lost across fragments on read '+read,async t=>{
    const f=setup(t);
    f.publish(1);f.state.enabled=true;
    let tick=0;
    t.mock.method(performance,'now',()=>tick);
    f.fragments=(bytes,n)=>({async *[Symbol.asyncIterator](){
      if(n===read) tick+=1500;
      yield bytes.subarray(0,1);
      if(n===read) tick+=1500;
      yield bytes.subarray(1);
    }});
    assert.deepEqual(await f.request(),denied);
    assert.equal(f.calls.length,read);
  });

  test('proof reader deadline refuses a backwards step above its start on read '+read,async t=>{
    const f=setup(t);
    f.publish(1);f.state.enabled=true;
    let tick=0;
    t.mock.method(performance,'now',()=>tick);
    f.fragments=(bytes,n)=>({async *[Symbol.asyncIterator](){
      if(n===read) tick=90;
      yield bytes.subarray(0,1);
      if(n===read) tick=80;
      yield bytes.subarray(1);
    }});
    assert.deepEqual(await f.request(),denied);
    assert.equal(f.calls.length,read);
  });

  for(const [label,first] of [['a published preview',{published:true}],['a different ID',{id:'e'.repeat(24)}]]){
    test('proof reader deployment rejects '+label+' visible only on the first snapshot of read '+read,async t=>{
      const f=setup(t);
      f.publish(1);f.state.enabled=true;
      const clean=f.context.deploy;
      f.fragments=(bytes,n)=>{
        if(n===read){
          let changed=true;
          Object.defineProperty(f.context,'deploy',{configurable:true,get(){
            if(!changed) return clean;
            changed=false;
            return {...clean,...first};
          }});
        }
        return [bytes];
      };
      const result=await f.request();
      Object.defineProperty(f.context,'deploy',{value:clean});
      f.fragments=undefined;
      assert.deepEqual(result,denied);
      assert.deepEqual(await f.request(),denied);
      assert.equal(f.calls.length,read);
    });
  }
}

test('proof reader deadline applies separately to two timely observations',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  let tick=0;
  t.mock.method(performance,'now',()=>tick);
  f.fragments=bytes=>{tick+=2999.5;return [bytes];};
  assert.equal((await f.request()).status,200);
  assert.equal(f.calls.length,2);
});

test('proof reader deadline denies a delayed response without inventing a committed stop',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  let tick=10;
  t.mock.method(performance,'now',()=>tick);
  const resume=await f.pauseSecondRead();
  tick+=3000;
  assert.deepEqual(await resume(),denied);
  assert.equal((await f.request()).status,200);
  assert.equal(f.calls.length,4);
});

test('proof reader deadline cannot hide a simultaneous loss of reader binding',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  let tick=0;
  t.mock.method(performance,'now',()=>tick);
  const resume=await f.pauseSecondRead();
  tick+=3500;
  f.changes.set('RVA_RECOVERY456_POLICY_READER',undefined);
  assert.deepEqual(await resume(),denied);
  f.changes.clear();
  assert.deepEqual(await f.request(),denied);
  assert.equal(f.calls.length,2);
});

// These optional reply fields are consistency checks. They cannot establish
// that a credential is present in a hosted function or attest to its role.
const readerScope={'sb-project-ref':'nqijwrtgnivvkocwqkmh','content-profile':'public'};
for(const read of [1,2]){
  for(const [label,headers] of [
    ['other project',{'sb-project-ref':'another-test-project'}],
    ['ambiguous project',{'sb-project-ref':[readerScope['sb-project-ref'],readerScope['sb-project-ref']].join(', ')}],
    ['empty project',{'sb-project-ref':''}],
    ['other schema',{'content-profile':'private'}],
    ['ambiguous schema',{'content-profile':'public, public'}],
    ['empty schema',{'content-profile':''}],
  ]) test('proof reader scope rejects '+label+' on read '+read,async t=>{
    const f=setup(t);
    f.publish(1);f.state.enabled=true;
    f.headers=n=>n===read?headers:readerScope;
    assert.deepEqual(await f.request(),denied);
    assert.equal(f.calls.length,read);
  });
  for(const field of Object.keys(readerScope)){
    for(const change of ['erase','add','replace']){
      test('proof reader scope cannot '+change+' '+field+' between fragments on read '+read,async t=>{
        const f=setup(t);
        f.publish(1);f.state.enabled=true;
        let headers;
        f.headers=n=>n===read && change==='add'?{}:readerScope;
        f.observeResponse=(res,n)=>{if(n===read) headers=res.headers;};
        f.fragments=(bytes,n)=>({async *[Symbol.asyncIterator](){
          yield bytes.subarray(0,1);
          if(n===read){
            if(change==='erase') headers.delete(field);
            else headers.set(field,change==='add'?readerScope[field]:'conflict');
          }
          yield bytes.subarray(1,2);
          if(n===read){
            if(change==='add') headers.delete(field);
            else headers.set(field,readerScope[field]);
          }
          yield bytes.subarray(2);
        }});
        assert.deepEqual(await f.request(),denied);
        assert.equal(f.calls.length,read);
      });
    }
  }
}

test('proof reader scope accepts an explicitly matching project and public schema',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  f.headers=()=>readerScope;
  assert.equal((await f.request()).status,200);
  assert.equal(f.calls.length,2);
});

test('proof reader scope cannot present a stop receipt from another project',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  f.stageStop();f.commitStop();
  f.headers=()=>({'sb-project-ref':'unrelated'});
  assert.deepEqual(await f.request(),denied);
  assert.equal(f.calls.length,1);
});

// Corroborating headers remain optional. Two reads in the same proof must
// present consistent scope, even across a rotation or a terminal decision.
for(const [label,initial,final] of [
  ['project removed',readerScope,{'content-profile':'public'}],
  ['project added',{'content-profile':'public'},readerScope],
  ['schema removed',readerScope,{'sb-project-ref':readerScope['sb-project-ref']}],
  ['schema added',{'sb-project-ref':readerScope['sb-project-ref']},readerScope],
  ['both removed',readerScope,{}],['both added',{},readerScope],
]){
  test('proof paired reader rejects '+label+' between observations',async t=>{
    const f=setup(t);
    f.publish(1);f.state.enabled=true;
    f.headers=n=>n===1?initial:final;
    assert.deepEqual(await f.request(),denied);
    assert.equal(f.calls.length,2);
    // A failed comparison alone must not fabricate a permanent stop.
    assert.equal((await f.request()).status,200);
  });
}

for(const read of [1,2]){
  for(const [field,changed] of [['url',decisionURL+'?different'],['status',206],['redirected',true]]){
    test('proof paired reader rejects transient '+field+' drift on read '+read,async t=>{
      const f=setup(t);
      f.publish(1);f.state.enabled=true;
      let drift=false;
      f.replyURL=(url,n)=>n===read && drift && field==='url'?changed:url;
      f.observeResponse=(res,n)=>{
        if(n!==read || field==='url') return;
        const original=res[field];
        Object.defineProperty(res,field,{get:()=>drift?changed:original});
      };
      f.fragments=(bytes,n)=>({async *[Symbol.asyncIterator](){
        yield bytes.subarray(0,1);
        if(n===read) drift=true;
        yield bytes.subarray(1,2);
        drift=false;
        yield bytes.subarray(2);
      }});
      assert.deepEqual(await f.request(),denied);
      assert.equal(f.calls.length,read);
    });
  }
}
test('proof paired reader suppresses an inconsistent stop receipt without reviving grants',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  const resume=await f.pauseSecondRead();
  f.headers=()=>readerScope;
  f.stageStop();f.commitStop();
  assert.deepEqual(await resume(),denied);
  // A subsequent independent stop observation is still possible.
  const fresh=await f.request();
  assert.equal(fresh.status,403);
  assert.equal(fresh.body.reads.length,1);
  assert.equal(fresh.body.reads[0].revision,2);
});
test('proof paired reader accepts stable partial scope across each independent request',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  for(const field of Object.keys(readerScope)){
    f.headers=()=>({[field]:readerScope[field]});
    assert.equal((await f.request()).status,200);
  }
  assert.equal(f.calls.length,4);
});

test('proof paired reader retains the revision floor when scope changes during rotation',async t=>{
  const f=setup(t);
  let original;
  f.publish(1);f.state.enabled=true;
  f.adjust=v=>{original??=v;return v;};
  const resume=await f.pauseSecondRead();
  f.publish(2);
  f.headers=()=>readerScope;
  assert.deepEqual(await resume(),denied);
  f.adjust=v=>({...original,nonce:v.nonce});
  assert.deepEqual(await f.request(),denied);
  f.adjust=v=>v;
  assert.equal((await f.request()).status,200);
});

test('proof paired reader preserves a stop across a scope change on the last read',async t=>{
  const f=setup(t);
  let original;
  f.publish(1);f.state.enabled=true;
  f.adjust=v=>{original??=v;return v;};
  const resume=await f.pauseSecondRead();
  f.headers=()=>readerScope;
  f.stageStop();f.commitStop();
  assert.deepEqual(await resume(),denied);
  f.adjust=v=>({...original,nonce:v.nonce});
  assert.deepEqual(await f.request(),denied);
  assert.equal(f.calls.length,3);
});

const rpcPath=decisionURL.slice(base.length);
for(const read of [1,2]){
  for(const [label,value] of [
    ['empty',''],['different RPC',rpcPath+'_other'],['different project','https://other.invalid'+rpcPath],
    ['query',rpcPath+'?select=*'],['fragment',decisionURL+'#result'],
    ['protocol relative','//other.invalid'+rpcPath],['multiple',rpcPath+', '+rpcPath],
  ]){
    test('proof reader declines '+label+' content location on read '+read,async t=>{
      const f=setup(t);
      f.publish(1);f.state.enabled=true;
      f.headers=n=>({'content-location':n===read?value:rpcPath});
      assert.deepEqual(await f.request(),denied);
      assert.equal(f.calls.length,read);
    });
  }
  test('proof reader declines redirect metadata on success at read '+read,async t=>{
    const f=setup(t);
    f.publish(1);f.state.enabled=true;
    f.headers=n=>n===read?{location:decisionURL}:{};
    assert.deepEqual(await f.request(),denied);
    assert.equal(f.calls.length,read);
  });
  test('proof reader requires consistent content location presence at read '+read,async t=>{
    const f=setup(t);
    f.publish(1);f.state.enabled=true;
    f.headers=n=>n===read?{'content-location':decisionURL}:{};
    assert.deepEqual(await f.request(),denied);
    assert.equal(f.calls.length,2);
  });
  test('proof reader checks content location between fragments on read '+read,async t=>{
    const f=setup(t);
    let headers;
    f.publish(1);f.state.enabled=true;
    f.headers=()=>({'content-location':rpcPath});
    f.observeResponse=(res,n)=>{if(n===read) headers=res.headers;};
    f.fragments=(bytes,n)=>({async *[Symbol.asyncIterator](){
      yield bytes.subarray(0,1);
      if(n===read) headers.set('content-location',rpcPath+'/changed');
      yield bytes.subarray(1,2);
      if(n===read) headers.set('content-location',rpcPath);
      yield bytes.subarray(2);
    }});
    assert.deepEqual(await f.request(),denied);
    assert.equal(f.calls.length,read);
  });
}
test('proof reader recognizes the same exact RPC in absolute and origin-relative form',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  f.headers=n=>({...readerScope,'content-location':n===1?rpcPath:decisionURL});
  assert.equal((await f.request()).status,200);
  assert.equal(f.calls.length,2);
});
test('proof reader omits stop evidence when only one response identifies the resource',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  const resume=await f.pauseSecondRead();
  f.headers=()=>({'content-location':rpcPath});
  f.stageStop();f.commitStop();
  assert.deepEqual(await resume(),denied);
  const next=await f.request();
  assert.equal(next.status,403);
  assert.equal(next.body.reads.length,1);
  assert.equal(next.body.reads[0].revision,2);
});

// A response identifier, when supplied, belongs to one individual read.
// It is a consistency check only. Never expose it in the proof receipt.

test('proof reply metadata permits distinct IDs without echoing them',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  f.headers=f.trace;
  const response=await f.request();
  assert.equal(response.status,200);
  assert.ok(!JSON.stringify(response).includes('synthetic-request-'));
  f.headers=()=>({});
  assert.equal((await f.request()).status,200);
});
test('proof reply metadata denies the same ID on two reads even with separate nonces',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  f.headers=()=>f.trace(1);
  assert.deepEqual(await f.request(),denied);
  assert.equal(f.calls.length,2);
  f.headers=f.trace;
  assert.equal((await f.request()).status,200);
});
for(const read of [1,2]){
  for(const [name,patch] of [
    ['omitted',{}],['empty',{'sb-request-id':''}],
    ['merged',{'sb-request-id':'first, second'}],
    ['two tokens',{'sb-request-id':'first second'}],
    ['oversized',{'sb-request-id':'a'.repeat(129)}],
  ]){
    test('proof reply metadata denies '+name+' ID on read '+read,async t=>{
      const f=setup(t);
      f.publish(1);f.state.enabled=true;
      f.headers=n=>n===read?patch:f.trace(n);
      assert.deepEqual(await f.request(),denied);
      assert.equal(f.calls.length,read===1 && name!=='omitted'?1:2);
    });
  }
  for(const [field,value] of [
    ['sb-request-id','different-id'],['age','1'],['x-cache','HIT'],['cf-cache-status','HIT'],
    ['cache-status','edge; hit'],['warning','110 stale'],['content-range','0-0/2'],
    ['range-unit','bytes'],['content-type','text/plain'],['content-encoding','gzip'],
    ['transfer-encoding','chunked'],['content-length','1'],['trailer','age'],
  ]){
    test('proof reply metadata rejects transient '+field+' change on read '+read,async t=>{
      const f=setup(t);
      f.publish(1);f.state.enabled=true;
      f.headers=f.trace;
      let headers;
      f.observeResponse=(res,n)=>{if(n===read) headers=res.headers;};
      f.fragments=(bytes,n)=>({async *[Symbol.asyncIterator](){
        yield bytes.subarray(0,1);
        if(n!==read){yield bytes.subarray(1);return;}
        const initial=headers.get(field);
        headers.set(field,value);
        yield bytes.subarray(1,2);
        if(initial===null) headers.delete(field);
        else headers.set(field,initial);
        yield bytes.subarray(2);
      }});
      assert.deepEqual(await f.request(),denied);
      assert.equal(f.calls.length,read);
    });
  }
}
test('proof reply metadata permits distinct transfer framing across complete reads',async t=>{
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  f.headers=n=>({...f.trace(n),...(n===1?{'transfer-encoding':'chunked'}:{'content-encoding':'identity'})});
  assert.equal((await f.request()).status,200);
});
test('proof reply metadata withholds repeated-ID stop receipt while retaining terminal denial',async t=>{
  const f=setup(t);
  let original;
  f.publish(1);f.state.enabled=true;
  f.adjust=v=>{original??=v;return v;};
  f.headers=()=>f.trace(1);
  const resume=await f.pauseSecondRead();
  f.stageStop();f.commitStop();
  assert.deepEqual(await resume(),denied);
  f.headers=f.trace;
  f.adjust=v=>({...original,nonce:v.nonce});
  assert.deepEqual(await f.request(),denied);
  f.adjust=v=>v;
  const stopped=await f.request();
  assert.equal(stopped.status,403);
  assert.equal(stopped.body.reads.length,1);
  assert.equal(stopped.body.reads[0].revision,2);
});
test('proof reply metadata keeps the rotation floor when response IDs agree incorrectly',async t=>{
  const f=setup(t);
  let original;
  f.publish(1);f.state.enabled=true;
  f.adjust=v=>{original??=v;return v;};
  f.headers=()=>f.trace(2);
  const resume=await f.pauseSecondRead();
  f.publish(2);
  assert.deepEqual(await resume(),denied);
  f.headers=f.trace;
  f.adjust=v=>({...original,nonce:v.nonce});
  assert.deepEqual(await f.request(),denied);
  f.adjust=v=>v;
  assert.equal((await f.request()).status,200);
});

// Synthetic observations are per disposable worker. A valid nonce is
// necessary but cannot contradict an earlier transport observation.
function taggedWorker(t){
  const f=setup(t);
  f.publish(1);f.state.enabled=true;
  f.headers=f.trace;
  return f;
}

for(const earlier of [1,2]){
  for(const later of [3,4,9,10]){
    test('proof retained reader rejects ID '+earlier+' repeated on read '+later,async t=>{
      const f=taggedWorker(t);
      f.headers=n=>f.trace(n===later?earlier:n);
      for(let i=0;i<Math.floor((later-1)/2);i++) assert.equal((await f.request()).status,200);
      assert.deepEqual(await f.request(),denied);
      assert.equal(f.calls.length,later);
      assert.equal((await f.request()).status,200);
    });
  }
}

test('proof retained reader rejects the previous pair in reverse order',async t=>{
  const f=taggedWorker(t);
  f.headers=n=>f.trace(n>2?5-n:n);
  assert.equal((await f.request()).status,200);
  assert.deepEqual(await f.request(),denied);
});
test('proof retained reader distinguishes opaque case-sensitive transport identifiers',async t=>{
  const f=taggedWorker(t);
  f.headers=n=>f.trace(['A','a','b','B'][n-1]);
  assert.equal((await f.request()).status,200);
  assert.equal((await f.request()).status,200);
});
test('proof retained reader recognizes alternate case of one UUID',async t=>{
  const f=taggedWorker(t);
  const id='bbbbbbbb-aaaa-4000-8000-bbbbbbbbbbbb';
  f.headers=n=>({'sb-request-id':n===1?id:n===3?id.toUpperCase():f.build.proofRun+'-other-'+n});
  assert.equal((await f.request()).status,200);
  assert.deepEqual(await f.request(),denied);
});
test('proof retained reader shares observations across handlers in one module',async t=>{
  const f=taggedWorker(t);
  f.headers=n=>f.trace(n%2);
  const a=await f.request(),other=f.create();
  assert.equal(a.status,200);
  assert.deepEqual(await f.request(other),denied);
  assert.deepEqual(await f.request(),denied);
  f.headers=f.trace;
  const b=await f.request(other);
  assert.equal(b.status,200);
  assert.notEqual(a.body.worker_id,b.body.worker_id);
});
test('proof retained reader keeps the first identifier from a pair denied for missing metadata',async t=>{
  const f=taggedWorker(t);
  f.headers=n=>n===2?{}:f.trace(n===3?1:n);
  assert.deepEqual(await f.request(),denied);
  assert.deepEqual(await f.request(),denied);
});
test('proof retained reader keeps the second identifier from a mismatched pair',async t=>{
  const f=taggedWorker(t);
  f.headers=n=>n===1?{}:f.trace(n===3?2:n);
  assert.deepEqual(await f.request(),denied);
  assert.deepEqual(await f.request(),denied);
});
test('proof retained reader records the identifier before decoding the body',async t=>{
  const f=taggedWorker(t);
  f.serialize=(s,n)=>n===1?'{}':s;
  f.headers=n=>f.trace(n===2?1:n);
  assert.deepEqual(await f.request(),denied);
  assert.deepEqual(await f.request(),denied);
  assert.equal((await f.request()).status,200);
});
test('proof retained reader reserves an ID while another request waits for its second read',async t=>{
  const f=taggedWorker(t);
  f.headers=n=>f.trace(n===3?1:n);
  const resume=await f.pauseSecondRead();
  const overlap=await f.request();
  await resume();
  assert.deepEqual(overlap,denied);
});
for(const terminal of [true,false]){
  test('proof retained reader keeps '+(terminal?'stop':'rotation')+' on a repeated transport ID',async t=>{
    const f=taggedWorker(t);
    let original;
    f.adjust=v=>{original??=v;return v;};
    f.headers=n=>f.trace(n===3?1:n);
    assert.equal((await f.request()).status,200);
    if(terminal){f.stageStop();f.commitStop();}
    else f.publish(2);
    const rejected=await f.request();
    f.adjust=v=>({...original,nonce:v.nonce});
    assert.deepEqual(await f.request(),denied);
    f.adjust=v=>v;
    const fresh=await f.request();
    assert.equal(fresh.status,terminal?403:200);
    assert.equal(fresh.body.reads[0].revision,2);
    assert.deepEqual(rejected,denied);
  });
}
test('proof retained reader does not evict prior identifiers at its observation limit',async t=>{
  const f=taggedWorker(t);
  for(let i=0;i<128;i++) assert.equal((await f.request()).status,200);
  assert.deepEqual(await f.request(),denied);
  f.headers=()=>({});
  assert.deepEqual(await f.request(),denied);
  f.headers=n=>f.trace(n%2);
  assert.deepEqual(await f.request(),denied);
});

const locations=[decisionURL,new URL(decisionURL).pathname];
for(const read of [1,2]) for(const form of [0,1]){
  test('proof retained reader rejects resource representation change on read '+read+' form '+form,async t=>{
    const f=taggedWorker(t);
    let headers;
    f.headers=n=>({...f.trace(n),'content-location':locations[form]});
    f.observeResponse=(res,n)=>{if(n===read) headers=res.headers;};
    f.fragments=(bytes,n)=>({async *[Symbol.asyncIterator](){
      yield bytes.subarray(0,1);
      if(n===read) headers.set('content-location',locations[1-form]);
      yield bytes.subarray(1,2);
      if(n===read) headers.set('content-location',locations[form]);
      yield bytes.subarray(2);
    }});
    assert.deepEqual(await f.request(),denied);
    assert.equal(f.calls.length,read);
  });
}
test('proof retained reader accepts stable equivalent resource forms across separate reads',async t=>{
  const f=taggedWorker(t);
  f.headers=n=>({...f.trace(n),'content-location':locations[n%2]});
  assert.equal((await f.request()).status,200);
});

for(const read of [1,2]) for(const repeated of ['transient-one','transient-two']){
  test('proof retained reader reserves '+repeated+' even during an inconsistent read '+read,async t=>{
    const f=taggedWorker(t);
    let headers;
    f.headers=n=>n===read+1?{'sb-request-id':repeated+'-'+f.build.proofRun}:f.trace(n);
    f.observeResponse=(res,n)=>{if(n===read) headers=res.headers;};
    f.fragments=(bytes,n)=>({async *[Symbol.asyncIterator](){
      if(n!==read){yield bytes;return;}
      const initial=headers.get('sb-request-id');
      for(const id of ['transient-one-'+f.build.proofRun,'transient-two-'+f.build.proofRun,initial]){
        headers.set('sb-request-id',id);
        yield bytes.subarray(0,0);
      }
      yield bytes;
    }});
    assert.deepEqual(await f.request(),denied);
    assert.deepEqual(await f.request(),denied);
    assert.equal((await f.request()).status,200);
  });
}
test('proof retained reader requires identifier tracking before accessing any setting',async t=>{
  const f=taggedWorker(t);
  const {decisionReader}=await import('./authority.mjs');
  const {proofGuard}=await import('./proof.mjs');
  const guard=proofGuard();
  delete guard.freshTransport;
  let consulted=false;
  const env={get(k){consulted=true;return f.env.get(k);}};
  assert.throws(()=>decisionReader(env,f.context,f.build,'proof',f.transport,guard));
  assert.equal(consulted,false);
  assert.equal(f.calls.length,0);
});

// Distinct handler instances here share one module and one exercise.
// A separate offline audit covers observations from isolated runtimes.
function copiedWorker(f){
  return reviewHandler({build:Object.freeze({...f.build}),transport:f.transport,
    providerFactory:()=>assert.fail('nonbilling proof cannot use a provider')});
}
for(const previous of [1,2]) for(const next of [3,4]){
  for(const kind of ['new handler','copied stamp']){
    test('proof worker rejects previous ID '+previous+' on read '+next+' of '+kind,async t=>{
      const f=taggedWorker(t);
      const other=kind==='copied stamp'?copiedWorker(f):f.create();
      f.headers=n=>f.trace(n===next?previous:n);
      assert.equal((await f.request()).status,200);
      assert.deepEqual(await f.request(other),denied);
      assert.equal(f.calls.length,next);
      assert.equal((await f.request(other)).status,200);
    });
  }
}
test('proof worker retains a UUID across spelling changes and handler creation',async t=>{
  const f=taggedWorker(t);
  const id='ccdd5522-77ee-4567-ae42-aaaaaabbccdd';
  f.headers=n=>({'sb-request-id':n===1?id:n===4?id.toUpperCase():f.build.proofRun+'-other-'+n});
  assert.equal((await f.request()).status,200);
  assert.deepEqual(await f.request(copiedWorker(f)),denied);
});
test('proof worker reserves a prior rejected body identifier before a different handler starts',async t=>{
  const f=taggedWorker(t);
  f.serialize=(s,n)=>n===1?'{}':s;
  f.headers=n=>f.trace(n===2?1:n);
  assert.deepEqual(await f.request(),denied);
  assert.deepEqual(await f.request(copiedWorker(f)),denied);
});
test('proof worker reserves the first ID before a parallel handler observes it',async t=>{
  const f=taggedWorker(t);
  f.headers=n=>f.trace(n===3?1:n);
  const finish=await f.pauseSecondRead();
  const other=await f.request(copiedWorker(f));
  await finish();
  assert.deepEqual(other,denied);
});
for(const [key,value] of [
  ['RVA_RECOVERY456_POLICY_READER','other.reader.synthetic'],
  ['RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY','other-public-input'],
]){
  test('proof worker rejects changed '+key+' for a previously bound exercise',async t=>{
    const f=taggedWorker(t);
    assert.equal((await f.request()).status,200);
    f.changes.set(key,value);
    assert.deepEqual(await f.request(copiedWorker(f)),denied);
    assert.equal(f.calls.length,2);
    f.changes.clear();
    assert.equal((await f.request()).status,200);
  });
}
test('proof worker cannot issue a new grant after a different handler observed a terminal stop',async t=>{
  const f=taggedWorker(t);
  let original;
  f.adjust=v=>{original??=v;return v;};
  assert.equal((await f.request()).status,200);
  f.stageStop();f.commitStop();
  const stopped=await f.request(copiedWorker(f));
  assert.equal(stopped.body.reads[0].revision,2);
  f.adjust=v=>({...original,nonce:v.nonce});
  assert.deepEqual(await f.request(),denied);
  assert.deepEqual(await f.request(copiedWorker(f)),denied);
  f.adjust=v=>v;
  assert.equal((await f.request(copiedWorker(f))).body.reads[0].revision,2);
});
test('proof worker does not report a stop on an ID from another worker',async t=>{
  const f=taggedWorker(t);
  f.headers=n=>f.trace(n===3?2:n);
  assert.equal((await f.request()).status,200);
  f.stageStop();f.commitStop();
  assert.deepEqual(await f.request(copiedWorker(f)),denied);
  assert.equal((await f.request()).body.reads[0].revision,2);
});
for(const [kind,headers] of [
  ['fresh',f=>f.trace],['absent',()=>()=>({})],['earliest',f=>n=>f.trace(n%2+1)],
]){
  test('proof worker joint capacity holds '+kind+' identifiers without eviction',async t=>{
    const f=taggedWorker(t),other=copiedWorker(f);
    for(let i=0;i<128;i++) assert.equal((await f.request(i%2?other:f.warm)).status,200);
    f.headers=headers(f);
    assert.deepEqual(await f.request(f.create()),denied);
    assert.deepEqual(await f.request(other),denied);
    assert.deepEqual(await f.request(),denied);
  });
}
test('proof worker does not consume capacity on duplicates',async t=>{
  const f=taggedWorker(t);
  assert.equal((await f.request()).status,200);
  f.headers=()=>f.trace(1);
  for(let i=0;i<8;i++) assert.deepEqual(await f.request(copiedWorker(f)),denied);
  f.headers=f.trace;
  for(let i=0;i<127;i++) assert.equal((await f.request()).status,200);
  assert.deepEqual(await f.request(),denied);
});
test('proof worker holds a pair that runs out of space between reads',async t=>{
  const f=taggedWorker(t);
  for(let i=0;i<127;i++) assert.equal((await f.request()).status,200);
  f.serialize=(s,n)=>n===255?'{}':s;
  assert.deepEqual(await f.request(),denied);
  assert.deepEqual(await f.request(copiedWorker(f)),denied);
  assert.equal(f.calls.length,257);
});

for(const field of ['etag','last-modified','date','expires','vary','cache-control','pragma','via','x-request-id']){
  for(const read of [1,2]){
    test('proof worker denies a transient '+field+' change during read '+read,async t=>{
      const f=taggedWorker(t);
      let headers;
      f.observeResponse=(r,n)=>{if(n===read) headers=r.headers;};
      f.fragments=(bytes,n)=>({async *[Symbol.asyncIterator](){
        yield bytes.subarray(0,1);
        if(n===read) headers.set(field,'changed');
        yield bytes.subarray(1,2);
        if(n===read) headers.delete(field);
        yield bytes.subarray(2);
      }});
      assert.deepEqual(await f.request(),denied);
      assert.equal(f.calls.length,read);
    });
  }
}
test('proof worker accepts different stable metadata on distinct replies',async t=>{
  const f=taggedWorker(t);
  f.headers=n=>({...f.trace(n),etag:'"v'+n+'"','x-request-id':'edge-'+n});
  assert.equal((await f.request()).status,200);
  assert.equal((await f.request(copiedWorker(f))).status,200);
});

test('proof worker cannot return to revision one after a different handler observes revision two',async t=>{
  const f=taggedWorker(t);
  let prior;
  f.adjust=v=>{prior??=v;return v;};
  assert.equal((await f.request()).status,200);
  f.publish(2);
  assert.equal((await f.request(copiedWorker(f))).status,200);
  f.adjust=v=>({...prior,nonce:v.nonce});
  assert.deepEqual(await f.request(),denied);
  assert.deepEqual(await f.request(f.create()),denied);
  f.adjust=v=>v;
  assert.equal((await f.request()).status,200);
});
test('proof worker rejects a conflicting terminal timestamp after another worker observed a stop',async t=>{
  const f=taggedWorker(t);
  assert.equal((await f.request()).status,200);
  f.stageStop();f.commitStop();
  const held=await f.request();
  assert.equal(held.body.reads[0].revision,2);
  f.adjust=v=>({...v,stopped_at:v.committed_at});
  assert.deepEqual(await f.request(f.create()),denied);
});
test('proof worker keeps a terminal hold despite a repeated ID and a new handler',async t=>{
  const f=taggedWorker(t);
  let prior;
  f.adjust=v=>{prior??=v;return v;};
  f.headers=n=>f.trace(n===3?1:n);
  assert.equal((await f.request()).status,200);
  f.stageStop();f.commitStop();
  const stopped=await f.request(copiedWorker(f));
  f.adjust=v=>({...prior,nonce:v.nonce});
  assert.deepEqual(await f.request(f.create()),denied);
  assert.deepEqual(stopped,denied);
});

// Separate module loads model a memory boundary without a remote runtime.
// Only synthetic digests are supplied to these local guard checks.
function bindSynthetic(factory,id){
  const g=factory();
  g.operatorPin({get:()=>digest('synthetic-operator')});
  g.bindReader(digest('synthetic-reader'),id,digest(id).slice(0,24));
  return g;
}
test('proof worker bounds exercise history without evicting the oldest observation',async()=>{
  const {proofGuard:factory}=await import('./proof.mjs?bounded-exercises');
  const id=randomUUID(),initial=bindSynthetic(factory,id);
  const tag=digest('first-transport');
  assert.ok(initial.freshTransport(tag));
  for(let n=1;n<1024;n++) bindSynthetic(factory,randomUUID());
  assert.throws(()=>bindSynthetic(factory,randomUUID()));
  assert.equal(bindSynthetic(factory,id).freshTransport(tag),false);
  assert.ok(bindSynthetic(factory,id).freshTransport(digest('unused-transport')));
});
test('proof worker independent module boundary has no inherited transport memory',async()=>{
  const a=await import('./proof.mjs?first-isolate'),b=await import('./proof.mjs?second-isolate');
  const id=randomUUID(),tag=digest('synthetic-transport');
  assert.ok(bindSynthetic(a.proofGuard,id).freshTransport(tag));
  assert.ok(bindSynthetic(b.proofGuard,id).freshTransport(tag));
  assert.equal(bindSynthetic(a.proofGuard,id).freshTransport(tag),false);
  assert.equal(bindSynthetic(b.proofGuard,id).freshTransport(tag),false);
});
test('proof worker rejects a binding attempt before trusted operator input',async()=>{
  const {proofGuard:factory}=await import('./proof.mjs?unbound');
  const guard=factory();
  assert.throws(()=>guard.bindReader(digest('synthetic-reader'),randomUUID()));
  assert.equal(guard.hasReader(),false);
});

// A disposable deployment has one exercise, even if the first request
// never reached a complete decision. Use real handlers and fake responses.
for(const kind of ['grant','incomplete reply','terminal stop']){
  test('proof continuity retains deployment after '+kind,async t=>{
    const f=taggedWorker(t);
    if(kind==='incomplete reply') f.serialize=()=>'{';
    if(kind==='terminal stop'){f.stageStop();f.commitStop();}
    const first=await f.request();
    assert.equal(first.status,kind==='grant'?200:403);
    const g=setup(t,f.build.deploy);
    g.publish(1); g.state.enabled=true;
    assert.notEqual(f.build.proofRun,g.build.proofRun);
    assert.deepEqual(await g.request(),denied);
    assert.equal(g.calls.length,0);
  });
}

for(const slot of [1,2]) for(const kind of ['same text','UUID case','prior malformed body']){
  test('proof continuity rejects a cross-exercise transport on read '+slot+' after '+kind,async t=>{
    const f=taggedWorker(t),id=randomUUID();
    f.headers=n=>n===1?{'sb-request-id':id}:f.trace(n);
    if(kind==='prior malformed body') f.serialize=()=>'{';
    assert.equal((await f.request()).status,kind==='prior malformed body'?403:200);
    const other=taggedWorker(t);
    other.headers=n=>n===slot?{'sb-request-id':kind==='UUID case'?id.toUpperCase():id}:other.trace(n);
    assert.deepEqual(await other.request(),denied);
    assert.equal(other.calls.length,slot);
    assert.equal((await other.request()).status,200);
  });
}
test('proof continuity does not reserve a deployment for a bad first caller',async t=>{
  const f=taggedWorker(t);
  assert.deepEqual(await f.request(undefined,'bad'),denied);
  const g=setup(t,f.build.deploy);
  g.publish(1); g.state.enabled=true;
  assert.equal((await g.request()).status,200);
  assert.equal(f.calls.length,0);
});

for(const [field,bad] of [
  ['sb-project-ref','wrong'],['content-profile','private'],
  ['content-location','/wrong'],['location','/elsewhere']
]) for(const when of ['headers','fragment']) for(const slot of [1,2]){
  test('proof continuity remembers an ID despite '+field+' at '+when+' on read '+slot,async t=>{
    const f=taggedWorker(t),id=randomUUID();
    let h;
    f.headers=n=>n===slot+1?{'sb-request-id':id}:f.trace(n);
    const alter=()=>{h.set('sb-request-id',id);h.set(field,bad);};
    f.observeResponse=(r,n)=>{
      if(n===slot){h=r.headers;if(when==='headers') alter();}
    };
    f.fragments=(bytes,n)=>({async *[Symbol.asyncIterator](){
      yield bytes.subarray(0,1);
      if(n===slot && when==='fragment') alter();
      yield bytes.subarray(1);
    }});
    assert.deepEqual(await f.request(),denied);
    assert.equal(f.calls.length,slot);
    assert.deepEqual(await f.request(copiedWorker(f)),denied);
    assert.equal(f.calls.length,slot+1);
    assert.equal((await f.request()).status,200);
  });
}

for(const flag of ['true',undefined,'FALSE',new Error('not readable')]){
  test('proof continuity shares trusted stop '+String(flag)+' across already bound workers',async t=>{
    const f=taggedWorker(t),other=copiedWorker(f);
    assert.equal((await f.request(other)).status,200);
    const finish=await f.pauseSecondRead();
    f.changes.set('RVA_RECOVERY456_STOP',flag);
    assert.ok((await f.request(other,'bad')).status>=400);
    f.changes.clear();
    assert.deepEqual(await finish(),denied);
    assert.deepEqual(await f.request(copiedWorker(f)),denied);
    assert.equal(f.calls.length,4);
  });
}
test('proof continuity a caller rejection with healthy settings leaves other handlers available',async t=>{
  const f=taggedWorker(t),other=copiedWorker(f);
  assert.equal((await f.request(other)).status,200);
  assert.deepEqual(await f.request(other,'bad'),denied);
  assert.equal((await f.request()).status,200);
});

test('proof continuity retains an overflow ID against a different exercise',async()=>{
  const {proofGuard}=await import('./proof.mjs?cross-exercise-overflow');
  const a=bindSynthetic(proofGuard,randomUUID()),b=bindSynthetic(proofGuard,randomUUID());
  for(let i=0;i<256;i++) assert.ok(a.freshTransport(digest('row'+i)));
  assert.equal(a.freshTransport(digest('extra')),false);
  assert.equal(b.freshTransport(digest('extra')),false);
  assert.equal(b.freshTransport(digest('row0')),false);
  assert.equal(b.freshTransport(digest('independent')),true);
});

for(const field of ['nonce','first nonce','exercise','deployment','head']){
  for(const terminal of [false,true]){
    test('proof continuity rejects a transport copied from '+field+' on '+(terminal?'stop':'grant'),async t=>{
      const f=taggedWorker(t);
      const slot=field==='first nonce'?2:1;
      if(terminal && slot===1){f.stageStop();f.commitStop();}
      f.headers=n=>{
        if(n!==slot) return f.trace(n);
        const id={nonce:f.calls.at(-1).p_nonce,'first nonce':f.calls[0].p_nonce,
          exercise:f.build.proofRun,deployment:f.build.deploy,head:f.build.head}[field];
        return {'sb-request-id':field.includes('nonce')?id.toUpperCase():id};
      };
      if(terminal && slot===2){
        const finish=await f.pauseSecondRead();
        f.stageStop();f.commitStop();
        assert.deepEqual(await finish(),denied);
      }else assert.deepEqual(await f.request(),denied);
      assert.equal(f.calls.length,slot);
      const next=await f.request();
      if(terminal) assert.equal(next.body.reads[0].revision,2);
      else assert.equal(next.status,200);
    });
  }
}

test('proof continuity module limit keeps old IDs and holds empty observations on a second exercise',async()=>{
  const {proofGuard}=await import('./proof.mjs?bounded-transport-history');
  const a=bindSynthetic(proofGuard,randomUUID()),b=bindSynthetic(proofGuard,randomUUID());
  const id=i=>i.toString(16).padStart(64,'0');
  for(let i=1;i<=256*1024;i++) assert.equal(a.freshTransport(id(i)),i<=256);
  assert.equal(b.freshTransport(id(1)),false);
  assert.equal(b.freshTransport(id(256*1024+1)),false);
  assert.equal(b.freshTransport(null),false);
});

test('proof continuity keeps an ID if checking another response header throws',async t=>{
  const f=taggedWorker(t);
  f.headers=n=>f.trace(n===2?1:n);
  f.observeResponse=(r,n)=>{
    if(n===1){
      const get=r.headers.get.bind(r.headers);
      r.headers.get=field=>{
        if(field==='age') throw Error('synthetic unavailable metadata');
        return get(field);
      };
    }
  };
  assert.deepEqual(await f.request(),denied);
  assert.deepEqual(await f.request(copiedWorker(f)),denied);
  assert.equal(f.calls.length,2);
  assert.equal((await f.request()).status,200);
});

// A different reader or a fresh handler cannot turn an earlier identity
// into independent transport evidence. Use only synthetic observations.
for(const [source,pick] of [
  ['worker',(_,b)=>b.worker_id],['request',(_,b)=>b.request_id],
  ['first nonce',f=>f.calls[0].p_nonce],['second nonce',f=>f.calls[1].p_nonce.toUpperCase()],
  ['exercise',f=>f.build.proofRun],['deploy',f=>f.build.deploy],
  ['reviewed deploy',(_,b,slot)=>slot===1?'6b323c15251cd76179fd05e8':'6b32347368ac877364dc4000'],
  ['reviewed commit',(_,b,slot)=>slot===1?'58391abf19fcdaff19ad3d50105d75fdd666ab53':'7fe7059d886f620e067e65609a26bfc700a4ca9c'],
]){
  for(const slot of [1,2]) test('proof reader excludes previous '+source+' on independent read '+slot,async t=>{
    const earlier=taggedWorker(t),first=await earlier.request();
    assert.equal(first.status,200);
    const id=pick(earlier,first.body,slot);
    const f=taggedWorker(t);
    f.headers=n=>n===slot?{'sb-request-id':id}:f.trace(n);
    assert.deepEqual(await f.request(),denied);
    assert.equal((await f.request()).status,200);
  });
}

for(const field of ['request_id','worker_id','nonce']){
  test('proof reader excludes a previous '+field+' after a warm handler change',async t=>{
    const f=taggedWorker(t),{body}=await f.request();
    const id=field==='nonce'?body.reads[0].nonce:body[field];
    f.headers=n=>n===4?{'sb-request-id':id.toUpperCase()}:f.trace(n);
    assert.deepEqual(await f.request(copiedWorker(f)),denied);
  });
}
for(const kind of ['incomplete','stopped','pending']){
  test('proof reader excludes an earlier nonce from exercise state '+kind,async t=>{
    const f=taggedWorker(t);
    if(kind==='incomplete') f.serialize=()=>'{';
    if(kind==='stopped'){f.stageStop();f.commitStop();}
    const resume=kind==='pending'?await f.pauseSecondRead():null;
    if(!resume) assert.equal((await f.request()).status,403);
    const later=taggedWorker(t),id=f.calls.at(-1).p_nonce;
    later.headers=n=>n===1?{'sb-request-id':id}:later.trace(n);
    try {assert.deepEqual(await later.request(),denied);}
    finally {if(resume) assert.equal((await resume()).status,200);}
  });
}
test('proof reader refuses to reclassify an earlier transport as a later deployment',async t=>{
  const earlier=taggedWorker(t),id=randomBytes(12).toString('hex');
  earlier.headers=n=>n===1?{'sb-request-id':id}:earlier.trace(n);
  assert.equal((await earlier.request()).status,200);
  const f=setup(t,id);
  f.publish(1);f.state.enabled=true;
  assert.deepEqual(await f.request(),denied);
  assert.equal(f.calls.length,0);
});
for(const tag of [undefined,'',{},'0'.repeat(64),'a'.repeat(63),'A'.repeat(64)]){
  test('proof reader rejects malformed binding digest '+String(tag).slice(0,14),async()=>{
    const {proofGuard}=await import('./proof.mjs');
    const g=proofGuard();
    g.operatorPin({get:()=>digest('synthetic-operator')});
    assert.throws(()=>g.bindReader(tag,randomUUID(),randomBytes(12).toString('hex')));
    assert.equal(g.hasReader(),false);
  });
}

for(const kind of ['grant','stop','new exercise']){
  test('proof reader refuses a policy digest used as transport metadata during '+kind,async t=>{
    const first=taggedWorker(t);
    if(kind==='stop'){first.stageStop();first.commitStop();}
    if(kind==='new exercise') assert.equal((await first.request()).status,200);
    const f=kind==='new exercise'?taggedWorker(t):first;
    f.headers=n=>n===1?{'sb-request-id':first.state.policy_digest}:f.trace(n);
    assert.deepEqual(await f.request(),denied);
    const retry=await f.request();
    assert.equal(retry.status,kind==='stop'?403:200);
    if(kind==='stop') assert.ok(retry.body.reads[0].stopped_at);
  });
}

// A reply ID that looked fresh may acquire a different meaning before
// delivery. Both reads must still be independent at the final decision.
for(const kind of ['policy','deployment','operator digest','reader binding']){
  for(const outcome of ['allow','rotate','stop']){
    test('proof pending pair rejects a newly observed '+kind+' before '+outcome,async t=>{
      const f=taggedWorker(t),other=taggedWorker(t);
      const id={
        policy:other.state.policy_digest,
        deployment:other.build.deploy,
        'operator digest':other.env.get('RVA_RECOVERY456_PROOF_DIGEST'),
        'reader binding':digest(JSON.stringify([other.binding,offlineReader,'synthetic'])),
      }[kind];
      f.headers=n=>n===1?{'sb-request-id':id}:f.trace(n);
      const finish=await f.pauseSecondRead();
      // Prior use as a transport prevents reassignment as a deployment.
      // A valid unrelated policy decision may still retire an earlier ID.
      const observed=await other.request();
      assert.equal(observed.status,kind==='deployment'?403:200);
      if(outcome==='rotate') f.publish(2);
      if(outcome==='stop'){f.stageStop();f.commitStop();}
      assert.deepEqual(await finish(),denied);
      const retry=await f.request();
      assert.equal(retry.status,outcome==='stop'?403:200);
      assert.equal(retry.body.reads[0].revision,outcome==='allow'?1:2);
    });
  }
}
for(const [label,pick] of [
  ['reader',f=>f.env.get('RVA_RECOVERY456_POLICY_READER')],
  ['public binding',f=>f.env.get('RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY')],
  ['operator digest',f=>f.env.get('RVA_RECOVERY456_PROOF_DIGEST')],
  ['reader binding',f=>digest(JSON.stringify([f.binding,offlineReader,'synthetic']))],
]){
  for(const slot of [1,2]){
    test('proof excludes synthetic '+label+' as independent evidence on read '+slot,async t=>{
      const f=taggedWorker(t);
      f.headers=n=>n===slot?{'sb-request-id':pick(f)}:f.trace(n);
      assert.deepEqual(await f.request(),denied);
      assert.equal(f.calls.length,slot);
      assert.equal((await f.request()).status,200);
    });
  }
}

for(const slot of [1,2]){
  test('proof delivery checks late policy evidence against pending read '+slot,async t=>{
    const {proofGuard}=await import('./proof.mjs');
    const f=taggedWorker(t),later=taggedWorker(t),guard=proofGuard();
    f.headers=n=>n===slot?{'sb-request-id':later.state.policy_digest}:f.trace(n);
    const receipt=await f.pendingReceipt(guard);
    assert.equal((await later.request()).status,200);
    assert.throws(()=>guard.checkFinalGrant(receipt));
    guard.checkFinalGrant(await f.pendingReceipt(guard));
  });
}
test('proof delivery accepts the original handoff only once',async t=>{
  const {proofGuard}=await import('./proof.mjs');
  const f=taggedWorker(t),guard=proofGuard(),receipt=await f.pendingReceipt(guard);
  assert.throws(()=>guard.checkFinalGrant({...receipt}));
  guard.checkFinalGrant(receipt);
  assert.throws(()=>guard.checkFinalGrant(receipt));
});
test('proof delivery is bound to the issuing handler for the same reader',async t=>{
  const {proofGuard}=await import('./proof.mjs');
  const f=taggedWorker(t),first=proofGuard(),second=proofGuard();
  const a=await f.pendingReceipt(first),b=await f.pendingReceipt(second);
  assert.throws(()=>second.checkFinalGrant(a));
  first.checkFinalGrant(a);
  second.checkFinalGrant(b);
});


// Keep the full pair intact between the synthetic reader and the
// synchronous final check. Changing either read would sever correlation.
for(const [name,change] of [
  ['status',r=>{r.status=403;}],
  ['body',r=>{r.body={...r.body};}],
  ['worker',r=>{r.body.worker_id=randomUUID();}],
  ['request',r=>{r.body.request_id=randomUUID();}],
  ['exercise',r=>{r.body.exercise_id=randomUUID();}],
  ['deployment',r=>{r.body.deploy='a'.repeat(24);}],
  ['head',r=>{r.body.head='c'.repeat(40);}],
  ['pair order',r=>r.body.reads.reverse()],
  ['pair length',r=>r.body.reads.pop()],
  ['first nonce',r=>{r.body.reads[0].nonce=randomUUID();}],
  ['second nonce',r=>{r.body.reads[1].nonce=randomUUID();}],
  ['policy digest',r=>{r.body.reads[0].policy_digest='d'.repeat(64);}],
  ['expiry',r=>{r.body.reads[1].valid_until='2099-01-01T00:00:00.000Z';}],
  ['serialization',r=>Object.defineProperty(r.body,'toJSON',{value:()=>({})})],
]){
  test('proof handoff preserves the original '+name+' through delivery',async t=>{
    const {proofGuard}=await import('./proof.mjs');
    const f=taggedWorker(t),guard=proofGuard(),result=await f.pendingDecision(guard);
    const expected=JSON.stringify(result);
    assert.throws(()=>change(result),TypeError);
    assert.equal(JSON.stringify(result),expected);
    guard.checkFinalGrant(result.body.reads[1]);
    assert.throws(()=>guard.checkFinalGrant(result.body.reads[1]));
    assert.equal(f.calls.length,2);
  });
}

for(const [name,change] of [
  ['reader',f=>f.changes.set('RVA_RECOVERY456_POLICY_READER','other.synthetic.reader')],
  ['public binding',f=>f.changes.set('RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY','other-public')],
  ['operator pin',f=>f.changes.set('RVA_RECOVERY456_PROOF_DIGEST',digest('different'))],
  ['local stop',f=>f.changes.set('RVA_RECOVERY456_STOP','true')],
  ['exercise binding',f=>f.changes.set('RVA_RECOVERY456_DISPOSABLE_RUN',randomUUID())],
  ['deployment',f=>{f.context.deploy.id=randomBytes(12).toString('hex');}],
  ['published flag',f=>{f.context.deploy.published=true;}],
  ['site',f=>{f.context.site.id=randomUUID();}],
]){
  test('proof handoff holds an outstanding pair when the '+name+' changes',async t=>{
    const {proofGuard}=await import('./proof.mjs');
    const f=taggedWorker(t),guard=proofGuard(),saved=structuredClone(f.context);
    const a=await f.pendingReceipt(guard),b=await f.pendingReceipt(guard);
    change(f);
    assert.throws(()=>guard.checkFinalGrant(a));
    f.changes.clear();
    Object.assign(f.context,saved);
    assert.throws(()=>guard.checkFinalGrant(a));
    assert.throws(()=>guard.checkFinalGrant(b));
    assert.equal(f.calls.length,4);
  });
}

for(const [label,worker] of [
  ['malformed',()=> 'invalid-worker'],
  ['empty',()=> '00000000-0000-0000-0000-000000000000'],
  ['exercise',f=>f.build.proofRun],
]){
  test('proof handoff holds a '+label+' worker identity before the first read',async t=>{
    const {proofGuard}=await import('./proof.mjs');
    const f=taggedWorker(t),guard=proofGuard();
    await assert.rejects(f.pendingDecision(guard,worker(f)));
    assert.equal(f.calls.length,0);
    guard.checkFinalGrant(await f.pendingReceipt(guard));
  });
}

// A worker is a handler identity. Retain that assignment across failures,
// terminal decisions and calls from a different locally loaded handler.
for(const state of ['pending','consumed','interrupted','incomplete','stopped']){
  for(const scope of ['same exercise','later exercise']){
    test('proof worker continuity retains '+state+' owner on '+scope,async t=>{
      const {proofGuard}=await import('./proof.mjs');
      const first=taggedWorker(t),owner=proofGuard(),worker=randomUUID();
      let result;
      if(state==='incomplete'){
        first.serialize=()=>'{';
        await assert.rejects(first.pendingDecision(owner,worker));
        first.serialize=undefined;
      }else{
        if(state==='stopped'){ first.stageStop();first.commitStop(); }
        result=await first.pendingDecision(owner,worker);
        assert.equal(result.status,state==='stopped'?403:200);
        if(state==='consumed') owner.checkFinalGrant(result.body.reads[1]);
        if(state==='interrupted') owner.interrupt();
      }
      const next=scope==='same exercise'?first:taggedWorker(t);
      const before=next.calls.length;
      await assert.rejects(next.pendingDecision(proofGuard(),worker));
      assert.equal(next.calls.length,before);
      if(state==='pending') owner.checkFinalGrant(result.body.reads[1]);
      const fresh=proofGuard(),control=await next.pendingDecision(fresh);
      if(state==='stopped' && next===first){
        assert.equal(control.status,403);
        assert.ok(control.body.reads[0].committed_at);
      }else fresh.checkFinalGrant(control.body.reads[1]);
    });
  }
}
for(const [name,pick] of [
  ['exercise',b=>b.exercise_id],['request',b=>b.request_id],
  ['first nonce',b=>b.reads[0].nonce],['second nonce',b=>b.reads[1].nonce],
]){
  test('proof worker continuity keeps an earlier '+name+' distinct from a worker',async t=>{
    const {proofGuard}=await import('./proof.mjs');
    const first=taggedWorker(t),owner=proofGuard(),a=await first.pendingDecision(owner);
    const f=taggedWorker(t);
    await assert.rejects(f.pendingDecision(proofGuard(),pick(a.body)));
    assert.equal(f.calls.length,0);
    owner.checkFinalGrant(a.body.reads[1]);
  });
}
for(const [name,change] of [
  ['reassigned',()=>randomUUID()],['missing',()=>null],['exercise',f=>f.build.proofRun],
]){
  test('proof worker continuity retires outstanding reads on '+name+' identity',async t=>{
    const {proofGuard}=await import('./proof.mjs');
    const f=taggedWorker(t),guard=proofGuard(),worker=randomUUID();
    const a=await f.pendingDecision(guard,worker),b=await f.pendingDecision(guard,worker);
    await assert.rejects(f.pendingDecision(guard,change(f)));
    assert.throws(()=>guard.checkFinalGrant(a.body.reads[1]));
    assert.throws(()=>guard.checkFinalGrant(b.body.reads[1]));
    await assert.rejects(f.pendingDecision(guard,worker));
    assert.equal(f.calls.length,4);
    const fresh=proofGuard();
    fresh.checkFinalGrant(await f.pendingReceipt(fresh));
  });
}
test('proof worker continuity prevents reassignment of an earlier worker to another exercise',async t=>{
  const {proofGuard}=await import('./proof.mjs');
  const f=taggedWorker(t),owner=proofGuard(),a=await f.pendingDecision(owner);
  const second=proofGuard();
  second.operatorPin(f.env);
  assert.throws(()=>second.bindReader(digest('synthetic-reader'),a.body.worker_id,randomBytes(12).toString('hex')));
  assert.equal(second.hasReader(),false);
  owner.checkFinalGrant(a.body.reads[1]);
});

// Deployment metadata is public. It is never an independent read identifier.
for(const id of ["6b2fb44c8d378eec311eec11","6b2fb4a5948beb8cc4236d0e","6b2fbe8d091ca018ddc808d3","6b2fd39a05b56f40f9c57547","6b2fd57a59d534f6b7b62718","6b3257f04d8b1d51ad2cf6dd"]){
  test('proof preview transport excludes known deployment '+id,async t=>{
    const f=taggedWorker(t);
    f.headers=n=>n===2?{'sb-request-id':id}:f.trace(n);
    assert.deepEqual(await f.request(),denied);
    assert.equal(f.calls.length,2);
    assert.equal((await f.request()).status,200);
  });
}
