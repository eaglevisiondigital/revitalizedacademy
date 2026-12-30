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
 let stage='start';
 async function read(url,cookie,body,expected=200){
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
   assert.equal(response.status,expected);
   assert.equal(h.get('x-rva-test'),'held-471');
   assert.equal(h.get('x-rva-deploy'),e.DEPLOY_ID);
   assert.equal(h.get('x-rva-commit'),e.COMMIT_REF);
   assert.equal(h.get('x-rva-hold'),'payment_enabled=false; canadian_currency_verified=false; enrollmentHeld=true');
   const id=h.get('x-nf-request-id');
   assert.match(id||'',/^[A-Za-z0-9-]{12,64}$/);
   const html=await response.text();
   assert.doesNotMatch(html,/<script|<iframe|type="text"/i);
   return {h,html,id};
 }
 try{
   const unique=new Set();
   for(const [i,dollars] of [99,267,474,828].entries()){
     stage='CAD '+dollars+' enrollment';
     const start=await read(root+'start');
     assert.ok(start.html.includes('action="/foundations-test/enroll"')&&start.html.includes('name="plan" value="'+(i+1)+'"'));
     const cookie=start.h.get('set-cookie')?.split(';')[0];
     assert.ok(/^__Host-rva471review=\d{13}\.[0-9a-f]{48}$/.test(cookie||''));
     stage='CAD '+dollars+' submit';
     const submit=await read(root+'enroll',cookie,'plan='+(i+1),303);
     const url=new URL(submit.h.get('location'),origin);
     assert.ok(url.origin===origin&&!url.search&&!url.hash&&/^\/foundations-test\/checkout\/[a-f0-9]{64}$/.test(url.pathname));
     unique.add(url.href);
     stage='CAD '+dollars+' checkout';
     const page=await read(url.href,cookie);
     assert.ok(page.html.includes('id="total">CA$'+dollars+'.00</strong>'));
     assert.ok(page.html.includes(['three-month minimum of CA$297.00','Then CA$99.00 monthly.',
       'Then CA$474.00 every 6 months.','Then CA$828.00 every 12 months.'][i]));
     assert.ok(page.html.includes('action="'+url.pathname+'/review"')&&!page.html.includes(' checked'));
     stage='CAD '+dollars+' consent';
     await read(url.href,undefined,undefined,422);
     await read(url.href+'/review',cookie,'payment=yes',422);
     await read(url.href+'/review',cookie,'recurring=yes',422);
     stage='CAD '+dollars+' held review';
     const end=await read(url.href+'/review',cookie,'payment=yes&recurring=yes');
     assert.ok(end.html.includes('No money moved. Enrollment is still on hold.'));
     rows.push('CAD '+dollars+' '+[submit.id,page.id,end.id].join(' / '));
   }
   assert.equal(unique.size,4);
   utils.status.show({title:'Foundations TEST 4/4 · 99 / 267 / 474 / 828 CAD · enrollment held',summary:rows.join('\n')});
 }catch{
   utils.build.failPlugin('Foundations TEST stopped at '+stage+'. Verified '+rows.length+' of 4.');
 }
};
