import {PaymentError} from './payment-domain.mjs';
import {paymentRpc} from './payment-rpc.mjs';
import {giftCodeHash, requireGiftPreview} from './gift-common.mjs';
import {handleGiftPurchase} from './gift-purchase.mjs';
import {handleGiftStaff} from './gift-card-staff.mjs';

const headers = {
  'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex',
};
const reply = (data, status = 200) => Response.json(data, {status, headers});

export async function giftCards(request, {env, fetcher = fetch}) {
  try {
    const {origin} = requireGiftPreview(env);
    const url = new URL(request.url);
    if (request.method !== 'POST' || request.headers.get('origin') !== origin || url.origin !== origin ||
        url.search || !/^application\/json(?:;|$)/i.test(request.headers.get('content-type') ?? '')) {
      throw new PaymentError('request_not_allowed', 403);
    }
    const action = /^\/api\/gift-cards\/([a-z-]+)$/.exec(url.pathname)?.[1];
    if (!action) throw new PaymentError('invalid_request');
    if (+request.headers.get('content-length') > 16000) throw new PaymentError('request_too_large', 413);
    const raw = await request.text();
    if (Buffer.byteLength(raw) > 16000) throw new PaymentError('request_too_large', 413);
    let body;
    try { body = JSON.parse(raw); } catch { throw new PaymentError('invalid_request'); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new PaymentError('invalid_request');

    if (action === 'balance') {
      if (Object.keys(body).length !== 1) throw new PaymentError('invalid_request');
      const {balance_cents, currency, status} = await paymentRpc(env, fetcher)('gift_card_command', {
        p_action: 'balance', p_data: {code_hash: giftCodeHash(body.code)},
      });
      return reply({balance_cents, currency, status});
    }
    if (action.startsWith('staff-')) {
      return reply(await handleGiftStaff(action.slice(6), body, {env, fetcher, request}));
    }
    if (!['begin', 'complete', 'status'].includes(action)) throw new PaymentError('invalid_request');
    return reply(await handleGiftPurchase(action, body, {env, fetcher}));
  } catch (error) {
    if (error instanceof PaymentError) return reply({error: error.code}, error.status);
    return reply({error: 'gift_card_unavailable'}, 503);
  }
}
