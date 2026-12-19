import {PaymentError} from './payment-domain.mjs';
import {nmiGateway} from './nmi.mjs';
import {paymentMode} from './payment-rpc.mjs';

const elavonCadLiveProcessor = '8520429';

export function rejectGatewayOverrides(body) {
  if (Object.keys(body).some(key => /^(?:p_)?(?:provider|gateway|merchant_route|route|processor)(?:_|$)/i.test(key))) {
    throw new PaymentError('invalid_request');
  }
}

export function gatewayName(env) {
  if ((env.get('RVA_PAYMENT_GATEWAY') ?? 'nmi') !== 'nmi') {
    throw new PaymentError('provider_not_configured', 503);
  }
  return 'nmi';
}

export function gateway(env, fetcher = fetch, selected = 'nmi') {
  if (selected !== gatewayName(env)) throw new PaymentError('provider_not_configured', 503);
  return nmiGateway(env, fetcher);
}

export function requireEnrollmentNmi(env, currency) {
  gatewayName(env);
  const mode = paymentMode(env);
  if (!['CAD', 'USD'].includes(currency)) throw new PaymentError('currency_not_supported');
  const prefix = `RVA_NMI_${mode.toUpperCase()}_`;
  const processor = env.get(prefix + currency + '_PROCESSOR_ID');
  const keys = ['API_KEY', 'TOKENIZATION_KEY', 'WEBHOOK_SIGNING_KEY'];
  if (!processor?.trim() || keys.some(key => !env.get(prefix + key)?.trim()) ||
      (mode === 'live' && currency === 'CAD' && processor !== elavonCadLiveProcessor)) {
    throw new PaymentError('provider_not_configured', 503);
  }
  return mode;
}
