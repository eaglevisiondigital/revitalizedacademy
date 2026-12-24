'use strict';
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');

const reviews = new Map([
  ['449', ['managed','managed-setup','managed-setup-checks.json',35]],
  ['451', ['renewals','managed-renewals','renewals-proof.json',31]],
]);

function target(env) {
  const [area,folder,file,minimum] = reviews.get(env.REVIEW_ID) || [];
  if (!area || env.CONTEXT !== 'deploy-preview' ||
      (env.HEAD || env.BRANCH) !== 'codex/rva-'+area+'-ready-20261224' ||
      env.SITE_ID !== 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06' ||
      !/^[0-9a-f]{40}$/.test(env.COMMIT_REF || '') ||
      !/^[0-9a-f]{24}$/.test(env.DEPLOY_ID || '') ||
      env.DEPLOY_URL !== 'https://' + env.DEPLOY_ID + '--revitalizedacademy.netlify.app' ||
      env.DEPLOY_PRIME_URL !== 'https://deploy-preview-' + env.REVIEW_ID + '--revitalizedacademy.netlify.app') {
    throw Error('Unexpected subscription preview context');
  }
  return {area,dir:'dist/'+folder+'-'+env.DEPLOY_ID,file,minimum};
}

exports.onPreBuild = ({netlifyConfig}) => {
  // The unconfigured default never contains a website. Only a valid
  // preview can select a directory, and it cannot reuse a previous deploy.
  netlifyConfig.build.publish = target(process.env).dir;
};

exports.onSuccess = async ({utils,constants}) => {
  const {area,dir,file,minimum} = target(process.env);
  if (resolve(constants.PUBLISH_DIR) !== resolve(dir)) return utils.build.failPlugin('Incorrect publish directory');
  const expected = readFileSync(resolve(dir,file));
  const summary = JSON.parse(expected);
  if (summary.commit !== process.env.COMMIT_REF || expected.length > 256 ||
      !Number.isSafeInteger(summary.passed) || summary.passed < minimum ||
      summary.failed !== 0 || summary.synthetic !== true || summary.tests !== summary.passed) {
    return utils.build.failPlugin('Synthetic checks did not pass');
  }
  const response = await fetch(process.env.DEPLOY_URL+'/'+file, {
    method:'GET', cache:'no-store', credentials:'omit', redirect:'error', signal:AbortSignal.timeout(15000),
  });
  const id = response.headers.get('x-nf-request-id');
  if (response.status !== 200 || !/^[A-Z0-9]{26}$/.test(id) ||
      !/^application\/json\b/i.test(response.headers.get('content-type') || '') ||
      !expected.equals(Buffer.from(await response.arrayBuffer()))) {
    return utils.build.failPlugin('Hosted synthetic summary does not match this build');
  }
  utils.status.show({title:'Verified hosted '+area+' checks',
    summary:summary.passed+' passed, 0 failed. Static result matched. Request '+id});
};
