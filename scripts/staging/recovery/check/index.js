'use strict';
const {hash,randomBytes}=require('node:crypto');
const {writeFileSync,readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const assert=require('node:assert/strict');

// Netlify keeps the plugin process across build events. The disposable
// challenge stays in this process. Only its verifier is bundled server-side.
let challenge;
exports.onPreBuild=async ()=>{
  const env=process.env;
  assert(env.CONTEXT==='deploy-preview' && env.REVIEW_ID==='456' &&
    (env.HEAD||env.BRANCH)==='codex/rva-recovery-test-20261226' &&
    env.SITE_ID==='ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06' && /^[a-f0-9]{24}$/.test(env.DEPLOY_ID));
  challenge=randomBytes(32).toString('hex');
  const proof={deploy:env.DEPLOY_ID,until:Date.now()+600000,digest:hash('sha256',challenge)};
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
  const rows=[];
  async function check(route,post=false,diagnostic=false){
    const response=await fetch(origin+route,{method:post?'POST':'GET',cache:'no-store',credentials:'omit',
      redirect:'error',signal:AbortSignal.timeout(15000),...(post?{headers:{Origin:origin,
        'Content-Type':'application/json'},body:diagnostic?JSON.stringify({challenge}):'{}'}:{})});
    const id=response.headers.get('x-nf-request-id');
    assert(/^[A-Z0-9]{26}$/.test(id)&&response.headers.get('cache-control')?.includes('no-store'));
    const bytes=Buffer.from(await response.arrayBuffer());
    if(!post){
      assert(response.status===200&&bytes.equals(readFileSync(resolve(path,route.slice(1)+(route.endsWith('/')?'index.html':'')))));
    }else{
      const data=JSON.parse(bytes);
      if(diagnostic){
        assert([200,403,409,412,424,503].includes(response.status) &&
          (response.status===200 ? data.ready===true : data.ready===false||Boolean(data.code)));
      }else if(route.endsWith('/ready')){
        assert((response.status===200&&data.ready===true)||
          (response.status===403&&data.code==='review_origin_unapproved')||
          (response.status===503&&['test_database_unavailable','sandbox_unavailable'].includes(data.code)));
        rows.push(data.ready?'TEST scope available':data.code);
      }else assert([401,503].includes(response.status)&&['sign_in_required','test_database_unavailable'].includes(data.code));
    }
    rows.push(route+' '+response.status+' '+id);
  }
  for(const route of ['/member/billing/','/portal/membership-billing/','/recovery-proof.json','/recovery-ui/recovery.js','/recovery-ui/recovery.css','/pay/nmi-card.js'])await check(route);
  for(const op of ['ready','status','fields','retry','resend','paid','programs','workouts','habits','nutrition','progress'])await check('/api/recovery/'+op,true);
  assert(Boolean(challenge));
  for(const op of ['payment-check','delivery-check'])await check('/api/recovery/'+op,true,true);
  challenge=undefined;
  utils.status.show({title:'Billing TEST preview checks',summary:proof.offlinePassed+' offline checks. '+rows.join(' · ')});
};
