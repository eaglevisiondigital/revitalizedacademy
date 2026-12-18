import {nmiWebhook} from '../functions/_shared/nmi-webhook.mjs';
import {previewEnvironment, type NetlifyPreviewContext} from './_shared/environment.mts';

export default async function(request: Request, context: NetlifyPreviewContext) {
  try {
    return await nmiWebhook(previewEnvironment(request, context, Netlify.env))(request);
  } catch {
    return new Response(null, {status: 503, headers: {'Cache-Control': 'no-store'}});
  }
}

export const config = {path: '/api/payments/nmi-webhook'};
