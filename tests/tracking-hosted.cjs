'use strict';

// Opt-in operator review, following the December 26 hosted TEST checks.
// Only a public recipient key goes into Actions artifacts. The operator
// verifies the head and run before sending one-use TEST codes via Realtime.
const {execFileSync} = require('node:child_process');
const {generateKeyPairSync,createPrivateKey} = require('node:crypto');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {setTimeout:wait} = require('node:timers/promises');
const {createClient} = require('@supabase/supabase-js');
const {chromium} = require('playwright');
const {run,paidDiary,verifyBuild,origin465,nutritionOrigin,nutritionReview,projectRef,backend} = require('./helpers/detox-nutrition-test.cjs');
const {GITHUB_RUN_ID:id,GITHUB_RUN_ATTEMPT:attempt,EXPECTED_COMMIT:commit} = process.env;
const priorities = Boolean(process.env.RVA_NUTRITION_REVIEW);
const reviewId = priorities ? Number(process.env.RVA_NUTRITION_REVIEW) : 465;
const origin = priorities ? nutritionOrigin() : origin465;
const audience = 'tracking-'+reviewId+'-' + id + '-' + attempt;
const receipt = {id,attempt,commit,origin,projectRef,started:new Date().toISOString(),stage:'guard',ok:false};

function guard() {
  const env = process.env;
  assert(env.GITHUB_ACTIONS === 'true' && env.GITHUB_EVENT_NAME === 'pull_request');
  assert(env.GITHUB_REPOSITORY === 'eaglevisiondigital/revitalizedacademy');
  const pr = JSON.parse(fs.readFileSync(env.GITHUB_EVENT_PATH,'utf8')).pull_request;
  assert(pr.number===reviewId && pr.draft && pr.head.repo.full_name===env.GITHUB_REPOSITORY);
  assert(pr.head.ref===(priorities?'codex/rva-nutrition-priorities-20261230':'codex/rva-detox-nutrition-20261227') && pr.head.sha===commit);
  assert(/^\d+$/.test(id) && /^\d+$/.test(attempt) && /^[a-f0-9]{40}$/.test(commit));
  const git = (...args) => execFileSync('git',args,{encoding:'utf8'}).trim();
  assert.equal(git('rev-parse','HEAD'),commit);
  const key = git('log','-1','--format=%(trailers:key=Tracking-Review-Key,valueonly)');
  if (!key) return null;
  assert(/^[a-zA-Z0-9_-]{43}$/.test(key));
  const walk = git('log','-1','--format=%(trailers:key=Tracking-Review-Walk,valueonly)');
  assert(priorities ? walk === 'nutrition' : !walk || walk === 'paid-diary');
  return {key,walk,file:path.join(env.RUNNER_TEMP,'tracking-465.pem')};
}

async function prepare(review) {
  receipt.stage = 'awaiting Netlify';
  let ready = false;
  for (let i=0;i<60;i++) {
    try { await verifyBuild(origin,commit,false,priorities); ready=true; break; }
    catch { await wait(5000); }
  }
  assert(ready);
  receipt.stage = 'signed-out access';
  const browser = await chromium.launch({executablePath:process.env.RVA_CHROMIUM_EXECUTABLE});
  try {
    const page = await browser.newPage({serviceWorkers:'block'});
    for (const feature of priorities?['nutrition']:['detox','nutrition']) {
      const url = origin+'/member/'+feature+'/';
      const entry = await page.goto(url);
      assert(entry.ok() && entry.headers()['x-nf-request-id'] && page.url()===url);
      await page.locator('#nutrition-sign-in:visible').waitFor();
      assert(await page.locator('#nutrition-feature').isHidden());
    }
    if (priorities) {
      const entry = await page.goto(origin+'/portal/');
      assert(entry.ok() && entry.headers()['x-nf-request-id']);
      await page.locator('#coach-status').filter({hasText:'Sign in'}).waitFor();
      assert(await page.locator('#open-diary').isHidden());
    }
  } finally { await browser.close(); }
  console.log('Verified TEST build and both signed-out gates',commit);
  if (!review) return;
  const pair = generateKeyPairSync('x25519');
  fs.writeFileSync(review.file,pair.privateKey.export({format:'pem',type:'pkcs8'}),{flag:'wx',mode:0o600});
  const key = pair.publicKey.export({format:'jwk'}).x;
  fs.writeFileSync(path.join(process.env.RUNNER_TEMP,'tracking-request.json'),
    JSON.stringify({id,attempt,commit,origin,projectRef,key}),{flag:'wx'});
  fs.appendFileSync(process.env.GITHUB_OUTPUT,'recipient='+key+'\n');
}

