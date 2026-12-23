import {createHmac, timingSafeEqual} from 'node:crypto';
import {nmiRequiresReview} from './nmi.mjs';
import {cents} from './payment-domain.mjs';
import {isGift403, verifyGiftEvent} from './gift-merchant-test.mjs';
import {handleGiftWebhook} from './gift-purchase.mjs';
import {paymentMode, paymentRpc} from './payment-rpc.mjs';

const response = (status, data = {}) => Response.json(data, {status, headers: {'Cache-Control': 'no-store'}});
const transactions = /^transaction\.(sale|refund|void)\.(success|failure|unknown)$/;
const successStatus = {sale: 'paid', refund: 'refunded', void: 'voided'};
const maxBodyBytes = 32000;

async function readBody(request) {
  const reader = request.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  const chunks = [];
  let size = 0;
  for (;;) {
    const {done, value} = await reader.read();
    if (done) return Buffer.concat(chunks, size);
    size += value.byteLength;
    if (size > maxBodyBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
}

// NMI Classic payment webhooks sign the nonce and the raw request body.
export function verifyNmiSignature(raw, header, key) {
  const match = /^t=([A-Za-z0-9_-]{1,128}),\s*s=([a-f0-9]{64})$/i.exec(header ?? '');
  if (!key || !match) return false;
  const [, nonce, signature] = match;
  const expected = createHmac('sha256', key).update(`${nonce}.`).update(raw).digest();
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}

export function normalizeNmiEvent(event, mode) {
  const match = transactions.exec(event?.event_type ?? '');
  if (!match) return null;
  const [, operation, outcome] = match;
  const body = event.event_body;
  const rawId = body?.transaction_id;
  const providerId = typeof rawId === 'string' && /^[0-9]{1,40}$/.test(rawId) && !/^0+$/.test(rawId) ? rawId : null;
  const ref = body?.order_id;
  const reference = typeof ref === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(ref) ? ref : null;
  const rawAmount = String(body?.action?.amount ?? '');
  const code = String(body?.action?.response_code ?? '');
  if (typeof event.event_id !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(event.event_id) ||
      (!providerId && (outcome === 'success' || !reference)) ||
      body?.transaction_type !== 'cc' || body.action?.action_type !== operation ||
      !['USD', 'CAD'].includes(body.currency) || body.features?.is_test_mode !== (mode === 'sandbox') ||
      (operation !== 'refund' && rawAmount.startsWith('-'))) {
    throw new Error('invalid_webhook');
  }
  if (mode === 'sandbox' && operation === 'sale' && reference?.startsWith('gift-') &&
      outcome === 'success' && code && code !== '100') {
    throw new Error('invalid_webhook');
  }
  const failed = outcome === 'failure' && !nmiRequiresReview(code, body.action.response_text);
  return {
    event_id: event.event_id,
    provider_mode: mode,
    provider_transaction_id: providerId,
    operation,
    currency: body.currency,
    amount_cents: cents(rawAmount.replace(/^-/, '')),
    status: outcome === 'success' ? successStatus[operation] : failed ? 'failed' : 'review',
    reference,
    ...(failed && /^[234][0-9]{2}$/.test(code) && {failure_code: `nmi_${code}`}),
  };
}

export function nmiWebhook(env, {fetcher = fetch} = {}) {
  return async request => {
    if (request.method !== 'POST') return response(405);
    if (Number(request.headers.get('content-length') ?? 0) > maxBodyBytes) return response(413);
    const raw = await readBody(request);
    if (!raw) return response(413);
    const configuredMode = env.get('RVA_PAYMENTS_MODE');
    if (!['sandbox', 'live'].includes(configuredMode)) return response(503);
    const key = env.get(`RVA_NMI_${configuredMode.toUpperCase()}_WEBHOOK_SIGNING_KEY`);
    if (!verifyNmiSignature(raw, request.headers.get('webhook-signature'), key)) return response(401);

    let event, document;
    try {
      document = JSON.parse(raw.toString('utf8'));
      event = normalizeNmiEvent(document, configuredMode);
    } catch {
      return response(400);
    }
    if (!event) return response(200, {received: true});

    try {
      paymentMode(env);
      if (configuredMode === 'sandbox' && env.get('CONTEXT') === 'deploy-preview' &&
          event.operation === 'sale' && event.reference?.startsWith('gift-')) {
        if (isGift403(env)) {
          if (request.url !== env.get('DEPLOY_PRIME_URL') + '/api/payments/nmi-webhook') return response(403);
          await verifyGiftEvent(env, fetcher, event, document);
        }
        await handleGiftWebhook(event, {env, fetcher});
      } else {
        await paymentRpc(env, fetcher)('nmi_payment_command', {p_action: 'webhook', p_data: event});
      }
      return response(200, {received: true});
    } catch {
      return response(503);
    }
  };
}
