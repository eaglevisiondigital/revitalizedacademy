'use strict';
const {createHash} = require('node:crypto');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');

async function verify(url, bytes, mime) {
  const response = await fetch(url, {
    method: 'GET', cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(15000),
  });
  const id = response.headers.get('x-nf-request-id');
  if (response.status !== 200 || !/^[A-Z0-9]{26}$/.test(id) ||
      !mime.test(response.headers.get('content-type') || '') ||
      !bytes.equals(Buffer.from(await response.arrayBuffer()))) {
    throw Error('Static invoice preview response did not match the build');
  }
  return id;
}

exports.onSuccess = async ({utils, constants}) => {
  const env = process.env;
  const dir = resolve('dist/review-invoice');
  if (env.CONTEXT !== 'deploy-preview' || env.REVIEW_ID !== '455' ||
      (env.HEAD || env.BRANCH) !== 'codex/rva-enrollment-invoice-20261224' ||
      env.SITE_ID !== 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06' ||
      !/^[0-9a-f]{40}$/.test(env.COMMIT_REF || '') || !/^[0-9a-f]{24}$/.test(env.DEPLOY_ID || '') ||
      env.DEPLOY_URL !== 'https://' + env.DEPLOY_ID + '--revitalizedacademy.netlify.app' ||
      env.DEPLOY_PRIME_URL !== 'https://deploy-preview-' + env.REVIEW_ID + '--revitalizedacademy.netlify.app' ||
      resolve(constants.PUBLISH_DIR) !== dir) {
    return utils.build.failPlugin('Unexpected invoice preview context');
  }
  const proof = readFileSync(resolve(dir, 'invoice-proof.json'));
  const modulePath = 'portal/portal-invoices.js';
  const invoice = readFileSync(resolve(dir, modulePath));
  const result = JSON.parse(proof);
  if (result.commit !== env.COMMIT_REF || result.synthetic !== true || proof.length > 512 ||
      !Number.isSafeInteger(result.tests) || result.tests < 5 || result.tests !== result.passed ||
      result.failed !== 0 || JSON.stringify(result.passedCADCents) !== '[9900,26700,47400,82800]' ||
      !invoice.equals(readFileSync(resolve(modulePath))) ||
      result.invoiceSha256 !== createHash('sha256').update(invoice).digest('hex')) {
    return utils.build.failPlugin('The invoice module or test results differ from the reviewed build');
  }
  const pageId = await verify(env.DEPLOY_URL + '/', readFileSync(resolve(dir, 'index.html')), /^text\/html\b/i);
  for (const file of ['demo.js', 'js/foundations-pricing.js']) {
    await verify(env.DEPLOY_URL + '/' + file, readFileSync(resolve(dir, file)), /^(application|text)\/javascript\b/i);
  }
  const summaryId = await verify(env.DEPLOY_URL + '/invoice-proof.json', proof, /^application\/json\b/i);
  const scriptId = await verify(env.DEPLOY_URL + '/' + modulePath, invoice, /^(application|text)\/javascript\b/i);
  const {verifyDrafts} = await import('../invoice-db/probe.mjs');
  const {requestIds} = await verifyDrafts(env.COMMIT_REF, env.DEPLOY_ID, fetch);
  utils.status.show({title: 'Verified four persisted TEST invoice drafts',
    summary: result.passed + ' synthetic checks passed. Page request ' + pageId + ', proof request ' + summaryId +
      ', invoice script request ' + scriptId + ', read-only PostgreSQL read request ' + requestIds.at(-1)});
};
