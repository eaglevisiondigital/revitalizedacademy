'use strict';
const assert=require('node:assert/strict');
const {hash,randomBytes}=require('node:crypto');
const {readFileSync,writeFileSync}=require('node:fs');
const {resolve}=require('node:path');
const {isDeepStrictEqual}=require('node:util');
const oracle=require('../oracle.cjs');

const suffix='--revitalizedacademy.netlify.app';
const page='/portal/revenue/';
const api='/api/revenue/';
const credentials=[];
function target(constants){
  const e=process.env;
  const url='https://'+e.DEPLOY_ID+suffix;
  assert(e.CONTEXT==='deploy-preview'&&/^[1-9][0-9]{2,5}$/.test(e.REVIEW_ID)&&
    (e.HEAD||e.BRANCH)==='codex/rva-founder-revenue-test-20261226'&&
    e.SITE_ID==='ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06'&&/^[a-f0-9]{24}$/.test(e.DEPLOY_ID)&&
    e.DEPLOY_PRIME_URL==='https://deploy-preview-'+e.REVIEW_ID+suffix&&e.DEPLOY_URL===url&&
    resolve(constants.PUBLISH_DIR)===resolve('dist/revenue26'));
  return url;
}

// No long-lived test passwords. This plugin holds the random values in
// memory for its own deploy only. The server bundle gets one-way verifiers.
exports.onPreBuild=async({constants})=>{
  target(constants);
  const users=[];
  for(let i=1;i<=8;i++){
    const email='review-'+i+'@revenue-test.invalid',password=randomBytes(32).toString('hex');
    credentials.push({email,password});
    users.push({email,digest:hash('sha256',password),subject:'26000000-0000-4000-8000-00000000000'+i});
  }
  const spec={deploy:process.env.DEPLOY_ID,review:process.env.REVIEW_ID,until:Date.now()+900000,users};
  writeFileSync(resolve('scripts/staging/revenue/check/identity.mjs'),'export default '+JSON.stringify(spec)+';\n');
};

exports.onSuccess=async({constants,utils})=>{
  const origin=target(constants);
  assert.equal(credentials.length,8);
  const {JSDOM}=require('jsdom');
  const date='2026-12-26';
  const ids=[];
  const physical=async(path,options={})=>{
    const r=await fetch(origin+path,{redirect:'error',cache:'no-store',credentials:'omit',
      signal:AbortSignal.timeout(15000),...options});
    const id=r.headers.get('x-nf-request-id');
    assert(/^[A-Z0-9]{26}$/.test(id)&&r.headers.get('cache-control')?.includes('no-store'));
    ids.push(id);
    return r;
  };
  async function bytes(path){
    const r=await physical(path);
    assert.equal(r.status,200);
    const b=Buffer.from(await r.arrayBuffer());
    assert(b.equals(readFileSync(resolve(constants.PUBLISH_DIR,path.slice(1)+(path.endsWith('/')?'index.html':'')))));
    return b;
  }
  async function post(action,data,token,expect){
    const response=await physical(api+action,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',
      ...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(data)});
    assert.equal(response.status,expect,action+' HTTP '+response.status);
    const value=await response.json();
    if(expect!==200)assert(isDeepStrictEqual(value,{}));
    return value;
  }
  const html=(await bytes(page)).toString(),script=(await bytes(page+'report.js')).toString();
  await bytes(page+'report.css');
  await bytes('/assets/images/revitalized-logo-dark-approved-v69.png');
  assert(!/\b(?:nmi|stripe|paypal|merchant|processor|gateway|supabase|apikey|service_role|elavon)\b|RVA_/i.test(html+script));
  await post('report',{date,period:'day'},null,401);
  // Run the actual served UI in a DOM harness over hosted HTTP. No mocked data.
  for(let i=0;i<3;i++){
    const audience=i===2?'staff':'founder';
    const dom=new JSDOM(html,{url:origin+page,runScripts:'outside-only'});
    const w=dom.window,el=id=>w.document.getElementById(id);
    let token,events=0,failure;
    w.fetch=async(path,opts)=>{
      try{
        assert([api+'login',api+'report',api+'logout'].includes(path));
        const op=path.split('/').pop(),body=JSON.parse(opts.body);
        const result=await post(op,body,opts.headers.Authorization?.slice(7),200);
        if(op==='login'){
          assert(/^[0-9a-f]{64}$/.test(result.token));token=result.token;
        }
        if(op==='report'){
          assert(body.date===date);
          assert(isDeepStrictEqual(result,oracle(audience,body.period)),'Unexpected business totals');
          events++;
        }
        if(op==='logout')events++;
        return Response.json(result);
      }catch{failure=true;throw Error('TEST check failed');}
    };
    async function until(ok){
      const deadline=Date.now()+20000;
      while(!ok()){
        assert(!failure&&Date.now()<deadline,'Hosted UI verification failed');
        await new Promise(done=>setTimeout(done,50));
      }
    }
    try{
      w.eval(script);
      assert.equal(el('results').children.length,0);
      el('email').value=credentials[i].email;
      el('password').value=credentials[i].password;
      el('sign-in').click();
      for(const [index,p] of ['month','week','day'].entries()){
        if(index)el(p).click();
        await until(()=>events===index+1&&el('results').getAttribute('aria-busy')==='false');
        assert(el('results').querySelectorAll('table').length===2);
        assert(el('results').textContent.includes('Net revenue')===(audience==='founder'));
        assert(el('results').textContent.includes('Subscriptions')===(audience==='founder'));
      }
      await post('report',{date,period:'month',audience:'founder'},token,400);
      el('sign-out').click();
      await until(()=>events===4);
      assert.equal(el('results').children.length,0);
      await post('report',{date,period:'month'},token,403);
    }finally{
      if(token&&events!==4)await post('logout',{},token,200);
      dom.window.close();
    }
  }
  for(const denied of credentials.slice(3))await post('login',denied,null,403);
  credentials.length=0;
  assert.equal(ids.length,31);
  utils.status.show({title:'Revenue · TEST',summary:'Two founder seats and scoped staff, nine exact views. Anonymous access, five disallowed roles, injected scope and replay denied. '+ids.length+' hosted checks.'});
};
