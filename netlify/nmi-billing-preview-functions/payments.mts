import {paymentApp} from '../functions/_shared/payments.mjs';
import {billingPreviewEnvironment, type NetlifyPreviewContext} from './_shared/environment.mts';
import {sandboxNmiEvidence} from './_shared/sandbox-transport.mts';

const offlineInvoicePaths = new Set([
  '/api/payments/staff-invoice-list',
  '/api/payments/staff-invoice-global-list',
  '/api/payments/staff-invoice-create',
  '/api/payments/staff-invoice-series-create',
  '/api/payments/staff-invoice-series-generate',
  '/api/payments/staff-invoice-series-stop',
  '/api/payments/staff-invoice-one-off',
  '/api/payments/staff-invoice-edit',
  '/api/payments/staff-invoice-external',
  '/api/payments/staff-invoice-void',
  '/api/payments/staff-invoice-reconcile',
  '/api/payments/staff-invoice-mark-paid',
]);

export default async function(request: Request, context: NetlifyPreviewContext) {
  try {
    const allowUnboundSandbox = offlineInvoicePaths.has(new URL(request.url).pathname);
    const env = billingPreviewEnvironment(request, context, Netlify.env, {allowUnboundSandbox});
    const proof = sandboxNmiEvidence();
    const app = paymentApp(env, {fetcher: proof.fetcher});
    const response = await app.handle(request);
    await proof.verify();
    return response;
  } catch {
    return Response.json({error: 'payments_unavailable'}, {status: 503, headers: {'Cache-Control': 'no-store'}});
  }
}

export const config = {path: [
  '/api/payments/summary',
  '/api/payments/staff-list',
  '/api/payments/staff-checkout-safety',
  '/api/payments/staff-create',
  '/api/payments/begin',
  '/api/payments/complete',
  '/api/payments/refresh',
  '/api/payments/cancel-recurring',
  '/api/payments/staff-invoice-list',
  '/api/payments/staff-invoice-global-list',
  '/api/payments/staff-invoice-create',
  '/api/payments/staff-invoice-series-create',
  '/api/payments/staff-invoice-series-generate',
  '/api/payments/staff-invoice-series-stop',
  '/api/payments/staff-invoice-one-off',
  '/api/payments/staff-invoice-edit',
  '/api/payments/staff-invoice-send',
  '/api/payments/staff-invoice-checkout',
  '/api/payments/staff-invoice-external',
  '/api/payments/staff-invoice-void',
  '/api/payments/staff-invoice-reconcile',
  '/api/payments/staff-invoice-mark-paid',
  '/api/payments/staff-nmi-reverse',
]};
