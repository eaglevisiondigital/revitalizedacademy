'use strict';

// Contract tests only. Node intercepts fetch before any test configuration
// is installed. No real data, provider request, adoption or storage.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {architecture, bindOpenAI} = require('../scripts/backend/v4-openai.cjs');
const {verifyLearningArchive} = require('../scripts/backend/v4-calibration-evidence.cjs');
const {verifyComposition} = require('../scripts/backend/v4-founder-draft.cjs');
const {mapMemberInput} = require('../scripts/backend/v4-member-input.cjs');
const {fictionalMember} = require('./fixtures/v4-member.cjs');
const {fictionalRuntime} = require('./fixtures/v4-cited-draft.cjs');
const {writingContext, writingRules} = require('../scripts/backend/v4-writing-rules.cjs');
const {patterns} = require('../config/roadmap-v4-health-stages.json');
const sha = x => createHash('sha256').update(x).digest('hex');
const keys = require('../config/roadmap-v4-review-source.json').rubrics.drivers;
const model = 'fixture-snapshot';
function fixture(t) {
  const calls = [], {binding,record} = fictionalMember();
  const input = mapMemberInput(record,binding).scoringInput;
  const scores = fictionalRuntime().score();
  input.intake.health4 = 'PRIVATE_INTAKE';
  input.assessment.ninety_day_goal = ['PRIVATE_NARRATIVE'];
  const stage = patterns[0], context = writingContext(input,stage);
  const items = Object.fromEntries(keys.map(key => {
    const step = context.drivers[key].steps[0];
    return [key, {value:scores.drivers[key].value, evidenceRefs:step.evidenceRefs,
      whatYourAnswersSuggest:'Synthetic observation',whyThisMatters:'Synthetic explanation',
      steps:[{directionId:step.id,howToStart:'Synthetic start',whyItFits:'Synthetic rationale'}]}];
  }));
  const answer = {
    overall:scores.overall.value, summary:'Synthetic summary', drivers:items,
    strengths:[{text:'Synthetic strength',evidenceRefs:['primary_goals']}],
    priorities:keys.slice(0,3).map(driver => ({driver,reason:'Synthetic priority',evidenceRefs:items[driver].evidenceRefs})),
    initialChanges:[items[keys[0]].steps[0].directionId],
    phases:context.limits.phases.map(() => ({guidance:'Synthetic phase'})),
    reviews:context.limits.reviewDays.map(() => ({title:'Review',guidance:'Synthetic check'}))
  };
  let reply = data => ({model,id:'fixture-response',status:'completed',output:[
    {type:'message',role:'assistant',status:'completed',content:[{type:'output_text',text:JSON.stringify(data)}]}
  ]});
  t.mock.method(globalThis,'fetch',async (url,options) => {
    calls.push({url,options});
    return {ok:true,json:async () => reply(answer)};
  });
  const saved = {...process.env};
  for (const [key,value] of Object.entries({OPENAI_API_KEY:'server-only-test-value',
    RVA_V4_OPENAI_MODEL:model, OPENAI_BASE_URL:'https://invalid.example'})) {
    process.env[key] = value;
    t.after(() => { if (Object.hasOwn(saved,key)) process.env[key] = saved[key]; else delete process.env[key]; });
  }
  const lock = {approved:true,status:'approved',architecture:architecture(),openaiModel:model};
  const run = () => bindOpenAI(lock)(input,stage,scores);
  return {input,stage,scores,answer,lock,run,calls,context,setReply:fn => {reply = fn;}};
}

test('only the pinned OpenAI API request can supply the writer response', async t => {
  const f = fixture(t);
  const {result,receipt} = await f.run();
  assert.equal(f.calls.length,1);
  const {url,options} = f.calls[0];
  assert.equal(url,'https://api.openai.com/v1/responses');
  assert.equal(options.redirect,'error');
  assert.equal(options.method,'POST');
  const body = JSON.parse(options.body);
  assert.equal(body.model,model);
  assert.equal(body.store,false);
  assert.equal(body.text.format.strict,true);
  assert.equal(body.text.format.type,'json_schema');
  assert.ok(!body.tools && !body.previous_response_id);
  assert.ok(writingRules.every(r => body.instructions.includes(r.instruction)));
  assert.doesNotMatch(options.body,/PRIVATE_INTAKE|PRIVATE_NARRATIVE|server-only-test-value|member_user|contact_id/);
  assert.deepEqual(Object.keys(JSON.parse(body.input).values.drivers),keys);
  assert.equal(receipt.provider,'openai');
  assert.deepEqual(receipt.initialChanges,f.answer.initialChanges);
  assert.equal(receipt.requestDigest,sha(options.body));
  assert.equal(receipt.responseDigest,sha(JSON.stringify(f.answer)));
  assert.deepEqual(Object.keys(receipt.citations),keys);
  assert.equal(verifyComposition(result,f.input).reviews.length,4);
  for (const k of keys) {
    const source = f.context.drivers[k].steps[0];
    const step = result.roadmap.drivers[k].sections.recommendedNextSteps[0];
    assert.equal(step.includes(source.text),!source.id.startsWith('REVIEW-'));
    assert.deepEqual(receipt.citations[k].directions[0].refs,source.refs);
  }
});

test('incomplete calibration, provider substitution, missing configuration and safety flags fail before fetch', async t => {
  const f = fixture(t);
  for (const change of [{approved:false},{status:'incomplete'},{unresolved:['case']},{synthetic:true},
    {openaiModel:'other'},{architecture:{...f.lock.architecture,provider:'other'}},
    {architecture:{...f.lock.architecture,writing:'unverified'}}]) {
    assert.throws(() => bindOpenAI({...f.lock,...change}),/V4_/);
  }
  const key = process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  assert.throws(() => bindOpenAI(f.lock),/V4_OPENAI_CONFIGURATION_REQUIRED/);
  process.env.OPENAI_API_KEY = key;
  f.input.assessment.urgent_safety_flag = ['Yes'];
  await assert.rejects(f.run(),/V4_WRITING_SAFETY_HOLD/);
  assert.equal(f.calls.length,0);
});

