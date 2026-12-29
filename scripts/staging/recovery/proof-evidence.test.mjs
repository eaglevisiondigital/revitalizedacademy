import '../managed-setup/offline.cjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {hash,randomUUID} from 'node:crypto';
import * as audit from './check/proof-evidence.mjs';
import {verifyProof,verifyProofRecords,verifyProofUse,verifyProofSequence,verifyObservedSequence} from './check/proof-evidence.mjs';
import {syntheticHistory,fixturePin,fixtureSource,fixtureSeal,fixtureRegister} from './check/history-fixture.mjs';

// Purely fictional records on a fixed clock.
const time=ms=>new Date(ms).toISOString();
function plan(){
  return {head:'a'.repeat(40),deploy:'b'.repeat(24),exercise_id:randomUUID(),
    starts_at:time(0),expires_at:time(600000),
    first:{policy_digest:'1'.repeat(64),starts_at:time(500),expires_at:time(20000),valid_until:time(15000)},
    second:{policy_digest:'2'.repeat(64),starts_at:time(3500),expires_at:time(18000),valid_until:time(15000)}};
}
function transcript({head,deploy,exercise_id}=plan()) {
  const build={head,deploy,exercise_id};
  const worker=randomUUID();
  const stop={revision:3,policy_digest:'2'.repeat(64),stopped_at:time(9000),committed_at:time(9100)};
  let tick=0;
  const grant=revision=>({nonce:randomUUID(),revision,policy_digest:String(revision).repeat(64),
    observed_at:time(++tick*1000),valid_until:time(15000)});
  const terminal=ms=>({nonce:randomUUID(),...stop,observed_at:time(ms)});
  function response(status,reads,worker_id=worker) {
    return {status,body:{...build,worker_id,request_id:randomUUID(),code:status===200?'proof_allowed':'held',reads}};
  }
  return {
    first:response(200,[grant(1),grant(1)]),
    rotation:response(403,[grant(1),grant(2)]),
    second:response(200,[grant(2),grant(2)]),
    interrupted:response(403,[grant(2),terminal(9200)]),
    warm:response(403,[terminal(9300)]),
    cold:response(403,[terminal(9400)],randomUUID()),
    commit:{...build,...stop,enabled:false},
  };
}

function deny(...mutations) {
  for (const mutate of mutations) {
    const review=plan(), t=transcript(review);
    mutate(t,review);
    assert.equal(verifyProof(t,review),false,String(mutate));
  }
}

test('proof correlates two grants, both interruptions, warm and fresh denials and independent commit',()=>{
  const review=plan(), t=transcript(review);
  assert.equal(verifyProof(t,review),true);
  for (const key of Object.keys(t)) assert.equal(verifyProof({...t,[key]:null},review),false,key);
});

test('proof a transcript cannot supply its own review target',()=>{
  const review=plan(), t=transcript(review);
  for(const invalid of [undefined,null,{},t.commit,{...review,extra:true},{...review,second:null}])
    assert.equal(verifyProof(t,invalid),false);
  for(const key of Object.keys(review)){
    const incomplete={...review};
    delete incomplete[key];
    assert.equal(verifyProof(t,incomplete),false);
  }
});

test('proof a different coherent build or exercise cannot satisfy the requested review',()=>{
  for(const changes of [{head:'c'.repeat(40)},{deploy:'d'.repeat(24)},{exercise_id:randomUUID()}]){
    const review=plan();
    assert.equal(verifyProof(transcript({...review,...changes}),review),false);
  }
});

test('proof each revision must match its own independently recorded digest and deadline',()=>{
  for(const stage of ['first','second']){
    deny((t,p)=>p[stage].policy_digest='9'.repeat(64),
      (t,p)=>p[stage].valid_until=time(14999),
      (t,p)=>p[stage].extra=true);
  }
  deny((t,p)=>{[p.first,p.second]=[p.second,p.first];});
});

test('proof internal consistency does not permit rewriting every copy of a policy digest',()=>{
  for(const rev of [1,2]){
    deny(t=>{
      for(const r of Object.values(t)){
        for(const read of r.body?.reads??[])
          if(read.revision===rev || (rev===2 && read.revision===3)) read.policy_digest='4'.repeat(64);
      }
      if(rev===2) t.commit.policy_digest='4'.repeat(64);
    });
  }
});

test('proof stop and policy bounds must fit the exact reviewed exercise window',()=>{
  deny((t,p)=>p.starts_at=time(9001), (t,p)=>p.expires_at=time(14999),
    (t,p)=>p.expires_at=time(600001), (t,p)=>p.starts_at='1970-01-01T00:00:00Z',
    (t,p)=>p.expires_at=p.starts_at);
});

test('proof simultaneous substitution of a preserved preview in plan and trace is denied',()=>{
  const review={...plan(),deploy:'6b317176e4480a1a3ce8c581'};
  assert.equal(verifyProof(transcript(review),review),false);
});

test('proof rejects a bare 403, wrong status, missing read or additional response field',()=>{
  deny(t=>t.warm.body={code:'held'}, t=>t.cold.status=503, t=>t.rotation.body.code='proof_allowed',
    t=>t.interrupted.body.reads.pop(), t=>t.second.body.reads[0].extra=true, t=>t.commit=null);
});

test('proof rejects mixed builds, worker substitution and replayed request or decision IDs',()=>{
  for(const id of ['6b3109c2b5f99f7342634087','6b312f28a4105f674435abd3','6b31437af0ac577e72b4f60c','6b31568fe07c6a56efb02878','6b315ec0501ce6c2482a774b','6b316854f3d2796f4f1f31f3']){
    deny(t=>{for(const record of Object.values(t)) (record.body??record).deploy=id;});
  }
  deny(t=>t.commit.deploy='c'.repeat(24), t=>t.warm.body.head='f'.repeat(40),
    t=>t.cold.body.exercise_id=randomUUID(), t=>t.cold.body.worker_id=t.warm.body.worker_id,
    t=>t.interrupted.body.worker_id=randomUUID(), t=>t.second.body.request_id=t.first.body.request_id,
    t=>t.warm.body.reads[0].nonce=t.second.body.reads[1].nonce);
});

test('proof rejects mismatched policy bytes, unchanged digest, stale or uncommitted stop',()=>{
  deny(t=>t.rotation.body.reads[1].revision=1, t=>t.second.body.reads[0].policy_digest='3'.repeat(64),
    t=>{for (const read of [...t.first.body.reads,t.rotation.body.reads[0]]) read.policy_digest=t.commit.policy_digest;},
    t=>t.commit.enabled=true, t=>t.commit.revision=2, t=>t.commit.committed_at=null,
    t=>t.cold.body.reads[0].revision=2, t=>t.interrupted.body.reads[1].policy_digest='1'.repeat(64));
});

test('proof rejects noncanonical time, late denial, clock inversion and stop readback drift',()=>{
  deny(t=>t.cold.body.reads[0].observed_at='1970-01-01T00:00:10Z',
    t=>t.warm.body.reads[0].observed_at=t.second.body.reads[1].valid_until,
    t=>t.warm.body.reads[0].observed_at=t.commit.stopped_at,
    t=>t.interrupted.body.reads[1].committed_at=t.commit.stopped_at,
    t=>t.cold.body.reads[0].stopped_at=t.commit.committed_at,
    t=>t.interrupted.body.reads[0].valid_until=t.commit.committed_at);
});

test('proof earlier observation timestamps cannot be presented as later stop confirmations',()=>{
  deny(t=>t.warm.body.reads[0].observed_at=new Date(9150).toISOString(),
    t=>t.cold.body.reads[0].observed_at=new Date(9250).toISOString());
});

test('proof rejects swapped rotation and stop, stale grants, cross-worker replay and reused commit evidence',()=>{
  deny(t=>{[t.rotation,t.interrupted]=[t.interrupted,t.rotation];},
    t=>t.second.body.reads[0].revision=1,
    t=>t.cold.body.reads[0]=t.warm.body.reads[0],
    t=>t.commit=transcript().commit,
    t=>t.interrupted.body.reads.reverse());
});

test('proof internally matching deadlines outside one disposable exercise cannot verify',()=>{
  for(const revision of [1,2]){
    deny(t=>{
      for(const entry of Object.values(t)){
        for(const read of entry.body?.reads??[]){
          if(read.revision===revision) read.valid_until=new Date(609001).toISOString();
        }
      }
    });
  }
});

test('proof internally consistent placeholder build identifiers cannot establish a stop',()=>{
  for(const [key,value] of [['head','0'.repeat(40)],['deploy','0'.repeat(24)]]){
    deny(t=>{for(const item of Object.values(t)) (item.body??item)[key]=value;});
  }
});

test('proof accepted fa4e66b cannot double as the reviewed disposable preview',()=>{
  const review={...plan(),deploy:'6b317af1f0ac577e72c7c54f'};
  assert.equal(verifyProof(transcript(review),review),false);
});

test('proof every grant observation needs its own canonical time',()=>{
  for(const stage of ['first','rotation','second','interrupted']){
    for(let i=0;i<(stage==='interrupted'?1:2);i++){
      deny(t=>delete t[stage].body.reads[i].observed_at,
        t=>t[stage].body.reads[i].observed_at='1970-01-01T00:00:04Z');
    }
  }
});

test('proof grant observations cannot reverse across or within requests',()=>{
  deny(t=>t.first.body.reads[1].observed_at=time(999),
    t=>t.rotation.body.reads[0].observed_at=time(1999),
    t=>t.second.body.reads[0].observed_at=time(3999),
    t=>t.interrupted.body.reads[0].observed_at=time(5999));
});

test('proof a grant after the recorded stop cannot establish interruption',()=>{
  deny(t=>t.interrupted.body.reads[0].observed_at=time(9001),
    t=>t.interrupted.body.reads[0].observed_at=t.commit.committed_at);
});

test('proof both review intervals must fit the exercise and cover their own permission',()=>{
  for(const stage of ['first','second']){
    deny((t,p)=>delete p[stage].starts_at,(t,p)=>delete p[stage].expires_at,
      (t,p)=>p[stage].starts_at=time(-1),(t,p)=>p[stage].expires_at=time(600001),
      (t,p)=>p[stage].expires_at=time(14999),(t,p)=>p[stage].starts_at=p[stage].valid_until);
  }
});

test('proof each read must fall within the independently reviewed revision',()=>{
  deny((t,p)=>p.first.starts_at=time(1001),(t,p)=>p.second.starts_at=time(4001),
    (t,p)=>p.second.starts_at=time(9001));
});

test('proof expiry before the rotation completes cannot establish a policy interruption',()=>{
  for(const end of [3000,3999,4000]){
    deny((t,p)=>{
      p.first.valid_until=time(end);
      for(const read of [...t.first.body.reads,t.rotation.body.reads[0]]) read.valid_until=time(end);
    });
  }
});

test('proof accepted c4b8c85 cannot be substituted into both the review and the observations',()=>{
  const review={...plan(),deploy:'6b31855643ae95ec752047f9'};
  assert.equal(verifyProof(transcript(review),review),false);
});

// Only the exercise ID is supplied separately. These three identifiers
// are minted by randomUUID() and must match its version and variant.
for(const [kind,substitute] of [
  ['worker',(t,id)=>{t.cold.body.worker_id=id;}],
  ['request',(t,id)=>{t.interrupted.body.request_id=id;}],
  ['decision',(t,id)=>{t.warm.body.reads[0].nonce=id;}],
]){
  test('proof rejects a unique '+kind+' ID inconsistent with its generator',()=>{
    for(const id of ['00000000-0000-1000-8000-000000000001','00000000-0000-4000-7000-000000000001'])
      deny(t=>substitute(t,id));
  });
}

test('proof the reviewed exercise is independent of the worker UUID generator',()=>{
  const review={...plan(),exercise_id:'00000000-0000-1000-8000-000000000001'};
  assert.equal(verifyProof(transcript(review),review),true);
  const observed=transcript(review);
  observed.warm.body.reads[0].nonce=review.exercise_id;
  assert.equal(verifyProof(observed,review),false);
});

test('proof the accepted ef2ab93 deploy cannot be substituted in every evidence source',()=>{
  const review={...plan(),deploy:'6b31904ad78e30ad93cd3851'};
  assert.equal(verifyProof(transcript(review),review),false);
});

const encode=value=>Buffer.from(JSON.stringify(value));
function records(){
  const review=plan();
  const {commit,...responses}=transcript(review);
  return [Object.fromEntries(Object.entries(responses).map(([name,r])=>[name,encode(r)])),
    encode(commit),encode(review)];
}

test('proof the six original response records require independent stop and review bytes',()=>{
  const [responses,commit,review]=records();
  assert.equal(verifyProofRecords(responses,commit,review),true);
  assert.equal(verifyProofRecords(responses,review,commit),false);
  assert.equal(verifyProofRecords({...responses,commit},commit,review),false);
  assert.equal(verifyProofRecords(responses,commit),false);
  assert.equal(verifyProofRecords(responses,records()[1],review),false);
  for(const key of Object.keys(responses)){
    const subset={...responses};
    delete subset[key];
    assert.equal(verifyProofRecords(subset,commit,review),false);
  }
});

