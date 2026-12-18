'use strict';

// Private calibration only. Keep the original receipt and working implementation
// immutable. No policy substitution, alternate provider, reader or release path.
const {createHash} = require('node:crypto');
const {readFileSync} = require('node:fs');
const {isDeepStrictEqual} = require('node:util');
const {policyEvidence} = require('./v4-policy-evidence.cjs');
const {createWorkingMath} = require('./v4-working-math.cjs');
const {formulaEvidence} = require('./v4-formula-provenance.cjs');
const {drivers: names} = require('../../js/vitality-roadmap-b4-coverage.js');
const factual = require('../../js/vitality-roadmap-b2-engine.js');
const {fields, symptoms} = require('../../config/roadmap-b4/source-map.json');
const {localSha256} = require('../../config/roadmap-v4-recovery.json');
const receipt = require('../../config/roadmap-v4-proposal-evidence.json');
const {slots, sources} = formulaEvidence();
const handoff = '9d153d256331c4e58b544469f9ba93610de7ae5ed9fadc54332b72f3a9b1730d';
const endpointProof = 'f16022601c0c05f3c0cd59e1a587194abbee8ebba1d0d412174a7bd7f04cc9e5';
const catalog = 'config/roadmap-b4/source-map.json';
const b2 = 'js/vitality-roadmap-b2-engine.js';
const sha = buf => createHash('sha256').update(buf).digest('hex');
const hormone = 'hormone_balancing', momentum = 'momentum_regimens', budget = 'wise_budgeting';
const health = names.map(([key]) => key).filter(key => key !== budget);
const screened = health.filter(key => key !== momentum);
const valid = x => Number.isFinite(x) && x >= 0 && x <= 100;
const check = ok => { if (!ok) throw Error('V4_DRIVER_EVIDENCE_INVALID'); };
const section = new Map(names.map(([key, name]) => [name, key]));
section.set('G.I. Renovation', 'gastrointestinal_renovation');
const screens = Object.values(fields).filter(f => f.kind === 'checkbox' && f.id.endsWith('_symptoms'));
const details = [...symptoms, {screenId:'hydration_symptoms', label:'Other',
  frequency:'hydration_other_frequency', disruption:'hydration_other_disruption', duration:'hydration_other_duration'}];

// November 17 questionnaire arithmetic only. Operands must already have
// evidence. No survey numeric override can enter assess().
function driverValue(key, operands) {
  const pair = key === budget ? ['planning', 'preparedness'] :
    key === hormone ? ['concern'] : ['concern', 'support'];
  check((key === budget || health.includes(key)) && operands && !Array.isArray(operands) &&
    Object.keys(operands).length === pair.length &&
    pair.every(k => Object.hasOwn(operands, k) && valid(operands[k])));
  if (key === budget) return (operands.planning + operands.preparedness) / 2;
  if (key === hormone) return 100 - operands.concern;
  return 0.75 * (100 - operands.concern) + 0.25 * operands.support;
}

// October 12 developer handoff pp. 3–5. This is an earlier factual
// proposal. The current three follow-ups cannot supply intensity, distinct
// days, exact persistence and independent symptom impact. Never feed a
// disruption answer, a domain rating or global interference into those slots.
function factualConcern({key, screen, findings, functionConcern}) {
  check(health.includes(key) && valid(functionConcern) && Array.isArray(findings) &&
    (screen === 'none' && !findings.length || screen === 'reported' && findings.length));
  const ids = new Set();
  const items = [];
  for (const f of findings) {
    check(f && typeof f.id === 'string' && f.id.trim() && !ids.has(f.id) && f.owner === key &&
      Number.isInteger(f.days) && f.days >= 0 && f.days <= 30);
    ids.add(f.id);
    if (f.days === 0) continue; // Reported historical finding.
    for (const [name, table] of [['intensity', factual.intensities], ['duration', factual.durations],
      ['impact', factual.impacts]]) {
      check(typeof f[name] === 'string' && Object.hasOwn(table, f[name]));
    }
    const {value} = factual.symptom(f);
    check(valid(value));
    items.push({id:f.id, value});
  }
  items.sort((a,b) => b.value - a.value);
  const peak = items[0]?.value ?? 0;
  const extra = items.slice(1, 5);
  // The source specifies a product. The old B2 simulation used a mean.
  const remainder = extra.reduce((p, item) => p * (1 - item.value / 100), 1);
  const burden = peak + 0.65 * (100 - peak) * (1 - remainder);
  return {source:handoff, items, burden, concern:Math.max(burden, functionConcern)};
}

