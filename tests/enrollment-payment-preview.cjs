const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {test}=require('node:test');
const {build}=require('../scripts/build-site.cjs');
const {config,deploymentGuard}=require('../scripts/staging/config.cjs');
const scope=require('../config/enrollment-payment-preview.json');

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
  for(const privatePath of ['supabase','netlify','config/enrollment-payment-preview.json']){
   assert.equal(fs.existsSync(path.join(dist,privatePath)),false);
  }
  const receipt=JSON.parse(fs.readFileSync(path.join(dist,'enrollment-payments-preview-build.json'),'utf8'));
  assert.deepEqual(receipt,{commit:buildEnv.COMMIT_REF,projectRef:scope.projectRef});
 }finally{fs.rmSync(parent,{recursive:true,force:true});}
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
 assert.deepEqual(payments.config.path.map(route=>route.split('/').at(-1)),['summary','staff-list','staff-checkout-safety','staff-create','begin','complete','refresh','cancel-recurring']);
 assert.equal(webhook.config.path,'/api/payments/nmi-webhook');
 const saved=globalThis.Netlify;
 globalThis.Netlify={env:localEnv({...runtime,RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY:'local-signing-fixture'})};
 try{
  const unauthenticatedWebhook=await webhook.default(new Request(alias+webhook.config.path,{method:'POST',body:'{}'}),context);
  assert.equal(unauthenticatedWebhook.status,401);
  assert.equal((await payments.default(new Request(alias+payments.config.path[0]),context)).status,403);
 }finally{globalThis.Netlify=saved;}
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
  RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY:'local-signing-fixture',RVA_NMI_SANDBOX_MERCHANT_ID:'1376550',
  RVA_NMI_SANDBOX_CAD_PROCESSOR_ID:'ccprocessora',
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
 const actions=[];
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
    '<order_id>preview-order</order_id><processor_id>8548094</processor_id><currency>CAD</currency></transaction></nm_response>');
  }
  assert.ok(url.startsWith(projectUrl+'/rest/v1/rpc/'),url);
  const {p_action:action,p_data:data}=JSON.parse(init.body);
  actions.push(action);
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
 const cadBinding='RVA_NMI_SANDBOX_CAD_PROCESSOR_ID';
 const cadRoute=runtime[cadBinding];
 runtime[cadBinding]='elavonemv';
 const blocked=await payments(request('complete',{...checkout,payment_token:'local-collect-fixture'}),context);
 assert.equal(blocked.status,503);
 assert.deepEqual(actions,['context']);
 assert.equal(transactions.length,0);
 runtime[cadBinding]=cadRoute;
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
  orderid:'preview-order',amount:'89.00',currency:'CAD',processor_id:'ccprocessora',
  email:payerEmail,state:'ON',country:'CA',payment_token:'local-collect-fixture',customer_vault:'add_customer',
  initiated_by:'customer',stored_credential_indicator:'stored',billing_method:'initial_recurring',
 }}]);
 assert.deepEqual(outcomes,[{
  ...attempt,status:'paid',provider_transaction_id:transactionId,vault_id:'local-vault',failure_code:null,
 }]);
 assert.deepEqual(queries,[{method:'POST',fields:{security_key:'local-sandbox-api-fixture',transaction_id:transactionId}}]);
 assert.deepEqual(logs,[
  ['NMI merchant test sale',{httpStatus:200,approved:true}],
  ['NMI merchant test query',{httpStatus:200,confirmed:true}],
 ]);
});
