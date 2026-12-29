import {checkCadInvoiceTerms} from '../../../netlify/functions/_shared/production-billing.mjs';
import {eventCardGateway} from '../recovery/gateway.mjs';

// The public link selects a plan. Only the price on the member-bound server
// claim can reach the transport. Check the catalog even when running offline.
export const prices = Object.freeze({'1': 9900, '3': 26700, '6': 47400, '12': 82800});
const plans = {
  '1': 'holistic_foundations_monthly_99',
  '3': 'holistic_foundations_3_month',
  '6': 'holistic_foundations_6_month',
  '12': 'holistic_foundations_annual',
};
for (const [plan, amount_cents] of Object.entries(prices)) {
  checkCadInvoiceTerms({
    plan_code: plans[plan], billing_cadence: 'monthly', amount_cents,
    billing_interval_months: Number(plan), commitment_months: Math.max(3, Number(plan)),
  });
}

// A saved card does not imply permission to pay. This adapter receives one
// already authorized, unexpired database claim and has no scheduled action.
// https://support.nmi.com/hc/en-gb/articles/11440400430481-Credential-on-File-Best-Practices
export function eventGateway(env, transport = fetch, maySubmit = () => false) {
  const {cardForm, validate, payOnce} = eventCardGateway(env, transport, maySubmit);
  return Object.freeze({
    cardForm,
    validate,
    async pay(data) {
      const names = ['reference', 'amountCents', 'vaultId', 'initialTransactionId', 'plan'];
      if (!data || typeof data !== 'object' || Array.isArray(data) ||
          Object.keys(data).length !== names.length || names.some(name => !Object.hasOwn(data, name))) {
        throw Error('Invalid event claim');
      }
      const {plan, ...claim} = data;
      if (typeof plan !== 'string' || !Object.hasOwn(prices, plan) || claim.amountCents !== prices[plan]) {
        throw Error('Invalid event claim');
      }
      const result = await payOnce(claim);
      if (result.status === 'paid' || result.status === 'unknown') return result;
      return {status: result.status, code: result.code};
    },
  });
}
