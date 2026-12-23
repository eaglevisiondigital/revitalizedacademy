'use strict';

// Disposable TEST records only. setup() intercepts the writer request.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createHash,randomUUID} = require('node:crypto');
const {setup} = require('./fixtures/v4-private-store.cjs');
const {createFounderPresentation} = require('../scripts/backend/v4-founder-presentation.cjs');
const {createCitedFounderRead} = require('../scripts/backend/v4-cited-draft.cjs');
const sha = text => createHash('sha256').update(text).digest('hex');

test('only the private plan carries the daily schedule and its field references', async t => {
  const {options,store,target,output} = await setup(t);
  const key = await store.save(target,await store.request(target),output);
  const {document,coachingPlan} = await store.read({...key,session:'reader'});
  assert.equal(document.planDigest,sha(output.planBytes));
  assert.doesNotMatch(output.documentBytes,/Synthetic day|Synthetic tracker|Synthetic end goal/);
  assert.deepEqual(coachingPlan.daily,JSON.parse(output.planBytes).daily);
  const origin = 'http://127.0.0.1:3990';
  const post = createFounderPresentation({...options,origin});
  const request = actor => new Request(origin+'/founder-review/v4',{
    method:'POST',headers:{origin,authorization:'Bearer '+actor,'content-type':'application/json'},
    body:JSON.stringify({action:'read',...key})
  });
  const response = await post(request('reader'));
  assert.equal(response.status,200);
  const html = await response.text();
  assert.match(html,/Synthetic end goal/);
  assert.match(html,/P\.A\.T\.H\.S\. daily regimen/);
  assert.match(html,/Synthetic tracker/);
  assert.equal((html.match(/Synthetic follow-up /g)||[]).length,12);
  assert.ok(html.indexOf('Wise Budgeting') < html.indexOf('Momentum Regimens'));
  for (const name of ['Electrobiology Regulation','Hormonal Balancing','G.I. Renovation']) {
    assert.ok(html.includes(name));
  }
  assert.deepEqual([...html.matchAll(/Synthetic day (\d+)<\/li>/g)].map(m => Number(m[1])),
    Array.from({length:40},(_,i) => i+1));
  assert.doesNotMatch(html,/evidenceRefs|PRIVATE_|<script/);
  const denied = await post(request('staff'));
  assert.equal(denied.status,403);
  assert.doesNotMatch(await denied.text(),/Synthetic day/);
});

test('the reader rechecks daily evidence and preserves older held two-phase plans', async t => {
  const {store,target,output,actors} = await setup(t);
  const request = await store.request(target);
  // Bind the fixture hashes afresh so that the checks below exercise content
  // validation independently of the existing hash and grant checks.
  async function read(edit) {
    const lock = JSON.parse(request.calibrationBytes);
    const doc = JSON.parse(output.documentBytes);
    const plan = JSON.parse(output.planBytes);
    edit(plan,lock.architecture);
    const bytes = Buffer.from(JSON.stringify(lock));
    const planBytes = JSON.stringify(plan);
    doc.planDigest = sha(planBytes);
    doc.calibrationRef.digest = sha(bytes);
    doc.generation.architectureDigest = sha(JSON.stringify(lock.architecture));
    const documentBytes = JSON.stringify(doc);
    const key = {reportId:randomUUID(),revision:1,documentHash:sha(documentBytes)};
    return createCitedFounderRead({
      authorizeFounder:() => ({...key,actor:actors.reader,grantId:request.grantId,
        calibrationDigest:sha(bytes),sourceDigest:doc.sourceDigest,scope:'v4-draft',audience:'founder'}),
      readCalibrationBytes:() => bytes,readPrivateV4:() => ({...key,documentBytes,planBytes})
    })({...key,session:'reader'});
  }
  await assert.rejects(read(plan => delete plan.daily),/V4_PLAN_UNAVAILABLE/);
  await assert.rejects(read(plan => {
    plan.daily.blocks[2].days[5].evidenceRefs = ['ninety_day_goal'];
  }),/V4_PLAN_UNAVAILABLE/);
  await assert.rejects(read((plan,arch) => delete arch.dailyPlan),/V4_CALIBRATION_UNAVAILABLE/);
  const legacy = await read((plan,arch) => { delete plan.daily; delete arch.dailyPlan; });
  assert.equal(legacy.coachingPlan.daily,undefined);
  assert.equal(legacy.coachingPlan.phases.length,2);
  assert.equal(legacy.coachingPlan.reviews.length,4);
});
