const {resolve}=require('../../js/environment.js');
const previewSites = new Map([
 ['071b252e-a922-4846-a784-8dca1edad377', 'revitalizedacademy-staging.netlify.app'],
 ['ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06', 'revitalizedacademy.netlify.app'],
]);
const stagingOrigin = 'https://beta.revitalizedacademy.com';
const habitPreviewBranch = 'codex/rva-habit-tracking-20261202';
const habitPreviewProject = 'ferlxtisjxdvkjkgkqiy';

function isHabitPreview(env) {
 return Boolean(env.NETLIFY && (env.HEAD || env.BRANCH) === habitPreviewBranch);
}

function previewOrigin(env) {
 if (!env.NETLIFY || env.CONTEXT !== 'deploy-preview') return null;
 const host = previewSites.get(env.SITE_ID);
 if (!host) return null;
 if (!/^[1-9][0-9]*$/.test(env.REVIEW_ID || '')) throw Error('A staging preview requires a pull request number');
 const origin = 'https://deploy-preview-' + env.REVIEW_ID + '--' + host;
 if (env.DEPLOY_PRIME_URL !== origin) throw Error('Netlify preview URL does not match the staging pull request');
 return origin;
}

function habitPreviewOrigins(env) {
 const alias = previewOrigin(env);
 if (!alias || !env.DEPLOY_URL || !/^[0-9a-f]{40}$/.test(env.COMMIT_REF || '')) {
  throw Error('Habit tracking requires an unpublished Netlify Deploy Preview with a commit and immutable URL');
 }
 const host = previewSites.get(env.SITE_ID);
 const prefix = 'https://';
 const suffix = '--' + host;
 const deployId = env.DEPLOY_URL.slice(prefix.length, -suffix.length);
 if (!/^[0-9a-f]{24}$/.test(deployId) || env.DEPLOY_URL !== prefix + deployId + suffix) {
  throw Error('Habit tracking Deploy Preview URL does not match the approved site');
 }
 return [alias, env.DEPLOY_URL];
}

function config(env=process.env){
 if (isHabitPreview(env)) {
  const [appOrigin, immutableOrigin] = habitPreviewOrigins(env);
  return resolve({
   environment:'staging',
   supabaseUrl:'https://' + habitPreviewProject + '.supabase.co',
   supabaseKey:env.RVA_R12_PREVIEW_PUBLISHABLE_KEY,
   appOrigin,
   paymentMode:'synthetic',
   fallbackOrigins:[immutableOrigin],
  });
 }
 const preview = previewOrigin(env);
 if (preview) return resolve({...require('../../config/staging-preview.json'), fallbackOrigins:[preview]});
 const environment=env.RVA_ENVIRONMENT;
 if(environment==='production')return resolve(require('../../config/production.json'));
 const fallbackOrigins=(env.RVA_FALLBACK_ORIGINS||'').split(',').map(value=>value.trim()).filter(Boolean);
 return resolve({environment,supabaseUrl:env.RVA_SUPABASE_URL,supabaseKey:env.RVA_SUPABASE_PUBLISHABLE_KEY,appOrigin:env.RVA_APP_ORIGIN,paymentMode:env.RVA_PAYMENT_MODE,fallbackOrigins});
}
function deploymentGuard(c,env=process.env){
 if(!env.NETLIFY)return;
 if (isHabitPreview(env)) {
  const [alias, immutableOrigin] = habitPreviewOrigins(env);
  if (c.environment !== 'staging' || c.projectRef !== habitPreviewProject ||
      c.appOrigin !== alias || c.paymentMode !== 'synthetic' ||
      c.fallbackOrigins.length !== 1 || c.fallbackOrigins[0] !== immutableOrigin) {
   throw Error('Habit tracking preview requires the isolated Supabase project and synthetic payments');
  }
  return;
 }
 const preview = previewOrigin(env);
 if (preview) {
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
module.exports={config,deploymentGuard,isHabitPreview};
