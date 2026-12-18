import {giftCards} from '../functions/_shared/gift-cards.mjs';
import {previewEnvironment, type NetlifyPreviewContext} from './_shared/environment.mts';

export default async function(request: Request, context: NetlifyPreviewContext) {
  try {
    return await giftCards(request, {env: previewEnvironment(request, context, Netlify.env)});
  } catch {
    return Response.json({error: 'gift_card_unavailable'}, {status: 503, headers: {'Cache-Control': 'no-store'}});
  }
}

export const config = {
  path: '/api/gift-cards/:action',
  rateLimit: {action: 'rate_limit', aggregateBy: ['ip', 'domain'], windowSize: 60, windowLimit: 60},
};
