const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {test}=require('node:test');
const {JSDOM}=require('jsdom');
const {build}=require('../scripts/build-site.cjs');
const {config,deploymentGuard}=require('../scripts/staging/config.cjs');
const scope=require('../config/enrollment-payment-preview.json');
const backofficeScope=require('../config/backoffice-enrollment-preview.json');

const deployId='a'.repeat(24);
const alias=`https://deploy-preview-${scope.review}--${scope.host}`;
const immutable=`https://${deployId}--${scope.host}`;
const projectUrl=`https://${scope.projectRef}.supabase.co`;
const serviceKey='server-only-local-fixture';
const buildEnv={
 NETLIFY:'true', CONTEXT:'deploy-preview', SITE_ID:scope.siteId,
 REVIEW_ID:scope.review, HEAD:scope.branch, COMMIT_REF:'b'.repeat(40),
 DEPLOY_PRIME_URL:alias, DEPLOY_URL:immutable,
 RVA_R12_PREVIEW_PUBLISHABLE_KEY:'sb_publishable_local_fixture',
 RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY:serviceKey,
};

const backofficeAlias=`https://deploy-preview-${backofficeScope.review}--${backofficeScope.host}`;
const backofficeBuildEnv={...buildEnv,REVIEW_ID:backofficeScope.review,HEAD:backofficeScope.branch,DEPLOY_PRIME_URL:backofficeAlias};
const memberRoutes={
 'member/account/index.html': ['/member/account/account.css','/member/account/account.js','/member/billing.js','/member/billing.css','/member/member-notifications.css','/member/member-notifications.js'],
 'member/messages/index.html': ['/member/messages/messages.js','/member/messages/messages.css'],
 'member/ai-coach/index.html': ['/member/ai-coach/ai-coach.js','/member/ai-coach/ai-coach.css'],
};

test('enrollment preview packages checkout and the isolated public binding', () => {
 const parent=fs.mkdtempSync(path.join(os.tmpdir(),'enrollment-payment-preview-'));
 const dist=path.join(parent,'dist');
 try{
  assert.equal(build(buildEnv,dist).environment,'staging');
  const runtime=fs.readFileSync(path.join(dist,'runtime-config.js'),'utf8');
  const settings=JSON.parse(runtime.slice('window.RVA_PUBLIC_CONFIG = '.length,-2));
  assert.equal(settings.supabaseUrl,projectUrl);
  assert.equal(settings.supabaseKey,buildEnv.RVA_R12_PREVIEW_PUBLISHABLE_KEY);
  assert.deepEqual(settings.allowedOrigins,[alias,immutable]);
  assert.equal(settings.paymentMode,'synthetic');
  assert.equal(runtime.includes(serviceKey),false);
  assert.match(fs.readFileSync(path.join(dist,'_headers'),'utf8'),/connect-src[^;]+https:\/\/secure\.nmi\.com/);
  assert.deepEqual(fs.readdirSync(path.join(dist,'pay')).sort(),['index.html','nmi-card.js','payment.css','payment.js']);
  for(const privatePath of ['supabase','netlify','config/enrollment-payment-preview.json',...Object.keys(memberRoutes)]){
   assert.equal(fs.existsSync(path.join(dist,privatePath)),false);
  }
  const receipt=JSON.parse(fs.readFileSync(path.join(dist,'enrollment-payments-preview-build.json'),'utf8'));
  assert.deepEqual(receipt,{commit:buildEnv.COMMIT_REF,projectRef:scope.projectRef});
 }finally{fs.rmSync(parent,{recursive:true,force:true});}
});