async function receive(review,apikey) {
  const privateKey = createPrivateKey(fs.readFileSync(review.file));
  fs.unlinkSync(review.file);
  const {compactDecrypt,jwtVerify,importJWK} = require('jose');
  const signer = await importJWK({kty:'OKP',crv:'Ed25519',x:review.key},'EdDSA');
  const client = createClient(backend,apikey,{auth:{persistSession:false,autoRefreshToken:false}});
  const channel = client.channel(audience);
  const ticket = Promise.withResolvers();
  let timer;
  try {
    channel.on('broadcast',{event:'review'},async ({payload})=>{
      if (typeof payload?.sealed!=='string' || payload.sealed.length>12000) return;
      try {
        const {plaintext} = await compactDecrypt(payload.sealed,privateKey,{
          keyManagementAlgorithms:['ECDH-ES'],contentEncryptionAlgorithms:['A256GCM']
        });
        const {payload:spec} = await jwtVerify(plaintext,signer,{
          audience,issuer:'tracking-465',algorithms:['EdDSA'],requiredClaims:['exp','iat'],maxTokenAge:'3m'
        });
        assert(spec.commit===commit && spec.origin===origin && spec.projectRef===projectRef);
        assert(spec.uploads.length===2 && spec.uploads.every(url=>
          /^\/object\/upload\/sign\/review-338-private\/tracking-465-[a-f0-9]{24}\/(report|images)\.json\?token=[\w.-]+$/.test(url)));
        ticket.resolve(spec);
      } catch { /* Ignore stale and unauthenticated messages. */ }
    }).subscribe(state=>{
      if (state==='SUBSCRIBED') console.log('Waiting for one approved TEST walk.');
      if (['CHANNEL_ERROR','TIMED_OUT'].includes(state)) ticket.reject(Error('TEST channel unavailable'));
    });
    timer=setTimeout(()=>ticket.reject(Error('Review window expired')),15*60*1000);
    return await ticket.promise;
  } finally {
    clearTimeout(timer);
    await client.removeChannel(channel);
    client.realtime.disconnect();
  }
}

async function signed(review) {
  assert(review);
  receipt.stage='review';
  const apikey = await verifyBuild(origin,commit,false,priorities);
  const {users,uploads} = await receive(review,apikey);
  const folder = path.join(process.env.RUNNER_TEMP,'tracking-evidence');
  fs.mkdirSync(folder,{mode:0o700});
  let browser;
  try {
    receipt.stage='browser';
    browser = await chromium.launch({executablePath:process.env.RVA_CHROMIUM_EXECUTABLE});
    const walk = priorities ? nutritionReview : review.walk === 'paid-diary' ? paidDiary : run;
    await walk({browser,origin,commit,folder,receipt,users});
  } catch (error) {
    // Playwright traces can contain authentication data. Keep file locations only.
    receipt.failure = (error.stack || '').match(/[\w-]+\.cjs:\d+/g)?.slice(0,4);
    throw error;
  } finally {
    await browser?.close().catch(()=>{});
    receipt.finished = new Date().toISOString();
    const report={receipt,images:{}}, images={};
    let reportSize = Buffer.byteLength(JSON.stringify(receipt));
    let imageSize = 0;
    for (const name of fs.readdirSync(folder).sort()) {
      if (!/^[a-zA-Z0-9-]+\.png$/.test(name)) continue;
      const data = fs.readFileSync(path.join(folder,name),'base64');
      // Distribute panel screenshots across the two bounded private uploads.
      if (reportSize <= imageSize) {
        report.images[name] = data;
        reportSize += data.length;
      } else {
        images[name] = data;
        imageSize += data.length;
      }
    }
    for (const [index,part] of [report,images].entries()) {
      const body = JSON.stringify(part);
      assert(Buffer.byteLength(body)<1500000);
      const result = await fetch(backend+'/storage/v1'+uploads[index],{method:'PUT',redirect:'error',
        headers:{apikey,'Content-Type':'application/json'},body,signal:AbortSignal.timeout(30000)});
      assert(result.ok);
    }
  }
  if (priorities) {
    console.log('Nutrition review',receipt.checks);
    return;
  }
  console.log('Paid Progress card and seven daily graph counts matched.',
    receipt.progress.dates, 'Bowel and urine totals', receipt.progress.totals, 'Score', receipt.progress.points);
  console.log('Food search passed.', receipt.food.categories.length - 2, 'food categories,',
    receipt.food.distinctPagedFoods, 'distinct paged foods. USDA #344605 and #356535 found. Lunch reloaded and removed.');
  if (review.walk === 'paid-diary') {
    console.log('The same paid TEST member completed Progress and diary search and signed out.');
    return;
  }
  console.log('Signed-in walks passed. Diary members were isolated, Detox skipped intake and all sessions closed.');
}

(async()=>{
  const review = guard();
  if (process.argv[2]==='prepare') await prepare(review);
  else if (process.argv[2]==='signed') await signed(review);
  else throw Error();
})().catch(()=>{
  console.error('Hosted TEST check failed at',receipt.stage,receipt.failure || []);
  process.exitCode=1;
});
