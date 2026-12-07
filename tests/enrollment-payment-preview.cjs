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
