// Only the review deploy can use this entry point. No branch deploys or functions.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {build,project} = require('./build.cjs');
const origin = 'https://deploy-preview-395--revitalizedacademy.netlify.app';
function preview(env,output) {
  assert(env.NETLIFY === 'true' && env.CONTEXT === 'deploy-preview' && env.REVIEW_ID === '395');
  assert(env.SITE_ID === 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06' && env.DEPLOY_PRIME_URL === origin);
  const refs = ['codex/rva-habits-plans-groups-ui-20261217','pull/395/head','refs/pull/395/head'];
  assert([env.HEAD,env.BRANCH].some(ref => refs.includes(ref)));
  assert(/^[a-f0-9]{40}$/.test(env.COMMIT_REF));
  assert(/^https:\/\/[a-f0-9]{24}--revitalizedacademy\.netlify\.app$/.test(env.DEPLOY_URL));
  if (fs.existsSync(output)) {
    const marker = path.join(output,'habits-groups-build.json');
    assert(path.basename(output)==='dist' && fs.realpathSync(output)===output && fs.lstatSync(marker).isFile());
    const previous=JSON.parse(fs.readFileSync(marker,'utf8'));
    assert(previous.project===project && previous.origin===origin);
    const backup=fs.mkdtempSync(path.join(path.dirname(output),'.staging-private-395-'));
    fs.renameSync(output,path.join(backup,'previous'));
  }
  const receipt=build(origin,output,env);
  fs.writeFileSync(path.join(output,'habits-groups-build.json'),JSON.stringify({
    project,origin,commit:env.COMMIT_REF,files:receipt.files+1
  })+'\n',{flag:'wx'});
}
module.exports={preview,origin};
if(require.main===module) preview(process.env,path.resolve(__dirname,'../../../dist'));
