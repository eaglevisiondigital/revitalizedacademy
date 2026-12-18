import {createHmac, randomBytes} from 'node:crypto';
import {hash, PaymentError} from './payment-domain.mjs';
import {paymentEnvironment, paymentMode} from './payment-rpc.mjs';

export function requireGiftPreview(env) {
  if (env.get('CONTEXT') !== 'deploy-preview' || env.get('RVA_PAYMENT_GATEWAY') !== 'nmi' ||
      paymentMode(env) !== 'sandbox') {
    throw new PaymentError('payments_unavailable', 503);
  }
  return paymentEnvironment(env);
}

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function giftCodeHash(code) {
  const normalized = typeof code === 'string' && code.length <= 64 && /^[a-zA-Z2-9\s-]+$/.test(code)
    ? code.replace(/[\s-]/g, '').toUpperCase() : '';
  if (!/^RVA[A-HJ-NP-Z2-9]{16}$/.test(normalized)) throw new PaymentError('gift_card_invalid');
  return hash(normalized);
}

// As for invoice links, a verified webhook retry can recreate its original delivery
// credential. Manual issue/resend uses independent randomness and rotates the hash.
export function newGiftCode(env, reference) {
  let bytes;
  if (env) {
    const key = env.get('RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY');
    if (!key || !reference) throw new PaymentError('database_not_configured', 503);
    bytes = createHmac('sha256', key).update('rva-gift-card-purchase-v1\0' + reference).digest();
  } else {
    bytes = randomBytes(16);
  }
  // Exactly 32 symbols, five unbiased bits per symbol (80 bits per card).
  const symbols = Array.from(bytes.subarray(0, 16), byte => alphabet[byte & 31]).join('');
  const code = 'RVA-' + symbols.match(/.{4}/g).join('-');
  return {code, code_hash: giftCodeHash(code), code_last4: code.slice(-4)};
}

export function validateGiftDetails(body, {manual = false} = {}) {
  const {amount_cents, currency} = body;
  if (!Number.isSafeInteger(amount_cents) || amount_cents < 1000 || amount_cents > 100000) {
    throw new PaymentError('invalid_amount');
  }
  if (currency !== 'CAD' && currency !== 'USD') throw new PaymentError('currency_not_supported');
  const field = (key, max) => {
    const value = body[key];
    if (typeof value !== 'string' || !value.trim() || value.length > max || /[\x00-\x1f\x7f]/.test(value)) {
      throw new PaymentError('invalid_request');
    }
    return value.trim();
  };
  function email(key) {
    const value = field(key, 254).toLowerCase();
    if (!/^[^<>,;@\s]+@[^<>,;@\s]+\.[^<>,;@\s]+$/.test(value)) throw new PaymentError('invalid_request');
    return value;
  }
  const message = body.recipient_message ?? '';
  if (typeof message !== 'string' || message.length > 500 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(message)) {
    throw new PaymentError('invalid_request');
  }
  return {
    amount_cents, currency,
    recipient_name: field('recipient_name', 120), recipient_email: email('recipient_email'),
    recipient_message: message.trim() || null,
    ...(!manual && {purchaser_name: field('purchaser_name', 120), purchaser_email: email('purchaser_email')}),
  };
}
