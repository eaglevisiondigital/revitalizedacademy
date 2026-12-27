'use strict';
// Run with a checkout of PR 404 (45672ee3f20a9492fff4d8def0b410b771fc4922)
// as the working directory. Reproduce tests/v4-assessment-scoring.cjs:85-98.
const assert = require('node:assert/strict');
const {scoreMember} = require(process.cwd()+'/tests/fixtures/v4-score-member.cjs');
const {assessBoundary} = require(process.cwd()+'/scripts/backend/v4-assessment-scoring.cjs');
const {drivers} = require(process.cwd()+'/js/vitality-roadmap-b4-coverage.js');
(async()=>{
  const {record,binding}=scoreMember();
  const low=scoreMember(false).record.roadmap;
  for(const k of Object.keys(record.roadmap)) if(k.startsWith('eating_')) record.roadmap[k]=low[k];
  record.roadmap.routine_friction=low.routine_friction;
  record.roadmap.wellness_budget=low.wellness_budget;
  const {totalHealthScore: result}=await assessBoundary(record,binding);
  assert.equal(result.calculatedDriverCount,12);
  assert.equal(result.releaseEligible,false);
  assert.equal(result.mode,'endpoint_diagnostic_only');
  assert.equal(result.overallCalculated,true);
  const chart=drivers.map(([key,label])=>({key,label,score:result.drivers[key].value}));
  assert.deepEqual(chart.map(row=>row.score),[100,100,100,75,100,100,100,100,100,25,100,50]);
  assert(Math.abs(result.overall.value-(75+(72+10/7)/4))<1e-12);
  console.log(JSON.stringify({case:'PR 404 mixed synthetic endpoint',mode:result.mode,releaseEligible:result.releaseEligible,
    score:result.overall.value,chart},null,2));
})().catch(error=>{console.error(error);process.exitCode=1});
