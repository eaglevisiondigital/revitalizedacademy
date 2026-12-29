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
 if([env.HEAD,env.BRANCH].includes('codex/personal-wins-coaching')) return require('./staging/weekly-checkin/build.cjs').buildReview(env,output);
 if(env.CONTEXT==='deploy-preview' && env.REVIEW_ID==='476') return require('./staging/agreement-sign-preview.cjs')(env,path.join(output,'agreement-preview'));
 if(env.CONTEXT==='deploy-preview' && [env.HEAD,env.BRANCH].includes('codex/rva-nutrition-priorities-20261230')) return require('./staging/nutrition-priorities/build.cjs').preview(env,output);
 if(env.CONTEXT==='deploy-preview' && env.REVIEW_ID==='462') return require('./staging/mission-editor/build.cjs').preview(env,output);
 if(env.CONTEXT==='deploy-preview' && [env.HEAD,env.BRANCH].some(ref=>['codex/rva-round-a-20261222','codex/rva-detox-nutrition-20261227','codex/biometrics-progress-split'].includes(ref))) return require('./staging/round-a/build.cjs').build(env,output);
 if(env.CONTEXT==='deploy-preview' && (['420','470'].includes(env.REVIEW_ID) || [env.HEAD,env.BRANCH].some(ref=>['codex/rva-bowel-history-20261221','codex/rva-founder-items-20261228'].includes(ref)))) return require('./staging/weekly-checkin/build.cjs').buildReview(env,output);
 if(env.CONTEXT==='deploy-preview' && [env.HEAD,env.BRANCH].includes('codex/rva-navigation-full-20261221')) return require('./staging/navigation-shell/build.cjs').build(env,output);
 if(env.CONTEXT==='deploy-preview' && [env.HEAD,env.BRANCH].includes('codex/rva-audit-followon-20261220')) return require('./staging/audit-followon.cjs').build(env,output);
 const c=config(env);deploymentGuard(c,env);
 if(env.CONTEXT==='deploy-preview' && [env.HEAD,env.BRANCH].includes('codex/rva-411-builder-fix')){
  return require('./staging/agreement-return.cjs')(env,c,output);
 }
 const preview=portalPreview(env);
 const enrollmentPayments=preview?.name==='enrollment-payments';
 const corrections=preview?.name==='enrollment-corrections';
 const proofRoot=path.join(__dirname,'staging/enrollment-329');
 // Pinned MK4 entry point from b085581. Keep the shared release allowlist untouched.
 const intake=corrections ? ['index.html','intake.css','intake.js','questions.js'].map(name=>'member/intake/'+name) : [];
 const staffHelp=preview?.name==='staff-help';
 const publicFiles=require('../config/public-files.json');
 const files=staffHelp
  ? publicFiles.filter(file=>file==='portal/index.html'||file==='member/navigation/local-day.js'||(/^(assets|css|data|js|portal)\//.test(file)&&!file.endsWith('.html')))
  : [...publicFiles,...(enrollmentPayments?enrollmentCheckoutFiles:[]),...intake];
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
   let text=fs.readFileSync(source,'utf8')
    .replace(environmentScripts, '')
    .replace(/<head([^>]*)>/i,'<head$1>\n<script src="/runtime-config.js"></script>\n<script src="/js/environment.js"></script>\n');
   // The draft predates the Meal plan button. Current main already loads this script.
   if(preview?.name==='supplements' && file==='portal/index.html' && !text.includes('src="portal-coach-meals.js?')) {
    text=text.replace('  <script defer src="portal-coaching.js?', '  <script defer src="portal-coach-meals.js?v=20261230"></script>\n  <script defer src="portal-coaching.js?');
   }
   fs.writeFileSync(target,text);
  }else fs.copyFileSync(source,target);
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
  return {files:files.length+(staffHelp?4:3),environment:c.environment};
 }
 return {files:files.length+1,environment:c.environment};
}
module.exports={build};
if(require.main===module)Promise.resolve(build()).then(console.log);
