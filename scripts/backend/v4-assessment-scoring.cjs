'use strict';

// Private Founder working calculations only. The trusted caller verifies the
// adopted implementation, source evidence and bound input before generation.
// The runtime's existing stage and complete-score checks still apply.
const {createHash} = require('node:crypto');
const {readFileSync} = require('node:fs');
const {isDeepStrictEqual} = require('node:util');
const {createDriverFormulas, screenEvidence} = require('./v4-driver-formulas.cjs');
const {createWorkingMath} = require('./v4-working-math.cjs');
const {mapMemberInput} = require('./v4-member-input.cjs');
const {prepareV4Scoring} = require('./v4-scoring-preparation.cjs');
const {diffV3Revisions} = require('./v4-revision-diff.cjs');
const {drivers: headings} = require('../../js/vitality-roadmap-b4-coverage.js');
const {fields, symptoms} = require('../../config/roadmap-b4/source-map.json');
const {weights} = require('../../js/vitality-roadmap-b21-engine.js');
const {localSha256} = require('../../config/roadmap-v4-recovery.json');
const keys = headings.map(([key]) => key);
const slots = [...keys, 'overall'];
const health = keys.filter(key => key !== 'wise_budgeting');
const supportKeys = health.filter(key => key !== 'hormone_balancing');
const concernKeys = health.filter(key => key !== 'momentum_regimens');
const workbook = 'VITALITY-ROADMAP-FOUNDER-SCORING-WORKBOOK.md';
const engine = 'js/vitality-roadmap-b21-engine.js';
const sha = data => createHash('sha256').update(data).digest('hex');
const valid = x => Number.isFinite(x) && x >= 0 && x <= 100;
const complete = row => valid(row.value) && !row.missingInputs.length && !row.unsettled.length;
const unique = list => [...new Set(list)];

// Justyn's Oct 15 examples (brain fog, memory, constipation) and Nov 30
// priority patterns. Use exact independent MK4 answers and active B4 findings
// from the enrolled adapter. Never parse prose, guess chronicity, use the
// self-selected Spectrum label or turn a single checkbox into a classification.
function deriveStageSignals({assessment: a, intake, provenance}) {
  const direct = (key, value) => provenance.intake[key] === 'answers.' + key &&
    intake[key].trim().toLowerCase() === value.toLowerCase();
  const yes = key => direct(key, 'Yes');
  const no = key => direct(key, 'No');
  const selected = (id, label) => a[id]?.includes(label);
  if (!['urgent_safety_flag', 'self_harm_safety_flag', 'diagnosed_conditions'].every(
    key => a[key]?.length === 1 && a[key][0] === 'No')) return {};
  const screens = Object.values(screenEvidence(a));
  if (screens.some(row => row.missing.size || row.reports.has('Other'))) return {};
  const findings = symptoms.filter(q => selected(q.screenId, q.label));
  if (!findings.length || findings.some(q => [q.frequency, q.duration, q.disruption].some(
    id => a[id]?.length !== 1 || !fields[id].options.includes(a[id][0])))) return {};

  // MK4 health75 asks about digestive symptoms. health97 asks about
  // predictable bloating OR heaviness. It cannot establish bloating alone.
  if (yes('health75')) {
    const bloating = yes('health97') && selected('living_diet_symptoms', 'Bloating soon after meals');
    const digestiveIssues = ['Diarrhea', 'Constipation'].some(x => selected('colon_symptoms', x)) ||
      ['Gas', 'Reflux'].some(x => selected('gi_symptoms', x)) ||
      ['Reflux', 'Nausea'].some(x => selected('living_diet_symptoms', x));
    if (bloating || digestiveIssues) return {gutInvolvement: true, bloating, digestiveIssues};
  }

  // Require one unambiguous current cognitive finding in the entire
  // reported set, exactly corroborated as the regular and main symptom.
  // health16 asks about additional occasional symptoms. Ambiguity holds.
  if (findings.length === 1 && ['electrobiology_brain_fog','neural_memory_problems'].includes(findings[0].id)) {
    const {label} = findings[0];
    if (direct('health2', label) && direct('health3', label) && direct('health15', label) && no('health16') &&
        no('health75') && no('health97') && a.most_concerning_symptoms?.[0] === label) {
      return {mostlyBrainSymptoms: true, issuesLimitedToBrain: true};
    }
  }
  return {};
}

