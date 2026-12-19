import {handleBillingSubscriptions} from '../functions/_shared/billing-subscriptions.mjs';
import {billingPreviewEnvironment, type NetlifyPreviewContext} from './_shared/environment.mts';
import {sandboxNmiEvidence} from './_shared/sandbox-transport.mts';

export default async function(request: Request, context: NetlifyPreviewContext) {
  try {
    const env = billingPreviewEnvironment(request, context, Netlify.env, {allowUnboundSandbox: true});
    const proof = sandboxNmiEvidence(env.transport);
    const response = await handleBillingSubscriptions(request, env, {fetcher: proof.fetcher});
    await proof.verify();
    return response;
  } catch {
    return Response.json({error: 'billing_unavailable'}, {status: 503, headers: {'Cache-Control': 'no-store'}});
  }
}

export const config = {path: '/api/billing-subscriptions/:action'};
