'use strict';
const {randomUUID} = require('node:crypto');

// Independent static billing previews have no callable functions. Select
// their verifier only for the explicitly registered review numbers.
const staticReview = () => ['449','450','451'].includes(process.env.REVIEW_ID);


// Only the immutable diagnostic preview. No real session or production URL.
exports.onSuccess = async ({utils}) => {
  if (staticReview()) return require("./static-billing.cjs").onSuccess({utils});
  const env = process.env;
  const origin = env.DEPLOY_URL;
  const statusReview = [
    'codex/rva-owner-binding-status-20261224',
    'codex/rva-owner-binding-structure-20261224',
  ].includes(env.HEAD || env.BRANCH);
  if (env.CONTEXT !== 'deploy-preview' || (!statusReview && env.REVIEW_ID !== '445') ||
      !/^[1-9][0-9]*$/.test(env.REVIEW_ID || '') ||
      env.SITE_ID !== 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06' ||
      !/^[0-9a-f]{24}$/.test(env.DEPLOY_ID) ||
      origin !== 'https://' + env.DEPLOY_ID + '--revitalizedacademy.netlify.app' ||
      env.DEPLOY_PRIME_URL !== 'https://deploy-preview-' + env.REVIEW_ID + '--revitalizedacademy.netlify.app') {
    return utils.build.failPlugin('Unexpected preview context.');
  }
  const checks = [];
  const fixture = 'Bearer ' + randomUUID();
  const page = '/portal/payment-binding/';
  const post = {Origin: origin, 'Sec-Fetch-Site': 'same-origin', Authorization: fixture};
  const probes = [
    [page, 'GET', {'Sec-Fetch-Site': 'none', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document'}],
    [page, 'POST', post],
  ];
  if (statusReview) probes.push(['/api/owner/payment-binding', 'POST', post]);
  for (const [path, method, headers] of probes) {
    const res = await fetch(origin + path, {
      method, headers, redirect: 'error', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(15000),
    });
    const bytes = (await res.arrayBuffer()).byteLength;
    const id = res.headers.get('x-nf-request-id');
    if (res.status !== 404 || bytes !== 0 || !res.headers.get('cache-control')?.includes('no-store') ||
        (path === page && res.headers.get('x-frame-options') !== 'DENY') || !/^[A-Z0-9]{26}$/.test(id)) {
      return utils.build.failPlugin('Expected an empty, uncacheable denial for ' + method + ' ' + path);
    }
    checks.push(method + ' ' + path + ' 404, 0 bytes, ' + id);
  }
  utils.status.show({title: 'Private routes denied on preview', summary: checks.join(' / ')});
};
