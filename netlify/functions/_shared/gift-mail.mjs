import {hash, PaymentError} from './payment-domain.mjs';
import {sandboxRecipient} from './payment-rpc.mjs';
import {giftDelivery, giftReceipt, isTestBillingMail} from './gift-billing-mail.mjs';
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
  async function send(email, render, key) {
    try {
      requireGiftMail(env);
      if (typeof email !== 'string' || !/^[^<>,;@\s]+@[^<>,;@\s]+\.[^<>,;@\s]+$/.test(email)) return false;
      sandboxRecipient(env, email);
      const message = render();
      if (!isTestBillingMail(message)) return false;
      const {subject, html, text} = message;
      const result = await fetcher('https://api.resend.com/emails', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
        headers: {
          Authorization: 'Bearer ' + env.get('RESEND_API_KEY'),
          'Content-Type': 'application/json', 'Idempotency-Key': 'rva-gift-' + key,
        },
        body: JSON.stringify({from: env.get('REVITALIZED_EMAIL_FROM'), to: [email], subject, html, text}),
      });
      if (!result.ok) return false;
      const {id} = await result.json();
      return typeof id === 'string' && id.trim().length > 0;
    } catch {
      return false;
    }
  }
  const [delivered, receipted] = await Promise.all([
    deliveryDone || (Boolean(code) && send(card.recipient_email,
      () => giftDelivery(card, code, env.get('DEPLOY_PRIME_URL')),
      'delivery-' + hash(card.id + '\0' + code))),
    receiptDone || (receipt && send(card.purchaser_email,
      () => giftReceipt(card), 'receipt-' + card.id)),
  ]);
  return {delivered, receipted};
}
