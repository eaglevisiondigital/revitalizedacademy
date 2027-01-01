import {edgeEnvironment} from '../_shared/environment.ts';

const previewProject = 'ferlxtisjxdvkjkgkqiy';
const previewApi = `https://${previewProject}.supabase.co`;
const previewOrigin = 'https://rva-affiliate-friday-20261124.netlify.app';

export function affiliateVitalityEnvironment(get = (key: string) => Deno.env.get(key)) {
  const env = edgeEnvironment(get);
  const deployment = get('DENO_DEPLOYMENT_ID');
  const previewEnabled = get('RVA_AFFILIATE_PREVIEW_ENABLED') === 'true';
  const preview = previewEnabled || env.supabaseUrl === previewApi || env.appOrigin === previewOrigin ||
    deployment?.startsWith(previewProject + '_') === true;
  if (preview && (!previewEnabled || env.environment !== 'staging' ||
      env.supabaseUrl !== previewApi || env.appOrigin !== previewOrigin ||
      !deployment?.startsWith(previewProject + '_') ||
      get('RVA_AFFILIATE_REFERRALS_ENABLED') !== 'true')) {
    throw new Error('Affiliate preview binding unavailable');
  }
  return {...env, preview};
}
