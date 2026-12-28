// Public preview only. This check needs no account or private test input.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {setTimeout: wait} = require('node:timers/promises');
const {chromium} = require('playwright-core');
const {compose} = require('../scripts/founder-queue.cjs');
const origin = 'https://deploy-preview-461--revitalizedacademy.netlify.app';
const projectRef = 'ferlxtisjxdvkjkgkqiy';

async function run(commit,executablePath) {
  assert(/^[a-f0-9]{40}$/.test(commit));
  const checks = {origin,commit,projectRef,authenticated:false,pages:[],matched:[]};
  let ready=false;
  for(let attempt=0;attempt<36;attempt++) {
    const receipt=await fetch(origin+'/founder-queue-build.json',{redirect:'error',cache:'no-store',
      signal:AbortSignal.timeout(8000)}).then(r=>r.json()).catch(()=>null);
    if(receipt?.commit===commit && receipt.projectRef===projectRef){ready=true;break;}
    await wait(5000);
  }
  assert(ready,'The PR alias has not served the expected TEST build');
  fs.mkdirSync('matrix-public-check',{recursive:true});
  for(const file of ['assets/images/longevity-matrix-mk11.svg','member/roadmap/client-roadmap.js',
    'portal/v3-founder-review/founder.js','js/app.js']) {
    const expected = file.endsWith('/founder.js') ? Buffer.from(compose(
      fs.readFileSync('scripts/staging/founder-queue/founder.source','utf8'),{preview:true})) : fs.readFileSync(file);
    const response=await fetch(origin+'/'+file,{redirect:'error'});
    assert(response.ok && expected.equals(Buffer.from(await response.arrayBuffer())),file);
    checks.matched.push(file);
  }
  const browser=await chromium.launch({executablePath,headless:true});
  try {
    const page=await browser.newPage({viewport:{width:1440,height:1080},reducedMotion:'reduce',serviceWorkers:'block'});
    await page.route('**/*',route=>{
      const request=route.request(),url=new URL(request.url());
      return url.origin===origin && request.method()==='GET' ? route.continue() : route.abort();
    });
    for(const path of ['/','/matrix-webinar.html','/families.html','/member/roadmap/','/portal/']) {
      const res=await page.goto(origin+path,{waitUntil:'domcontentloaded'});
      assert(res.ok() && new URL(page.url()).origin===origin, path+' HTTP '+res.status());
      console.log('Preview route',path,res.status());
      assert(await page.evaluate(ref=>window.RVA_ENV?.projectRef===ref &&
        window.RVA_ENV.environment==='staging' && window.RVA_ENV.paymentMode==='synthetic',projectRef));
      if(path==='/portal/') {
        await page.locator('#login-form').waitFor();
        assert(!await page.locator('[data-v4-answers],[data-v4-radial]').count());
      } else if(path==='/member/roadmap/') {
        await page.getByText('Sign in through your account to continue.',{exact:true}).waitFor();
        assert(!await page.locator('.roadmap-matrix').count());
      } else if(path==='/families.html') {
        assert.deepEqual(await page.locator('#family-matrix strong').allTextContents(),
          ['Cellular Hydration','Cellular Detoxification','Cellular Nourishment','Cellular Regeneration']);
      } else {
        const section=page.locator('.matrix-approved-layout,.wf-matrix-grid');
        await section.locator('img[src$="mk11.svg"]').evaluate(img=>img.decode());
        const order=await section.locator('[data-matrix-target]').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-label').split(',')[0]));
        assert.deepEqual(order,['Cellular Hydration','Cellular Detoxification','Cellular Nourishment','Cellular Regeneration']);
        const pageName=path==='/'?'home':'webinar';
        for(const width of [1440,390]) {
          // Keep the complete section between the sticky header and the preview toolbar.
          await page.setViewportSize({width,height:width===390?1900:1200});
          await section.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
          assert(await section.evaluate(el=>{
            const box=el.getBoundingClientRect();
            return box.top>=90 && box.bottom<=innerHeight-60 && box.left>=-1 && box.right<=innerWidth+1;
          }),'Matrix section extends beyond the capture area');
          await section.screenshot({path:'matrix-public-check/'+pageName+'-'+width+'.png',animations:'disabled'});
        }
        await page.setViewportSize({width:1440,height:1080});
      }
      checks.pages.push({path,status:res.status(),request:res.headers()['x-nf-request-id']});
    }
    fs.writeFileSync('matrix-public-check/receipt.json',JSON.stringify(checks,null,2));
    console.log(JSON.stringify(checks));
  } finally {await browser.close();}
}
run(...process.argv.slice(2)).catch(error=>{console.error(error.message);process.exitCode=1;});
