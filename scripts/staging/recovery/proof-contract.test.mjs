import '../managed-setup/offline.cjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {hash,randomUUID} from 'node:crypto';
import {bindingFor,site} from './authority.mjs';
import stamp from './check/stamp.cjs';

// No platform environment, build hook invocation or SQL execution.
const meta={CONTEXT:'deploy-preview',REVIEW_ID:'456',BRANCH:'codex/rva-recovery-test-20261226',
  SITE_ID:site,COMMIT_REF:'a'.repeat(40),DEPLOY_ID:'c'.repeat(24)};
const sql=readFileSync(new URL('./runtime-authority.sql',import.meta.url),'utf8');

test('proof build stamp is purpose-bound, frozen, opt-in and contains no operational settings',()=>{
  const normal={head:meta.COMMIT_REF,deploy:meta.DEPLOY_ID};
  const proofRun=randomUUID();
  const config={...meta,RVA_RECOVERY456_DISPOSABLE_RUN:proofRun};
  const build=stamp.buildStamp(new Proxy(config,{get:(e,k)=>{
    assert.ok(Object.hasOwn(e,k)||k==='HEAD');
    return e[k];
  }}));
  assert.ok(Object.isFrozen(build));
  assert.deepEqual(stamp.buildStamp(meta),normal);
  assert.deepEqual(build,{...normal,proofRun});
  assert.deepEqual(bindingFor(build),{...bindingFor(normal),proof_run:proofRun});
  assert.throws(()=>{build.proofRun=randomUUID();});
});

test('proof reserved deploy IDs and invalid preview stamps fail before bundling',()=>{
  const cfg={...meta,RVA_RECOVERY456_DISPOSABLE_RUN:randomUUID()};
  for(const DEPLOY_ID of ['6b3109c2b5f99f7342634087','6b312f28a4105f674435abd3','6b31437af0ac577e72b4f60c']){
    assert.throws(()=>stamp.buildStamp({...cfg,DEPLOY_ID}));
    assert.ok(sql.includes(DEPLOY_ID));
  }
  for(const drift of [{REVIEW_ID:'457'},{BRANCH:'main'},{SITE_ID:randomUUID()},{CONTEXT:'production'},
    {RVA_RECOVERY456_DISPOSABLE_RUN:''},{RVA_RECOVERY456_DISPOSABLE_RUN:'00000000-0000-0000-0000-000000000000'}])
    assert.throws(()=>stamp.buildStamp({...cfg,...drift}));
});

test('proof review source separates proof from identity, service, case and preparation permissions',()=>{
  for(const part of ["proof_only boolean not null default false","immutable_exercise_purpose",
    "and not identity_attested and not callback_isolated","billing_case before insert","billing_preparation before insert",
    "interval '10 minutes'","rev in (1,2) and rev=e.policy_revision+1","doc->'actors'='[]'::jsonb",
    "op='proof' and steps='{}'::text[]","elsif (e.identity_attested","if e.proof_only or op='proof' then raise",
    "if not e.proof_only then\n    update recovery26.clock","'proof_run',(e).id"]) assert.ok(sql.includes(part),part);
  const phase=readFileSync(new URL('./phase-a.sql',import.meta.url),'utf8');
  assert.match(phase,/e.identity_stage is distinct from 'verified'/);
  assert.match(phase,/into strict c from recovery26.cases where exercise_id=e.id and enabled for update/);
});

