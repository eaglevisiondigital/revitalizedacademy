const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const test=require('node:test');
const {promisify}=require('node:util');
const env = {
  NETLIFY:'true',
  CONTEXT:'deploy-preview',
  REVIEW_ID:'334',
  SITE_ID:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',
  HEAD:'codex/acceptance-333-runner-20261213',
  DEPLOY_PRIME_URL:'https://deploy-preview-334--revitalizedacademy.netlify.app',
  DEPLOY_URL:'https://'+'a'.repeat(24)+'--revitalizedacademy.netlify.app',
  COMMIT_REF:'c'.repeat(40),
  RVA_R12_PREVIEW_PUBLISHABLE_KEY:'sb_publishable_test',
  PATH:'/usr/bin',
};
const run='7'.repeat(24), token='8'.repeat(64);
const owner={id:'00000000-0000-0000-0000-000000000001',email:'test-329-owner-'+run+'@example.invalid', password:'mock-owner-password'};
const fixtures={program:"TEST 329 Program",owner,clients:{},run_id:run};
const targetDeployId='b'.repeat(24), jwt='synthetic.jwt.test';
const sourceCommit='c649b538f3c25a0d6172668f52087b03ecdd249a';
const secret={fixtures, token, targetDeployId};
const original=readFileSync(join(__dirname,'index.js'),'utf8');
const runMock=async (patch={},config=secret,failCase=null,malformed=null)=>{
  let fails=0,accepted=[],writes=[],args=[],data={},files={},summary;
  const process={env:{...env,RVA333_ACCEPTANCE:JSON.stringify(config),...patch},execPath:'/node'};
  const fs={
    mkdtemp:async()=>'/isolated', mkdir:async()=>{}, copyFile:async()=>{}, rm:async()=>{},
    writeFile:async(p,v,opts)=>{assert.equal(opts.mode,0o600);assert.equal(opts.flag,'wx');writes.push(p);},
    readFile:async(p)=>{let file=p.split('/').pop();if(file.endsWith('.png'))return Buffer.from('89504e470d0a1a0a','hex');
      if(file==='browser.json')return Buffer.from(JSON.stringify(data));if(file==='rpc.jsonl')return Buffer.from('{}');
      throw Error('Bad read')},
  };
  const mod={};
  const fetch=async (url, init)=>{
    if(url==='https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/token?grant_type=password'){
      assert.equal(init.redirect,'error'); assert.equal(init.headers.apikey,env.RVA_R12_PREVIEW_PUBLISHABLE_KEY);
      assert.deepEqual(JSON.parse(init.body),{email:owner.email,password:owner.password});
      return {ok:true,json:async()=>({access_token:jwt,user:{id:owner.id,email:owner.email,email_confirmed_at:'test',app_metadata:{rva329_test_run:run}}})};
    }
    assert.equal(url,'https://ferlxtisjxdvkjkgkqiy.supabase.co/rest/v1/rpc/rva333_ci_evidence');
    assert.equal(init.headers.Authorization,'Bearer '+jwt);
    assert.equal(init.redirect,'error');assert.equal(init.method,'POST');
    assert.equal(init.headers.apikey,env.RVA_R12_PREVIEW_PUBLISHABLE_KEY);
    const d=JSON.parse(init.body);
    assert.equal(d.p_token,token);assert.equal(d.p_commit,env.COMMIT_REF);
    const content=Buffer.from(d.p_base64,'base64').toString();
    assert(!content.includes(token));assert(!content.includes(jwt));assert(!content.includes(owner.password));
    files[d.p_path]=content;
    return {ok:true};
  };
  const exec=async(cmd,a,opts)=>{
    assert(!opts.env.RVA333_ACCEPTANCE&&!opts.env.RVA_R12_PREVIEW_PUBLISHABLE_KEY);
    assert.equal(opts.env.RVA333_DEPLOY_ID,targetDeployId);assert.equal(opts.env.APPROVED_PREVIEW_COMMIT,sourceCommit);
    args.push(a);
    if(cmd==='/node')return {stdout:'/isolated/chromium\n'};
    if(a[0]==='/isolated/hosted-proof/hosted.py') {
      const id=a[1]; accepted.push(id);
      data={deployment:{commit:sourceCommit,sourceCommit,project:'ferlxtisjxdvkjkgkqiy',origin:'https://'+targetDeployId+'--revitalizedacademy.netlify.app',
        application_scope:'hosted', api_prefix:'rva333_'},result:'PASS'};
      if(malformed && id===malformed)data.bad=owner.password;
      if(id===failCase)throw Error();
    }
  };
  const mock={require:id=>id==='node:fs/promises'?fs:id==='node:child_process'?{execFile:Object.assign(function(){},{[promisify.custom]:exec})}:require(id),
    __dirname, process, exports:mod, Buffer, fetch, AbortSignal, console:{log(){}}};
  vm.runInNewContext(original,mock);
  const utils={status:{show(data){summary=data;}},build:{failPlugin(){fails++}}};
  await mod.onSuccess({utils});
  return {fails,accepted,writes,files,args,summary};
};
test('no secret',async()=>{const r=await runMock({RVA333_ACCEPTANCE:''});assert.equal(r.fails,0);assert.equal(r.args.length,0);});
for (const [k,v] of Object.entries({NETLIFY:'false',SITE_ID:'other',HEAD:'main',CONTEXT:'production',REVIEW_ID:'330',DEPLOY_URL:'https://example.invalid',DEPLOY_PRIME_URL:'https://example.invalid',COMMIT_REF:'bad',RVA_R12_PREVIEW_PUBLISHABLE_KEY:'sb_secret_mock',RVA333_ACCEPTANCE:'bad'})) {
 test('reject '+k,async()=>{let r=await runMock({[k]:v});assert.equal(r.fails,1);assert.equal(r.args.length,0);assert.equal(r.writes.length,0);assert.deepEqual(r.files,{});});
}
for(const cases of [[],['Grove'],['Probe','Probe'],['Probe','../not-here']]) {
 test('reject cases '+cases,async()=>{let r=await runMock({},{...secret,cases});assert.equal(r.fails,1);assert.equal(r.args.length,0);});
}
test('full scoped run',async()=>{let r=await runMock();assert.equal(r.fails,0);assert.equal(r.writes.length,1);assert.equal(r.accepted.length,9);
  assert(r.files['Boot/state.json']);assert(r.files['Finish/state.json']);assert(r.files['Grove/10-login.png']);assert(r.files['Willow/12-direct-intake.png']);
  assert(Object.keys(r.files).length<120);});
