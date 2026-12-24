'use strict';
const {readFileSync} = require('node:fs');

// Shared only by the three isolated billing previews. Read one fixed synthetic
// summary from this immutable deploy, never a customer route or a branch alias.
const previews = new Map([
  ['449', ['managed', 'dist/managed-setup', 'managed-setup-checks.json', 27]],
  ['450', ['gifts', 'dist/gift-checks', 'gift-acceptance.json', 39]],
  ['451', ['renewals', 'dist/managed-renewals', 'renewals-proof.json', 23]],
]);

exports.onSuccess = async ({utils}) => {
  const env = process.env;
  const [area, dir, name, minimum] = previews.get(env.REVIEW_ID) || [];
  if (!area || env.CONTEXT !== 'deploy-preview' ||
      (env.HEAD || env.BRANCH) !== 'codex/rva-' + area + '-ready-20261224' ||
      env.SITE_ID !== 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06' ||
      !/^[0-9a-f]{24}$/.test(env.DEPLOY_ID) ||
      env.DEPLOY_URL !== 'https://' + env.DEPLOY_ID + '--revitalizedacademy.netlify.app' ||
      env.DEPLOY_PRIME_URL !== 'https://deploy-preview-' + env.REVIEW_ID + '--revitalizedacademy.netlify.app') {
    return utils.build.failPlugin('Unexpected billing preview context');
  }
  const expected = readFileSync(dir + '/' + name);
  const summary = JSON.parse(expected);
  if (!/^[a-f0-9]{40}$/.test(env.COMMIT_REF || '') || summary.commit !== env.COMMIT_REF ||
      expected.length > 256 || !Number.isSafeInteger(summary.passed) || summary.passed < minimum ||
      summary.failed !== 0 || (area === 'gifts'
        ? summary.scope !== 'Synthetic gift and billing checks'
        : summary.synthetic !== true || summary.tests !== summary.passed)) {
    return utils.build.failPlugin('Synthetic checks did not pass');
  }
  const response = await fetch(env.DEPLOY_URL + '/' + name, {
    method:'GET', cache:'no-store', credentials:'omit', redirect:'error', signal:AbortSignal.timeout(15000),
  });
  const id = response.headers.get('x-nf-request-id');
  if (response.status !== 200 || !/^[A-Z0-9]{26}$/.test(id) ||
      !/^application\/json\b/i.test(response.headers.get('content-type') || '') ||
      !expected.equals(Buffer.from(await response.arrayBuffer()))) {
    return utils.build.failPlugin('Hosted synthetic summary does not match this build');
  }
  utils.status.show({title:'Verified hosted ' + area + ' checks',
    summary:summary.passed + ' passed, 0 failed. Static result matched. Request ' + id});
};
