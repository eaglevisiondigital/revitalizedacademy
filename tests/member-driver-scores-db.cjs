'use strict';
// Local only. Use the disposable profile fixture with @electric-sql/pglite on NODE_PATH.
const {test} = require('node:test');
const {readFileSync} = require('node:fs');
const assert = require('node:assert/strict');
const profileFixture = require('./member-profile-score-db.cjs');

test('Only the member sees scores from the latest released, calibrated self-assessment', async t => {
  const {db, actor, call, health, id} = await profileFixture();
  t.after(() => db.close());
  const admin = sql => db.exec('reset role;\n' + sql + '\nset role authenticated;');
  await admin(readFileSync('supabase/environment-migrations/member-profile/20261223102002_member_calibrated_driver_scores.sql', 'utf8'));
  const drivers = async () => (await health('summary')).calibrated_driver_scores;
  const release = (version, scoring, state = 'released', time = 'now()') => admin(`
    insert into private.vitality_roadmap_versions
      (report_id, contact_id, source_workflow_id, version, state, scoring_version, approved_by, approved_at, released_at, approved_snapshot)
    values ('${id(44)}', '${id(14)}', '${id(34)}', ${version}, '${state}', '${scoring}', '${id(2)}', now(), ${time},
      '{"score":78, "private":"hidden", "chart":[{"label":"The Living Diet", "score":0, "note":"hidden"},
       {"label":"Wise Budgeting", "score":82.5},{"label":"Stress", "score":102},{"label":"Sleep", "score":"20"}]}');`);
  await actor(4);
  await assert.rejects(db.query('select private.member_starting_score($1,$2)', [id(14), id(4)]), {code:'42501'});
  await release(4, 'v3');
  await release(5, 'v4-calibrated', 'approved');
  await release(6, 'v4-calibrated', 'released', "now() + interval '1 day'");
  assert.equal((await health('summary')).starting_score, 78);
  assert.equal(await drivers(), undefined);
  await release(7, 'v4-calibrated');
  const expected = [{label:'The Living Diet',score:0},{label:'Wise Budgeting',score:82.5}];
  assert.deepEqual(await drivers(), expected);
  assert.deepEqual((await call('summary')).calibrated_driver_scores, expected);
  await actor(3);
  assert.equal(await drivers(), undefined);
  await assert.rejects(call('summary', 14));
  await actor(4);
  await admin("update vitality_reports set status='draft';");
  assert.equal(await drivers(), undefined);
  await admin("update vitality_reports set status='sent';");
  await release(8, 'v4-candidate');
  assert.equal(await drivers(), undefined);
  await release(9, 'V4-calibrated');
  assert.deepEqual(await drivers(), expected);
  await admin(`update private.vitality_assessment_drafts set snapshot=jsonb_set(snapshot,
    '{fields,assessment_for,0,value}','"My spouse"') where contact_id='${id(14)}';`);
  assert.equal((await call('summary')).calibrated_driver_scores, undefined);
  await admin("update client_access set status='suspended';");
  await assert.rejects(health('summary'));
});
