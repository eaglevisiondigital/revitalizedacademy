'use strict';
// This check reads the public draft and the two signed-out entry points only.
// It cannot prove authenticated reads, staff permissions or stored recipes.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
const { writeFileSync, mkdirSync } = require('node:fs');
const { createHash } = require('node:crypto');
const origin = 'https://deploy-preview-472--revitalizedacademy.netlify.app';
const projectRef = 'bbpcaewczdovasqofhpo';
const expected = require('../../data/supplements.json');
const commit = process.env.EXPECTED_COMMIT;
const path = 'preview-evidence';
const receipt = { origin, projectRef, commit, at:new Date().toISOString(), signedIn:false, checks:[] };

async function read(file) {
  const response = await fetch(origin + file, { redirect:'error', cache:'no-store', signal:AbortSignal.timeout(12000) });
  assert.equal(response.status, 200, file);
  const request = response.headers.get('x-nf-request-id');
  assert(request);
  return { request, body:await response.text() };
}

async function check(page, role, route, selector) {
  const response = await page.goto(origin + route, {waitUntil:'domcontentloaded'});
  const permitted = [origin + route];
  if (role === 'staff') permitted.push(origin + route + '#dashboard');
  assert(permitted.includes(page.url()), 'Unexpected preview redirect');
  assert.equal(response.status(),200);
  const request = response.headers()['x-nf-request-id'];
  assert(request);
  const config = await page.evaluate(() => {
    const {appOrigin, supabaseUrl, paymentMode, environment} = window.RVA_ENV;
    return {appOrigin, supabaseUrl, paymentMode, environment};
  });
  assert.deepEqual(config, {appOrigin:origin, supabaseUrl:'https://'+projectRef+'.supabase.co',
    paymentMode:'synthetic', environment:'staging'});
  await page.locator(selector).waitFor({timeout:15000});
  const result = await page.evaluate(async role => {
    const api = window.RVASupplements;
    const labels = await api.search('');
    const brands = [...new Set(labels.map(x=>x.brand))];
    const brandSearch = brands.every(brand => {
      const matches = api.find(brand);
      return labels.filter(x=>x.brand === brand).every(x=>matches.some(m=>m.id===x.id));
    });
    const modules = role === 'member' ? [window.RVAClientNutrition?.mount, window.RVAFoodSearch?.mount, window.RVAPersonalFoods?.mount]
      : [window.RA_FOOD_DATABASE?.open, window.RA_RECIPE_BUILDER?.open];
    return {brandSearch, modules:modules.every(fn=>typeof fn==='function'), labels, brands};
  },role);
  assert.deepEqual(result.labels, expected.map(x=>({...x,supplement:true})));
  assert(result.brandSearch && result.modules);
  await page.screenshot({path:path+'/'+role+'-signed-out.png'});
  receipt.checks.push({role, route, url:page.url(), status:response.status(), request, config, gate:selector,
    modules:result.modules, labels:result.labels.length, brands:result.brands, brandSearch:result.brandSearch});
}

async function run() {
  assert.match(commit, /^[a-f0-9]{40}$/);
  for (let tries=0; tries<30; tries++) {
    const info = await read('/supplements-preview-build.json');
    const mark = JSON.parse(info.body);
    if (mark.commit === commit) {
      assert.equal(mark.projectRef, projectRef);
      receipt.buildRequest = info.request;
      break;
    }
    await delay(5000);
  }
  assert(receipt.buildRequest,'The live preview does not match the requested head.');
  const {body,request} = await read('/data/supplements.json');
  const labels = JSON.parse(body);
  assert.deepEqual(labels,expected);
  receipt.catalog = {request,sha256:createHash('sha256').update(body).digest('hex'),
    count:labels.length, distinctBrands:new Set(labels.map(x=>x.brand)).size,
    labels:labels.map(({id,brand,name})=>({id,brand,name})), requestedCount:19, countMatches:labels.length===19};
  const browser = await chromium.launch({channel:'chrome',headless:true});
  try {
    for (const [role, route, selector] of [
      ['member','/member/nutrition/','#nutrition-sign-in'],
      ['staff','/portal/','#login-form']
    ]) {
      const context = await browser.newContext({serviceWorkers:'block'});
      await context.route('**/*',route=>{
        const u = new URL(route.request().url());
        const allowed = u.origin === origin || u.origin === 'https://cdn.jsdelivr.net' && u.pathname.startsWith('/npm/');
        return allowed && route.request().method()==='GET' ? route.continue() : route.abort();
      });
      try { await check(await context.newPage(), role, route, selector); }
      catch (error) { receipt.checks.push({role,route,error:error.message.slice(0,240)}); process.exitCode=1; }
      finally { await context.close(); }
    }
  } finally { await browser.close(); }
  const after = JSON.parse((await read('/supplements-preview-build.json')).body);
  assert.deepEqual(after,{commit,projectRef});
  receipt.stable=true;
  if (!receipt.catalog.countMatches) console.warn('The hosted seed differs from the 19 products requested by DT.');
}
mkdirSync(path,{recursive:true});
run().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{
  console.log(JSON.stringify(receipt));
  writeFileSync(path+'/receipt.json',JSON.stringify(receipt,null,2)+'\n');
});