test('both enrollment preview entry pages gate the new links and clear them on sign-out', async t => {
 const parent=fs.mkdtempSync(path.join(os.tmpdir(),'enrollment-payment-navigation-'));
 t.after(() => fs.rmSync(parent,{recursive:true,force:true}));
 const dist=path.join(parent,'dist');
 build(backofficeBuildEnv,dist);
 for(const [route,assets] of Object.entries(memberRoutes)){
  const html=fs.readFileSync(path.join(dist,route),'utf8');
  assert.ok(html.includes('src="/runtime-config.js"'));
  for(const asset of assets){
   assert.ok(html.includes(asset),asset);
   assert.ok(fs.existsSync(path.join(dist,asset)),asset);
  }
 }
 const navigation=fs.readFileSync(path.join(dist,'member/onboarding/onboarding.js'),'utf8');
 for(const entry of ['member/index.html','member/onboarding/index.html']){
  await t.test(entry, async t => {
   const html=fs.readFileSync(path.join(dist,entry),'utf8');
   const {window}=new JSDOM(html,{url:backofficeAlias+'/'+entry.replace(/index\.html$/,''),runScripts:'outside-only'});
   t.after(() => window.close());
   const get=id=>window.document.getElementById(id);
   const account=get('member-account-links');
   const paid=get('member-paid-links');
   assert.ok(account.closest('#account-panel'));
   assert.ok(paid.closest('#account-panel'));
   assert.ok(html.includes('/member/onboarding/onboarding.js?v=104'));
   assert.deepEqual([...account.querySelectorAll('a')].map(link=>link.getAttribute('href')), ['/member/account/#billing','/member/account/#notifications']);
   assert.deepEqual([...paid.querySelectorAll('a')].map(link=>link.getAttribute('href')), ['/member/messages/','/member/ai-coach/']);
   let accessState='signer_only';
   let fullAccess=false;
   let authChanged;
   window.RVA_ENV={appOrigin:backofficeAlias};
   window.supabase={createClient:()=>({
    auth:{
     getUser:async()=>({data:{user:{id:'client-a'}}}),
     onAuthStateChange(fn){authChanged=fn;},
    },
    rpc:async()=>({data:{access_state:accessState,full_access:fullAccess,enrollments:[],agreements:[]}}),
   })};
   const flush=()=>new Promise(resolve=>setImmediate(resolve));
   window.eval(navigation);
   await flush();
   assert.deepEqual([account.hidden,paid.hidden],[true,true]);
   accessState='payment_suspended';
   get('refresh').click();
   await flush();
   assert.deepEqual([account.hidden,paid.hidden],[false,true]);
   accessState='active';
   fullAccess=true;
   get('refresh').click();
   await flush();
   assert.deepEqual([account.hidden,paid.hidden],[false,false]);
   authChanged('SIGNED_OUT',null);
   assert.deepEqual([account.hidden,paid.hidden],[true,true]);
  });
 }
});

test('a standard staging build excludes the preview member routes and navigation', t => {
 const parent=fs.mkdtempSync(path.join(os.tmpdir(),'ordinary-staging-site-'));
 t.after(() => fs.rmSync(parent,{recursive:true,force:true}));
 const dist=path.join(parent,'dist');
 build({
  RVA_ENVIRONMENT:'staging', RVA_SUPABASE_URL:projectUrl,
  RVA_SUPABASE_PUBLISHABLE_KEY:buildEnv.RVA_R12_PREVIEW_PUBLISHABLE_KEY,
  RVA_APP_ORIGIN:'https://staging.example.invalid', RVA_PAYMENT_MODE:'synthetic',
 },dist);
 for(const route of Object.keys(memberRoutes))assert.equal(fs.existsSync(path.join(dist,route)),false);
 for(const entry of ['member/index.html','member/onboarding/index.html']){
  const html=fs.readFileSync(path.join(dist,entry),'utf8');
  assert.doesNotMatch(html,/member-(?:account|paid)-links/);
 }
});