test('proof raw review denies pre-parsed inputs, extra data and malformed UTF-8',()=>{
  const [responses,commit,review]=records();
  for(const change of [
    b=>JSON.parse(b), b=>b.toString(), ()=>Buffer.alloc(0), b=>Buffer.concat([b,b]),
    b=>Buffer.concat([Buffer.from([0xef,0xbb,0xbf]),b]),
    b=>Buffer.concat([Buffer.from([0xff]),b]), b=>b.subarray(0,b.length-1),
    b=>Buffer.concat([b,Buffer.alloc(32769-b.length,32)]),
  ]){
    assert.equal(verifyProofRecords(responses,commit,change(review)),false);
    assert.equal(verifyProofRecords(responses,change(commit),review),false);
    for(const name of Object.keys(responses))
      assert.equal(verifyProofRecords({...responses,[name]:change(responses[name])},commit,review),false);
  }
});

// Each of these would be indistinguishable from a clean capture after
// ordinary JSON.parse. Test the actual bytes before information is lost.
for(const [name,field,replacement] of [
  ['first','"status":200','"status":403,"status":200'],
  ['rotation','"revision":2','"revision":2.0000000000000001'],
  ['second','"status":200','"status":2e2'],
  ['interrupted','"committed_at":','"committed_at":null,"committed_at":'],
  ['warm','"nonce":','"n\\u006fnce":null,"nonce":'],
  ['cold','"code":"held"','"code":"held","code":"held"'],
  ['commit','"enabled":false','"enabled":true,"enabled":false'],
  ['review','"policy_digest":','"policy_digest":null,"policy_digest":'],
]){
  test('proof raw evidence rejects ambiguous '+name+' data before correlation',()=>{
    const [responses,commit,review]=records();
    const all={...responses,commit,review};
    const original=all[name];
    const changed=Buffer.from(original.toString().replace(field,replacement));
    assert.notDeepEqual(changed,original);
    assert.deepEqual(JSON.parse(changed),JSON.parse(original));
    all[name]=changed;
    const {commit:row,review:plan,...requests}=all;
    assert.equal(verifyProofRecords(requests,row,plan),false);
  });
}

test('proof matching records must still pass all underlying correlation checks',()=>{
  const [responses,commit,review]=records();
  const cold=JSON.parse(responses.cold);
  cold.body.worker_id=JSON.parse(responses.warm).body.worker_id;
  assert.equal(verifyProofRecords({...responses,cold:encode(cold)},commit,review),false);
  assert.equal(verifyProofRecords(responses,encode({...JSON.parse(commit),enabled:true}),review),false);
  assert.equal(verifyProofRecords(responses,commit,encode({...JSON.parse(review),head:'f'.repeat(40)})),false);
});

test('proof agreeing records cannot designate an ordinary preview across the three reviewed PRs',()=>{
  for(const deploy of ['6b319740d8de4a1e26d4bb0f','6b2fbe8d091ca018ddc808d3','6b2fd57a59d534f6b7b62718']){
    const review={...plan(),deploy};
    assert.equal(verifyProof(transcript(review),review),false);
  }
});

function sample(adjust){
  const stamp={head:'a'.repeat(40),deploy:'b'.repeat(24),proofRun:randomUUID()};
  const review={...plan(),exercise_id:stamp.proofRun};
  const {commit,...responses}=transcript(review);
  adjust?.(responses);
  const originals=Object.fromEntries(Object.entries(responses).map(([name,r])=>[name,encode(r)]));
  const sourceFor=(rows=syntheticHistory())=>fixtureSource(stamp,review,rows);
  const priorFor=(rows=syntheticHistory(),unbuilt=[])=>fixtureSeal(fixtureRegister(review,rows,unbuilt));
  const checkpoint=fixtureSeal(earlierRegister(review,syntheticHistory().slice(0,-1)));
  const pinFor=(history,build=encode(stamp),plan=encode(review),unbuilt=[],priorPin=priorFor(history,unbuilt)[1],
      retained=checkpoint[1],through=review.expires_at)=>
    fixturePin(build,plan,history,unbuilt,priorPin,retained,through);
  const check=(build,history,pin,source=fixtureSeal(sourceFor()),before=priorFor(),retained=checkpoint)=>
    verifyProofUse(originals,encode(commit),encode(review),build,history,pin,...source,...before,...retained);
  return {stamp,check,pinFor,review,sourceFor,priorFor};
}

test('proof the independently supplied build must be disposable and match the entire review',()=>{
  const {stamp,check,pinFor}=sample();
  const {head,deploy}=stamp;
  const history=syntheticHistory();
  assert.equal(check(encode(stamp),history,pinFor(history)),true);
  for(const other of [{head,deploy}, {...stamp,head:'d'.repeat(40)},
    {...stamp,deploy:'e'.repeat(24)}, {...stamp,proofRun:randomUUID()},
    {...stamp,review:456},{...stamp,proofRun:null}])
    assert.equal(check(encode(other),history,pinFor(history,encode(other))),false);
});

test('proof prior ordinary or disposable deployments stay excluded with a different exercise and head',()=>{
  const {stamp,check,pinFor}=sample();
  const prior={head:'c'.repeat(40),deploy:stamp.deploy};
  for(const entry of [prior,{...prior,proofRun:randomUUID()}]){
    const history=[...syntheticHistory(),encode(entry)];
    assert.equal(check(encode(stamp),history,pinFor(history)),false);
  }
});

test('proof an exercise cannot be reused on a different deploy even without prior responses',()=>{
  const {stamp,check,pinFor}=sample();
  const previous={...stamp,deploy:'c'.repeat(24)};
  const history=[...syntheticHistory(),encode(previous)];
  assert.equal(check(encode(stamp),history,pinFor(history)),false);
});

test('proof the same source can have distinct ordinary and disposable builds',()=>{
  const {stamp,check,pinFor,sourceFor,priorFor}=sample();
  const earlier=[...syntheticHistory(),encode({head:stamp.head,deploy:'f'.repeat(24)}),
    encode({...stamp,deploy:'e'.repeat(24),proofRun:randomUUID()})];
  assert.equal(check(encode(stamp),earlier,pinFor(earlier),fixtureSeal(sourceFor(earlier)),priorFor(earlier)),true);
  const reused=[...earlier,encode(stamp)];
  assert.equal(check(encode(stamp),reused,pinFor(reused)),false);
});

test('proof missing or malformed build history cannot be treated as an empty history',()=>{
  const {stamp,check}=sample();
  const other={head:stamp.head,deploy:'d'.repeat(24)};
  for(const history of [undefined,null,{},new Array(1),[other],[encode(null)],
    [encode({...other,head:'0'.repeat(40)})],[encode({...other,deploy:'0'.repeat(24)})],
    [encode({...other,proofRun:null})],[encode({...other,extra:true})],[Buffer.from('{')]])
    assert.equal(check(encode(stamp),history),false);
  assert.equal(check(stamp,[]),false);
});

test('proof repeated deployment fields cannot conceal reuse in current or past build records',()=>{
  const {stamp,check,pinFor}=sample();
  const prefix=(id,b)=>Buffer.from('{"deploy":"'+id+'",'+JSON.stringify(b).slice(1));
  const other={head:stamp.head,deploy:'d'.repeat(24)};
  const build=prefix(other.deploy,stamp),history=syntheticHistory();
  assert.equal(check(build,history,pinFor(history,build)),false);
  const previous=[...history,prefix(stamp.deploy,other)];
  assert.equal(check(encode(stamp),previous,pinFor(previous)),false);
});

test('proof original stage map must have only six data properties with no computed reads',()=>{
  const [responses,commit,review]=records();
  let calls=0;
  const dynamic={...responses,get first(){calls++;return responses.first;}};
  const hidden=Object.defineProperty({...responses},'coldBackup',{value:responses.cold});
  for(const invalid of [dynamic,hidden,{...responses,[Symbol()]:responses.first}])
    assert.equal(verifyProofRecords(invalid,commit,review),false);
  assert.equal(calls,0);
});

test('proof the d84fb54 ordinary deploy is never valid evidence for a disposable run',()=>{
  const review={...plan(),deploy:'6b31a13b4dac0443f0d2913b'};
  assert.equal(verifyProof(transcript(review),review),false);
});

test('proof history needs an independent exact review pin',()=>{
  const {stamp,check,pinFor,review}=sample();
  const history=syntheticHistory(),build=encode(stamp),pin=pinFor(history);
  for(const invalid of [undefined,null,{},[pin],pin.toUpperCase(),pin+'\n','0'.repeat(64),
    pinFor(history,encode({...stamp,head:'e'.repeat(40)})),
    pinFor(history,build,encode({...review,exercise_id:randomUUID()}))])
    assert.equal(check(build,history,invalid),false);
});

test('proof a matching digest cannot authorize empty or incomplete known history',()=>{
  const {stamp,check,pinFor}=sample();
  const history=syntheticHistory();
  // Preserve the original minimum here. The contract suite separately
  // pins the exact current count and digest of all reviewed pairs.
  assert.ok(history.length>=12);
  for(const rows of [[],...history.map((_,i)=>history.toSpliced(i,1))])
    assert.equal(check(encode(stamp),rows,pinFor(rows)),false);
});

test('proof padding and changed known heads never satisfy the preserved minimum',()=>{
  const {stamp,check,pinFor}=sample();
  const history=syntheticHistory();
  for(const [i,row] of history.entries()){
    const entry=JSON.parse(row);
    for(const changed of [{...entry,head:stamp.head},{...entry,deploy:'e'.repeat(24)},
                           {...entry,proofRun:randomUUID()}]){
      const rows=history.with(i,encode(changed));
      assert.equal(check(encode(stamp),rows,pinFor(rows)),false);
    }
  }
});

test('proof the reviewed history covers unknown builds and exact bytes in order',()=>{
  const {stamp,check,pinFor,sourceFor,priorFor}=sample(),build=encode(stamp);
  const extra={head:'c'.repeat(40),deploy:'f'.repeat(24)};
  const history=[...syntheticHistory(),encode(extra)],pin=pinFor(history);
  const source=fixtureSeal(sourceFor(history)),before=priorFor(history);
  assert.equal(check(build,history,pin,source,before),true);
  for(const changed of [history.slice(0,-1),history.toReversed(),
    history.with(-1,encode({...extra,deploy:'e'.repeat(24)})),
    history.with(-1,Buffer.concat([encode(extra),Buffer.from('\n')]))])
    assert.equal(check(build,changed,pin,source,before),false);
  assert.equal(check(Buffer.concat([build,Buffer.from(' ')]),history,pin,source,before),false);
});

test('proof repeated prior deploys across heads or purposes deny even with a matching pin',()=>{
  const {stamp,check,pinFor}=sample();
  const other={head:stamp.head,deploy:'f'.repeat(24)};
  for(const duplicate of [other,{...other,head:'c'.repeat(40)},{...other,proofRun:randomUUID()}]){
    const history=[...syntheticHistory(),encode(other),encode(duplicate)];
    assert.equal(check(encode(stamp),history,pinFor(history)),false);
  }
});

test('proof duplicate retired exercises conflict even on two otherwise distinct builds',()=>{
  const {stamp,check,pinFor}=sample();
  const other={...stamp,deploy:'f'.repeat(24),proofRun:randomUUID()};
  const history=[...syntheticHistory(),encode(other),encode({...other,deploy:'c'.repeat(24)})];
  assert.equal(check(encode(stamp),history,pinFor(history)),false);
});

test('proof sibling ordinary deploys cannot supply entries in the 456 archive',()=>{
  const {stamp,check,pinFor}=sample();
  for(const deploy of ['6b2fbe8d091ca018ddc808d3','6b2fd57a59d534f6b7b62718']){
    const rows=[...syntheticHistory(),encode({head:stamp.head,deploy})];
    assert.equal(check(encode(stamp),rows,pinFor(rows)),false);
  }
});

test('proof inventory requires dense plain data without custom iteration or computed reads',()=>{
  const {stamp,check,pinFor}=sample();
  const history=syntheticHistory(),pin=pinFor(history);
  let reads=0;
  const hole=[...history];delete hole[0];
  const getter=Object.defineProperty([...history],0,{get(){reads++;return history[0];}});
  const custom=Object.assign([...history],{[Symbol.iterator](){reads++;return history.values();}});
  for(const rows of [hole,getter,custom,Object.defineProperty([...history],'extra',{value:1}),
    Object.defineProperty([...history],0,{enumerable:false})])
    assert.equal(check(encode(stamp),rows,pin),false);
  assert.equal(reads,0);
});

test('proof an exact pin never excuses duplicate fields or invalid build records',()=>{
  const {stamp,check,pinFor,priorFor}=sample();
  const before=priorFor();
  const valid={head:stamp.head,deploy:'d'.repeat(24)};
  const duplicate=Buffer.from('{"deploy":"'+stamp.deploy+'",'+JSON.stringify(valid).slice(1));
  for(const extra of [duplicate,encode({...valid,proofRun:null}),encode({...valid,head:'0'.repeat(40)}),
    encode({...valid,extra:0}),encode(null),Buffer.from('{')]){
    const history=[...syntheticHistory(),extra];
    assert.equal(check(encode(stamp),history,pinFor(history,undefined,undefined,[],before[1])),false);
  }
});

// Capture the independent source first. Re-pin each submitted inventory
// after modification so the separate comparison must carry the denial.
function coverage(unbuilt=[]){
  const {stamp,check,pinFor,sourceFor,priorFor}=sample();
  const extra={deploy:'c'.repeat(24),head:stamp.head,proofRun:randomUUID()};
  const ordinary={deploy:'d'.repeat(24),head:stamp.head};
  const history=[...syntheticHistory(),encode(ordinary),encode(extra)];
  const source=sourceFor(history),before=priorFor(history,unbuilt);
  const run=(rows=history,evidence=fixtureSeal(source))=>
    check(encode(stamp),rows,pinFor(rows,undefined,undefined,unbuilt,undefined,undefined,source.through),evidence,before);
  return {stamp,history,source,run,extra,ordinary};
}

