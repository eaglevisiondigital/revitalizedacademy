'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {build} = require('../scripts/build-site.cjs');

test('PR 412 serves staff and member pages on TEST with normal access checks', t => {
  const base = fs.mkdtempSync(path.join(__dirname,'../.staging-private-338-groups-'));
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
  const out = path.join(base,'dist');
  const env = {
    NETLIFY:'true', CONTEXT:'deploy-preview', SITE_ID:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',
    REVIEW_ID:'412', HEAD:'codex/rva-group-programming-20261220', COMMIT_REF:'a'.repeat(40),
    DEPLOY_PRIME_URL:'https://deploy-preview-412--revitalizedacademy.netlify.app',
    DEPLOY_URL:'https://'+'a'.repeat(24)+'--revitalizedacademy.netlify.app',
    RVA_R12_PREVIEW_PUBLISHABLE_KEY:'sb_publishable_fixture'
  };
  for (const changes of [{REVIEW_ID:'413'},{CONTEXT:'production'},{HEAD:'other'},
    {DEPLOY_PRIME_URL:'https://revitalizedacademy.com'},{RVA_R12_PREVIEW_PUBLISHABLE_KEY:'not-public'}]) {
    assert.throws(()=>build({...env,...changes},out));
    assert.equal(fs.existsSync(out),false);
  }
  assert.equal(build(env,out).project,'ferlxtisjxdvkjkgkqiy');
  const read=file=>fs.readFileSync(path.join(out,file),'utf8');
  const config=JSON.parse(read('runtime-config.js').trim().slice('window.RVA_PUBLIC_CONFIG='.length,-1));
  assert.equal(config.hhlClassGroupsPreview,true);
  assert.equal(config.appOrigin,env.DEPLOY_PRIME_URL);
  assert.equal(config.supabaseUrl,'https://ferlxtisjxdvkjkgkqiy.supabase.co');
  assert.equal(config.paymentMode,'synthetic');
  for (const file of ['portal/health-hope-live.js','portal/portal-dashboard-switcher.js',
    'member/profile-photo/profile-photo.js','member/events/events.js']) {
    assert.equal(read(file),fs.readFileSync(path.join(__dirname,'..',file),'utf8'));
  }
  for (const file of ['portal/health-hope-live.html','member/events/index.html']) {
    assert.match(read(file),/src="\/js\/supabase.min.js"/);
  }
  assert.doesNotMatch(read('member/events/events.js'),/hhl_test_member_events|justyn_test_member_access/);
  assert.doesNotMatch(read('_redirects'),/functions/);
});
