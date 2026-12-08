const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{JSDOM}=require('jsdom');
const {execFileSync}=require('node:child_process');
const {resolve,paymentUrl}=require('../js/environment.js'),{config,deploymentGuard}=require('../scripts/staging/config.cjs'),{build}=require('../scripts/build-site.cjs'),{validateTarget,legalInputs}=require('../scripts/staging/provision.cjs');
const input={environment:'staging',supabaseUrl:'https://abcdefghijklmnopqrst.supabase.co',supabaseKey:'sb_publishable_synthetic',appOrigin:'https://stage.example.invalid',paymentMode:'synthetic'};
const env={RVA_ENVIRONMENT:input.environment,RVA_SUPABASE_URL:input.supabaseUrl,RVA_SUPABASE_PUBLISHABLE_KEY:input.supabaseKey,RVA_APP_ORIGIN:input.appOrigin,RVA_PAYMENT_MODE:input.paymentMode};
test('production mapping resolves to the known publishable project and branded recovery',()=>{const c=config({RVA_ENVIRONMENT:'production'});assert.equal(c.projectRef,'voalfpxiyznnqfcqcymd');assert.equal(c.recoveryRedirect,'https://revitalizedacademy.com/portal/password-reset.html');});
for(const [name,patch]of Object.entries({project:{supabaseUrl:'https://voalfpxiyznnqfcqcymd.supabase.co'},origin:{appOrigin:'https://revitalizedacademy.com'},www:{appOrigin:'https://www.revitalizedacademy.com'},alias:{appOrigin:'https://revitalizedacademy.netlify.app'},edge:{edgeBaseUrl:'https://voalfpxiyznnqfcqcymd.supabase.co/functions/v1'},callback:{notificationOrigin:'https://revitalizedacademy.com'},recovery:{recoveryOrigin:'https://revitalizedacademy.com'},secret:{supabaseKey:'sb_secret_never_public'},money:{paymentMode:'live'},incomplete:{supabaseKey:''}}))test('staging rejects unsafe '+name,()=>assert.throws(()=>resolve({...input,...patch})));
test('service-role JWT is rejected while matching legacy anon JWT is allowed',()=>{const key=p=>'header.'+Buffer.from(JSON.stringify(p)).toString('base64url')+'.signature';assert.throws(()=>resolve({...input,supabaseKey:key({role:'service_role',ref:'abcdefghijklmnopqrst'})}));assert.equal(resolve({...input,supabaseKey:key({role:'anon',ref:'abcdefghijklmnopqrst'})}).environment,'staging');});
test('all staging callbacks, signer invitations and recovery remain on its approved origin',()=>{const c=resolve(input);for(const k of ['onboardingUrl','signupRedirect','recoveryRedirect','staffRedirect','signerUrl'])assert.equal(new URL(c[k]).origin,input.appOrigin,k);});
test('staging supports an exact technical fallback while all generated links use the primary branded origin',()=>{const fallback='https://revitalizedacademy-staging.netlify.app',c=resolve({...input,appOrigin:'https://beta.revitalizedacademy.com',fallbackOrigins:[fallback]});assert.deepEqual(c.allowedOrigins,['https://beta.revitalizedacademy.com',fallback]);for(const k of ['onboardingUrl','signupRedirect','recoveryRedirect','staffRedirect','signerUrl'])assert.equal(new URL(c[k]).origin,'https://beta.revitalizedacademy.com',k);assert.throws(()=>resolve({...input,fallbackOrigins:['https://revitalizedacademy.com']}));});
test('dedicated temporary Netlify hostname needs only config',()=>assert.equal(resolve({...input,appOrigin:'https://rva-staging-example.netlify.app'}).signupRedirect,'https://rva-staging-example.netlify.app/member/onboarding/'));
test('synthetic payments never expose a checkout endpoint; production retains HTTPS behavior',()=>{assert.equal(paymentUrl('https://live-payment.invalid',resolve(input)),null);assert.equal(paymentUrl('https://provider.invalid',config({RVA_ENVIRONMENT:'production'})),'https://provider.invalid/');assert.equal(paymentUrl('javascript:alert(1)',config({RVA_ENVIRONMENT:'production'})),null);});
test('Netlify wrong site, branch, preview context and origin all fail before build',()=>{const good={NETLIFY:'true',SITE_ID:'stage-id',RVA_EXPECTED_NETLIFY_SITE_ID:'stage-id',URL:input.appOrigin,CONTEXT:'production',BRANCH:'codex/staging'};deploymentGuard(resolve(input),good);for(const patch of [{SITE_ID:'prod-id'},{BRANCH:'main'},{CONTEXT:'deploy-preview'},{URL:'https://revitalizedacademy.com'}])assert.throws(()=>deploymentGuard(resolve(input),{...good,...patch}));});
test('Netlify review builds bind only to the isolated staging project and exact review URL', () => {
 const origin = 'https://deploy-preview-81--revitalizedacademy-staging.netlify.app';
 const env = {
  NETLIFY: 'true',
  SITE_ID: '071b252e-a922-4846-a784-8dca1edad377',
  CONTEXT: 'deploy-preview',
  REVIEW_ID: '81',
  DEPLOY_PRIME_URL: origin,
 };
 const preview = config(env);
 assert.equal(preview.environment, 'staging');
 assert.equal(preview.projectRef, 'bvooallokgfktssadsrv');
 assert.equal(preview.paymentMode, 'synthetic');
 assert.deepEqual(preview.allowedOrigins, ['https://beta.revitalizedacademy.com', origin]);
 deploymentGuard(preview, env);
 assert.throws(() => config({...env, REVIEW_ID: '82'}), /preview URL/);
 assert.throws(() => config({...env, DEPLOY_PRIME_URL: 'https://revitalizedacademy.com'}), /preview URL/);
 assert.throws(() => deploymentGuard(preview, {...env, SITE_ID: 'production-site'}), /site identity/);
 assert.throws(() => deploymentGuard({...preview, paymentMode: 'existing'}, env), /synthetic payments/);
 const linkedOrigin = 'https://deploy-preview-81--revitalizedacademy.netlify.app';
 const linked = {...env, SITE_ID: 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06', DEPLOY_PRIME_URL: linkedOrigin, RVA_ENVIRONMENT: 'production'};
 const linkedPreview = config(linked);
 deploymentGuard(linkedPreview, linked);
 assert.equal(linkedPreview.projectRef, preview.projectRef);
 assert.equal(linkedPreview.paymentMode, 'synthetic');
 assert.deepEqual(linkedPreview.fallbackOrigins, [linkedOrigin]);
});
test('the isolated staff habit preview keeps the member dashboard on release hold', () => {
 const alias = 'https://deploy-preview-256--revitalizedacademy.netlify.app';
 const immutableOrigin = 'https://6b0000000000000000000000--revitalizedacademy.netlify.app';
 const commit = 'a'.repeat(40);
 const previewEnv = {
  NETLIFY: 'true',
  CONTEXT: 'deploy-preview',
  SITE_ID: 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',
  HEAD: 'codex/rva-habit-tracking-20261202',
  REVIEW_ID: '256',
  DEPLOY_PRIME_URL: alias,
  DEPLOY_URL: immutableOrigin,
  COMMIT_REF: commit,
  RVA_R12_PREVIEW_PUBLISHABLE_KEY: 'sb_publishable_fixture',
  RVA_ENVIRONMENT: 'production',
 };
 const dir = fs.mkdtempSync(path.join(os.tmpdir(),'rva-habit-preview-'));
 try {
  build(previewEnv,dir);
  const preview = config(previewEnv);
  assert.equal(preview.projectRef,'ferlxtisjxdvkjkgkqiy');
  assert.equal(preview.paymentMode,'synthetic');
  assert.deepEqual(preview.allowedOrigins,[alias,immutableOrigin]);
  assert.equal(preview.staffRedirect,alias+'/portal/');
  assert.equal(preview.onboardingUrl,alias+'/member/onboarding/');
  for (const page of ['portal/index.html','member/index.html','member/onboarding/index.html']) {
   const html = fs.readFileSync(path.join(dir,page),'utf8');
   assert.equal(html.match(/src="\/runtime-config\.js"/g)?.length, 1);
   assert.equal(html.match(/src="\/js\/environment\.js"/g)?.length, 1);
   assert.ok(html.indexOf('/runtime-config.js') < html.indexOf('/js/environment.js'));
   if (page.startsWith('member/')) {
    assert.match(html, /Enrollment &amp; Signature Center/);
    assert.doesNotMatch(html, /member110\.js|rm-today-habits/);
   }
  }
  assert.equal(fs.existsSync(path.join(dir,'member/member110.js')), false);
  assert.match(fs.readFileSync(path.join(dir,'_headers'),'utf8'), /connect-src 'self' https:\/\/ferlxtisjxdvkjkgkqiy\.supabase\.co/);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir,'habit-preview-build.json'),'utf8')),{commit,projectRef:preview.projectRef});
  assert.throws(() => config({...previewEnv, CONTEXT:'production'}), /unpublished Netlify Deploy Preview/);
  assert.throws(() => config({...previewEnv, CONTEXT:'branch-deploy'}), /unpublished Netlify Deploy Preview/);
  assert.throws(() => config({...previewEnv, DEPLOY_URL:alias}), /URL does not match/);
  assert.throws(() => config({...previewEnv, DEPLOY_URL:immutableOrigin+'/wrong'}), /URL does not match/);
  assert.throws(() => config({...previewEnv, RVA_R12_PREVIEW_PUBLISHABLE_KEY:'sb_secret_fixture'}), /publishable or anon/);
  assert.throws(() => deploymentGuard({...preview, projectRef:'bvooallokgfktssadsrv'},previewEnv), /isolated Supabase project/);
 } finally {
  fs.rmSync(dir,{recursive:true,force:true});
 }
});
test('Content Library builds only for its isolated pull request preview', () => {
 const alias = 'https://deploy-preview-274--revitalizedacademy.netlify.app';
 const immutableOrigin = 'https://6b0000000000000000000000--revitalizedacademy.netlify.app';
 const previewEnv = {
  NETLIFY: 'true',
  CONTEXT: 'deploy-preview',
  SITE_ID: 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',
  HEAD: 'codex/rva-content-library-tab-20261202',
  REVIEW_ID: '274',
  DEPLOY_PRIME_URL: alias,
  DEPLOY_URL: immutableOrigin,
  COMMIT_REF: 'b'.repeat(40),
  RVA_R12_PREVIEW_PUBLISHABLE_KEY: 'sb_publishable_fixture',
  RVA_ENVIRONMENT: 'production',
 };
 const preview = config(previewEnv);
 assert.deepEqual(config({...previewEnv, HEAD:'pull/274/head'}), preview);
 assert.equal(preview.environment, 'staging');
 assert.equal(preview.projectRef, 'ferlxtisjxdvkjkgkqiy');
 assert.equal(preview.paymentMode, 'synthetic');
 assert.deepEqual(preview.allowedOrigins, [alias, immutableOrigin]);
 for (const patch of [
  {CONTEXT:'production'}, {CONTEXT:'branch-deploy'}, {HEAD:'main'}, {REVIEW_ID:'275'},
  {SITE_ID:'071b252e-a922-4846-a784-8dca1edad377'}, {DEPLOY_PRIME_URL:'https://revitalizedacademy.com'},
  {DEPLOY_URL:alias}, {RVA_R12_PREVIEW_PUBLISHABLE_KEY:''},
 ]) assert.throws(() => config({...previewEnv, ...patch}));
 assert.throws(() => deploymentGuard({...preview, projectRef:'voalfpxiyznnqfcqcymd'},previewEnv));
 const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rva-content-library-preview-'));
 try {
  build(previewEnv, dir);
  const receipt = JSON.parse(fs.readFileSync(path.join(dir, 'content-library-preview-build.json'), 'utf8'));
  assert.deepEqual(receipt, {commit:previewEnv.COMMIT_REF, projectRef:preview.projectRef});
  const headers = fs.readFileSync(path.join(dir, '_headers'), 'utf8');
  assert.match(headers, /connect-src 'self' https:\/\/ferlxtisjxdvkjkgkqiy\.supabase\.co/);
  assert.doesNotMatch(headers, /voalfpxiyznnqfcqcymd/);
  for (const file of ['portal/index.html', 'portal/portal-programs.js', 'portal/portal-companion.js']) {
   assert.ok(fs.existsSync(path.join(dir, file)), file);
  }
 } finally {
  fs.rmSync(dir, {recursive:true, force:true});
 }
});
test('Elle Part B packages password recovery for its isolated pull request preview', () => {
 const alias = 'https://deploy-preview-276--revitalizedacademy.netlify.app';
 const immutableOrigin = 'https://6b0000000000000000000000--revitalizedacademy.netlify.app';
 const previewEnv = {
  NETLIFY: 'true', CONTEXT: 'deploy-preview', REVIEW_ID: '276',
  SITE_ID: 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',
  HEAD: 'rva-elle-part-b-preview', DEPLOY_PRIME_URL: alias, DEPLOY_URL: immutableOrigin,
  COMMIT_REF: 'c'.repeat(40), RVA_R12_PREVIEW_PUBLISHABLE_KEY: 'sb_publishable_fixture',
 };
 const preview = config(previewEnv);
 assert.deepEqual(config({...previewEnv, HEAD: 'pull/276/head'}), preview);
 assert.deepEqual(config({...previewEnv, HEAD: 'refs/pull/276/head'}), preview);
 assert.equal(preview.projectRef, 'ferlxtisjxdvkjkgkqiy');
 assert.equal(preview.paymentMode, 'synthetic');
 assert.equal(preview.recoveryRedirect, `${alias}/portal/password-reset.html`);
 assert.deepEqual(preview.allowedOrigins, [alias, immutableOrigin]);
 for (const patch of [{CONTEXT: 'production'}, {HEAD: 'main'}, {REVIEW_ID: '274'}, {SITE_ID: 'other'}]) {
  assert.throws(() => config({...previewEnv, ...patch}));
 }
 const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rva-elle-part-b-preview-'));
 try {
  build(previewEnv, dir);
  const receipt = JSON.parse(fs.readFileSync(path.join(dir, 'elle-part-b-preview-build.json'), 'utf8'));
  assert.deepEqual(receipt, {commit: previewEnv.COMMIT_REF, projectRef: preview.projectRef});
  const resetPage = fs.readFileSync(path.join(dir, 'portal/password-reset.html'), 'utf8');
  assert.equal(resetPage.match(/src="\/runtime-config\.js"/g)?.length, 1);
  assert.match(resetPage, /resetPasswordForEmail/);
  const headers = fs.readFileSync(path.join(dir, '_headers'), 'utf8');
  assert.match(headers, /connect-src 'self' https:\/\/ferlxtisjxdvkjkgkqiy\.supabase\.co/);
 } finally {
  fs.rmSync(dir, {recursive:true, force:true});
 }
});
test('client migration Deploy Preview publishes a commit receipt and connects only to its isolated backend', () => {
 const alias = 'https://deploy-preview-277--revitalizedacademy.netlify.app';
 const immutableOrigin = 'https://6b0000000000000000000001--revitalizedacademy.netlify.app';
 const previewEnv = {
  NETLIFY: 'true',
  CONTEXT: 'deploy-preview',
  SITE_ID: 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',
  HEAD: 'codex/rva-client-migration-surface-20261204',
  REVIEW_ID: '277',
  DEPLOY_PRIME_URL: alias,
  DEPLOY_URL: immutableOrigin,
  COMMIT_REF: 'c'.repeat(40),
  RVA_R12_PREVIEW_PUBLISHABLE_KEY: 'sb_publishable_fixture',
  RVA_ENVIRONMENT: 'production',
 };
 const preview = config(previewEnv);
 assert.equal(preview.environment, 'staging');
 assert.equal(preview.projectRef, 'ferlxtisjxdvkjkgkqiy');
 assert.equal(preview.paymentMode, 'synthetic');
 assert.deepEqual(preview.allowedOrigins, [alias, immutableOrigin]);
 for (const head of ['pull/277/head', 'refs/pull/277/head']) {
  assert.deepEqual(config({ ...previewEnv, HEAD: head }), preview);
 }
 for (const patch of [
  { CONTEXT: 'production' }, { CONTEXT: 'branch-deploy' },
  { SITE_ID: '071b252e-a922-4846-a784-8dca1edad377' }, { REVIEW_ID: '278' }, { HEAD: 'main' },
  { DEPLOY_URL: alias }, { COMMIT_REF: '' }, { RVA_R12_PREVIEW_PUBLISHABLE_KEY: '' },
 ]) assert.throws(() => config({ ...previewEnv, ...patch }));
 assert.throws(() => deploymentGuard({ ...preview, projectRef: 'voalfpxiyznnqfcqcymd' }, previewEnv));
 const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rva-client-migration-preview-'));
 try {
  build(previewEnv, dir);
  const receipt = JSON.parse(fs.readFileSync(path.join(dir, 'client-migration-preview-build.json'), 'utf8'));
  assert.deepEqual(receipt, { commit: previewEnv.COMMIT_REF, projectRef: preview.projectRef });
  const headers = fs.readFileSync(path.join(dir, '_headers'), 'utf8');
  assert.match(headers, /connect-src 'self' https:\/\/ferlxtisjxdvkjkgkqiy\.supabase\.co/);
  assert.doesNotMatch(headers, /voalfpxiyznnqfcqcymd/);
 } finally {
  fs.rmSync(dir, { recursive: true, force: true });
 }
});
test('staging database target refuses production, wrong ref, unverified TLS and existing generic hosts',()=>{const c=resolve(input),good={RVA_STAGING_PROJECT_REF:c.projectRef,RVA_STAGING_DATABASE_URL:'postgresql://postgres@db.'+c.projectRef+'.supabase.co/postgres?sslmode=verify-full'};assert(validateTarget(good,c));for(const value of ['postgresql://postgres@db.voalfpxiyznnqfcqcymd.supabase.co/postgres?sslmode=verify-full','postgresql://postgres@localhost/postgres',good.RVA_STAGING_DATABASE_URL.replace('verify-full','require')])assert.throws(()=>validateTarget({...good,RVA_STAGING_DATABASE_URL:value},c));});
test('runtime rejects staging config on an unapproved hostname and never initializes a client',()=>{const dom=new JSDOM('<body></body>',{url:'https://revitalizedacademy.com',runScripts:'outside-only'});dom.window.RVA_PUBLIC_CONFIG=input;assert.throws(()=>dom.window.eval(fs.readFileSync('js/environment.js','utf8')),/host is not allowed/);assert.equal(dom.window.RVA_ENV,undefined);dom.window.close();});
test('runtime accepts only the configured staging fallback hostname',()=>{const fallback='https://revitalizedacademy-staging.netlify.app',dom=new JSDOM('<body></body>',{url:fallback,runScripts:'outside-only'});dom.window.RVA_PUBLIC_CONFIG={...input,appOrigin:'https://beta.revitalizedacademy.com',fallbackOrigins:[fallback]};dom.window.eval(fs.readFileSync('js/environment.js','utf8'));assert.equal(dom.window.RVA_ENV.appOrigin,'https://beta.revitalizedacademy.com');assert(dom.window.RVA_ENV.allowedOrigins.includes(fallback));dom.window.close();});
test('built runtime preserves the exact staging fallback hostname',()=>{const fallback='https://revitalizedacademy-staging.netlify.app',dir=fs.mkdtempSync(path.join(os.tmpdir(),'rva-fallback-artifact-'));try{build({...env,RVA_APP_ORIGIN:'https://beta.revitalizedacademy.com',RVA_FALLBACK_ORIGINS:fallback},dir);const dom=new JSDOM('<body></body>',{url:fallback,runScripts:'outside-only'});dom.window.eval(fs.readFileSync(path.join(dir,'runtime-config.js'),'utf8'));assert.deepEqual([...dom.window.RVA_PUBLIC_CONFIG.fallbackOrigins],[fallback]);dom.window.eval(fs.readFileSync(path.join(dir,'js/environment.js'),'utf8'));assert(dom.window.RVA_ENV.allowedOrigins.includes(fallback));dom.window.close();}finally{fs.rmSync(dir,{recursive:true,force:true});}});
test('artifact is an exact public allowlist and never contains backend/private/secret artifacts',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rva-artifact-'));try{const result=build({...env,SUPABASE_SERVICE_ROLE_KEY:'sb_secret_CANARY',RESEND_API_KEY:'re_CANARY'},dir);const files=fs.readdirSync(dir,{recursive:true}).filter(f=>fs.statSync(path.join(dir,f)).isFile());assert.equal(files.length,result.files);
 for(const f of files){assert(!/^(supabase|docs|tests|scripts|config|site-build|\.staging-private|node_modules)\//.test(f),f);assert(!/\.sql$|evidence\.json|AGENTS|SECURITY_MODEL/.test(f));if(/\.(m?js|json|html)$/.test(f)){const text=fs.readFileSync(path.join(dir,f),'utf8');assert(!text.includes('sb_secret_CANARY')&&!text.includes('re_CANARY'));assert(!text.includes('sb_secret_')||f==='js/environment.js');}}
 for(const file of ['consult.html','webinar.html','member/index.html','member/onboarding/index.html','portal/password-reset.html']){const html=fs.readFileSync(path.join(dir,file),'utf8');assert(html.indexOf('/runtime-config.js')<html.indexOf('/js/environment.js'));}
 const consult=new JSDOM(fs.readFileSync(path.join(dir,'consult.html'),'utf8')).window.document;assert(consult.querySelector('form[data-netlify]'));
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
function localAssetPaths(html, file) {
 const dom = new JSDOM(html);
 const assets = [];
 for (const element of dom.window.document.querySelectorAll('script[src],img[src],link[rel="stylesheet"][href]')) {
  const source = (element.getAttribute('src') || element.getAttribute('href')).split(/[?#]/)[0];
  if (/^(https?:|data:|\/\/)/.test(source)) continue;
  assets.push(path.posix.normalize(source.startsWith('/') ? source.slice(1) : path.posix.join(path.posix.dirname(file), source)));
 }
 dom.window.close();
 return assets;
}

test('artifact includes every checked-in local dependency of its pages',()=>{
 const manifest = new Set(require('../config/public-files.json'));
 const productionPortal = execFileSync('git', ['show', 'a5da4abd6e51a05b7d05aa893c9b20456a70ef7d:portal/index.html'], {encoding:'utf8'});
 const lockedPortalAssets = new Set(localAssetPaths(productionPortal, 'portal/index.html').filter(asset => !fs.existsSync(asset)));
 const knownOutreachGaps = new Set([
  'assets/css/styles.css', 'assets/images/logo-gold.png', 'assets/images/outreach-bikes-20260807.jpg',
  'assets/images/outreach-community-20260807.jpg', 'assets/images/outreach-connection-20260807.jpg',
  'assets/images/footer-raise-reign-reach.png', 'assets/js/site.js'
 ]);
 for (const file of manifest) {
  if (!file.endsWith('.html')) continue;
  for (const asset of localAssetPaths(fs.readFileSync(file,'utf8'), file)) {
   if (asset === 'runtime-config.js' || manifest.has(asset)) continue;
   if (file === 'portal/index.html' && lockedPortalAssets.has(asset)) continue;
   if (file === 'outreach.html' && knownOutreachGaps.has(asset)) continue;
   assert.fail(file + ': ' + asset);
  }
 }
});
test('production bindings are confined to the validated configuration and guarded legacy entrypoints',()=>{
 const guarded = new Set(['js/environment.js', 'js/revitalized-data.js', 'portal/portal.js', 'portal/portal-mfa.js']);
 for (const file of require('../config/public-files.json')) {
  if (/\.m?js$/.test(file) && !guarded.has(file)) assert.doesNotMatch(fs.readFileSync(file,'utf8'), /voalfpxiyznnqfcqcymd|sb_publishable_09WC/, file);
 }
});
test('legal manifest records exact recovered hashes and protected seed input is never deployable',()=>{const m=require('../config/legal-manifest.json');assert.deepEqual(m.map(x=>x.version),['MK7','MK.1']);assert(m.every(x=>/^[a-f0-9]{64}$/.test(x.content_hash)&&/^[a-f0-9]{64}$/.test(x.pdf_sha256)));assert(!require('../config/public-files.json').some(x=>/legal|contract-mk7|nda-mk1/.test(x)));});
test('first-step bridge uses staging endpoint and cannot cancel independent Netlify capture on mirror failure',async()=>{const dom=new JSDOM('<form data-vitality-lead-form><input name="first_name" value="Synthetic"><input name="last_name" value="Adult"><input name="email" value="synthetic@example.invalid"><input name="phone" value="5550100"></form>',{url:input.appOrigin,runScripts:'outside-only'});const calls=[];dom.window.RVA_PUBLIC_CONFIG=input;dom.window.eval(fs.readFileSync('js/environment.js','utf8'));dom.window.fetch=async(url,options)=>{calls.push({url,options});throw Error('Synthetic mirror unavailable');};dom.window.eval(fs.readFileSync('js/revitalized-data.js','utf8'));const event=new dom.window.Event('submit',{bubbles:true,cancelable:true});dom.window.document.querySelector('form').dispatchEvent(event);await new Promise(r=>setImmediate(r));assert.equal(event.defaultPrevented,false);assert.equal(calls.length,1);assert.equal(calls[0].url,input.supabaseUrl+'/functions/v1/public-intake');assert.equal(JSON.parse(calls[0].options.body).first_name,'Synthetic');dom.window.close();});
test('invalid legal bytes fail before a database connection',()=>{const d=fs.mkdtempSync(path.join(os.tmpdir(),'rva-legal-'));try{fs.writeFileSync(path.join(d,'templates.json'),JSON.stringify(require('../config/legal-manifest.json').map(r=>({...r,content_text:'changed'}))));assert.throws(()=>legalInputs(d),/content hash mismatch/);}finally{fs.rmSync(d,{recursive:true,force:true});}});

test('unknown config fields cannot enter the public resolved object',()=>{const c=resolve({...input,SUPABASE_SERVICE_ROLE_KEY:'secret',providerToken:'secret'});assert.equal(c.SUPABASE_SERVICE_ROLE_KEY,undefined);assert.equal(c.providerToken,undefined);});

test('CL-12 builds only on the exact isolated Deploy Preview and publishes the Nutrition assets', () => {
 const alias = 'https://deploy-preview-291--revitalizedacademy.netlify.app';
 const immutable = 'https://6b0000000000000000000000--revitalizedacademy.netlify.app';
 const env = {
  NETLIFY: 'true', CONTEXT: 'deploy-preview', REVIEW_ID: '291',
  SITE_ID: 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',
  HEAD: 'codex/rva-client-meal-photo-20261205', DEPLOY_PRIME_URL: alias, DEPLOY_URL: immutable,
  COMMIT_REF: 'd'.repeat(40), RVA_R12_PREVIEW_PUBLISHABLE_KEY: 'sb_publishable_fixture',
 };
 const preview = config(env);
 assert.deepEqual(preview.allowedOrigins, [alias, immutable]);
 assert.equal(preview.projectRef, 'ferlxtisjxdvkjkgkqiy');
 assert.equal(preview.paymentMode, 'synthetic');
 for (const HEAD of ['pull/291/head', 'refs/pull/291/head']) assert.deepEqual(config({...env, HEAD}), preview);
 for (const patch of [{CONTEXT:'production'}, {CONTEXT:'branch-deploy'}, {HEAD:'main'}, {REVIEW_ID:'287'},
  {SITE_ID:'071b252e-a922-4846-a784-8dca1edad377'}, {DEPLOY_PRIME_URL:'https://revitalizedacademy.com'},
  {DEPLOY_URL:alias}, {COMMIT_REF:''}, {RVA_R12_PREVIEW_PUBLISHABLE_KEY:'sb_secret_never_public'}]) {
  assert.throws(() => config({...env, ...patch}));
 }
 assert.throws(() => deploymentGuard({...preview, projectRef:'voalfpxiyznnqfcqcymd'}, env));
 const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rva-meal-photo-preview-'));
 try {
  build(env, dir);
  const receipt = JSON.parse(fs.readFileSync(path.join(dir, 'meal-photo-preview-build.json'), 'utf8'));
  assert.deepEqual(receipt, {commit:env.COMMIT_REF, projectRef:preview.projectRef});
  const html = fs.readFileSync(path.join(dir, 'member/nutrition/index.html'), 'utf8');
  assert.match(html, /\/member\/client-meal-photo\.js/);
  assert.match(fs.readFileSync(path.join(dir, '_headers'), 'utf8'), /X-Robots-Tag: noindex/);
  for (const file of ['member/client-meal-photo.js', 'member/client-nutrition.js', 'member/client-nutrition-voice.js']) {
   assert.ok(fs.existsSync(path.join(dir, file)), file);
  }
  assert.equal(fs.existsSync(path.join(dir, 'supabase/functions/meal-photo-analysis/index.ts')), false);
 } finally { fs.rmSync(dir, {recursive:true, force:true}); }
});
