'use strict';
const {hash,randomBytes}=require('node:crypto');
const {writeFileSync,readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const assert=require('node:assert/strict');

// Netlify keeps the plugin process across build events. The disposable
// challenge stays in this process. Only its verifier is bundled server-side.
let challenge;
const seats={};
exports.onPreBuild=async ()=>{
  const env=process.env;
  assert(env.CONTEXT==='deploy-preview' && env.REVIEW_ID==='456' &&
    (env.HEAD||env.BRANCH)==='codex/rva-recovery-test-20261226' &&
    env.SITE_ID==='ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06' && /^[a-f0-9]{24}$/.test(env.DEPLOY_ID));
  challenge=randomBytes(32).toString('hex');
  const proof={deploy:env.DEPLOY_ID,until:Date.now()+600000,digest:hash('sha256',challenge)};
  for(const role of ['member','staff']){
    seats[role]=randomBytes(32).toString('hex');
    proof[role]=hash('sha256',seats[role]);
  }
  writeFileSync(resolve('scripts/staging/recovery/check/build-proof.mjs'),'export default '+JSON.stringify(proof)+';\n');
};

// Validate the hosted artefacts on the exact immutable deploy. These requests
// have no credentials and cannot create a fixture, invoke a gateway or send mail.
exports.onSuccess=async ({utils,constants})=>{
  const env=process.env;
  const origin='https://'+env.DEPLOY_ID+'--revitalizedacademy.netlify.app';
  const path=resolve('dist/recovery456');
  assert(env.CONTEXT==='deploy-preview' && env.REVIEW_ID==='456' &&
    (env.HEAD||env.BRANCH)==='codex/rva-recovery-test-20261226' &&
    env.SITE_ID==='ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06' && /^[a-f0-9]{24}$/.test(env.DEPLOY_ID) &&
    env.DEPLOY_URL===origin && resolve(constants.PUBLISH_DIR)===path &&
    env.DEPLOY_PRIME_URL==='https://deploy-preview-456--revitalizedacademy.netlify.app');
  const proof=JSON.parse(readFileSync(resolve(path,'recovery-proof.json')));
  assert(proof.commit===env.COMMIT_REF && proof.deploy===env.DEPLOY_ID && proof.synthetic===true);
  const rows=[],assets={};
  async function check(route,post=false,diagnostic=false){
    const response=await fetch(origin+route,{method:post?'POST':'GET',cache:'no-store',credentials:'omit',
      redirect:'error',signal:AbortSignal.timeout(15000),...(post?{headers:{Origin:origin,
        'Content-Type':'application/json'},body:diagnostic?JSON.stringify({challenge}):'{}'}:{})});
    const id=response.headers.get('x-nf-request-id');
    assert(/^[A-Z0-9]{26}$/.test(id)&&response.headers.get('cache-control')?.includes('no-store'));
    const bytes=Buffer.from(await response.arrayBuffer());
    if(!post){
      assert(response.status===200&&bytes.equals(readFileSync(resolve(path,route.slice(1)+(route.endsWith('/')?'index.html':'')))));
      assets[route]=bytes;
    }else{
      const data=JSON.parse(bytes);
      if(diagnostic){
        assert(response.status===200 && data.ready===true,'TEST binding unavailable');
      }else if(route.endsWith('/ready')){
        assert((response.status===200&&data.ready===true)||
          (response.status===403&&data.code==='review_origin_unapproved')||
          (response.status===503&&['test_database_unavailable','sandbox_unavailable'].includes(data.code)));
        assert(data.ready===true);
        rows.push('TEST scope available');
      }else assert([401,503].includes(response.status)&&['sign_in_required','test_database_unavailable'].includes(data.code));
    }
    rows.push(route+' '+response.status+' '+id);
  }
  for(const route of ['/member/billing/','/portal/membership-billing/','/recovery-proof.json','/recovery-ui/recovery.js','/recovery-ui/recovery.css','/pay/nmi-card.js'])await check(route);
  for(const op of ['ready','status','fields','retry','resend','paid','programs','workouts','habits','nutrition','progress'])await check('/api/recovery/'+op,true);
  assert(Boolean(challenge));
  for(const op of ['payment-check','delivery-check'])await check('/api/recovery/'+op,true,true);
  challenge=undefined;

  // Like the reporting preview, only the build owns the transient proof.
  // Its transport is distinct from the ordinary account and payment API.
  const drive=require('./drive.cjs');
  async function post(role,op,body,token,status){
    assert(['staff','member'].includes(role)&&/^[a-z]+$/.test(op));
    const result=await fetch(origin+'/api/recovery/exercise-'+op,{
      method:'POST',cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(15000),
      headers:{Origin:origin,'Content-Type':'application/json','X-Review-Challenge':seats[role],
        ...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
    const id=result.headers.get('x-nf-request-id');
    assert(/^[A-Z0-9]{26}$/.test(id)&&result.headers.get('cache-control')?.includes('no-store'));
    rows.push(op+' '+result.status+' '+id);
    assert.equal(result.status,status,op+' HTTP '+result.status);
    const value=await result.json();
    if(status!==200)assert.deepEqual(value,{});
    return value;
  }
  try{
    const summary=await drive({origin,post,html:{member:assets['/member/billing/'].toString(),
      staff:assets['/portal/membership-billing/'].toString()},script:assets['/recovery-ui/recovery.js'].toString()});
    utils.status.show({title:'Billing TEST preview checks',summary:summary+'. '+proof.offlinePassed+
      ' offline checks. '+rows.length+' hosted checks. No gateway or email transport.'});
  }finally{
    delete seats.member;
    delete seats.staff;
  }
};
