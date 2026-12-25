'use strict';
const {createHash} = require('node:crypto');
const {readFileSync,unlinkSync} = require('node:fs');
const {resolve} = require('node:path');

async function verify(url, bytes, mime) {
  const response = await fetch(url, {
    method: 'GET', cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(15000),
  });
  const id = response.headers.get('x-nf-request-id');
  if (response.status !== 200 || !/^[A-Z0-9]{26}$/.test(id) ||
      !mime.test(response.headers.get('content-type') || '') ||
      !bytes.equals(Buffer.from(await response.arrayBuffer()))) {
    throw Error('Static invoice preview response did not match the build');
  }
  return id;
}

exports.onSuccess = async ({utils, constants}) => {
  const env = process.env;
  const dir = resolve('dist/review-invoice');
  if (env.CONTEXT !== 'deploy-preview' || env.REVIEW_ID !== '455' ||
      (env.HEAD || env.BRANCH) !== 'codex/rva-enrollment-invoice-20261224' ||
      env.SITE_ID !== 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06' ||
      !/^[0-9a-f]{40}$/.test(env.COMMIT_REF || '') || !/^[0-9a-f]{24}$/.test(env.DEPLOY_ID || '') ||
      env.DEPLOY_URL !== 'https://' + env.DEPLOY_ID + '--revitalizedacademy.netlify.app' ||
      env.DEPLOY_PRIME_URL !== 'https://deploy-preview-' + env.REVIEW_ID + '--revitalizedacademy.netlify.app' ||
      resolve(constants.PUBLISH_DIR) !== dir) {
    return utils.build.failPlugin('Unexpected invoice preview context');
  }
  const proof = readFileSync(resolve(dir, 'invoice-proof.json'));
  const modulePath = 'portal/portal-invoices.js';
  const invoice = readFileSync(resolve(dir, modulePath));
  const result = JSON.parse(proof);
  if (result.commit !== env.COMMIT_REF || result.synthetic !== true || proof.length > 768 ||
      !Number.isSafeInteger(result.tests) || result.tests < 5 || result.tests !== result.passed ||
      result.failed !== 0 || JSON.stringify(result.passedCADCents) !== '[9900,26700,47400,82800]' ||
      !invoice.equals(readFileSync(resolve(modulePath))) ||
      result.invoiceSha256 !== createHash('sha256').update(invoice).digest('hex')) {
    return utils.build.failPlugin('The invoice module or test results differ from the reviewed build');
  }
  const origin=env.DEPLOY_URL;
  const pageId=await verify(origin+'/portal/',readFileSync(resolve(dir,'portal/index.html')), /^text\/html\b/i);
  for (const file of ['portal/portal.js','portal/portal-permissions.js',modulePath,'js/foundations-pricing.js']) {
    await verify(origin+'/'+file, readFileSync(resolve(dir,file)), /^(application|text)\/javascript\b/i);
  }
  await verify(origin+'/invoice-proof.json',proof,/^application\/json\b/i);
  const runnerPath=resolve('.netlify/portal455-runner');
  const cap=readFileSync(runnerPath,'utf8');
  unlinkSync(runnerPath);
  if(createHash('sha256').update(cap).digest('hex')!==result.runner || result.deploy!==env.DEPLOY_ID)
    return utils.build.failPlugin('Unexpected review proof');
  const endpoint='https://nqijwrtgnivvkocwqkmh.supabase.co/functions/v1/invoice455-portal';
  const send=async(op,data={})=>fetch(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(18000),
    headers:{'Content-Type':'application/json'},body:JSON.stringify({deploy:result.deploy,cap,op,data})});
  let browser,stage='approval';
  try {
    // Only the operator-pinned immutable deploy can arm a TEST session.
    // Poll readiness only. No POST that can issue a draft is retried.
    let ready=false;
    for(let i=0;i<44;i++){
      const r=await send('ready');
      if(r.ok && (await r.json()).ready===true){ready=true;break;}
      await new Promise(r=>setTimeout(r,3000));
    }
    if(!ready)throw Error('not armed');
    stage='browser';
    const chromium=require('@sparticuz/chromium');
    const engine=require('playwright-core').chromium;
    browser=await engine.launch({executablePath:await chromium.executablePath(),args:['--disable-dev-shm-usage'],
      headless:true,env:{HOME:'/tmp',PATH:process.env.PATH,LD_LIBRARY_PATH:process.env.LD_LIBRARY_PATH||''}});
    stage='auth';
    const password='P455!'+require('node:crypto').randomBytes(28).toString('hex')+'V';
    const live=await send('prepare',{password});
    if(!live.ok)throw Error('not prepared');
    const {contacts}=await live.json();
    const emit=async event=>{
      if(event.kind==='stage'&&event.stage!=='signed-out')stage=event.stage;
      const r=await send('proof',event);
      if(!r.ok)throw Error('evidence rejected');
    };
    const {exercise}=require('./browser.cjs');
    const rows=await exercise({browser,origin,email:'issuer-5b0c7cd@invoice455.invalid',
      password,contacts,commit:result.commit,deploy:result.deploy,emit});
    if(rows.length!==4)throw Error('incomplete');
    utils.status.show({title:'Verified four hosted TEST invoice drafts through Staff Portal',
      summary:result.passed+' offline checks. Portal '+pageId+' · '+rows.map(r=>r.createRequest||r.listRequest).join(' · ')});
  }catch{
    await send('proof',{kind:'stage',stage:'stopped-'+stage,k:0}).catch(()=>{});
    utils.build.failPlugin('Hosted TEST browser stopped at '+stage+'; reconcile before any further issuance.');
  }finally{
    await browser?.close();
  }
};
