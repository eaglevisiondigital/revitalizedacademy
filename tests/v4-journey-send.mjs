// Synthetic only. No provider client, real login, message or release.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { test, before, after } from 'node:test';
import { leadReport } from '../supabase/functions/journey-link/lead.ts';
import { action, assign, choices, complete, createStore, hash, reviewMigration, reviewedDocument, sendMigration,
  queueReview, snapshot, staffApprove, uuid, workflow } from '../scripts/staging/v4-journey/store.mjs';
import { email as payload, sms, original, originalHash, applyStaffReview, review } from './v4-journey-input.mjs';

const proof={synthetic:true,review_sql_sha256:hash(readFileSync(reviewMigration)),send_sql_sha256:hash(readFileSync(sendMigration)),baseline:[],blocked:[],delivered:[]};
proof.action_center_capture=Boolean(process.env.JOURNEY_ACTION);
if (review) proof.staff_review={...review.filters,sha256:hash(JSON.stringify(review))};
const one=async(tx,sql,params=[])=> (await tx.query(sql,params)).rows[0];
const result=async tx=>(await one(tx,'select public.journey_lead_roadmap($1,$2,$3) as result',
  [hash('a'.repeat(64)),uuid(11),uuid(21)])).result;
const counts=async tx=>one(tx,`select
  (select count(*)::int from private.journey_lead_receipts) receipts,
  (select count(*)::int from private.vitality_roadmap_versions) member_versions,
  (select count(*)::int from journey_events where event_type='report_sent') sent_events,
  (select status from vitality_reports where id=$1) status,
  (select current_step_key from contact_journeys where id=$2) step,
  (select member_release from private.roadmap_queue_cases where report_id=$3 and not proof) member_release`,
  [uuid(41),uuid(21),uuid(91)]);
let db;
before(async()=>{db=await createStore({send:false,document:original});});
after(async()=>{
  await db?.close();
  if(process.env.JOURNEY_SEND_RESULTS) writeFileSync(process.env.JOURNEY_SEND_RESULTS,JSON.stringify(proof,null,2)+'\n');
});

test('All seven existing Journey functions and triggers match the schema baseline',()=>{
  const sql=readFileSync(workflow,'utf8');
  for(const m of sql.matchAll(/^-- (supabase\/baselines\/.+schema\.sql):(\d+)-(\d+), (\d+)$/gm)){
    const [,path,start,end,line]=m;
    const source=readFileSync(path,'utf8').split('\n');
    const block=source.slice(start-1,Number(end)).join('\n')+'\n'+source[line-1];
    assert.ok(sql.includes(block),path+':'+start);
    proof.baseline.push({trigger:source[line-1].split(' ')[2],sha256:hash(block)});
  }
  assert.equal(proof.baseline.length,7);
});

test('The saved case has all 12 answer blocks, Whole Person first and 40 private days',async()=>{
  const {rows}=await db.query('select version,document from private.roadmap_queue_events where report_id=$1 and not proof and document is not null order by sequence',[uuid(91)]);
  assert.deepEqual(rows.map(row=>row.version),[1,2,3]);
  assert.deepEqual(rows[0].document,original);
  const {body,plan}=original;
  assert.notEqual(rows[1].document.body,body);
  assert.deepEqual(rows[2].document,{...original,q92:'Synthetic review complete',q123:'Synthetic review complete'});
  const groups=Array.from(body.matchAll(/^Source answers \| (.+)$/gm),m=>m[1]);
  assert.deepEqual(groups,['Whole Person snapshot',...choices.drivers.map(d=>d.driver)]);
  assert.equal(body.match(/^Your answers$/gm).length,12);
  const days=Array.from(plan.matchAll(/^Day (\d+):/gm),m=>Number(m[1]));
  assert.deepEqual(days,Array.from({length:40},(_,i)=>i+1));
  proof.input={full_generator:Boolean(process.env.JOURNEY_HELD),sha256:originalHash,groups,
    private_body_sha256:hash(body),private_plan_sha256:hash(plan),days:days.length};
});

