'use strict';

// The working writing layer consumes the mapped assessment after source
// verification. It neither calculates scores nor produces a Roadmap.
const {createHash} = require('node:crypto');
const {fields, symptoms} = require('../../config/roadmap-b4/source-map.json');
const {drivers} = require('../../js/vitality-roadmap-b4-coverage.js');
const {manifest, select} = require('../../js/vitality-roadmap-founder-direction.cjs');
const {rules} = require('../../config/roadmap-narrative/v1.json');
const {patterns} = require('../../config/roadmap-v4-health-stages.json');
const {knowledge, founder} = require('../../config/roadmap-v4-inventory.json');
const recovery = require('../../config/roadmap-v4-recovery.json');
require('../../js/vitality-roadmap-v2-gate.cjs').verifyRuleset();

const kb = row => knowledge[row - 1].ref;
const feedback = row => founder[row - 1].ref;
const {guide, practical, established} = recovery.founderEvidence.syntheticV3;
const local = recovery.localSha256;
const projection = local['scripts/backend/v4-review-projection.cjs'];
const november = recovery.knowledge.novemberResponses.sha256;
// One-way commitments from the additional correspondence. No account,
// author, location, case excerpts or private source text are distributed.
const extra = {
  terms: 'be94f381d491c84e7a05bbeffe5c24a04989205eaac086f3e7fd38b084e286ce',
  baseline: '133668e11abc674c91c5d60c3b491ce2e07e15b1c1ea89e0ba9da64f25d50e8f',
  repetition: '02fc495f181148c39dd979b1bf38fc59801aeb3d14ecefe4a6f3b440ec51270e',
  practicalStep: '78cf1b6222990190ea31ce8069313498418bd1ee763d2f70022c34b5a7e35e9c',
  reviews: '0cda7e2e2d822c10c84283df083cf1947a5697869b869b76921521af50740a95',
  roles: '48216bfb20051aaf96714ddebd5973aa112dbef48e96f4274174fea0a32fc32e',
  clarity: '8bb14864bea7a6dbeb63afd6a350ba33edf0578f598d01ed8de4af59c48fb54f',
  references: '58814d30cedf144f7d30c73a089d4b09701f372f9f40180758c14b7e8275f366',
  tracking: 'eaea13eecddb0b732a5fc0f923096de386f6a4eee1b37ed9e38f1d9b57349ef1',
  food: '1f95fa85d510e3e9e027aca258bebb31833e55f23818d4e9d3216da4c7313998',
  voice: 'e876c2889268c0f33efd203b04b4c56420357bc42b5fcfdce025837c1546a551'
};

function rule(id, instruction, ...refs) {
  if (!refs.length || refs.some(ref => !/^[a-f0-9]{64}$/.test(ref))) throw Error('V4_WRITING_SOURCE');
  return Object.freeze({id, instruction, refs: Object.freeze(refs)});
}

