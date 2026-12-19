import {paymentApp} from '../functions/_shared/payments.mjs';
import {nmiGateway} from '../functions/_shared/nmi.mjs';
import {previewEnvironment, type NetlifyPreviewContext} from './_shared/environment.mts';
import {merchantTestEvidence} from './_shared/merchant-test-evidence.mts';

export default async function(request: Request, context: NetlifyPreviewContext) {
  try {
    const env = previewEnvironment(request, context, Netlify.env);
    const proof = merchantTestEvidence(env.get('RVA_PAYMENTS_PROOF_RECIPIENTS'));
    const response = await paymentApp(env, {
      fetcher: proof.fetcher,
      nmiProviderFactory: (bindings, fetcher) => nmiGateway(bindings, fetcher, {merchantTest: true}),
    }).handle(request);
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
]};