test('A reviewed version and a working link alone do not expose the steps',async()=>{
  proof.before=await counts(db);
  assert.deepEqual(proof.before,{receipts:0,member_versions:0,sent_events:0,status:'in_review',
    step:'report_review',member_release:'held'});
  assert.equal(await result(db),null);
  for(const role of ['anon','authenticated','service_role']){
    const row=await one(db,`select
      has_table_privilege($1::name,'private.journey_lead_receipts','select,insert,update,delete') as receipts,
      has_table_privilege($1::name,'private.journey_lead_sources','select,insert,update,delete') as sources,
      has_function_privilege($1::name,'private.journey_lead_steps(jsonb)','execute') as parser,
      has_function_privilege($1::name,'private.import_v4_journey_lead(uuid,uuid,uuid,uuid,uuid,text,jsonb)','execute') as intake`,[role]);
    assert.deepEqual(row,{receipts:false,sources:false,parser:false,intake:false});
  }
});

async function blocked(label,fn,reason) {
  await assert.rejects(db.transaction(fn),err=> {
    assert.match(err.message,reason,label+': '+err.message);
    return true;
  },label);
  assert.deepEqual(await counts(db),proof.before,label);
  assert.equal(await result(db),null,label);
  proof.blocked.push(label);
}
const lateSave=`insert into private.roadmap_queue_events(report_id,proof,sequence,version,kind,actor,seat,document,created_at,reason)
  select report_id,false,6,4,'save',actor,seat,document,clock_timestamp(),'Synthetic new version'
    from private.roadmap_queue_events where sequence=3`;
test('Only a new lead review can be bound at intake',async()=>{
  for(const [name,override] of [
    ['existing held review',{review:42}],['wrong contact at intake',{contact:11}],
    ['wrong assessment at intake',{assessment:31}],['wrong Journey at intake',{journey:21}]
  ]) await blocked(name,async tx=>{
    // Use a fresh public report on the second Journey with no existing case ID.
    await tx.query("update vitality_reports set id=$1 where id=$2",[uuid(45),uuid(42)]);
    await tx.query('select private.import_v4_journey_lead($1,$2,$3,$4,$5,$6,$7)',
      [uuid(override.review??95),uuid(45),uuid(override.contact??12),uuid(override.assessment??32),
       uuid(override.journey??22),'Second lead',JSON.stringify(reviewedDocument())]);
  },/Check the new V4 lead/);
});
test('Check both votes on the final document again at completion',async()=>{
  for(const [name,change] of Object.entries({
    'missing Elle':"delete from private.roadmap_queue_events where sequence=5",
    'missing Justyn':"delete from private.roadmap_queue_events where sequence=4",
    'prior version':"update private.roadmap_queue_events set version=2 where sequence=5",
    'proof vote':"update private.roadmap_queue_events set proof=true where sequence=5",
    'owner vote':"update private.roadmap_queue_events set seat='Owner' where sequence=5",
    'duplicate identity':"update private.roadmap_queue_events set actor='"+uuid(81)+"' where sequence=5",
    'unauthorized reviewer':"delete from private.roadmap_queue_access where seat='Justyn Oliver'",
    'expired when approved':"update private.roadmap_queue_access set expires_at=now()-interval '1 day'",
  })){
    await blocked(name,async tx=>{
      await staffApprove(tx); await assign(tx,payload); await tx.exec(change); await complete(tx);
    },/Both Founders/);
  }
  await blocked('Justyn v3 plus Elle v4 after a new save',async tx=>{
    await queueReview(tx,82,'save',3,5,{q92:'Another synthetic correction'});
    await queueReview(tx,82,'approve',4,6);
    const {rows}=await tx.query("select seat,version from private.roadmap_queue_events where version=4 and kind='approve'");
    assert.deepEqual(rows,[{seat:'Elle Sherwood',version:4}]);
    await tx.query("select set_config('fixture.actor',$1,true)",[uuid(71)]);
    await staffApprove(tx,4);
  },/Both Founders/);
  await blocked('stale approval at review',async tx=>{
    await tx.exec('delete from private.roadmap_queue_events where sequence=5'); await staffApprove(tx);
  },/Both Founders/);
  await blocked('later save',async tx=>{
    await staffApprove(tx); await assign(tx,payload); await tx.exec(lateSave);
    const current=await one(tx,'select status,journey_lead_version,approved_at from vitality_reports where id=$1',[uuid(41)]);
    assert.deepEqual(current,{status:'in_review',journey_lead_version:4,approved_at:null});
    await complete(tx);
  },/not ready/);
});

