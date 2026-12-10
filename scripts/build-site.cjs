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
 const enrollmentPayments=preview?.name==='enrollment-payments';
 const staffHelp=preview?.name==='staff-help';
 const publicFiles=require('../config/public-files.json');
 const files=staffHelp
  ? publicFiles.filter(file=>file==='portal/index.html'||(/^(assets|css|data|js|portal)\//.test(file)&&!file.endsWith('.html')))
  : [...publicFiles,...(enrollmentPayments?enrollmentCheckoutFiles:[])];
 // Resolve and validate before touching the output; never publish the repository root.
 if(path.resolve(output)===root)throw Error('Cannot publish repository root');
 fs.rmSync(output,{recursive:true,force:true});fs.mkdirSync(output,{recursive:true});
 for(const file of files){
  const approvedPath=/^((assets|css|data|js|member|portal|journey|v)\/.*\.(html|css|js|mjs|json|png|jpg|jpeg|webp|svg|ico|woff2?|mp4)|[^/]+\.(html|ico|png|webmanifest|txt|xml)|_redirects|_headers)$/.test(file);
  if(file.includes('..')||file.startsWith('/')||!(approvedPath||enrollmentPayments&&enrollmentCheckoutFiles.has(file)))throw Error('Unsafe public manifest path: '+file);
  const source=path.join(root,file);if(fs.lstatSync(source).isSymbolicLink())throw Error('Public symlinks are forbidden');
  const target=path.join(output,file);fs.mkdirSync(path.dirname(target),{recursive:true});
  if(file.endsWith('.html')){
   const environmentScripts = /<script src="\/(?:runtime-config|js\/environment)\.js"><\/script>\s*/g;
   const text=fs.readFileSync(source,'utf8')
    .replace(environmentScripts, '')
    .replace(/<head([^>]*)>/i,'<head$1>\n<script src="/runtime-config.js"></script>\n<script src="/js/environment.js"></script>\n');
   fs.writeFileSync(target,text);
  }else fs.copyFileSync(source,target);
 }
 fs.writeFileSync(path.join(output,'runtime-config.js'),'window.RVA_PUBLIC_CONFIG = '+JSON.stringify(c)+';\n');
 if(isHabitPreview(env)||preview){
  const checkoutSource = enrollmentPayments ? ' https://secure.nmi.com' : '';
  const policy = `connect-src 'self' ${c.supabaseUrl} wss://${c.projectRef}.supabase.co${checkoutSource}; form-action 'self'; object-src 'none'; base-uri 'self'; worker-src 'none'`;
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
if(require.main===module)console.log(build());
