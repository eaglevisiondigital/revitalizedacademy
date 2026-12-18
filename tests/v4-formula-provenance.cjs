'use strict';

// Only the 50 existing fictional measurement sheets enter the historical
// B2.1 replay. No Roadmaps are generated. The V4 runtime is OpenAI only.
const test = require('node:test');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const {formulaEvidence} = require('../scripts/backend/v4-formula-provenance.cjs');
const receipt = require('../config/roadmap-v4-proposal-evidence.json');
const {slots, sources} = formulaEvidence();
const keys = receipt.drivers.map(row => row.key);
const bytes = name => readFileSync(resolve(__dirname, '..', name));
const sha = value => createHash('sha256').update(value).digest('hex');
const close = (a,b) => assert.ok(Math.abs(a - b) < 1e-9);

test('13 named positions have separate policy and factual references, preserving conversion gaps', () => {
  const proof = formulaEvidence();
  assert.deepEqual(JSON.parse(JSON.stringify(proof)), proof);
  assert.equal(proof.overallClaim.verified, false);
  assert.equal(sources.questionnaire.adoptionVerified, false);
  assert.equal(sha(bytes(sources.mappedFields.path)), sources.mappedFields.sha256);
  const catalog = require('../config/roadmap-b4/source-map.json');
  for (const field of Object.values(slots).flatMap(row => row.fields)) assert.ok(Object.hasOwn(catalog.fields, field));
  assert.equal(sha(bytes('config/roadmap-v4-review-source.json')), 'cbe30b5d60f06d4ccfa5796351e834bde34784a07793a8e06c3e28303fbe7923');
  assert.equal(sha(bytes('config/roadmap-v4-proposal-evidence.json')), '3b87bd06b7c64c5b5f93af8e2526fb272a5494bd0baf621bcb513aff448f914e');
  assert.deepEqual(Object.keys(slots), [...keys.map((_, i) => 'D' + (i+1)), 'overall']);
  for (const [i, row] of receipt.drivers.entries()) {
    const slot = slots['D' + (i+1)];
    assert.equal(slot.key, row.key);
    assert.equal(slot.source.rubricSha256, row.rubric.sha256);
    assert.equal(slot.source.policySha256, receipt.questionnairePolicy.sha256);
  }
  assert.deepEqual(Object.keys(slots).filter(k => !slots[k].gaps.length), ['D10','D12']);
  assert.equal(slots.D8.formula, '100 - P');
  assert.equal(slots.overall.gaps.length, 11);
  assert.equal(slots.overall.gaps.at(-1), 'weightedMaximumSupportGap');
  assert.equal(slots.overall.formula, '0.75 * H + 0.25 * J');
  assert.equal(slots.overall.source.policySha256, receipt.questionnairePolicy.sha256);
});

test('B2.1 replay verifies 38 complete, 12 held and 23 mismatches against a D1/D2 mean', () => {
  assert.equal(sources.historical.files.length, 2);
  for (const file of sources.historical.files) assert.equal(sha(bytes(file.path)), file.sha256);
  assert.equal(sha(bytes('js/vitality-roadmap-b5-cases.cjs')), '89d7c4fdc80ea7df0d5cb548d1bc104fce7ee98228a8d1befb2bd3b257eb6870');
  assert.equal(sha(bytes('js/vitality-roadmap-b2-scenarios.js')), 'eaa559723c94ce4fd1c0c9e3012aaa15b93187ee4b25a213bb83d65ed1e440cd');
  assert.equal(sha(bytes('js/vitality-roadmap-b21-scenarios.js')), '81f3902b576ea28b25c2c18324de3f13cc707291baa15cb753f2f563765d87e4');
  const scenarios = require('../js/vitality-roadmap-b5-cases.cjs');
  const b21 = require('../js/vitality-roadmap-b21-engine.js');
  assert.deepEqual(require('../js/vitality-roadmap-b2-engine.js').drivers.map(d => d[0]), keys);
  assert.equal(scenarios.length, 50);
  let complete = 0, held = 0, mismatches = 0, uncapped = 0, capped = 0, budgets = 0;
  const examples = {};
  for (const {id, input} of scenarios) {
    const {drivers, overall} = b21.calculate(input);
    if (overall === null) { held++; continue; }
    const health = keys.slice(0,-1).map(k => drivers[k]);
    for (const d of health) {
      const geometric = Math.sqrt((100 - Math.max(d.B.score, d.F)) * d.L.score);
      if (d.caps.length) {
        assert.equal(d, drivers.cellular_hydration);
        close(d.score, Math.min(79, geometric));
        capped++;
      } else { close(d.score, geometric); uncapped++; }
    }
    if (drivers.wise_budgeting.score !== null) {
      close(drivers.wise_budgeting.score, (input.budget.planning + input.budget.preparedness) / 2);
      budgets++;
    }
    // Rebuild H and J independently on all eleven historical health Drivers.
    const total = health.reduce((sum,d) => sum + d.weight, 0);
    const mean = select => health.reduce((sum,d) => sum + d.weight * select(d), 0) / total;
    const max = Math.max(...health.map(d => d.weight));
    const G = Math.max(...health.map(d => d.weight / max * (100 - d.L.score)));
    const H = 100 - (0.75 * Math.max(...health.map(d => d.P)) + 0.25 * mean(d => d.P));
    const J = 0.8 * mean(d => d.L.score) + 0.2 * (100 - G);
    close(overall.G, G);
    close(overall.H, H);
    close(overall.J, J);
    close(overall.raw, H ** 0.55 * J ** 0.45);
    const [D1,D2] = health.map(d => d.score);
    if (Math.abs(overall.raw - (D1 + D2) / 2) > 1e-9) mismatches++;
    if (['all_supported','b21_cognitive'].includes(id)) examples[id] = [D1,D2,overall.displayScore];
    complete++;
  }
  assert.deepEqual([complete,held,mismatches,uncapped,capped,budgets], [38,12,23,416,2,36]);
  assert.deepEqual(examples, {all_supported: [100,100,100], b21_cognitive: [100,100,95]});
});