// Workbook §1 G and pinned B2.1 calculate(). The self-report policy
// includes ten support constructs. Omit Hormone Balancing, never synthesize
// its support. The highest weight is unchanged (1.4) in both populations.
function overallComponents({drivers, globalImpact}) {
  const support = Object.fromEntries(supportKeys.map(k => [k, drivers[k].support]));
  const concern = Object.fromEntries(health.map(k => [k, drivers[k].concern]));
  const highest = Math.max(...health.map(k => weights[k]));
  const weightedMaximumSupportGap = supportKeys.every(k => valid(support[k]))
    ? Math.max(...supportKeys.map(k => weights[k] / highest * (100 - support[k]))) : null;
  return {support, concern, globalImpact, weightedMaximumSupportGap};
}

// The constants and populations below are the recovered November 17
// self-report expressions (v4-formula-provenance.cjs). No rounding, budget
// penalty, geometric predecessor or transfer of scores between people.
function summarize(result) {
  const {drivers, overall} = result;
  const {support, concern, globalImpact, weightedMaximumSupportGap: gap} = overallComponents(result);
  overall.missingInputs = overall.missingInputs.filter(id => id !== 'momentum_regimens.routine_friction' &&
    (id !== 'weightedMaximumSupportGap' || !valid(gap)));
  overall.unsettled = health.flatMap(key => drivers[key].unsettled.map(issue => key + '.' + issue));
  overall.evidenceRefs = unique([...overall.evidenceRefs, ...health.flatMap(k => drivers[k].evidenceRefs)])
    .filter(id => id !== 'routine_friction');
  overall.calibrationRefs = unique([...overall.calibrationRefs, localSha256[workbook], localSha256[engine],
    '9d153d256331c4e58b544469f9ba93610de7ae5ed9fadc54332b72f3a9b1730d', // Oct 12 brief, p.4
    ...health.flatMap(k => drivers[k].calibrationRefs)]);
  overall.weightedMaximumSupportGap = gap;
  if (!overall.missingInputs.length && !overall.unsettled.length && concernKeys.every(k => complete(drivers[k])) &&
      valid(gap) && valid(globalImpact) && concernKeys.every(k => valid(concern[k]))) {
    const mean = (names, values) => names.reduce((n, k) => n + weights[k] * values[k], 0) /
      names.reduce((n, k) => n + weights[k], 0);
    const peak = Math.max(...concernKeys.map(k => concern[k]));
    const H = 100 - Math.max(globalImpact, 0.75 * peak + 0.25 * mean(concernKeys, concern));
    const J = 0.80 * mean(supportKeys, support) + 0.20 * (100 - gap);
    Object.assign(overall, {value: 0.75 * H + 0.25 * J, H, J});
  }
  return {mode: result.mode ?? 'private_working_calculation', releaseEligible: false,
    drivers, overall, calculatedDriverCount: keys.filter(k => complete(drivers[k])).length,
    overallCalculated: complete(overall)};
}

// Isolated evidence replay. Never selected as an alternative if the private
// policy bytes are missing, and never wired to a member reader or a writer.
function assessBoundary(record, binding) {
  const {boundaryDiagnostics} = require('./v4-driver-formulas.cjs');
  const {scoringInput} = mapMemberInput(record, binding);
  return prepareV4Scoring({observations: deriveStageSignals(scoringInput), scoringInput},
    input => summarize(boundaryDiagnostics(input.assessment)));
}