// The two recovered examples were fictional. They illustrate how to explain
// context, never who this person is, what they need or how to score them.
const writingRules = Object.freeze([
  rule('terminology', 'Use the supplied Driver names and current course terminology. Leave conflicting teachings for Founder review. Never infer scores or a Spectrum stage from prose.',
    extra.terms, extra.baseline, recovery.knowledge.MK10.sha256, guide),
  rule('overview', 'Start with a selected goal and a reported support or obstacle when available. Keep selected goals, intake aspirations and later tracking separate. Avoid attributing a goal the person did not select.',
    feedback(26), feedback(27), feedback(28), feedback(31), feedback(32), local['config/roadmap-narrative/v1.json']),
  rule('voice', 'Write warmly to the person in plain language. Name the specific routine or concern. Recognize changeable behavior without labeling the person or claiming progress without a baseline.',
    extra.voice, extra.clarity, extra.references, kb(79), kb(88), kb(130)),
  rule('sections', 'Cover all twelve Drivers separately. Combine relevant observations in What your answers suggest. In Why this matters explain the practical link to a matched goal or constraint. Vary transitions and avoid repeating questions, answers or stock goal paragraphs.',
    guide, extra.repetition, local['js/vitality-roadmap-founder-voice.cjs']),
  rule('impact', 'Lead with significant or severe disruption where reported. Keep frequency, disruption and duration with their own symptom. Keep overall interference separate. Unknown, declined or missing information proves neither a concern nor a strength.',
    feedback(9), local['config/roadmap-b4/source-map.json'], guide),
  rule('connections', 'If both sides have evidence, describe a possible connection between rhythms and recovery, diet and digestion, neural patterns and mindset, or momentum and training. Avoid causal claims or counting the same difficulty twice.',
    feedback(9), local['js/vitality-roadmap-founder-direction.cjs']),
  rule('steps', 'In Recommended next steps choose a relevant eligible step for that Driver, explain how to start and why it fits. Respect existing routines. With no fitting change, maintain a supported routine or suggest reviewing a specific reported concern or gap with a coach. Never invent a new intervention.',
    guide, practical, established, extra.practicalStep, feedback(27), recovery.founderEvidence.supplement.sha256),
  rule('review-only', 'A REVIEW direction is background for a discussion only. Use the cited fact to explain what to maintain or review. If only a negative screen is cited, limit the explanation to what was screened and leave changes on hold. Never echo the discussion instructions, assume a difficulty, prescribe a task or count a review as a change.',
    guide, established, local['config/roadmap-narrative/v1.json']),
  rule('safety', 'Keep education separate from coach-led decisions and clinical care. Never imply medical clearance or diagnose, prescribe, alter medication, set personal doses or promise outcomes. Leave persistent or concerning symptoms for appropriate professional review.',
    guide, practical, established, local['config/roadmap-narrative/founder-direction-v2.json']),
  rule('hydration-exposure', 'Distinguish drinking habits from electrolyte habits. Avoid volume targets and inferred deficiencies. Discuss an exposure only when specifically reported. Movement alone does not establish exposure.',
    feedback(27), practical, established),
  rule('rhythms-recovery', 'Distinguish sleep timing, daylight and evening light. Relate recovery to the reported difficulty and avoid assuming a cause or a sleep target.',
    practical, established),
  rule('food-digestion', 'Use concrete food examples only when supported by the selected step. Respect tolerance, cost and preparation constraints. Low confidence does not prove deficiency. Digestive symptoms do not establish a food trigger.',
    extra.food, practical, established),
  rule('movement-hormones', 'Respect limits on activity. A program label cannot establish physical capability. A life stage alone cannot justify a hormone or diet intervention.',
    practical, established, feedback(28)),
  rule('cognition-mindset', 'Describe specific daily challenges and constructive coping. Do not propose dietary changes from cognitive complaints alone. Leave sensitive work to a trusted coaching relationship.',
    practical, established, kb(88), kb(130)),
  rule('capacity', 'Distinguish what slows progress from what prevents it. Use reported habit consistency and recovery after interruptions to keep changes manageable. Respect financial constraints without assuming spending capacity or requiring purchases.',
    kb(23), kb(130), practical, established),
  rule('stage', 'Use only a supplied stage. For Impaired, consider brain health, cognition, hydration and minerals. For Dysregulated, consider reported exposures and diet. A stage cannot create evidence or authorize a step.',
    feedback(29), local['config/roadmap-v4-health-stages.json']),
  rule('presentation', 'Give one or two short Strengths paragraphs and three or four distinct priority Drivers. Cite the actual supporting field keys for each. Explain why each matters now using impact, matched goals and the supplied stage. Never assume ease.',
    feedback(9), feedback(25), feedback(30), projection),
  rule('private-plan', 'Keep the forty-day timeline in the private coaching plan. Begin with at most three simultaneous major changes. Practice and adjust before continuing. Add work only as existing changes become manageable and reassess unexpected results.',
    feedback(25), feedback(30), november, kb(130), projection),
  rule('reviews', 'Review days 10, 20, 30 and 40. Ask about wins, obstacles, clarity, symptoms and support. Distinguish human coaches from an automated advisor. Never represent future check-ins as completed baseline evidence.',
    extra.reviews, extra.roles, extra.tracking, feedback(31), projection)
]);

