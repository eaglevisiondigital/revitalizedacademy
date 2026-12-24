'use strict';

// The preceding offline build command writes this one aggregate result.
// Check the immutable preview without a session, cookies or a response dump.
exports.onSuccess = async ({utils}) => {
  const env = process.env;
  const review = {
    '449': ['managed', 'managed-setup-checks.json', 27],
    '450': ['gifts', 'gift-acceptance.json', 39],
    '451': ['renewals', 'renewals-proof.json', 23],
  }[env.REVIEW_ID];
  if (!review || env.CONTEXT !== 'deploy-preview' ||
      (env.HEAD || env.BRANCH) !== 'codex/rva-' + review[0] + '-ready-20261224' ||
      env.SITE_ID !== 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06' ||
      !/^[0-9a-f]{24}$/.test(env.DEPLOY_ID) ||
      env.DEPLOY_URL !== 'https://' + env.DEPLOY_ID + '--revitalizedacademy.netlify.app' ||
      env.DEPLOY_PRIME_URL !== 'https://deploy-preview-' + env.REVIEW_ID + '--revitalizedacademy.netlify.app') {
    return utils.build.failPlugin('Unexpected billing preview context');
  }
  const [area, name, minimum] = review;
  const res = await fetch(env.DEPLOY_URL + '/' + name, {
    method: 'GET', redirect: 'error', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(15000),
  });
  const id = res.headers.get('x-nf-request-id');
  if (res.status !== 200 || !/^[A-Z0-9]{26}$/.test(id)) {
    return utils.build.failPlugin('Missing hosted test result');
  }
  const result = await res.json();
  if (!Number.isSafeInteger(result.passed) || result.passed < minimum || result.failed !== 0 ||
      (area === 'gifts' ? result.scope !== 'Synthetic gift and billing checks'
        : result.synthetic !== true || result.tests !== result.passed)) {
    return utils.build.failPlugin('Invalid hosted test counts');
  }
  utils.status.show({title:'Verified hosted ' + area + ' checks',
    summary:result.passed + ' passed, 0 failed. Request ' + id});
};
