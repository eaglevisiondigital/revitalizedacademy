'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {previewConfig} = require('./build.cjs');
const walk = require('../../../tests/matrix-preview-walk.cjs');

// A private TEST run binds two single-use logins and a write-only receipt to
// one reviewed commit. No report, account credential or screenshot is published.
module.exports = async function run({env,utils,constants,launch}) {
  const origin=env.DEPLOY_URL, commit=env.COMMIT_REF;
  let config, spec;
  try {
    config=previewConfig(env);
    assert(env.REVIEW_ID==='461' && env.HEAD==='codex/rva-matrix-chart-dropdown-20261227');
    assert(config.fallbackOrigins.includes(origin));
    spec=JSON.parse(env.RVA_MATRIX_461_WALK_B83D734C);
    assert(spec.commit===commit && spec.expires>Date.now() && spec.expires<Date.now()+3600000);
    assert(/^\/object\/upload\/sign\/review-338-private\/matrix-461-[a-f0-9]{24}\/receipt\.json\?token=[\w.-]+$/.test(spec.upload));
    for(const role of ['owner','member']) {
      assert(/^[a-f0-9]{32,128}$/.test(spec[role].hash) && /^[a-f0-9-]{36}$/.test(spec[role].id));
    }
  } catch {
    return utils.build.failPlugin('Missing or expired TEST approval for this build.');
  }
  let dir,browser;
  const receipt={commit,origin,project:config.projectRef,stage:'hosted files',images:{},ok:false};
  try {
    for(const file of ['founder-queue-build.json','runtime-config.js','portal/v3-founder-review/founder.js',
      'assets/images/longevity-matrix-mk11.svg','member/roadmap/client-roadmap.js','js/app.js']) {
      const response=await fetch(origin+'/'+file,{redirect:'error',signal:AbortSignal.timeout(15000)});
      assert(response.ok);
      assert((await fs.readFile(path.join(constants.PUBLISH_DIR,file))).equals(Buffer.from(await response.arrayBuffer())));
    }
    receipt.stage='Chromium setup';
    dir=await fs.mkdtemp(path.join(os.tmpdir(),'matrix-461-'));
    browser=await launch(dir);
    async function proof(name,locator,mask=[]) {
      await locator.evaluate(el=>el.scrollIntoView({block:'center'}));
      const bytes=await locator.screenshot({mask,maskColor:'#ccd6d3',animations:'disabled'});
      receipt.images[name]=bytes.toString('base64');
    }
    await walk({browser,origin,accounts:spec,receipt,proof});
    receipt.ok=true;
  } catch {
    // The receipt contains the failed step. Browser exceptions can leak private text.
  } finally {
    if(browser)await browser.close().catch(()=>{});
    if(dir)await fs.rm(dir,{recursive:true,force:true}).catch(()=>{});
  }
  receipt.time=new Date().toISOString();
  if(JSON.stringify(receipt).length>1490000)receipt.images={};
  const uploaded=await fetch(config.supabaseUrl+'/storage/v1'+spec.upload,{
    method:'PUT',redirect:'error',signal:AbortSignal.timeout(25000),
    headers:{apikey:config.supabaseKey,'Content-Type':'application/json'},body:JSON.stringify(receipt)
  }).catch(()=>null);
  if(!uploaded?.ok || !receipt.ok)return utils.build.failPlugin('Check the private Matrix TEST receipt.');
  utils.status.show({title:'Matrix and Founder walkthroughs passed',summary:'Verified the deployed files, both TEST sessions and all twelve Driver controls.'});
};
