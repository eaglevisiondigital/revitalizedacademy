import {nmiWebhook} from '../functions/_shared/nmi-webhook.mjs';
import {billingPreviewEnvironment, type NetlifyPreviewContext} from './_shared/environment.mts';
import {billingSandboxFetch} from './_shared/sandbox-transport.mts';

export default async function(request: Request, context: NetlifyPreviewContext) {
  try {
    const env = billingPreviewEnvironment(request, context, Netlify.env);
    return await nmiWebhook(env, {fetcher: billingSandboxFetch()})(request);
  } catch {
    return new Response(null, {status: 503, headers: {'Cache-Control': 'no-store'}});
  }
}

export const config = {path: '/api/payments/nmi-webhook'};
