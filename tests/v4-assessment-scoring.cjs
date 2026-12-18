'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {scoreMember} = require('./fixtures/v4-score-member.cjs');
const {fictionalMember} = require('./fixtures/v4-member.cjs');
const {mapMemberInput} = require('../scripts/backend/v4-member-input.cjs');
const {createAssessmentScoring, assessBoundary, reviewIntervals,
  compareRevisions, replayCoverage} = require('../scripts/backend/v4-assessment-scoring.cjs');
const {drivers: keys} = require('../config/roadmap-v4-review-source.json').rubrics;
const {symptoms} = require('../config/roadmap-b4/source-map.json');

const run = ({record, binding}) => assessBoundary(record, binding);
function finding({record: {roadmap}}, id) {
  const q = symptoms.find(row => row.id === id);
  roadmap[q.screenId] = [q.label];
  roadmap[q.frequency] = ['Often'];
  roadmap[q.disruption] = ['Moderate'];
  roadmap[q.duration] = ['2–3 months'];
}

test('private scoring rejects substituted source bytes even when the boundary diagnostic can run', () => {
  assert.throws(() => createAssessmentScoring(readFileSync(__filename)), /V4_REVIEW_SOURCE_HASH_MISMATCH/);
});

for (const supported of [true, false]) {
  test('147 assessment and 209 intake keys calculate 12 Driver endpoints and overall, supported=' + supported, async t => {
    const member = scoreMember(supported);
    const before = structuredClone(member);
    const {scoringInput} = mapMemberInput(member.record, member.binding);
    assert.equal(Object.keys(scoringInput.assessment).length, 147);
    assert.equal(Object.keys(scoringInput.intake).length, 209);
    const {healthStage, totalHealthScore: scores} = await run(member);
    assert.deepEqual(member, before);
    assert.equal(healthStage, null);
    assert.equal(scores.mode, 'endpoint_diagnostic_only');
    assert.equal(scores.releaseEligible, false);
    assert.equal(scores.calculatedDriverCount, 12);
    assert.equal(scores.overallCalculated, true);
    const {drivers, overall} = scores;
    assert.deepEqual(Object.keys(drivers), keys);
    // All applicable screens are explicitly negative. The lower endpoint
    // uses Never (0) with a maximal training program. Hormone has no S.
    // Momentum also has maximal routine friction and budget has both zeros.
    const expected = supported ? Array(12).fill(100) : [75,75,75,75,100,75,75,100,75,0,75,0];
    for (const [index, key] of keys.entries()) {
      assert.equal(drivers[key].value, expected[index], key);
      assert.deepEqual(drivers[key].missingInputs, []);
      assert.ok(drivers[key].evidenceRefs.every(id => Object.hasOwn(scoringInput.assessment, id)));
      assert.ok(drivers[key].calibrationRefs.length > 0);
    }
    // Ten support weights sum to 13. The only non-zero lower support
    // is Functional Training, weight 1.2. Peak weighted deficit is 100.
    assert.equal(overall.H, 100);
    assert.equal(overall.weightedMaximumSupportGap, supported ? 0 : 100);
    assert.ok(Math.abs(overall.J - (supported ? 100 : 96 / 13)) < 1e-12);
    assert.equal(overall.value, supported ? 100 : 75 + 24 / 13);
    assert.deepEqual(overall.missingInputs, []);
    assert.ok(!overall.evidenceRefs.includes('routine_friction'));
    assert.ok(!overall.evidenceRefs.includes('wellness_budget'));
    assert.ok(!overall.evidenceRefs.includes('unexpected_health_expense'));
    assert.doesNotMatch(JSON.stringify(scores), /Test response|00000000-|self_perceived_spectrum/);
    t.diagnostic(JSON.stringify({D1toD12: keys.map(k => drivers[k].value), H: overall.H, J: overall.J,
      G: overall.weightedMaximumSupportGap, overall: overall.value}));
  });
}

test('separate budget and routine concern cannot depress baseline health, global interference can', async () => {
  const {record: lower} = scoreMember(false);
  const member = scoreMember();
  for (const key of ['wellness_budget', 'unexpected_health_expense', 'routine_friction']) {
    member.record.roadmap[key] = lower.roadmap[key];
  }
  const first = (await run(member)).totalHealthScore;
  assert.equal(first.drivers.wise_budgeting.value, 0);
  assert.equal(first.drivers.momentum_regimens.value, 25);
  assert.equal(first.overall.value, 100);
  member.record.roadmap.health_interference = ['My health controls much of my life'];
  const changed = (await run(member)).totalHealthScore;
  assert.equal(changed.overall.H, 0);
  assert.equal(changed.overall.value, 25);
});

