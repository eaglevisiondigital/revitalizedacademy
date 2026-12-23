'use strict';

// Contract tests only. Node intercepts fetch before any test configuration
// is installed. No real data, provider request, adoption or storage.
const {createHash} = require('node:crypto');
const {architecture, bindOpenAI} = require('../../scripts/backend/v4-openai.cjs');
const {mapMemberInput} = require('../../scripts/backend/v4-member-input.cjs');
const {fictionalMember} = require('./v4-member.cjs');
const {fictionalRuntime} = require('./v4-cited-draft.cjs');
const {writingContext} = require('../../scripts/backend/v4-writing-rules.cjs');
const {precedence} = require('../../config/roadmap-v4-extended-evidence.json');
const {patterns} = require('../../config/roadmap-v4-health-stages.json');
const sha = x => createHash('sha256').update(x).digest('hex');
const keys = require('../../config/roadmap-v4-review-source.json').rubrics.drivers;
const model = 'fixture-snapshot';
function fixture(t, interceptedModel = model) {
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
    daily:{
      followups:Object.fromEntries(keys.map((key,i) => [key,'Synthetic follow-up '+(i+1)])),
      endGoal:'Synthetic end goal',tracker:'Synthetic tracker',
      regimen:{prayer:'Optional',affirmations:'Optional',training:'Review',healthyFoods:'Review',
        supplements:'Review',sleep:'Review'},
      blocks:Array.from({length:4},(_,i) => ({
        title:'Synthetic block ' + (i+1),
        days:Array.from({length:10},(_,j) => ({
          day:i*10+j+1,directionId:items[keys[0]].steps[0].directionId,
          guidance:'Synthetic day ' + (i*10+j+1),evidenceRefs:[...items[keys[0]].evidenceRefs]
        }))
      }))
    },
    phases:context.limits.phases.map(() => ({guidance:'Synthetic phase'})),
    reviews:context.limits.reviewDays.map(day => ({title:day === 40 ? 'end goal' : 'Milestone',guidance:'Synthetic check'}))
  };
  let reply = data => ({model:interceptedModel,id:'fixture-response',status:'completed',output:[
    {type:'message',role:'assistant',status:'completed',content:[{type:'output_text',text:JSON.stringify(data)}]}
  ]});
  t.mock.method(globalThis,'fetch',async (url,options) => {
    calls.push({url,options});
    return {ok:true,json:async () => reply(answer)};
  });
  const saved = {...process.env};
  for (const [key,value] of Object.entries({OPENAI_API_KEY:'server-only-test-value',
    RVA_V4_OPENAI_MODEL:interceptedModel, OPENAI_BASE_URL:'https://invalid.example'})) {
    process.env[key] = value;
    t.after(() => { if (Object.hasOwn(saved,key)) process.env[key] = saved[key]; else delete process.env[key]; });
  }
  const editorialDirections = ['wording','order','presentation'].map(kind => ({
    kind,approved:true,reusable:true,
    sourceRefs:[...new Set(precedence.filter(rule => rule.kind === kind).map(rule => rule.after))],
    instruction:'Fixture correction for ' + kind
  }));
  const lock = {approved:true,status:'approved',architecture:architecture(),openaiModel:interceptedModel,
    extendedDigest:sha('fixture extended corpus'),editorialDirections};
  const run = () => bindOpenAI(lock)(input,stage,scores);
  return {binding,input,stage,scores,answer,lock,run,calls,context,setReply:fn => {reply = fn;}};
}

module.exports = {model, fixture};
