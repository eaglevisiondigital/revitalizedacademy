import {paymentApp} from '../functions/_shared/payments.mjs';
import {nmiGateway} from '../functions/_shared/nmi.mjs';
import {previewEnvironment, type NetlifyPreviewContext} from './_shared/environment.mts';

export default async function(request: Request, context: NetlifyPreviewContext) {
  try {
    const env = previewEnvironment(request, context, Netlify.env);
    return await paymentApp(env, {
      nmiProviderFactory: (bindings, fetcher) => nmiGateway(bindings, fetcher, {merchantTest: true}),
    }).handle(request);
  } catch {
    return Response.json({error: 'payments_unavailable'}, {status: 503, headers: {'Cache-Control': 'no-store'}});
  }
}

export const config = {path: [
  '/api/payments/summary', '/api/payments/gift-quote', '/api/payments/begin',
  '/api/payments/complete', '/api/payments/refresh', '/api/payments/cancel-recurring', '/api/payments/staff-list',
  '/api/payments/staff-create', '/api/payments/staff-invoice-list', '/api/payments/staff-invoice-create',
  '/api/payments/staff-invoice-send', '/api/payments/staff-invoice-reconcile',
]};
