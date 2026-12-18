'use strict';

// Offline read of the pinned, static Founder review script. Never evaluate it.
// Record exact byte ranges for the proposed rubric of each Driver and the
// separate questionnaire policy. Do not load member data or calculate scores.
const {readFileSync} = require('node:fs');
const {createHash} = require('node:crypto');
const {isDeepStrictEqual} = require('node:util');
const {verifyReviewSource} = require('./v4-review-source.cjs');
const original = require('../../config/roadmap-v4-review-source.json');
const supplement = require('../../config/roadmap-narrative/founder-direction-v2.json');
const {fields} = require('../../config/roadmap-b4/source-map.json');
const {weights} = require('../../js/vitality-roadmap-b21-engine.js');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const check = ok => { if (!ok) throw Error('V4_POLICY_EVIDENCE_MISMATCH'); };

function policyEvidence(bytes) {
  check(Buffer.isBuffer(bytes));
  const receipt = verifyReviewSource(bytes);
  check(isDeepStrictEqual(receipt, original));
  const lines = bytes.toString('utf8').split('\n');
  function literal({line, sha256}) {
    const raw = lines[line - 1].trim();
    const json = raw.slice(raw.indexOf('=') + 1, -1);
    check(sha(json) === sha256);
    return JSON.parse(json);
  }
  // Report offsets only for exact, unique matches in the verified file.
  function locate(data) {
    const fragment = Buffer.from(JSON.stringify(data));
    const offset = bytes.indexOf(fragment);
    check(offset >= 0 && bytes.lastIndexOf(fragment) === offset);
    return {offset, length: fragment.length, sha256: sha(fragment)};
  }
  const policy = literal(receipt.policy);
  const cited = new Set();
  const drivers = literal(receipt.rubrics).map(row => {
    const key = row.key;
    const directions = supplement.rules.find(rule => rule.driver === key).actions;
    check(row.overallWeight === policy.driverWeights[key] && row.overallWeight === weights[key]);
    const [november, mk10, ...notes] = row.sourceReferences;
    check(november.sourceId === 'NOV3-RESPONSES' && november.applicationStatus === 'LOCAL_CANDIDATE_ONLY');
    check(mk10.sourceId === 'MK10' && mk10.locator === key);
    for (const ref of notes) {
      const action = directions.find(item => 'COACH-' + item.id === ref.id);
      check(action && !cited.has(action.id) && action.source.sourceDriver === key &&
        action.source.sourceDocumentSha256 === ref.sourceHash && action.source.page === ref.page &&
        action.source.textSha256 === sha(action.text) && action.status === ref.approval);
      cited.add(action.id);
    }
    check(row.habits.every(h => h.currentAssessmentField === Object.hasOwn(fields, h.field)));
    const support = policy.supportFields[key].map(item => item.field);
    check(support.every(name => Object.hasOwn(fields, name)));
    return {
      key, rubric: locate(row), november: november.locator, supplementRefs: notes.length,
      currentHabitFields: row.habits.filter(h => h.currentAssessmentField).length,
      outsideCatalog: row.habits.filter(h => !h.currentAssessmentField).map(h => h.field),
      supportFields: support.length
    };
  });
  const uncited = supplement.rules.flatMap(rule => rule.actions)
    .filter(action => !cited.has(action.id))
    .map(({id, ownerDecision, status, source}) => ({id, ownerDecision, status, manifestPage: source.page}));
  return {
    founderSha256: receipt.founderSha256, rubricStatus: receipt.rubrics.status, drivers,
    questionnairePolicy: {...locate(policy), methodId: policy.methodId, status: policy.status},
    supplementRefs: cited.size, uncited, adoptionVerified: false
  };
}

module.exports = {policyEvidence};
if (require.main === module) {
  try {
    check(process.argv.length === 3);
    console.log(JSON.stringify(policyEvidence(readFileSync(process.argv[2])), null, 2));
  } catch {
    console.error('V4 policy evidence did not match the pinned sources.');
    process.exitCode = 1;
  }
}
