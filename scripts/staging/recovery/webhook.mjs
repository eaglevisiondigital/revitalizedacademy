// Applies only to the isolated review's sale receiver. No HTTP, database,
// checkout or delivery side effects. The caller owns the expiring grant and
// durable event, attempt, transaction and invoice correlation.
import {createHmac, timingSafeEqual} from 'node:crypto';
import {sandboxReadiness, disposition} from './gateway.mjs';

const maxBytes = 32000;
const maxAgeSeconds = 300;
const adviceFields = ['merchant_advice_code', 'advice_code', 'network_advice_code', 'issuer_advice_code'];
const textFields = ['response_text', 'processor_response_text'];

function check(condition) {
  if (!condition) throw Error('Unverified callback');
}

async function rawBody(request) {
  const length = request.headers.get('content-length');
  check(length === null || (/^[1-9]\d{0,4}$/.test(length) && Number(length) <= maxBytes));
  const reader = request.body.getReader();
  let size = 0;
  const chunks = [];
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      check(size <= maxBytes);
      chunks.push(value);
    }
    check(size > 0 && (length === null || Number(length) === size));
    return Buffer.concat(chunks, size);
  } finally {
    await reader.cancel();
  }
}

function object(value, allowed) {
  check(value && typeof value === 'object' && !Array.isArray(value));
  const keys = Object.keys(value);
  check(keys.every(key => allowed.includes(key)));
  return keys.length;
}

function parse(raw) {
  const source = new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(raw);
  const event = JSON.parse(source);
  const body = event.event_body;
  const action = body.action;
  // Strict TEST contract. Do not interpret aliases, extra actions or conflicting
  // identity fields from an additional location. Unknown wire shapes stay held.
  const fields = object(event, ['event_id', 'event_type', 'event_body']) +
    object(body, ['transaction_id', 'order_id', 'transaction_type', 'currency', 'merchant_id',
      'processor_id', 'features', 'action', ...adviceFields]) +
    object(body.features, ['is_test_mode']) +
    object(action, ['action_type', 'amount', 'response_code', 'success', ...textFields, ...adviceFields]);
  // After syntax validation, every colon outside a JSON string is one member.
  // JSON.parse otherwise silently keeps the last value of duplicate keys,
  // including escaped spellings. Only these four objects are accepted.
  const separators = source.replace(/"(?:[^"\\]|\\.)*"/g, '').split(':').length - 1;
  check(fields === separators);
  check(typeof event.event_id === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(event.event_id) &&
    !/^0+$/.test(event.event_id));
  check(typeof body.order_id === 'string' &&
    /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(body.order_id) && /[1-9a-f]/.test(body.order_id));
  check(typeof body.transaction_id === 'string' && /^[1-9]\d{0,39}$/.test(body.transaction_id));
  check(body.features.is_test_mode === true && body.merchant_id === '1376550' &&
    ['ccprocessora', '8548094'].includes(body.processor_id) && body.transaction_type === 'cc' &&
    body.currency === 'CAD' && action.action_type === 'sale' && action.amount === '99.00');

  const success = event.event_type === 'transaction.sale.success';
  check(success || event.event_type === 'transaction.sale.failure');
  if (Object.hasOwn(action, 'success')) {
    check((success ? [true, 1, '1'] : [false, 0, '0']).includes(action.success));
  }
  const code = action.response_code;
  check(typeof code === 'string' && /^\d{3}$/.test(code));
  const advice = [body, action].flatMap(part => adviceFields.filter(k => Object.hasOwn(part, k)).map(k => part[k]));
  check(advice.every(v => typeof v === 'string' && /^0*$/.test(v)));
  const messages = textFields.filter(k => Object.hasOwn(action, k)).map(k => action[k]);
  check(messages.every(v => typeof v === 'string'));
  const text = messages.join(' ');
  if (success) {
    // Do not let a nominal success overrule conflicting text or issuer advice.
    check(code === '100' && messages.every(v => /^(?:approved|success|successful|accepted)?$/i.test(v.trim())));
  } else {
    check(!/\b(approved|success|successful|accepted|partial)\b/i.test(text));
    const category = disposition(code, text, advice);
    if (['202', '264'].includes(code)) check(category === 'soft');
  }
  return {
    event_id: event.event_id, id: body.order_id, transaction_id: body.transaction_id,
    status: success ? 'success' : 'declined', code, amount_cents: 9900,
    currency: 'CAD', merchant: '1376550', processor: 'ccprocessora',
  };
}

export async function verifyWebhook(request, env) {
  try {
    check(request.method === 'POST' && !request.headers.has('content-encoding') &&
      /^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get('content-type') ?? ''));
    check(sandboxReadiness(env) === 200);
    const key = env.get('RVA_RECOVERY456_TEST_WEBHOOK_SIGNING_KEY');
    // Classic signs nonce + "." + raw bytes. Require an epoch-second nonce for
    // this exercise. An opaque nonce alone cannot establish freshness.
    const match = /^t=([1-9]\d{9}),\s*s=([a-f0-9]{64})$/i.exec(request.headers.get('webhook-signature') ?? '');
    check(match);
    const [, nonce, signature] = match;
    const raw = await rawBody(request);
    check(sandboxReadiness(env) === 200 && key === env.get('RVA_RECOVERY456_TEST_WEBHOOK_SIGNING_KEY'));
    const mac = createHmac('sha256', key).update(nonce + '.').update(raw).digest();
    check(timingSafeEqual(mac, Buffer.from(signature, 'hex')));
    const age = Math.floor(Date.now() / 1000) - Number(nonce);
    check(age >= 0 && age <= maxAgeSeconds);
    return {...parse(raw), signed_at: new Date(Number(nonce) * 1000).toISOString()};
  } catch {
    // Never expose parser diagnostics, headers, provider data or credentials.
    throw Error('Unverified callback');
  }
}
