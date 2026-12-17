'use strict';

// Offline, server-side working rules for the December 17 review. Keep the
// historical proposal, the working adoption and a complete scoring lock distinct.
const {createHash} = require('node:crypto');
const {readFileSync} = require('node:fs');
const {isDeepStrictEqual} = require('node:util');
const {verifyRecovery} = require('./v4-verify-recovery.cjs');
const {summary} = require('./v4-kb-receipts.cjs');
const {policyEvidence} = require('./v4-policy-evidence.cjs');
const {prepareV4Scoring} = require('./v4-scoring-preparation.cjs');
const {select, manifest} = require('../../js/vitality-roadmap-founder-direction.cjs');
const {drivers} = require('../../js/vitality-roadmap-b4-coverage.js');
const {weights} = require('../../js/vitality-roadmap-b21-engine.js');
const {fields, symptoms} = require('../../config/roadmap-b4/source-map.json');
const recovery = require('../../config/roadmap-v4-recovery.json');
const inventory = require('../../config/roadmap-v4-inventory.json');
const receipts = require('../../config/roadmap-v4-kb-receipts.json');
const {patterns} = require('../../config/roadmap-v4-health-stages.json');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const requireSource = ok => { if (!ok) throw Error('V4_WORKING_SOURCE_MISMATCH'); };
const version = 'rva-v4-working-20261217.1';
const contextual = 'founder_direction_proposed_for_contextual_review';
const section = new Map(drivers.map(([key, title]) => [title, key]));
section.set('G.I. Renovation', 'gastrointestinal_renovation');

// One-based KB positions. The citations guide discussion only. A course,
// worksheet or prior case is never a substitute for a scoring coefficient.
const teaching = {
  cellular_hydration: [35, 103, 146],
  systemic_detoxification: [36, 37, 38],
  electrobiology_rhythms: [45, 46, 157],
  the_living_diet: [47, 48, 49, 50, 148],
  functional_training: [55, 56, 160],
  holistic_recovery: [157],
  gastrointestinal_renovation: [37, 91, 97],
  hormone_balancing: [44, 66, 67, 68],
  neural_repatterning: [42, 43],
  momentum_regimens: [57, 58, 64],
  mentality_realignment: [29, 30],
  wise_budgeting: [63]
};
const foundations = [22, 25, 61, 63, 130];
const citedRows = [...new Set([...foundations, ...Object.values(teaching).flat()])].sort((a,b) => a-b);

function workingRules() {
  const verified = verifyRecovery();
  const proposalBytes = readFileSync(require.resolve('../../config/roadmap-v4-proposal-evidence.json'));
  requireSource(sha(proposalBytes) === '3b87bd06b7c64c5b5f93af8e2526fb272a5494bd0baf621bcb513aff448f914e');
  const proposal = JSON.parse(proposalBytes);
  const byRef = new Map(receipts.map(pin => [pin.ref, pin.byteRef]));
  const knowledge = inventory.knowledge.map(item => item.basis === 'metadata' ? byRef.get(item.ref) : item.ref);
  const missingRows = knowledge.flatMap((ref, i) => ref === null ? [i + 1] : []);
  requireSource(knowledge.every(x => x === null || /^[a-f0-9]{64}$/.test(x)) &&
    missingRows.length === summary().remaining);
  const feedback = inventory.founder.map(x => x.ref);
  const [relative, qualitative] = recovery.archive;
  const rules = proposal.drivers.map(({key, rubric, november}) => {
    const {actions} = manifest.rules.find(rule => rule.driver === key);
    return {
      key, weight: weights[key], contributesToHealth: key !== 'wise_budgeting',
      rubric: rubric.sha256, november, teachingRows: [...teaching[key]],
      directionIds: actions.map(action => action.id),
      heldForDecision: actions.filter(a => a.ownerDecision).map(a => a.id),
      uncollectedContext: actions.filter(a => a.when.op === 'uncollected_context').map(a => a.when.name)
    };
  });
  requireSource(isDeepStrictEqual(rules.map(x => x.key), drivers.map(([key]) => key)));
  return {
    version, scope: 'offline_founder_review', status: 'working_partial', approved: false,
    adoption: 'working_rules_only', recoveryDigest: verified.digest,
    implementation: {
      calibration: sha(readFileSync(__filename)),
      mathematics: sha(readFileSync(require.resolve('./v4-working-math.cjs')))
    },
    knowledge: {...summary(), missingRows, citedRows: [...citedRows], commitment: sha(JSON.stringify([knowledge, inventory.comments]))},
    // A missing history is unknown, never a zero-edit case or an empty diff.
    histories: {required: 3, verified: 0},
    sources: {
      relative: relative.sha256, qualitative: qualitative.sha256,
      matrix: recovery.knowledge.MK10.sha256, welcome: recovery.knowledge.welcome.sha256,
      responses: recovery.knowledge.novemberResponses.sha256, supplement: recovery.founderEvidence.supplement.sha256,
      founder: proposal.founderSha256, questionnairePolicy: proposal.questionnairePolicy.sha256,
      direction: recovery.localSha256['config/roadmap-narrative/founder-direction-v2.json'],
      feedback
    },
    qualitativeDecisions: manifest.policies.map(x => x.id), drivers: rules,
    stageRows: [25, 61], stages: structuredClone(patterns),
    stageSources: [feedback[28], recovery.localSha256['config/roadmap-v4-health-stages.json']],
    // One-based Founder rows 23–32. A save warning is evidence of a
    // workflow issue. No version or numerical change can be inferred.
    review: {
      overviewGraphAllDrivers: feedback[22], saveWarning: feedback[23],
      prioritiesAndPlan: feedback[24], individualGoalEvidence: feedback.slice(25, 28),
      postBaselineTracking: feedback[30], intakeIntegration: feedback[31]
    },
    // The later presentation direction supersedes the earlier sample layouts.
    presentation: {source: feedback[29],
      planSource: recovery.localSha256['scripts/backend/v4-review-projection.cjs'],
      changeLimitSource: recovery.knowledge.novemberResponses.sha256, strengths: [1, 2], priorities: [3, 4],
      phases: [[1, 10], [11, 40]], simultaneousMajorChangeTargetMax: 3, reviews: [10, 20, 30, 40]},
    overall: {policy: proposal.questionnairePolicy.methodId,
      concernExclusions: ['momentum_regimens', 'wise_budgeting'],
      supportExclusions: ['hormone_balancing', 'wise_budgeting']},
    unresolved: ['knowledge-originals', 'authenticated-v3-revisions', 'assessment-to-stage',
      'individual-concern', 'distinct-concern-aggregation', 'perceived-limitation-combination',
      'overall-support-gap', 'case-adjusted-composition']
  };
}