test('a mixed endpoint questionnaire uses the correct weight, leaving unrelated slots independent', async () => {
  const member = scoreMember();
  const {roadmap} = member.record;
  const lower = scoreMember(false).record.roadmap;
  for (const key of Object.keys(roadmap)) if (key.startsWith('eating_')) roadmap[key] = lower[key];
  roadmap.routine_friction = lower.routine_friction;
  roadmap.wellness_budget = lower.wellness_budget;
  const {totalHealthScore: scores} = await run(member);
  assert.deepEqual(keys.map(k => scores.drivers[k].value), [100,100,100,75,100,100,100,100,100,25,100,50]);
  // Diet is the only support deficit. Its 1.3 of 13 gives mean support 90.
  assert.ok(Math.abs(scores.overall.weightedMaximumSupportGap - 1300 / 14) < 1e-12);
  assert.ok(Math.abs(scores.overall.value - (75 + (72 + 10 / 7) / 4)) < 1e-12);
  roadmap.routine_friction = ["I'm somewhat consistent"];
  const held = (await run(member)).totalHealthScore;
  assert.equal(held.drivers.momentum_regimens.value, null);
  assert.equal(held.calculatedDriverCount, 11);
  assert.equal(held.overall.value, scores.overall.value);
});

test('weighted maximum uses Justyn’s corrected 1.1 Momentum vs 1.4 highest weight', async () => {
  const member = scoreMember();
  member.record.roadmap.daily_habit_consistency = ['Never'];
  const {totalHealthScore: {overall}} = await run(member);
  assert.equal(overall.weightedMaximumSupportGap, 1.1 / 1.4 * 100);
  assert.ok(overall.value < 100);
  assert.ok(Math.abs(overall.J - (0.8 * 1190 / 13 + 0.2 * (100 - 1100 / 14))) < 1e-12);
});

test('no zero for an unresolved symptom or unknown support, and neither a saved number nor a rating substitutes', async () => {
  const member = scoreMember();
  member.record.starting_score = 100;
  member.record.answers.rating1 = '10';
  member.record.roadmap.water_intake_consistency = ["I don't know"];
  const held = (await run(member)).totalHealthScore;
  assert.equal(held.calculatedDriverCount, 11);
  assert.equal(held.overallCalculated, false);
  assert.equal(held.drivers.cellular_hydration.value, null);
  assert.equal(held.overall.value, null);
  assert.equal(held.overall.weightedMaximumSupportGap, null);
  assert.ok(held.overall.missingInputs.includes('cellular_hydration.water_intake_consistency'));
  assert.ok(held.overall.missingInputs.includes('weightedMaximumSupportGap'));
  const {totalHealthScore: findings} = await run(fictionalMember());
  assert.equal(findings.overall.value, null);
  assert.ok(findings.overall.unsettled.includes('cellular_hydration.individual-concern'));
  member.record.revision++;
  assert.throws(() => run(member), /V4_MEMBER_BINDING_MISMATCH/);
});

test('intake keys refer to the unchanged main, regular, occasional and digestive questions', () => {
  const source = readFileSync(require.resolve('../member/intake/questions.js'), 'utf8');
  const fields = JSON.parse(source.split('window.MK4 = ')[1].trim().slice(0,-1))['Part 2 - Health Diagnostic'];
  assert.deepEqual([2,3,15,16,75,97].map(i => fields[i - 1]), [
    'What is the main health concern you want help with right now?',
    'What symptoms are bothering you the most?',
    'What symptoms do you experience regularly?',
    'Are there symptoms you experience occasionally that you think may be connected?',
    'Do you experience bloating, reflux, nausea, abdominal discomfort, gas, constipation, diarrhea, or irregular bowel movements?',
    'Do you feel predictable bloating or heaviness in your gut?'
  ]);
});

test('Dysregulated needs a documented gut finding corroborated by direct intake answers', async () => {
  const member = scoreMember();
  finding(member, 'living_diet_bloating_soon_after_meals');
  member.record.observations = {gutInvolvement:true, bloating:true};
  assert.equal((await run(member)).healthStage, null);
  member.record.answers.health75 = 'Yes';
  assert.equal((await run(member)).healthStage, null);
  member.record.answers.health97 = 'yes';
  const result = await run(member);
  assert.equal(result.healthStage.stage, 'Dysregulated');
  assert.equal(result.totalHealthScore.overall.value, null);
  member.record.answers.health97 = 'No, yes many years ago';
  assert.equal((await run(member)).healthStage, null);
  finding(member, 'colon_constipation');
  assert.equal((await run(member)).healthStage.stage, 'Dysregulated');
  member.record.roadmap.self_harm_safety_flag = ['Yes'];
  assert.equal((await run(member)).healthStage, null);
  member.record.roadmap.self_harm_safety_flag = ['No'];
  member.record.roadmap.urgent_safety_flag = ['Yes'];
  assert.equal((await run(member)).healthStage, null);
});

