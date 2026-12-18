// Only the review deploy can use this entry point. No branch deploys or functions.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {build,project} = require('./build.cjs');
const origin = 'https://deploy-preview-395--revitalizedacademy.netlify.app';
function reviewContext(env) {
  assert(env.NETLIFY === 'true' && env.CONTEXT === 'deploy-preview' && env.REVIEW_ID === '395');
  assert(env.SITE_ID === 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06' && env.DEPLOY_PRIME_URL === origin);
  const refs = ['codex/rva-habits-plans-groups-ui-20261217','pull/395/head','refs/pull/395/head'];
  assert([env.HEAD,env.BRANCH].some(ref => refs.includes(ref)));
  assert(/^[a-f0-9]{40}$/.test(env.COMMIT_REF));
  assert(/^https:\/\/[a-f0-9]{24}--revitalizedacademy\.netlify\.app$/.test(env.DEPLOY_URL));
}
function preview(env,output) {
  reviewContext(env);
  // Netlify can retain the publish directory from the preceding PR build.
  // Keep it intact outside dist and swap only after a clean build succeeds.
  const parent=path.dirname(output);
  assert(path.basename(output)==='dist' && fs.realpathSync(parent)===parent);
  const stage=fs.mkdtempSync(path.join(parent,'.staging-private-395-'));
  const ready=path.join(stage,'dist');
  const receipt=build(origin,ready,env);
  fs.writeFileSync(path.join(ready,'habits-groups-build.json'),JSON.stringify({
    project,origin,commit:env.COMMIT_REF,files:receipt.files+1
  })+'\n',{flag:'wx'});
  if (fs.existsSync(output)) {
    assert(fs.lstatSync(output).isDirectory());
    fs.renameSync(output,path.join(stage,'previous'));
  }
  fs.renameSync(ready,output);
}
module.exports={preview,origin,reviewContext};
if(require.main===module) preview(process.env,path.resolve(__dirname,'../../../dist'));
