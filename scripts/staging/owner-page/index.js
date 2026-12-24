'use strict';
const {randomUUID} = require('node:crypto');

// Probe only the immutable #445 preview. No real session, application key,
// production host or payment endpoint is used by this acceptance check.
exports.onSuccess = async ({utils}) => {
  const env = process.env;
  const origin = env.DEPLOY_URL;
  if (env.CONTEXT !== 'deploy-preview' || env.REVIEW_ID !== '445' ||
      env.SITE_ID !== 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06' ||
      !/^[0-9a-f]{24}$/.test(env.DEPLOY_ID) ||
      origin !== 'https://' + env.DEPLOY_ID + '--revitalizedacademy.netlify.app' ||
      env.DEPLOY_PRIME_URL !== 'https://deploy-preview-445--revitalizedacademy.netlify.app') {
    return utils.build.failPlugin('Unexpected preview context.');
  }
  const checks = [];
  const fixture = 'Bearer ' + randomUUID();
  for (const [method, headers] of [
    ['GET', {'Sec-Fetch-Site': 'none', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document'}],
    ['POST', {Origin: origin, 'Sec-Fetch-Site': 'same-origin', Authorization: fixture}],
  ]) {
    const res = await fetch(origin + '/portal/payment-binding/', {
      method, headers, redirect: 'error', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(15000),
    });
    const bytes = (await res.arrayBuffer()).byteLength;
    const id = res.headers.get('x-nf-request-id');
    if (res.status !== 404 || bytes !== 0 || !res.headers.get('cache-control')?.includes('no-store') ||
        res.headers.get('x-frame-options') !== 'DENY' || !/^[A-Z0-9]{26}$/.test(id)) {
      return utils.build.failPlugin('Expected an empty, uncacheable denial from the preview page for ' + method);
    }
    checks.push(method + ' 404, 0 bytes, ' + id);
  }
  utils.status.show({title: 'Private page denied on preview', summary: checks.join(' / ')});
};