const limits = {
  strengths: [1, 2], priorities: [3, 4], maxSimultaneousChanges: 3,
  phases: [{from: 1, through: 10, title: 'Practice and adjust'}, {from: 11, through: 40, title: 'Continue and review'}],
  reviewDays: [10, 20, 30, 40]
};

const section = new Map(drivers.map(([key, title]) => [title, key]));
section.set('G.I. Renovation', 'gastrointestinal_renovation');
const sharedKeys = ['primary_goals', 'health_interference'];
// Only enumerated responses needed to interpret a Driver. No intake text,
// assessment notes, profile, identifiers, spending amounts or numeric ratings.
const driverKeys = new Set([
  ...Object.values(rules).flatMap(row => row.habits),
  ...symptoms.map(row => row.screenId),
  'hydration_strengths', 'sedentary_periods', 'lung_exposures', 'morning_daylight', 'evening_light_exposure',
  'device_habits', 'whole_food_percentage', 'nutrition_protein', 'nutrition_essential_fats', 'nutrition_fiber',
  'nutrition_colorful_plants_antioxidant_rich_foods', 'training_program', 'body_allows_activities',
  'bowel_movement_frequency', 'plant_food_diversity', 'hormone_exposure_markers', 'stress_overwhelm',
  'stress_return_to_baseline', 'weekly_rhythm', 'monthly_goal_review', 'routine_friction', 'routine_restart',
  'self_talk', 'health_spending_waste', 'wellness_budget', 'money_blocks_health', 'budget_priority_confidence'
]);
const unknown = new Set(["I don't know", "I honestly don't know", 'Unknown', 'Not sure', 'Prefer not to answer',
  'Prefer not to say', 'Not applicable / prefer not to answer', 'Other']);

function options(assessment, key) {
  const field = fields[key];
  const values = Object.hasOwn(assessment, key) && assessment[key];
  if (!field || !['radio', 'select-one', 'checkbox'].includes(field.kind) ||
      !Array.isArray(values) || !values.length || values.length > field.options.length ||
      (field.kind !== 'checkbox' && values.length !== 1) ||
      (values.length > 1 && values.includes('None of these')) ||
      new Set(values).size !== values.length || !Array.from(values).every(value => field.options.includes(value))) return [];
  for (const condition of field.conditions) {
    const [parent, allowed] = condition.split(':');
    if (!options(assessment, parent).some(value => allowed.split('|').includes(value))) return [];
  }
  return field.options.filter(value => values.includes(value) && !unknown.has(value));
}

// Narrow the older, broad discussion predicates for personalized writing.
// These exclusions are conservative guards, never numerical score rules.
// Unlisted directions are withheld, e.g. when timing, tolerance, exertion,
// individual medical context or a specific dietary gap cannot be established.
const gaps = ['Never', 'Rarely', 'Sometimes'];
const contextualFields = {
  'cellular_hydration-c9c45d86a8': ['water_intake_consistency', gaps],
  'cellular_hydration-2e8f068ffa': ['water_intake_consistency', gaps],
  'cellular_hydration-30d86aea3e': ['electrolyte_consistency', gaps],
  'systemic_detoxification-9bd1c00518': ['lung_exposures', ['Poor indoor ventilation', 'Mold/dampness concerns', 'Secondhand smoke']],
  'electrobiology_rhythms-2cc33bc1f4': ['sleep_wake_consistency', gaps],
  'electrobiology_rhythms-b901c3a03d': ['morning_daylight', ['Usually later', 'Rarely']],
  'electrobiology_rhythms-17bf7e3465': ['evening_light_exposure', ['High', 'Very high']],
  'electrobiology_rhythms-d2d9b77474': ['evening_light_exposure', ['High', 'Very high']],
  'electrobiology_rhythms-ec2a853cfe': ['device_habits', ['Use screens in bed']],
  'the_living_diet-562d110c8c': ['eating_consume_mostly_whole_minimally_processed_foods', gaps],
  'the_living_diet-090fc29fb2': ['eating_consume_mostly_whole_minimally_processed_foods', gaps],
  'gastrointestinal_renovation-85d49026d9': ['colon_symptoms', ['Straining', 'Constipation', 'Incomplete evacuation']],
  'gastrointestinal_renovation-2a85b18413': ['gi_symptoms', ['Cramping']],
  'momentum_regimens-793b30c6de': ['weekly_rhythm', ['No', 'Somewhat']],
  'momentum_regimens-f9bc06cc70': ['daily_habit_consistency', gaps],
  'mentality_realignment-53ccb2e9aa': ['self_talk', ['Very destructive', 'Mostly destructive', 'Mixed']],
  'wise_budgeting-4a252d4f0c': ['wellness_budget', ['No', 'Somewhat / informal']],
  'wise_budgeting-8814820d10': ['money_blocks_health', ['Sometimes', 'Often', 'Very often']]
};

