import {PaymentError} from '../functions/_shared/payment-domain.mjs';
import {paymentApp} from '../functions/_shared/payments.mjs';
import {previewEnvironment, type NetlifyPreviewContext} from './_shared/environment.mts';

export default async function(request: Request, context: NetlifyPreviewContext) {
  try {
    const env = previewEnvironment(request, context, Netlify.env);
    return await paymentApp(env, {
      providerFactory: () => { throw new PaymentError('provider_not_configured', 503); },
    }).handle(request);
  } catch {
    return Response.json({error: 'payments_unavailable'}, {status: 503, headers: {'Cache-Control': 'no-store'}});
  }
}

export const config = {path: [
  '/api/payments/summary',
  '/api/payments/begin',
  '/api/payments/refresh',
]};
