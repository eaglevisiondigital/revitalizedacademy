import {paymentApp} from '../functions/_shared/payments.mjs';
import scope from '../../config/commerce-catalog-preview.json' with {type: 'json'};
import {previewPaymentEnvironment, type NetlifyPreviewContext} from '../lib/preview-payment-environment.mts';

export default async function(request: Request, context: NetlifyPreviewContext) {
  try {
    const env = previewPaymentEnvironment(scope, request, context, Netlify.env);
    return await paymentApp(env, {clientIp: context.ip}).handle(request);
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
]};
