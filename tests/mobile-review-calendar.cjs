'use strict';
// Exercise the real #389 build with a dummy publishable key and no network access.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { createHash } = require('node:crypto');
const { branch, build } = require('../scripts/build-mobile-review.cjs');
const env = {
  NETLIFY:'true', CONTEXT:'deploy-preview', REVIEW_ID:'389', HEAD:branch,
  SITE_ID:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06', COMMIT_REF:'f'.repeat(40),
  DEPLOY_PRIME_URL:'https://deploy-preview-389--revitalizedacademy.netlify.app',
  DEPLOY_URL:'https://' + 'a'.repeat(24) + '--revitalizedacademy.netlify.app',
  RVA_R12_PREVIEW_PUBLISHABLE_KEY:'sb_publishable_fixture',
};

test('calendar build accepts only #389 in deploy preview with a public key',t=>{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'mobile-review-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const dist = path.join(dir,'dist');
  for (const invalid of [
    { CONTEXT:'production' }, { REVIEW_ID:'390' }, { HEAD:'main' }, { SITE_ID:'other' },
    { RVA_R12_PREVIEW_PUBLISHABLE_KEY:'sb_secret_fixture' },
    { DEPLOY_PRIME_URL:'https://invalid.example' },
  ]) {
    assert.throws(()=> build({...env,...invalid},dist));
    assert.equal(fs.existsSync(dist),false);
  }
  const result = build(env,dist);
  const read = f=>fs.readFileSync(path.join(dist,f),'utf8');
  const receipt = JSON.parse(read('mobile-proof.json'));
  assert.equal(receipt.calendarSource,'8b8002d1a5d78ad83dd85e3ccc41572ce6ac870e');
  assert.equal(receipt.project,'ferlxtisjxdvkjkgkqiy');
  assert.equal(result.environment,'staging');
  assert.match(read('_headers'),/connect-src 'self' https:\/\/ferlxtisjxdvkjkgkqiy\.supabase\.co;/);
  assert.match(read('runtime-config.js'),/"paymentMode":"synthetic"/);
  for (const [file,hash] of Object.entries(receipt.hashes)) {
    assert.equal(createHash('sha256').update(fs.readFileSync(path.join(dist,file))).digest('hex'),hash,file);
  }
  for (const page of ['portal','member/app','member/community','member/challenges','member/habits',
    'member/program-library','member/nutrition','member/nutrition/summary']) {
    const html = read(page+'/index.html');
    assert.equal(html.split('src="/member/navigation/local-day.js"').length,2,page);
    assert.doesNotMatch(html,/previews\/local-day|sample\.js/);
  }
  for (const page of ['mission','habits','diary','summary']) {
    const html = read('previews/local-day/'+page+'/index.html');
    assert.equal(html.split('src="/previews/local-day/local-day.js"').length,2,page);
    assert.doesNotMatch(html,/runtime-config|member\/navigation\/local-day/);
    assert.match(html,/connect-src 'none'/);
  }
  for (const [file, hash] of Object.entries(require('./fixtures/mobile-clock/hashes.json'))) {
    const source = fs.readFileSync(path.resolve(__dirname,'..',file));
    assert.equal(createHash('sha256').update(source).digest('hex'),hash,file);
  }
  assert.equal(read('previews/local-day/member-barcode-scanner.js'), read('member/nutrition/member-barcode-scanner.js'));
  assert.match(read('member/app/client-shell.js'),/justyn_test_member_access/);
  const paid = read('previews/paid-mission/client-shell.js');
  assert.match(paid,/member_paid_access_allowed/);
  assert.match(paid,/get_my_client_dashboard/);
  assert.doesNotMatch(paid,/justyn_test_/);
  assert.equal(paid,fs.readFileSync(path.resolve(__dirname,'../member/app/client-shell.js'),'utf8'));
  assert.equal(read('previews/paid-mission/index.html'),read('member/app/index.html')
    .replace('/member/app/client-shell.js','/previews/paid-mission/client-shell.js'));
  assert.match(read('member/app/health-mission.js'),/get_my_health_mission.*p_time_zone/);
  assert.match(read('member/nutrition/diary.js'),/get_my_client_nutrition.*p_time_zone/);
  assert.match(read('member/challenges/page.mjs'),/p_time_zone/);
});
