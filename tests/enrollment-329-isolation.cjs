const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'), os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {build}=require('../scripts/build-site.cjs');
const base='https://deploy-preview-329--revitalizedacademy.netlify.app';
const backend='https://ferlxtisjxdvkjkgkqiy.supabase.co';
const env={NETLIFY:'true',CONTEXT:'deploy-preview',REVIEW_ID:'329',HEAD:'codex/enrollment-terms-agreement-20261212',SITE_ID:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',COMMIT_REF:'2'.repeat(40),DEPLOY_PRIME_URL:base,DEPLOY_URL:'https://'+'a'.repeat(24)+'--revitalizedacademy.netlify.app',RVA_R12_PREVIEW_PUBLISHABLE_KEY:'sb_publishable_test'};
function compile(t,settings) {
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'review329-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 build(settings,dir);
 const runtime=fs.readFileSync(path.join(dir,'runtime-config.js'),'utf8');
 return {runtime,dir};
}
function load(code,origin=base){
 const requests=[];
 const window={location:{origin},fetch:async(input,init)=>{requests.push(new Request(input,init));return Response.json({})}};
 vm.runInNewContext(code,{URL,Request,Response,window});
 return {requests,window};
}
test('PR 329 includes only its intake entry point and scoped synthetic runtime',t=>{
 const {dir,runtime}=compile(t,env);
 const {window}=load(runtime);
 assert.equal(window.RVA_PUBLIC_CONFIG.supabaseUrl,backend);
 assert.equal(window.RVA_PUBLIC_CONFIG.paymentMode,'synthetic');
 assert.throws(()=>load(runtime,'https://revitalizedacademy.com'));
 assert.match(fs.readFileSync(path.join(dir,'member/intake/index.html'),'utf8'),/member\/intake\/intake.js/);
 for (const file of ['intake.js','intake.css','questions.js']) {
  assert.deepEqual(fs.readFileSync(path.join(dir,'member/intake',file)),fs.readFileSync(path.join(__dirname,'../scripts/staging/enrollment-329/member/intake',file)));
 }
 for(const file of ['scripts','acceptance','hosted.py','access.json','pay','supabase'])assert.equal(fs.existsSync(path.join(dir,file)),false);
});
test('only approved requests reach the TEST API and always use the isolated prefix',async t=>{
 const {window,requests}=load(compile(t,env).runtime);
 const post={method:'POST',body:JSON.stringify({p_send:false}),headers:{'content-type':'application/json'}};
 await window.fetch(backend+'/rest/v1/admin_people_directory?select=first_name');
 await window.fetch(new Request(backend+'/rest/v1/rpc/assign_enrollment_agreement',post));
 assert.equal(requests[0].url,backend+'/rest/v1/rva329_admin_people_directory?select=first_name');
 assert.equal(requests[1].url,backend+'/rest/v1/rpc/rva329_assign_enrollment_agreement');
 assert.equal(await requests[1].text(),post.body);
 for(const path of ['/functions/v1/notification-delivery','/auth/v1/signup','/auth/v1/recover','/rest/v1/contacts','/rest/v1/rpc/other','/rest/v1/rpc/rva329_ci_evidence'])assert.equal((await window.fetch(backend+path,post)).status,403);
 for(const email of ['other@example.invalid','test-329-user@example.invalid','test-329-owner-'+'a'.repeat(24)+'@example.com']) {
  assert.equal((await window.fetch(backend+'/auth/v1/token?grant_type=password',{...post,body:JSON.stringify({email})})).status,403);
 }
 assert.equal(requests.length,2);
 const login=backend+'/auth/v1/token?grant_type=password';
 await window.fetch(login,{...post,body:JSON.stringify({email:'test-329-owner-'+'a'.repeat(24)+'@example.invalid'})});
 assert.equal(requests[2].url,login);
});
test('other deploy previews retain their existing runtime and public file manifest',t=>{
 const {runtime,dir}=compile(t,{...env,REVIEW_ID:'274',HEAD:'codex/rva-content-library-tab-20261202',DEPLOY_PRIME_URL:base.replace('-329','-274')});
 assert.doesNotMatch(runtime,/rva329_|bindPreview/);
 assert.equal(fs.existsSync(path.join(dir,'member/intake')),false);
});
