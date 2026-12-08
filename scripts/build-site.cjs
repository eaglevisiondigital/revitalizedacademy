const fs=require('node:fs'),path=require('node:path');
const {config,deploymentGuard,isHabitPreview,portalPreview}=require('./staging/config.cjs');
const root=path.resolve(__dirname,'..');
const enrollmentCheckoutFiles=new Set([
 'pay/index.html',
 'pay/nmi-card.js',
 'pay/payment.css',
 'pay/payment.js',
]);
const enrollmentMemberFiles = [
 'member/account/index.html',
 'member/account/account.css',
 'member/account/account.js',
 'member/billing.css',
 'member/billing.js',
 'member/member-notifications.css',
 'member/member-notifications.js',
 'member/messages/index.html',
 'member/messages/messages.css',
 'member/messages/messages.js',
 'member/ai-coach/index.html',
 'member/ai-coach/ai-coach.css',
 'member/ai-coach/ai-coach.js',
];
const enrollmentEntryFiles = new Set(['member/index.html', 'member/onboarding/index.html']);
const commerceCatalogFiles = ['portal/portal-commerce-catalog.css', 'portal/portal-commerce-catalog.js'];
const commerceCatalogMarkup = [
 ['<!-- preview-commerce-catalog-styles -->', '<link rel="stylesheet" href="/portal/portal-commerce-catalog.css?v=1">'],
 ['<!-- preview-commerce-catalog-script -->', '<script defer src="/portal/portal-commerce-catalog.js?v=1"></script>'],
];
const enrollmentMemberNavigation = [
 '<nav id="member-account-links" class="actions" aria-label="Member account" hidden>',
 '<a href="/member/account/#billing">Billing</a>',
 '<a href="/member/account/#notifications">Notifications</a>',
 '</nav>',
 '<nav id="member-paid-links" class="actions" aria-label="Member services" hidden>',
 '<a href="/member/messages/">Coach Messages</a>',
 '<a href="/member/ai-coach/">AI Coach</a>',
 '</nav>',
].join('\n');
function build(env=process.env,output=path.join(root,'dist')){
 const c=config(env);deploymentGuard(c,env);
 const preview=portalPreview(env);
 const enrollmentMemberRoutes=c.commerceCatalogEnabled === true;
 const enrollmentPayments=preview?.name === 'enrollment-payments' || enrollmentMemberRoutes;
 const files=[...require('../config/public-files.json'),...(enrollmentPayments?enrollmentCheckoutFiles:[]),
  ...(enrollmentMemberRoutes ? enrollmentMemberFiles : []),
  ...(c.commerceCatalogEnabled ? commerceCatalogFiles : [])];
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
   let text=fs.readFileSync(source,'utf8')
    .replace(environmentScripts, '')
    .replace(/<head([^>]*)>/i,'<head$1>\n<script src="/runtime-config.js"></script>\n<script src="/js/environment.js"></script>\n');
   if(c.commerceCatalogEnabled && file === 'portal/index.html'){
    for (const [marker, markup] of commerceCatalogMarkup) {
     if (text.split(marker).length !== 2) throw Error('Expected one Commerce Catalog marker in '+file);
     text=text.replace(marker,markup);
    }
   }
   if(enrollmentMemberRoutes && enrollmentEntryFiles.has(file)){
    const marker = '<div id="enrollments">';
    if(text.split(marker).length !== 2)throw Error('Expected one enrollment navigation marker in '+file);
    text = text.replace(marker, enrollmentMemberNavigation+'\n'+marker);
    const onboardingVersion = c.backofficeEnrollmentEnabled ? 104 : 103;
    text = text.replace(/\/member\/onboarding\/onboarding\.js\?v=\d+/, `/member/onboarding/onboarding.js?v=${onboardingVersion}`);
   }
   fs.writeFileSync(target,text);
  }else fs.copyFileSync(source,target);
 }
 fs.writeFileSync(path.join(output,'runtime-config.js'),'window.RVA_PUBLIC_CONFIG = '+JSON.stringify(c)+';\n');
 if(isHabitPreview(env)||preview){
  const checkoutSource = enrollmentPayments ? ' https://secure.nmi.com' : '';
  const policy = `connect-src 'self' ${c.supabaseUrl} wss://${c.projectRef}.supabase.co${checkoutSource}; form-action 'self'; object-src 'none'; base-uri 'self'; worker-src 'none'`;
  fs.writeFileSync(path.join(output,'_headers'), `/*\n  Content-Security-Policy: ${policy}\n  X-Robots-Tag: noindex, nofollow, noarchive\n`);
  const receipt=(preview?.name ?? 'habit')+'-preview-build.json';
  fs.writeFileSync(path.join(output,receipt),JSON.stringify({commit:env.COMMIT_REF,projectRef:c.projectRef})+'\n');
  return {files:files.length+3,environment:c.environment};
 }
 return {files:files.length+1,environment:c.environment};
}
module.exports={build};
if(require.main===module)console.log(build());
