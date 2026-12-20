'use strict';

const path = require('node:path');
const {config, deploymentGuard, portalPreview} = require('../config.cjs');
const {build, projectRef, reviewOrigin} = require('./build.cjs');

function buildReview(env, out) {
  const preview = portalPreview(env);
  if (preview?.review !== '396' || env.REVIEW_ID !== '396' ||
      env.CONTEXT !== 'deploy-preview' || env.DEPLOY_PRIME_URL !== reviewOrigin ||
      !/^[a-f0-9]{24}$/.test(env.DEPLOY_ID || '') ||
      env.DEPLOY_URL !== 'https://' + env.DEPLOY_ID + '--revitalizedacademy.netlify.app') {
    throw Error('Requires the unpublished RVA PR 396 preview');
  }
  const binding = config(env);
  deploymentGuard(binding, env);
  if (binding.projectRef !== projectRef || binding.appOrigin !== reviewOrigin ||
      binding.allowedOrigins.length !== 1) throw Error('PR 396 requires its isolated TEST binding');
  return build(out, binding.appOrigin, binding.supabaseKey, env.COMMIT_REF);
}
module.exports = {buildReview};
if (require.main === module) console.log(buildReview(process.env,path.resolve('dist/advocate-leads')));
