// Private CAD gift rules. No routes, payment transport, or database client here.
// All records come from the service-side ledger. See docs/engineering/gift-live.md.
import {hash, PaymentError} from './payment-domain.mjs';
import {giftMerchant} from './gift-query.mjs';
import {sendBillingEmail} from './billing-mail.mjs';
import {requireEnrollmentNmi} from './payment-gateway.mjs';
import {normalizeNmiEvent, verifyNmiSignature} from './nmi-webhook.mjs';

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const transaction = id => typeof id === 'string' && /^[0-9]{1,40}$/.test(id) && !/^0+$/.test(id);
const requireMatch = ok => { if (!ok) throw new PaymentError('gift_unavailable', 409); };
const validCents = n => Number.isSafeInteger(n) && n > 0;
const positive = {sale: 'paid', refund: 'refunded', void: 'voided'};

export function giftCodeDigest(code) {
  requireMatch(typeof code === 'string' && /^RVA-(?:[A-HJ-NP-Z2-9]{4}-){3}[A-HJ-NP-Z2-9]{4}$/.test(code));
  return hash(code.replaceAll('-', ''));
}

function checkOrder(order) {
  requireMatch(order?.provider_mode === 'live' && order.currency === 'CAD' &&
    typeof order.id === 'string' && uuid.test(order.id) && order.reference === 'gift-' + order.id &&
    validCents(order.amount_cents) && order.amount_cents >= 1000 && order.amount_cents <= 100000 &&
    Number.isSafeInteger(order.version) && order.version >= 0);
}

function validEmail(value) {
  return typeof value === 'string' && value.length <= 254 &&
    /^[^\s,;<>@]+@[^\s,;<>@]+\.[^\s,;<>@]+$/.test(value);
}

function active(order) {
  checkOrder(order);
  requireMatch(order.status === 'issued' && transaction(order.transaction_id) &&
    order.card?.status === 'active' && order.card.order_id === order.id &&
    order.card.currency === order.currency && order.card.initial_amount_cents === order.amount_cents &&
    validCents(order.card.balance_cents) && order.card.balance_cents <= order.amount_cents &&
    order.hold === null && order.reversal === null);
}

// A live website or token alone cannot establish the identity of the account.
function liveAccount(env) {
  requireMatch(env.get('CONTEXT') === 'production' && env.get('RVA_PAYMENT_GATEWAY') === 'nmi' &&
    env.get('RVA_PAYMENTS_ORIGIN') === 'https://revitalizedacademy.com' &&
    requireEnrollmentNmi(env, 'CAD') === 'live');
  const merchant = env.get('RVA_NMI_LIVE_MERCHANT_ID');
  const processor = env.get('RVA_NMI_LIVE_CAD_PROCESSOR_ID');
  const signing = env.get('RVA_NMI_LIVE_WEBHOOK_SIGNING_KEY');
  requireMatch(merchant === giftMerchant &&
    new Set([signing, env.get('RVA_NMI_LIVE_API_KEY'), env.get('RVA_NMI_LIVE_TOKENIZATION_KEY')]).size === 3);
  return {merchant, processor, signing};
}

// The adapter must perform an atomic version check AND reserve a unique key in
// the same transaction as the ledger update. A stale or indeterminate result
// must never authorize a second command.
async function commit(store, order, key, change) {
  requireMatch(typeof store?.commitOnce === 'function');
  const result = await store.commitOnce({
    order_id: order.id, expected_version: order.version,
    idempotency_key: 'gift:' + order.id + ':' + key, ...change,
  });
  requireMatch(result === true);
}

function matchQuery(q, account, order, operation, id) {
  const age = Date.now() - q?.checked_at_ms;
  requireMatch(Number.isSafeInteger(q?.checked_at_ms) && age >= 0 && age <= 30_000);
  requireMatch(q?.test_mode === false && q.merchant_id === account.merchant &&
    q.processor_id === account.processor && q.transaction_id === id &&
    q.order_id === order.reference && q.currency === order.currency &&
    q.amount_cents === order.amount_cents && q.operation === operation && q.success === true);
  if (operation === 'sale') {
    requireMatch((q.original_transaction_id ?? id) === id &&
      (q.condition === 'pendingsettlement' && q.settled === false ||
       q.condition === 'complete' && q.settled === true));
  } else {
    requireMatch(q.original_transaction_id === order.transaction_id);
  }
}

