'use strict';

// Disposable PostgreSQL, fictional scores, intercepted provider and TEST Auth.
// These checks never run a generator with a real case or send an HTTP request.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createHash,randomUUID} = require('node:crypto');
const {setup} = require('./fixtures/v4-private-store.cjs');
const {scoreNames} = require('../scripts/backend/v4-test-score-names.cjs');
const {runtimeDigest} = require('../scripts/backend/v4-founder-runtime.cjs');
const project = 'ferlxtisjxdvkjkgkqiy';
const sha = x => createHash('sha256').update(x).digest('hex');
const blocked = /V4_COMPARISON_UNVERIFIED/;

test('operator comparison reads just the original and one authorized TEST result, with no generation', async t => {
  const {compareFounderTest} = await import('../scripts/backend/v4-reproducibility.mjs');
  const {corpus,expectedModel} = await import('../scripts/backend/v4-test-corpus-binding.mjs');
  const {db,actors,store,target,output,document,f} = await setup(t,expectedModel);
  const options = {mode:'TEST',project,pool:db};
  const pin = {reportId:target.reportId,documentHash:sha('original'),sourceSha256:sha('original input'),
    methodSha256:sha('provisional'),runtimeSourceDigest:document.sourceDigest};
  const run = (change={},session) => compareFounderTest(options,{...pin,...change},session);
  const reference = Object.fromEntries(Object.entries(scoreNames).reverse().map(([k,name]) =>
    [name,k === 'overall' ? document.scores.overall.value : document.scores.drivers[k].value]));
  const plan = Array.from({length:40},(_,i) => 'Day '+(i+1)+': '+
    (i===39 ? 'END GOAL' : (i+1)%10 ? 'Practice' : 'MILESTONE')).join('\n');
  await db.exec(`CREATE TABLE public.rva_v4_test_case_drafts (
    report_id uuid PRIMARY KEY, document_hash text, source_sha256 text, method_sha256 text,
    member_release text, corpus_sha256 text, scores jsonb, plan text, body text);
    CREATE TABLE rva_v4_test.case_generation_receipts (report_id uuid PRIMARY KEY, receipt jsonb)`);
  await db.query(`INSERT INTO public.rva_v4_test_case_drafts VALUES ($1,$2,$3,$4,'held',$5,$6,$7,$8)`,
    [target.reportId,pin.documentHash,pin.sourceSha256,pin.methodSha256,corpus.manifestSha256,
      reference,plan,'Your answers: Fiction\nHow we review: Fiction\n'.repeat(12)]);
  await db.query('INSERT INTO rva_v4_test.case_generation_receipts VALUES ($1,$2)',[target.reportId,{
    report_id:target.reportId,member_release:'held',source_sha256:pin.sourceSha256,
    scoring_method_sha256:pin.methodSha256,manifest_sha256:corpus.manifestSha256,
    archive_sha256:corpus.archiveSha256,manifest_records_verified:corpus.records}]);
  for (const change of [{reportId:randomUUID()},{reportId:[target.reportId]},{documentHash:sha('edit')},
    {sourceSha256:sha('other')},{methodSha256:sha('other')}]) await assert.rejects(run(change),blocked);
  for (const change of [{mode:'production'},{project:'other'}]) {
    await assert.rejects(compareFounderTest({...options,...change},pin),blocked);
  }
  await assert.rejects(compareFounderTest({...options,pool:{query(){throw Error('sensitive');}}},pin),blocked);
  const setScores = scores => db.query('UPDATE public.rva_v4_test_case_drafts SET scores=$1',[scores]);
  const missing = {...reference};
  delete missing['Wise Budgeting'];
  for (const scores of [missing,{...reference,unknown:0},{...reference,'Wise Budgeting':null}]) {
    await setScores(scores);
    await assert.rejects(run(),blocked);
  }
  await setScores({...reference,'Cellular Hydration':0,'Hormonal Balancing':99});
  const hold = await run();
  assert.equal(hold.status,'NO_API_DRAFT');
  assert.equal(hold.scoreParity,null);
  assert.equal(hold.comparison.length,13);
  assert.ok(hold.comparison.every(r => r.api === null && r.delta === null && r.result === 'unscored'));
  assert.equal(hold.comparison[0].outsideBounds,true);
  assert.equal(hold.comparison[7].outsideBounds,true);
  assert.equal(hold.comparison[9].outsideBounds,null);
  assert.equal(hold.plan.apiDays,null);
  assert.equal(hold.narrative.apiSections,null);

  // Pin a fictional stored result to the implementation under test. Keep the
  // lock incomplete for generation (no archive, replay cases or source loader).
  const original = await store.request(target);
  const bytes = JSON.stringify({...JSON.parse(original.calibrationBytes),runtimeDigest:runtimeDigest()});
  pin.calibrationDigest = sha(bytes);
  await db.query('UPDATE rva_v4_test.requests SET calibration_bytes=$1,calibration_digest=$2',
    [bytes,pin.calibrationDigest]);
  document.calibrationRef.digest = pin.calibrationDigest;
  const documentBytes = JSON.stringify(document);
  await store.save(target,await store.request(target),{...output,documentBytes,documentHash:sha(documentBytes)});
  await assert.rejects(run({calibrationDigest:sha('another lock')}),blocked);
  await assert.rejects(run({},'reader'),/V4_FOUNDER_DENIED/);
  const issuer = 'https://'+project+'.supabase.co/auth/v1';
  const claims = {iss:issuer,aud:'authenticated',role:'authenticated',sub:actors.reader,
    exp:Math.ceil(Date.now()/1000)+120,is_anonymous:false};
  const token = 'fixture.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.fixture';
  const key = 'RVA_R12_PREVIEW_PUBLISHABLE_KEY', prev = process.env[key];
  process.env[key]='sb_publishable_test_only';
  t.after(()=>{if(prev === undefined) delete process.env[key]; else process.env[key]=prev;});
  t.mock.method(globalThis,'fetch',async url => {
    assert.equal(url,issuer+'/user');
    return Response.json({...claims,id:actors.reader});
  });
  await assert.rejects(run({runtimeSourceDigest:sha('other')},token),blocked);
  await setScores(reference);
  const same = await run({},token);
  assert.equal(same.status,'QUALITY_REVIEW_REQUIRED');
  assert.ok(same.comparison.every(r => r.delta === 0 && r.result === 'match'));
  assert.equal(same.batch,'held');
  assert.equal(same.memberRelease,'held');
  assert.equal(same.plan.apiDays,40);
  assert.equal(same.narrative.apiFollowups,12);
  await setScores({...reference,'Wise Budgeting':0,'Momentum Regimens':100,'Overall Health Score':12.125});
  const diff = await run({},token);
  assert.equal(diff.status,'DIFFERENCES_REQUIRE_REVIEW');
  assert.equal(diff.comparison[9].delta,document.scores.drivers.wise_budgeting.value);
  assert.equal(diff.comparison[11].delta,document.scores.drivers.momentum_regimens.value-100);
  assert.equal(diff.comparison[12].delta,document.scores.overall.value-12.125);
  assert.equal(diff.batch,'held');
  assert.equal(f.calls.length,1); // setup only
  await db.exec('UPDATE rva_v4_test.grants SET active=false');
  await assert.rejects(run({},token),/V4_FOUNDER_DENIED/);
});