test('Only a scoped, active report_send action with the correct link qualifies',async()=>{
  for(const [name,change,reason] of [
    ['rebound action',"update journey_step_actions set metadata='{}'",/Prepare a new action/],
    ['direct status change',"update vitality_reports set status='sent',sent_at=now() where id='"+uuid(41)+"'",/Complete the approved/],
    ['skipped',"update contact_journey_steps set status='skipped' where step_key='report_send'",/Complete the approved/],
    ['waived',"update contact_journey_steps set status='waived' where step_key='report_send'",/Complete the approved/],
    ['replaced recipient',"update vitality_reports set contact_id='"+uuid(12)+"' where id='"+uuid(41)+"'",/Invalid Journey/],
    ['swapped version',"update vitality_reports set journey_lead_version=4 where id='"+uuid(41)+"'",/Invalid Journey/],
    ['direct membership',"update contact_journeys set journey_key='direct_membership'",/not ready/],
    ['membership added',"insert into client_access values('"+uuid(11)+"','active')",/not ready/],
    ['revoked link','update journey_access_links set active=false',/delivery link/],
    ['expired link',"update journey_access_links set expires_at=now()-interval '1 day'",/delivery link/],
    ['wrong issuer',"update journey_access_links set created_by='"+uuid(72)+"'",/delivery link/],
    ['other contact',"update journey_access_links set contact_id='"+uuid(12)+"'",/delivery link/],
    ['foreign Journey',"update journey_access_links set journey_id='"+uuid(22)+"'",/delivery link/],
    ['missing CRM rights',"set local fixture.denied='crm.manage'",/insufficient_privilege/],
    ['missing health rights',"set local fixture.denied='health.progress.manage'",/insufficient_privilege/],
    ['outside staff scope',"set local fixture.outside='1'",/insufficient_privilege/],
  ]){
    await blocked(name,async tx=>{
      await staffApprove(tx); await assign(tx,payload); await tx.exec(change); await complete(tx,true);
    },reason);
  }
  for(const [name,changes] of Object.entries({
    'link ID missing':{metadata:{}},
    'another active link':{metadata:{...action.metadata,journey_link_id:uuid(3)}},
    'other report':{metadata:{...action.metadata,report_id:uuid(42)}},
    'other version':{metadata:{...action.metadata,version:2}},
    'client-supplied projection':{metadata:snapshot},
    'body missing link':{body:'Ready.'},
    'wrong host':{body:action.body.replace('revitalizedacademy.com','example.invalid')},
    'two links':{body:action.body+'\n'+action.body},
  })) await blocked(name,async tx=>{
    await staffApprove(tx); await assign(tx,{...payload,...changes});
  },/delivery link|secure Journey link/);
});

test('No fallback to stale steps, extra steps or private calendar actions',async()=>{
  const first=choices.drivers[0].steps[0];
  for(const [name,replacement] of Object.entries({
    'unlabelled private day':original.plan.match(/^Day 40: (.+)$/m)[1].toLowerCase(),
    'copied answer row':original.body.split('\nYour answers\n')[1].split('\n')[0],
    'private snapshot heading':'Whole Person snapshot',
    'plan heading':'40-day plan',
    'daily label':'Day 9: synthetic task.',
    'markup':'<b>bold</b>',
    'link':'https://example.invalid/private',
    'hidden list':'A. 2. Extra.',
    'four choices':first+'\n2. More\n3. Third\n4. Fourth',
    'missing review paragraph':'How we review\n\nCoach’s recommendations',
    'invalid numbering':first+'\n3. Extra',
  })) await blocked(name,async tx=>{
    const {document:doc}=await one(tx,'select document from private.roadmap_queue_events where sequence=3');
    doc.body=doc.body.replace(first,replacement);
    await tx.query("update private.roadmap_queue_events set document=$1 where sequence=3",[JSON.stringify(doc)]);
    await staffApprove(tx);
  },/Check the V4 next steps/);
  await blocked('reader rejection rolls back the whole send',async tx=>{
    await staffApprove(tx); await assign(tx,payload);
    await tx.exec("insert into private.roadmap_queue_cases values('"+uuid(41)+"',false,'Unlinked',repeat('b',64),'held')");
    await complete(tx);
  },/Could not verify/);
});