test('proof terminal source has no stop-time surrogate, approval payload or billing cleanup',()=>{
  const start=sql.indexOf("if e.proof_only and p_op='proof' and e.stopped_at is not null");
  assert.ok(start>0);
  const terminal=sql.slice(start,sql.indexOf('p:=recovery26.current_policy',start));
  for(const part of ['pg_current_xact_id_if_assigned() is not null','track_commit_timestamp','select xmin',
    'committed:=pg_xact_commit_timestamp(stopped_xid)',"'committed_at',to_char(committed",
    "'enabled',false,'stopped',true","revision=e.policy_revision-1"]) assert.ok(terminal.includes(part),part);
  assert.doesNotMatch(terminal,/coalesce\(|policy_text|committed:=clock_timestamp/i);
  const stop=sql.split('create function recovery26.stop_exercise(')[1].split('end $$;')[0];
  assert.match(stop,/if e.proof_only then\s+update recovery26.exercises set stopped_at=clock_timestamp\(\),enabled=false where id=ref;\s+else\s+perform recovery26.stop_billing_exercise/);
  assert.doesNotMatch(stop,/cron\.|recovery26\.(clock|slots|cases|permits)/);
});

test('proof the previous ordinary preview is excluded and the build cannot supply runtime reader evidence',()=>{
  const DEPLOY_ID='6b31568fe07c6a56efb02878';
  const settings={...meta,DEPLOY_ID,COMMIT_REF:stamp.preserved456[DEPLOY_ID],RVA_RECOVERY456_POLICY_READER:'offline.reader.synthetic',
    RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY:'synthetic'};
  assert.deepEqual(stamp.buildStamp(settings),{head:settings.COMMIT_REF,deploy:DEPLOY_ID});
  assert.throws(()=>stamp.buildStamp({...settings,RVA_RECOVERY456_DISPOSABLE_RUN:randomUUID()}));
  const entry=readFileSync(new URL('./functions/recovery.mjs',import.meta.url),'utf8');
  assert.ok(entry.includes('handler(request,context,Netlify.env)'));
});

test('proof decision 02 identifies the exact uninstalled overlay bytes in the review record',()=>{
  const doc=readFileSync(new URL('../../../docs/engineering/recovery-test-20261226.md',import.meta.url),'utf8');
  const records=doc.split('\n').filter(line=>line.startsWith('| 02a |')||line.startsWith('| 02b |'));
  assert.equal(records.length,2);
  for(const [index,file] of ['phase-a.sql','runtime-authority.sql'].entries()){
    const bytes=readFileSync(new URL(file,import.meta.url));
    const columns=records[index].split('|').map(s=>s.trim());
    assert.deepEqual(columns,['',index?'02b':'02a',file,hash('sha256',bytes),'HELD','']);
  }
});

test('proof build cannot designate a placeholder or the accepted ordinary preview as disposable',()=>{
  const cfg={...meta,RVA_RECOVERY456_DISPOSABLE_RUN:randomUUID()};
  for(const patch of [{COMMIT_REF:'0'.repeat(40)},{DEPLOY_ID:'0'.repeat(24)},
      {DEPLOY_ID:'6b316854f3d2796f4f1f31f3'}])
    assert.throws(()=>stamp.buildStamp({...cfg,...patch}));
});

test('proof the accepted 383c4f9 preview cannot acquire a disposable stamp',()=>{
  const cfg={...meta,COMMIT_REF:'383c4f9a41a3137634859bb0adef20f6d9d9c76a',
    DEPLOY_ID:'6b317176e4480a1a3ce8c581'};
  assert.throws(()=>stamp.buildStamp({...cfg,RVA_RECOVERY456_DISPOSABLE_RUN:randomUUID()}));
  assert.throws(()=>bindingFor({head:cfg.COMMIT_REF,deploy:cfg.DEPLOY_ID,proofRun:randomUUID()}));
});

test('proof the accepted fa4e66b preview is preserved at build and request time',()=>{
  const cfg={...meta,COMMIT_REF:'fa4e66b8df4ffc1cd6721102b39e1388761a6d2f',
    DEPLOY_ID:'6b317af1f0ac577e72c7c54f'};
  const normal=stamp.buildStamp(cfg);
  assert.throws(()=>stamp.buildStamp({...cfg,RVA_RECOVERY456_DISPOSABLE_RUN:randomUUID()}));
  assert.throws(()=>bindingFor({...normal,proofRun:randomUUID()}));
});

test('proof accepted c4b8c85 remains ordinary at build time and at runtime',()=>{
  const cfg={...meta,COMMIT_REF:'c4b8c858778391233f9937799dc9b44b16dd9b18',
    DEPLOY_ID:'6b31855643ae95ec752047f9'};
  const normal=stamp.buildStamp(cfg);
  assert.throws(()=>stamp.buildStamp({...cfg,RVA_RECOVERY456_DISPOSABLE_RUN:randomUUID()}));
  assert.throws(()=>bindingFor({...normal,proofRun:randomUUID()}));
});

test('proof the accepted ef2ab93 preview remains excluded from disposable use',()=>{
  const cfg={...meta,COMMIT_REF:'ef2ab93ffea29add3c2efac0adbe735eede7b812',
    DEPLOY_ID:'6b31904ad78e30ad93cd3851'};
  const normal=stamp.buildStamp(cfg);
  assert.throws(()=>stamp.buildStamp({...cfg,RVA_RECOVERY456_DISPOSABLE_RUN:randomUUID()}));
  assert.throws(()=>bindingFor({...normal,proofRun:randomUUID()}));
});

for(const [pr,DEPLOY_ID] of [
  [456,'6b319740d8de4a1e26d4bb0f'],
  [457,'6b2fbe8d091ca018ddc808d3'],
  [458,'6b2fd57a59d534f6b7b62718'],
]){
  test('proof the reviewed ordinary preview for PR '+pr+' cannot be relabelled for a disposable build',()=>{
    const cfg={...meta,DEPLOY_ID,RVA_RECOVERY456_DISPOSABLE_RUN:randomUUID()};
    assert.throws(()=>stamp.buildStamp(cfg));
    assert.throws(()=>bindingFor({head:meta.COMMIT_REF,deploy:DEPLOY_ID,proofRun:randomUUID()}));
  });
}

test('proof inherited disposable input cannot turn an ordinary preview into a proof',()=>{
  const inherited={RVA_RECOVERY456_DISPOSABLE_RUN:randomUUID()};
  assert.throws(()=>stamp.buildStamp(Object.assign(Object.create(inherited),meta)));
  assert.throws(()=>stamp.buildStamp(Object.assign(Object.create(meta),inherited)));
});

test('proof contradictory branch inputs cannot designate a disposable preview',()=>{
  const cfg={...meta,HEAD:meta.BRANCH,RVA_RECOVERY456_DISPOSABLE_RUN:randomUUID()};
  assert.throws(()=>stamp.buildStamp({...cfg,BRANCH:'main'}));
  assert.throws(()=>stamp.buildStamp({...cfg,HEAD:''}));
  assert.equal(stamp.buildStamp(cfg).proofRun,cfg.RVA_RECOVERY456_DISPOSABLE_RUN);
});

test('proof immutable disposable identity cannot depend on mutable accessors or hidden keys',()=>{
  const proofRun=randomUUID();
  const cfg={...meta,RVA_RECOVERY456_DISPOSABLE_RUN:proofRun};
  let reads=0;
  const accessor={get(){reads++;return meta.DEPLOY_ID;},enumerable:true};
  assert.throws(()=>stamp.buildStamp(Object.defineProperty(cfg,'DEPLOY_ID',accessor)));
  const clean={head:meta.COMMIT_REF,deploy:meta.DEPLOY_ID,proofRun};
  for(const stamp of [Object.defineProperty({...clean},'deploy',accessor),
    Object.defineProperty({...clean},'ordinary',{value:true}),{...clean,[Symbol()]:true}])
    assert.throws(()=>bindingFor(stamp));
  assert.equal(reads,0);
});

test('proof the ordinary d84fb54 preview stays protected in both build and runtime bindings',()=>{
  const cfg={...meta,DEPLOY_ID:'6b31a13b4dac0443f0d2913b',COMMIT_REF:'d84fb54d0b0c52cba2d3fa697b5e0bd36e0cab84'};
  const normal=stamp.buildStamp(cfg);
  assert.throws(()=>stamp.buildStamp({...cfg,RVA_RECOVERY456_DISPOSABLE_RUN:randomUUID()}));
  assert.throws(()=>bindingFor({...normal,proofRun:randomUUID()}));
});

// Independently compared with Netlify metadata and the GitHub check and
// status histories for all 39 commits through 37b7181. Never infer that
// this subset covers deleted, unlisted or subsequent previews.
test('proof the protected deployment to commit mapping matches the reviewed minimum',()=>{
  const pairs=Object.entries(stamp.preserved456).sort();
  assert.equal(hash('sha256',JSON.stringify(pairs)),'ecefe71ae3b12675bf6c7a1e8034f9f7f7800145312a2a138518649324db8632');
  assert.equal(pairs.length,39);
});

for(const [label,DEPLOY_ID] of [
  ['the first PR commit','6b2fac1883d1475b518541ca'],['the pre-hardening head','6b2fdbdbfcd8b4b6157234a8'],
  ['the accepted b2d6a61 preview','6b31aa9fd09ff967a8de737c'],
]){
  test('proof disposable use excludes '+label+' even under another commit',()=>{
    const proofRun=randomUUID();
    assert.throws(()=>stamp.buildStamp({...meta,DEPLOY_ID,RVA_RECOVERY456_DISPOSABLE_RUN:proofRun}));
    assert.throws(()=>bindingFor({head:meta.COMMIT_REF,deploy:DEPLOY_ID,proofRun}));
  });
}

test('proof all protected previews are ordinary only at their recorded heads',()=>{
  for(const [DEPLOY_ID,COMMIT_REF] of Object.entries(stamp.preserved456)){
    assert.deepEqual(stamp.buildStamp({...meta,DEPLOY_ID,COMMIT_REF}),{deploy:DEPLOY_ID,head:COMMIT_REF});
    assert.throws(()=>stamp.buildStamp({...meta,DEPLOY_ID,COMMIT_REF,RVA_RECOVERY456_DISPOSABLE_RUN:randomUUID()}));
    assert.throws(()=>stamp.buildStamp({...meta,DEPLOY_ID}));
  }
});

test('proof an ordinary stamp cannot borrow an event or reporting deployment',()=>{
  for(const DEPLOY_ID of ['6b2fbe8d091ca018ddc808d3','6b2fd57a59d534f6b7b62718'])
    assert.throws(()=>stamp.buildStamp({...meta,DEPLOY_ID}));
});

test('proof fb2a6b7 remains an ordinary deployment at the recorded commit alone',()=>{
  const cfg={...meta,DEPLOY_ID:'6b31b39291c6d5c381a68e41',COMMIT_REF:'fb2a6b7032620d44f73118919592452cd48f43ec'};
  assert.deepEqual(stamp.buildStamp(cfg),{head:cfg.COMMIT_REF,deploy:cfg.DEPLOY_ID});
  assert.throws(()=>stamp.buildStamp({...cfg,COMMIT_REF:meta.COMMIT_REF}));
  assert.throws(()=>stamp.buildStamp({...cfg,RVA_RECOVERY456_DISPOSABLE_RUN:randomUUID()}));
});

test('proof a new exercise cannot repurpose the fb2a6b7 deployment at runtime',()=>{
  assert.throws(()=>bindingFor({head:meta.COMMIT_REF,deploy:'6b31b39291c6d5c381a68e41',proofRun:randomUUID()}));
});

const accepted={deploy:'6b31bd9019f67487df1f0781',head:'56f0a875651073c49e0006a9b1ec467375989b25'};

test('proof 56f0a87 stays ordinary at its own commit in the build and reader',()=>{
  const cfg={...meta,DEPLOY_ID:accepted.deploy,COMMIT_REF:accepted.head};
  assert.deepEqual(stamp.buildStamp(cfg),accepted);
  assert.equal(bindingFor(accepted).head,accepted.head);
  assert.throws(()=>stamp.buildStamp({...cfg,RVA_RECOVERY456_DISPOSABLE_RUN:randomUUID()}));
  assert.throws(()=>bindingFor({...accepted,proofRun:randomUUID()}));
});

test('proof ordinary preview head conflicts are rejected even on a direct reader binding',()=>{
  for(const [deploy,head] of Object.entries(stamp.preserved456)){
    assert.equal(bindingFor({deploy,head}).head,head);
    assert.throws(()=>bindingFor({deploy,head:meta.COMMIT_REF}));
  }
});

for(const [kind,patch] of [
  ['event preview',{deploy:'6b2fbe8d091ca018ddc808d3'}],
  ['reporting preview',{deploy:'6b2fd57a59d534f6b7b62718'}],
  ['empty deploy identifier',{deploy:'0'.repeat(24)}],
  ['empty commit identifier',{head:'0'.repeat(40)}],
]){
  test('proof ordinary identity rejects '+kind+' consistently before reader selection',()=>{
    const input={head:meta.COMMIT_REF,deploy:meta.DEPLOY_ID,...patch};
    assert.throws(()=>bindingFor(input));
    assert.throws(()=>stamp.buildStamp({...meta,COMMIT_REF:input.head,DEPLOY_ID:input.deploy}));
  });
}

for(const key of ['head','deploy']){
  test('proof ordinary reader ignores computed or inherited '+key+' fields',()=>{
    let touches=0;
    const dynamic=Object.defineProperty({...accepted},key,{enumerable:true,
      get(){touches++;return accepted[key];}});
    assert.throws(()=>bindingFor(dynamic));
    assert.equal(touches,0);
    const inherited=Object.assign(Object.create({[key]:accepted[key]}),accepted);
    delete inherited[key];
    assert.throws(()=>bindingFor(inherited));
    assert.throws(()=>bindingFor(Object.defineProperty({...accepted},key,{enumerable:false})));
  });
}

test('proof ordinary reader rejects hidden and inherited exercise switches',()=>{
  for(const candidate of [Object.assign(Object.create({proofRun:randomUUID()}),accepted),
      {...accepted,exercise_id:randomUUID()},Object.defineProperty({...accepted},'extra',{value:true}),
      {...accepted,[Symbol('extra')]:true}]) assert.throws(()=>bindingFor(candidate));
});

test('proof ordinary and disposable stamps allow distinct same-commit rebuilds',()=>{
  const another={...accepted,deploy:'d'.repeat(24)};
  assert.equal(bindingFor(another).deploy,another.deploy);
  const proofRun=randomUUID();
  assert.equal(bindingFor({...another,proofRun}).proof_run,proofRun);
});

// These IDs are verified ordinary builds on this site. A branch name alone
// does not distinguish an older preview from a disposable build.
const parentPreview={deploy:'6b31c6121e283917a6238261',head:'e8e10689005a99bdd7f25234f2f1b019bfed9e61'};
test('proof e8e1068 stays ordinary and remains attached to its reviewed head',()=>{
  const cfg={...meta,DEPLOY_ID:parentPreview.deploy,COMMIT_REF:parentPreview.head};
  assert.deepEqual(stamp.buildStamp(cfg),parentPreview);
  assert.equal(bindingFor(parentPreview).head,parentPreview.head);
  assert.throws(()=>stamp.buildStamp({...cfg,COMMIT_REF:meta.COMMIT_REF}));
  assert.throws(()=>bindingFor({...parentPreview,head:meta.COMMIT_REF}));
});

test('proof e8e1068 cannot become a disposable build or reader',()=>{
  const proofRun=randomUUID();
  assert.throws(()=>stamp.buildStamp({...meta,DEPLOY_ID:parentPreview.deploy,
    COMMIT_REF:parentPreview.head,RVA_RECOVERY456_DISPOSABLE_RUN:proofRun}));
  assert.throws(()=>bindingFor({...parentPreview,proofRun}));
});

for(const [pr,deploy,head] of [
  [457,'6b2fb44c8d378eec311eec11','12337285ca885b7d2222e6f52ed9d913f5f77f7a'],
  [457,'6b2fb4a5948beb8cc4236d0e','aa92fc1aa74c97d124b83529426291bbe1da609b'],
  [458,'6b2fd39a05b56f40f9c57547','ede792942c71f744c265362e965a9cf801216b82'],
]){
  const label='proof prior sibling #'+pr+' '+head.slice(0,7);
  test(label+' cannot become an ordinary 456 preview',()=>{
    for(const commit of [head,meta.COMMIT_REF]){
      assert.throws(()=>stamp.buildStamp({...meta,DEPLOY_ID:deploy,COMMIT_REF:commit}));
      assert.throws(()=>bindingFor({head:commit,deploy}));
    }
  });
  test(label+' cannot become a disposable 456 preview',()=>{
    const proofRun=randomUUID();
    for(const commit of [head,meta.COMMIT_REF]){
      assert.throws(()=>stamp.buildStamp({...meta,DEPLOY_ID:deploy,COMMIT_REF:commit,
        RVA_RECOVERY456_DISPOSABLE_RUN:proofRun}));
      assert.throws(()=>bindingFor({head:commit,deploy,proofRun}));
    }
  });
}

// The ordinary #456 preview built for 2c3ee46 is now part of the minimum.
const reviewed={deploy:'6b31d027d78e30ad93e0a9a9',head:'2c3ee462ce0c42887d4cfafc316fe781b3bc16c2'};
test('proof 2c3ee46 rejects reassignment to another ordinary head',()=>{
  assert.equal(bindingFor(reviewed).head,reviewed.head);
  assert.throws(()=>bindingFor({...reviewed,head:meta.COMMIT_REF}));
  assert.throws(()=>stamp.buildStamp({...meta,DEPLOY_ID:reviewed.deploy}));
});

test('proof 2c3ee46 cannot become a disposable exercise even on the recorded head',()=>{
  const proofRun=randomUUID();
  assert.throws(()=>stamp.buildStamp({...meta,DEPLOY_ID:reviewed.deploy,
    COMMIT_REF:reviewed.head,RVA_RECOVERY456_DISPOSABLE_RUN:proofRun}));
  assert.throws(()=>bindingFor({...reviewed,proofRun}));
});

// The ordinary #456 preview built for 246c1a1 is now part of the minimum.
const previousBuild={deploy:'6b31d8e6a71a75f353ac4db8',head:'246c1a1579715b6c6dceccad682c81a364a2dbe6'};
test('proof 246c1a1 rejects reassignment to another ordinary head',()=>{
  assert.equal(bindingFor(previousBuild).head,previousBuild.head);
  assert.throws(()=>bindingFor({...previousBuild,head:meta.COMMIT_REF}));
  assert.throws(()=>stamp.buildStamp({...meta,DEPLOY_ID:previousBuild.deploy}));
});

test('proof 246c1a1 cannot become a disposable exercise even on the recorded head',()=>{
  const proofRun=randomUUID();
  assert.throws(()=>stamp.buildStamp({...meta,DEPLOY_ID:previousBuild.deploy,
    COMMIT_REF:previousBuild.head,RVA_RECOVERY456_DISPOSABLE_RUN:proofRun}));
  assert.throws(()=>bindingFor({...previousBuild,proofRun}));
});

// The ordinary #456 preview built for d0a7df3 is now part of the minimum.
const priorOrdinary={deploy:'6b31e32a20eb6bdbb97e4959',head:'d0a7df3437a119e424d649ee94063b02d05be480'};
test('proof d0a7df3 rejects reassignment to another ordinary head',()=>{
  assert.equal(bindingFor(priorOrdinary).head,priorOrdinary.head);
  assert.throws(()=>bindingFor({...priorOrdinary,head:meta.COMMIT_REF}));
  assert.throws(()=>stamp.buildStamp({...meta,DEPLOY_ID:priorOrdinary.deploy}));
});

test('proof d0a7df3 cannot become a disposable exercise even on the recorded head',()=>{
  const proofRun=randomUUID();
  assert.throws(()=>stamp.buildStamp({...meta,DEPLOY_ID:priorOrdinary.deploy,
    COMMIT_REF:priorOrdinary.head,RVA_RECOVERY456_DISPOSABLE_RUN:proofRun}));
  assert.throws(()=>bindingFor({...priorOrdinary,proofRun}));
});

// The ordinary #456 preview built for 0a0a5e7 is now part of the minimum.
const checkpointParent={deploy:'6b31eb64c7278dfe2d6211a2',head:'0a0a5e710baa1e61ab717dbd28fa60829b74f7d8'};
test('proof 0a0a5e7 rejects reassignment to another ordinary head',()=>{
  assert.equal(bindingFor(checkpointParent).head,checkpointParent.head);
  assert.throws(()=>bindingFor({...checkpointParent,head:meta.COMMIT_REF}));
  assert.throws(()=>stamp.buildStamp({...meta,DEPLOY_ID:checkpointParent.deploy}));
});

test('proof 0a0a5e7 cannot become a disposable exercise even on the recorded head',()=>{
  const proofRun=randomUUID();
  assert.throws(()=>stamp.buildStamp({...meta,DEPLOY_ID:checkpointParent.deploy,
    COMMIT_REF:checkpointParent.head,RVA_RECOVERY456_DISPOSABLE_RUN:proofRun}));
  assert.throws(()=>bindingFor({...checkpointParent,proofRun}));
});

// The ordinary #456 preview built for abe2823 is now part of the minimum.
const retainedParent={deploy:'6b31f57b048f759d8874c4eb',head:'abe2823da2319371796f4ad858159f5f6beea4e5'};
test('proof abe2823 rejects reassignment to another ordinary head',()=>{
  assert.equal(bindingFor(retainedParent).head,retainedParent.head);
  assert.throws(()=>bindingFor({...retainedParent,head:meta.COMMIT_REF}));
  assert.throws(()=>stamp.buildStamp({...meta,DEPLOY_ID:retainedParent.deploy}));
});

test('proof abe2823 cannot become a disposable exercise even on the recorded head',()=>{
  const proofRun=randomUUID();
  assert.throws(()=>stamp.buildStamp({...meta,DEPLOY_ID:retainedParent.deploy,
    COMMIT_REF:retainedParent.head,RVA_RECOVERY456_DISPOSABLE_RUN:proofRun}));
  assert.throws(()=>bindingFor({...retainedParent,proofRun}));
});

// The ordinary #456 preview built for 60822f2 is now part of the minimum.
const observationParent={deploy:'6b31feec053852fb2a4c64b1',head:'60822f2012f954e608f3e58ea294bf6c06fb2869'};
test('proof 60822f2 rejects reassignment to another ordinary head',()=>{
  assert.equal(bindingFor(observationParent).head,observationParent.head);
  assert.throws(()=>bindingFor({...observationParent,head:meta.COMMIT_REF}));
  assert.throws(()=>stamp.buildStamp({...meta,DEPLOY_ID:observationParent.deploy}));
});

test('proof 60822f2 cannot become a disposable exercise even on the recorded head',()=>{
  const proofRun=randomUUID();
  assert.throws(()=>stamp.buildStamp({...meta,DEPLOY_ID:observationParent.deploy,
    COMMIT_REF:observationParent.head,RVA_RECOVERY456_DISPOSABLE_RUN:proofRun}));
  assert.throws(()=>bindingFor({...observationParent,proofRun}));
});

// The ordinary #456 preview built for 06aa4ef is now part of the minimum.
const linkedParent={deploy:'6b3208c762c03cfeb05b120f',head:'06aa4ef48c4f118f928909d40a9a6b7bbefc978c'};
test('proof 06aa4ef rejects reassignment to another ordinary head',()=>{
  assert.equal(bindingFor(linkedParent).head,linkedParent.head);
  assert.throws(()=>bindingFor({...linkedParent,head:meta.COMMIT_REF}));
  assert.throws(()=>stamp.buildStamp({...meta,DEPLOY_ID:linkedParent.deploy}));
});

test('proof 06aa4ef cannot become a disposable exercise even on the recorded head',()=>{
  const proofRun=randomUUID();
  assert.throws(()=>stamp.buildStamp({...meta,DEPLOY_ID:linkedParent.deploy,
    COMMIT_REF:linkedParent.head,RVA_RECOVERY456_DISPOSABLE_RUN:proofRun}));
  assert.throws(()=>bindingFor({...linkedParent,proofRun}));
});

// The ordinary #456 preview built for 00e7213 is now part of the minimum.
const anchorParent={deploy:'6b32110b9b9c72209f4825d0',head:'00e7213a41333ec6d491aab61b68b74497f4b641'};
test('proof 00e7213 rejects reassignment to another ordinary head',()=>{
  assert.equal(bindingFor(anchorParent).head,anchorParent.head);
  assert.throws(()=>bindingFor({...anchorParent,head:meta.COMMIT_REF}));
  assert.throws(()=>stamp.buildStamp({...meta,DEPLOY_ID:anchorParent.deploy}));
});

test('proof 00e7213 cannot become a disposable exercise even on the recorded head',()=>{
  const proofRun=randomUUID();
  assert.throws(()=>stamp.buildStamp({...meta,DEPLOY_ID:anchorParent.deploy,
    COMMIT_REF:anchorParent.head,RVA_RECOVERY456_DISPOSABLE_RUN:proofRun}));
  assert.throws(()=>bindingFor({...anchorParent,proofRun}));
});

// The ordinary #456 preview built for aad9939 is now part of the minimum.
const workerParent={deploy:'6b321fa61e4b4ba64f7b9192',head:'aad9939ad920dbc9f2ba0f702c06afeb45beb53f'};
test('proof aad9939 rejects reassignment to another ordinary head',()=>{
  assert.equal(bindingFor(workerParent).head,workerParent.head);
  assert.throws(()=>bindingFor({...workerParent,head:meta.COMMIT_REF}));
  assert.throws(()=>stamp.buildStamp({...meta,DEPLOY_ID:workerParent.deploy}));
});

test('proof aad9939 cannot become a disposable exercise even on the recorded head',()=>{
  const proofRun=randomUUID();
  assert.throws(()=>stamp.buildStamp({...meta,DEPLOY_ID:workerParent.deploy,
    COMMIT_REF:workerParent.head,RVA_RECOVERY456_DISPOSABLE_RUN:proofRun}));
  assert.throws(()=>bindingFor({...workerParent,proofRun}));
});

const continuityParent={deploy:'6b32347368ac877364dc4000',head:'7fe7059d886f620e067e65609a26bfc700a4ca9c'};
test('proof continuity preserves the 7fe7059 ordinary deployment at its recorded head only',()=>{
  assert.equal(bindingFor(continuityParent).head,continuityParent.head);
  assert.throws(()=>bindingFor({...continuityParent,head:meta.COMMIT_REF}));
  assert.throws(()=>stamp.buildStamp({...meta,DEPLOY_ID:continuityParent.deploy}));
});
test('proof continuity excludes the 7fe7059 deployment from disposable use',()=>{
  const proofRun=randomUUID();
  assert.throws(()=>stamp.buildStamp({...meta,DEPLOY_ID:continuityParent.deploy,
    COMMIT_REF:continuityParent.head,RVA_RECOVERY456_DISPOSABLE_RUN:proofRun}));
  assert.throws(()=>bindingFor({...continuityParent,proofRun}));
});

const journalParent={deploy:'6b323c15251cd76179fd05e8',head:'58391abf19fcdaff19ad3d50105d75fdd666ab53'};
test('proof continuity preserves the 58391ab ordinary deployment at its recorded head only',()=>{
  assert.equal(bindingFor(journalParent).head,journalParent.head);
  assert.throws(()=>bindingFor({...journalParent,head:meta.COMMIT_REF}));
  assert.throws(()=>stamp.buildStamp({...meta,DEPLOY_ID:journalParent.deploy}));
});
test('proof continuity excludes the 58391ab deployment from disposable use',()=>{
  const proofRun=randomUUID();
  assert.throws(()=>stamp.buildStamp({...meta,DEPLOY_ID:journalParent.deploy,
    COMMIT_REF:journalParent.head,RVA_RECOVERY456_DISPOSABLE_RUN:proofRun}));
  assert.throws(()=>bindingFor({...journalParent,proofRun}));
});

const boundParent={deploy:'6b3245659b64d58048d30053',head:'9321d30d5c8e5f71b62919693e7717763b73acfa'};
test('proof continuity preserves the 9321d30 ordinary deployment at its recorded head only',()=>{
  assert.equal(bindingFor(boundParent).head,boundParent.head);
  assert.throws(()=>bindingFor({...boundParent,head:meta.COMMIT_REF}));
  assert.throws(()=>stamp.buildStamp({...meta,DEPLOY_ID:boundParent.deploy}));
});
test('proof continuity excludes the 9321d30 deployment from disposable use',()=>{
  const proofRun=randomUUID();
  assert.throws(()=>stamp.buildStamp({...meta,DEPLOY_ID:boundParent.deploy,
    COMMIT_REF:boundParent.head,RVA_RECOVERY456_DISPOSABLE_RUN:proofRun}));
  assert.throws(()=>bindingFor({...boundParent,proofRun}));
});

const historyParent={deploy:'6b324e2d83dfaa209053a9a1',head:'9701d1b4f145296afddcb131178e188826cfa103'};
test('proof continuity preserves the 9701d1b ordinary deployment at its recorded head only',()=>{
  assert.equal(bindingFor(historyParent).head,historyParent.head);
  assert.throws(()=>bindingFor({...historyParent,head:meta.COMMIT_REF}));
  assert.throws(()=>stamp.buildStamp({...meta,DEPLOY_ID:historyParent.deploy}));
});
test('proof continuity excludes the 9701d1b deployment from disposable use',()=>{
  const proofRun=randomUUID();
  assert.throws(()=>stamp.buildStamp({...meta,DEPLOY_ID:historyParent.deploy,
    COMMIT_REF:historyParent.head,RVA_RECOVERY456_DISPOSABLE_RUN:proofRun}));
  assert.throws(()=>bindingFor({...historyParent,proofRun}));
});

const prefixParent={deploy:'6b3257f04d8b1d51ad2cf6dd',head:'37b7181d1743768ef19bbf962835f19913063123'};
test('proof continuity preserves the 37b7181 ordinary deployment at its recorded head only',()=>{
  assert.equal(bindingFor(prefixParent).head,prefixParent.head);
  assert.throws(()=>bindingFor({...prefixParent,head:meta.COMMIT_REF}));
  assert.throws(()=>stamp.buildStamp({...meta,DEPLOY_ID:prefixParent.deploy}));
});
test('proof continuity excludes the 37b7181 deployment from disposable use',()=>{
  const proofRun=randomUUID();
  assert.throws(()=>stamp.buildStamp({...meta,DEPLOY_ID:prefixParent.deploy,
    COMMIT_REF:prefixParent.head,RVA_RECOVERY456_DISPOSABLE_RUN:proofRun}));
  assert.throws(()=>bindingFor({...prefixParent,proofRun}));
});
