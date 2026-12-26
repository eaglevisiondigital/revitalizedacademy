// Signed-out deploy check. It carries no member or staff credentials and is
// deliberately separate from the role acceptance walks.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { setTimeout: pause } = require('node:timers/promises');
const { chromium } = require('playwright-core');
const { EXPECTED_COMMIT:commit, REVIEW_ID:id } = process.env;
assert.match(commit,/^[a-f0-9]{40}$/);
assert.match(id,/^[1-9]\d*$/);
const origin='https://deploy-preview-'+id+'--revitalizedacademy.netlify.app';
const projectRef='ferlxtisjxdvkjkgkqiy';

async function read(file){
  const result=await fetch(origin+'/'+file,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
  assert.equal(result.status,200,file);
  return result;
}
async function revision(){
  assert.deepEqual(await (await read('dec26.json')).json(), {commit,projectRef});
}
async function check(){
  const deadline=Date.now()+210000;
  for (;;) {
    try { await revision(); break; }
    catch(error) { if(Date.now()>deadline) throw error; await pause(6000); }
  }
  const runtime=await (await read('runtime-config.js')).text();
  const config=JSON.parse(runtime.match(/^window.RVA_PUBLIC_CONFIG = (.*);/)[1]);
  assert.equal(config.environment,'staging');
  assert.equal(config.appOrigin,origin);
  assert.equal(config.paymentMode,'synthetic');
  assert.equal(config.supabaseUrl,'https://'+projectRef+'.supabase.co');
  assert.equal(config.affiliateOfficeEnabled,true);
  for(const file of ['portal/portal-team-calendar.js','portal/portal-coaching.js','portal/portal-health-mission.js',
    'portal/affiliate-office/live-office.mjs','member/nutrition/detox/markers.js','member/nutrition/food-search.js',
    'member/workouts/index.html','css/platform-finish.css','js/foundations-pricing.js','assets/images/longevity-matrix-mk11.png']){
    const res=await read(file);
    if(!file.endsWith('.html')) assert(Buffer.from(await res.arrayBuffer()).equals(fs.readFileSync(file)),file);
    console.log('Verified', file, res.headers.get('x-nf-request-id'));
  }
  const browser=await chromium.launch({executablePath:process.env.RVA_CHROMIUM_EXECUTABLE});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:1120},serviceWorkers:'block'});
    page.setDefaultTimeout(15000);
    for(const [route,selector] of [['portal/','#login-form'],['member/','#login-form'],
      ['member/nutrition/detox/','#nutrition-access-status'],['member/nutrition/','#nutrition-access-status'],
      ['pricing/plans/','#holistic-foundations'],['pricing/enroll/','#holistic-billing-tier']]){
      const res=await page.goto(origin+'/'+route);
      assert.equal(res.status(),200);
      assert.equal(await page.evaluate(()=>window.RVA_ENV?.projectRef),projectRef);
      await page.locator(selector).waitFor();
      if(route.startsWith('pricing/')){
        const offer=await page.locator('main').innerText();
        assert.match(offer,/\$99 a month/);
        assert.match(offer,/\$267 for the first three months/);
        assert.doesNotMatch(offer,/\$89\b/);
      }
      console.log('Signed out',route,res.headers()['x-nf-request-id']);
    }
    const proof=async (name,page,locator)=>{
      await locator.screenshot({path:'public-checks/'+name+'.png'});
      console.log('Opened Matrix and checked order',name);
    };
    await require('./founder-tabs-walk.cjs').matrix({page,origin,proof});
    await revision();
    console.log('Hosted TEST, signed out only',origin,commit);
  }finally{await browser.close();}
}
check().catch(error=>{ console.error(error); process.exitCode=1; });
