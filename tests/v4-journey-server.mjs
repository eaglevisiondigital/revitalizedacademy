// Exercise the Edge GET, including the actual SQL rights and projection, with no live services.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { test, before, after } from 'node:test';
import { journeyGet } from '../supabase/functions/journey-link/read.ts';
import { leadReport } from '../supabase/functions/journey-link/lead.ts';
import { choices, fixtureAdmin, hash, migration, rpc, snapshot, uuid } from '../scripts/staging/v4-journey/store.mjs';

import { createSentStore, original } from './v4-journey-input.mjs';

let db;
const args = {p_token_hash:hash('a'.repeat(64)),p_contact_id:uuid(11),p_journey_id:uuid(21)};
const proof = {synthetic:true, migration_sha256:hash(readFileSync(migration)),
  edge_read_sha256:hash(readFileSync('supabase/functions/journey-link/read.ts')),
  validator_sha256:hash(readFileSync('supabase/functions/journey-link/lead.ts')),
  denied:[], cases:{}};
const expected = {available:true,drivers:choices.drivers};
const secret = /RVA_PRIVATE_|PRIVATE_PLAN|source answers|whole person snapshot|your answers|related answers used in this review|day\s*\d+:|40.day|signed_url|client_message|storage_path|approved_snapshot|founder_approvals|"plan"\s*:/i;

