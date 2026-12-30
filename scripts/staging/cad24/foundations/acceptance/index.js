'use strict';
// Hosted HTML journey. Only the exact unpublished deployment that just built.
// No credentials, external redirects, real people, payment methods or ledger.
const {strict:assert}=require('node:assert');
const {resolve}=require('node:path');
exports.onSuccess=async ({utils,constants})=>{
 const e=process.env,origin=e.DEPLOY_URL;
 if(e.CONTEXT!=='deploy-preview'||e.REVIEW_ID!=='471'||(e.HEAD||e.BRANCH)!=='codex/rva-cad24-1373228-preview-20261229'||
    e.SITE_ID!=='ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06'||!/^[a-f0-9]{24}$/.test(e.DEPLOY_ID)||
    !/^[a-f0-9]{40}$/.test(e.COMMIT_REF)||origin!=='https://'+e.DEPLOY_ID+'--revitalizedacademy.netlify.app'||
    resolve(constants.PUBLISH_DIR)!==resolve('dist/cad24'))return utils.build.failPlugin('Unexpected TEST preview context');
 const root=origin+'/foundations-test/';
 const rows=[];
 let stage='start',check='context';
 async function read(url,cookie,body,expected=200){
   check='request';
   assert.ok(url.startsWith(root));
   const send=()=>fetch(url,{method:body?'POST':'GET',body,cache:'no-store',redirect:'manual',
     signal:AbortSignal.timeout(15000),headers:{...(cookie?{cookie}:{}),
     ...(body?{origin,'content-type':'application/x-www-form-urlencoded'}:{})}});
   let response=await send();
   // Only a new preview's read-only entry can be retried during route propagation.
   if(!body && url===root+'start'){
     for(const ms of [1500,3000,6000]){
       if(response.status!==404 || response.headers.has('x-rva-test'))break;
       await response.body?.cancel();
       await new Promise(resolve=>setTimeout(resolve,ms));
       response=await send();
     }
   }
   const h=response.headers;
   stage+=' HTTP '+response.status;
   check='response';
   assert.equal(response.status,expected);
   check='test';
   assert.equal(h.get('x-rva-test'),'held-471');
   check='deploy';
   assert.equal(h.get('x-rva-deploy'),e.DEPLOY_ID);
   check='commit';
   assert.equal(h.get('x-rva-commit'),e.COMMIT_REF);
   check='hold';
   assert.equal(h.get('x-rva-hold'),'payment_enabled=false; canadian_currency_verified=false; enrollmentHeld=true');
   check='request ID';
   const id=h.get('x-nf-request-id');
   assert.match(id||'',/^[A-Za-z0-9-]{12,64}$/);
   const html=await response.text();
   // The platform can add preview chrome outside our page. Check the actual
   // application markup and require its no-script, same-origin form policy.
   if(expected!==303){
     check='page policy';
     const policy=h.get('content-security-policy')||'';
     assert.ok(policy.includes("default-src 'none'")&&policy.includes("form-action 'self'")&&!policy.includes("form-action 'none'"));
     check='application';
     const main=html.match(/<main\b[^>]*>[\s\S]*?<\/main>/gi);
     assert.equal(main?.length,1);
     assert.doesNotMatch(main[0],/<script|<iframe|type="text"/i);
     assert.doesNotMatch(html,/<input(?![^>]*type="(?:radio|checkbox)")/i);
   }
   return {h,html,id};
 }
 try{
   const unique=new Set();
   for(const [i,dollars] of [99,267,474,828].entries()){
     stage='CAD '+dollars+' enrollment';
     const start=await read(root+'start');
     check='form';
     assert.ok(start.html.includes('action="/foundations-test/enroll"')&&start.html.includes('name="plan" value="'+(i+1)+'"'));
     check='review cookie';
     const cookies=start.h.getSetCookie().filter(x=>x.startsWith('__Host-rva471review='));
     assert.equal(cookies.length,1);
     assert.match(cookies[0],/Secure; HttpOnly; SameSite=Strict/i);
     const cookie=cookies[0].split(';')[0];
     assert.ok(/^__Host-rva471review=\d{13}\.[0-9a-f]{48}$/.test(cookie||''));
     stage='CAD '+dollars+' submit';
     const submit=await read(root+'enroll',cookie,'plan='+(i+1),303);
     const url=new URL(submit.h.get('location'),origin);
     check='same site';
     assert.ok(url.origin===origin&&!url.search&&!url.hash&&/^\/foundations-test\/checkout\/[a-f0-9]{64}$/.test(url.pathname));
     unique.add(url.href);
     stage='CAD '+dollars+' checkout';
     const page=await read(url.href,cookie);
     check='amount';
     assert.ok(page.html.includes('id="total">CA$'+dollars+'.00</strong>'));
     check='terms';
     assert.ok(page.html.includes(['three-month minimum of CA$297.00','Then CA$99.00 monthly.',
       'Then CA$474.00 every 6 months.','Then CA$828.00 every 12 months.'][i]));
     check='review form';
     assert.ok(page.html.includes('action="'+url.pathname+'/review"')&&!page.html.includes(' checked'));
     stage='CAD '+dollars+' consent';
     await read(url.href,undefined,undefined,422);
     await read(url.href+'/review',cookie,'payment=yes',422);
     await read(url.href+'/review',cookie,'recurring=yes',422);
     stage='CAD '+dollars+' held review';
     const end=await read(url.href+'/review',cookie,'payment=yes&recurring=yes');
     check='receipt';
     assert.ok(end.html.includes('No money moved. Enrollment is still on hold.'));
     rows.push('CAD '+dollars+' '+[submit.id,page.id,end.id].join(' / '));
   }
   assert.equal(unique.size,4);
   utils.status.show({title:'Foundations TEST 4/4 · 99 / 267 / 474 / 828 CAD · enrollment held',summary:rows.join('\n')});
 }catch{
   utils.build.failPlugin('Foundations TEST stopped at '+stage+' ('+check+'). Verified '+rows.length+' of 4.');
 }
};