function createAssessmentScoring(founderBytes) {
  const formulas = createDriverFormulas(founderBytes);
  const {arithmetic} = createWorkingMath(founderBytes);
  for (const file of [workbook, engine, 'js/vitality-roadmap-b2-engine.js', 'js/vitality-roadmap-b4-coverage.js']) {
    if (sha(readFileSync(require.resolve('../../' + file))) !== localSha256[file]) {
      throw Error('V4_SCORE_SOURCE_UNBOUND');
    }
  }
  function calculate({assessment}) {
    const result = formulas.assess(assessment);
    const scores = summarize(result);
    if (scores.overallCalculated && complete(scores.drivers.momentum_regimens)) {
      const math = arithmetic(overallComponents(result));
      if (health.some(key => math.health[key] !== scores.drivers[key].value) ||
          math.overall !== scores.overall.value || math.H !== scores.overall.H || math.J !== scores.overall.J) {
        throw Error('V4_SCORE_SOURCE_MISMATCH');
      }
    }
    return scores;
  }
  function assessInput(input) {
    return prepareV4Scoring({observations: deriveStageSignals(input), scoringInput: input}, calculate);
  }
  async function score(input, stage) {
    const {healthStage, totalHealthScore} = await assessInput(input);
    if (!isDeepStrictEqual(stage, healthStage)) throw Error('V4_STAGE_UNRESOLVED');
    return totalHealthScore;
  }
  function assessRecord(record, binding) {
    return assessInput(mapMemberInput(record, binding).scoringInput);
  }
  async function checkCorrections(histories, replayCases) {
    try {
      if (!Array.isArray(histories) || histories.length !== 3 || !Array.isArray(replayCases) ||
          replayCases.length !== histories.length || replayCases.filter(x => x.octoberReview).length !== 1) failReplay();
      const reports = [];
      const seen = new Set();
      for (const bytes of histories) {
        if (!Buffer.isBuffer(bytes)) failReplay();
        const chain = JSON.parse(bytes);
        const historyDigest = sha(bytes);
        const entry = replayCases.find(x => x.historyDigest === historyDigest);
        const {report_id, source_fingerprint} = chain.revisions[0].saved;
        if (seen.has(report_id) || entry?.reportId !== report_id ||
            entry.sourceFingerprint !== source_fingerprint) failReplay();
        seen.add(report_id);
        const input = mapMemberInput(entry.record, entry.binding).scoringInput;
        if (sha(JSON.stringify([entry.binding, input])) !== entry.inputDigest) failReplay();
        const {totalHealthScore} = await assessInput(input);
        reports.push(compareRevisions(chain, entry.justynVersions, entry.octoberReview, totalHealthScore));
      }
      return replayCoverage(reports);
    } catch { failReplay(); }
  }
  return Object.freeze({deriveStageSignals, score, assessRecord, checkCorrections});
}

function failReplay() { throw Error('V4_CORRECTIONS_UNRESOLVED'); }

// Coverage is across the authenticated cohort. A case need not have a
// numeric correction for every slot. A slot lacking a current comparison
// in every case is untested, even if every other comparison matched.
function replayCoverage(reports) {
  if (!Array.isArray(reports) || reports.length !== 3) failReplay();
  const withoutNumericTarget = [];
  const mismatches = [];
  const unscored = [];
  for (const key of slots) {
    const outcomes = Array.from(reports, report => report?.outcomes?.[key]);
    if (outcomes.some(result => !['match','below','above','unscored','no-numeric-target'].includes(result))) failReplay();
    if (outcomes.every(result => result === 'no-numeric-target')) withoutNumericTarget.push(key);
    if (outcomes.some(result => result === 'below' || result === 'above')) mismatches.push(key);
    if (outcomes.includes('unscored') || reports.some(r => r.uncalculated.includes(key))) unscored.push(key);
  }
  const numericChecksPassed = !withoutNumericTarget.length && !mismatches.length && !unscored.length;
  return {complete: numericChecksPassed && reports.every(r => r.complete === true),
    numericChecksPassed, withoutNumericTarget, mismatches, unscored, reports};
}

