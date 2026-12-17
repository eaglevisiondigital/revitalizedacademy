'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {createFounderReview,hasCurrentFounderApproval} = require('../scripts/backend/v4-founder-review.cjs');
const {fictionalDraft, fictionalCalibrationBytes} = require('./fixtures/v4-cited-draft.cjs');

async function fixture() {
  const saved = await fictionalDraft();
  const document = JSON.parse(saved.documentBytes);
  const target = {reportId:randomUUID(),revision:1,documentHash:saved.documentHash};
  const grant = {...target,actor:randomUUID(),grantId:randomUUID(),canDecide:true,
    audience:'founder',scope:'v4-draft',sourceDigest:document.sourceDigest,
    calibrationDigest:document.calibrationRef.digest};
  const ledger = [];
  const store = {
    authorizeFounder: () => grant,
    readPrivateV4: () => ({...target,...saved}),
    readCalibrationBytes: fictionalCalibrationBytes,
    latestDecision: () => ledger.at(-1) ?? null,
    appendDecision: event => ledger.push({...event, recordedAt:new Date().toISOString()})
  };
  return {review:createFounderReview({transaction:fn=>fn(store)}),
    request:{...target,session:randomUUID()}, ledger, grant, store};
}

test('each decision belongs to the exact immutable revision and cannot be replayed',async()=>{
  const {review,request,ledger,grant} = await fixture();
  const pending = await review.view(request);
  assert.equal(pending.decision,'pending');
  const approved = await review.decide(request,{decision:'approve',sequence:0,actor:randomUUID()});
  assert.equal(approved.decision,'approve');
  assert.equal(ledger[0].actor,grant.actor);
  assert.equal(ledger[0].grantId,grant.grantId);
  await assert.rejects(review.decide(request,{decision:'approve',sequence:0}),/V4_REVIEW_DENIED/);
  await assert.rejects(review.decide(request,{decision:'release',sequence:1}),/V4_REVIEW_DENIED/);
  const held = await review.decide(request,{decision:'hold',sequence:1});
  assert.equal(held.decision,'hold');
  assert.equal(ledger.length,2);
  assert.deepEqual(held.draft,pending.draft);
  assert.deepEqual(held.draft,approved.draft);
  assert.equal(held.draft.document.review.clientVisible,false);
});

test('a read grant or loss of decision authority during load cannot approve',async()=>{
  for (const permissions of [[undefined,undefined],[true,false],[false,true]]) {
    const {review,request,store,grant,ledger} = await fixture();
    store.authorizeFounder = () => ({...grant,canDecide:permissions.shift()});
    await assert.rejects(review.decide(request,{decision:'approve',sequence:0}),/V4_REVIEW_DENIED/);
    assert.deepEqual(ledger,[]);
  }
});

test('mismatched event bindings and a lost or substituted write fail closed',async()=>{
  const {review,request,store,ledger} = await fixture();
  const approve = () => review.decide(request,{decision:'approve',sequence:0});
  const append = store.appendDecision;
  store.appendDecision = () => {};
  await assert.rejects(approve(), /V4_REVIEW_DENIED/);
  store.appendDecision = entry => append({...entry,actor:randomUUID()});
  await assert.rejects(approve(), /V4_REVIEW_DENIED/);
  const event = ledger.pop();
  for (const key of ['reportId','revision','documentHash','sourceDigest','calibrationDigest','grantId','recordedAt','sequence','decision']) {
    store.latestDecision = () => ({...event,[key]:'invalid'});
    await assert.rejects(review.view(request),/V4_REVIEW_DENIED/);
  }
});

test('independent server approval guard binds grant, source, snapshots and latest approval under lock', async()=>{
  const {review,request,store,ledger,grant} = await fixture();
  const {draft} = await review.decide(request,{decision:'approve',sequence:0});
  const candidate = {...ledger[0],contactId:randomUUID(),workflowId:randomUUID()};
  const head = {...candidate,state:'approved',releasedAt:null,approvedBy:grant.actor,
    approvedAt:candidate.recordedAt,scoringVersion:draft.document.calibrationRef.version};
  const active = {...grant,active:true,unexpired:true};
  const locked = {...store,lockLatestVersion:()=>head,lockApprover:()=>active};
  const check = overrides => hasCurrentFounderApproval({...locked,...overrides},candidate);
  assert.equal(await check(),true);
  for (const patch of [{actor:randomUUID()},{grantId:randomUUID()},{active:false},{unexpired:false},
    {canDecide:false},{scope:'other'},{audience:'staff'}]) {
    assert.equal(await check({lockApprover:()=>({...active,...patch})}),false);
  }
  for (const patch of [{state:'under_review'},{releasedAt:head.approvedAt},{approvedBy:randomUUID()},
    {revision:2},{scoringVersion:'stale'}]) {
    assert.equal(await check({lockLatestVersion:()=>({...head,...patch})}),false);
  }
  assert.equal(await check({readPrivateV4:()=>({...store.readPrivateV4(),planBytes:'{}'})}),false);
  assert.equal(await check({readCalibrationBytes:()=>Buffer.from('{}')}),false);
  assert.equal(await check({lockApprover:()=>{throw Error('offline');}}),false);
  await review.decide(request,{decision:'hold',sequence:1});
  assert.equal(await check(),false);
});
