import {PaymentError} from './payment-domain.mjs';
import billingPreview from '../../../config/nmi-billing-preview.json' with {type: 'json'};

const projectByOrigin = new Map([
  ['https://revitalizedacademy.com', 'voalfpxiyznnqfcqcymd'],
  ['https://beta.revitalizedacademy.com', 'bvooallokgfktssadsrv'],
  ['https://revitalizedacademy-staging.netlify.app', 'bvooallokgfktssadsrv'],
]);
const previewSiteId = 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06';
const previewProject = 'ferlxtisjxdvkjkgkqiy';
const billingPreviewAliases = new Set([billingPreview.review, billingPreview.acceptance.review]
  .map(review => `https://deploy-preview-${review}--${billingPreview.host}`));
const previewAlias = /^https:\/\/deploy-preview-[1-9][0-9]*--revitalizedacademy\.netlify\.app$/;
const immutablePreview = /^https:\/\/[0-9a-f]{24}--revitalizedacademy\.netlify\.app$/;
const safeErrors = new Set([
  'link_unavailable', 'country_route_unavailable', 'plan_not_available', 'enrollment_link_recovery_unavailable',
  'payment_processing', 'nothing_due', 'consent_required',
  'verified_sign_in_required', 'payments_unavailable', 'unbalanced_plan', 'existing_request_requires_recovery',
  'subscription_managed',
  'billing_plan_unavailable', 'billing_subscription_unavailable', 'billing_enrollment_autopay_exists',
  'billing_external_amount_invalid', 'billing_subscription_not_due',
  'invoice_not_available', 'invoice_delivery_in_progress', 'invoice_delivery_review', 'invoice_ledger_unmatched',
  'invoice_reconcile_required', 'invoice_market_unavailable', 'invoice_not_sent', 'reversal_not_available', 'invalid_reversal_reason',
  'invalid_invoice', 'invoice_payer_unavailable', 'invoice_locked', 'invoice_amount_changed',
  'coaching_market_unavailable', 'coaching_quebec_unavailable', 'coaching_province_required',
  'coaching_province_mismatch', 'coaching_email_required', 'coaching_membership_exists',
  'enrollment_region_unavailable', 'enrollment_payment_request_exists',
  'enrollment_payment_option_unavailable', 'enrollment_payment_option_locked',
]);

export function paymentEnvironment(env) {
  const origin = env.get('RVA_PAYMENTS_ORIGIN');
  const url = env.get('RVA_PAYMENTS_SUPABASE_URL');
  const context = env.get('CONTEXT');
  let project = projectByOrigin.get(origin);
  if (context === 'deploy-preview') {
    const alias = env.get('DEPLOY_PRIME_URL');
    const immutable = env.get('DEPLOY_URL');
    const approved = origin === env.get('RVA_PAYMENTS_PREVIEW_ORIGIN') &&
      env.get('SITE_ID') === previewSiteId && previewAlias.test(alias) &&
      (origin === alias || (origin === immutable && immutablePreview.test(immutable)));
    if (approved && billingPreviewAliases.has(alias)) {
      project = env.get('RVA_BILLING_PREVIEW_REVIEW_ID') === billingPreview.review ? billingPreview.projectRef : undefined;
    } else {
      project = approved ? previewProject : undefined;
    }
  } else if (context === 'branch-deploy') {
    project = undefined;
  }
  if (!project) throw new PaymentError('environment_not_configured', 503);
  if (url !== `https://${project}.supabase.co`) throw new PaymentError('environment_mismatch', 503);
  return {origin, url};
}

export function paymentMode(env) {
  const {origin} = paymentEnvironment(env);
  const mode = origin === 'https://revitalizedacademy.com' ? 'live' : 'sandbox';
  if (env.get('RVA_PAYMENTS_MODE') !== mode || env.get('RVA_PAYMENTS_ENABLED') !== 'true') {
    throw new PaymentError('payments_unavailable', 503);
  }
  return mode;
}

export async function verifiedPaymentActor(env, request, fetcher = fetch, required = false) {
  const authorization = request.headers.get('authorization');
  if (!authorization) {
    if (required) throw new PaymentError('sign_in_required', 401);
    return {};
  }
  if (!/^Bearer \S+$/.test(authorization)) throw new PaymentError('invalid_session', 401);
  const {url} = paymentEnvironment(env);
  const apikey = env.get('RVA_PAYMENTS_SUPABASE_ANON_KEY');
  if (!apikey) throw new PaymentError('database_not_configured', 503);
  const response = await fetcher(url + '/auth/v1/user', {
    headers: {apikey, Authorization: authorization},
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new PaymentError('invalid_session', 401);
  const user = await response.json();
  if (!user.id || !user.email_confirmed_at) throw new PaymentError('verified_sign_in_required', 403);
  return {jwt: authorization.slice(7), actor_id: user.id, actor_email: user.email};
}

export function sandboxRecipient(env, email) {
  if (env.get('RVA_PAYMENTS_MODE') !== 'sandbox') return;
  if (!sandboxRecipients(env).includes(String(email).toLowerCase())) {
    throw new PaymentError('sandbox_recipient_not_allowed', 403);
  }
}

export function sandboxRecipients(env) {
  const recipients = (env.get('RVA_PAYMENTS_SANDBOX_RECIPIENTS') || '').split(',')
    .map(value => value.trim().toLowerCase()).filter(Boolean);
  return recipients.some(value => value.includes('*')) ? [] : recipients;
}

export function paymentRpc(env, fetcher = fetch) {
  const {url} = paymentEnvironment(env);
  return async (name, data, jwt) => {
    const key = jwt ? env.get('RVA_PAYMENTS_SUPABASE_ANON_KEY') : env.get('RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY');
    if (!key) throw new PaymentError('database_not_configured', 503);
    const headers = {apikey: key, 'Content-Type': 'application/json'};
    if (jwt || !key.startsWith('sb_secret_')) headers.Authorization = `Bearer ${jwt || key}`;
    let res;
    try {
      res = await fetcher(`${url}/rest/v1/rpc/${name}`, {
        method: 'POST', headers,
        body: JSON.stringify(data), signal: AbortSignal.timeout(10000),
      });
    } catch {
      throw new PaymentError('database_unavailable', 503);
    }
    if (!res.ok) {
      const problem = await res.json().catch(() => ({}));
      const status = res.status === 401 || res.status === 403 ? 403 : res.status >= 500 ? 503 : 409;
      throw new PaymentError(safeErrors.has(problem.message) ? problem.message : 'request_not_available', status);
    }
    // PostgREST returns no body for a successful void RPC.
    if (name === 'staff_recover_enrollment_payment_link' && res.status === 204) return null;
    return res.json();
  };
}
