'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createHash,randomUUID} = require('node:crypto');
const {readFileSync} = require('node:fs');
const {createFounderRuntime,verifyOriginalBodies} = require('../scripts/backend/v4-founder-runtime.cjs');
const {verifiedContext} = require('../scripts/backend/v4-approved-writing.cjs');
const {knowledge} = require('../config/roadmap-v4-inventory.json');
const {fictionalMember} = require('./fixtures/v4-member.cjs');
const {mapMemberInput} = require('../scripts/backend/v4-member-input.cjs');
const {drivers} = require('../js/vitality-roadmap-b4-coverage.js');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

test('the prior receipt and the new writer fingerprint grant no access to scoring or generation', async t => {
  const network = t.mock.method(globalThis,'fetch', () => assert.fail('unexpected request'));
  const actor = randomUUID();
  for (const file of ['openai-adoption','preview-implementation']) {
    const calibrationBytes = readFileSync(require.resolve('../config/roadmap-v4-' + file + '.json'),'utf8');
    const calls = [];
    const runtime = createFounderRuntime({
      mode:'TEST',verifySession:() => actor,
      pool:{async query(sql) {
        calls.push(sql);
        return {rows:[{actor,calibrationBytes,digest:sha(calibrationBytes)}]};
      }},
      readCalibrationSource: () => assert.fail('source read'),
      readAuthenticatedEvidence: () => assert.fail('archive read')
    });
    assert.deepEqual(Object.keys(runtime),['generate','read','inbox']);
    await assert.rejects(runtime.generate({reportId:randomUUID(),session:'test',
      approved:true,binding:fictionalMember().binding}), /V4_CALIBRATION_UNAVAILABLE/);
    assert.equal(calls.length,1);
    assert.doesNotMatch(calls[0],/member_snapshots|INSERT/);
  }
  assert.equal(network.mock.callCount(),0);
});

test('the original 130 body checks reject truncation and missing bytes for both source kinds', async () => {
  // Exercise the byte reader only. These invented bytes cannot reproduce
  // the pinned source tuple index checked separately by the cited generator.
  const originals = knowledge.map((_,i) => Buffer.from('test upload or HTML ' + i));
  const records = originals.map((body,id) => ({id,version:id+1,sha256:sha(body)})).reverse();
  const uploads = [], documents = [];
  const archive = {kb:{records},readUpload(id,version) {
    assert.equal(version,id+1);
    uploads.push(id);
    return originals[id];
  },readDocument(id) {
    documents.push(id);
    return originals[id];
  }};
  await verifyOriginalBodies(archive);
  assert.equal(uploads.length,107);
  assert.equal(documents.length,23);
  for (const reader of ['readUpload','readDocument']) {
    for (const bytes of [Buffer.from('test'),Buffer.alloc(0),null]) {
      await assert.rejects(verifyOriginalBodies({...archive,[reader]:() => bytes}),/V4_CALIBRATION_UNAVAILABLE/);
    }
  }
  await assert.rejects(verifyOriginalBodies({...archive,kb:{records:records.slice(1)}}),/V4_CALIBRATION_UNAVAILABLE/);
});

test('the B4 writer sends Driver-owned enumerated observations and verifiable direction bytes', () => {
  const {binding,record} = fictionalMember();
  const {scoringInput} = mapMemberInput(record,binding);
  const context = verifiedContext(scoringInput,'Impaired');
  for (const [key,title] of drivers) {
    const section = context.drivers[key];
    assert.equal(section.title,title);
    for (const [field,values] of Object.entries(section.fields)) {
      assert.ok(values.every(value => scoringInput.assessment[field].includes(value)));
    }
    for (const step of section.steps) {
      assert.equal(step.refs[1],sha(step.text));
      assert.ok(step.evidenceRefs.every(id => Object.hasOwn(section.fields,id)));
    }
  }
  assert.doesNotMatch(JSON.stringify(context),/Test response|member_user|contact_id|intake_revision/);
});

test('TEST Auth rejects wrong issuers, stale or anonymous sessions and service keys before access', async t => {
  const {verifyTestSession} = require('../scripts/backend/v4-test-session.cjs');
  const actor = randomUUID();
  const field = 'RVA_R12_PREVIEW_PUBLISHABLE_KEY';
  const original = process.env[field];
  t.after(() => { if (original === undefined) delete process.env[field]; else process.env[field] = original; });
  const iss = 'https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1';
  const payload = {iss,sub:actor,aud:'authenticated',role:'authenticated',exp:Math.ceil(Date.now()/1000)+600};
  const jwt = row => 'test.' + Buffer.from(JSON.stringify(row)).toString('base64url') + '.test';
  const token = jwt(payload);
  const user = {id:actor,aud:'authenticated',role:'authenticated',is_anonymous:false};
  let reply = {ok:true,json:async () => user};
  const network = t.mock.method(globalThis,'fetch',async () => reply);
  process.env[field] = jwt({ref:'ferlxtisjxdvkjkgkqiy',role:'service_role'});
  assert.equal(await verifyTestSession(token),null);
  process.env[field] = 'sb_publishable_test_only';
  for (const change of [{iss:'https://invalid.example'},{exp:0},{role:'service_role'},
    {is_anonymous:true},{aud:'anon'}]) assert.equal(await verifyTestSession(jwt({...payload,...change})),null);
  assert.equal(network.mock.callCount(),0);
  assert.equal(await verifyTestSession(token),actor);
  const [url,options] = network.mock.calls[0].arguments;
  assert.equal(url,iss + '/user');
  assert.equal(options.redirect,'error');
  assert.equal(options.cache,'no-store');
  assert.equal(options.headers.Authorization,'Bearer ' + token);
  user.id = randomUUID();
  assert.equal(await verifyTestSession(token),null);
  reply = {ok:false};
  assert.equal(await verifyTestSession(token),null);
});

