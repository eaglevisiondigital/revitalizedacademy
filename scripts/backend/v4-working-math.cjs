'use strict';

// Private, offline arithmetic only. Never execute the archived portal script.
// No member reader, approval, stage inference, persistence or delivery.
const {createHash} = require('node:crypto');
const {readFileSync} = require('node:fs');
const {verifyReviewSource} = require('./v4-review-source.cjs');
const {drivers: sections} = require('../../js/vitality-roadmap-b4-coverage.js');

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const valid = x => Number.isFinite(x) && x >= 0 && x <= 100;
const requireValid = ok => { if (!ok) throw Error('V4_WORKING_MATH_INVALID'); };
const mean = pairs => pairs.reduce((n, [v,w]) => n + v*w, 0) / pairs.reduce((n, [,w]) => n + w, 0);
const budget = 'wise_budgeting', hormone = 'hormone_balancing', momentum = 'momentum_regimens';

function createWorkingMath(founderBytes) {
  requireValid(Buffer.isBuffer(founderBytes));
  const bytes = Buffer.from(founderBytes);
  const receipt = verifyReviewSource(bytes);
  const line = bytes.toString('utf8').split('\n')[receipt.policy.line - 1].trim();
  const raw = line.slice(line.indexOf('=') + 1, -1);
  requireValid(sha(raw) === receipt.policy.sha256);
  const policy = JSON.parse(raw);
  const catalog = readFileSync(require.resolve('../../config/roadmap-b4/source-map.json'));
  requireValid(sha(catalog) === policy.sourcePins['config/roadmap-b4/source-map.json']);
  const {fields, symptoms} = JSON.parse(catalog);
  // The registry indexes named findings. The mapped Adult form also asks
  // the same three questions for the free-text Hydration choice.
  symptoms.push({screenId: 'hydration_symptoms', label: 'Other', frequency: 'hydration_other_frequency',
    disruption: 'hydration_other_disruption', duration: 'hydration_other_duration'});
  const {constants: c, driverWeights, methodId} = policy;
  const keys = receipt.rubrics.drivers;
  const owner = new Map(sections.map(([key, title]) => [title, key]));
  owner.set('G.I. Renovation', 'gastrointestinal_renovation');
  const health = keys.filter(k => k !== budget);
  const concernKeys = health.filter(k => k !== momentum);
  const supportKeys = health.filter(k => k !== hormone);
  const blend = (concern, support) => c.driverSymptomFreedom * (100 - concern) + c.driverSupport * support;

  // Pure formula evaluation for independently supplied components. No source
  // claims. Never called by assess with guessed burden or support-gap values.
  function arithmetic({support, concern, globalImpact, weightedMaximumSupportGap}) {
    const complete = (map, names) => map && Object.keys(map).length === names.length &&
      names.every(k => Object.hasOwn(map,k) && valid(map[k]));
    requireValid(complete(concern, health) && complete(support, supportKeys) &&
      valid(globalImpact) && valid(weightedMaximumSupportGap));
    const P = mean(concernKeys.map(k => [concern[k], driverWeights[k]]));
    const S = mean(supportKeys.map(k => [support[k], driverWeights[k]]));
    const peak = Math.max(...concernKeys.map(k => concern[k]));
    const H = 100 - Math.max(globalImpact, c.overallConcernPeak * peak + c.overallConcernMean * P);
    const J = c.overallLifestyleMean * S + c.overallLifestyleWeakest * (100 - weightedMaximumSupportGap);
    return {
      health: Object.fromEntries(health.map(k => [k, k === hormone ? 100 - concern[k] : blend(concern[k], support[k])])),
      H, J, overall: c.overallH * H + c.overallJ * J
    };
  }

  // Only the assessment projection of mapMemberInput. No scalar overrides.
  function assess(assessment) {
    requireValid(arguments.length === 1 && assessment && typeof assessment === 'object' && !Array.isArray(assessment));
    function one(field) {
      const answer = Object.hasOwn(assessment, field) && assessment[field];
      return Array.isArray(answer) && answer.length === 1 && typeof answer[0] === 'string' ? answer[0] : null;
    }
    requireValid(one('assessment_for') === 'Myself');
    const calibrationRefs = [receipt.founderSha256, receipt.policy.sha256, sha(catalog)];
    const row = () => ({value: null, support: null, concern: null, missingInputs: [],
      evidenceRefs: [], calibrationRefs: [...calibrationRefs]});
    function component(target, field, table) {
      const label = one(field);
      if (label === null || !fields[field].options.includes(label) || !Object.hasOwn(table, label)) {
        target.missingInputs.push(field);
        return null;
      }
      target.evidenceRefs.push(field);
      return table[label];
    }
    const drivers = Object.fromEntries(keys.map(key => [key, row()]));
    for (const key of supportKeys) {
      const driver = drivers[key];
      if (key === 'functional_training') {
        driver.support = component(driver, 'training_program', policy.trainingProgram);
        continue;
      }
      const pairs = policy.supportFields[key].map(({field, weight}) =>
        [component(driver, field, policy.consistency), weight]);
      if (pairs.length && pairs.every(([v]) => valid(v))) driver.support = mean(pairs);
    }

    // The policy maps four self-ratings to perceived limitation. It does
    // not establish how to combine that measure with individual findings.
    for (const [key, field] of Object.entries(policy.domainRatings)) {
      const rating = one(field);
      if (rating !== null && /^([1-9]|10)$/.test(rating)) {
        drivers[key].domainLimitation = 100 - (Number(rating) - 1) / (10 - 1) * 100;
        drivers[key].evidenceRefs.push(field);
      } else if (Object.hasOwn(assessment, field)) drivers[key].missingInputs.push(field);
    }
    // Keep follow-up scales distinct. No count, intensity, ownership or
    // symptom-to-burden conversion is inferred from these ordinal labels.
    const findings = [], byLabel = new Map();
    for (const s of symptoms) {
      const selected = Object.hasOwn(assessment, s.screenId) && assessment[s.screenId];
      if (!Array.isArray(selected) || !selected.includes(s.label)) continue;
      requireValid(!selected.includes('None of these'));
      const item = {evidenceRefs: [s.screenId], missingInputs: [], calibrationRefs: [...calibrationRefs]};
      item.disruption = component(item, s.disruption, policy.reportedDisruption);
      item.frequency = component(item, s.frequency, policy.reportedFrequency);
      item.persistence = component(item, s.duration, policy.reportedPersistence);
      item.severeFlag = valid(item.disruption) ? item.disruption >= c.severeDisruptionThreshold : null;
      item.driver = owner.get(fields[s.screenId].section);
      requireValid(concernKeys.includes(item.driver));
      // Fixed MK10 order, then registry order. Group only identical labels
      // on the applicable screens selected by the upstream Adult mapper.
      const group = byLabel.get(s.label) || [];
      group.push(findings.length);
      byLabel.set(s.label, group);
      findings.push(item);
    }
    const findingGroups = [...byLabel.values()].map(indexes => {
      indexes.sort((a,b) => keys.indexOf(findings[a].driver) - keys.indexOf(findings[b].driver) || a-b);
      const operationalOwner = findings[indexes[0]].driver;
      const detailsComplete = indexes.every(i => !findings[i].missingInputs.length);
      return {operationalOwner, indexes, detailsComplete};
    });
    for (const key of concernKeys) {
      drivers[key].missingInputs.push('reportedConcern');
      if (findings.some(f => f.driver === key) && !findingGroups.some(g => g.operationalOwner === key)) {
        drivers[key].missingInputs.push('attributionReview');
      }
    }
    const routine = drivers[momentum];
    routine.concern = component(routine, 'routine_friction', policy.routineLimitation);
    if (!routine.missingInputs.length) routine.value = blend(routine.concern, routine.support);
    const money = drivers[budget];
    const planning = component(money, 'wellness_budget', policy.budgetPlanning);
    const preparedness = component(money, 'unexpected_health_expense', policy.budgetPreparedness);
    if (!money.missingInputs.length) money.value = (planning + preparedness) / 2;
    const overall = row();
    const globalImpact = component(overall, 'health_interference', policy.globalImpact);
    for (const key of health) {
      for (const missing of drivers[key].missingInputs) overall.missingInputs.push(key + '.' + missing);
    }
    overall.missingInputs.push('weightedMaximumSupportGap');
    return {methodId, policySha256: receipt.policy.sha256, sourceSha256: receipt.founderSha256,
      drivers, overall, globalImpact, findings, findingGroups};
  }
  return Object.freeze({assess, arithmetic});
}

module.exports = {createWorkingMath};
