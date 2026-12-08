const fs=require('node:fs'),path=require('node:path');
const {config,deploymentGuard,isHabitPreview,portalPreview}=require('./staging/config.cjs');
const root=path.resolve(__dirname,'..');
function build(env=process.env,output=path.join(root,'dist')){
 const c=config(env);deploymentGuard(c,env);
 const files=require('../config/public-files.json');
 // Resolve and validate before touching the output; never publish the repository root.
 if(path.resolve(output)===root)throw Error('Cannot publish repository root');
 fs.rmSync(output,{recursive:true,force:true});fs.mkdirSync(output,{recursive:true});
 for(const file of files){
  if(file.includes('..')||file.startsWith('/')||!/^((assets|css|data|js|member|portal|journey|v)\/.*\.(html|css|js|mjs|json|png|jpg|jpeg|webp|svg|ico|woff2?|mp4)|[^/]+\.(html|ico|png|webmanifest|txt|xml)|_redirects|_headers)$/.test(file))throw Error('Unsafe public manifest path: '+file);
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
 const summaryPath = path.join(output, 'member/app/nutrition-summary/index.html');
 fs.mkdirSync(path.dirname(summaryPath), { recursive: true });
 const memberPage = fs.readFileSync(path.join(output, 'member/app/index.html'), 'utf8');
 fs.writeFileSync(summaryPath, memberPage.replace(/href="#/g, 'href="/member/app/#')
  .replace('href="/member/app/#home" class="rva-client-back" id="client-back" aria-label="Back to Home"', 'href="/member/app/#nutrition" class="rva-client-back" id="client-back" aria-label="Back to Meal Plans"')
  .replace('Client Home | ReVitalized Academy', 'Nutrition Summary | ReVitalized Academy'));
 fs.writeFileSync(path.join(output,'runtime-config.js'),'window.RVA_PUBLIC_CONFIG = '+JSON.stringify(c)+';\n');
 const preview=portalPreview(env);
 if(isHabitPreview(env)||preview){
  const policy = `connect-src 'self' ${c.supabaseUrl} wss://${c.projectRef}.supabase.co; form-action 'self'; object-src 'none'; base-uri 'self'; worker-src 'none'`;
  fs.writeFileSync(path.join(output,'_headers'), `/*\n  Content-Security-Policy: ${policy}\n  X-Robots-Tag: noindex, nofollow, noarchive\n`);
  const receipt=(preview?.name ?? 'habit')+'-preview-build.json';
  fs.writeFileSync(path.join(output,receipt),JSON.stringify({commit:env.COMMIT_REF,projectRef:c.projectRef})+'\n');
  return {files:files.length+4,environment:c.environment};
 }
 return {files:files.length+2,environment:c.environment};
}
module.exports={build};
if(require.main===module)console.log(build());