before(async()=>{ db=await createSentStore(); });
after(async()=>{
  await db?.close();
  if (process.env.JOURNEY_RESULTS) writeFileSync(process.env.JOURNEY_RESULTS,JSON.stringify(proof,null,2)+'\n');
});
async function get(letter='a', extra='', admin=fixtureAdmin(db)) {
  const url='https://example.invalid/journey-link?token='+letter.repeat(64)+extra;
  const response=await journeyGet(new Request(url),admin,{appOrigin:'https://example.invalid'});
  const raw=await response.text();
  assert.match(response.headers.get('cache-control'),/no-store/);
  assert.doesNotMatch(raw+JSON.stringify([...response.headers]),secret);
  assert.doesNotMatch(JSON.stringify(JSON.parse(raw)),secret);
  return {raw,status:response.status,body:JSON.parse(raw)};
}
const writeSnapshot = data => db.query(`update private.journey_lead_receipts set approved_snapshot=$1::jsonb - array['plan','history','notes','signed_url','source_answers','body'] where report_id=$2`,[JSON.stringify(data),uuid(41)]);
function checkDenied(result) {
  assert.equal(result.status,200);
  assert.equal(result.body.report,null);
}
test('The service role alone can execute the reader. No direct access to snapshots',async()=>{
  for(const role of ['anon','authenticated','service_role']) {
    const {rows:[access]}=await db.query(`select
      has_function_privilege($1::name,'public.journey_lead_roadmap(text,uuid,uuid)','EXECUTE') as exec,
      has_table_privilege($1::name,'private.journey_lead_receipts','SELECT') as direct`,[role]);
    assert.deepEqual(access,{exec:role==='service_role',direct:false});
    proof[role]=access;
    if(!access.exec) await assert.rejects(db.transaction(async tx=>{
      await tx.exec('set local role '+role);
      await tx.query('select public.journey_lead_roadmap($1,$2,$3)',Object.values(args));
    }),{code:'42501'});
  }
});
test('Changing all 40 private days does not change one byte of the Journey response',async()=>{
  const first=await get();
  assert.equal(first.status,200);
  assert.deepEqual(first.body.report,expected);
  assert.deepEqual(await rpc(db,args),choices);
  const changed=Array.from({length:40},(_,i)=>'Day '+(i+1)+': PRIVATE_PLAN_REPLACEMENT_'+(i+1)).join('\n');
  const plans=[];
  const other=await createSentStore({plan:changed,viaTask:true});
  let second;
  try {
    for(const [store,record] of [[db,original.plan],[other,changed]]) {
      const {rows:[{plan}]}=await store.query("select document->>'plan' as plan from private.roadmap_queue_events where sequence=3");
      assert.equal(plan,record);
      assert.deepEqual(Array.from(plan.matchAll(/^Day (\d+):/gm),m=>Number(m[1])),Array.from({length:40},(_,i)=>i+1));
      plans.push(hash(plan));
    }
    second=await get('a','',fixtureAdmin(other));
  } finally { await other.close(); }
  assert.notEqual(plans[0],plans[1]);
  assert.equal(first.raw,second.raw);
  assert.equal(first.raw,(await get('a','&role=member&includePlan=true&report_id='+uuid(42))).raw);
  proof.plan_change={days:40,private_sha256:plans,full_response_sha256:[hash(first.raw),hash(second.raw)],
    bytes:Buffer.byteLength(first.raw),steps:expected.drivers.map(r=>r.steps.length),private_matches:0};
});
test('A valid Journey link does not imply permission to see a Roadmap',async()=>{
  for(const [letter,name,status] of [['a','approved',200],['b','held',200],['c','unrelated_link_same_contact',200],
    ['d','expired',404],['e','revoked',404],['f','legacy_pdf_only',200],['0','unknown',404]]) {
    const x=await get(letter);
    assert.equal(x.status,status);
    if (letter==='a') assert.deepEqual(x.body.report,expected);
    else if (status===200) checkDenied(x);
    else assert.deepEqual(Object.keys(x.body),['error']);
    proof.cases[name]={status,sha256:hash(x.raw),report:x.body.report?'steps only':'none'};
  }
  assert.equal((await get('a','&token='+'a'.repeat(64))).status,404);
  for(const x of [{p_token_hash:hash('d'.repeat(64))},{p_token_hash:hash('e'.repeat(64))},
    {p_contact_id:uuid(12)},{p_journey_id:uuid(22)},{p_token_hash:hash('b'.repeat(64))}]) {
    assert.equal(await rpc(db,{...args,...x}),null);
  }
});
test('No earlier version, cross-contact, unreleased or incomplete release fallback',async()=>{
  // From here on corrupt rows in the disposable store to exercise the reader
  // independently of its writer. The send suite enforces both original guards.
  await db.exec('alter table private.journey_lead_receipts disable trigger freeze_journey_lead_receipt; alter table vitality_reports disable trigger guard_journey_lead_report');
  const version='update private.journey_lead_sources set ';
  const report='update vitality_reports set ';
  for(const [reason,change] of Object.entries({
    'wrong version owner':version+"contact_id='"+uuid(12)+"'",
    'wrong report owner':report+"contact_id='"+uuid(12)+"'",
    'workflow mismatch':version+"workflow_id='"+uuid(32)+"'",
    'incomplete assessment':"update workflow_records set status='in_progress'",
    'direct membership':"update contact_journeys set journey_key='direct_membership'",
    'active client':"insert into client_access values('"+uuid(11)+"','active')",
    'cancelled Journey':"update contact_journeys set status='cancelled'",
    'report not sent':report+"status='review'",
    'missing sender approval':report+'approved_by=null',
    'missing receipt':'delete from private.journey_lead_receipts',
    'invalid receipt time':"update private.journey_lead_receipts set sent_at=now()+interval '1 day'",
    'future send':report+"sent_at=now()+interval '2 days'",
    'wrong version':version+"version=4",
    'newer draft':"insert into private.vitality_roadmap_versions values('"+uuid(41)+"',4,'draft')",
    'held target':"insert into private.roadmap_queue_cases values('"+uuid(41)+"',false,'Unlinked',repeat('b',64),'held')",
    'newer report':"insert into vitality_reports(id,journey_id,status,created_at) select '"+uuid(99)+"',journey_id,'review',now() from vitality_reports where id='"+uuid(41)+"'",
  })){
    await db.transaction(async tx=>{
      await tx.exec(change);
      await tx.exec('set local role service_role');
      const x=await tx.query('select public.journey_lead_roadmap($1,$2,$3) as data',Object.values(args));
      assert.equal(x.rows[0].data,null,reason);
      proof.denied.push(reason);
      await tx.rollback();
    });
  }
  assert.deepEqual(await rpc(db,args),choices);
});
test('Malformed approvals and invalid projections cannot reach the browser',async()=>{
  const mutations={
    'missing link':d=>delete d.journey_link_id,
    'missing approval':d=>d.founder_approvals.pop(),
    'owner instead of Founder':d=>d.founder_approvals[1].seat='Owner',
    'duplicate Founder':d=>d.founder_approvals[1].seat=d.founder_approvals[0].seat,
    'duplicate actor':d=>d.founder_approvals[1].actor=d.founder_approvals[0].actor,
    'prior version':d=>d.founder_approvals[1].version--,
    'no steps-only payload':d=>delete d.lead_preview,
    'extra plan key':d=>d.lead_preview.plan=d.plan,
    'wrong card count':d=>d.lead_preview.drivers.pop(),
    'wrong Driver':d=>d.lead_preview.drivers[0].driver='Other',
    'extra field':d=>d.lead_preview.drivers[0].history=d.history,
  };
  for(const [name,steps] of Object.entries({'no choices':[],'too many':['A','B','C','D'],
    'duplicate':['Same','same'],'blank':[' '],'break':['Walk\nRead'],'nested':[{plan:snapshot.plan}],
    'private source':['Whole Person snapshot'],'copied row':['Device habits · Sample response'],
    'daily instruction':['Day 21: Walk.'],'plan title':['40-day plan'],'markup':['<script>'],
    'external link':['https://example.invalid'],'inline numbered steps':['A. 2. Another.'],
    'hidden separator':['Da\u200by 1: Run.'],'unbounded':['a'.repeat(601)]})){
    mutations[name]=d=>d.lead_preview.drivers[0].steps=steps;
  }
  for(const [name,change] of Object.entries(mutations)){
    const copy=structuredClone(snapshot);
    change(copy);
    await writeSnapshot(copy);
    assert.equal(await rpc(db,args),null,name);
    checkDenied(await get());
    if(JSON.stringify(copy.lead_preview)!==JSON.stringify(choices)) assert.equal(leadReport(copy.lead_preview),null,name);
    proof.denied.push(name);
  }
  await writeSnapshot(snapshot);
  for(const fake of [async()=>({data:snapshot}),async()=>({data:choices,error:new Error('failed')}),
    async()=>{throw new Error(snapshot.plan);}]) checkDenied(await get('a','',{...fixtureAdmin(db),rpc:fake}));
  assert.deepEqual((await get()).body.report,expected);
});