async function delivery(tx,viaTask) {
  await applyStaffReview(tx);
  const captured=viaTask?sms:payload;
  await assign(tx,captured);
  const stored=await one(tx,'select * from journey_step_actions where id=$1',[uuid(61)]);
  for(const [key,value] of Object.entries(captured)){
    assert.deepEqual(key==='due_at'?stored[key].toISOString():stored[key],value,key);
  }
  assert.equal(await result(tx),null);
  assert.equal((await counts(tx)).receipts,0);
  await complete(tx,viaTask);
  const row=await one(tx,`select d.*,s.founder_report_id from private.journey_lead_receipts d
    join private.journey_lead_sources s using(report_id,version)`);
  const state=await counts(tx);
  const {rows:history}=await tx.query('select sequence,version,kind from private.roadmap_queue_events where report_id=$1 and not proof order by sequence',[uuid(91)]);
  assert.deepEqual(history.map(x=>[x.version,x.kind]),[[1,'original'],[2,'save'],[3,'save'],[3,'approve'],[3,'approve']]);
  proof.history=history;
  assert.deepEqual(state,{receipts:1,member_versions:0,sent_events:1,status:'sent',step:'outbound_call',member_release:'held'});
  const saved=row.approved_snapshot;
  assert.deepEqual(Object.keys(saved).sort(),['founder_approvals','journey_link_id','lead_preview']);
  assert.equal(row.report_id,uuid(41)); assert.equal(row.version,3); assert.equal(row.founder_report_id,uuid(91));
  assert.equal(row.action_id,uuid(61)); assert.equal(row.sent_by,uuid(71));
  assert.equal(saved.journey_link_id,captured.metadata.journey_link_id);
  assert.equal(row.version,captured.metadata.version);
  assert.equal(row.report_id,captured.metadata.report_id);
  const link=await one(tx,'select contact_id,journey_id,created_by from journey_access_links where id=$1',[saved.journey_link_id]);
  assert.deepEqual(link,{contact_id:captured.contact_id,journey_id:captured.journey_id,created_by:captured.created_by});
  assert.deepEqual(saved.lead_preview,choices);
  assert.deepEqual(await result(tx),choices);
  const votes=await tx.query(`select actor,seat,version,sequence,created_at from private.roadmap_queue_events
    where kind='approve' and not proof and report_id=$1 and version=$2 order by sequence`,[row.founder_report_id,row.version]);
  assert.equal(votes.rows.length,2);
  assert.deepEqual(votes.rows.map(v=>v.actor),(viaTask?[82,81]:[81,82]).map(uuid));
  assert.equal(saved.founder_approvals.length,2);
  for(const vote of votes.rows){
    const {approved_at,sequence,...actual}=saved.founder_approvals.find(a=>a.seat===vote.seat);
    assert.deepEqual(actual,snapshot.founder_approvals.find(a=>a.seat===vote.seat));
    assert.deepEqual(actual,{actor:vote.actor,seat:vote.seat,version:vote.version});
    assert.equal(sequence,vote.sequence);
    assert.equal(new Date(approved_at).toISOString(),vote.created_at.toISOString());
  }
  assert.doesNotMatch(JSON.stringify(saved),/RVA_PRIVATE_|Previous step|token=|plan"|history"/i);
  // PostgreSQL jsonb has its own key order. Hash the actual Edge projection in wire order.
  const wire=leadReport(await result(tx));
  assert.deepEqual(wire,{available:true,...choices});
  proof.delivered.push({channel:viaTask?'sms via follow-up task':'email via action',...state,
    report_id:row.report_id,founder_report_id:row.founder_report_id,version:row.version,action_id:row.action_id,
    link_id:saved.journey_link_id,link,action_sha256:hash(JSON.stringify(captured)),sent_by:row.sent_by,
    approval_order:votes.rows.map(v=>v.seat),votes:saved.founder_approvals,steps:choices.drivers.map(d=>d.steps.length),
    projection_sha256:hash(JSON.stringify({drivers:wire.drivers})),private_matches:0});
}
test('SMS via follow-up task binds one delivery to the reviewed version',async()=>{
  const other=await createStore({send:false,document:original,reverse:true});
  try { await delivery(other,true); } finally { await other.close(); }
});
test('Direct email completion saves exactly once. Replays cannot change the receipt',async()=>{
  await delivery(db,false);
  const first=await one(db,'select * from private.journey_lead_receipts');
  await complete(db);
  assert.deepEqual(await one(db,'select * from private.journey_lead_receipts'),first);
  assert.equal((await counts(db)).sent_events,1);
  for(const op of ['delete from private.journey_lead_receipts','update private.journey_lead_receipts set version=4']){
    await assert.rejects(db.exec(op),{code:'55000'});
  }
  await db.transaction(async tx=>{
    await tx.exec(lateSave);
    assert.equal(await result(tx),null);
    await tx.rollback();
  });
  proof.replay='one immutable receipt, one report_sent event';
});