test('refusal, incomplete generation, wrong model or upstream errors have no provider fallback', async t => {
  const f = fixture(t);
  const responses = [
    () => ({status:'incomplete'}), () => ({model:'other',status:'completed'}),
    () => ({model,id:'x',status:'completed',output:[{type:'message',role:'assistant',status:'completed',
      content:[{type:'refusal',refusal:'private response'}]}]}),
    () => {throw Error('private response');}
  ];
  for (const [i,fn] of responses.entries()) {
    f.setReply(fn);
    await assert.rejects(f.run(),/^Error: V4_OPENAI_(OUTPUT_INVALID|REQUEST_FAILED)$/);
    assert.equal(f.calls.length,i+1);
  }
});

test('changed scores, invented sources, empty sections, unsafe links and altered plan shape rejected', async t => {
  const f = fixture(t), original = structuredClone(f.answer);
  const review = Object.values(original.drivers).find(row => row.steps[0].directionId.startsWith('REVIEW-'));
  for (const edit of [
    x => x.overall++, x => x.drivers[keys[0]].value++, x => delete x.drivers[keys[2]],
    x => { x.drivers[keys[1]].steps[0].directionId = 'not-found'; },
    x => { x.drivers[keys[1]].evidenceRefs = ['health4']; },
    x => { x.drivers[keys[1]].whyThisMatters = ' '; },
    x => x.initialChanges.push(review.steps[0].directionId),
    x => x.phases.pop(), x => x.reviews.pop(), x => { x.summary = 'https://invalid.example'; },
    x => x.priorities.pop(), x => { x.strengths[0].evidenceRefs = ['ninety_day_goal']; },
    x => { x.strengths = []; }, x => { x.raw = 'unexpected'; }
  ]) {
    Object.assign(f.answer,structuredClone(original));
    edit(f.answer);
    await assert.rejects(f.run(),/V4_OPENAI_OUTPUT_INVALID/);
  }
});

test('all-run evidence adds authenticated V2, V3 and correction coverage to the original three chains', () => {
  const entries = ['v2','v3','review','correction'].map(kind => ({kind,bytes:Buffer.from('fixture-'+kind)}));
  const archive = {entries, bothFoundersCovered:true, allReviewedReportsCovered:true,
    currentKnowledgeVerified:true, complete:true};
  const coverage = {baselineDigest:sha('synthetic inventory'),count:167,additions:[]};
  archive.currentKnowledge = coverage;
  const pin = entries => ({inventoryDigest:coverage.baselineDigest,
    learningArchiveDigest:sha(JSON.stringify({coverage,refs:entries.map(x => [x.kind,sha(x.bytes)])}))});
  const lock = pin(entries);
  verifyLearningArchive(lock,archive);
  const expanded = [...entries,{kind:'knowledge',bytes:Buffer.from('new material')}];
  assert.throws(() => verifyLearningArchive(pin(expanded),{...archive,entries:expanded}),/V4_CALIBRATION_EVIDENCE_UNAVAILABLE/);
  const updated = {...coverage,count:168,additions:[sha('new material')]};
  verifyLearningArchive({...lock,learningArchiveDigest:sha(JSON.stringify({coverage:updated,
    refs:expanded.map(x => [x.kind,sha(x.bytes)])}))},{...archive,entries:expanded,currentKnowledge:updated});
  for (const change of [{complete:false},{bothFoundersCovered:false},{currentKnowledgeVerified:false},
    {currentKnowledge:undefined},{currentKnowledge:{...coverage,count:168}},
    {allReviewedReportsCovered:false},{entries:entries.slice(1)},{entries:[...entries].reverse()}]) {
    assert.throws(() => verifyLearningArchive(lock,{...archive,...change}),/V4_CALIBRATION_EVIDENCE_UNAVAILABLE/);
  }
});

test('adopted working receipt preserves the former baseline and stops before any real member or API read',async t => {
  const {createCitedFounderGenerator} = require('../scripts/backend/v4-cited-draft.cjs');
  const {workingRules} = require('../scripts/backend/v4-working-calibration.cjs');
  const bytes = require('node:fs').readFileSync(require.resolve('../config/roadmap-v4-openai-adoption.json'));
  const receipt = JSON.parse(bytes);
  assert.deepEqual(receipt.architecture,architecture());
  assert.equal(receipt.version,receipt.architecture.version);
  assert.equal(receipt.priorVersion,workingRules().version);
  assert.deepEqual(receipt.knowledge,{records:167,verified:131});
  assert.ok(workingRules().unresolved.every(k => receipt.unresolved.includes(k)));
  assert.equal(receipt.approved,false);
  assert.equal(receipt.complete,false);
  assert.throws(() => bindOpenAI(receipt), /V4_CALIBRATION_UNAVAILABLE/);
  const ref = {version:receipt.version,digest:sha(bytes)};
  const fetch = t.mock.method(globalThis,'fetch', () => assert.fail('unexpected request'));
  const calls = [];
  const generate = createCitedFounderGenerator({
    readApprovedRuntime: key => {
      assert.deepEqual(key,ref);
      calls.push('registry');
      return {...receipt,calibrationBytes:bytes};
    },
    readBoundInput: () => calls.push('member')
  });
  await assert.rejects(generate({calibrationRef:ref}), /V4_CALIBRATION_UNAVAILABLE/);
  assert.deepEqual(calls,['registry']);
  assert.equal(fetch.mock.callCount(),0);
});
