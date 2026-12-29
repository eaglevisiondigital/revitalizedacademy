import '../managed-setup/offline.cjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {hash,randomUUID} from 'node:crypto';
import {chmodSync,cpSync,linkSync,mkdtempSync,readFileSync,rmSync,writeFileSync,renameSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createJournal,retain,checkpoint} from './check/transport-journal.mjs';

const digest=value=>hash('sha256',value);
const reader=digest('synthetic-reader'), tag=digest('synthetic-transport');
const preload=fileURLToPath(new URL('../managed-setup/offline.cjs',import.meta.url));
const reservedDir=j=>join(dirname(j.dir),'reserved-'+j.epoch);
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

// Keep the last receipt outside the mutable history. Lose or change a
// newer entry before the coordinator has had a chance to acknowledge it.
for(const [kind,alter] of [
  ['missing tail',dir=>renameSync(join(dir,'1'),dir+'-lost')],
  ['replaced tail',dir=>writeFileSync(join(dir,'1'),digest('different'))],
  ['reordered observations',dir=>{
    writeFileSync(join(dir,'0'),digest('other'));
    writeFileSync(join(dir,'1'),tag);
  }],
  ['copied slot from another generation',dir=>{
    const source=createJournal(dir+'-other',reader,4);
    assert.ok(retain(source,reader,tag));
    assert.ok(retain(source,reader,digest('elsewhere')));
    cpSync(join(source.dir,'1'),join(dir,'1'));
  }],
  ['unpaired extra record',dir=>writeFileSync(join(dir,'2'),digest('extra'),{mode:0o600})],
]){
  test('proof journal refuses '+kind+' before a checkpoint',async t=>{
    const initial=fixture(t);
    assert.ok(retain(initial,reader,tag));
    assert.ok(retain(initial,reader,digest('other')));
    alter(initial.dir);
    const [result]=await race(initial,[{tag:digest('control')}]);
    assert.equal(result.fresh,false);
    assert.equal(checkpoint(initial,reader),null);
  });
}
test('proof journal refuses lost data after a worker exits without reporting',async t=>{
  const initial=fixture(t);
  assert.deepEqual(await race(initial,[{abandon:true}]),['abandoned']);
  renameSync(join(initial.dir,'0'),initial.dir+'-lost');
  const [result]=await race(initial,[{}]);
  assert.equal(result.fresh,false);
  assert.equal(checkpoint(initial,reader),null);
});
for(const kind of ['new path','same path']){
  test('proof journal binds a receipt across process restart after directory copy to '+kind,async t=>{
    const initial=fixture(t);
    assert.ok(retain(initial,reader,tag));
    const receipt=checkpoint(initial,reader),other=initial.dir+'-new';
    cpSync(initial.dir,other,{recursive:true});
    if(kind==='same path'){
      renameSync(initial.dir,initial.dir+'-original');
      renameSync(other,initial.dir);
    }
    const copied={...receipt,dir:kind==='new path'?other:initial.dir};
    const [result]=await race(copied,[{tag:digest('control')}]);
    assert.equal(result.fresh,false);
    assert.equal(checkpoint(copied,reader),null);
  });
}
for(const name of ['binding','0']) for(const kind of ['shared copy','public access']){
  test('proof journal holds after '+kind+' of '+name,t=>{
    const initial=fixture(t);
    assert.ok(retain(initial,reader,tag));
    const file=join(initial.dir,name);
    if(kind==='shared copy') linkSync(file,initial.dir+'-link');
    else chmodSync(file,0o644);
    assert.equal(retain(initial,reader,digest('control')),false);
    assert.equal(checkpoint(initial,reader),null);
  });
}
for(const kind of ['accessor','inherited','extra','hidden','proxy']){
  test('proof journal rejects '+kind+' receipt fields without reading indirect values',t=>{
    const initial=fixture(t),bad={...initial};
    let reads=0;
    if(kind==='accessor') Object.defineProperty(bad,'through',{get(){reads++;return 0;}});
    if(kind==='hidden') Object.defineProperty(bad,'epoch',{enumerable:false});
    if(kind==='inherited'){delete bad.epoch;Object.setPrototypeOf(bad,{epoch:initial.epoch});}
    if(kind==='extra') bad.context='unreviewed';
    const copy=kind==='proxy'?new Proxy(bad,{get(o,k){reads++;return o[k];}}):bad;
    assert.equal(checkpoint(copy,reader),null);
    assert.equal(retain(copy,reader,tag),false);
    assert.equal(reads,0);
    assert.ok(retain(initial,reader,tag));
  });
}
test('proof journal keeps reader identity separate from an observed tag',t=>{
  const journal=fixture(t);
  assert.equal(retain(journal,reader,reader),false);
  assert.equal(retain(journal,reader,digest(reader)),false);
  assert.equal(retain(journal,reader,digest(journal.epoch)),false);
  assert.equal(retain(journal,reader,journal.prefix),false);
  assert.equal(checkpoint(journal,reader).through,0);
  assert.ok(retain(journal,reader,tag));
});

