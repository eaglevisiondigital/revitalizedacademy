import {billingProviderStatus} from '../functions/_shared/billing-provider-status.mjs';
import {billingPreviewEnvironment, type NetlifyPreviewContext} from './_shared/environment.mts';
import {billingSandboxFetch} from './_shared/sandbox-transport.mts';

export default async function(request: Request, context: NetlifyPreviewContext) {
  try {
    const env = billingPreviewEnvironment(request, context, Netlify.env, {statusOnly: true});
    return await billingProviderStatus(env, billingSandboxFetch()).handle(request);
  } catch {
    return new Response(null, {status: 404, headers: {'Cache-Control': 'no-store'}});
  }
}