test('proof inventory alone gives no coverage even with the correct prior digest',()=>{
  const {run}=coverage();
  assert.equal(run(undefined,[]),false);
});

test('proof coverage accepts distinct deployments on the same commit and unbuilt retired IDs',()=>{
  const retired=randomUUID();
  const {source,run}=coverage([retired]);
  source.exercises.records.push({deploy:null,proofRun:retired});
  source.exercises.total++;
  source.deployments.records.reverse();
  source.exercises.records.reverse();
  assert.equal(run(),true);
});

test('proof coverage bytes and their separate digest must both match exactly',()=>{
  const {run,source}=coverage(),[bytes,pin]=fixtureSeal(source);
  for(const evidence of [[bytes],[source,pin],[bytes,[pin]],[bytes,pin.toUpperCase()],
    [bytes,'0'.repeat(64)],[Buffer.concat([bytes,Buffer.from('\n')]),pin]])
    assert.equal(run(undefined,evidence),false);
});

test('proof the independent source rejects ambiguous original bytes despite matching hashes',()=>{
  const {source,run}=coverage();
  const raw=JSON.stringify(source);
  for(const candidate of ['\ufeff'+raw,raw.replace('"pr":456','"pr":456,"pr":456'),
    raw.replace('"complete":true','"complete":false,"compl\\u0065te":true'),
    raw.replace('"version":1','"version":1.0'),raw+' '.repeat(32769),raw.slice(0,-1)])
    assert.equal(run(undefined,fixtureSeal(Buffer.from(candidate))),false);
});

for(const [field,drift] of Object.entries({version:2,repository:'other/repository',branch:'main',
  pr:457,site:randomUUID(),context:'production',project:'other',build_sha256:'a'.repeat(64),review_sha256:'b'.repeat(64)})){
  test('proof source alignment requires the reviewed '+field,()=>{
    const {source,run}=coverage();
    source[field]=drift;
    assert.equal(run(),false);
    delete source[field];
    assert.equal(run(),false);
  });
}

test('proof inventory cutoff must cover even the last cold stop observation',()=>{
  const {source,run}=coverage();
  source.through=time(9400);
  assert.equal(run(),true);
  for(const invalid of [time(9399),time(9100),time(600001),null,'2000-01-01T00:00:09.4Z']){
    source.through=invalid;
    assert.equal(run(),false);
  }
});

for(const kind of ['deployments','exercises']){
  test('proof source denies incomplete or paginated '+kind,()=>{
    const {run,source}=coverage(),ledger=source[kind];
    for(const patch of [{complete:false},{complete:'true'},{complete:undefined},
        {next:'another-page'},{next:undefined},{next:''},{total:ledger.total+1},
        {total:String(ledger.total)},{records:{}},{partial:true}]){
      source[kind]={...ledger,...patch};
      assert.equal(run(),false);
    }
  });
  test('proof missing '+kind+' cannot disappear by adjusting the reported total',()=>{
    const {run,source}=coverage(),ledger=source[kind];
    for(const i of [0,ledger.total-1]){
      source[kind]={...ledger,records:ledger.records.toSpliced(i,1),total:ledger.total-1};
      assert.equal(run(),false);
    }
  });
  test('proof duplicate entries cannot pad '+kind+' back to the declared total',()=>{
    const {run,source}=coverage(),ledger=source[kind];
    ledger.records[0]=ledger.records.at(-1);
    assert.equal(run(),false);
  });
}

test('proof a prior exercise with no stamp cannot reuse the new exercise ID',()=>{
  const {stamp,run,source}=coverage();
  source.exercises.records.push({deploy:null,proofRun:stamp.proofRun});
  source.exercises.total++;
  assert.equal(run(),false);
});

test('proof a retired exercise may not be assigned to the wrong historical deployment',()=>{
  const {ordinary,run,source}=coverage();
  source.exercises.records[0].deploy=ordinary.deploy;
  assert.equal(run(),false);
});

test('proof invalid reservation identifiers cannot be treated as unassigned history',()=>{
  const {run,source}=coverage();
  const r={deploy:null,proofRun:randomUUID()};
  source.exercises.records.push(r);
  source.exercises.total++;
  for(const id of [null,'',undefined,'00000000-0000-0000-0000-000000000000',[randomUUID()]]){
    r.proofRun=id;
    assert.equal(run(),false);
  }
});

test('proof a retired disposable build cannot be reclassified as ordinary',()=>{
  const {run,history,extra}=coverage();
  assert.equal(run(history.with(-1,encode({head:extra.head,deploy:extra.deploy}))),false);
});

test('proof dropping a same-head rebuild fails even when the submitted list is freshly pinned',()=>{
  const {run,history}=coverage();
  assert.equal(run(history.toSpliced(-2,1)),false);
});

test('proof changing an unknown deployment or commit fails even with a new inventory pin',()=>{
  const {history,ordinary,run}=coverage();
  for(const drift of [{head:'e'.repeat(40)},{deploy:'e'.repeat(24)},{proofRun:randomUUID()}])
    assert.equal(run(history.with(-2,encode({...ordinary,...drift}))),false);
});

test('proof a source cannot conceal a second deployment of an exercise',()=>{
  const {source,extra,ordinary,run}=coverage();
  source.deployments.records.find(r=>r.deploy===ordinary.deploy).proofRun=extra.proofRun;
  assert.equal(run(),false);
});

test('proof an extra stamp without a corresponding deployment is inconclusive',()=>{
  const {history,run,ordinary}=coverage();
  assert.equal(run([...history,encode({...ordinary,deploy:'e'.repeat(24)})]),false);
});

test('proof deployment metadata must explicitly distinguish ordinary and disposable roles',()=>{
  const {source,run}=coverage();
  const row=source.deployments.records[0];
  for(const proofRun of [undefined,'',false,'ordinary']){
    row.proofRun=proofRun;
    assert.equal(run(),false);
  }
});

test('proof coverage rejects a published or ambiguous source row even on the current build',()=>{
  for(const index of [0,-1]){
    const {source,run}=coverage();
    const row=source.deployments.records.at(index);
    for(const published_at of [time(3000),undefined,false]){
      row.published_at=published_at;
      assert.equal(run(),false);
    }
  }
});

test('proof a source for another exercise cannot be transplanted onto this review',()=>{
  const first=coverage(),second=coverage();
  assert.equal(second.run(undefined,fixtureSeal(first.source)),false);
});

// The independent review inventory also covers reservations that never
// produced a build. Seal it once, then change only the later source.
function checkpoint(retired=[randomUUID(),randomUUID()]){
  const {stamp,review,pinFor,sourceFor,check,priorFor}=sample();
  const history=syntheticHistory();
  const source=sourceFor(history);
  for(const proofRun of retired) source.exercises.records.push({deploy:null,proofRun});
  const pin=pinFor(history,undefined,undefined,retired),before=priorFor(history,retired);
  function compare(){
    source.exercises.total=source.exercises.records.length;
    return check(encode(stamp),history,pin,fixtureSeal(source),before);
  }
  return {stamp,review,history,source,retired,compare,check};
}

test('proof the deployment-only v1 inventory pin cannot attest to retired reservations',()=>{
  const {stamp,review,check,sourceFor}=sample();
  const history=syntheticHistory(),sha=bytes=>hash('sha256',bytes);
  const legacy=sha(JSON.stringify(['rva456-history-v1',sha(encode(stamp)),sha(encode(review)),
    history.length,history.map(sha)]));
  assert.equal(check(encode(stamp),history,legacy,fixtureSeal(sourceFor(history))),false);
});

test('proof prior reservations survive reordered independent exports',()=>{
  const {source,compare}=checkpoint();
  assert.equal(compare(),true);
  source.exercises.records.reverse();
  source.deployments.records.reverse();
  assert.equal(compare(),true);
});

test('proof a missing retired ID cannot disappear by reducing the independent total',()=>{
  const {source,compare}=checkpoint();
  source.exercises.records.pop();
  assert.equal(compare(),false);
});

test('proof removal of every unbuilt reservation fails even with complete deployment coverage',()=>{
  const {source,compare}=checkpoint();
  source.exercises.records=source.exercises.records.filter(row=>row.deploy!==null);
  assert.equal(compare(),false);
});

test('proof an added unreviewed reservation makes the comparison inconclusive',()=>{
  const {source,compare}=checkpoint([]);
  source.exercises.records.push({deploy:null,proofRun:randomUUID()});
  assert.equal(compare(),false);
});

test('proof a same-count replacement of a retired ID fails after an independent reseal',()=>{
  const {source,compare}=checkpoint();
  source.exercises.records.at(-1).proofRun=randomUUID();
  assert.equal(compare(),false);
});

test('proof a previously unbuilt ID cannot return as the proposed exercise',()=>{
  const {stamp,check,pinFor,sourceFor}=sample();
  const history=syntheticHistory();
  const pin=pinFor(history,undefined,undefined,[stamp.proofRun]);
  assert.equal(check(encode(stamp),history,pin,fixtureSeal(sourceFor(history))),false);
});

test('proof a duplicate in the prior reservation list cannot collapse to a single entry',()=>{
  const retired=randomUUID();
  const {source,compare}=checkpoint([retired,retired]);
  source.exercises.records.pop();
  assert.equal(compare(),false);
});

for(const [label,change] of [
  ['request', (r,id)=>{r.first.body.request_id=id;}],
  ['worker', (r,id)=>{r.cold.body.worker_id=id;}],
  ['decision', (r,id)=>{r.warm.body.reads[0].nonce=id;}],
]){
  for(const assigned of [false,true]){
    test('proof '+(assigned?'prior deployed':'unbuilt')+' exercise IDs cannot supply fresh '+label+' evidence',()=>{
      const retired=randomUUID();
      const {stamp,check,pinFor,sourceFor,priorFor}=sample(responses=>change(responses,retired));
      const history=syntheticHistory();
      if(assigned) history.push(encode({head:stamp.head,deploy:'f'.repeat(24),proofRun:retired}));
      const source=sourceFor(history);
      if(!assigned){
        source.exercises.records.push({deploy:null,proofRun:retired});
        source.exercises.total++;
      }
      const pin=pinFor(history,undefined,undefined,assigned?[]:[retired]);
      assert.equal(check(encode(stamp),history,pin,fixtureSeal(source),priorFor(history,assigned?[]:[retired])),false);
    });
  }
}

// Preserve a separate earlier register, then independently regenerate both
// later inputs. New matching hashes must not erase the earlier observations.
function lineage(){
  const {stamp,review,check,sourceFor,pinFor}=sample();
  const retired=randomUUID();
  const normal={head:stamp.head,deploy:'c'.repeat(24)};
  const used={head:stamp.head,deploy:'d'.repeat(24),proofRun:randomUUID()};
  const prior=[...syntheticHistory(),encode(normal),encode(used)];
  const register=fixtureRegister(review,prior,[retired]);
  const before=fixtureSeal(register);
  function compare(rows=prior,unused=[retired],earlier=before){
    const source=sourceFor(rows);
    for(const proofRun of unused) source.exercises.records.push({deploy:null,proofRun});
    source.exercises.total=source.exercises.records.length;
    return check(encode(stamp),rows,pinFor(rows,undefined,undefined,unused,earlier[1]),fixtureSeal(source),earlier);
  }
  return {register,before,stamp,normal,used,prior,retired,compare};
}

test('proof earlier register permits an independent export order and same-commit rebuilds',()=>{
  const {register,compare}=lineage();
  assert.equal(compare(),true);
  register.records.reverse();
  assert.equal(compare(undefined,undefined,fixtureSeal(register)),true);
});

test('proof earlier register is mandatory even with two matching later digests',()=>{
  const {compare,before:[bytes,pin]}=lineage();
  for(const invalid of [[],[bytes],[null,pin],[bytes,pin.toUpperCase()],[bytes,[pin]],
    [Buffer.concat([bytes,Buffer.from(' ')]),pin],[bytes,'0'.repeat(64)]])
    assert.equal(compare(undefined,undefined,invalid),false);
});

for(const [name,patch] of [
  ['partial export',{complete:false}],['unfinished page',{next:'more'}],
  ['different site',{site:randomUUID()}],['sibling review',{pr:458}],
  ['wrong project',{project:'different'}],['hosted branch',{branch:'main'}],
  ['unexpected context',{context:'branch-deploy'}],['unrelated repository',{repository:'other/app'}],
  ['future version',{version:2}],['extra field',{overrides:true}],
  ['equal cutoff',{through:time(0)}],['later cutoff',{through:time(1)}],
  ['ambiguous cutoff',{through:'1969-12-31T23:59:59Z'}],['incorrect count',{total:1}],
]){
  test('proof earlier register denies '+name+' despite a matching digest',()=>{
    const {register,compare}=lineage();
    assert.equal(compare(undefined,undefined,fixtureSeal({...register,...patch})),false);
  });
}

test('proof earlier register requires unique bounded UTF-8 records before matching',()=>{
  const {register,compare}=lineage();
  const raw=JSON.stringify(register);
  for(const text of [raw.replace('"pr":456','"pr":457,"pr":456'),raw.replace('"version":1','"version":1.0'),
      '\ufeff'+raw,raw.slice(0,-1),raw+' '.repeat(32769)])
    assert.equal(compare(undefined,undefined,fixtureSeal(Buffer.from(text))),false);
});