for(const failure of ['claim only','claim lost','claim changed','generation copied','pair lost']){
  test('proof journal compares retained receipts after '+failure,async t=>{
    const initial=fixture(t);
    assert.ok(retain(initial,reader,tag));
    const saved=checkpoint(initial,reader);
    assert.ok(saved);
    const file=name=>join(initial.dir,name);
    if(failure==='claim only') writeFileSync(file('claim-1'),digest(saved.prefix+digest('next')),{mode:0o600});
    if(failure==='claim lost' || failure==='pair lost') renameSync(file('claim-0'),initial.dir+'-claim');
    if(failure==='pair lost') renameSync(file('0'),initial.dir+'-entry');
    if(failure==='claim changed') writeFileSync(file('claim-0'),digest('replacement'));
    if(failure==='generation copied'){
      const source=fixture(t);
      assert.ok(retain(source,reader,tag));
      cpSync(join(source.dir,'claim-0'),file('claim-0'));
    }
    assert.equal(checkpoint(saved,reader),null);
    const [child]=await race(saved,[{tag:digest('candidate')}]);
    assert.equal(child.fresh,false);
  });
}
test('proof journal distinguishes loss of all record evidence from verified continuity',t=>{
  const initial=fixture(t);
  assert.ok(retain(initial,reader,tag));
  const retained=checkpoint(initial,reader);
  for(const name of ['0','claim-0']) renameSync(join(initial.dir,name),initial.dir+'-'+name);
  assert.equal(checkpoint(initial,reader),null);
  renameSync(join(reservedDir(initial),'0'),initial.dir+'-lost-reservation');
  // Without an independently retained cutoff, no evidence of this append
  // remains. This is a limit of the test model, never a coverage claim.
  assert.equal(checkpoint(initial,reader).through,0);
  assert.equal(checkpoint(retained,reader),null);
});

// The coordinator may still hold an older receipt after the worker
// exits. Losing both files must not let a new worker consume that slot.
for(const saved of [0,1]) for(const interrupted of [true,false]){
  for(const repeated of [true,false]){
    test('proof reservation retains a missing pair after '+saved+' saved rows, worker exit '+interrupted+
        ', same identifier '+repeated,async t=>{
      const initial=fixture(t);
      if(saved) assert.ok(retain(initial,reader,digest('original')));
      const before=checkpoint(initial,reader);
      const [result]=await race(before,[{abandon:interrupted}]);
      assert.equal(interrupted?result==='abandoned':result.fresh,true);
      for(const name of [String(saved),'claim-'+saved]) renameSync(join(initial.dir,name),initial.dir+'-'+name);
      const [restart]=await race(before,[{tag:repeated?tag:digest('fresh')}]);
      assert.equal(restart.fresh,false);
      assert.equal(checkpoint(before,reader),null);
    });
  }
}
for(const n of [1,2,3]){
  test('proof reservation detects complete rollback of '+n+' unacknowledged slots',t=>{
    const initial=fixture(t);
    for(let i=0;i<n;i++) assert.ok(retain(initial,reader,digest('observation-'+i)));
    for(let i=0;i<n;i++) for(const name of [String(i),'claim-'+i])
      renameSync(join(initial.dir,name),initial.dir+'-'+name);
    assert.equal(checkpoint(initial,reader),null);
    assert.equal(retain(initial,reader,tag),false);
  });
}

