'use strict';

// Check the public static files of this immutable deploy. No account, session,
// secret or user data is involved in the Netlify build check.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

exports.onSuccess = async ({ constants, utils }) => {
  const { CONTEXT, REVIEW_ID, SITE_ID, DEPLOY_URL, DEPLOY_ID, COMMIT_REF } = process.env;
  const output = path.resolve(constants.PUBLISH_DIR);
  assert.equal(CONTEXT, 'deploy-preview');
  assert.equal(REVIEW_ID, '462');
  assert.equal(SITE_ID, 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06');
  assert.match(DEPLOY_ID, /^[a-f0-9]{24}$/);
  assert.equal(DEPLOY_URL, 'https://' + DEPLOY_ID + '--revitalizedacademy.netlify.app');
  assert.equal(output, path.resolve('dist/mission-editor'));
  const manifest = 'mission-editor-build.json';
  const receipt = JSON.parse(fs.readFileSync(path.join(output, manifest), 'utf8'));
  assert.equal(receipt.commit, COMMIT_REF);
  assert.equal(receipt.projectRef, 'ferlxtisjxdvkjkgkqiy');
  const paths = [manifest, 'runtime-config.js', 'portal/', 'member/', 'member/app/',
    'portal/v3-founder-review/founder.js', 'portal/portal-health-mission.js', 'member/app/health-mission.js'];
  for (const file of paths) {
    const expected = fs.readFileSync(path.join(output, file.endsWith('/') ? file + 'index.html' : file));
    const response = await fetch(DEPLOY_URL + '/' + file, {
      redirect: 'error', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(15000)
    });
    if (!response.ok || !expected.equals(Buffer.from(await response.arrayBuffer()))) {
      return utils.build.failPlugin('The deployed TEST file differs from the build at ' + file);
    }
  }
  utils.status.show({ title: 'RVA editor preview files verified', summary: 'Eight hosted files matched ' + COMMIT_REF });
};