// Select discussion references only. Never promote a case edit, a conditional
// passage, a medical exception or a free-text answer into a recommendation.
function discussionEvidence(assessment, verified) {
  const byId = new Map(Object.entries(assessment).filter(([id, values]) => {
    const field = Object.hasOwn(fields, id) && fields[id];
    return field && Array.isArray(values) && values.length > 0 &&
      (field.kind === 'checkbox' || values.length === 1) &&
      values.every(x => field.options.includes(x)) && !values.includes('None of these');
  }).map(([id, submitted]) => [id, {id, submitted, status: 'known_context'}]));
  const findings = symptoms.filter(row => byId.get(row.screenId)?.submitted.includes(row.label))
    .map(row => ({driver: section.get(row.section), label: row.label, evidence: [row.screenId]}));
  return Object.fromEntries(manifest.rules.map(({driver, actions}) => {
    const local = new Map([...byId].filter(([id]) => section.get(fields[id].section) === driver));
    const matches = actions.flatMap(action => {
      if (action.status !== contextual || action.ownerDecision) return [];
      const evidence = select(action.when, local, findings.filter(x => x.driver === driver), driver)
        .filter(id => local.has(id));
      return evidence.length ? [{id: action.id, evidence, page: action.source.page,
        source: action.source.sourceDocumentSha256, passage: action.source.textSha256}] : [];
    });
    return [driver, {directions: matches, teaching: teaching[driver].map(n => ({...verified.get(n)}))}];
  }));
}

// Recompute the original inventory tuple for every referenced upload.
// The source reader is private. Never resolve any paths from the manifest.
function verifyTeaching(records, readOriginal) {
  requireSource(Array.isArray(records) && typeof readOriginal === 'function');
  const verified = new Map();
  for (const n of citedRows) {
    const rows = records.filter(record => record.n === n);
    requireSource(rows.length === 1);
    const {id, folder, type, version, created, updated, byte_size, sha256} = rows[0];
    const item = inventory.knowledge[n - 1];
    const ref = sha(JSON.stringify([id, folder, type, version, created, updated, 'upload-bytes', sha256]));
    requireSource(type === 'Upload' && item.basis === 'upload-bytes' && item.ref === ref);
    const bytes = readOriginal(n);
    requireSource(Buffer.isBuffer(bytes) && bytes.length === byte_size && sha(bytes) === sha256);
    verified.set(n, {row: n, sha256});
  }
  return verified;
}

function loadWorkingCalibration({founder, records, readOriginal}) {
  const rules = workingRules();
  requireSource(Buffer.isBuffer(founder) && sha(founder) === rules.sources.founder);
  const verified = verifyTeaching(records, readOriginal);
  requireSource(verified.get(22).sha256 === rules.sources.welcome &&
    verified.get(63).sha256 === rules.sources.matrix && verified.get(130).sha256 === rules.sources.responses);
  requireSource(isDeepStrictEqual(policyEvidence(founder), require('../../config/roadmap-v4-proposal-evidence.json')));
  const math = require('./v4-working-math.cjs').createWorkingMath(founder);
  const calibrationBytes = Buffer.from(JSON.stringify(rules));
  return {
    version, approved: false, calibrationBytes,
    calibrationRef: {version, digest: sha(calibrationBytes)},
    // Input is the normalized assessment from the existing private adapter.
    // Stage observations must be established independently. Never derive a
    // classification from a self-rating, a high score or an isolated symptom.
    async analyze({assessment}, observations = {}) {
      const {healthStage: priorityPattern, totalHealthScore: components} = await prepareV4Scoring(
        {observations, scoringInput: assessment}, input => math.assess(input));
      return {priorityPattern, components, discussion: discussionEvidence(assessment, verified)};
    }
  };
}

module.exports = {workingRules, loadWorkingCalibration};
