import {decimal, hash, PaymentError} from './payment-domain.mjs';
import {sandboxRecipient} from './payment-rpc.mjs';
import {requireGiftPreview} from './gift-common.mjs';

export function requireGiftMail(env) {
  requireGiftPreview(env);
  if (!env.get('RESEND_API_KEY') || !env.get('REVITALIZED_EMAIL_FROM') ||
      !env.get('RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY')) {
    throw new PaymentError('gift_email_unavailable', 503);
  }
}

// A transport acknowledgement is not an inbox receipt. Never include the code
// in a URL, subject, log, buyer receipt, or the value returned to a caller.
export async function sendGiftMail({env, fetcher = fetch, card, code, receipt = false,
  deliveryDone = false, receiptDone = false}) {
  async function send(email, subject, text, key) {
    try {
      requireGiftMail(env);
      sandboxRecipient(env, email);
      const result = await fetcher('https://api.resend.com/emails', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
        headers: {
          Authorization: 'Bearer ' + env.get('RESEND_API_KEY'),
          'Content-Type': 'application/json', 'Idempotency-Key': 'rva-gift-' + key,
        },
        body: JSON.stringify({from: env.get('REVITALIZED_EMAIL_FROM'), to: [email], subject, text}),
      });
      return result.ok && Boolean((await result.json()).id);
    } catch {
      return false;
    }
  }
  const amount = cents => decimal(cents) + ' ' + card.currency;
  const link = env.get('DEPLOY_PRIME_URL') + '/gift-card-balance.html';
  const deliveryText = [
    'ReVitalized Academy • TEST gift card',
    'Hello ' + card.recipient_name + ',',
    (card.purchaser_name || 'ReVitalized Academy') + ' sent you a virtual gift card.',
    'Gift card value: ' + amount(card.initial_amount_cents),
    'Available balance: ' + amount(card.balance_cents),
    'Your code: ' + code,
    ...(card.recipient_message ? ['A message for you\n' + card.recipient_message] : []),
    'Enter your code at enrollment or when paying an invoice in ' + card.currency + '.',
    'Check your balance at ' + link,
    'Anyone with this code can use it. No expiry, fees or cash refunds. Valid only in this TEST preview.',
  ].join('\n\n');
  const receiptText = [
    'ReVitalized Academy • TEST purchase receipt',
    'Thank you, ' + card.purchaser_name + '.',
    'Virtual gift card for ' + card.recipient_name,
    'Amount paid: ' + amount(card.initial_amount_cents),
    'Receipt reference: ' + card.id,
    'This was a TEST purchase. No live charge was made.',
  ].join('\n\n');
  const [delivered, receipted] = await Promise.all([
    deliveryDone || (Boolean(code) && send(card.recipient_email, '[TEST] Your ReVitalized Academy gift card',
      deliveryText, 'delivery-' + hash(card.id + '\0' + code))),
    receiptDone || (receipt && send(card.purchaser_email, '[TEST] ReVitalized Academy gift card receipt',
      receiptText, 'receipt-' + card.id)),
  ]);
  return {delivered, receipted};
}
