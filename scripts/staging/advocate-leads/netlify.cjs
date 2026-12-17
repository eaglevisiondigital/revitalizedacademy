'use strict';

const path = require('node:path');
const {build} = require('./build.cjs');

function buildReview(env, out) {
  const review = env.REVIEW_ID;
  const alias = 'https://deploy-preview-' + review + '--revitalizedacademy.netlify.app';
  const branch = 'codex/rva-advocate-leads-20261217';
  if (env.CONTEXT !== 'deploy-preview' || env.SITE_ID !== 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06' ||
      !/^[1-9]\d*$/.test(review || '') || env.DEPLOY_PRIME_URL !== alias ||
      ![env.HEAD, env.BRANCH].includes(branch) || !/^[a-f0-9]{24}$/.test(env.DEPLOY_ID || '') ||
      env.DEPLOY_URL !== 'https://' + env.DEPLOY_ID + '--revitalizedacademy.netlify.app') {
    throw Error('Requires this lead review on an unpublished RVA pull request preview');
  }
  return build(out,env.DEPLOY_URL,env.RVA_R12_PREVIEW_PUBLISHABLE_KEY,alias);
}
module.exports = {buildReview};
if (require.main === module) console.log(buildReview(process.env,path.resolve('dist/advocate-leads')));