for(const [name,mutate] of [
  ['a published preview',r=>r.records[0].published_at=time(-5)],
  ['a duplicated row',r=>r.records.push(r.records[0])],
  ['a duplicated retired reservation',r=>r.records.push(r.records.at(-1))],
  ['a missing reservation',r=>r.records.pop()],
  ['an unexpected row field',r=>r.records[0].extra=true],
  ['an unassigned reservation with a commit',r=>r.records.at(-1).head='e'.repeat(40)],
  ['the proposed deploy in prior use',(r,s)=>r.records.push({...s,published_at:null})],
  ['the proposed ID already reserved',(r,s)=>r.records.at(-1).proofRun=s.proofRun],
]){
  test('proof earlier register denies '+name,()=>{
    const {register,stamp,compare}=lineage();
    mutate(register,stamp);
    register.total=register.records.length;
    assert.equal(compare(undefined,undefined,fixtureSeal(register)),false);
  });
}

for(const [name,revise] of [
  ['a missing same-commit rebuild',f=>[f.prior.toSpliced(-2,1)]],
  ['a reassigned commit',f=>[f.prior.with(-1,encode({...f.used,head:'f'.repeat(40)}))]],
  ['a replaced preview ID',f=>[f.prior.with(-2,encode({...f.normal,deploy:'f'.repeat(24)}))]],
  ['an omitted disposable build',f=>[f.prior.slice(0,-1)]],
  ['a retired run relabelled ordinary',f=>[f.prior.with(-1,encode({head:f.used.head,deploy:f.used.deploy}))]],
  ['a reassigned exercise',f=>[f.prior.with(-1,encode({...f.used,proofRun:randomUUID()}))]],
  ['a retired ID attached to another build',f=>[f.prior.with(-2,encode({...f.normal,proofRun:f.retired})),[]]],
  ['an extra unreviewed prior build',f=>[[...f.prior,encode({...f.normal,deploy:'f'.repeat(24)})]]],
  ['a missing unbuilt reservation',f=>[f.prior,[]]],
  ['a swapped unbuilt reservation',f=>[f.prior,[randomUUID()]]],
]){
  test('proof earlier register rejects jointly revised coverage with '+name,()=>{
    const f=lineage();
    assert.equal(f.compare(...revise(f)),false);
  });
}

// Both exports agree, including a fresh earlier register. A prior sibling
// deployment must still be excluded independently of those submitted rows.
for(const deploy of ["6b2fb44c8d378eec311eec11","6b2fb4a5948beb8cc4236d0e","6b2fd39a05b56f40f9c57547"]){
  for(const lane of ['ordinary','disposable']){
    test('proof archive refuses a consistent '+lane+' claim on sibling '+deploy,()=>{
      const {stamp,check,pinFor,sourceFor,priorFor}=sample();
      const prior={head:stamp.head,deploy};
      if(lane==='disposable') prior.proofRun=randomUUID();
      const rows=[...syntheticHistory(),encode(prior)];
      assert.equal(check(encode(stamp),rows,pinFor(rows),fixtureSeal(sourceFor(rows)),priorFor(rows)),false);
    });
  }
}

// Capture the inventory attestation before a second independently hashed
// copy of the pre-exercise register is offered for the same exercise.
for(const [name,replace] of [
  ['an earlier cutoff',r=>{r.through=time(-50000);return encode(r);}],
  ['a new row order',r=>{r.records.reverse();return encode(r);}],
  ['a reformatted record',r=>Buffer.from(JSON.stringify(r,null,2))],
  ['a trailing line break',r=>Buffer.concat([encode(r),Buffer.from('\n')])],
]){
  test('proof sealed inventory cannot be paired with '+name+' under a different prior digest',()=>{
    const {stamp,check,pinFor,sourceFor,priorFor,review}=sample();
    const rows=syntheticHistory(),prior=priorFor(rows);
    const bound=pinFor(rows,undefined,undefined,[],prior[1]);
    const source=fixtureSeal(sourceFor(rows));
    assert.equal(check(encode(stamp),rows,bound,source,prior),true);
    const alternate=fixtureSeal(replace(fixtureRegister(review,rows)));
    assert.notEqual(alternate[1],prior[1]);
    assert.equal(check(encode(stamp),rows,bound,source,alternate),false);
    const fresh=pinFor(rows,undefined,undefined,[],alternate[1]);
    assert.equal(check(encode(stamp),rows,fresh,source,alternate),true);
  });
}

test('proof sealed inventory rejects a legacy v2 digest without the retained register',()=>{
  const {stamp,review,check}=sample(),rows=syntheticHistory(),sha=bytes=>hash('sha256',bytes);
  const old=sha(JSON.stringify(['rva456-history-v2',sha(encode(stamp)),sha(encode(review)),
    rows.length,rows.map(sha),[]]));
  assert.equal(check(encode(stamp),rows,old),false);
});

test('proof 2c3ee46 history cannot omit the parent even when both snapshots agree',()=>{
  const {stamp,check,pinFor,sourceFor,priorFor}=sample();
  const rows=syntheticHistory().filter(b=>JSON.parse(b).deploy!=='6b31d027d78e30ad93e0a9a9');
  assert.equal(check(encode(stamp),rows,pinFor(rows),fixtureSeal(sourceFor(rows)),priorFor(rows)),false);
});

test('proof 2c3ee46 history rejects an otherwise consistent exercise on the preceding preview',()=>{
  const review={...plan(),head:'2c3ee462ce0c42887d4cfafc316fe781b3bc16c2',deploy:'6b31d027d78e30ad93e0a9a9'};
  assert.equal(verifyProof(transcript(review),review),false);
});

test('proof 246c1a1 history cannot omit the parent even when both snapshots agree',()=>{
  const {stamp,check,pinFor,sourceFor,priorFor}=sample();
  const rows=syntheticHistory().filter(b=>JSON.parse(b).deploy!=='6b31d8e6a71a75f353ac4db8');
  assert.equal(check(encode(stamp),rows,pinFor(rows),fixtureSeal(sourceFor(rows)),priorFor(rows)),false);
});

test('proof 246c1a1 history rejects an otherwise consistent exercise on the preceding preview',()=>{
  const review={...plan(),head:'246c1a1579715b6c6dceccad682c81a364a2dbe6',deploy:'6b31d8e6a71a75f353ac4db8'};
  assert.equal(verifyProof(transcript(review),review),false);
});

test('proof d0a7df3 history cannot omit the parent even when both snapshots agree',()=>{
  const {stamp,check,pinFor,sourceFor,priorFor}=sample();
  const rows=syntheticHistory().filter(b=>JSON.parse(b).deploy!=='6b31e32a20eb6bdbb97e4959');
  assert.equal(check(encode(stamp),rows,pinFor(rows),fixtureSeal(sourceFor(rows)),priorFor(rows)),false);
});

test('proof d0a7df3 history rejects an otherwise consistent exercise on the preceding preview',()=>{
  const review={...plan(),head:'d0a7df3437a119e424d649ee94063b02d05be480',deploy:'6b31e32a20eb6bdbb97e4959'};
  assert.equal(verifyProof(transcript(review),review),false);
});

test('proof 0a0a5e7 history cannot omit the parent even when both snapshots agree',()=>{
  const {stamp,check,pinFor,sourceFor,priorFor}=sample();
  const rows=syntheticHistory().filter(b=>JSON.parse(b).deploy!=='6b31eb64c7278dfe2d6211a2');
  assert.equal(check(encode(stamp),rows,pinFor(rows),fixtureSeal(sourceFor(rows)),priorFor(rows)),false);
});

test('proof 0a0a5e7 history rejects an otherwise consistent exercise on the preceding preview',()=>{
  const review={...plan(),head:'0a0a5e710baa1e61ab717dbd28fa60829b74f7d8',deploy:'6b31eb64c7278dfe2d6211a2'};
  assert.equal(verifyProof(transcript(review),review),false);
});

// Capture observations before composing either the pre-exercise register or
// the final coverage record. Neither later export may rewrite the checkpoint.
function earlierRegister(review,rows,unused){
  const saved=fixtureRegister(review,rows,unused);
  saved.through=new Date(Date.parse(saved.through)-86400000).toISOString();
  return saved;
}
function witness(){
  const {stamp,review,check,sourceFor,priorFor,pinFor}=sample();
  const ordinary={head:stamp.head,deploy:'c'.repeat(24)};
  const prior={head:stamp.head,deploy:'d'.repeat(24),proofRun:randomUUID()};
  const retired=randomUUID(),other=randomUUID();
  const rows=[...syntheticHistory(),encode(ordinary),encode(prior)];
  const checkpoint=earlierRegister(review,rows,[retired,other]);
  const sealed=fixtureSeal(checkpoint);
  function compare(history=rows,unused=[retired,other],saved=sealed,pin=saved[1]){
    const source=sourceFor(history);
    for(const proofRun of unused) source.exercises.records.push({deploy:null,proofRun});
    source.exercises.total=source.exercises.records.length;
    const before=priorFor(history,unused);
    return check(encode(stamp),history,pinFor(history,undefined,undefined,unused,before[1],pin),
      fixtureSeal(source),before,saved);
  }
  return {stamp,review,ordinary,prior,retired,other,rows,checkpoint,sealed,compare};
}

test('proof checkpoint permits reorder and later same-head additions without dropping any prior use',()=>{
  const {compare,rows,stamp}=witness();
  assert.equal(compare(),true);
  assert.equal(compare([...rows].reverse()),true);
  assert.equal(compare([...rows,encode({head:stamp.head,deploy:'e'.repeat(24)})]),true);
});
for(const [label,change] of [
  ['omit unlisted ordinary preview',({rows})=>[rows.toSpliced(-2,1)]],
  ['omit unlisted disposable preview',({rows})=>[rows.slice(0,-1)]],
  ['omit both unlisted previews',({rows})=>[rows.slice(0,-2)]],
  ['move a disposable preview to another ID',({rows,prior})=>[[...rows.slice(0,-1),encode({...prior,deploy:'e'.repeat(24)})]]],
  ['replace the earlier head',({rows,prior})=>[[...rows.slice(0,-1),encode({...prior,head:'f'.repeat(40)})]]],
  ['replace the earlier exercise',({rows,prior})=>[[...rows.slice(0,-1),encode({...prior,proofRun:randomUUID()})]]],
  ['relabel a disposable preview as ordinary',({rows,prior})=>[[...rows.slice(0,-1),encode({deploy:prior.deploy,head:prior.head})]]],
  ['relabel an ordinary preview as disposable',({rows,ordinary})=>[rows.toSpliced(-2,1,encode({...ordinary,proofRun:randomUUID()}))]],
  ['drop an abandoned reservation',({rows,other})=>[rows,[other]]],
  ['replace an abandoned reservation',({rows,other})=>[rows,[other,randomUUID()]]],
  ['turn an abandoned reservation into a build',({rows,stamp,retired,other})=>
    [[...rows,encode({...stamp,deploy:'e'.repeat(24),proofRun:retired})],[other]]],
  ['turn a completed exercise into a reservation',({rows,prior,retired,other})=>[rows.slice(0,-1),[retired,other,prior.proofRun]]],
  ['swap a used and an abandoned ID',({rows,prior,retired,other})=>
    [[...rows.slice(0,-1),encode({...prior,proofRun:retired})],[prior.proofRun,other]]],
  ['erase history while maintaining the same totals',({rows,stamp})=>
    [[...rows.slice(0,-2),encode({head:stamp.head,deploy:'e'.repeat(24)}),
      encode({...stamp,deploy:'f'.repeat(24),proofRun:randomUUID()})],[randomUUID(),randomUUID()]]],
]) test('proof checkpoint rejects matching later exports that '+label,()=>{
  const f=witness();
  assert.equal(f.compare(...change(f)),false);
});

for(const [label,mutate] of [
  ['wrong branch',c=>c.branch='main'],['wrong project',c=>c.project='unrelated'],
  ['wrong preview',c=>c.pr=457],['wrong site',c=>c.site=randomUUID()],
  ['wrong context',c=>c.context='production'],['incomplete source',c=>c.complete=false],
  ['more pages',c=>c.next='cursor'],['unmatched count',c=>c.total++],
  ['empty source',c=>{c.records=[];c.total=0;}],
  ['duplicate deployment',c=>c.records[1]=c.records[0]],
  ['duplicate reservation',c=>c.records[c.total-1]=c.records.at(-2)],
  ['extra field',c=>c.records[0].extra=true],['published row',c=>c.records[0].published_at=c.through],
  ['missing null',c=>delete c.records.at(-1).deploy],['ambiguous cutoff',c=>c.through=c.through.slice(0,-1)],
  ['identical register cutoff',(c,f)=>c.through=fixtureRegister(f.review,f.rows).through],
  ['post-exercise cutoff',(c,f)=>c.through=f.review.expires_at],
  ['candidate deployment as ordinary',(c,f)=>c.records[0]={...c.records[0],head:f.stamp.head,deploy:f.stamp.deploy}],
  ['candidate reusing an abandoned reservation',(c,f)=>c.records.at(-1).proofRun=f.stamp.proofRun],
]) test('proof checkpoint rejects independently sealed '+label,()=>{
  const f=witness();
  mutate(f.checkpoint,f);
  assert.equal(f.compare(undefined,undefined,fixtureSeal(f.checkpoint)),false);
});

