import {runBillingSubscriptionCharge} from '../functions/_shared/billing-subscriptions.mjs';
import {billingPreviewEnvironment, type NetlifyPreviewContext} from './_shared/environment.mts';
import {billingSandboxFetch} from './_shared/sandbox-transport.mts';
import {captureAfterPayment} from './_shared/managed-receipts.mts';
import {authorizedCycle, managedRenewal} from './_shared/managed-renewal.mts';
import {acceptanceOrigin} from './_shared/test-identity.mts';

export async function scheduledCycle(...args: Parameters<typeof managedRenewal>) {
  const [env, , cycle] = args;
  if (cycle?.action !== 'due_claim' || env.get('RVA_PAYMENTS_ORIGIN') !== acceptanceOrigin) {
    return Response.json({processed: 0, disabled: true});
  }
  const fetcher = billingSandboxFetch(env.transport);
  const result = await runBillingSubscriptionCharge(env, {fetcher, collectRenewal: managedRenewal(...args)});
  const response = Response.json(result, {headers: {'Cache-Control': 'no-store'}});
  await captureAfterPayment('run_due', response, env, fetcher).catch(() => {});
  return response;
}

// Netlify automatically schedules published deploys only. A published deploy
// is never an eligible TEST target. Do not add a public path or proxy a tick.
export default async function(request: Request, context: NetlifyPreviewContext) {
  const cycle = authorizedCycle();
  if (!cycle || cycle.action !== 'due_claim' || context.deploy?.context !== 'deploy-preview' ||
      context.deploy.published !== false || new URL(request.url).origin !== acceptanceOrigin) {
    return Response.json({processed: 0, disabled: true});
  }
  try {
    const env = billingPreviewEnvironment(request, context, Netlify.env);
    return await scheduledCycle(env, Netlify.env, cycle);
  } catch {
    return Response.json({error: 'billing_unavailable'}, {status: 503});
  }
}

export const config = {schedule: '0 * * * *'};