test('enrollment preview validates review refs, rejects production context and binds a public key only', () => {
 for(const ref of [scope.branch,`pull/${scope.review}/head`,`refs/pull/${scope.review}/head`]){
  const env={...buildEnv,HEAD:ref};
  assert.doesNotThrow(()=>deploymentGuard(config(env),env));
 }
 for(const mismatch of [
  {CONTEXT:'production'}, {SITE_ID:'other-site'}, {REVIEW_ID:'1'}, {HEAD:'main'},
  {DEPLOY_PRIME_URL:'https://revitalizedacademy.com'}, {DEPLOY_URL:alias}, {COMMIT_REF:''},
  {RVA_R12_PREVIEW_PUBLISHABLE_KEY:serviceKey},
 ]){
  assert.throws(()=>config({...buildEnv,...mismatch}));
 }
});

test('payment Functions use the exact unpublished preview and sandbox only', async () => {
 const {previewEnvironment}=await import('../netlify/enrollment-payment-preview-functions/_shared/environment.mts');
 const {paymentEnvironment,paymentMode,sandboxRecipients}=await import('../netlify/functions/_shared/payment-rpc.mjs');
 const runtime={
  RVA_PAYMENTS_PREVIEW_ORIGINS:`https://deploy-preview-277--${scope.host}, ${alias}`,
  RVA_PAYMENTS_SUPABASE_URL:projectUrl,RVA_PAYMENTS_ORIGIN:'https://revitalizedacademy.com',
  RVA_PAYMENTS_MODE:'sandbox',RVA_PAYMENTS_ENABLED:'true',RVA_PAYMENT_GATEWAY:'nmi',
  RVA_PAYMENTS_SANDBOX_RECIPIENTS:'previous@example.invalid',
  RVA_PAYMENTS_PROOF_RECIPIENTS:'enrollment-proof@example.invalid',
  RVA_NMI_SANDBOX_USD_PROCESSOR_ID:'fixture-must-not-be-used',
 };
 const context={site:{id:scope.siteId},deploy:{context:'deploy-preview',id:deployId,published:false}};
 const localEnv=values=>({get:name=>values[name]});
 for(const origin of [alias,immutable]){
  const env=previewEnvironment(new Request(origin),context,localEnv(runtime));
  assert.deepEqual(paymentEnvironment(env),{origin,url:projectUrl});
  assert.equal(paymentMode(env),'sandbox');
  assert.deepEqual(sandboxRecipients(env),['previous@example.invalid','enrollment-proof@example.invalid']);
  assert.equal(env.get('RVA_NMI_SANDBOX_USD_PROCESSOR_ID'),'');
 }
 for(const origin of ['https://revitalizedacademy.com','https://deploy-preview-277--'+scope.host]){
  assert.throws(()=>previewEnvironment(new Request(origin),context,localEnv(runtime)));
 }
 for(const mismatch of [
  {RVA_PAYMENTS_PREVIEW_ORIGINS:immutable}, {RVA_PAYMENTS_SUPABASE_URL:'https://voalfpxiyznnqfcqcymd.supabase.co'},
  {RVA_PAYMENTS_MODE:'live'}, {RVA_PAYMENTS_ENABLED:'false'}, {RVA_PAYMENT_GATEWAY:'authorize_net'},
 ]){
  assert.throws(()=>previewEnvironment(new Request(alias),context,localEnv({...runtime,...mismatch})));
 }
 assert.throws(()=>previewEnvironment(new Request(alias),{...context,site:{id:'other-site'}},localEnv(runtime)));
 assert.throws(()=>previewEnvironment(new Request(alias),{...context,deploy:{...context.deploy,published:true}},localEnv(runtime)));
 const payments=await import('../netlify/enrollment-payment-preview-functions/payments.mts');
 const webhook=await import('../netlify/enrollment-payment-preview-functions/nmi-payment-webhook.mts');
 assert.deepEqual(payments.config.path.map(route=>route.split('/').at(-1)),['summary','staff-list','staff-create','begin','complete','refresh','cancel-recurring']);
 assert.equal(webhook.config.path,'/api/payments/nmi-webhook');
 const saved=globalThis.Netlify;
 globalThis.Netlify={env:localEnv({...runtime,RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY:'local-signing-fixture'})};
 try{
  const unauthenticatedWebhook=await webhook.default(new Request(alias+webhook.config.path,{method:'POST',body:'{}'}),context);
  assert.equal(unauthenticatedWebhook.status,401);
  assert.equal((await payments.default(new Request(alias+payments.config.path[0]),context)).status,403);
 }finally{globalThis.Netlify=saved;}
});