test('PR 424 never submits a case through the synthetic probe or review actions', async () => {
  const origin = 'https://deploy-preview-424--revitalizedacademy.netlify.app';
  const env = {RVA_V4_TEST_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture',
    RVA_V4_TEST_CORPUS_PROBE_ACTOR:'synthetic'};
  const probe = await import('../netlify/founder-test-preview-functions/founder-review.mjs');
  const review = await import('../netlify/founder-test-preview-functions/founder-case-review.mjs');
  let requests = 0;
  const options = {env,sessionVerifier:async ()=>'synthetic',requestFetch:()=>{ requests++; throw Error(); }};
  const id = randomUUID();
  for (const [handler,path,body,status] of [
    [probe,'',{action:'generate'},423],
    [probe,'',{action:'generate',reportId:id},400],
    [probe,'',{action:'generate',reportIds:[id]},400],
    [review,'/case',{action:'generate',report_id:id},400],
    [review,'/case',{action:'release',report_id:id},400]
  ]) {
    const response = await handler.createHandler(options)(new Request(origin+'/founder-review/v4'+path,{
      method:'POST',headers:{origin,authorization:'Bearer synthetic','content-type':'application/json'},
      body:JSON.stringify(body)
    }),{deploy:{context:'deploy-preview'}});
    assert.equal(response.status,status);
    assert.deepEqual(await response.json(),{code:status===423?'ROADMAP_HELD':'INVALID_REQUEST'});
  }
  assert.equal(requests,0);
});