test('only corroborated cognitive-only reports match Impaired, never self label, mixed findings or prose', async () => {
  const member = scoreMember();
  const {roadmap, answers} = member.record;
  roadmap.self_perceived_spectrum = ['Dysregulated'];
  finding(member, 'electrobiology_brain_fog');
  assert.equal((await run(member)).healthStage, null);
  roadmap.most_concerning_symptoms = ['Brain fog'];
  answers.health15 = answers.health3 = answers.health2 = 'Brain fog';
  assert.equal((await run(member)).healthStage.stage, 'Impaired');
  answers.health15 = 'Brain fog and something else';
  assert.equal((await run(member)).healthStage, null);
  answers.health15 = 'Brain fog';
  finding(member, 'hydration_dry_mouth');
  assert.equal((await run(member)).healthStage, null);
});

// Small canonical chain for integrity and precedence. These are corrections
// to a fictional report only. No scores or scoring functions come from it.
function history(id = 'fixture') {
  const version = 'rva-v3-stage2-canonical-20261106-v1';
  const document = {version,roadmap:{summary:'Fictional',drivers:Object.fromEntries(keys.map(k =>
    [k,{sections:{whatYourAnswersSuggest:'A',whyThisMatters:'B',recommendedNextSteps:['C']}}]))}};
  const original = {scoreModel:{assessmentCandidate:{drivers: Object.fromEntries(keys.map(k => [k, {}]))}}};
  const hashes = ['a','b','c'].map(x => x.repeat(64));
  const revisions = hashes.map((hash,i) => ({
    parentDocumentHash: hashes[i-1] ?? null,
    saved: {report_id:id,version:i+1,source_fingerprint:'d'.repeat(64),
      canonical_binding:{base_document_hash:'f'.repeat(64),base_version_id:'fixed',document_hash:hash},
      document:{version,assessment_founder_candidate:{
        version:'rva-b4-assessment-attachment-20261117-v1',sourceBinding:{
          reportId:id,retainedFingerprint:'d'.repeat(64)},original,
        working:{document,scoreProposals:i === 0 ? [] : [{key:'wise_budgeting',value:i === 1 ? 100 : 0,
          reason:'Fictional adjustment',citations:['Fictional citation']}]}
      }}
    }
  }));
  return {expectedTextFields:37,original:{version:1,documentHash:hashes[0]},
    latest:{version:3,documentHash:hashes[2]},revisions};
}

test('every attributed proposal is checked, later corrections govern, no case value or reason leaks', async () => {
  const {totalHealthScore} = await run(scoreMember(false));
  const chain = history();
  const replay = compareRevisions(chain, [2,3], null, totalHealthScore);
  assert.deepEqual(replay.events.map(x => x.result), ['below','match']);
  assert.equal(replay.outcomes.wise_budgeting, 'match');
  assert.equal(replay.outcomes.overall, 'no-numeric-target');
  assert.equal(replay.complete, false, 'A diagnostic cannot complete calibration');
  assert.doesNotMatch(JSON.stringify(replay), /Fictional|100|fixture/);
  assert.equal(compareRevisions(chain, [2], null, totalHealthScore).outcomes.wise_budgeting, 'below');
  assert.throws(() => compareRevisions(chain, [2,4], null, totalHealthScore), /V4_CORRECTIONS_UNRESOLVED/);
  assert.throws(() => compareRevisions(chain, [2,2], null, totalHealthScore), /V4_CORRECTIONS_UNRESOLVED/);
  chain.revisions[2].parentDocumentHash = 'f'.repeat(64);
  assert.throws(() => compareRevisions(chain, [2], null, totalHealthScore), /V4_REVISION_INTEGRITY/);
  assert.throws(() => reviewIntervals({pdf:Buffer.from('wrong'),text:Buffer.from('wrong')}),
    /V4_CORRECTIONS_UNRESOLVED/);
});

test('evidence-only edits preserve attribution and withdrawals retire the numeric comparison', async () => {
  const {totalHealthScore: scores} = await run(scoreMember());
  const chain = history();
  const latest = chain.revisions[2].saved.document.assessment_founder_candidate.working;
  latest.scoreProposals[0].value = 100;
  latest.scoreProposals[0].reason = 'Updated explanation';
  const attribution = compareRevisions(chain, [3], null, scores);
  assert.deepEqual(attribution.events.map(x => x.result), ['evidence-only']);
  assert.equal(attribution.outcomes.wise_budgeting, 'no-numeric-target');
  assert.equal(compareRevisions(chain, [2,3], null, scores).outcomes.wise_budgeting, 'match');
  latest.scoreProposals = [];
  const withdrawn = compareRevisions(chain, [2,3], null, scores);
  assert.deepEqual(withdrawn.events.map(x => x.result), ['match','withdrawn']);
  assert.equal(withdrawn.outcomes.wise_budgeting, 'no-numeric-target');
});

