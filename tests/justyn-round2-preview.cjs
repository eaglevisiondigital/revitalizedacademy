'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {guard}=require('../scripts/staging/justyn-round2/acceptance.cjs');
const {config,deploymentGuard}=require('../scripts/staging/config.cjs');

const env={
  NETLIFY:'true',CONTEXT:'deploy-preview',REVIEW_ID:'343',
  SITE_ID:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',HEAD:'codex/justyn-round2-20261214',
  DEPLOY_PRIME_URL:'https://deploy-preview-343--revitalizedacademy.netlify.app',
  DEPLOY_URL:'https://'+'a'.repeat(24)+'--revitalizedacademy.netlify.app',
  COMMIT_REF:'e'.repeat(40),RVA_R12_PREVIEW_PUBLISHABLE_KEY:'sb_publishable_fixture',
};
const spec={owner:'1'.repeat(64),member:'2'.repeat(64),links:{challenges:'sample'},cases:['challenges'],sha:env.COMMIT_REF};
const receipt={...env,RVA343_ACCEPTANCE:JSON.stringify(spec)};
test('The TEST build accepts only the PR, site, project and unpublished deploy URL together',()=>{
  const c=config(env);
  assert.equal(c.projectRef,'ferlxtisjxdvkjkgkqiy');
  assert.equal(c.paymentMode,'synthetic');
  deploymentGuard(c,env);
  for (const patch of [{REVIEW_ID:'338'},{CONTEXT:'production'},{SITE_ID:'other'}, {HEAD:'main'},
    {DEPLOY_PRIME_URL:'https://revitalizedacademy.com'}, {DEPLOY_URL:'https://revitalizedacademy.com'}]) {
    assert.throws(()=>config({...env,...patch}));
  }
  assert.throws(()=>deploymentGuard({...c,paymentMode:'existing'},env));
  assert.throws(()=>deploymentGuard({...c,projectRef:'different'},env));
});
test('The hosted walkthrough requires the intended branch, exact commit and allowed case names',()=>{
  assert.deepEqual(guard(receipt),spec);
  for (const patch of [{REVIEW_ID:'338'},{COMMIT_REF:'c'.repeat(40)},{CONTEXT:'production'},
    {HEAD:'main'},{NETLIFY:'false'},{DEPLOY_PRIME_URL:'https://revitalizedacademy.com'},{SITE_ID:'other'}]) {
    assert.throws(()=>guard({...receipt,...patch}));
  }
  for(const patch of [{owner:'invalid'},{cases:[]},{cases:['../case']},{links:{}}]){
    assert.throws(()=>guard({...receipt,RVA343_ACCEPTANCE:JSON.stringify({...spec,...patch})}));
  }
});
