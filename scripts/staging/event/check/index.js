'use strict';
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const assert=require('node:assert/strict');

// Validate the hosted artefacts on the exact immutable deploy. These requests
// have no credentials and cannot create a fixture, invoke a gateway or send mail.
exports.onSuccess=async ({utils,constants})=>{
  const env=process.env;
  const origin='https://'+env.DEPLOY_ID+'--revitalizedacademy.netlify.app';
  const path=resolve('dist/event457');
  assert(env.CONTEXT==='deploy-preview' && env.REVIEW_ID==='457' &&
    (env.HEAD||env.BRANCH)==='codex/rva-event-test-20261226' &&
    env.SITE_ID==='ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06' && /^[a-f0-9]{24}$/.test(env.DEPLOY_ID) &&
    env.DEPLOY_URL===origin && resolve(constants.PUBLISH_DIR)===path &&
    env.DEPLOY_PRIME_URL==='https://deploy-preview-457--revitalizedacademy.netlify.app');
  const proof=JSON.parse(readFileSync(resolve(path,'event-proof.json')));
  assert(proof.commit===env.COMMIT_REF && proof.deploy===env.DEPLOY_ID && proof.synthetic===true);
  const rows=[];
  async function check(route,post=false){
    const response=await fetch(origin+route,{method:post?'POST':'GET',cache:'no-store',credentials:'omit',
      redirect:'error',signal:AbortSignal.timeout(15000),...(post?{headers:{Origin:origin,
        'Content-Type':'application/json'},body:'{}'}:{})});
    const id=response.headers.get('x-nf-request-id');
    assert(/^[A-Z0-9]{26}$/.test(id)&&response.headers.get('cache-control')?.includes('no-store'));
    const bytes=Buffer.from(await response.arrayBuffer());
    if(!post){
      assert(response.status===200&&bytes.equals(readFileSync(resolve(path,route.slice(1)+(route.endsWith('/')?'index.html':'')))));
    }else{
      const data=JSON.parse(bytes);
      if(route.endsWith('/ready')){
        assert((response.status===200&&data.ready===true)||
          (response.status===403&&data.code==='review_origin_unapproved')||
          (response.status===503&&['test_database_unavailable','sandbox_unavailable'].includes(data.code)));
        rows.push(data.ready?'TEST scope available':data.code);
      }else assert([401,503].includes(response.status)&&['sign_in_required','test_database_unavailable'].includes(data.code));
    }
    rows.push(route+' '+response.status+' '+id);
  }
  for(const route of ['/event/','/q/','/q/1/','/q/3/','/q/6/','/q/12/','/event-proof.json',
    '/event-ui/checkout.js','/event-ui/checkout.css','/pay/nmi-card.js','/qr/1.png','/qr/3.png','/qr/6.png','/qr/12.png'])await check(route);
  for(const op of ['ready','summary','fields','pay'])await check('/api/event/'+op,true);
  utils.status.show({title:'Billing TEST preview checks',summary:proof.offlinePassed+' offline checks. '+rows.join(' · ')});
};
