'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {createHash} = require('node:crypto');
const {createCitedFounderGenerator, createCitedFounderRead} = require('../scripts/backend/v4-cited-draft.cjs');
const {fictionalMember} = require('./fixtures/v4-member.cjs');
const {fictionalDraft, fictionalRuntime, fictionalSource, fictionalCalibrationBytes} = require('./fixtures/v4-cited-draft.cjs');
const {rubrics: {drivers}} = require('../config/roadmap-v4-review-source.json');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const slots = ['overall', ...drivers];
const slot = (scores, key) => key === 'overall' ? scores.overall : scores.drivers[key];

function fixture() {
  const {binding, record} = fictionalMember();
  const runtime = fictionalRuntime();
  const events = [];
  const services = {
    syntheticPreview: true,
    readApprovedRuntime: () => { events.push('registry'); return runtime; },
    readCalibrationSource: ref => { events.push('source'); return fictionalSource(ref); },
    readBoundInput: () => { events.push('input'); return record; }
  };
  return {
    events, runtime, services,
    lock(edit) {
      const data = JSON.parse(runtime.calibrationBytes);
      edit(data);
      runtime.calibrationBytes = Buffer.from(JSON.stringify(data));
    },
    generate() {
      const calibrationRef = {version: runtime.version, digest: sha(runtime.calibrationBytes)};
      return createCitedFounderGenerator(services)({binding, calibrationRef});
    }
  };
}

test('the exact PR #392 incomplete manifest cannot authorize a questionnaire read or score', async () => {
  const {events, generate, runtime} = fixture();
  runtime.calibrationBytes = readFileSync(require.resolve('../config/roadmap-v4-recovery.json'));
  runtime.version = JSON.parse(runtime.calibrationBytes).version;
  await assert.rejects(generate(), /V4_CALIBRATION_UNAVAILABLE/);
  assert.deepEqual(events, ['registry']);
});

test('every calibration slot must resolve to verified source bytes before accessing a member', async () => {
  for (const key of slots) {
    const f = fixture();
    f.lock(lock => { delete lock.scoreSources[key]; });
    await assert.rejects(f.generate(), /V4_CALIBRATION_UNAVAILABLE/);
    assert.deepEqual(f.events, ['registry']);
  }
  for (const mutate of [
    f => { f.services.readApprovedRuntime = () => null; },
    f => { f.runtime.approved = false; },
    f => f.lock(lock => { delete lock.approved; }),
    f => f.lock(lock => { lock.unresolved = ['missing']; }),
    f => f.lock(lock => { lock.scoreSources.overall = []; }),
    f => f.lock(lock => { lock.scoreSources.overall = ['uncited']; }),
    f => f.lock(lock => { lock.scoreSources.overall.push(lock.scoreSources.overall[0]); }),
    f => { f.services.readCalibrationSource = () => null; },
    f => { f.services.readCalibrationSource = () => Buffer.from('different'); },
    f => { f.services.readCalibrationSource = ref => ref; }
  ]) {
    const f = fixture();
    mutate(f);
    await assert.rejects(f.generate(), /V4_CALIBRATION_(SOURCE_)?UNAVAILABLE/);
    assert.ok(!f.events.includes('input'));
  }
});

test('uncited or cross-slot scores cannot reach composition, including overall', async () => {
  for (const key of slots) {
    for (const mutate of [
      row => { delete row.calibrationRefs; },
      row => { row.calibrationRefs = []; },
      row => { delete row.calibrationRefs[0]; },
      row => { row.calibrationRefs[0] = '0'.repeat(64); },
      row => { row.calibrationRefs.push(row.calibrationRefs[0]); },
      (_, f) => f.lock(lock => { lock.scoreSources[key].pop(); })
    ]) {
      const f = fixture();
      const scores = f.runtime.score();
      mutate(slot(scores, key), f);
      f.runtime.score = () => scores;
      f.runtime.compose = () => assert.fail('uncited score');
      await assert.rejects(f.generate(), /V4_SCORE_SOURCE_UNBOUND/);
    }
  }
});

test('unmatched or conflicting signals do not create a report with a blank stage', async () => {
  for (const signals of [{}, {mostlyBrainSymptoms: true, issuesLimitedToBrain: true,
    gutInvolvement: true, digestiveIssues: true}]) {
    const f = fixture();
    f.runtime.deriveStageSignals = () => signals;
    f.runtime.score = () => assert.fail('unresolved stage');
    await assert.rejects(f.generate(), /V4_STAGE_UNRESOLVED/);
  }
});

