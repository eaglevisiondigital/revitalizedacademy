'use strict';

// Local PGlite 0.6.3 only. Exercise the real profile and questionnaire SQL
// with a fictional active member and the existing disposable MK4 fixture.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {createHash} = require('node:crypto');
const memberProfileFixture = require('./member-profile-score-db.cjs');
const {enrolledMember} = require('./fixtures/v4-enrolled.cjs');
const {createRoadmapLookup, createSnapshotReader} = require('../scripts/backend/v4-roadmap-lookup.cjs');
const {createFounderStore} = require('../scripts/backend/v4-founder-store.cjs');
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

test('enrolled revision 36 resolves independently of an issued report or legacy workflow', async t => {
  const fixture = await memberProfileFixture();
  const {db, health, id} = fixture;
  t.after(() => db.close());
  const identity = await enrolledMember(fixture);
  const binding = {...identity, source: null, revision: 8, roadmap_revision: 36};
  const lookup = createRoadmapLookup({readMemberHealthQuestions: async () =>
    ({...await health('read'), ...identity})});
  const found = await lookup(binding);
  assert.equal(found.roadmap_revision, 36);
  assert.equal(found.revision, 8);
  assert.equal(found.source, null);
  assert.deepEqual(found.roadmap.final_accuracy, ['Yes, submit my assessment']);
  await assert.rejects(lookup({...binding, roadmap_revision: 35}), /V4_MEMBER_BINDING_MISMATCH/);
  await assert.rejects(lookup({...binding, member_user: id(4)}), /V4_MEMBER_BINDING_MISMATCH/);
  await db.exec('set role anon');
  await assert.rejects(lookup(binding), {code: '42501'});
  await db.exec('set role service_role');
  await assert.rejects(lookup(binding), {code: '42501'});
  t.diagnostic('Legacy state not_started, enrolled assessment revision 36, intake revision 8, ' +
    Object.keys(found.roadmap).length + ' active answers, no released score.');
  await db.exec('reset role');
  await t.test('the TEST snapshot requires a current, exact Founder request, grant and projection', async () => {
    for (const file of ['v4-founder-store.sql', 'v4-roadmap-snapshot.sql']) {
      await db.exec(readFileSync(require.resolve('../scripts/backend/' + file), 'utf8'));
    }
    const actor = id(70), grantId = id(71), reportId = id(72);
    const bytes = JSON.stringify(found), digest = sha256(bytes);
    await db.query("insert into rva_v4_test.founders values ($1,'Justyn',true)", [actor]);
    await db.query(`insert into rva_v4_test.requests
      (report_id, revision, contact_id, member_user, intake_revision, assessment_revision,
       calibration_bytes, calibration_digest, projection_digest, active)
      values ($1,1,$2,$3,8,36,'{}',$4,$5,true)`, [reportId, id(13), id(3), sha256('{}'), digest]);
    await db.query(`insert into rva_v4_test.grants
      values ($1,$2,$3,1,now()+interval '1 hour',true,true)`, [grantId, actor, reportId]);
    await db.query(`insert into rva_v4_test.member_snapshots
      values ($1,1,$2,$3,now()+interval '1 hour',true)`, [reportId, bytes, digest]);
    const options = {mode: 'TEST', pool: db, verifySession: async token => token === 'fixture' ? actor : null};
    assert.throws(() => createSnapshotReader({...options, mode: 'production'}), /V4_MEMBER_UNAVAILABLE/);
    const store = createFounderStore(options);
    const request = await store.request({session: 'fixture', reportId});
    const read = createSnapshotReader(options);
    const load = createRoadmapLookup({readMemberHealthQuestions: target => read(target, request)});
    assert.deepEqual(await load(request.binding), found);
    for (const change of [{actor: id(99)}, {grantId: id(99)}, {reportId: id(99)}, {revision: 2},
      {projectionDigest: sha256('untrusted')}]) {
      await assert.rejects(read(binding, {...request, ...change}), /V4_MEMBER_UNAVAILABLE/);
    }
    for (const change of [{contact_id: id(14)}, {member_user: id(4)}, {source: id(99)},
      {revision: 9}, {roadmap_revision: 35}]) {
      await assert.rejects(load({...binding, ...change}), /V4_MEMBER_UNAVAILABLE/);
    }
    for (const mutation of [
      'update rva_v4_test.founders set active = false',
      'update rva_v4_test.grants set can_generate = false',
      'update rva_v4_test.grants set expires_at = now()',
      'update rva_v4_test.requests set active = false',
      'update rva_v4_test.member_snapshots set active = false',
      'update rva_v4_test.member_snapshots set expires_at = now()',
      `update rva_v4_test.member_snapshots set projection_bytes = '{}', projection_digest = '${sha256('{}')}'`
    ]) {
      await db.exec('begin; ' + mutation);
      await assert.rejects(load(binding), /V4_MEMBER_UNAVAILABLE/);
      await db.exec('rollback');
    }
    for (const role of ['authenticated', 'anon', 'service_role']) {
      await db.exec('set role ' + role);
      await assert.rejects(db.query('select * from rva_v4_test.member_snapshots'), {code: '42501'});
      await db.exec('reset role');
    }
  });
});
