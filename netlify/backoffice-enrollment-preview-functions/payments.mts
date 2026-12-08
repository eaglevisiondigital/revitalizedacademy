import {paymentApp} from '../functions/_shared/payments.mjs';
import {nmiGateway} from '../functions/_shared/nmi.mjs';
import scope from '../../config/backoffice-enrollment-preview.json' with {type: 'json'};
import {previewPaymentEnvironment, type NetlifyPreviewContext} from '../lib/preview-payment-environment.mts';

export default async function(request: Request, context: NetlifyPreviewContext) {
  try {
    const runtime = previewPaymentEnvironment(scope, request, context, Netlify.env);
    const env = {get: (name: string) => name === 'RVA_BACKOFFICE_ENROLLMENT' ? 'true' : runtime.get(name)};
    return await paymentApp(env, {
      clientIp: context.ip,
      nmiProviderFactory: (bindings, fetcher) => nmiGateway(bindings, fetcher, {merchantTest: true}),
    }).handle(request);
  } catch {
    return Response.json({error: 'payments_unavailable'}, {status: 503, headers: {'Cache-Control': 'no-store'}});
  }
}

export const config = {path: [
  '/api/payments/summary',
  '/api/payments/staff-list',
  '/api/payments/staff-create',
  '/api/payments/item-start',
  '/api/payments/begin',
  '/api/payments/complete',
  '/api/payments/refresh',
  '/api/payments/cancel-recurring',
  '/api/payments/staff-enrollment-send',
  '/api/payments/enrollment-deliveries',
  '/api/payments/staff-invoice-create',
  '/api/payments/staff-invoice-list',
]};
