'use strict';

// No raw case edits, intake notes, personal identifiers or source bodies go
// to the writer. These are reusable, separately approved editorial rules.
// Historical score corrections are considered by the adopted scorer, never
// transferred as values to another questionnaire or calculated by a model.
const {createHash} = require('node:crypto');
const {coverage,drivers} = require('../../js/vitality-roadmap-b4-coverage.js');
const {directions,precedence} = require('../../config/roadmap-v4-extended-evidence.json');
const editorial = precedence.filter(row => row.kind !== 'numbers');
const registry = require('../../config/roadmap-b4/source-map.json');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
function check(ok) { if (!ok) throw Error('V4_WRITING_EVIDENCE_INCOMPLETE'); }

function verifiedContext(input,stage) {
  const {writingContext} = require('./v4-writing-rules.cjs');
  const context = writingContext(input,stage);
  // The B4 reader consumes selected controls. Re-adapt the exact normalized
  // enrolled labels without interpreting unselected controls as zero.
  const answers = Object.fromEntries(Object.entries(input.assessment).map(([key,values]) =>
    [key,values.map(value => ({type:registry.fields[key]?.kind,checked:true,value}))]));
  const covered = coverage({questionnaire_version:registry.questionnaireVersion,answers},registry);
  for (const [key,title] of drivers) {
    const section = context.drivers[key];
    const observations = new Map(covered[key].observations.map(row => [row.id,row]));
    for (const [id,values] of Object.entries(section.fields)) {
      const observation = observations.get(id);
      check(['known_context','known_zero'].includes(observation?.status) &&
        values.every(value => observation.values.includes(value)));
    }
    for (const step of section.steps) {
      check(step.evidenceRefs.length && step.evidenceRefs.every(id => Object.hasOwn(section.fields,id)) &&
        step.refs.length === 2 && step.refs.every(digest) && sha(step.text) === step.refs[1]);
    }
    section.title = title;
  }
  return context;
}

// The December 18 correction changes the private plan labels only.
function reviewTitle(day) {
  check([10,20,30,40].includes(day));
  return directions.reviews[(day / 10) - 1];
}

function approvedDirections(lock) {
  const types = ['wording','order','presentation'];
  const rows = lock.editorialDirections;
  check(digest(lock.extendedDigest) && Array.isArray(rows) && rows.length &&
    types.every(kind => rows.some(row => row.kind === kind)));
  const instructions = editorial.map(row => row.ruling);
  for (const row of rows) {
    check(types.includes(row.kind) && row.reusable === true && row.approved === true &&
      Array.isArray(row.sourceRefs) && row.sourceRefs.length && row.sourceRefs.every(digest) &&
      typeof row.instruction === 'string' && row.instruction.trim() && row.instruction.length <= 1500 &&
      !/[<>]|https?:\/\/|[\w.+-]+@[\w.-]+\./i.test(row.instruction));
    instructions.push(row.instruction);
  }
  check(editorial.every(rule => rows.some(row =>
    row.kind === rule.kind && row.sourceRefs.includes(rule.after))));
  return {instructions,digest:sha(JSON.stringify([lock.extendedDigest,rows]))};
}

module.exports = {verifiedContext,approvedDirections,reviewTitle};