// Read ONLY the private Rev 2 proposal intervals. Never use the midpoint as
// an observed score. Keep D2's consultation-specific interval separate from
// its assessment-only interval. Neither these values nor case text enter Git.
function reviewIntervals({pdf, text}) {
  if (!Buffer.isBuffer(pdf) || sha(pdf) !== require('../../config/roadmap-v4-recovery.json').founderEvidence.supplement.sha256 ||
      !Buffer.isBuffer(text) || sha(text) !== '50dfcbc303c325d9a067e964731b45ee8845a4535aae9169886ddf0e538604ce') failReplay();
  const blocks = text.toString('utf8').split('Proposed scoring adjustment (not adopted)').slice(1);
  if (blocks.length !== keys.length) failReplay();
  return Object.fromEntries(keys.map((key, index) => {
    const matches = [...blocks[index].matchAll(/\b(\d{2})\s*-\s*(\d{2})\b/g)];
    if (!matches.length || (index === 1 && matches.length < 2)) failReplay();
    const interval = ([, lower, upper]) => [Number(lower), Number(upper)];
    return [key, index === 1 ? {consultation: interval(matches[0]), assessment: interval(matches[1])}
      : {assessment: interval(matches[0])}];
  }));
}

// The archive reader authenticates the authors, case-to-input correspondence
// and completeness. Only changed slots in independently attributed revisions
// supersede previous targets. Preserve withdrawals and reason-only edits.
// Never replace an algorithmic result with a proposal or emit case values.
function compareRevisions(chain, justynVersions, octoberReview, scores) {
  const changes = diffV3Revisions(chain);
  const {revisions} = chain;
  if (!Array.isArray(justynVersions) || new Set(justynVersions).size !== justynVersions.length ||
      !justynVersions.every(n => revisions.some(x => x.saved.version === n))) failReplay();
  const intervals = octoberReview ? reviewIntervals(octoberReview) : {};
  const row = key => key === 'overall' ? scores.overall : scores.drivers[key];
  const uncalculated = slots.filter(key => !complete(row(key)));
  const value = key => uncalculated.includes(key) ? null : row(key).value;
  const targets = new Map();
  const events = [];
  const rangeStatus = (number, [lo, hi]) => !valid(number) ? 'unscored' :
    number < lo ? 'below' : number > hi ? 'above' : 'match';
  const original = {};
  for (const [key, bounds] of Object.entries(intervals)) {
    const result = rangeStatus(value(key), bounds.assessment);
    original[key] = result;
    targets.set(key, result);
  }
  for (const [i, {saved}] of revisions.entries()) {
    if (!justynVersions.includes(saved.version)) continue;
    const proposals = saved.document.assessment_founder_candidate.working.scoreProposals;
    const previous = revisions[i - 1]?.saved.document.assessment_founder_candidate.working.scoreProposals;
    const edited = i === 0 ? proposals.map(p => p.key) :
      changes[i - 1].filter(c => c.path[0] === 'scoreProposals').map(c => c.path[1]);
    for (const key of edited) {
      const current = proposals.find(p => p.key === key);
      // A change of reason or citations alone does not transfer ownership
      // of another author's number. Keep the last attributed target.
      if (current && previous?.find(p => p.key === key)?.value === current.value) {
        events.push({revision: saved.version, key, result: 'evidence-only'});
        continue;
      }
      const result = current ? rangeStatus(value(key), [current.value, current.value]) : 'withdrawn';
      if (current) targets.set(key, result);
      // Do not silently reinstate an earlier range after withdrawal. Its
      // comparison remains visible in original, outside the active targets.
      else targets.delete(key);
      events.push({revision: saved.version, key, result});
    }
  }
  const outcomes = Object.fromEntries(slots.map(key => [key, targets.get(key) ?? 'no-numeric-target']));
  return {complete: scores.mode === 'private_working_calculation' &&
    scores.calculatedDriverCount === keys.length && scores.overallCalculated === true &&
    !uncalculated.length && [...targets.values()].every(status => status === 'match'),
    uncalculated, original, events, outcomes};
}

module.exports = {createAssessmentScoring, deriveStageSignals, assessBoundary, reviewIntervals, compareRevisions, replayCoverage};
