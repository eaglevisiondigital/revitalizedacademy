'use strict';

// Disposable PGlite and intercepted OpenAI fixture. No real sessions,
// source adoptions or member records can be supplied to this setup.
const {readFileSync} = require('node:fs');
const {randomUUID,createHash} = require('node:crypto');
const {PGlite} = require('@electric-sql/pglite');
const {fixture} = require('./v4-openai.cjs');
const {fictionalMember} = require('./v4-member.cjs');
const {createFounderStore} = require('../../scripts/backend/v4-founder-store.cjs');
const {prepareV4Scoring} = require('../../scripts/backend/v4-scoring-preparation.cjs');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

async function setup(t, interceptedModel) {
  const db = new PGlite();
  t.after(() => db.close());
  for (const name of ['founder-store','roadmap-snapshot']) {
    await db.exec(readFileSync(require.resolve('../../scripts/backend/v4-' + name + '.sql'),'utf8'));
  }
  const actors = {author:randomUUID(),reader:randomUUID(),staff:randomUUID()};
  const options = {mode:'TEST',pool:db,verifySession:token => actors[token]};
  const store = createFounderStore(options);
  const target = {session:'author',reportId:randomUUID()};
  const f = fixture(t, interceptedModel);
  const {binding,record} = fictionalMember();
  record.answers.health4 = f.input.intake.health4;
  record.roadmap.ninety_day_goal = f.input.assessment.ninety_day_goal;
  const projection = JSON.stringify(record);
  const {contact_id,member_user,revision,roadmap_revision} = binding;
  const {result,receipt} = await f.run();
  const scoreSources = Object.fromEntries(Object.entries({...f.scores.drivers,overall:f.scores.overall})
    .map(([key,score]) => [key,score.calibrationRefs]));
  // The isolated fixture deliberately lacks a runtimeDigest. It cannot
  // authorize real generation or be substituted for a score registry.
  const lock = {...f.lock,version:'storage-contract-only',complete:true,scope:'private_founder_review',scoreSources};
  const bytes = JSON.stringify(lock);
  const {reportId} = target;
  const register = (n,active) => db.query(`INSERT INTO rva_v4_test.requests
    (report_id,revision,contact_id,member_user,intake_revision,assessment_revision,projection_digest,
      calibration_bytes,calibration_digest,active)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
  [reportId,n,contact_id,member_user,revision,roadmap_revision,sha(projection),bytes,sha(bytes),active]);
  await register(1,true);
  await db.query(`INSERT INTO rva_v4_test.member_snapshots VALUES ($1,1,$2,$3,now()+interval '1 hour',true)`,
    [reportId,projection,sha(projection)]);
  for (const [actor,seat,generate] of [[actors.author,'Justyn',true],[actors.reader,'Elle',false]]) {
    await db.query('INSERT INTO rva_v4_test.founders VALUES ($1,$2,true)',[actor,seat]);
    await db.query(`INSERT INTO rva_v4_test.grants VALUES ($1,$2,$3,1,now()+interval '1 hour',$4,true)`,
      [randomUUID(),actor,reportId,generate]);
  }
  const planBytes = JSON.stringify(result.plan);
  const document = {
    calibrationRef:{version:lock.version,digest:sha(bytes)},sourceDigest:sha(JSON.stringify([binding,f.input])),
    sourceRevisions:{assessment:roadmap_revision,intake:revision},
    healthStage:(await prepareV4Scoring({observations:{mostlyBrainSymptoms:true,issuesLimitedToBrain:true}},() => f.scores)).healthStage,
    roadmap:result.roadmap,presentation:result.presentation,scores:f.scores,generation:receipt,
    planDigest:sha(planBytes),review:{state:'unreviewed',clientVisible:false,delivery:'held',email:'held',export:'held'}
  };
  const documentBytes = JSON.stringify(document);
  const output = {documentBytes,documentHash:sha(documentBytes),planBytes};
  return {db,actors,options,store,target,document,output,register,f};
}

module.exports = {setup};