function selected(input, id) {
  if (!Object.hasOwn(input, id)) return null;
  const list = input[id];
  return Array.isArray(list) && list.length === 1 && typeof list[0] === 'string' ? list[0] : null;
}

// Never infer a negative across a whole Driver from one screen or an
// inapplicable branch. Preserve the branching evidence as well as the answers.
function screenEvidence(input) {
  check(input && typeof input === 'object' && !Array.isArray(input) && selected(input, 'assessment_for') === 'Myself');
  const rows = Object.fromEntries(screened.map(k => [k, {refs:new Set(), missing:new Set(), reports:new Set()}]));
  for (const {id, section: title, options, conditions} of screens) {
    const row = rows[section.get(title)];
    let active = true;
    for (const condition of conditions) {
      const [parent, labels] = condition.split(':');
      const answer = selected(input, parent);
      if (!fields[parent].options.includes(answer) || answer === 'Prefer not to answer') {
        row.missing.add(parent);
        active = false;
      } else {
        row.refs.add(parent);
        if (!labels.split('|').includes(answer)) active = false;
      }
    }
    if (!active) {
      if (Object.hasOwn(input, id)) row.missing.add(id);
      continue;
    }
    const values = Object.hasOwn(input, id) && input[id];
    if (!Array.isArray(values) || !values.length || new Set(values).size !== values.length ||
        !Array.from(values).every(v => options.includes(v)) ||
        (values.length > 1 && values.includes('None of these'))) {
      row.missing.add(id);
      continue;
    }
    row.refs.add(id);
    for (const value of values) if (value !== 'None of these') row.reports.add(value);
  }
  for (const item of details) {
    const answers = input[item.screenId];
    if (Array.isArray(answers) && answers.includes(item.label)) continue;
    const row = rows[section.get(fields[item.screenId].section)];
    for (const field of [item.frequency, item.disruption, item.duration]) {
      if (Object.hasOwn(input, field)) row.missing.add(field);
    }
  }
  return rows;
}

// The pinned B2 burden('none') boundary can be replayed when every applicable
// listed screen explicitly denies a finding and every mapped limitation is
// explicitly zero. It is not a definition of P for positive findings, a stage,
// a statement that someone is healthy or evidence of Founder acceptance.
function applyScreens(input, result) {
  const rows = screenEvidence(input);
  for (const [i, [key]] of names.entries()) {
    const d = result.drivers[key];
    d.unsettled = [];
    if (!rows[key]) continue;
    const {refs, missing, reports} = rows[key];
    const rating = slots['D' + (i + 1)].fields.find(id => id.startsWith('qol_'));
    if (rating && !valid(d.domainLimitation)) missing.add(rating);
    for (const finding of result.findings.filter(f => f.driver === key)) {
      for (const id of finding.evidenceRefs) refs.add(id);
      for (const id of finding.missingInputs) missing.add(id);
    }
    d.evidenceRefs = [...new Set([...d.evidenceRefs, ...refs])];
    if (reports.size) d.unsettled.push('individual-concern');
    if (reports.size > 1) d.unsettled.push('distinct-concern-aggregation');
    if (rating && (reports.size || d.domainLimitation > 0)) d.unsettled.push('perceived-limitation-combination');
    if (d.missingInputs.includes('attributionReview')) d.unsettled.push('attribution-review');
    const clear = refs.size > 0 && !missing.size && !reports.size && (!rating || d.domainLimitation === 0);
    if (clear) {
      d.concern = factual.burden([], 'none', factual.defaultConfig).score;
      d.missingInputs = d.missingInputs.filter(id => id !== 'reportedConcern');
      d.calibrationRefs.push(localSha256[b2]);
    }
    d.missingInputs = [...new Set([...d.missingInputs, ...missing])];
    if (!d.missingInputs.length && clear) {
      d.value = driverValue(key, key === hormone ? {concern:d.concern} : {concern:d.concern, support:d.support});
    }
  }
  const {overall} = result;
  overall.missingInputs = [
    ...overall.missingInputs.filter(k => !k.includes('.')),
    ...health.flatMap(k => result.drivers[k].missingInputs.map(id => k + '.' + id))
  ];
  return result;
}