// Accept raw provider bytes, never a caller-supplied "signature valid" flag.
// A separate server-side Query must corroborate the exact signed transaction.
export async function recordGiftEvent({env, order, raw, signature, lookup, store}) {
  checkOrder(order);
  const account = liveAccount(env);
  requireMatch(Buffer.isBuffer(raw) && raw.length <= 32000 &&
    verifyNmiSignature(raw, signature, account.signing));
  let document, event;
  try {
    document = JSON.parse(raw.toString('utf8'));
    event = normalizeNmiEvent(document, 'live');
  } catch { throw new PaymentError('invalid_webhook'); }
  requireMatch(event && event.status === positive[event.operation] &&
    event.reference === order.reference && event.currency === 'CAD' &&
    event.amount_cents === order.amount_cents && typeof lookup === 'function');
  for (const part of [document, document.event_body, document.event_body.action]) {
    requireMatch((part.merchant_id === undefined || String(part.merchant_id) === account.merchant) &&
      (part.processor_id === undefined || String(part.processor_id) === account.processor));
  }
  const action = document.event_body.action;
  requireMatch((action.response_code === undefined || String(action.response_code) === '100') &&
    (action.success === undefined || ['1', 'true'].includes(String(action.success))));
  const sale = event.operation === 'sale';
  if (sale) {
    requireMatch(order.status === 'pending' && order.card === null && order.reversal === null &&
      typeof order.consent_at === 'string' && Date.parse(order.consent_at) <= Date.now() &&
      (order.transaction_id === null || order.transaction_id === event.provider_transaction_id));
  } else {
    requireMatch(transaction(order.transaction_id) && order.status === 'reversing' &&
      order.reversal?.operation === event.operation && order.reversal.original_id === order.transaction_id &&
      order.card?.order_id === order.id && order.card.status === 'frozen' &&
      order.card.balance_cents === order.amount_cents && order.hold === null &&
      (order.reversal.transaction_id === null || order.reversal.transaction_id === event.provider_transaction_id));
  }
  const proof = await lookup(event.provider_transaction_id);
  matchQuery(proof, account, order, event.operation, event.provider_transaction_id);
  await commit(store, order, sale ? 'issue' : 'reverse', {
    action: sale ? 'issue' : 'reverse', event,
    signed_amount_cents: sale ? order.amount_cents : -order.amount_cents,
    notices: sale ? ['recipient', 'buyer'] : [event.operation],
  });
}

// Freeze the full unspent card *before* any authorized original-card reversal.
// The caller still needs an independently authorized Financial command.
// A freeze is not a reversal and never emits a reversal receipt.
export async function reserveGiftReversal({env, order, operation, lookup, store}) {
  active(order);
  requireMatch(order.card.balance_cents === order.amount_cents &&
    ['void', 'refund'].includes(operation) && typeof lookup === 'function');
  const account = liveAccount(env);
  const sale = await lookup(order.transaction_id);
  matchQuery(sale, account, order, 'sale', order.transaction_id);
  requireMatch(operation === 'void' ? sale.condition === 'pendingsettlement' : sale.settled === true);
  await commit(store, order, 'freeze', {
    action: 'freeze', operation, original_id: order.transaction_id, amount_cents: order.amount_cents,
  });
}

// The invoice/activation and amount due are server resolutions, never browser
// totals. A split allocates a hold. Only a verified remainder may consume it.
export async function reserveGiftCredit({env, order, code, checkout, acceptedCents, consent, store}) {
  liveAccount(env);
  active(order);
  requireMatch(giftCodeDigest(code) === order.card.code_hash && consent === true &&
    checkout?.currency === 'CAD' && checkout.provider_mode === 'live' && checkout.status === 'due' &&
    ['invoice', 'enrollment'].includes(checkout.type) && typeof checkout.id === 'string' &&
    uuid.test(checkout.id) && validCents(checkout.due_cents));
  const credit = Math.min(checkout.due_cents, order.card.balance_cents);
  requireMatch(credit === acceptedCents);
  const remainder = checkout.due_cents - credit;
  await commit(store, order, checkout.type + ':' + checkout.id, {
    action: remainder ? 'hold' : 'redeem', reference_type: checkout.type,
    reference_id: checkout.id, credit_cents: credit, due_cents: checkout.due_cents,
    remainder_cents: remainder,
  });
  return {credit_cents: credit, remainder_cents: remainder};
}

// Called by a private outbox worker only. The store atomically claims the
// specific queued notice. Ambiguous sends retain the claim for reconciliation.
export async function dispatchGiftNotice({env, order, kind, code, store, fetcher}) {
  liveAccount(env);
  checkOrder(order);
  const key = env.get('RESEND_API_KEY');
  const from = env.get('REVITALIZED_EMAIL_FROM');
  requireMatch(key && from && typeof fetcher === 'function' && typeof store?.markAccepted === 'function' &&
    transaction(order.transaction_id) && ['buyer', 'recipient', 'void', 'refund'].includes(kind) &&
    order.notices?.[kind] === 'queued');
  const data = {mode: 'live', currency: 'CAD', cents: order.amount_cents};
  const email = kind === 'recipient' ? order.recipient_email : order.purchaser_email;
  requireMatch(validEmail(email));
  if (kind === 'recipient') {
    active(order);
    requireMatch(giftCodeDigest(code) === order.card.code_hash && code.slice(-4) === order.card.code_last4);
    data.kind = 'gift_delivery';
    data.code = code;
  } else if (kind === 'buyer') {
    requireMatch(order.status === 'issued' && order.card?.order_id === order.id && order.reversal === null);
    data.kind = 'gift_receipt';
  } else {
    requireMatch(order.status === positive[kind] && order.reversal?.operation === kind &&
      order.reversal.original_id === order.transaction_id && transaction(order.reversal.transaction_id) &&
      order.reversal.signed_amount_cents === -order.amount_cents &&
      order.card?.order_id === order.id && order.card.balance_cents === 0 && order.card.status === 'voided');
    data.kind = kind;
  }
  const deliveryKey = 'rva-gift-' + order.id + '-' + kind;
  await commit(store, order, 'notice:' + kind, {action: 'claim_notice', kind, delivery_key: deliveryKey});
  await sendBillingEmail(fetcher, {key, from}, deliveryKey, email, data);
  requireMatch(await store.markAccepted(deliveryKey) === true);
}