test('back-office mail and invoice routes share only the unpublished PR 301 sandbox recipient binding', async () => {
 const {backofficePreviewEnvironment}=await import('../netlify/backoffice-enrollment-preview-functions/_shared/environment.mts');
 const {sandboxRecipients}=await import('../netlify/functions/_shared/payment-rpc.mjs');
 const payments=await import('../netlify/backoffice-enrollment-preview-functions/payments.mts');
 const agreements=await import('../netlify/backoffice-enrollment-preview-functions/client-lifecycle-delivery.mts');
 const context={site:{id:backofficeScope.siteId},deploy:{context:'deploy-preview',id:deployId,published:false}};
 const values={
  RVA_PAYMENTS_PREVIEW_ORIGINS:backofficeAlias,RVA_PAYMENTS_SUPABASE_URL:projectUrl,
  RVA_PAYMENTS_MODE:'sandbox',RVA_PAYMENTS_ENABLED:'true',RVA_PAYMENT_GATEWAY:'nmi',
  RVA_PAYMENTS_SANDBOX_RECIPIENTS:'existing@example.invalid',RVA_BACKOFFICE_TEST_RECIPIENTS:'backoffice@example.invalid',
 };
 const runtime={get:name=>values[name]};
 for(const origin of [backofficeAlias,immutable]){
  const env=backofficePreviewEnvironment(new Request(origin),context,runtime);
  assert.equal(env.get('RVA_BACKOFFICE_ENROLLMENT'),'true');
  assert.deepEqual(sandboxRecipients(env),['existing@example.invalid','backoffice@example.invalid']);
 }
 assert.throws(()=>backofficePreviewEnvironment(new Request(alias),context,runtime));
 assert.throws(()=>backofficePreviewEnvironment(new Request(backofficeAlias),{...context,deploy:{...context.deploy,published:true}},runtime));
 assert.ok(payments.config.path.includes('/api/payments/staff-invoice-send'));
 assert.equal(agreements.config.path,'/api/backoffice/agreements/deliver');
});

