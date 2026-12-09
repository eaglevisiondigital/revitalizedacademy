import {gateway as authorizeNet} from './authorize-net.mjs';
import {PaymentError} from './payment-domain.mjs';
import {nmiGateway} from './nmi.mjs';
import {paymentMode} from './payment-rpc.mjs';

const elavonCadLiveProcessor = '8520429';

export function gatewayName(env) {
  const selected = env.get('RVA_PAYMENT_GATEWAY') ?? 'nmi';
  if (selected !== 'nmi' && selected !== 'authorize_net') {
    throw new PaymentError('provider_not_configured', 503);
  }
  return selected;
}

export function gateway(env, fetcher = fetch, selected = gatewayName(env)) {
  if (selected === 'nmi') return nmiGateway(env, fetcher);
  if (selected === 'authorize_net') return {name: selected, ...authorizeNet(env, fetcher)};
  throw new PaymentError('provider_not_configured', 503);
}

export function enrollmentGateway(env) {
  // A new enrollment can select NMI only through an explicit deployment flag.
  return env.get('RVA_PAYMENT_GATEWAY') == null ? 'authorize_net' : gatewayName(env);
}

export function requireEnrollmentNmi(env, currency) {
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
