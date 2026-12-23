'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { join } = require('node:path');
const { guard } = require('./build.cjs');

test('only the food-search branch on this site’s matching PR preview may publish the sample', () => {
  const output = join(__dirname, '../../../dist');
  const env = {
    NETLIFY: 'true', CONTEXT: 'deploy-preview', HEAD: 'codex/rva-food-search-20261223',
    SITE_ID: 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06', REVIEW_ID: '430',
    DEPLOY_ID: 'a'.repeat(24), COMMIT_REF: 'b'.repeat(40),
    DEPLOY_PRIME_URL: 'https://deploy-preview-430--revitalizedacademy.netlify.app',
    DEPLOY_URL: 'https://' + 'a'.repeat(24) + '--revitalizedacademy.netlify.app',
  };
  guard(env, output);
  guard({ ...env, HEAD: 'refs/pull/430/head' }, output);
  assert.throws(() => guard(env, join(output, '..')));
  for (const [key, value] of Object.entries({
    CONTEXT: 'production', HEAD: 'main', NETLIFY: 'false', SITE_ID: 'different',
    REVIEW_ID: '321', DEPLOY_ID: 'b'.repeat(24), COMMIT_REF: 'main',
    DEPLOY_URL: 'https://revitalizedacademy.netlify.app',
    DEPLOY_PRIME_URL: 'https://deploy-preview-124--revitalizedacademy.netlify.app',
  })) {
    assert.throws(() => guard({ ...env, [key]: value }, output), key);
  }
});
