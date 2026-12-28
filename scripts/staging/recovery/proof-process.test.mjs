import '../managed-setup/offline.cjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {hash,randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync,writeFileSync,renameSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createJournal,retain,checkpoint} from './check/transport-journal.mjs';

const digest=value=>hash('sha256',value);
const reader=digest('synthetic-reader'), tag=digest('synthetic-transport');
const preload=fileURLToPath(new URL('../managed-setup/offline.cjs',import.meta.url));
function fixture(t,capacity=4){
  const dir=mkdtempSync(join(tmpdir(),'offline-456-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  return createJournal(join(dir,'history'),reader,capacity);
}

// An explicit barrier ensures every independent process has made its
// in-memory observation before any worker can consult the shared fixture.
async function race(journal,inputs){
  const children=inputs.map(()=>fork(new URL('./check/transport-process.mjs',import.meta.url),[],
    {env:{},execArgv:['--require',preload],timeout:15000}));
  const ready=new Set();
  try {
    return await Promise.all(children.map((child,i)=>new Promise((resolve,reject)=>{
      let outcome;
      child.once('error',reject);
      child.on('message',value=>{
        if(value!=='ready') outcome=value;
        else if(ready.add(child).size===children.length) {
          for(const worker of children) worker.send('compare');
        }
      });
      child.once('exit',code=>{
        if(inputs[i].abandon && code===72 && outcome===undefined) return resolve('abandoned');
        if(code!==0 || outcome?.pid!==child.pid) return reject(Error('Missing process evidence'));
        resolve(outcome);
      });
      child.send({journal,reader,tag,run:randomUUID(),...inputs[i]});
    })));
  } finally {
    for(const child of children) if(child.exitCode===null && !child.signalCode) child.kill();
  }
}

test('proof process-local first sightings race for exactly one retained observation',async t=>{
  const journal=fixture(t),run=randomUUID();
  const results=await race(journal,[{run},{run},{}]);
  assert.equal(new Set(results.map(r=>r.pid)).size,3);
  assert.ok(results.every(r=>r.local===true && r.repeated===false));
  assert.equal(results.filter(r=>r.fresh).length,1);
  const [restart]=await race(journal,[{run}]);
  assert.equal(restart.local,true);
  assert.equal(restart.fresh,false);
  const [other]=await race(journal,[{tag:digest('independent')}]);
  assert.equal(other.fresh,true);
});

test('proof a worker exiting without a receipt leaves its identifier spent',async t=>{
  const journal=fixture(t);
  assert.deepEqual(await race(journal,[{abandon:true}]),['abandoned']);
  const [restart]=await race(journal,[{}]);
  assert.equal(restart.fresh,false);
  assert.equal(retain(journal,reader,digest('fresh')),true);
});

test('proof competing distinct observations cannot exceed capacity or evict an earlier entry',async t=>{
  const journal=fixture(t,2);
  assert.equal(retain(journal,reader,tag),true);
  const results=await race(journal,[{tag:digest('A')},{tag:digest('B')}]);
  assert.equal(results.filter(r=>r.fresh).length,1);
  assert.equal(retain(journal,reader,tag),false);
  assert.equal(retain(journal,reader,digest('C')),false);
});

test('proof missing and replaced local histories reject a stale process binding',t=>{
  const journal=fixture(t);
  renameSync(journal.dir,journal.dir+'-retired');
  assert.equal(retain(journal,reader,tag),false);
  const next=createJournal(journal.dir,reader,4);
  assert.equal(retain(journal,reader,tag),false);
  assert.equal(retain(next,reader,tag),true);
});

test('proof changed reader, generation or capacity cannot use the same journal',t=>{
  const journal=fixture(t);
  assert.equal(retain(journal,digest('other-reader'),tag),false);
  assert.equal(retain({...journal,epoch:randomUUID()},reader,tag),false);
  assert.equal(retain({...journal,capacity:5},reader,tag),false);
  assert.equal(retain(journal,reader,tag),true);
});

for(const [reason,name,data] of [
  ['abandoned empty slot','0',''],['partial observation','0',tag.slice(0,30)],
  ['omitted middle observation','1',tag],['unexpected entry','other',tag],
]){
  test('proof local history holds on '+reason,t=>{
    const journal=fixture(t);
    writeFileSync(join(journal.dir,name),data,{mode:0o600});
    assert.equal(retain(journal,reader,digest('next')),false);
  });
}

for(const kind of ['removed tail','reassigned tail','swapped slots','earlier substitution']){
  test('proof process checkpoint rejects '+kind+' before a new claim',async t=>{
    const initial=fixture(t),next=digest('other');
    assert.ok(retain(initial,reader,tag));
    assert.ok(retain(initial,reader,next));
    const receipt=checkpoint(initial,reader);
    const file=n=>join(initial.dir,String(n));
    if(kind==='removed tail') renameSync(file(1),initial.dir+'-missing');
    if(kind==='reassigned tail') writeFileSync(file(1),digest('replacement'));
    if(kind==='earlier substitution') writeFileSync(file(0),digest('replacement'));
    if(kind==='swapped slots'){writeFileSync(file(0),next);writeFileSync(file(1),tag);}
    assert.equal(checkpoint(receipt,reader),null);
    const [result]=await race(receipt,[{tag:digest('fresh')}]);
    assert.equal(result.fresh,false);
  });
}
test('proof process checkpoint advances across worker restart without discarding the prefix',async t=>{
  let current=fixture(t);
  for(let i=1;i<=current.capacity;i++){
    const [result]=await race(current,[{tag:digest('record'+i)}]);
    assert.equal(result.fresh,true);
    const next=checkpoint(current,reader);
    assert.equal(next.through,i);
    assert.notEqual(next.prefix,current.prefix);
    current=next;
  }
  assert.equal(retain(current,reader,tag),false);
  assert.deepEqual(checkpoint(current,reader),current);
});
for(const [kind,patch] of [
  ['missing digest',{prefix:undefined}],['changed digest',{prefix:tag}],
  ['future prefix',{through:1}],['negative length',{through:-1}],['coerced length',{through:'0'}],
]){
  test('proof process holds a checkpoint with '+kind,t=>{
    const journal=fixture(t);
    assert.equal(retain({...journal,...patch},reader,tag),false);
    assert.equal(retain(journal,reader,tag),true);
  });
}
test('proof process rejects an all-zero observation without consuming a slot',t=>{
  const journal=fixture(t,1);
  assert.equal(retain(journal,reader,'0'.repeat(64)),false);
  assert.ok(retain(journal,reader,tag));
});
