'use strict';

// Verify the hosted files and signed-out gates separately from signed-in acceptance.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { setTimeout: pause } = require('node:timers/promises');
const { chromium } = require('playwright');
const { REVIEW_ID, EXPECTED_COMMIT } = process.env;
const projectRef = 'ferlxtisjxdvkjkgkqiy';
const origin = 'https://deploy-preview-' + REVIEW_ID + '--revitalizedacademy.netlify.app';

async function read(file) {
  const response = await fetch(origin + '/' + file, {
    redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10000),
  });
  assert.equal(response.status, 200, file);
  return response;
}

async function checkCommit() {
  const receipt = await (await read('round-c.json')).json();
  assert.deepEqual(receipt, { commit: EXPECTED_COMMIT, projectRef });
}

async function main() {
  assert.match(REVIEW_ID, /^[1-9]\d*$/);
  assert.match(EXPECTED_COMMIT, /^[a-f0-9]{40}$/);
  const deadline = Date.now() + 180000;
  for (;;) {
    try { await checkCommit(); break; }
    catch (error) { if (Date.now() >= deadline) throw error; await pause(5000); }
  }
  const runtime = await (await read('runtime-config.js')).text();
  const config = JSON.parse(runtime.match(/^window.RVA_PUBLIC_CONFIG = (.*);/)[1]);
  assert.equal(config.appOrigin, origin);
  assert.equal(config.environment, 'staging');
  assert.equal(config.paymentMode, 'synthetic');
  assert.equal(config.supabaseUrl, 'https://' + projectRef + '.supabase.co');
  assert.match(config.supabaseKey, /^sb_publishable_/);

  assert.equal(config.hhlClassGroupsPreview,true);
  for (const name of [
    'member/app/client-shell.js','member/app/client-home.css','member/community/actions.mjs',
    'member/community/page.mjs','member/community/board.css','member/profile-photo/profile-photo.js',
    'member/progress/progress.js','member/progress/page.js','member/progress/progress.css',
    'member/courses/catalog.js','member/courses/catalog.css','portal/portal-coaching.js',
    'portal/portal-coaching.css','portal/health-hope-live.js',
  ]) {
    const bytes = Buffer.from(await (await read(name)).arrayBuffer());
    const expected = name === 'member/progress/page.js' && REVIEW_ID === '427'
      ? Buffer.from(require('../scripts/staging/round-preview/biometrics.cjs').biometricsPage(fs.readFileSync(name, 'utf8')))
      : fs.readFileSync(name);
    assert(bytes.equals(expected), name + ' differs from the expected preview build');
    console.log('Matches preview build',name);
  }
  const browser = await chromium.launch({executablePath:process.env.RVA_CHROMIUM_EXECUTABLE});
  try {
    const page = await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'});
    page.setDefaultTimeout(12000);
    fs.mkdirSync('round-c-proof',{recursive:true});
    for (const [name,path,selector] of [
      ['dashboard','/member/app/','#client-status'],
      ['biometrics','/member/progress/','#progress-access-status'],
      ['progress','/member/progress/?section=program','#progress-access-status'],
      ['comments','/member/community/','[data-walk-access]'],
      ['content','/member/courses/?view=resources','#course-access-status'],
      ['groups','/portal/health-hope-live#groups','#hhl-staff-status'],
      ['coaching','/portal/','#login-form'],
    ]) {
      const response = await page.goto(origin+path,{waitUntil:'domcontentloaded'});
      assert.equal(response.status(),200);
      assert.equal(new URL(page.url()).origin,origin);
      assert.equal(await page.evaluate(()=>window.RVA_ENV?.projectRef),projectRef);
      const gate = page.locator(selector);
      await (name==='coaching' ? gate : gate.filter({hasText:/sign in/i})).waitFor();
      await page.screenshot({path:'round-c-proof/signed-out-'+name+'.png',animations:'disabled'});
      console.log('Signed out',path,response.headers()['x-nf-request-id']);
    }
    await checkCommit();
    console.log('Hosted signed-out routes verified at',EXPECTED_COMMIT);
    // These visual regression checks render the Netlify pages with local
    // fixtures. They do not establish signed-in TEST acceptance.
    const out = 'round-c-visuals';
    fs.mkdirSync(out,{recursive:true});
    for (const name of ['measurements','comments','groups','coach']) {
      console.log('Simulated role check:',name);
      try { await require('./round-c/'+name+'.cjs')({browser,origin,out}); }
      catch (error) { console.error(error); process.exitCode=1; }
    }
    console.log('Simulated screenshots',fs.readdirSync(out).sort().join(', '));
    await checkCommit();
  } finally { await browser.close(); }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