test('proof checkpoint requires the raw bytes and separate digest',()=>{
  const {sealed:[bytes,pin],compare}=witness();
  for(const invalid of [[],[bytes],[null,pin],[bytes,'0'.repeat(64)],[Buffer.concat([bytes,Buffer.from(' ')]),pin],
    fixtureSeal(Buffer.alloc(32769,32)),fixtureSeal(Buffer.from('{"version":1,'+bytes.toString().slice(1)))])
    assert.equal(compare(undefined,undefined,invalid),false);
});

test('proof checkpoint pin binds the cutoff even for otherwise identical earlier rows',()=>{
  const {sealed,checkpoint,compare}=witness();
  checkpoint.through=new Date(Date.parse(checkpoint.through)-1).toISOString();
  const alternate=fixtureSeal(checkpoint);
  assert.equal(compare(undefined,undefined,alternate),true);
  assert.equal(compare(undefined,undefined,alternate,sealed[1]),false);
});

test('proof checkpoint rejects legacy inventory v3 with no checkpoint commitment',()=>{
  const {stamp,review,check,priorFor}=sample(),rows=syntheticHistory(),sha=bytes=>hash('sha256',bytes);
  const old=sha(JSON.stringify(['rva456-history-v3',priorFor()[1],sha(encode(stamp)),sha(encode(review)),
    rows.length,rows.map(sha),[]]));
  assert.equal(check(encode(stamp),rows,old),false);
});

test('proof abe2823 history cannot omit the parent even when both snapshots agree',()=>{
  const {stamp,check,pinFor,sourceFor,priorFor}=sample();
  const rows=syntheticHistory().filter(b=>JSON.parse(b).deploy!=='6b31f57b048f759d8874c4eb');
  assert.equal(check(encode(stamp),rows,pinFor(rows),fixtureSeal(sourceFor(rows)),priorFor(rows)),false);
});

test('proof abe2823 history rejects an otherwise consistent exercise on the preceding preview',()=>{
  const review={...plan(),head:'abe2823da2319371796f4ad858159f5f6beea4e5',deploy:'6b31f57b048f759d8874c4eb'};
  assert.equal(verifyProof(transcript(review),review),false);
});

// An independently reviewed endpoint for history coverage may be earlier
// than expiry. Renewing the coverage digest cannot move that endpoint.
for(const [kind,cutoff,changed] of [
  ['ordinary',600000,9400],['ordinary',9400,600000],
  ['disposable',600000,599999],['disposable',9400,9401],
  ['abandoned',600000,9400],['abandoned',9400,600000],
]){
  test('proof retained cutoff rejects changed '+kind+' coverage from '+cutoff+' to '+changed,()=>{
    const {stamp,check,pinFor,priorFor,sourceFor}=sample();
    const rows=syntheticHistory(),unused=[];
    if(kind==='abandoned') unused.push(randomUUID());
    else rows.push(encode({head:stamp.head,deploy:'e'.repeat(24),
      ...(kind==='disposable'?{proofRun:randomUUID()}:{})}));
    const source=sourceFor(rows),before=priorFor(rows,unused);
    for(const proofRun of unused) source.exercises.records.push({deploy:null,proofRun});
    source.exercises.total=source.exercises.records.length;
    const pin=ms=>pinFor(rows,undefined,undefined,unused,before[1],undefined,time(ms));
    const compare=seal=>check(encode(stamp),rows,seal,fixtureSeal(source),before);
    source.through=time(cutoff);
    const original=pin(cutoff);
    assert.equal(compare(original),true);
    source.through=time(changed);
    assert.equal(compare(original),false);
    assert.equal(compare(pin(changed)),true);
  });
}
test('proof retained cutoff rejects a legacy v4 inventory without an end time',()=>{
  const {stamp,review,check,priorFor}=sample(),rows=syntheticHistory(),sha=bytes=>hash('sha256',bytes);
  const old=sha(JSON.stringify(['rva456-history-v4',fixtureSeal(earlierRegister(review,rows.slice(0,-1)))[1],
    priorFor()[1],sha(encode(stamp)),sha(encode(review)),rows.length,rows.map(sha),[]]));
  assert.equal(check(encode(stamp),rows,old),false);
});

for(const part of ['checkpoint','register','coverage','earlier stamp','candidate stamp']){
  test('proof retained bytes exclude concurrent shared storage for '+part,()=>{
    const {stamp,check,pinFor,sourceFor,priorFor,review}=sample();
    const history=syntheticHistory(),prior=priorFor(history);
    const coverage=fixtureSeal(sourceFor(history)),saved=fixtureSeal(earlierRegister(review,history.slice(0,-1)));
    const shared=bytes=>{
      const result=new Uint8Array(new SharedArrayBuffer(bytes.length));
      result.set(bytes);
      return result;
    };
    const pin=pinFor(history);
    let build=encode(stamp);
    if(part==='candidate stamp') build=shared(build);
    if(part==='earlier stamp') history[0]=shared(history[0]);
    if(part==='coverage') coverage[0]=shared(coverage[0]);
    if(part==='register') prior[0]=shared(prior[0]);
    if(part==='checkpoint') saved[0]=shared(saved[0]);
    assert.equal(check(build,history,pin,coverage,prior,saved),false);
  });
}
test('proof retained bytes refuse a computed history collection without reading its properties',()=>{
  const {stamp,check,pinFor}=sample();
  const rows=syntheticHistory(),pin=pinFor(rows);
  let reads=0;
  const list=new Proxy(rows,{get(target,key){reads++;return target[key];}});
  assert.equal(check(encode(stamp),list,pin),false);
  assert.equal(reads,0);
});

// Raw, independent snapshots in chronological order. Only the synthetic
// fixture knows the source before submission. No proof is reconstructed
// from the latest record in the verifier.
function checkpointSeries(){
  const f=witness();
  const at=(ms,rows,unused)=>({...fixtureRegister(f.review,rows,unused),through:time(ms)});
  const captures=[
    at(-4000,syntheticHistory(),[]),
    at(-3000,f.rows,[f.retired]),
    at(-2000,f.rows,[f.retired,f.other]),
    at(-1000,[...f.rows].reverse(),[f.other,f.retired]),
  ];
  const seal=bytes=>hash('sha256',JSON.stringify(['rva456-checkpoints-v1',bytes.map(b=>hash('sha256',b))]));
  const compare=(bytes=captures.map(encode),pin=seal(bytes))=>f.compare(undefined,undefined,[bytes,pin]);
  return {...f,captures,seal,compare};
}

test('proof series allows growing history, late same-head builds and stable abandoned reservations',()=>{
  const {compare,captures}=checkpointSeries();
  assert.equal(compare(),true);
  assert.equal(compare(captures.slice(1,3).map(encode)),true);
});

for(const [label,revise] of [
  ['ordinary build omitted then restored',c=>c.records.splice(-4,1)],
  ['disposable build omitted then restored',c=>c.records.splice(-3,1)],
  ['abandoned reservation omitted then restored',c=>c.records.splice(-2,1)],
  ['retired reservation reassigned then restored',c=>c.records.at(-2).proofRun=randomUUID()],
  ['unlisted ordinary preview changes head',c=>c.records.at(-4).head='e'.repeat(40)],
  ['disposable exercise ID changes',c=>c.records.at(-3).proofRun=randomUUID()],
  ['temporary deployment of an abandoned ID',c=>Object.assign(c.records.at(-2),{head:'a'.repeat(40),deploy:'f'.repeat(24)})],
  ['temporary reclassification of an ordinary preview',c=>c.records.at(-4).proofRun=randomUUID()],
  ['temporary reclassification of a disposable preview',c=>c.records.at(-3).proofRun=null],
  ['candidate already reserved', (c,f)=>c.records.at(-1).proofRun=f.stamp.proofRun],
  ['unlisted build seen only once',c=>c.records.push({head:'e'.repeat(40),deploy:'1'.repeat(24),proofRun:null,published_at:null})],
  ['abandoned reservation seen only once',c=>c.records.push({head:null,deploy:null,proofRun:randomUUID(),published_at:null})],
  ['published between captures',c=>c.records.at(-4).published_at=c.through],
  ['wrong project',c=>c.project='other'],
  ['wrong PR',c=>c.pr=457],
  ['partial capture',c=>c.complete=false],
  ['uncleared cursor',c=>c.next='more'],
  ['repeated cutoff',c=>c.through=time(-3000)],
  ['out of order cutoff',c=>c.through=time(-900)],
  ['invocation after review started',c=>c.through=time(42)],
]){
  test('proof series rejects '+label+' despite matching final register and coverage',()=>{
    const f=checkpointSeries(),middle=f.captures[2];
    revise(middle,f);
    middle.total=middle.records.length;
    assert.equal(f.compare(),false);
  });
}

test('proof series binds every original byte and its position to the approved pin',()=>{
  const {captures,compare,seal}=checkpointSeries();
  const bytes=captures.map(encode),pin=seal(bytes);
  for(const [i,original] of bytes.entries()){
    const reencoded=bytes.with(i,Buffer.concat([original,Buffer.from('\n')]));
    assert.equal(compare(reencoded,pin),false);
    assert.equal(compare(reencoded),true);
    assert.equal(compare(bytes.toSpliced(i,1),pin),false);
  }
  assert.equal(compare([...bytes].reverse(),pin),false);
  assert.equal(compare([...bytes].reverse()),false);
  assert.equal(compare([bytes[0]],hash('sha256',bytes[0])),false);
});

test('proof series excludes truncated, shared and ambiguous evidence in the middle',()=>{
  const {captures,compare}=checkpointSeries(),bytes=captures.map(encode),original=bytes[2];
  const shared=new Uint8Array(new SharedArrayBuffer(original.length));
  shared.set(original);
  for(const invalid of [shared,original.subarray(0,-1),Buffer.alloc(32769,32),
    Buffer.from('{"total":1,'+original.toString().slice(1)),Buffer.concat([Buffer.from([0xef,0xbb,0xbf]),original])])
    assert.equal(compare(bytes.with(2,invalid)),false);
});

test('proof series refuses indirect or incomplete lists without evaluating records',()=>{
  const {captures,compare,seal}=checkpointSeries(),bytes=captures.map(encode),pin=seal(bytes);
  let reads=0;
  const hole=[...bytes];delete hole[2];
  const getter=Object.defineProperty([...bytes],2,{get(){reads++;return bytes[2];}});
  const proxy=new Proxy(bytes,{get(target,key){reads++;return target[key];}});
  for(const invalid of [hole,getter,proxy,Object.assign([...bytes],{extra:1}),[],null])
    assert.equal(compare(invalid,pin),false);
  assert.equal(reads,0);
});

test('proof series never silently truncates an oversized capture set',()=>{
  const {captures,compare}=checkpointSeries();
  const bytes=Array.from({length:33},(_,i)=>encode({...captures[0],through:time(i-100)}));
  assert.equal(compare(bytes.slice(0,32)),true);
  assert.equal(compare(bytes),false);
});

test('proof 60822f2 history cannot omit the parent even when both snapshots agree',()=>{
  const {stamp,check,pinFor,sourceFor,priorFor}=sample();
  const rows=syntheticHistory().filter(b=>JSON.parse(b).deploy!=='6b31feec053852fb2a4c64b1');
  assert.equal(check(encode(stamp),rows,pinFor(rows),fixtureSeal(sourceFor(rows)),priorFor(rows)),false);
});

test('proof 60822f2 history rejects an otherwise consistent exercise on the preceding preview',()=>{
  const review={...plan(),head:'60822f2012f954e608f3e58ea294bf6c06fb2869',deploy:'6b31feec053852fb2a4c64b1'};
  assert.equal(verifyProof(transcript(review),review),false);
});

// Multiple fictional exercises can each be internally consistent while
// the second history has quietly lost an earlier observation.
function seriesCase(){
  const unlisted={head:'a'.repeat(40),deploy:'e'.repeat(24)};
  const retired=randomUUID();
  const builds=['b','c','d'].map(ch=>({head:unlisted.head,deploy:ch.repeat(24),proofRun:randomUUID()}));
  function bundle(index,{past=builds.slice(0,index),extra=[unlisted],unused=[retired],candidate=builds[index],
      shift=index*172800000,adjust=()=>{},checkpoint}={}){
    const offset=obj=>JSON.parse(JSON.stringify(obj),(_,v)=>
      typeof v==='string' && /^\d{4}-.*Z$/.test(v)?time(Date.parse(v)+shift):v);
    const review=offset({...plan(),deploy:candidate.deploy,exercise_id:candidate.proofRun});
    const {commit,...responses}=offset(transcript(review));
    adjust(responses);
    const originals=Object.fromEntries(Object.entries(responses).map(([k,v])=>[k,encode(v)]));
    const history=[...syntheticHistory(),...[...extra,...past].map(encode)];
    const coverage=fixtureSource(candidate,review,history);
    for(const proofRun of unused) coverage.exercises.records.push({proofRun,deploy:null});
    coverage.exercises.total=coverage.exercises.records.length;
    const before=fixtureSeal(fixtureRegister(review,history,unused));
    const saved=fixtureSeal(checkpoint??earlierRegister(review,history,unused));
    const pin=fixturePin(encode(candidate),encode(review),history,unused,before[1],saved[1]);
    const b=[originals,encode(commit),encode(review),encode(candidate),history,pin,
      ...fixtureSeal(coverage),...before,...saved];
    assert.equal(verifyProofUse(...b),true,'each standalone review must pass first');
    return b;
  }
  const first=bundle(0);
  const original=JSON.parse(first[0].cold).body;
  return {first,bundle,builds,unlisted,retired,original};
}

