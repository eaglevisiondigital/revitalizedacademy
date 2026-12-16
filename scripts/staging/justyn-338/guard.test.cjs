'use strict';
// Offline guard tests. No browser, external process, account, network, or site access.
const test = require('node:test');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const path = require('node:path');
const fs = require('node:fs/promises');
const {authorize, accept} = require('./acceptance.cjs');
const projectRef = 'ferlxtisjxdvkjkgkqiy';
const owner = {email:'test-justyn-owner-'+'f'.repeat(18)+'@example.invalid',password:'fictitious-value'};
const spec = {token:'1'.repeat(64),fixtures:{owner},cases:['login:owner','calendar']};
const context = {
  NETLIFY:'true',CONTEXT:'deploy-preview',REVIEW_ID:'338',
  SITE_ID:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',HEAD:'codex/rva-justyn-review-20261214',
  DEPLOY_PRIME_URL:'https://deploy-preview-338--revitalizedacademy.netlify.app',
  DEPLOY_URL:'https://'+'a'.repeat(24)+'--revitalizedacademy.netlify.app',
  COMMIT_REF:'f'.repeat(40),RVA_R12_PREVIEW_PUBLISHABLE_KEY:'sb_publishable_fixture',
  RVA338_ACCEPTANCE:JSON.stringify(spec),
};
test('requires exact Netlify context, commit, preview origins, project and publishable key',()=>{
  assert.deepEqual(authorize(context).cases,spec.cases);
  for(const [k,v] of Object.entries({NETLIFY:'false',CONTEXT:'production',HEAD:'main',REVIEW_ID:'329',SITE_ID:'other',
    DEPLOY_PRIME_URL:'https://revitalizedacademy.netlify.app',DEPLOY_URL:'other',COMMIT_REF:'bad',RVA_R12_PREVIEW_PUBLISHABLE_KEY:'sb_secret_placeholder'}))
    assert.throws(()=>authorize({...context,[k]:v}));
});
test('requires allowlisted cases, synthetic IDs and emails, token and subset',()=>{
  for(const patch of [{token:'x'}, {retry:1}, {cases:[]},{cases:['../other']},{cases:['login:staff']},
    {cases:['calendar','calendar']},{only:['7']},{only:[29]},{fixtures:{}},{fixtures:{coach:owner}},
    {fixtures:{owner:{...owner,id:'other'}}},{fixtures:{owner:{...owner,email:'wrong@example.invalid'}}}])
    assert.throws(()=>authorize({...context,RVA338_ACCEPTANCE:JSON.stringify({...spec,...patch})}));
});
async function simulate({badReceipt=false,badRuntime=false,failFirst=false,oversize=false}={}) {
  const options = authorize({...context,RVA338_ACCEPTANCE:JSON.stringify({...spec,only:[7],retry:true})});
  const commit=context.COMMIT_REF, base=context.DEPLOY_PRIME_URL;
  const root = await fs.mkdtemp(path.join(__dirname,'.mock-'));
  const files={},runs=[],errors=[];
  const request = async (url,init) => {
    try {
      assert.equal(init.redirect,'error');
      if(url === base+'/justyn-preview-build.json')
        return {ok:true,json:async()=>({commit:badReceipt?'a'.repeat(40):commit,projectRef})};
      if(url === base+'/runtime-config.js')return {ok:true,text:async()=>'window.RVA_PUBLIC_CONFIG='+JSON.stringify({
        projectRef,appOrigin:base,supabaseUrl:'https://'+projectRef+'.supabase.co',supabaseKey:options.key,
        environment:'staging',paymentMode:badRuntime?'existing':'synthetic'
      })+';'};
      if(url==='https://'+projectRef+'.supabase.co/auth/v1/token?grant_type=password')
        return {ok:true,json:async()=>({user:{id:options.accounts.owner.id},access_token:'fictitious'})};
      const start='https://'+projectRef+'.supabase.co/storage/v1/object/review-338-private/'+commit+'/';
      assert(url.startsWith(start));
      assert.equal(init.method,'POST');
      assert.equal(init.headers.apikey,context.RVA_R12_PREVIEW_PUBLISHABLE_KEY);
      assert.equal(init.headers.Authorization,'Bearer fictitious');
      assert(Buffer.byteLength(init.body)<=1500000);
      const bytes=init.body;
      for(const value of [spec.token,context.RVA_R12_PREVIEW_PUBLISHABLE_KEY,owner.password,owner.email])assert(!bytes.includes(value));
      const key=url.slice(start.length);
      files[key]=key.endsWith('.png')?bytes:JSON.parse(bytes);
      return {ok:true};
    } catch(error) {errors.push(error);throw error;}
  };
  const execute=async(cmd,args,{env,cwd})=>{
    try {
      assert.equal(cwd,root);
      assert(!env.RVA338_ACCEPTANCE && !env.RVA_R12_PREVIEW_PUBLISHABLE_KEY);
      assert(!JSON.stringify({env,args}).includes(spec.token));
      if (cmd==='npm') return {};
      if (args[0]==='--input-type=module') return {stdout:path.join(root,'chromium')};
      if (args[0]==='--version') return {};
      const [program,lane,only]=args, dir=path.dirname(program), out=path.join(dir,'proof');
      assert.equal(only,'--only=7');
      assert.equal(env.RVA338_RETRY,'true');
      assert.equal(env.BASE,base);
      const input=path.join(dir,'accounts.json');
      assert.equal((await fs.stat(input)).mode & 0o777,0o600);
      assert.equal(JSON.parse(await fs.readFile(input)).owner.email,owner.email);
      runs.push(lane);
      const fail = failFirst && runs.length===1;
      const entry = base+'/portal/';
      const name='07-example',file=name+'.png';
      const bytes=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),Buffer.alloc(oversize?1600000:4)]);
      const row={runId:'r',lane,name,file,base,url:entry,entry,role:'owner',sha256:createHash('sha256').update(bytes).digest('hex')};
      const calendar=lane==='calendar';
      const result={runId:'r',lane,base,logins:[{role:'owner',entry}],shots:calendar?[name]:[],state:fail?'failed':'passed'};
      await fs.mkdir(out);
      if(calendar)await fs.writeFile(path.join(out,file),bytes);
      await fs.writeFile(path.join(out,'results.json'),JSON.stringify({[lane]:result}));
      await fs.writeFile(path.join(out,'ledger.json'),JSON.stringify(calendar?[row]:[]));
      const stdout='test output '+spec.token+' '+owner.password+' '+owner.email;
      if(fail)throw Object.assign(new Error(),{code:1,stdout});
      return {stdout};
    } catch (error) {if(!error.code)errors.push(error);throw error;}
  };
  try {
    let result,thrown;
    try {result=await accept(root,options,{request,execute});}catch(e){thrown=e;}
    assert.deepEqual(errors,[]);
    assert.deepEqual(await fs.readdir(root),[]);
    return {result,thrown,files,runs};
  } finally {
    await fs.rm(root,{recursive:true,force:true});
  }
}
test('mismatched hosted receipt blocks login',async()=>{
  const {thrown,runs}=await simulate({badReceipt:true});
  assert(thrown);
  assert.equal(runs.length,0);
});
test('unexpected payment mode blocks login',async()=>{
  const {thrown,runs}=await simulate({badRuntime:true});
  assert(thrown);
  assert.equal(runs.length,0);
});
test('item filter selects only matching cases',()=>{
  const cfg=authorize({...context,RVA338_ACCEPTANCE:JSON.stringify({...spec,cases:['calendar','live','health'],only:[19]})});
  assert.deepEqual(cfg.cases,['calendar']);
});
test('run each case in isolation, preserve image hashes, redact tails and continue after failure',async()=>{
  const {result,runs,files}=await simulate({failFirst:true});
  assert.deepEqual(runs,spec.cases);
  assert.deepEqual(result,{'login:owner':'FAIL',calendar:'PASS'});
  assert.match(files['login-owner/state.json'].logTail,/redacted/);
  assert.equal(files['calendar/ledger.json'][0].sha256,createHash('sha256').update(files['calendar/07-example.png']).digest('hex'));
  assert.deepEqual(files['Finish/state.json'].results,result);
});
test('proof over transport limit fails its lane without uploading image',async()=>{
  const {result,files}=await simulate({oversize:true});
  assert.equal(result.calendar,'FAIL');
  assert(!files['calendar/07-example.png']);
  assert.deepEqual(files['calendar/state.json'].missing,['07-example.png']);
});
