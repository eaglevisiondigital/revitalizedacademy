const {resolve}=require('../../js/environment.js');
const previewSites = new Map([
 ['071b252e-a922-4846-a784-8dca1edad377', 'revitalizedacademy-staging.netlify.app'],
 ['ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06', 'revitalizedacademy.netlify.app'],
]);
const stagingOrigin = 'https://beta.revitalizedacademy.com';
const migrationReviewOrigin = 'https://deploy-preview-81--revitalizedacademy.netlify.app';
const portalPreviewProject = 'ferlxtisjxdvkjkgkqiy';

function previewOrigin(env) {
 if (!env.NETLIFY || env.CONTEXT !== 'deploy-preview') return null;
 const host = previewSites.get(env.SITE_ID);
 if (!host) return null;
 if (!/^[1-9][0-9]*$/.test(env.REVIEW_ID || '')) throw Error('A staging preview requires a pull request number');
 const origin = 'https://deploy-preview-' + env.REVIEW_ID + '--' + host;
 if (env.DEPLOY_PRIME_URL !== origin) throw Error('Netlify preview URL does not match the staging pull request');
 return origin;
}

function portalPreviewConfig(env, origin) {
 const key = env.RVA_PORTAL_PREVIEW_PUBLISHABLE_KEY;
 if (origin === migrationReviewOrigin && !key) throw Error('Migration review requires RVA_PORTAL_PREVIEW_PUBLISHABLE_KEY for ' + portalPreviewProject);
 if (!key) return null;
 const fallbackOrigins = [];
 if (env.DEPLOY_URL) {
  if (!/^[0-9a-f]{24}$/.test(env.DEPLOY_ID || '')) throw Error('Portal proof preview requires a Netlify deploy ID');
  const permalink = 'https://' + env.DEPLOY_ID + '--' + previewSites.get(env.SITE_ID);
  if (env.DEPLOY_URL !== permalink) throw Error('Portal proof permalink does not match the Netlify deploy');
  fallbackOrigins.push(permalink);
 }
 return {
  environment: 'staging',
  appOrigin: origin,
  supabaseUrl: 'https://' + portalPreviewProject + '.supabase.co',
  supabaseKey: key,
  paymentMode: 'synthetic',
  fallbackOrigins,
 };
}

function config(env=process.env){
 const preview = previewOrigin(env);
 if (preview) {
  const portalConfig = portalPreviewConfig(env, preview);
  return resolve(portalConfig || {...require('../../config/staging-preview.json'), fallbackOrigins:[preview]});
 }
 const environment=env.RVA_ENVIRONMENT;
 if(environment==='production')return resolve(require('../../config/production.json'));
 const fallbackOrigins=(env.RVA_FALLBACK_ORIGINS||'').split(',').map(value=>value.trim()).filter(Boolean);
 return resolve({environment,supabaseUrl:env.RVA_SUPABASE_URL,supabaseKey:env.RVA_SUPABASE_PUBLISHABLE_KEY,appOrigin:env.RVA_APP_ORIGIN,paymentMode:env.RVA_PAYMENT_MODE,fallbackOrigins});
}
function deploymentGuard(c,env=process.env){
 if(!env.NETLIFY)return;
 const preview = previewOrigin(env);
 if (preview) {
  const portalConfig = portalPreviewConfig(env, preview);
  if (portalConfig) {
   if (c.environment !== 'staging' || c.projectRef !== portalPreviewProject || c.appOrigin !== preview ||
       c.supabaseKey !== portalConfig.supabaseKey || c.paymentMode !== 'synthetic' ||
       c.fallbackOrigins.length !== portalConfig.fallbackOrigins.length ||
       c.fallbackOrigins[0] !== portalConfig.fallbackOrigins[0])
    throw Error('Portal proof preview must use its isolated project, exact deploy origins and synthetic payments');
   return;
  }
  if (c.environment !== 'staging' || c.projectRef !== 'bvooallokgfktssadsrv' || c.appOrigin !== stagingOrigin ||
      c.paymentMode !== 'synthetic' || c.fallbackOrigins.length !== 1 || c.fallbackOrigins[0] !== preview)
   throw Error('Staging preview must use the isolated staging project and synthetic payments');
  return;
 }
 if(!env.SITE_ID||env.SITE_ID!==env.RVA_EXPECTED_NETLIFY_SITE_ID)throw Error('Netlify site identity not explicitly approved');
 if(env.URL!==c.appOrigin)throw Error('Netlify primary URL must match configured application origin');
 if(env.CONTEXT!=='production')throw Error('Preview/branch deploys are disabled; use the separate staging site production context');
 if(env.BRANCH!==(c.environment==='staging'?'codex/staging':'main'))throw Error('Netlify branch does not match environment');
 if(c.environment==='local')throw Error('Local builds cannot deploy to Netlify');
}
module.exports={config,deploymentGuard};
