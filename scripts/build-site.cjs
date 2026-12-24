const fs=require('node:fs'),path=require('node:path');
const {config,deploymentGuard,isHabitPreview,portalPreview}=require('./staging/config.cjs');
const root=path.resolve(__dirname,'..');
const enrollmentCheckoutFiles=new Set([
 'pay/index.html',
 'pay/nmi-card.js',
 'pay/payment.css',
 'pay/payment.js',
]);
const subscriptionCheckoutFiles=[
 'pay/subscription/index.html',
 'pay/subscription/checkout.js',
];
function build(env=process.env,output=path.join(root,'dist')){
 const c=config(env);deploymentGuard(c,env);
 const preview=portalPreview(env);
 const billing=preview?.name==='nmi-billing';
 // The verified TEST merchant's browser key resolves on the standard
 // host. This exception applies only to the approved billing review.
 const testFields=billing && preview.review===preview.acceptance.review;
 if(testFields && !/^[a-f0-9]{64}$/.test(preview.testFieldsKeySha256)){
  throw Error('Missing verified TEST field binding');
 }
 const assignedBilling=testFields&&preview.review==='350';
 const enrollmentPayments=preview?.name==='enrollment-payments'||billing;
 const checkoutFiles=new Set([
  ...(enrollmentPayments?enrollmentCheckoutFiles:[]),
  ...(assignedBilling?['portal/portal-test-financial.js']:[]),
  ...(billing?[...subscriptionCheckoutFiles,'portal/portal-test-hold.js']:[]),
 ]);
 const corrections=preview?.name==='enrollment-corrections';
 const proofRoot=path.join(__dirname,'staging/enrollment-329');
 // Pinned MK4 entry point from b085581. Keep the shared release allowlist untouched.
 const intake=corrections ? ['index.html','intake.css','intake.js','questions.js'].map(name=>'member/intake/'+name) : [];
 const staffHelp=preview?.name==='staff-help';
 const publicFiles=require('../config/public-files.json');
 const files=staffHelp
  ? publicFiles.filter(file=>file==='portal/index.html'||(/^(assets|css|data|js|portal)\//.test(file)&&!file.endsWith('.html')))
  : [...publicFiles,...checkoutFiles,...intake];
 // Resolve and validate before touching the output; never publish the repository root.
 if(path.resolve(output)===root)throw Error('Cannot publish repository root');
 fs.rmSync(output,{recursive:true,force:true});fs.mkdirSync(output,{recursive:true});
 for(const file of files){
  const approvedPath=/^((assets|css|data|js|member|portal|journey|v)\/.*\.(html|css|js|mjs|json|png|jpg|jpeg|webp|svg|ico|woff2?|mp4)|[^/]+\.(html|ico|png|webmanifest|txt|xml)|_redirects|_headers)$/.test(file);
  if(file.includes('..')||file.startsWith('/')||!(approvedPath||checkoutFiles.has(file)))throw Error('Unsafe public manifest path: '+file);
  const source=path.join(intake.includes(file)?proofRoot:root,file);if(fs.lstatSync(source).isSymbolicLink())throw Error('Public symlinks are forbidden');
  const target=path.join(output,file);fs.mkdirSync(path.dirname(target),{recursive:true});
  if(file.endsWith('.html')){
   const environmentScripts = /<script src="\/(?:runtime-config|js\/environment)\.js"><\/script>\s*/g;
   let text=fs.readFileSync(source,'utf8')
    .replace(environmentScripts, '')
    .replace(/<head([^>]*)>/i,'<head$1>\n<script src="/runtime-config.js"></script>\n<script src="/js/environment.js"></script>\n');
   if(billing&&file==='portal/index.html'){
    if(assignedBilling){
     const entry='<script defer src="portal-payment-requests.js';
     if(text.split(entry).length!==2)throw Error('Missing unique payment request entry');
     text=text.replace(entry,'<script defer src="portal-test-financial.js"></script>\n'+entry);
    }
    text=text.replace('</body>', '<script defer src="/pay/nmi-card.js"></script>\n<script defer src="portal-test-hold.js"></script>\n</body>');
   }
   if(billing){
    // The stable preview alias must load staff, checkout and member assets from the same commit.
    text=text.replace(/(src|href)="((?:portal[\w-]*|\/pay\/[\w/-]+|\/member\/onboarding\/onboarding)\.(?:js|css))(?:\?v=[^"]*)?"/g,
      (tag, attribute, url) => {
       const asset=path.posix.resolve('/',path.posix.dirname(file),url).slice(1);
       return files.includes(asset) ? attribute+'="'+url+'?v='+env.COMMIT_REF.slice(0,12)+'"' : tag;
      });
   }
   fs.writeFileSync(target,text);
  }else fs.copyFileSync(source,target);
 }
 const runtime=corrections
  ? fs.readFileSync(path.join(proofRoot,'transport.js'),'utf8')+'('+JSON.stringify(c)+','+JSON.stringify(require('./staging/enrollment-329/allowlist.json'))+');'
  : 'window.RVA_PUBLIC_CONFIG = '+JSON.stringify(billing ? {...c, managedBillingOnly:true,
    ...(testFields && preview.review==='350' ? {agreementSelectorVersion:'CA-3M-TEST-20261222.1',agreementSelectorOrigin:c.appOrigin} : {}),
    ...(testFields ? {testFieldsKeySha256:preview.testFieldsKeySha256} : {})} : c)+';';
 fs.writeFileSync(path.join(output,'runtime-config.js'),runtime+'\n');
 if(isHabitPreview(env)||preview){
  const checkoutSource = billing ? ' https://sandbox.nmi.com' : enrollmentPayments ? ' https://secure.nmi.com' : '';
  const policy = `connect-src 'self' ${c.supabaseUrl} ${corrections?'':'wss://'+c.projectRef+'.supabase.co'}${checkoutSource}; form-action 'self'; object-src 'none'; base-uri 'self'; worker-src 'none'`;
  const fieldsOrigin = testFields ? 'https://secure.nmi.com' : 'https://sandbox.nmi.com';
  const payPolicy = billing ? policy.replace(checkoutSource,' '+fieldsOrigin) : policy;
  const checkoutPolicy = billing
   ? `/pay/*\n  Content-Security-Policy: ${payPolicy}; script-src 'self' https://cdn.jsdelivr.net ${fieldsOrigin}; frame-src ${fieldsOrigin}\n`
   : '';
  fs.writeFileSync(path.join(output,'_headers'), `/*\n  Content-Security-Policy: ${policy}\n  X-Robots-Tag: noindex, nofollow, noarchive\n${checkoutPolicy}`);
  if(staffHelp){
   fs.writeFileSync(path.join(output,'_redirects'), [
    '/ /portal/ 302',
    '/index.html /portal/ 302',
    '/login /portal/ 302',
    '/help-center /portal/#help 302',
   ].join('\n')+'\n');
  }
  const receipt=(preview?.name ?? 'habit')+'-preview-build.json';
  const evidence={commit:env.COMMIT_REF,projectRef:c.projectRef,...(billing&&{paymentHost:'sandbox.nmi.com'}),
   ...(testFields&&{collectHost:new URL(fieldsOrigin).hostname})};
  fs.writeFileSync(path.join(output,receipt),JSON.stringify(evidence)+'\n');
  return {files:files.length+(staffHelp?4:3),environment:c.environment};
 }
 return {files:files.length+1,environment:c.environment};
}
module.exports={build};
if(require.main===module)console.log(build());