test('the TEST runtime binds the exact scoring, source and storage code and masks reader errors', async t => {
  const {runtimeDigest} = require('../scripts/backend/v4-founder-runtime.cjs');
  const {founderSha256} = require('../config/roadmap-v4-review-source.json');
  const fingerprint = runtimeDigest();
  assert.match(fingerprint,/^[a-f0-9]{64}$/);
  const network = t.mock.method(globalThis,'fetch', () => assert.fail('unexpected request'));
  for (const digest of ['0'.repeat(64),fingerprint]) {
    const calibrationBytes = JSON.stringify({version:'isolated-test',approved:true,status:'approved',
      complete:true,scope:'private_founder_review',runtimeDigest:digest});
    const calls = [];
    const runtime = createFounderRuntime({mode:'TEST',verifySession:() => randomUUID(),
      pool:{async query(sql) {
        calls.push('request');
        assert.doesNotMatch(sql,/member_snapshots|INSERT/);
        return {rows:[{calibrationBytes,digest:sha(calibrationBytes)}]};
      }},
      readCalibrationSource: hash => {
        calls.push(hash);
        throw Error('PRIVATE_FILE_NAME');
      },
      readAuthenticatedEvidence: () => assert.fail('early archive read')
    });
    await assert.rejects(runtime.generate({reportId:randomUUID(),session:'test'}),
      digest === fingerprint ? /^Error: V4_CALIBRATION_SOURCE_UNAVAILABLE$/ : /^Error: V4_CALIBRATION_UNAVAILABLE$/);
    assert.deepEqual(calls,digest === fingerprint ? ['request',founderSha256] : ['request']);
  }
  assert.equal(network.mock.callCount(),0);
});

test('the adopted replay binds attribution, retained input and the October review to its exact case', () => {
  const {verifyReplayBinding} = require('../scripts/backend/v4-founder-runtime.cjs');
  const replayCases = [0,1,2].map(n => ({
    reportId:randomUUID(),sourceFingerprint:sha('source'+n),historyDigest:sha('report'+n),
    justynVersions:[1,3],inputDigest:sha('input'+n),octoberReview:n === 1 ? {} : undefined
  }));
  const extended = {caseHistoryDigest:replayCases[1].historyDigest};
  const lock = {replayCasesDigest:sha(JSON.stringify(replayCases.map(r => [
    r.reportId,r.sourceFingerprint,r.historyDigest,r.justynVersions,r.inputDigest,!!r.octoberReview
  ])))};
  verifyReplayBinding(lock,{replayCases,extended});
  for (const change of [{justynVersions:[1]},{inputDigest:sha('stale')},{sourceFingerprint:sha('unrelated')},
    {reportId:randomUUID()},{historyDigest:sha('other history')},{octoberReview:{}}]) {
    const changed = structuredClone(replayCases);
    Object.assign(changed[2],change);
    assert.throws(() => verifyReplayBinding(lock,{replayCases:changed,extended}), /V4_CORRECTIONS_UNRESOLVED/);
  }
  assert.throws(() => verifyReplayBinding(lock,{replayCases,
    extended:{caseHistoryDigest:replayCases[0].historyDigest}}),/V4_CORRECTIONS_UNRESOLVED/);
});

if (process.env.RVA_V4_KB_RECHECK) test('the server rehashes every earlier exact original in the private export',async () => {
  const directory = process.env.RVA_V4_KB_RECHECK;
  const {join} = require('node:path');
  const records = JSON.parse(readFileSync(join(directory,'audit.json')));
  const ids = new Map(records.map(row => [row.id,row]));
  const read = row => readFileSync(join(directory,row.n + '.raw'));
  const evidence = {
    kb:{records},
    readDocument(id) {
      const row = ids.get(id);
      assert.equal(row.type,'Document');
      return read(row);
    },
    readUpload(id,version) {
      const row = ids.get(id);
      assert.equal(row.type,'Upload');
      assert.equal(row.version,version);
      return read(row);
    }
  };
  await verifyOriginalBodies(evidence);
  await assert.rejects(verifyOriginalBodies({...evidence,
    readDocument:id => evidence.readDocument(id).subarray(1)}), /V4_CALIBRATION_UNAVAILABLE/);
});
