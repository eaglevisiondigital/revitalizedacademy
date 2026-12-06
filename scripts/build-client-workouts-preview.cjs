'use strict';

const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { build } = require('./build-site.cjs');
const { portalPreview } = require('./staging/config.cjs');

function buildWorkoutsPreview(env = process.env, output) {
  if (portalPreview(env)?.name !== 'client-workouts' || env.CONTEXT !== 'deploy-preview') {
    throw new Error('The Workouts build requires the PR #292 Deploy Preview.');
  }
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: path.resolve(__dirname, '..'), encoding: 'utf8'
  }).trim();
  if (env.COMMIT_REF !== commit) {
    throw new Error('The Workouts preview build requires the exact checked-out commit.');
  }
  return build(env, output);
}

module.exports = { buildWorkoutsPreview };
if (require.main === module) console.log(buildWorkoutsPreview());
