'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {build} = require('../scripts/build-site.cjs');
const audit = require('../scripts/staging/audit-followon.cjs');
const env = {
  NETLIFY:'true', CONTEXT:'deploy-preview', HEAD:'codex/rva-audit-followon-20261220',
  SITE_ID:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06', REVIEW_ID:'9999', COMMIT_REF:'a'.repeat(40),
  DEPLOY_PRIME_URL:'https://deploy-preview-9999--revitalizedacademy.netlify.app'
};

test('foreign build metadata cannot package the audit',t=>{
  const temp = fs.mkdtempSync(path.join(os.tmpdir(),'rva-audit-reject-'));
  t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
  const dir = path.join(temp,'dist');
  for (const override of [{HEAD:'other'}, {SITE_ID:'other'}, {CONTEXT:'branch-deploy'},
    {NETLIFY:'false'}, {COMMIT_REF:'1234567'}, {REVIEW_ID:'9998'}, {DEPLOY_PRIME_URL:'https://example.invalid'}]) {
    assert.throws(()=>audit.build({...env,...override},dir));
    assert(!fs.existsSync(dir));
  }
});

test('audit preview packages only staging routes and verified preview artifacts',t=>{
  const temp = fs.mkdtempSync(path.join(os.tmpdir(),'rva-audit-build-'));
  t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
  const dir = path.join(temp,'dist');
  const read = file=>fs.readFileSync(path.join(dir,file),'utf8');
  build(env,dir);
  const projectRef = 'bvooallokgfktssadsrv';
  assert.deepEqual(JSON.parse(read('justyn-preview-build.json')),{commit:env.COMMIT_REF,projectRef});
  const config = JSON.parse(read('runtime-config.js').split('=',2)[1].trim().slice(0,-1));
  assert.equal(config.projectRef,projectRef);
  assert.deepEqual(config.fallbackOrigins,[env.DEPLOY_PRIME_URL]);
  for (const page of ['portal','member/onboarding','member/app','member/intake','member/progress','member/courses','member/program-library']) {
    const html=read(page+'/index.html');
    assert.match(html,/src="\/js\/supabase.min.js"/);
    for(const [,url] of html.matchAll(/<(?:script|link) [^>]*?(?:src|href)="([^"?]+)/g)){
      const resolved=new URL(url,env.DEPLOY_PRIME_URL+'/'+page+'/');
      assert.equal(resolved.origin,env.DEPLOY_PRIME_URL);
      assert(fs.existsSync(path.join(dir,resolved.pathname)),resolved.pathname);
    }
  }
  assert.match(read('member/program-library/index.html'),/id="client-section-title">My Program</);
  assert.match(read('member/program-library/index.html'),/data-rva-dock="book"/);
  assert.match(read('previews/wins-import/index.html'),/connect-src 'none'/);
  assert.match(read('previews/isolated-sdk/index.html'),/supabase-2\.120\.1\.js" integrity="sha384-/);
  assert.match(read('member/navigation/supabase-2.120.1.LICENSE.txt'),/MIT/);
  assert(read('member/navigation/supabase-2.120.1.js').length>10000);
  assert.match(read('member/app/client-shell.js'),/member_paid_access_allowed/);
  assert(!fs.existsSync(path.join(dir,'supabase')));
  assert(!fs.existsSync(path.join(dir,'netlify')));
  assert.throws(()=>build(env,dir));
});
