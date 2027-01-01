import {PaymentError} from './payment-domain.mjs';
import {requireEnrollmentNmi} from './payment-gateway.mjs';

import {liveCadSaleRoute} from './nmi.mjs';

// Validate each market independently before issuing a link. No gateway I/O.
export function foundationsMode(env, currency = 'CAD') {
  if (env.get('RVA_PAYMENT_GATEWAY') !== 'nmi') throw new PaymentError('provider_not_configured', 503);
  const mode = requireEnrollmentNmi(env, currency);
  if (mode === 'live' && currency === 'CAD') liveCadSaleRoute(env);
  return mode;
}

// Expose only aggregate checkout configuration availability. No account,
// merchant, key, configuration details or user data are returned or logged.
// This is deliberately not a processor authorization or a payment test.
export function checkoutAvailability(request, env, context) {
  const result = status => new Response(null, {status, headers: {
    'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex',
  }});
  if (request.method !== 'GET') return result(405);
  try {
    const origin = new URL(request.url).origin;
    const site = context?.site?.id;
    const deploy = context?.deploy;
    if (origin !== 'https://revitalizedacademy.com' || site !== 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06' ||
        deploy?.context !== 'production' || deploy.published !== true ||
        (env.get('SITE_ID') && env.get('SITE_ID') !== site) ||
        (env.get('CONTEXT') && env.get('CONTEXT') !== deploy.context)) return result(404);
    if (foundationsMode(env) !== 'live' ||
        !env.get('RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY')?.trim() ||
        !env.get('RVA_PAYMENTS_SUPABASE_ANON_KEY')?.trim()) return result(503);
    return result(204);
  } catch {
    return result(503);
  }
}

// Cents per charge, calendar months per charge, minimum term in months.
// Never infer a monthly price by dividing an advance payment by its term.
const terms = new Map([
  ['holistic_foundations_monthly_99', [9900, 1, 3]],
  ['holistic_foundations_3_month', [26700, 3, 3]],
  ['holistic_foundations_6_month', [47400, 6, 6]],
  ['holistic_foundations_annual', [82800, 12, 12]],
]);

export function checkCadIssue(plan) {
  const price = terms.get(plan.plan_code);
  if (!price || plan.mode !== 'monthly' || plan.total_cents !== price[0]) {
    throw new PaymentError('plan_not_available', 409);
  }
}

export function checkCadInvoiceTerms(state) {
  checkCadIssue({plan_code: state.plan_code, mode: state.billing_cadence, total_cents: state.amount_cents});
  const [, interval, minimum] = terms.get(state.plan_code);
  if (state.billing_interval_months !== interval ||
      (state.commitment_months ?? state.minimum_commitment_months) !== minimum) {
    throw new PaymentError('plan_not_available', 409);
  }
}

export function checkCadEnrollment(summary, context) {
  checkFoundationsEnrollment(summary, context, 'CAD');
}

export function checkFoundationsEnrollment(summary, context, currency) {
  const market = currency === 'CAD' ? 'CA' : currency === 'USD' ? 'US' : null;
  const price = terms.get(summary?.plan_code);
  if (!market || !price || summary.product !== 'program_plan' || summary.plan !== 'monthly' ||
      summary.currency !== currency || summary.merchant_route !== market + '_NMI' ||
      summary.provider_mode !== 'live' || summary.market_code !== market ||
      summary.monthly_amount_cents !== price[0] || summary.billing_interval_months !== price[1] ||
      summary.minimum_commitment_months !== price[2] ||
      summary.minimum_contract_amount_cents !== price[0] * price[2] / price[1] ||
      context.amount_cents !== price[0] || context.country !== market || context.currency !== currency ||
      context.product !== 'program_plan' || context.plan !== 'monthly') {
    throw new PaymentError('plan_not_available', 409);
  }
}
