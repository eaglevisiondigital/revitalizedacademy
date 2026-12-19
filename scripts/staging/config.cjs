const {resolve}=require('../../js/environment.js');
const enrollmentPaymentPreview = require('../../config/enrollment-payment-preview.json');
const nmiBillingPreview = require('../../config/nmi-billing-preview.json');
// #350 uses the same isolated public database as the #336 billing review.
// Server credentials and allowed runtime origins are checked independently.
const billingAcceptance = {...nmiBillingPreview, ...nmiBillingPreview.acceptance};
const previewSites = new Map([
 ['071b252e-a922-4846-a784-8dca1edad377', 'revitalizedacademy-staging.netlify.app'],
 ['ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06', 'revitalizedacademy.netlify.app'],
]);
const stagingOrigin = 'https://beta.revitalizedacademy.com';
const habitPreviewBranch = 'codex/rva-habit-tracking-20261202';
const linkedSiteId = 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06';
const isolatedPreviewProject = 'ferlxtisjxdvkjkgkqiy';
const portalPreviews = [
 { review: '402', branch: 'codex/rva-acceptance-persistence-20261218', name: 'acceptance-corrections', aliasOnly: true },
 { review: '397', branch: 'codex/justyn-round-1217', name: 'basecamp' },
 { review: '343', branch: 'codex/justyn-round2-20261214', name: 'basecamp' },
 { review: '342', branch: 'codex/rva-justyn-basecamp-20261214', name: 'basecamp' },
 { review: '338', branch: 'codex/rva-justyn-review-20261214', name: 'justyn' },
 { review: '274', branch: 'codex/rva-content-library-tab-20261202', name: 'content-library' },
 { review: '276', branch: 'rva-elle-part-b-preview', name: 'elle-part-b' },
 { review: '303', branch: 'codex/rva-staff-help-center', name: 'staff-help' },
 { review: '329', branch: 'codex/enrollment-terms-agreement-20261212', name: 'enrollment-corrections' },
 enrollmentPaymentPreview,
 nmiBillingPreview, billingAcceptance,
];

function isHabitPreview(env) {
 return Boolean(env.NETLIFY && (env.HEAD || env.BRANCH) === habitPreviewBranch);
}

function hasPreviewRef(env, {review, branch}) {
 const refs = [branch, `pull/${review}/head`, `refs/pull/${review}/head`];
 return [env.HEAD, env.BRANCH].some(ref => refs.includes(ref));
}

function portalPreview(env) {
 if (!env.NETLIFY) return undefined;
 return portalPreviews.find(preview => env.REVIEW_ID === preview.review || hasPreviewRef(env, preview));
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

// A manual draft pinned to the stacked branch has no GitHub review alias.
// Its sole origin must be this build's immutable Netlify URL.
function roundTwoDraft(env) {
 return env.NETLIFY === 'true' && env.CONTEXT === 'deploy-preview' && !env.REVIEW_ID &&
   env.SITE_ID === linkedSiteId && (env.HEAD || env.BRANCH) === 'codex/justyn-round2-20261214' &&
   /^[a-f0-9]{24}$/.test(env.DEPLOY_ID || '') &&
   env.DEPLOY_URL === 'https://' + env.DEPLOY_ID + '--revitalizedacademy.netlify.app';
}

function isolatedPreviewOrigins(env) {
 const preview = portalPreview(env);
 if (preview?.name === 'nmi-billing' && env.RVA_BILLING_PREVIEW_REVIEW_ID !== nmiBillingPreview.review) {
  throw Error('The NMI billing preview requires its approved review binding');
 }
 const draft = roundTwoDraft(env);
 if (preview && !draft &&
     (env.SITE_ID !== (preview.siteId ?? linkedSiteId) || env.REVIEW_ID !== preview.review || !hasPreviewRef(env, preview))) {
  throw Error(`The ${preview.name} preview requires its approved Netlify site, branch and pull request`);
 }
 const alias = draft ? env.DEPLOY_URL : previewOrigin(env);
 if (!alias || !env.DEPLOY_URL || !/^[0-9a-f]{40}$/.test(env.COMMIT_REF || '')) {
  throw Error('Isolated staff builds require an unpublished Netlify Deploy Preview with a commit and immutable URL');
 }
 const host = previewSites.get(env.SITE_ID);
 const prefix = 'https://';
 const suffix = '--' + host;
 const deployId = env.DEPLOY_URL.slice(prefix.length, -suffix.length);
 if (!/^[0-9a-f]{24}$/.test(deployId) || env.DEPLOY_URL !== prefix + deployId + suffix) {
  throw Error('Isolated staff Deploy Preview URL does not match the approved site');
 }
 return [alias, preview?.aliasOnly ? alias : env.DEPLOY_URL];
}

function config(env=process.env){
 const isolatedPreview=portalPreview(env);
 if (isHabitPreview(env) || isolatedPreview) {
  const [appOrigin, immutableOrigin] = isolatedPreviewOrigins(env);
  const billing = isolatedPreview?.name === 'nmi-billing';
  const supabaseUrl = 'https://' + (isolatedPreview?.projectRef ?? isolatedPreviewProject) + '.supabase.co';
  if (billing && env.RVA_BILLING_PREVIEW_SUPABASE_URL !== supabaseUrl) {
   throw Error('The NMI billing preview requires its dedicated Supabase URL');
  }
  return resolve({
   environment:'staging',
   supabaseUrl,
   supabaseKey:billing ? env.RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY : env.RVA_R12_PREVIEW_PUBLISHABLE_KEY,
   appOrigin,
   paymentMode:'synthetic',
   fallbackOrigins:appOrigin===immutableOrigin?[]:[immutableOrigin],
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
 const isolatedPreview=portalPreview(env);
 if (isHabitPreview(env) || isolatedPreview) {
  const [alias, immutableOrigin] = isolatedPreviewOrigins(env);
  if (c.environment !== 'staging' || c.projectRef !== (isolatedPreview?.projectRef ?? isolatedPreviewProject) ||
      c.appOrigin !== alias || c.paymentMode !== 'synthetic' ||
      (alias === immutableOrigin ? c.fallbackOrigins.length !== 0 : c.fallbackOrigins.length !== 1 || c.fallbackOrigins[0] !== immutableOrigin)) {
   throw Error('Staff preview requires the isolated Supabase project and synthetic payments');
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
module.exports={roundTwoDraft,config,deploymentGuard,isHabitPreview,portalPreview};