test('focused recovery',async()=>{let r=await runMock({},{...secret,cases:['Probe','Willow'],retry:true});assert.equal(r.fails,0);assert.deepEqual(r.accepted,['Probe','Willow']);assert.equal(r.args.at(-1).at(-1),'retry');});
test('failed preflight blocks all writes to application',async()=>{let r=await runMock({},secret,'Probe');assert.equal(r.fails,1);assert.deepEqual(r.accepted,['Probe']);});
test('one failure still runs other cases',async()=>{let r=await runMock({},secret,'Grove');assert.equal(r.fails,1);assert.equal(r.accepted.length,9);});
test('sensitive results rejected',async()=>{let r=await runMock({},secret,null,'Grove');assert.equal(r.fails,1);assert(!r.files['Grove/browser.json']);});

test('reject draft ID absent, malformed or equal to the runner',async()=>{
  for (const value of [undefined,'bogus','a'.repeat(24),'b'.repeat(24)+'.invalid']){
    const r=await runMock({},{...secret,targetDeployId:value});
    assert.equal(r.fails,1); assert.equal(r.args.length,0);
  }
});
test('reject review number mismatch',async()=>{
  const r=await runMock({},{...secret,runnerReview:'335'}); assert.equal(r.fails,1); assert.equal(r.args.length,0);
});
test('allow synthetic ref only if review is explicitly pinned',async()=>{
  const p={HEAD:'refs/pull/334/head'};
  const a=await runMock(p);assert.equal(a.fails,1);assert.equal(a.args.length,0);
  const b=await runMock(p,{...secret,runnerReview:'334'});assert.equal(b.fails,0);
});

const trialOfferId='11111111-2222-3333-4444-555555555555';
test('offer probe is explicit and separate from the staff cases',async()=>{
 const r=await runMock({}, {...secret, cases:['Probe'], trialOfferId});
 assert.equal(r.fails,0);assert.equal(r.args.at(-1).at(-1),'trial');
 assert(r.files['Probe/trial-login.png']);assert(r.files['Probe/trial-signed.png']);
});
test('offer probe refuses mixed application writes and retries',async()=>{
 for (const patch of [{cases:['Probe','Grove']},{cases:['Probe'],retry:true},{cases:['Probe'],trialOfferId:'bad'}]){
  const r=await runMock({}, {...secret,trialOfferId,...patch});
  assert.equal(r.fails,1);assert.equal(r.args.length,0);
 }
});