function sequenceDigest(runs,observed){
  const sha=b=>hash('sha256',b);
  const parts=runs.map(b=>[b[5],b[7],sha(b[1]),
    ...['first','rotation','second','interrupted','warm','cold'].map(k=>sha(b[0][k]))]);
  if(Array.isArray(observed)) return sha(JSON.stringify(['rva456-observed-history-v1',observed.map(sha),parts]));
  return sha(JSON.stringify(observed?['rva456-observed-v1',sha(observed),parts]:
    ['rva456-sequence-v1',parts]));
}

test('proof series retains an unlisted same-head rebuild and an abandoned reservation across three uses',()=>{
  const {first,bundle,unlisted,retired}=seriesCase();
  const extra={...unlisted,deploy:'f'.repeat(24)},added=randomUUID();
  const runs=[first,bundle(1,{extra:[extra,unlisted],unused:[retired,added]}),
    bundle(2,{extra:[unlisted,extra],unused:[added,retired]})];
  assert.ok(verifyProofSequence(runs,sequenceDigest(runs)));
});

for(const [label,options] of [
  ['forgotten completed exercise',()=>({past:[]})],
  ['ordinary build omitted',()=>({extra:[]})],
  ['ordinary build reassigned',s=>({extra:[{...s.unlisted,head:'f'.repeat(40)}]})],
  ['ordinary build relabeled',s=>({extra:[{...s.unlisted,proofRun:randomUUID()}]})],
  ['exercise relabeled',s=>({past:[{...s.builds[0],proofRun:randomUUID()}]})],
  ['completed build reused',s=>({past:[],candidate:{...s.builds[1],deploy:s.builds[0].deploy}})],
  ['completed ID reused',s=>({past:[],candidate:{...s.builds[1],proofRun:s.builds[0].proofRun}})],
  ['unlisted ordinary build reused',s=>({extra:[],candidate:{...s.builds[1],deploy:s.unlisted.deploy}})],
  ['abandoned ID omitted',()=>({unused:[]})],
  ['abandoned ID replaced',()=>({unused:[randomUUID()]})],
  ['abandoned ID assigned to a later build',s=>({unused:[],candidate:{...s.builds[1],proofRun:s.retired}})],
  ['abandoned ID later listed as historical build',s=>({unused:[],extra:[s.unlisted,{...s.unlisted,deploy:'f'.repeat(24),proofRun:s.retired}]})],
  ['overlapping source windows',()=>({shift:500000})],
  ['register at prior cutoff',()=>({shift:600001})],
  ['prior decision becomes new exercise',s=>({candidate:{...s.builds[1],proofRun:s.original.reads[0].nonce}})],
  ['prior worker becomes abandoned reservation',s=>({unused:[s.retired,s.original.worker_id]})],
  ['prior request becomes new worker',s=>({adjust:r=>{r.cold.body.worker_id=s.original.request_id;}})],
  ['prior worker becomes new request',s=>({adjust:r=>{r.warm.body.request_id=s.original.worker_id;}})],
  ['prior nonce appears in second request',s=>({adjust:r=>{r.first.body.reads[1].nonce=s.original.reads[0].nonce;}})],
]){
  test('proof series rejects '+label+' even with independently consistent later records',()=>{
    const s=seriesCase(),runs=[s.first,s.bundle(1,options(s))];
    assert.equal(verifyProofSequence(runs,sequenceDigest(runs)),false);
  });
}
test('proof series preserves earlier IDs through an intervening exercise',()=>{
  const {first,bundle,original}=seriesCase();
  const runs=[first,bundle(1),bundle(2,{adjust:r=>{r.cold.body.request_id=original.request_id;}})];
  assert.equal(verifyProofSequence(runs,sequenceDigest(runs)),false);
});
for(const tick of [999,1000,1001,599999,600000,600001]){
  test('proof series checks prior build presence from its first observation at tick '+tick,()=>{
    const {first,bundle,retired,unlisted}=seriesCase();
    const checkpoint=fixtureRegister(plan(),[...syntheticHistory(),encode(unlisted)],[retired]);
    checkpoint.through=time(tick);
    const runs=[first,bundle(1,{checkpoint})];
    assert.equal(verifyProofSequence(runs,sequenceDigest(runs)),tick<1000);
  });
}
test('proof series accepts a repeated checkpoint at the same cutoff in another row order',()=>{
  const {first,bundle}=seriesCase();
  const checkpoint=JSON.parse(first[10]);
  checkpoint.records.reverse();
  const runs=[first,bundle(1,{checkpoint})];
  assert.ok(verifyProofSequence(runs,sequenceDigest(runs)));
});
test('proof series binds original response and stop bytes even after a standalone pass',()=>{
  const {first,bundle}=seriesCase(),runs=[first,bundle(1)],pin=sequenceDigest(runs);
  for(const [obj,key] of [[first,1],...Object.keys(first[0]).map(k=>[first[0],k])]){
    const saved=obj[key];
    obj[key]=Buffer.concat([saved,Buffer.from(' ')]);
    assert.ok(verifyProofUse(...first));
    assert.equal(verifyProofSequence(runs,pin),false);
    obj[key]=saved;
  }
});
test('proof series rejects a replay, swapped runs and inconsistent individual pins',()=>{
  const {first,bundle}=seriesCase(),second=bundle(1),runs=[first,second],pin=sequenceDigest(runs);
  for(const changed of [[second,first],[first,first],[first]]){
    assert.equal(verifyProofSequence(changed,sequenceDigest(changed)),false);
  }
  for(const key of [5,7,9,11]){
    const modified=second.slice();
    modified[key]='0'.repeat(64);
    assert.equal(verifyProofSequence([first,modified],sequenceDigest([first,modified])),false);
  }
  assert.equal(verifyProofSequence(runs),false);
  assert.equal(verifyProofUse(...first,{}),false);
  assert.ok(verifyProofSequence(runs,pin));
});
for(const level of ['runs','tuple']){
  test('proof series ignores no extra, missing or computed fields on '+level,()=>{
    const {first,bundle}=seriesCase(),runs=[first,bundle(1)],pin=sequenceDigest(runs);
    const target=level==='runs'?runs:first;
    target.note=true;
    assert.equal(verifyProofSequence(runs,pin),false);
    delete target.note;
    const value=target[1];
    delete target[1];
    assert.equal(verifyProofSequence(runs,pin),false);
    let called=false;
    Object.defineProperty(target,1,{enumerable:true,get(){called=true;return value;}});
    assert.equal(verifyProofSequence(runs,pin),false);
    assert.equal(called,false);
  });
}

test('proof 06aa4ef history cannot omit the parent even when both snapshots agree',()=>{
  const {stamp,check,pinFor,sourceFor,priorFor}=sample();
  const rows=syntheticHistory().filter(b=>JSON.parse(b).deploy!=='6b3208c762c03cfeb05b120f');
  assert.equal(check(encode(stamp),rows,pinFor(rows),fixtureSeal(sourceFor(rows)),priorFor(rows)),false);
});

test('proof 06aa4ef history rejects an otherwise consistent exercise on the preceding preview',()=>{
  const review={...plan(),head:'06aa4ef48c4f118f928909d40a9a6b7bbefc978c',deploy:'6b3208c762c03cfeb05b120f'};
  assert.equal(verifyProof(transcript(review),review),false);
});

// Independent observations are intentionally incomplete. Even a single
// preserved row is material when all supplied exports agree on its omission.
function minimumCase(){
  const {first,bundle,unlisted,builds,retired}=seriesCase();
  const runs=[first,bundle(1)];
  const {complete,next,total,records,...scope}=JSON.parse(first[8]);
  const at=(stamp,ms)=>({head:null,deploy:null,proofRun:null,published_at:null,...stamp,observed_at:time(ms)});
  const ordinary=at(unlisted,0),abandoned=at({proofRun:retired},0);
  const firstUse=at(builds[0],1000),secondUse=at(builds[1],172801000);
  const through=JSON.parse(runs[1][6]).through;
  const file=(...rows)=>({...scope,through,kind:'observed-minimum',total:rows.length,records:rows});
  return {runs,at,file,ordinary,abandoned,firstUse,secondUse};
}
function observed(runs,record){
  const bytes=encode(record);
  return verifyObservedSequence(runs,bytes,sequenceDigest(runs,bytes));
}

test('proof minimum covers unlisted, abandoned and completed observations across snapshots',()=>{
  const {runs,file,ordinary,abandoned,firstUse,secondUse}=minimumCase();
  assert.ok(observed(runs,file(secondUse,ordinary,firstUse,abandoned)));
  assert.ok(observed(runs,file(abandoned)));
  const single={...file(firstUse),through:firstUse.observed_at};
  assert.ok(observed(runs.slice(0,1),single));
  assert.equal(observed(runs.slice(0,1),file(firstUse)),false);
});
for(const [label,change] of [
  ['unlisted ordinary build',s=>({...s.ordinary,deploy:'f'.repeat(24)})],
  ['abandoned reservation',s=>({...s.abandoned,proofRun:randomUUID()})],
  ['abandoned ID assigned a build',s=>({...s.abandoned,proofRun:s.firstUse.proofRun})],
  ['built ID changed to abandoned',s=>({...s.firstUse,proofRun:s.abandoned.proofRun})],
  ['ordinary preview repurposed for proof',s=>({...s.firstUse,proofRun:null})],
  ['disposable preview relabeled ordinary',s=>({...s.ordinary,proofRun:randomUUID()})],
  ['reassigned head',s=>({...s.firstUse,head:'f'.repeat(40)})],
  ['reassigned exercise',s=>({...s.firstUse,proofRun:s.secondUse.proofRun})],
  ['published preview',s=>({...s.ordinary,published_at:time(0)})],
  ['empty identity',s=>s.at({},0)],
  ['unknown field',s=>({...s.ordinary,extra:true})],
  ['uncovered time',s=>({...s.firstUse,observed_at:time(173400001)})],
  ['invalid calendar date',s=>({...s.firstUse,observed_at:'1970-01-00T00:00:00.000Z'})],
  ['ambiguous time',s=>({...s.firstUse,observed_at:'1970-01-01T00:00:01'})],
]){
  test('proof minimum rejects '+label+' despite agreement of full exports',()=>{
    const s=minimumCase();
    assert.ok(verifyProofSequence(s.runs,sequenceDigest(s.runs)));
    assert.equal(observed(s.runs,s.file(change(s))),false);
  });
}
for(const [label,patch] of [
  ['repository',{repository:'different'}],['project',{project:'other'}],['site',{site:'unknown'}],
  ['PR',{pr:457}],['branch',{branch:'different'}],['context',{context:'different'}],
  ['version',{version:2}],['kind',{kind:'complete'}],['count',{total:2}],
  ['completion claim',{complete:true}],['overshoot',{through:time(173400001)}],
  ['earlier cutoff',{through:time(-1)}],
]){
  test('proof minimum rejects wrong '+label+' under an otherwise matching pin',()=>{
    const {runs,file,ordinary}=minimumCase();
    assert.equal(observed(runs,{...file(ordinary),...patch}),false);
  });
}
for(const [label,rows] of [
  ['empty list',()=>[]],
  ['duplicate ordinary build',s=>[s.ordinary,{...s.ordinary,observed_at:time(1000)}]],
  ['duplicate disposable build',s=>[s.firstUse,{...s.firstUse,observed_at:time(2000)}]],
  ['duplicate unbuilt reservation',s=>[s.abandoned,{...s.abandoned,observed_at:time(1)}]],
]){
  test('proof minimum rejects '+label,()=>{
    const s=minimumCase();
    assert.equal(observed(s.runs,s.file(...rows(s))),false);
  });
}
for(const delta of [-1,0,1]){
  test('proof minimum enforces inclusive first covering snapshot at offset '+delta,()=>{
    const {first,bundle,unlisted,retired}=seriesCase();
    const {records,complete,next,total,...scope}=JSON.parse(first[8]);
    const extra={...unlisted,deploy:'f'.repeat(24)};
    const late=randomUUID();
    const runs=[first,bundle(1,{extra:[unlisted,extra],unused:[retired,late]})];
    const through=JSON.parse(runs[1][6]).through;
    const observed_at=time(600000+delta);
    for(const stamp of [{...extra,proofRun:null},{head:null,deploy:null,proofRun:late}]){
      const row={...stamp,observed_at,published_at:null};
      assert.equal(observed(runs,{...scope,through,kind:'observed-minimum',total:1,records:[row]}),delta===1);
    }
  });
}
test('proof minimum requires an independent digest over exact observation bytes and ordered reviews',()=>{
  const {runs,file,ordinary,abandoned}=minimumCase();
  const bytes=encode(file(ordinary,abandoned)),pin=sequenceDigest(runs,bytes);
  const old=sequenceDigest(runs);
  assert.ok(verifyObservedSequence(runs,bytes,pin));
  assert.equal(verifyObservedSequence(runs,bytes,old),false);
  assert.equal(verifyProofSequence(runs,old,bytes),false);
  assert.equal(verifyObservedSequence(runs,undefined,old),false);
  assert.equal(verifyObservedSequence(runs,null,pin),false);
  assert.equal(verifyObservedSequence(runs,bytes),false);
  assert.equal(verifyObservedSequence(runs,bytes,pin,{}),false);
  assert.equal(verifyObservedSequence(runs,encode(file(ordinary)),pin),false);
  assert.equal(verifyObservedSequence(runs,Buffer.concat([bytes,Buffer.from(' ')]),pin),false);
  const shared=new Uint8Array(new SharedArrayBuffer(bytes.length));
  shared.set(bytes);
  assert.equal(verifyObservedSequence(runs,shared,pin),false);
  assert.equal(verifyObservedSequence(runs.toReversed(),bytes,pin),false);
});
test('proof minimum rejects ambiguous original bytes even if the supplied digest matches',()=>{
  const {runs,file,abandoned}=minimumCase();
  const bytes=encode(file(abandoned));
  for(const raw of [Buffer.from(bytes.toString().replace('"total":1','"total":1,"total":1')),
      Buffer.from(bytes.toString().replace('"total":1','"total":1.0')),
      Buffer.concat([bytes,Buffer.alloc(32768,32)]),Buffer.concat([Buffer.from([239,187,191]),bytes])]){
    assert.equal(verifyObservedSequence(runs,raw,sequenceDigest(runs,raw)),false);
  }
});

