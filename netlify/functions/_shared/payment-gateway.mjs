import {gateway as authorizeNet} from './authorize-net.mjs';
import {PaymentError} from './payment-domain.mjs';
import {nmiGateway} from './nmi.mjs';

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
