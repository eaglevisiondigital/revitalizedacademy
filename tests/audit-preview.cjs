'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {build}=require('../scripts/build-justyn-preview.cjs');
test('the review packages only TEST assets and public signer configuration', t => {
  const env={
    NETLIFY:'true', CONTEXT:'deploy-preview', REVIEW_ID:'394',
    SITE_ID:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06', HEAD:'codex/rva-audit-followon-20261217',
    COMMIT_REF:'d'.repeat(40), DEPLOY_URL:'https://'+'a'.repeat(24)+'--revitalizedacademy.netlify.app',
    DEPLOY_PRIME_URL:'https://deploy-preview-394--revitalizedacademy.netlify.app',
    RVA_R12_PREVIEW_PUBLISHABLE_KEY:'sb_publishable_test', RVA_BUNNY_STREAM_EMBED_TOKEN_KEY:'nonpublic-fixture',
  };
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rva-audit-test-'));
  const binding=path.join(__dirname,'../netlify/audit-preview-functions/_shared/binding.mjs');
  const before=fs.existsSync(binding)?fs.readFileSync(binding):null;
  t.after(()=>{fs.rmSync(dir,{recursive:true,force:true});if(before)fs.writeFileSync(binding,before);else fs.rmSync(binding,{force:true})});
  const out=path.join(dir,'dist');
  for(const delta of [{CONTEXT:'production'},{REVIEW_ID:'393'},{HEAD:'main'},{DEPLOY_URL:'https://revitalizedacademy.com'},
    {SITE_ID:'other'},{RVA_R12_PREVIEW_PUBLISHABLE_KEY:'sb_secret_invalid'}]) assert.throws(()=>build({...env,...delta},out));
  assert.equal(build(env,out).project,'ferlxtisjxdvkjkgkqiy');
  const read=f=>fs.readFileSync(path.join(out,f),'utf8');
  assert.match(read('_headers'),/frame-src https:\/\/iframe.mediadelivery.net/);
  assert.match(read('member/courses/lesson/player.js'),/functions\/course-playback/);
  for (const file of ['member/courses/holistic-clarity-justyn-elle.png', 'assets/images/approved-hero-justyn-elle.png']) {
    assert.deepEqual(fs.readFileSync(path.join(out,file)), fs.readFileSync(path.join(__dirname,'..',file)));
  }
  assert.match(read('member/navigation/local-day.js'),/timeZone/);
  assert.match(read('member/ai-coach/ai-coach.js'),/search_my_advisor_knowledge/);
  assert.match(read('portal/index.html'),/portal-client-plans.js/);
  assert.match(read('portal/scheduling.html'),/scheduling-session.js/);
  assert.match(read('member/courses/catalog.js'),/enroll_my_available_course/);
  assert.match(read('member/app/client-shell.js'),/member_paid_access_allowed/);
  assert.match(fs.readFileSync(binding,'utf8'),/export const immutable=/);
  for(const f of ['runtime-config.js','justyn-preview-build.json'])assert.doesNotMatch(read(f),/nonpublic-fixture|voalfpxiyznnqfcqcymd/);
  assert.doesNotMatch(fs.readFileSync(binding,'utf8'),/nonpublic-fixture|voalfpxiyznnqfcqcymd/);
  assert(!fs.existsSync(path.join(out,'netlify')));
});