test('proof 00e7213 history cannot omit the parent even when both snapshots agree',()=>{
  const {stamp,check,pinFor,sourceFor,priorFor}=sample();
  const rows=syntheticHistory().filter(b=>JSON.parse(b).deploy!=='6b32110b9b9c72209f4825d0');
  assert.equal(check(encode(stamp),rows,pinFor(rows),fixtureSeal(sourceFor(rows)),priorFor(rows)),false);
});

test('proof 00e7213 history rejects an otherwise consistent exercise on the preceding preview',()=>{
  const review={...plan(),head:'00e7213a41333ec6d491aab61b68b74497f4b641',deploy:'6b32110b9b9c72209f4825d0'};
  assert.equal(verifyProof(transcript(review),review),false);
});

// Each capture is a lower bound on the history. Keep all of them, even
// when a later export is silent about an earlier build or reservation.
function retainedCase(){
  const s=minimumCase();
  const earlier={...s.file(s.ordinary,s.abandoned),through:time(600000)};
  const later=s.file(s.secondUse);
  const check=(...records)=>{
    const files=records.map(encode);
    return verifyObservedSequence(s.runs,files,sequenceDigest(s.runs,files));
  };
  return {...s,earlier,later,check};
}

test('proof retained files allow disjoint observations against one history',()=>{
  const s=retainedCase();
  assert.ok(s.check(s.earlier,s.later));
});
for(const row of ['ordinary','abandoned','firstUse']){
  test('proof retained files accept unchanged '+row+' at a later cutoff',()=>{
    const s=retainedCase();
    const first={...s.file(s[row]),through:time(600000)};
    assert.ok(s.check(first,s.file({...s[row],observed_at:time(601000)},s.secondUse)));
  });
}
test('proof retained files cover one exercise at the exact cutoff',()=>{
  const s=retainedCase(),runs=s.runs.slice(0,1);
  const files=[encode({...s.file(s.ordinary),through:time(0)}),
    encode({...s.file(s.firstUse),through:s.firstUse.observed_at})];
  assert.ok(verifyObservedSequence(runs,files,sequenceDigest(runs,files)));
});
for(const [label,change] of [
  ['omitted same-head rebuild',s=>({...s.ordinary,deploy:'f'.repeat(24)})],
  ['unlisted deployment',s=>({...s.ordinary,deploy:'f'.repeat(24),head:'e'.repeat(40)})],
  ['unlisted abandoned reservation',s=>({...s.abandoned,proofRun:randomUUID()})],
  ['abandoned then assigned',s=>({...s.abandoned,proofRun:s.secondUse.proofRun})],
  ['built then abandoned',s=>({...s.firstUse,proofRun:s.abandoned.proofRun})],
  ['ordinary now disposable',s=>({...s.firstUse,proofRun:null})],
  ['reassigned ordinary commit',s=>({...s.ordinary,head:'f'.repeat(40)})],
  ['reassigned disposable commit',s=>({...s.firstUse,head:'e'.repeat(40)})],
  ['reassigned proof ID',s=>({...s.firstUse,proofRun:s.secondUse.proofRun})],
  ['first observation omitted until later register',s=>({...s.secondUse,observed_at:time(0)})],
  ['published ordinary build',s=>({...s.ordinary,published_at:time(0)})],
  ['late row',s=>({...s.ordinary,observed_at:time(600001)})],
]){
  test('proof retained files reject '+label+' even when the final file alone agrees',()=>{
    const s=retainedCase();
    assert.ok(observed(s.runs,s.later));
    const first={...s.file(change(s)),through:s.earlier.through};
    assert.equal(s.check(first,s.later),false);
  });
}
for(const [label,patch] of [
  ['repository',{repository:'unknown'}],['preview',{pr:458}],['count',{total:3}],
  ['untrusted completeness claim',{complete:true}],['empty',{records:[],total:0}],
  ['cutoff equal to next capture',{through:time(173400000)}],
]){
  test('proof retained files reject earlier '+label+' even with matching byte digest',()=>{
    const s=retainedCase();
    assert.equal(s.check({...s.earlier,...patch},s.later),false);
  });
}
test('proof retained files never discard a conflicting intermediate record',()=>{
  const s=retainedCase();
  const middle={...s.file({...s.abandoned,proofRun:randomUUID()}),through:time(600001)};
  assert.equal(s.check(s.earlier,middle,s.later),false);
});
test('proof retained files require strictly increasing capture cutoffs',()=>{
  const s=retainedCase();
  assert.equal(s.check(s.later,s.earlier),false);
  assert.equal(s.check(s.earlier,s.earlier,s.later),false);
  assert.equal(s.check(s.earlier,{...s.file(s.ordinary),through:s.earlier.through},s.later),false);
});
test('proof retained files bind the order, count and bytes independently of parsed content',()=>{
  const s=retainedCase(),files=[encode(s.earlier),encode(s.later)],pin=sequenceDigest(s.runs,files);
  assert.ok(verifyObservedSequence(s.runs,files,pin));
  for(const changed of [files.toReversed(),files.slice(1),files[1],files[0],
    [Buffer.concat([files[0],Buffer.from(' ')]),files[1]],
    [encode({...s.file(s.ordinary),through:s.earlier.through}),files[1]]])
    assert.equal(verifyObservedSequence(s.runs,changed,pin),false);
  assert.equal(verifyObservedSequence(s.runs,files,sequenceDigest(s.runs,files[1])),false);
  assert.equal(verifyProofSequence(s.runs,pin),false);
});
for(const n of [1,2,16,17]){
  test('proof retained files enforce review size '+n,()=>{
    const s=retainedCase();
    const rows=Array.from({length:n},(_,i)=>({...s.file(s.ordinary),through:time(i)}));
    assert.equal(s.check(...rows),n>=2 && n<=16);
  });
}
for(const mode of ['hole','accessor','proxy','extra','shared','invalid utf8']){
  test('proof retained files reject '+mode+' inputs without accessing supplied getters',()=>{
    const s=retainedCase(),files=[encode(s.earlier),encode(s.later)],pin=sequenceDigest(s.runs,files);
    let called=false;
    const getter=()=>{called=true;return encode(s.earlier);};
    if(mode==='hole') delete files[0];
    if(mode==='accessor') Object.defineProperty(files,0,{get:getter});
    if(mode==='extra') files.extra=1;
    if(mode==='shared') files[0]=new Uint8Array(new SharedArrayBuffer(files[0].length));
    if(mode==='invalid utf8') files[0]=Buffer.from([0xff]);
    const input=mode==='proxy'?new Proxy(files,{get:getter}):files;
    assert.equal(verifyObservedSequence(s.runs,input,pin),false);
    assert.equal(called,false);
  });
}

test('proof aad9939 history cannot omit the parent even when both snapshots agree',()=>{
  const {stamp,check,pinFor,sourceFor,priorFor}=sample();
  const rows=syntheticHistory().filter(b=>JSON.parse(b).deploy!=='6b321fa61e4b4ba64f7b9192');
  assert.equal(check(encode(stamp),rows,pinFor(rows),fixtureSeal(sourceFor(rows)),priorFor(rows)),false);
});

test('proof aad9939 history rejects an otherwise consistent exercise on the preceding preview',()=>{
  const review={...plan(),head:'aad9939ad920dbc9f2ba0f702c06afeb45beb53f',deploy:'6b321fa61e4b4ba64f7b9192'};
  assert.equal(verifyProof(transcript(review),review),false);
});

// Two synthetic exercises with separate full registers and transport
// observations. No transport identifier is copied into a proof response.
function auditCase(){
  const {first,bundle,retired,unlisted}=seriesCase();
  const added={...unlisted,deploy:'f'.repeat(24)},late=randomUUID();
  const runs=[first,bundle(1,{extra:[unlisted,added],unused:[retired,late]})];
  const register={...JSON.parse(runs[1][8]),through:time(600002)};
  const {complete,next,records,total,...scope}=register;
  const observed=r=>({...r,observed_at:time(600001)});
  const files=[{...scope,through:time(600001),kind:'observed-minimum',total:2,
    records:records.filter(r=>r.deploy===added.deploy || r.proofRun===late).map(observed)},
    {...scope,kind:'observed-minimum',total:1,records:[observed(records.find(r=>r.proofRun===retired))]}];
  const sha=b=>hash('sha256',b);
  const trace=(run,i)=>{
    const {head,deploy,proofRun:exercise_id}=JSON.parse(run[3]);
    const reads=[];
    for(const name of ['first','rotation','second','interrupted','warm','cold']){
      const body=JSON.parse(run[0][name]).body;
      for(const {nonce} of body.reads) reads.push({worker_id:body.worker_id,request_id:body.request_id,
        nonce,transport_sha256:sha('synthetic-'+i+'-'+reads.length)});
    }
    return {version:1,head,deploy,exercise_id,reads};
  };
  const transports=runs.map(trace);
  const registers=[register];
  const raw=()=>[files.map(encode),registers.map(encode),transports.map(encode)];
  const pin=([a,b,c])=>sha(JSON.stringify(['rva456-audit-v1',
    sequenceDigest(runs,a),b.map(sha),c.map(sha)]));
  function verify(input=raw(),seal=pin(input)){
    return audit.verifyObservedAudit(runs,...input,seal);
  }
  function append(){
    const next=bundle(2,{extra:[unlisted,added],unused:[retired,late]});
    transports.push(trace(next,runs.length));
    runs.push(next);
  }
  return {runs,files,registers,register,added,late,retired,transports,raw,pin,verify,append};
}
test('proof audit reconciles full registers with independent partial and transport observations',()=>{
  const a=auditCase();
  assert.equal(a.verify(),true);
  a.register.records.reverse();
  assert.equal(a.verify(),true);
  assert.equal(a.transports[0].reads.length,10);
  assert.notEqual(a.transports[0].reads[0].worker_id,a.transports[0].reads[9].worker_id);
});
for(const [label,row] of [
  ['same-head rebuild',(r,a)=>r.deploy===a.added.deploy],
  ['abandoned reservation',(r,a)=>r.proofRun===a.late],
]){
  for(const ms of [600000,600001,600002]){
    test('proof audit checks '+label+' at first covering cutoff '+ms,()=>{
      const a=auditCase();
      const middle={...a.register,through:time(ms),
        records:a.register.records.filter(r=>!row(r,a)),total:a.register.total-1};
      if(ms===600000){
        // Both new observations predate no original register. At the
        // earlier cutoff neither was required and neither can be added.
        middle.records=middle.records.filter(r=>r.deploy!==a.added.deploy && r.proofRun!==a.late);
        middle.total=middle.records.length;
      }
      a.registers.unshift(middle);
      a.register.through=time(600003);
      assert.ok(verifyObservedSequence(a.runs,a.raw()[0],sequenceDigest(a.runs,a.raw()[0])));
      assert.equal(a.verify(),ms===600000);
    });
  }
}
for(const [name,modify] of [
  ['reassigned head',a=>a.register.records[0].head='f'.repeat(40)],
  ['reassigned deployment',a=>a.register.records[0].deploy='9'.repeat(24)],
  ['retired ID attached to a preview',a=>a.register.records[0].proofRun=a.late],
  ['abandoned ID replaced',a=>a.register.records.find(r=>r.proofRun===a.late).proofRun=randomUUID()],
  ['ordinary ID reassigned to a disposable run',a=>a.register.records[0].proofRun=randomUUID()],
  ['duplicate replacing missing row',a=>a.register.records[0]=a.register.records[1]],
  ['unobserved extra row',a=>{a.register.records.push({...a.register.records[0],deploy:'7'.repeat(24)});a.register.total++;}],
  ['publication',a=>a.register.records[0].published_at=time(1)],
  ['truncated register',a=>a.register.complete=false],
  ['next page',a=>a.register.next='cursor'],
  ['invalid count',a=>a.register.total++],
  ['wrong review',a=>a.register.pr=457],
  ['uncovered register',a=>a.register.through=time(173400001)],
  ['unknown field at equal cutoff',a=>{a.register.through=JSON.parse(a.runs[1][8]).through;a.register.records[0].extra=true;}],
  ['duplicate cutoff',a=>a.registers.push(a.register)],
  ['backwards cutoff',a=>a.registers.push({...a.register,through:time(600001)})],
  ['empty register list',a=>a.registers.length=0],
  ['missing partial file',a=>a.files.pop()],
  ['missing transport file',a=>a.transports.pop()],
]){
  test('proof audit refuses '+name+' under a freshly computed digest',()=>{
    const a=auditCase();
    modify(a);
    assert.equal(a.verify(),false);
  });
}
for(const [name,modify] of [
  ['warm ID reused on cold worker',(r,s)=>s[9].transport_sha256=s[8].transport_sha256],
  ['first read ID reused by cold worker',(r,s)=>s[9].transport_sha256=s[0].transport_sha256],
  ['cross-exercise transport reuse',(r,s)=>s[0].transport_sha256=r[9].transport_sha256],
  ['cross-exercise cold reuse',(r,s)=>s[9].transport_sha256=r[9].transport_sha256],
  ['request mismatch',(r,s)=>s[8].request_id=s[9].request_id],
  ['worker mismatch',(r,s)=>s[9].worker_id=s[8].worker_id],
  ['nonce mismatch',(r,s)=>s[8].nonce=s[0].nonce],
  ['reordered reads',(r,s)=>s.reverse()],
  ['missing read',(r,s)=>s.pop()],
  ['extra read',(r,s)=>s.push({...s[1]})],
  ['raw ID',(r,s)=>s[0].id='never-accepted'],
  ['absent digest',(r,s)=>delete s[2].transport_sha256],
  ['empty digest',(r,s)=>s[0].transport_sha256='0'.repeat(64)],
  ['uppercase digest',(r,s)=>s[1].transport_sha256='A'.repeat(64)],
  ['invalid digest',(r,s)=>s[0].transport_sha256='synthetic'],
]){
  test('proof audit rejects '+name+' even when the original decision bodies agree',()=>{
    const a=auditCase();
    modify(...a.transports.map(f=>f.reads));
    assert.equal(a.verify(),false);
  });
}
for(const field of ['exercise_id','head','deploy','version']){
  test('proof audit binds reader observation '+field,()=>{
    const a=auditCase();
    a.transports[0][field]=null;
    assert.equal(a.verify(),false);
  });
}
test('proof audit accepts one reordered full register at a matching source cutoff',()=>{
  const a=auditCase();
  a.register.through=JSON.parse(a.runs[1][8]).through;
  a.register.records.reverse();
  assert.equal(a.verify(),true);
});
test('proof audit requires a distinct pin covering all retained files and every original byte',()=>{
  const a=auditCase(),input=a.raw(),seal=a.pin(input);
  for(let i=0;i<input.length;i++){
    const altered=input.with(i,input[i].with(0,Buffer.concat([input[i][0],Buffer.from(' ')])));
    assert.equal(a.verify(altered,seal),false);
    assert.equal(a.verify(altered),true);
  }
  assert.equal(a.verify(input,sequenceDigest(a.runs,input[0])),false);
  assert.equal(verifyObservedSequence(a.runs,input[0],seal),false);
});
test('proof audit refuses sparse or indirect observations without evaluating getters',()=>{
  const a=auditCase(),input=a.raw(),seal=a.pin(input);
  let called=false;
  for(let i=0;i<input.length;i++){
    const indirect=Object.defineProperty([...input[i]],0,{get(){called=true;return input[i][0];}});
    const sparse=[...input[i]];delete sparse[0];
    for(const invalid of [indirect,sparse,new Proxy(input[i],{get(){called=true;}})])
      assert.equal(a.verify(input.with(i,invalid),seal),false);
  }
  assert.equal(called,false);
});
for(const n of [16,17]){
  test('proof audit bounds independent register count at '+n,()=>{
    const a=auditCase();
    for(let i=1;i<n;i++) a.registers.push({...a.register,through:time(600002+i)});
    assert.equal(a.verify(),n===16);
  });
}

