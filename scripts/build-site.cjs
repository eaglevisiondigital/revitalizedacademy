const fs=require('node:fs'),path=require('node:path');
const {config,deploymentGuard,isHabitPreview,portalPreview}=require('./staging/config.cjs');
const root=path.resolve(__dirname,'..');
const enrollmentCheckoutFiles=new Set([
 'pay/index.html',
 'pay/nmi-card.js',
 'pay/payment.css',
 'pay/payment.js',
]);
function build(env=process.env,output=path.join(root,'dist')){
 const c=config(env);deploymentGuard(c,env);
 const preview=portalPreview(env);
 const giftCards=preview?.name==='gift-cards';
 const enrollmentPayments=giftCards||preview?.name==='enrollment-payments';
 const giftPages=giftCards?[
  'gift-cards.html','gift-card-balance.html','css/gift-cards.css','assets/images/gift-card-laurel.svg',
  'member/billing.js','member/profile-preferences.js','css/dashboard-splash.css',
  ...require('../config/release-338-public-files.json').review_338
   .filter(file=>/^member\/(app|navigation|profile-photo|intake)\//.test(file)),
 ]:[];
 const corrections=preview?.name==='enrollment-corrections';
 const proofRoot=path.join(__dirname,'staging/enrollment-329');
 // Pinned MK4 entry point from b085581. Keep the shared release allowlist untouched.
 const intake=corrections ? ['index.html','intake.css','intake.js','questions.js'].map(name=>'member/intake/'+name) : [];
 const staffHelp=preview?.name==='staff-help';
 const publicFiles=require('../config/public-files.json');
 const files=staffHelp
  ? publicFiles.filter(file=>file==='portal/index.html'||(/^(assets|css|data|js|portal)\//.test(file)&&!file.endsWith('.html')))
  : [...publicFiles,...giftPages,...(enrollmentPayments?enrollmentCheckoutFiles:[]),...intake];
 // Resolve and validate before touching the output; never publish the repository root.
 if(path.resolve(output)===root)throw Error('Cannot publish repository root');
 fs.rmSync(output,{recursive:true,force:true});fs.mkdirSync(output,{recursive:true});
 for(const file of files){
  const approvedPath=/^((assets|css|data|js|member|portal|journey|v)\/.*\.(html|css|js|mjs|json|png|jpg|jpeg|webp|svg|ico|woff2?|mp4)|[^/]+\.(html|ico|png|webmanifest|txt|xml)|_redirects|_headers)$/.test(file);
  if(file.includes('..')||file.startsWith('/')||!(approvedPath||enrollmentPayments&&enrollmentCheckoutFiles.has(file)))throw Error('Unsafe public manifest path: '+file);
  const source=path.join(intake.includes(file)?proofRoot:root,file);if(fs.lstatSync(source).isSymbolicLink())throw Error('Public symlinks are forbidden');
  const target=path.join(output,file);fs.mkdirSync(path.dirname(target),{recursive:true});
  if(file.endsWith('.html')){
   const environmentScripts = /<script src="\/(?:runtime-config|js\/environment)\.js"><\/script>\s*/g;
   const text=fs.readFileSync(source,'utf8')
    .replace(environmentScripts, '')
    .replace(/<head([^>]*)>/i,'<head$1>\n<script src="/runtime-config.js"></script>\n<script src="/js/environment.js"></script>\n');
   fs.writeFileSync(target,text);
  }else fs.copyFileSync(source,target);
 }
 if(giftCards){
  // Reuse the pinned SDK. The staging portal intentionally omits legacy
  // owner-only utilities that are available only in the release archive.
  fs.copyFileSync(path.join(root,'node_modules/@supabase/supabase-js/dist/umd/supabase.js'),path.join(output,'js/supabase.min.js'));
  fs.copyFileSync(path.join(root,'portal/manifest.webmanifest'),path.join(output,'portal/manifest.webmanifest'));
  for(const page of ['portal/index.html','member/app/index.html','member/index.html','member/onboarding/index.html','pay/index.html']){
   const target=path.join(output,page);
   if(!fs.existsSync(target))continue;
   let html=fs.readFileSync(target,'utf8')
    .replace(/https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@2\.57\.4\/dist\/umd\/supabase(?:\.min)?\.js/g,'/js/supabase.min.js');
   if(page==='portal/index.html')html=html.replace(
    /<(?:script [^>]*src|link [^>]*href)="([^"?]+)(?:\?[^"]*)?"[^>]*>(?:<\/script>)?/g,
    (tag,url)=>url==='/runtime-config.js'||/^https:/.test(url)||fs.existsSync(path.join(output,path.posix.resolve('/portal',url)))?tag:'');
   fs.writeFileSync(target,html);
  }
 }
 const runtime=corrections
  ? fs.readFileSync(path.join(proofRoot,'transport.js'),'utf8')+'('+JSON.stringify(c)+','+JSON.stringify(require('./staging/enrollment-329/allowlist.json'))+');'
  : 'window.RVA_PUBLIC_CONFIG = '+JSON.stringify(c)+';';
 fs.writeFileSync(path.join(output,'runtime-config.js'),runtime+'\n');
 if(isHabitPreview(env)||preview){
  const checkoutSource = enrollmentPayments ? ' https://secure.nmi.com' : '';
  const policy = `connect-src 'self' ${c.supabaseUrl} ${corrections?'':'wss://'+c.projectRef+'.supabase.co'}${checkoutSource}; form-action 'self'; object-src 'none'; base-uri 'self'; worker-src 'none'`;
  fs.writeFileSync(path.join(output,'_headers'), `/*\n  Content-Security-Policy: ${policy}\n  X-Robots-Tag: noindex, nofollow, noarchive\n`);
  if(staffHelp){
   fs.writeFileSync(path.join(output,'_redirects'), [
    '/ /portal/ 302',
    '/index.html /portal/ 302',
    '/login /portal/ 302',
    '/help-center /portal/#help 302',
   ].join('\n')+'\n');
  }
  const receipt=(preview?.name ?? 'habit')+'-preview-build.json';
  fs.writeFileSync(path.join(output,receipt),JSON.stringify({commit:env.COMMIT_REF,projectRef:c.projectRef})+'\n');
  return {files:files.length+(staffHelp?4:giftCards?5:3),environment:c.environment};
 }
 return {files:files.length+1,environment:c.environment};
}
module.exports={build};
if(require.main===module)console.log(build());
