'use strict';

// TEST-only PostgreSQL contract, @electric-sql/pglite@0.6.3 on NODE_PATH.
// The writer is intercepted. The B2.1 arithmetic is the historical test
// fixture. This checks persistence and authorization, never calibration.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID,createHash} = require('node:crypto');
const {setup} = require('./fixtures/v4-private-store.cjs');
const {createFounderRuntime} = require('../scripts/backend/v4-founder-runtime.cjs');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

test('authorized TEST snapshot is atomic, content-bound, single-use, private and always held', async t => {
  const {db,actors,options,store,target,document,output,register,f} = await setup(t);
  const runtime = createFounderRuntime(options);
  assert.throws(() => createFounderRuntime({...options,mode:'production'}), /V4_FOUNDER_DENIED/);
  for (const session of ['reader','staff','missing']) {
    await assert.rejects(runtime.generate({...target,session}),/V4_FOUNDER_DENIED/);
  }
  await assert.rejects(runtime.generate(target),/V4_CALIBRATION_UNAVAILABLE/);
  assert.equal(f.calls.length,1);
  const expected = await store.request(target);
  const save = (overrides = {}) => store.save(target,expected,{...output,...overrides});
  const count = async () => (await db.query('SELECT count(*)::int AS n FROM rva_v4_test.drafts')).rows[0].n;
  await assert.rejects(save({planBytes:'{}'}),/V4_PRIVATE_STORE_UNAVAILABLE/);
  await assert.rejects(save({documentHash:'0'.repeat(64)}),/V4_PRIVATE_STORE_UNAVAILABLE/);
  for (const change of [{review:{...document.review,clientVisible:true}},{generation:{provider:'other'}}]) {
    const documentBytes = JSON.stringify({...document,...change});
    await assert.rejects(save({documentBytes,documentHash:sha(documentBytes)}),/V4_PRIVATE_STORE_UNAVAILABLE/);
  }
  await db.exec('UPDATE rva_v4_test.member_snapshots SET active=false');
  await assert.rejects(save(),/V4_FOUNDER_DENIED/);
  assert.equal(await count(),0);
  await db.exec('UPDATE rva_v4_test.member_snapshots SET active=true');
  const loaded = await save();
  assert.equal(await count(),1);
  await assert.rejects(save(),/V4_FOUNDER_DENIED/);
  const key = {...loaded,session:'reader'};
  const {document:saved,coachingPlan} = await runtime.read(key);
  assert.deepEqual(saved,document);
  assert.deepEqual(coachingPlan,JSON.parse(output.planBytes));
  assert.equal(saved.review.clientVisible,false);
  assert.equal(saved.scores.calculatedDriverCount,12);
  assert.equal(saved.scores.overallCalculated,true);
  for (const change of [{session:'staff'},{revision:2},{reportId:randomUUID()},{documentHash:'0'.repeat(64)}]) {
    await assert.rejects(runtime.read({...key,...change}), /V4_FOUNDER_DENIED/);
  }
  const changed = [actors.reader,actors.reader,actors.author];
  const switched = createFounderRuntime({...options,verifySession:() => changed.shift()});
  await assert.rejects(switched.read(key), /V4_FOUNDER_DENIED/);
  await db.query('UPDATE rva_v4_test.grants SET expires_at=now() WHERE actor=$1',[actors.reader]);
  await assert.rejects(runtime.read(key),/V4_FOUNDER_DENIED/);
  await register(2,false);
  await assert.rejects(runtime.read({...key,session:'author'}),/V4_FOUNDER_DENIED/);
  await db.exec('CREATE ROLE authenticated; SET ROLE authenticated');
  await assert.rejects(db.query('SELECT * FROM rva_v4_test.drafts'), /permission denied/);
});
