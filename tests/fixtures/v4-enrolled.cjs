'use strict';

// Exercise actual SQL saves with synthetic data in the disposable PGlite fixture.
const assert = require('node:assert/strict');
const {fictionalMember} = require('./v4-member.cjs');

async function enrolledMember({db, actor, id, call, health}) {
  // The other member's completed workflow, released report and score remain.
  await db.exec(`reset role;
    delete from private.vitality_assessment_drafts where contact_id='${id(13)}';
    delete from public.workflow_records where contact_id='${id(13)}';
    set role authenticated`);
  await actor(3);
  const {record: {answers, carried, roadmap}} = fictionalMember();
  let profile = await call('read');
  for (let i = 1; i <= 8; i++) {
    profile = await call(i === 8 ? 'finish' : 'save', null, {
      answers: {...answers, ...carried}, revision: profile.revision, source: profile.source
    });
  }
  assert.ok(profile.completed);
  assert.equal((await health('summary')).roadmap_missing, true);
  let response = await health('read');
  const missing = Object.entries(roadmap).filter(([field]) => !Object.hasOwn(response.roadmap, field));
  // Keep consent together, then save ordinary answers in questionnaire order.
  const consent = ['assessment_for', 'assessment_consent', 'disclaimer_acknowledgment'];
  const ordinary = missing.filter(([field]) => !consent.includes(field));
  const batches = [missing.filter(([field]) => consent.includes(field)),
    ...ordinary.slice(0, 34).map(entry => [entry]), ordinary.slice(34)];
  for (const fields of batches) {
    response = await health('roadmap', {
      source: response.source, revision: response.revision, roadmap_revision: response.roadmap_revision,
      roadmap: Object.fromEntries(fields)
    });
  }
  const summary = await health('summary');
  assert.equal(summary.roadmap_state, 'not_started');
  assert.equal(summary.profile_complete, true);
  assert.equal(summary.roadmap_missing, false);
  assert.equal(summary.linked, false);
  assert.equal(summary.starting_score, null);
  assert.equal(summary.roadmap, undefined);
  assert.equal(summary.answers, undefined);

  return {contact_id: id(13), member_user: id(3)};
}

module.exports = {enrolledMember};