test('proof continuity refuses an omitted 7fe7059 even when the register and stamps agree',()=>{
  const {stamp,check,pinFor,sourceFor,priorFor}=sample();
  const rows=syntheticHistory().filter(b=>JSON.parse(b).deploy!=='6b32347368ac877364dc4000');
  assert.equal(check(encode(stamp),rows,pinFor(rows),fixtureSeal(sourceFor(rows)),priorFor(rows)),false);
});
test('proof continuity refuses a reassigned 7fe7059 in the transcript alone',()=>{
  const review={...plan(),head:'7fe7059d886f620e067e65609a26bfc700a4ca9c',deploy:'6b32347368ac877364dc4000'};
  assert.equal(verifyProof(transcript(review),review),false);
});

// Re-encode and pin each altered record independently. A transport
// observation cannot be reconstructed from the identities under review.
for(const [label,pick] of [
  ['worker',a=>a.transports[1].reads[0].worker_id],
  ['other cold worker',a=>a.transports[0].reads.at(-1).worker_id],
  ['request',a=>a.transports[1].reads[0].request_id],
  ['later request',a=>a.transports[1].reads.at(-1).request_id],
  ['nonce',a=>a.transports[1].reads[0].nonce],
  ['earlier nonce',a=>a.transports[0].reads[0].nonce],
  ['other exercise',a=>a.transports[0].exercise_id],
  ['unlisted build',a=>a.added.deploy],
  ['retired reservation',a=>a.retired],
  ['later abandoned reservation',a=>a.late],
  ['head',a=>a.transports[0].head],
  ['ordinary deployment',a=>JSON.parse(a.runs[0][4][0]).deploy],
]){
  for(const i of [0,1]) test('proof continuity disallows '+label+' as reader evidence in exercise '+i,()=>{
    const a=auditCase();
    a.transports[i].reads[0].transport_sha256=hash('sha256',pick(a));
    assert.equal(a.verify(),false);
  });
}
for(const field of ['length','byteOffset']) for(const [index,name] of ['partial','register','trace'].entries()){
  test('proof continuity disallows a shadow '+field+' in a '+name+' capture',()=>{
    const a=auditCase(),bytes=a.raw(),seal=a.pin(bytes);
    const b=bytes[index][0];
    Object.defineProperty(b,field,{value:b[field]});
    assert.equal(a.verify(bytes,seal),false);
  });
}

test('proof continuity refuses an omitted 58391ab even when the register and stamps agree',()=>{
  const {stamp,check,pinFor,sourceFor,priorFor}=sample();
  const rows=syntheticHistory().filter(b=>JSON.parse(b).deploy!=='6b323c15251cd76179fd05e8');
  assert.equal(check(encode(stamp),rows,pinFor(rows),fixtureSeal(sourceFor(rows)),priorFor(rows)),false);
});
test('proof continuity refuses a reassigned 58391ab in the transcript alone',()=>{
  const review={...plan(),head:'58391abf19fcdaff19ad3d50105d75fdd666ab53',deploy:'6b323c15251cd76179fd05e8'};
  assert.equal(verifyProof(transcript(review),review),false);
});


for(const stage of ['first','second','cold']) for(const source of [0,1]){
  for(const copy of ['raw','hashed']){
    test('proof audit reserves '+copy+' policy evidence from '+stage+' in exercise '+source,()=>{
      const a=auditCase();
      const digest=JSON.parse(a.runs[source][0][stage]).body.reads[0].policy_digest;
      a.transports[1-source].reads.at(-1).transport_sha256=copy==='raw'?digest:hash('sha256',digest);
      assert.equal(a.verify(),false);
    });
  }
}

test('proof continuity refuses an omitted 9321d30 even when the register and stamps agree',()=>{
  const {stamp,check,pinFor,sourceFor,priorFor}=sample();
  const rows=syntheticHistory().filter(b=>JSON.parse(b).deploy!=='6b3245659b64d58048d30053');
  assert.equal(check(encode(stamp),rows,pinFor(rows),fixtureSeal(sourceFor(rows)),priorFor(rows)),false);
});
test('proof continuity refuses a reassigned 9321d30 in the transcript alone',()=>{
  const review={...plan(),head:'9321d30d5c8e5f71b62919693e7717763b73acfa',deploy:'6b3245659b64d58048d30053'};
  assert.equal(verifyProof(transcript(review),review),false);
});

test('proof continuity refuses an omitted 9701d1b even when the register and stamps agree',()=>{
  const {stamp,check,pinFor,sourceFor,priorFor}=sample();
  const rows=syntheticHistory().filter(b=>JSON.parse(b).deploy!=='6b324e2d83dfaa209053a9a1');
  assert.equal(check(encode(stamp),rows,pinFor(rows),fixtureSeal(sourceFor(rows)),priorFor(rows)),false);
});
test('proof continuity refuses a reassigned 9701d1b in the transcript alone',()=>{
  const review={...plan(),head:'9701d1b4f145296afddcb131178e188826cfa103',deploy:'6b324e2d83dfaa209053a9a1'};
  assert.equal(verifyProof(transcript(review),review),false);
});

test('proof continuity refuses an omitted 37b7181 even when the register and stamps agree',()=>{
  const {stamp,check,pinFor,sourceFor,priorFor}=sample();
  const rows=syntheticHistory().filter(b=>JSON.parse(b).deploy!=='6b3257f04d8b1d51ad2cf6dd');
  assert.equal(check(encode(stamp),rows,pinFor(rows),fixtureSeal(sourceFor(rows)),priorFor(rows)),false);
});
test('proof continuity refuses a reassigned 37b7181 in the transcript alone',()=>{
  const review={...plan(),head:'37b7181d1743768ef19bbf962835f19913063123',deploy:'6b3257f04d8b1d51ad2cf6dd'};
  assert.equal(verifyProof(transcript(review),review),false);
});

for(const id of ["6b2fb44c8d378eec311eec11","6b2fb4a5948beb8cc4236d0e","6b2fbe8d091ca018ddc808d3","6b2fd39a05b56f40f9c57547","6b2fd57a59d534f6b7b62718","6b3257f04d8b1d51ad2cf6dd"]){
  test('proof audit transport excludes known deployment '+id,()=>{
    const a=auditCase();
    a.transports[1].reads.at(-1).transport_sha256=hash('sha256',id);
    assert.equal(a.verify(),false);
  });
}

// Two review periods have independent seals. A self-consistent later
// submission may still have lost part of the original observation set.
function continuedAudit(){
  const a=auditCase();
  const packet=()=>{
    const rows=a.raw();
    return [[a.runs.slice(),...rows],a.pin(rows)];
  };
  const prior=packet();
  a.append();
  return {a,prior,packet};
}
test('proof retained audit accepts a new exercise with intact earlier observations',()=>{
  const {a,prior,packet}=continuedAudit();
  assert.ok(audit.verifyObservedExtension(...prior,...packet()));
  a.registers.push({...a.register,through:time(600005)});
  a.files.push({...a.files[0],through:time(600004)});
  assert.ok(audit.verifyObservedExtension(...prior,...packet()));
});
for(const [name,change] of [
  ['changed unlisted deployment observation',a=>{
    a.files[0].records[0].observed_at=a.files[0].through=time(600002);
    a.files[1].through=time(600003);
  }],
  ['lost unlisted deployment observation',a=>{a.files[0].records.shift();a.files[0].total--;}],
  ['lost abandoned reservation observation',a=>{a.files[0].records.pop();a.files[0].total--;}],
  ['substituted earlier reservation',a=>a.files[1].records[0].proofRun=a.late],
  ['changed full cutoff',a=>a.register.through=time(600003)],
  ['substituted full export',a=>a.register.records.reverse()],
  ['changed warm worker observation',a=>a.transports[0].reads[0].transport_sha256=hash('sha256','changed warm')],
  ['changed cold worker observation',a=>a.transports[1].reads.at(-1).transport_sha256=hash('sha256','changed cold')],
  ['reused prior transport after relabeling',a=>{
    const old=a.transports[0].reads[1];
    a.transports[2].reads[2].transport_sha256=old.transport_sha256;
    old.transport_sha256=hash('sha256','replacement');
  }],
]){
  test('proof retained audit holds a separately valid later packet with '+name,()=>{
    const {a,prior,packet}=continuedAudit();
    change(a);
    assert.ok(a.verify(),'later packet alone still agrees internally');
    assert.equal(audit.verifyObservedExtension(...prior,...packet()),false);
  });
}
test('proof retained audit rejects a different review with the same ordinary build list',()=>{
  const {prior}=continuedAudit(),{packet}=continuedAudit();
  assert.equal(audit.verifyObservedExtension(...prior,...packet()),false);
});
test('proof retained audit requires progress beyond the retained exercise sequence',()=>{
  const {prior,packet}=continuedAudit();
  assert.equal(audit.verifyObservedExtension(...prior,...prior),false);
  assert.equal(audit.verifyObservedExtension(...packet(),...prior),false);
});
test('proof retained audit refuses a repeated worker identifier in the new exercise',()=>{
  const {a,prior,packet}=continuedAudit();
  a.transports[2].reads[8].transport_sha256=a.transports[0].reads[0].transport_sha256;
  assert.equal(audit.verifyObservedExtension(...prior,...packet()),false);
});
for(const index of [0,1,2,3]){
  test('proof retained audit requires each packet and independent seal at '+index,()=>{
    const {prior,packet}=continuedAudit(),args=[...prior,...packet()];
    const original=args[index];
    for(const replacement of [null,undefined,args[(index+2)%4],'0'.repeat(64)]){
      args[index]=replacement;
      assert.equal(audit.verifyObservedExtension(...args),false);
    }
    args[index]=original;
    assert.equal(audit.verifyObservedExtension(...args,null),false);
  });
}
