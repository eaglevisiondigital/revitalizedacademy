import {nmiWebhook} from './_shared/nmi-webhook.mjs';

export default async function(request: Request) {
  try {
    return await nmiWebhook({get: (name: string) => Netlify.env.get(name)})(request);
  } catch {
    return new Response(null, {status: 503});
  }
}

export const config = {path: '/api/payments/nmi-webhook'};