// Private originals are optional and parsed as data only after pin checks.
if (process.env.RVA_FOUNDER_JS) test('pinned Founder script corroborates both sets of formulas and mapped fields', () => {
  const input = readFileSync(process.env.RVA_FOUNDER_JS);
  assert.deepEqual(require('../scripts/backend/v4-policy-evidence.cjs').policyEvidence(input), receipt);
  const literal = ({offset,length}) => JSON.parse(input.subarray(offset,offset+length));
  const policy = literal(receipt.questionnairePolicy);
  const c = policy.constants;
  assert.deepEqual([c.driverSymptomFreedom,c.driverSupport,c.overallH,c.overallJ], [0.75,0.25,0.75,0.25]);
  assert.deepEqual([c.overallConcernPeak,c.overallConcernMean,c.overallLifestyleMean,c.overallLifestyleWeakest], [0.75,0.25,0.8,0.2]);
  assert.match(policy.constructs.overall, /maximumP.*weightedMeanP.*weightedMeanS.*weightedMaximumSupportGap/);
  for (const [i, {key,rubric}] of receipt.drivers.entries()) {
    const factual = key === 'wise_budgeting' ? sources.factual.budgeting : sources.factual.health;
    assert.equal(literal(rubric).calculation.replaceAll(' ', ''), factual.replaceAll(' ', ''));
    const fields = policy.supportFields[key].map(row => row.field);
    if (policy.domainRatings[key]) fields.push(policy.domainRatings[key]);
    if (key === 'functional_training') fields.push('training_program');
    if (key === 'momentum_regimens') fields.unshift('routine_friction');
    if (key === 'wise_budgeting') fields.push('wellness_budget','unexpected_health_expense');
    assert.deepEqual(slots['D' + (i+1)].fields, fields);
  }
});

if (process.env.RVA_V3_NUMERIC_REVIEW_JS) test('pinned numerical editor confirms canonical review positions', () => {
  const data = readFileSync(process.env.RVA_V3_NUMERIC_REVIEW_JS);
  assert.equal(sha(data), 'f58fabebf0be72f4767a3a861a90348247095d9e0ab2f55f76edff287a9f2a5d');
  const literal = data.toString().split('\n')[2].split('KEYS=')[1].slice(0,-1);
  assert.deepEqual(JSON.parse(literal.replaceAll("'", '"')), ['overall', ...keys]);
});

if (process.env.RVA_SCORING_LAB_JS) test('pinned lab matches all 50 fixture identities and inputs', () => {
  const data = readFileSync(process.env.RVA_SCORING_LAB_JS);
  assert.equal(sha(data), '61fbd4bba66d268af876dee55f176099e44291ff25e129c31e448b878e8bb5ce');
  const text = data.toString();
  const ref = JSON.parse(text.slice(text.indexOf('const data=') + 11, text.indexOf(';if(typeof module')));
  for (const [name, hash] of Object.entries(ref.hashes)) assert.equal(sha(bytes(name)), hash);
  const project = ({id,input}) => [id,input];
  assert.deepEqual(ref.cases.map(project), require('../js/vitality-roadmap-b5-cases.cjs').map(project));
});
