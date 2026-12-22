import {handleBillingSubscriptions} from '../functions/_shared/billing-subscriptions.mjs';
import {billingPreviewEnvironment, type NetlifyPreviewContext} from './_shared/environment.mts';
import {sandboxNmiEvidence} from './_shared/sandbox-transport.mts';
import {captureAfterPayment, receiptWorker} from './_shared/managed-receipts.mts';
import {managedCheckout} from './_shared/test-sale.mts';
import {authorizedCycle, managedRenewal} from './_shared/managed-renewal.mts';

export default async function(request: Request, context: NetlifyPreviewContext) {
  try {
    const env = billingPreviewEnvironment(request, context, Netlify.env, {allowUnboundSandbox: true});
    const proof = sandboxNmiEvidence(env.transport);
    const action = new URL(request.url).pathname.split('/').pop() ?? '';
    if (action === 'capture-receipt') return await receiptWorker(request, env, proof.fetcher);
    const response = await handleBillingSubscriptions(request, env, {
      fetcher: proof.fetcher, prepareCheckout:managedCheckout(env, Netlify.env),
      collectRenewal: managedRenewal(env, Netlify.env, authorizedCycle()),
    });
    const verified = await proof.verify();
    // Receipt failures never change the recorded payment or its response.
    if (verified !== false) await captureAfterPayment(action, response, env, proof.fetcher).catch(() => {});
    return response;
  } catch {
    return Response.json({error: 'billing_unavailable'}, {status: 503, headers: {'Cache-Control': 'no-store'}});
  }
}

export const config = {path: '/api/billing-subscriptions/:action'};