test('Enrollment preview sends the CAD enrollment sale to NMI in merchant test mode and records a sandbox outcome', async t => {
 const {default:payments}=await import('../netlify/enrollment-payment-preview-functions/payments.mts');
 const {newToken}=await import('../netlify/functions/_shared/payment-domain.mjs');
 const payerEmail='enrollment-proof@example.invalid';
 const runtime={
  RVA_PAYMENTS_PREVIEW_ORIGINS:alias,RVA_PAYMENTS_SUPABASE_URL:projectUrl,
  RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY:serviceKey,RVA_PAYMENTS_ENABLED:'true',
  RVA_PAYMENTS_MODE:'sandbox',RVA_PAYMENT_GATEWAY:'nmi',RVA_PAYMENTS_PROOF_RECIPIENTS:payerEmail,
  RVA_NMI_SANDBOX_API_KEY:'local-sandbox-api-fixture',RVA_NMI_SANDBOX_TOKENIZATION_KEY:'local-tokenization-fixture',
  RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY:'local-signing-fixture',RVA_NMI_SANDBOX_CAD_PROCESSOR_ID:'elavonemv',
 };
 const context={site:{id:scope.siteId},deploy:{context:'deploy-preview',id:deployId,published:false}};
 const quote={
  product:'program_plan',plan:'monthly',currency:'CAD',country:'CA',region:'ON',payer_email:payerEmail,
  enrollment_payment_option:'monthly',amount_cents:8900,
 };
 const attempt={reference:'preview-order',currency:'CAD',amount_cents:8900,provider_mode:'sandbox'};
 const gatewayUrl='https://secure.nmi.com/api/transact.php';
 const transactionId='91505';
 const transactions=[];
 const queries=[];
 const outcomes=[];
 const logs=[];
 t.mock.method(console,'info',(event,record)=>logs.push([event,JSON.parse(record)]));
 t.mock.method(globalThis,'fetch',async (url,init)=>{
  if(url===gatewayUrl){
   transactions.push({url,method:init.method,fields:Object.fromEntries(init.body)});
   return new Response(new URLSearchParams({
    response:'1',response_code:'100',responsetext:'APPROVED',type:'sale',transactionid:transactionId,customer_vault_id:'local-vault',
   }));
  }
  if(url==='https://secure.nmi.com/api/query.php'){
   queries.push({method:init.method,fields:Object.fromEntries(init.body)});
   return new Response(`<nm_response><transaction><transaction_id>${transactionId}</transaction_id>`+
    '<order_id>preview-order</order_id><processor_id>elavonemv</processor_id><currency>CAD</currency></transaction></nm_response>');
  }
  assert.ok(url.startsWith(projectUrl+'/rest/v1/rpc/'),url);
  const {p_action:action,p_data:data}=JSON.parse(init.body);
  if(action==='context')return Response.json(quote);
  if(action==='claim')return Response.json({...quote,attempt});
  if(action==='outcome'){
   outcomes.push(data);
   return Response.json({status:'succeeded'});
  }
  assert.equal(action,'summary');
  return Response.json({merchant_route:'CA_NMI',recurring_state:'active'});
 });
 const saved=globalThis.Netlify;
 globalThis.Netlify={env:{get:name=>runtime[name]}};
 t.after(()=>{globalThis.Netlify=saved;});
 const checkout={token:newToken(),consent:true,recurring_consent:true,enrollment_payment_option:'monthly'};
 const request=(action,body=checkout)=>new Request(alias+'/api/payments/'+action,{
  method:'POST',headers:{Origin:alias,'Content-Type':'application/json'},body:JSON.stringify(body),
 });
 const begin=await payments(request('begin'),context);
 assert.equal(begin.status,200);
 assert.deepEqual(await begin.json(),{
  gateway:'nmi',mode:'sandbox',tokenizationKey:'local-tokenization-fixture',
  enrollment_payment_option:'monthly',initial_amount_cents:8900,
 });
 assert.equal(transactions.length,0);

 const completed=await payments(request('complete',{...checkout,payment_token:'local-collect-fixture'}),context);
 assert.equal(completed.status,200);
 assert.equal((await completed.json()).payment_outcome,'succeeded');
 assert.deepEqual(transactions,[{url:gatewayUrl,method:'POST',fields:{
  type:'sale',security_key:'local-sandbox-api-fixture',test_mode:'enabled',payment:'creditcard',
  orderid:'preview-order',amount:'89.00',currency:'CAD',processor_id:'elavonemv',
  email:payerEmail,state:'ON',country:'CA',payment_token:'local-collect-fixture',customer_vault:'add_customer',
  initiated_by:'customer',stored_credential_indicator:'stored',billing_method:'initial_recurring',
 }}]);
 assert.deepEqual(outcomes,[{
  ...attempt,status:'paid',provider_transaction_id:transactionId,vault_id:'local-vault',failure_code:null,
 }]);
 assert.deepEqual(queries,[{method:'POST',fields:{security_key:'local-sandbox-api-fixture',transaction_id:transactionId}}]);
 assert.deepEqual(logs,[
  ['NMI merchant test sale',{orderId:'preview-order',transactionId,httpStatus:200,responseCode:'100',responseText:'APPROVED',
   processorId:'elavonemv',currency:'CAD',testMode:'enabled'}],
  ['NMI merchant test query',{transactionId,orderId:'preview-order',httpStatus:200,confirmed:true,processorId:'elavonemv',
   currency:'CAD',queryError:null}],
 ]);
});
