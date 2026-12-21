import {createHmac, timingSafeEqual} from 'node:crypto';
import {nmiRequiresReview, reversalFailureCategory} from './nmi.mjs';
import {cents} from './payment-domain.mjs';
import {paymentMode, paymentRpc} from './payment-rpc.mjs';
import {dispatchInvoiceReceipts} from './payment-invoices.mjs';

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
  const failed = outcome === 'failure' && !nmiRequiresReview(code, body.action.response_text);
  const category = failed && reversalFailureCategory(operation, body.action.response_text);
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
    ...(category && {reason_category: category}),
  };
}

/**
 * @param {{get(name: string): string | undefined}} env
 * @param {{fetcher?: typeof fetch, onVerifiedPreviewEvent?: (event: any) => Promise<boolean>, onMatchedPreviewSale?: (eventId: string) => Promise<string | undefined>}} [options]
 */
export function nmiWebhook(env, {fetcher = fetch, onVerifiedPreviewEvent, onMatchedPreviewSale} = {}) {
  return async request => {
    if (request.method !== 'POST') return response(405);
    if (Number(request.headers.get('content-length') ?? 0) > maxBodyBytes) return response(413);
    const raw = await readBody(request);
    if (!raw) return response(413);
    const configuredMode = env.get('RVA_PAYMENTS_MODE');
    if (!['sandbox', 'live'].includes(configuredMode)) return response(503);
    const key = env.get(`RVA_NMI_${configuredMode.toUpperCase()}_WEBHOOK_SIGNING_KEY`);
    if (!verifyNmiSignature(raw, request.headers.get('webhook-signature'), key)) return response(401);

    let event, payload;
    try {
      payload = JSON.parse(raw.toString('utf8'));
    } catch {
      return response(400);
    }
    if (onVerifiedPreviewEvent && configuredMode === 'sandbox' && env.get('CONTEXT') === 'deploy-preview') {
      try {
        if (await onVerifiedPreviewEvent(payload)) return response(200, {received: true});
      } catch {
        return response(503);
      }
    }
    try {
      event = normalizeNmiEvent(payload, configuredMode);
    } catch {
      return response(400);
    }
    if (!event) return response(200, {received: true});

    try {
      paymentMode(env);
      const result = await paymentRpc(env, fetcher)('nmi_payment_command', {p_action: 'webhook', p_data: event});
      if (result.matched && event.operation === 'sale' && event.status === 'paid') {
        if (onMatchedPreviewSale && configuredMode === 'sandbox' && env.get('CONTEXT') === 'deploy-preview' &&
            event.currency === 'CAD') {
          // The payment is committed. A receipt retry must never replay it.
          let ordinaryInvoice = false;
          try { ordinaryInvoice = await onMatchedPreviewSale(event.event_id) === 'invoice'; }
          catch { /* Leave the receipt pending for its own worker. */ }
          if (!ordinaryInvoice) return response(200, {received: true});
        }
        await dispatchInvoiceReceipts(env, fetcher).catch(() => {});
      }
      return response(200, {received: true});
    } catch {
      return response(503);
    }
  };
}
