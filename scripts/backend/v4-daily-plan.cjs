'use strict';

// The daily schedule belongs only to the held plan. Verify it at composition
// and again on a grant-checked read, without reopening the questionnaire.
const {fields} = require('../../config/roadmap-b4/source-map.json');
const {drivers} = require('../../config/roadmap-v4-review-source.json').rubrics;
const regimen = Object.freeze({
  prayer:'Prayer', affirmations:'Affirmations', training:'Training',
  healthyFoods:'Healthy foods', supplements:'Supplements', sleep:'Sleep'
});
function check(ok) { if (!ok) throw Error('V4_PLAN_UNAVAILABLE'); }
function keys(row,names) {
  check(row && typeof row === 'object' && !Array.isArray(row) &&
    Object.keys(row).length === names.length && names.every(name => Object.hasOwn(row,name)));
}
function line(value,limit) {
  check(typeof value === 'string' && value.trim() && value.length <= limit &&
    !/[<>@_\p{Cc}\p{Cf}\p{Zl}\p{Zp}]|:\/\/|\bwww\.|\b(?:mailto|javascript|data):/iu.test(value));
}

function verifyDailyPlan(daily,citations) {
  const selected = new Map();
  for (const driver of drivers) {
    const citation = citations[driver];
    for (const {id, fields} of citation.directions) {
      check(!selected.has(id));
      selected.set(id,{required:fields,allowed:citation.fields});
    }
  }
  keys(daily,['endGoal','regimen','tracker','blocks','followups']);
  keys(daily.followups,drivers);
  for (const value of Object.values(daily.followups)) line(value,400);
  line(daily.endGoal,500);
  line(daily.tracker,500);
  keys(daily.regimen,Object.keys(regimen));
  for (const value of Object.values(daily.regimen)) line(value,350);
  check(Array.isArray(daily.blocks) && daily.blocks.length === 4);
  let next = 1;
  for (const block of daily.blocks) {
    keys(block,['title','days']);
    line(block.title,100);
    check(Array.isArray(block.days) && block.days.length === 10);
    for (const row of block.days) {
      keys(row,['day','guidance','directionId','evidenceRefs']);
      check(row.day === next++);
      line(row.guidance,600);
      const refs = row.evidenceRefs;
      const source = selected.get(row.directionId);
      check(source && Array.isArray(refs) && refs.length && new Set(refs).size === refs.length &&
        source.required.every(ref => refs.includes(ref)) &&
        refs.every(ref => typeof ref === 'string' && source.allowed.includes(ref) && Object.hasOwn(fields,ref)));
    }
  }
  return daily;
}

module.exports = {regimen, verifyDailyPlan};