// Review is separate from the Founder-supplied actions. The source passage
// is guidance for the writer and must never be pasted into the report.
function reviewTopic(driver, facts, findings) {
  const disruptive = findings.find(row => ['Significant', 'Severe'].includes(facts[row.disruption]?.[0]));
  const routine = rules[driver].habits.find(key => ['Often', 'Almost always'].includes(facts[key]?.[0]));
  const topic = disruptive?.evidence[0] ?? findings[0]?.evidence[0] ?? routine ??
    Object.keys(facts).find(key => !facts[key].includes('None of these')) ?? Object.keys(facts)[0];
  if (!topic) return [];
  const text = rules[driver].discussion;
  return [{
    id: 'REVIEW-' + driver + '-' + topic, text,
    evidenceRefs: disruptive ? [topic, disruptive.disruption] : [topic],
    refs: [local['config/roadmap-narrative/v1.json'], createHash('sha256').update(text).digest('hex')]
  }];
}

function eligibleSteps(driver, actions, facts, findings) {
  const byId = new Map(Object.entries(facts).map(([id, submitted]) => [id, {id, submitted, status: 'known_context'}]));
  const steps = [];
  for (const action of actions) {
    if (action.status !== 'founder_direction_proposed_for_contextual_review' || action.ownerDecision) continue;
    const criterion = contextualFields[action.id.slice('FD27-'.length)];
    if (!criterion) continue;
    const [field, acceptable] = criterion;
    if (!facts[field]?.some(value => acceptable.includes(value))) continue;
    const evidence = select(action.when, byId, findings, driver);
    if (!evidence.includes(field)) continue;
    const {sourceDocumentSha256, textSha256} = action.source;
    steps.push({id: action.id, text: action.text, evidenceRefs: [field], refs: [sourceDocumentSha256, textSha256]});
  }
  return steps.length ? steps : reviewTopic(driver, facts, findings);
}

function writingContext(input, stage) {
  const assessment = input?.assessment;
  if (!assessment || !['urgent_safety_flag', 'self_harm_safety_flag'].every(key =>
    options(assessment, key)[0] === 'No')) throw Error('V4_WRITING_SAFETY_HOLD');
  const supplied = typeof stage === 'string' ? stage : stage?.stage;
  const context = {
    stage: patterns.find(pattern => pattern.stage === supplied)?.stage ?? null,
    shared: {}, drivers: {}, limits: structuredClone(limits)
  };
  for (const key of sharedKeys) {
    const values = options(assessment, key);
    if (values.length) context.shared[key] = values;
  }
  for (const {driver, actions} of manifest.rules) {
    const facts = {};
    for (const key of driverKeys) {
      if (section.get(fields[key].section) !== driver) continue;
      const values = options(assessment, key);
      if (values.length) facts[key] = values;
    }
    const findings = [];
    for (const row of symptoms) {
      if (!facts[row.screenId]?.includes(row.label)) continue;
      findings.push({driver, label: row.label, evidence: [row.screenId], disruption: row.disruption});
      for (const detail of [row.frequency, row.disruption, row.duration]) {
        const values = options(assessment, detail);
        if (values.length) facts[detail] = values;
      }
    }
    const goalMatches = (context.shared.primary_goals || []).filter(goal => rules[driver].goals.includes(goal));
    context.drivers[driver] = {fields: facts, goalMatches, steps: eligibleSteps(driver, actions, facts, findings)};
  }
  return context;
}

module.exports = {writingRules, writingContext};
