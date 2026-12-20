'use strict';

const fs = require('node:fs');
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

// Netlify can restore the last review output. Build separately and replace
// only a recognized TEST bundle, without carrying over any stale assets.
function publishReview(env, root) {
  const output = path.join(root, 'advocate-review-dist');
  const scratch = fs.mkdtempSync(path.join(root, '.staging-private-338-advocate-'));
  const candidate = path.join(scratch, 'candidate');
  const marker = buildReview(env, candidate);
  if (fs.existsSync(output)) {
    const previous = path.join(output, 'public', 'advocate-leads-build.json');
    if (fs.realpathSync(previous) !== previous ||
        JSON.parse(fs.readFileSync(previous, 'utf8')).projectRef !== projectRef) {
      throw Error('Unexpected previous advocate preview');
    }
    fs.renameSync(output, path.join(scratch, 'previous'));
  }
  fs.renameSync(candidate, output);
  return marker;
}

module.exports = {buildReview, publishReview};
if (require.main === module) console.log(publishReview(process.env, path.resolve(__dirname, '../../..')));