for(const kind of ['missing','partial','one extra','swapped','copied','changed binding','lost directory','aliased file']){
  test('proof witness refuses '+kind+' reservation evidence on restart',async t=>{
    const journal=fixture(t),dir=reservedDir(journal);
    assert.ok(retain(journal,reader,tag));
    assert.ok(retain(journal,reader,digest('other')));
    const file=n=>join(dir,String(n));
    if(kind==='missing') renameSync(file(1),dir+'-lost');
    if(kind==='partial') writeFileSync(file(0),'incomplete');
    if(kind==='one extra') writeFileSync(file(2),digest('extra'),{mode:0o600});
    if(kind==='swapped'){
      renameSync(file(0),dir+'-a');
      renameSync(file(1),file(0));
      renameSync(dir+'-a',file(1));
    }
    if(kind==='copied'){
      const other=fixture(t);
      assert.ok(retain(other,reader,tag));
      cpSync(join(reservedDir(other),'0'),file(0));
    }
    if(kind==='changed binding') writeFileSync(file('binding'),digest('another reader'));
    if(kind==='lost directory') renameSync(dir,dir+'-old');
    if(kind==='aliased file') linkSync(file(0),dir+'-alias');
    const [child]=await race(journal,[{tag:digest('third')}]);
    assert.equal(child.fresh,false);
    assert.equal(checkpoint(journal,reader),null);
  });
}
test('proof witness persists a reservation even when the primary slot was never written',async t=>{
  const initial=fixture(t),dir=reservedDir(initial);
  const reserved=digest('rva456-reserved-v1:'+digest(initial.prefix+tag));
  writeFileSync(join(dir,'0'),reserved,{mode:0o600,flag:'wx'});
  assert.equal(checkpoint(initial,reader),null);
  const results=await race(initial,[{},{tag:digest('unrelated')}]);
  assert.ok(results.every(r=>r.local && !r.fresh));
});
test('proof witness binds both directories to the same generation without sharing a slot',t=>{
  const a=fixture(t),b=fixture(t);
  assert.ok(retain(a,reader,tag));
  assert.ok(retain(b,reader,tag));
  assert.equal(checkpoint(a,reader).through,1);
  assert.notEqual(checkpoint(a,reader).prefix,checkpoint(b,reader).prefix);
  renameSync(reservedDir(a),reservedDir(a)+'-saved');
  cpSync(reservedDir(b),reservedDir(a),{recursive:true});
  assert.equal(checkpoint(a,reader),null);
  assert.equal(checkpoint(b,reader).through,1);
});

// Restoring identical bytes is not append-only continuity. Keep the original
// file alive so its inode cannot be immediately recycled for the new copy.
function replaceRecord(path){
  const prior=join(dirname(dirname(path)),randomUUID());
  renameSync(path,prior);
  cpSync(prior,path);
}
for(const side of ['primary','reservation']) for(const count of [0,2]){
  test('proof continuity rejects a recreated '+side+' binding after '+count+' records',async t=>{
    const initial=fixture(t);
    for(let i=0;i<count;i++) assert.ok(retain(initial,reader,digest('entry '+i)));
    const saved=checkpoint(initial,reader);
    replaceRecord(join(side==='primary'?initial.dir:reservedDir(initial),'binding'));
    const [worker]=await race(saved,[{}]);
    assert.equal(worker.fresh,false);
    assert.equal(checkpoint(initial,reader),null);
    assert.equal(checkpoint(saved,reader),null);
  });
}
for(const kind of ['observation','claim','reservation']){
  for(const scenario of ['saved tail','saved prefix','unacknowledged prefix']){
    test('proof continuity detects a recreated '+kind+' in the '+scenario,async t=>{
      const initial=fixture(t);
      assert.ok(retain(initial,reader,digest('first')));
      const saved=scenario==='unacknowledged prefix'?initial:checkpoint(initial,reader);
      if(scenario!=='saved tail') assert.ok(retain(initial,reader,digest('second')));
      replaceRecord(kind==='reservation'?join(reservedDir(initial),'0'):
        join(initial.dir,kind==='claim'?'claim-0':'0'));
      const [worker]=await race(saved,[{}]);
      assert.equal(worker.fresh,false);
      assert.equal(checkpoint(saved,reader),null);
    });
  }
}
test('proof continuity keeps record digests unavailable as observations across checkpoints',t=>{
  const initial=fixture(t);
  assert.ok(retain(initial,reader,tag));
  const saved=checkpoint(initial,reader);
  const file=(dir,name)=>readFileSync(join(dir,name),'utf8');
  for(const value of [initial.prefix,saved.prefix,digest(file(initial.dir,'binding')),
      file(reservedDir(initial),'binding'),file(initial.dir,'claim-0'),file(reservedDir(initial),'0')]){
    assert.equal(retain(saved,reader,value),false);
    assert.deepEqual(checkpoint(saved,reader),saved);
  }
  assert.ok(retain(saved,reader,digest('independent')));
});
