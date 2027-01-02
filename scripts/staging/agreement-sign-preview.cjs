'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {resolve} = require('../../js/environment.js');

module.exports = function preview(env, output) {
  const appOrigin = 'https://deploy-preview-476--revitalizedacademy.netlify.app';
  const {projectRef} = require('../../config/enrollment-payment-preview.json');
  const supabaseUrl = 'https://' + projectRef + '.supabase.co';
  assert.equal(env.CONTEXT, 'deploy-preview');
  assert.equal(env.SITE_ID, 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06');
  assert.equal(env.REVIEW_ID, '476');
  assert.equal(env.DEPLOY_PRIME_URL, appOrigin);
  assert.match(env.COMMIT_REF, /^[a-f0-9]{40}$/);
  const config = resolve({appOrigin, supabaseUrl, environment:'staging', paymentMode:'synthetic',
    supabaseKey: env.RVA_R12_PREVIEW_PUBLISHABLE_KEY});
  // Rebuild from a clean preview directory even on a cached Netlify worker.
  const previewDir = path.resolve(__dirname, '../../dist/agreement-preview');
  if (path.resolve(output) === previewDir) fs.rmSync(previewDir, {recursive:true, force:true});
  const write = (file, data) => {
    const target = path.join(output, file);
    fs.mkdirSync(path.dirname(target), {recursive:true});
    fs.writeFileSync(target, data, {flag:'wx'});
  };
  const allowed = require('../../config/public-files.json');
  for (const file of ['member/onboarding/index.html','member/onboarding/onboarding.js',
    'member/onboarding/onboarding.css','js/environment.js','js/foundations-pricing.js',
    'css/review-standard.css','assets/images/revitalized-logo-dark-approved-v69.png']) {
    assert(allowed.includes(file));
    const data = fs.readFileSync(path.join(__dirname,'../..',file));
    write(file, file.endsWith('.html') ? data.toString().replace(
      'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4/dist/umd/supabase.min.js','/js/supabase.js') : data);
  }
  write('js/supabase.js', fs.readFileSync(path.join(__dirname,'../../node_modules/@supabase/supabase-js/dist/umd/supabase.js')));
  write('runtime-config.js', 'window.RVA_PUBLIC_CONFIG = '+JSON.stringify(config)+';');
  write('agreement-build.json', JSON.stringify({projectRef,commit:env.COMMIT_REF}));
  write('_headers', '/*\n  Cache-Control: no-store\n  X-Robots-Tag: noindex\n  Referrer-Policy: no-referrer\n');
};
