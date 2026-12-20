'use strict';

// Server-only. The caller obtains the authorized member_health_questions('read')
// projection and attaches its contact_id and member_user. The separate binding
// comes from the requested member and source revisions, never a client payload.
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');

// Read only the embedded JSON used by private.member_health_question_catalog.
// This keeps the validation vocabulary identical to the Adult self intake.
const migration = resolve(__dirname,
  '../../supabase/environment-migrations/member-profile/20261214201050_member_health_questions.sql');
const {_symptomDetails, ...fields} = JSON.parse(readFileSync(migration, 'utf8').split('$catalog$')[1]);
const uuid = value => typeof value === 'string' &&
  /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = value => typeof value === 'string' && value.trim() && [...value].length <= 3000;
const rating = value => /^([1-9]|10)$/.test(value);
const exclusive = value => value === 'Prefer not to answer' || value === 'None of these';
const carriedFields = new Set(['height', 'weight', 'health3', 'health67', 'health93', 'discovery10']);

function validateBinding(record, binding) {
  if (!object(binding) || !object(record) || !uuid(binding.contact_id) || !uuid(binding.member_user)
    || !(binding.source === null || uuid(binding.source))
    || ![binding.revision, binding.roadmap_revision].every(n => Number.isSafeInteger(n) && n > 0)
    || !['contact_id','member_user','source','revision','roadmap_revision'].every(key =>
      Object.hasOwn(record,key) && record[key] === binding[key])) {
    throw Error('V4_MEMBER_BINDING_MISMATCH');
  }
  if (record.roadmap_missing !== false || !object(record.roadmap) ||
    typeof record.completed !== 'string' || !Number.isFinite(Date.parse(record.completed)) ||
    !object(record.answers) || !object(record.carried)) throw Error('V4_MEMBER_INCOMPLETE');
}

// private.valid_health_answer. Unsupported historical responses are held for
// reconciliation. Do not turn older scales or an explicit unknown into a score.
function validAnswer(q, values) {
  if (!Array.isArray(values) || !values.length || values.length > (q.max ?? 100)
    || new Set(values).size !== values.length || !Array.from(values).every(text)
    || (values.length > 1 && (q.kind !== 'checkbox' || values.some(exclusive)))) return false;
  if (q.optional && values[0] === 'Prefer not to answer') return true;
  if (q.kind === 'textarea') return true;
  if (q.kind === 'range') return rating(values[0]);
  return values.every(v => q.options.includes(v));
}

function readAssessment(record, provenance) {
  const submitted = {...record.roadmap};
  // The sole reverse equivalent in private.member_health_questions.
  if (!Object.hasOwn(submitted, 'most_concerning_symptoms') && Object.hasOwn(record.answers, 'health3')) {
    submitted.most_concerning_symptoms = [record.answers.health3];
    provenance.assessment.most_concerning_symptoms = 'answers.health3';
  }
  const assessment = {};
  function add(key, q) {
    if (!Object.hasOwn(submitted, key) || !validAnswer(q, submitted[key])) throw Error('V4_ASSESSMENT_INVALID');
    assessment[key] = [...submitted[key]];
    provenance.assessment[key] ??= 'roadmap.' + key;
  }
  // The catalog places each parent before its children. Only active parents
  // can expose follow-ups, including symptom frequency, disruption and duration.
  for (const [key, q] of Object.entries(fields)) {
    if (q.when && !assessment[q.when.key]?.some(v => q.when.values.includes(v))) continue;
    add(key, q);
    if (q.symptom) {
      for (const choice of assessment[key]) {
        if (exclusive(choice)) continue;
        const slug = choice.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
        const prefix = key.replace(/_symptoms$/, '') + '_' + slug + '_';
        for (const [suffix, detail] of Object.entries(_symptomDetails)) add(prefix + suffix, detail);
      }
    }
  }
  if (Object.keys(submitted).length !== Object.keys(assessment).length) throw Error('V4_ASSESSMENT_INVALID');
  return assessment;
}

// 20261214173540_member_profile_starting_score.sql and member/intake/intake.js.
// The enrolled path has no Lead section. Check all required responses while
// keeping birthday, address, family, emergency contact and preferred name out
// of the scoring input. A saved MK4 answer takes precedence over a carried one.
function readIntake({answers, carried, reported_age, contact_id}, provenance) {
  const intake = {};
  function add(key, identifying = false) {
    const direct = Object.hasOwn(answers, key);
    if (!direct && !(carriedFields.has(key) && Object.hasOwn(carried, key))) throw Error('V4_INTAKE_INVALID');
    const value = direct ? answers[key] : carried[key];
    if (!text(value) || (key.startsWith('rating') && !rating(value))) throw Error('V4_INTAKE_INVALID');
    if (!identifying) {
      intake[key] = value;
      provenance.intake[key] = (direct ? 'answers.' : 'carried.') + key;
    }
  }
  for (let i = 1; i <= 4; i++) add('basic' + i, true);
  add('height');
  add('weight');
  for (let i = 1; i <= 12; i++) add('rating' + i);
  for (let i = 2; i <= 133; i++) add('health' + i);
  for (let i = 1; i <= 63; i++) add('discovery' + i, i === 1);
  // Optional joined private.member_intake_reported_ages row. Never derive
  // a number from an intake checkpoint, date of birth or screening pathway.
  if (reported_age != null) {
    const age = reported_age.age_years;
    if (reported_age.contact_id !== contact_id || !Number.isInteger(age) || age < 18 || age > 120) {
      throw Error('V4_INTAKE_INVALID');
    }
    intake.age_years = age;
    provenance.intake.age_years = 'reported_age.age_years';
  }
  return intake;
}

function mapMemberInput(record, binding) {
  validateBinding(record, binding);
  // Unmarked snapshots predate the Part 2 wording. Preserve the direction
  // as evidence, never transform the original scale or introduce a weight.
  const edition = Object.hasOwn(record,'mk4_edition') ? record.mk4_edition : 1;
  if (edition !== 1 && edition !== 2) throw Error('V4_INTAKE_EDITION_INVALID');
  const intakeQuestions = {
    health92: {edition},
    health123: {edition, one:edition === 1 ? 'Easily relaxed' : 'Very hard to relax',
      ten:edition === 1 ? 'Very hard to relax' : 'Easily relaxed'},
    discovery62: {edition}
  };
  const provenance = {assessment: {}, intake: {}};
  const assessment = readAssessment(record, provenance);
  const intake = readIntake(record, provenance);
  // self_perceived_spectrum is a self-report. No approved mapping of these
  // fields to Justyn's stage signals is present in the question catalog.
  return {
    observations: {},
    scoringInput: {assessment, intake, intakeQuestions, provenance,
      roadmapRevision: record.roadmap_revision, profileRevision: record.revision}
  };
}

module.exports = {mapMemberInput};
