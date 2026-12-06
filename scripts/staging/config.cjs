const {resolve}=require('../../js/environment.js');
const previewSites = new Map([
 ['071b252e-a922-4846-a784-8dca1edad377', 'revitalizedacademy-staging.netlify.app'],
 ['ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06', 'revitalizedacademy.netlify.app'],
]);
const stagingOrigin = 'https://beta.revitalizedacademy.com';
const schedulingPreviewRef = 'ferlxtisjxdvkjkgkqiy';
const schedulingAcceptanceBranch = 'codex/rva-cl20-scheduling-acceptance-20261205';

function isSchedulingPreview(env) {
 const schedulingBranch = /^codex\/rva-r12-[1-6]$/;
 return Boolean(env.NETLIFY && [env.HEAD, env.BRANCH].some(branch =>
  schedulingBranch.test(branch || '') || branch === schedulingAcceptanceBranch));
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

function schedulingDeployOrigins(env) {
 if (!env.DEPLOY_URL) return [];
 const url = new URL(env.DEPLOY_URL);
 const suffix = '--' + previewSites.get(env.SITE_ID);
 const deployId = url.hostname.slice(0, -suffix.length);
 if (url.origin !== env.DEPLOY_URL || url.protocol !== 'https:' || !url.hostname.endsWith(suffix) || !/^[a-f0-9]{24}$/.test(deployId))
  throw Error('Round 12 immutable preview URL does not match the approved site');
 return [url.origin];
}

function config(env=process.env){
 const preview = previewOrigin(env);
 if (isSchedulingPreview(env)) {
  if (!preview) throw Error('Round 12 requires an approved Netlify Deploy Preview');
  return resolve({environment:'staging', supabaseUrl:`https://${schedulingPreviewRef}.supabase.co`,
   supabaseKey:env.RVA_R12_PREVIEW_PUBLISHABLE_KEY, appOrigin:preview, paymentMode:'synthetic', fallbackOrigins:schedulingDeployOrigins(env)});
 }
 if (preview) return resolve({...require('../../config/staging-preview.json'), fallbackOrigins:[preview]});
 const environment=env.RVA_ENVIRONMENT;
 if(environment==='production')return resolve(require('../../config/production.json'));
 const fallbackOrigins=(env.RVA_FALLBACK_ORIGINS||'').split(',').map(value=>value.trim()).filter(Boolean);
 return resolve({environment,supabaseUrl:env.RVA_SUPABASE_URL,supabaseKey:env.RVA_SUPABASE_PUBLISHABLE_KEY,appOrigin:env.RVA_APP_ORIGIN,paymentMode:env.RVA_PAYMENT_MODE,fallbackOrigins});
}
function deploymentGuard(c,env=process.env){
 if(!env.NETLIFY)return;
 const preview = previewOrigin(env);
 if (isSchedulingPreview(env)) {
  const [deployOrigin] = preview ? schedulingDeployOrigins(env) : [];
  if (!preview || c.environment !== 'staging' || c.projectRef !== schedulingPreviewRef ||
      c.appOrigin !== preview || c.paymentMode !== 'synthetic' || c.fallbackOrigins.length !== Number(Boolean(deployOrigin)) ||
      c.fallbackOrigins[0] !== deployOrigin)
   throw Error('Round 12 preview requires the approved scheduling project and synthetic payments');
  return;
 }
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
module.exports={config,deploymentGuard,schedulingAcceptanceBranch};