function createDriverFormulas(founderBytes) {
  check(isDeepStrictEqual(policyEvidence(founderBytes), receipt));
  const working = createWorkingMath(founderBytes);
  const {offset, length} = receipt.questionnairePolicy;
  const policy = JSON.parse(founderBytes.subarray(offset, offset + length));
  check(policy.constants.driverSymptomFreedom === 0.75 && policy.constants.driverSupport === 0.25);
  function assess(assessment) {
    check(arguments.length === 1);
    const result = working.assess(assessment);
    const routine = result.drivers[momentum], money = result.drivers[budget];
    if (!routine.missingInputs.length) {
      check(routine.value === driverValue(momentum, {concern:routine.concern, support:routine.support}));
    }
    if (!money.missingInputs.length) {
      check(money.value === driverValue(budget, {
        planning:policy.budgetPlanning[selected(assessment, 'wellness_budget')],
        preparedness:policy.budgetPreparedness[selected(assessment, 'unexpected_health_expense')]
      }));
    }
    return applyScreens(assessment, result);
  }
  return Object.freeze({assess});
}


// A constrained audit of numeric endpoints documented by #392's private
// regression checks, pp. 2–4 of the October 12 handoff and B2. This never
// replaces createDriverFormulas. It has no registry, stage or release contract.
// A weighted mean of identical values is invariant to unknown positive weights.
function boundaryDiagnostics(input) {
  check(arguments.length === 1 && input && typeof input === 'object' && !Array.isArray(input));
  for (const [path, ref] of [[catalog, localSha256[catalog]], [b2, localSha256[b2]],
    ['tests/v4-working-math.cjs', endpointProof],
    ['scripts/backend/v4-formula-provenance.cjs', '848311d92ca78a42c88a4c7581ff3211641dc88abee1df0d6f54555ad2a08394']]) {
    check(sha(readFileSync(require.resolve('../../' + path))) === ref);
  }
  const row = () => ({value:null, support:null, concern:null, missingInputs:[], evidenceRefs:[],
    calibrationRefs:[handoff, endpointProof, sources.questionnaire.sha256, localSha256[catalog]]});
  const drivers = {};
  function point(d, field, allowed) {
    const label = selected(input, field);
    const index = fields[field].options.indexOf(label);
    const value = index < 0 ? null : allowed.get(index);
    if (!valid(value)) {
      d.missingInputs.push(field);
      return null;
    }
    d.evidenceRefs.push(field);
    return value;
  }
  function edge(d, field, inverse = false) {
    const last = fields[field].options.length - 1;
    return point(d, field, new Map([[0, inverse ? 100 : 0], [last, inverse ? 0 : 100]]));
  }
  for (const [i, [key]] of names.entries()) {
    const d = drivers[key] = row();
    const ids = slots['D' + (i + 1)].fields;
    if (key === budget) {
      const planning = edge(d, 'wellness_budget'), preparedness = edge(d, 'unexpected_health_expense');
      if (!d.missingInputs.length) d.value = driverValue(key, {planning, preparedness});
      continue;
    }
    if (key === momentum) d.concern = edge(d, 'routine_friction', true);
    else d.missingInputs.push('reportedConcern');
    if (key === hormone) continue;
    const support = [];
    for (const field of ids) {
      if (field === 'routine_friction') continue;
      if (field.startsWith('qol_')) {
        const rating = selected(input, field);
        if (rating === '10') {
          d.domainLimitation = 0;
          d.evidenceRefs.push(field);
        } else d.missingInputs.push(field);
      } else if (field === 'training_program') {
        support.push(point(d, field, new Map([[fields[field].options.length - 1, 100]])));
      } else {
        support.push(point(d, field, new Map([[fields[field].options.indexOf('Never'), 0],
          [fields[field].options.indexOf('Almost always'), 100]])));
      }
    }
    if (support.length && support.every(valid)) {
      if (new Set(support).size === 1) d.support = support[0];
      else d.missingInputs.push('privateSupportWeights');
    }
    if (key === momentum && !d.missingInputs.length) {
      d.value = driverValue(key, {concern:d.concern, support:d.support});
    }
  }
  const overall = row();
  const globalImpact = edge(overall, 'health_interference');
  overall.missingInputs.push('weightedMaximumSupportGap');
  return applyScreens(input, {mode:'endpoint_diagnostic_only', releaseEligible:false,
    drivers, overall, globalImpact, findings:[]});
}

module.exports = {createDriverFormulas, driverValue, screenEvidence, boundaryDiagnostics, factualConcern};
