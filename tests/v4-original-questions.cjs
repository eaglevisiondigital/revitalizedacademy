'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {DatabaseSync} = require('node:sqlite');
const {scoreMember} = require('./fixtures/v4-score-member.cjs');
const {createRoadmapLookup} = require('../scripts/backend/v4-roadmap-lookup.cjs');
const {mapMemberInput} = require('../scripts/backend/v4-member-input.cjs');
const {assessBoundary} = require('../scripts/backend/v4-assessment-scoring.cjs');

test('Stored MK4 assessment loads and scores against original prompts with byte-identical answers', async t=>{
  const db = new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec('create table snapshots (body blob)');
  const read = () => Buffer.from(db.prepare('select body from snapshots').get().body);
  const lookup = createRoadmapLookup({readMemberHealthQuestions:async()=>JSON.parse(read())});
  for(const edition of [undefined,1,2]){
    const {record,binding} = scoreMember();
    if(edition) record.mk4_edition=edition;
    Object.assign(record.answers,{health92:'  Même réponse  ',health123:'2',discovery62:'9'});
    const bytes=Buffer.from(JSON.stringify(record));
    db.prepare('insert or replace into snapshots(rowid,body) values(1,?)').run(bytes);
    const loaded = await lookup(binding);
    const {scoringInput:input} = mapMemberInput(loaded,binding);
    assert.equal(input.intakeQuestions.health123.one,edition===2?'Very hard to relax':'Easily relaxed');
    for(const key of ['health92','health123','discovery62']){
      assert.equal(input.intakeQuestions[key].edition,edition??1);
      assert.equal(input.intake[key],record.answers[key]);
    }
    const {totalHealthScore:result} = await assessBoundary(loaded,binding);
    assert.equal(result.calculatedDriverCount,12);
    assert.equal(result.overallCalculated,true);
    assert.equal(result.releaseEligible,false);
    assert.deepEqual(Buffer.from(JSON.stringify(loaded.answers)),Buffer.from(JSON.stringify(record.answers)));
    assert.deepEqual(Buffer.from(JSON.stringify(loaded.roadmap)),Buffer.from(JSON.stringify(record.roadmap)));
    assert.deepEqual(read(),bytes);
    t.diagnostic('edition='+(edition??'unmarked')+' drivers=12 overall='+result.overall.value+' changed_bytes=0');
  }
  const {record,binding}=scoreMember();
  assert.throws(()=>mapMemberInput({...record,mk4_edition:3},binding),/EDITION_INVALID/);
});