test('numeric coverage requires a comparison in each slot across cases, and every active comparison must match', async () => {
  const {totalHealthScore: scores} = await run(scoreMember());
  const chains = ['first','second','third'].map(history);
  const proposals = chains.map(chain => chain.revisions[2].saved.document.assessment_founder_candidate.working);
  const replay = () => replayCoverage(chains.map(chain => compareRevisions(chain, [3], null, scores)));
  const proposal = key => ({key, value:100, reason:'Fictional review', citations:['Test']});
  for (const row of proposals) row.scoreProposals = [];
  const none = replay();
  assert.equal(none.complete, false);
  assert.equal(none.numericChecksPassed, false);
  assert.deepEqual(none.withoutNumericTarget, [...keys,'overall']);
  // The previous version's unowned value for Wise Budgeting is 100.
  // Make it distinct so the final edit is an actual numerical correction.
  for (const row of chains) row.revisions[1].saved.document.assessment_founder_candidate.working.scoreProposals[0].value = 25;
  for (const [i,key] of keys.entries()) proposals[i % 3].scoreProposals.push(proposal(key));
  const drivers = replay();
  assert.deepEqual(drivers.withoutNumericTarget, ['overall']);
  assert.equal(drivers.numericChecksPassed, false);
  proposals[2].scoreProposals.push(proposal('overall'));
  const covered = replay();
  assert.deepEqual(covered.withoutNumericTarget, []);
  assert.equal(covered.numericChecksPassed, true);
  assert.equal(covered.complete, false, 'Endpoint diagnostics cannot pass private calibration');
  proposals[0].scoreProposals.push({...proposal('overall'), value:99});
  const conflict = replay();
  assert.deepEqual(conflict.mismatches, ['overall']);
  assert.equal(conflict.numericChecksPassed, false);
  assert.throws(() => replayCoverage([]), /V4_CORRECTIONS_UNRESOLVED/);
  const uncertain = scoreMember();
  uncertain.record.roadmap.water_intake_consistency = ["I don't know"];
  const {totalHealthScore: incomplete} = await run(uncertain);
  const held = replayCoverage(chains.map(chain => compareRevisions(chain, [3], null, incomplete)));
  assert.deepEqual(held.unscored, ['cellular_hydration','overall']);
  assert.equal(held.numericChecksPassed, false);
  assert.equal(held.complete, false);
});

if (process.env.RVA_V4_REV2_PDF && process.env.RVA_V4_REV2_TEXT) {
  test('verified Rev 2 has 12 ranges, separate consultation context and no automatic reinstatement', async () => {
    const original = {pdf:readFileSync(process.env.RVA_V4_REV2_PDF),text:readFileSync(process.env.RVA_V4_REV2_TEXT)};
    const ranges = reviewIntervals(original);
    assert.deepEqual(Object.keys(ranges), keys);
    for (const {assessment:[low,high]} of Object.values(ranges)) assert.ok(0 <= low && low < high && high <= 100);
    const d2 = ranges.systemic_detoxification;
    assert.ok(d2.consultation[1] < d2.assessment[0]);
    const {totalHealthScore: scores} = await run(scoreMember());
    const chain = history();
    chain.revisions[2].saved.document.assessment_founder_candidate.working.scoreProposals = [];
    const retired = compareRevisions(chain, [2,3], original, scores);
    assert.deepEqual(Object.keys(retired.original), keys);
    assert.equal(retired.outcomes.wise_budgeting, 'no-numeric-target');
    assert.equal(retired.outcomes.overall, 'no-numeric-target');
    original.text[0] ^= 1;
    assert.throws(() => reviewIntervals(original), /V4_CORRECTIONS_UNRESOLVED/);
  });
}

if (process.env.RVA_FOUNDER_JS) {
  test('pinned private policy and assessed endpoint numbers agree, stage override is rejected', async () => {
    const scorer = createAssessmentScoring(readFileSync(process.env.RVA_FOUNDER_JS));
    for (const supported of [true, false]) {
      const member = scoreMember(supported);
      const {totalHealthScore: expected} = await run(member);
      const {totalHealthScore: scored} = await scorer.assessRecord(member.record, member.binding);
      assert.equal(scored.calculatedDriverCount, 12);
      assert.equal(scored.overallCalculated, true);
      assert.deepEqual(keys.map(k => scored.drivers[k].value), keys.map(k => expected.drivers[k].value));
      assert.equal(scored.overall.value, expected.overall.value);
      const {scoringInput} = mapMemberInput(member.record, member.binding);
      await assert.rejects(scorer.score(scoringInput, {stage:'Impaired'}), /V4_STAGE_UNRESOLVED/);
      await assert.rejects(scorer.checkCorrections([], []), /V4_CORRECTIONS_UNRESOLVED/);
    }
  });
}