test('synthetic review keeps all 13 score citations intact and strips unapproved payload fields', async () => {
  const changed = fixture();
  const {record} = fictionalMember();
  record.answers.health4 = 'Other synthetic input';
  changed.services.readBoundInput = () => record;
  await assert.rejects(changed.generate(), /V4_SYNTHETIC_FIXTURE_ONLY/);
  const f = fixture();
  const scores = f.runtime.score();
  const copy = f.runtime.compose();
  scores.drivers[drivers[0]].debug = 'CANARY';
  copy.roadmap.drivers[drivers[0]].sections.plan = 'CANARY';
  copy.roadmap.drivers[drivers[1]].raw = 'CANARY';
  f.runtime.score = () => scores;
  f.runtime.compose = () => copy;
  const saved = await f.generate();
  assert.deepEqual(saved, await fictionalDraft());
  assert.deepEqual(f.events, ['registry','source','source','source','source','input']);
  const doc = JSON.parse(saved.documentBytes);
  assert.equal(sha(saved.documentBytes), saved.documentHash);
  assert.equal(sha(saved.planBytes), doc.planDigest);
  assert.equal(doc.calibrationRef.digest, sha(fictionalCalibrationBytes()));
  assert.deepEqual(doc.review, {state: 'unreviewed', clientVisible: false, delivery: 'held', email: 'held', export: 'held'});
  assert.doesNotMatch(saved.documentBytes, /CANARY|Test response|Practice and adjust/);
  for (const key of slots) {
    assert.equal(slot(doc.scores, key).value, slot(scores, key).value);
    for (const ref of slot(doc.scores, key).calibrationRefs) assert.equal(sha(fictionalSource(ref)), ref);
  }
});

async function readFixture(edit = () => {}) {
  const saved = await fictionalDraft();
  const doc = JSON.parse(saved.documentBytes);
  edit(doc);
  saved.documentBytes = JSON.stringify(doc);
  const target = {reportId: '00000000-0000-4000-8000-000000000013', revision: 1, documentHash: sha(saved.documentBytes)};
  const proof = {
    ...target, actor: '00000000-0000-4000-8000-000000000014', grantId: '00000000-0000-4000-8000-000000000015',
    sourceDigest: doc.sourceDigest, calibrationDigest: doc.calibrationRef.digest, scope: 'v4-draft', audience: 'founder'
  };
  const services = {
    authorizeFounder: () => proof,
    readCalibrationBytes: hash => { assert.equal(hash, proof.calibrationDigest); return fictionalCalibrationBytes(); },
    readPrivateV4: () => ({...saved, ...target})
  };
  return {services, proof, read: () => createCitedFounderRead(services)({...target, session: 'synthetic'})};
}

test('read rejects incomplete or uncited snapshots even when the authorized hash matches', async () => {
  for (const edit of [
    doc => { doc.healthStage = null; },
    doc => { doc.healthStage.context = ' '; },
    doc => { doc.roadmap.summary = ''; },
    doc => { doc.roadmap.drivers[drivers[0]].sections.recommendedNextSteps = []; },
    doc => { doc.presentation.strengths[0].evidenceRefs = ['unregistered']; },
    doc => { delete doc.scores.overall.calibrationRefs; },
    doc => { doc.scores.drivers[drivers[1]].calibrationRefs[0] = 'a'.repeat(64); }
  ]) {
    const f = await readFixture(edit);
    await assert.rejects(f.read(), /V4_(STAGE_UNRESOLVED|INCOMPLETE|SCORE_SOURCE_UNBOUND)/);
  }
  const f = await readFixture();
  f.services.readCalibrationBytes = () => Buffer.from('{}');
  await assert.rejects(f.read(), /V4_CALIBRATION_UNAVAILABLE/);
});

test('only the authenticated Founder grant can load calibration and it must survive the private reads', async () => {
  const allowed = await readFixture();
  const result = await allowed.read();
  assert.equal(result.document.scores.calculatedDriverCount, 12);
  assert.equal(result.coachingPlan.reviews.length, 4);
  const revoked = await readFixture();
  revoked.services.readCalibrationBytes = () => {
    revoked.proof.audience = 'client';
    return fictionalCalibrationBytes();
  };
  await assert.rejects(revoked.read(), /V4_FOUNDER_DENIED/);
  const denied = await readFixture();
  denied.proof.audience = 'client';
  denied.services.readCalibrationBytes = () => assert.fail('foreign read');
  await assert.rejects(denied.read(), /V4_FOUNDER_DENIED/);
});

test('the member path rejects the preview and requires the authenticated cohort before reading input', async () => {
  const f = fixture();
  delete f.services.syntheticPreview;
  await assert.rejects(f.generate(), /V4_CALIBRATION_UNAVAILABLE/);
  f.lock(data => { delete data.synthetic; });
  for (const source of [undefined, () => ({histories: []}), () => { throw Error('PRIVATE'); }]) {
    f.services.readAuthenticatedEvidence = source;
    await assert.rejects(f.generate(), /^Error: V4_CALIBRATION_EVIDENCE_UNAVAILABLE$/);
  }
  f.services.syntheticPreview = true;
  await assert.rejects(f.generate(), /V4_CALIBRATION_UNAVAILABLE/);
  assert.deepEqual(f.events, Array(5).fill('registry'));
});
