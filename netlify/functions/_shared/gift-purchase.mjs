import {hash, newToken, PaymentError, tokenHash} from './payment-domain.mjs';
import {rejectGatewayOverrides, requireEnrollmentNmi} from './payment-gateway.mjs';
import {paymentRpc, sandboxRecipient} from './payment-rpc.mjs';
import {isGift403} from './gift-merchant-test.mjs';
import {gift403Gateway, nmiGateway, validNmiToken} from './nmi.mjs';
import {recordNmiOutcome} from './nmi-outcomes.mjs';
import {newGiftCode, requireGiftPreview, validateGiftDetails} from './gift-common.mjs';
import {requireGiftMail, sendGiftMail} from './gift-mail.mjs';

const previewMerchant = (env, fetcher) => nmiGateway(env, fetcher, {merchantTest: true});

function purchaseCommand(env, fetcher) {
  requireGiftPreview(env);
  const rpc = paymentRpc(env, fetcher);
  return (action, data) => rpc('gift_card_purchase_command', {p_action: action, p_data: data});
}

function only(body, allowed) {
  if (Object.keys(body).some(key => !allowed.includes(key))) throw new PaymentError('invalid_request');
}

function statusOnly(order) {
  return {status: order.status === 'new' ? 'pending' : order.status};
}

export async function handleGiftPurchase(action, body, {env, fetcher = fetch, nmiProviderFactory = previewMerchant}) {
  const command = purchaseCommand(env, fetcher);
  rejectGatewayOverrides(body);
  if (action !== 'begin' && typeof body.token !== 'string') throw new PaymentError('link_unavailable', 404);
  if (action === 'status') {
    only(body, ['token']);
    return statusOnly(await command('status', {token_hash: tokenHash(body.token)}));
  }
  if (body.consent !== true) throw new PaymentError('consent_required');
  requireGiftMail(env);

  // Use the same Collect.js form and server-side NMI adapter as enrollment.
  // The gift order has no member/contact or program prerequisite.
  async function checkout(details) {
    sandboxRecipient(env, details.purchaser_email);
    sandboxRecipient(env, details.recipient_email);
    if (requireEnrollmentNmi(env, details.currency) !== 'sandbox') throw new PaymentError('payments_unavailable', 503);
    const provider = isGift403(env)
      ? await gift403Gateway(env, fetcher, details.currency)
      : nmiProviderFactory(env, fetcher);
    const form = provider.cardForm(details.currency);
    if (form.mode !== 'sandbox' || form.gateway !== 'nmi') throw new PaymentError('payments_unavailable', 503);
    return {form, provider};
  }

  if (action === 'begin') {
    only(body, ['consent', 'amount_cents', 'currency', 'purchaser_name', 'purchaser_email',
      'recipient_name', 'recipient_email', 'recipient_message']);
    const details = validateGiftDetails(body);
    const {form} = await checkout(details);
    const token = newToken();
    await command('begin', {...details, token_hash: hash(token)});
    return {...form, token};
  }

  if (action !== 'complete') throw new PaymentError('invalid_request');
  only(body, ['consent', 'token', 'payment_token']);
  if (!validNmiToken(body.payment_token)) throw new PaymentError('invalid_payment_method');
  const input = {token_hash: tokenHash(body.token)};
  const context = await command('context', input);
  if (context.status !== 'new') return statusOnly(context);
  const {provider} = await checkout(context);
  const order = await command('claim', {...input, consent_version: 'payments-v1'});
  if (!order.attempt) return statusOnly(order); // A concurrent submission owns the only sale.
  const {attempt} = order;
  const result = await recordNmiOutcome(command, attempt, () => {
    if (isGift403(env) && (attempt.provider_mode !== 'sandbox' || attempt.currency !== context.currency)) {
      throw new PaymentError('provider_response_uncertain', 503);
    }
    return provider.sale({
      reference: attempt.reference, amountCents: attempt.amount_cents, currency: attempt.currency,
      paymentToken: body.payment_token, email: context.purchaser_email, description: 'ReVitalized Academy virtual gift card',
    });
  });
  return statusOnly(result);
}

// Called only inside the existing NMI webhook after signature and TEST mode verification.
export async function handleGiftWebhook(event, {env, fetcher = fetch}) {
  const command = purchaseCommand(env, fetcher);
  if (event.provider_mode !== 'sandbox' || event.operation !== 'sale') throw new PaymentError('invalid_webhook');
  const credential = event.status === 'paid' ? newGiftCode(env, event.reference) : {};
  const result = await command('webhook', {
    ...event, code_hash: credential.code_hash, code_last4: credential.code_last4,
  });
  if (!result.mail_lease) return;
  const {delivered, receipted} = await sendGiftMail({
    env, fetcher, card: result.card, code: credential.code, receipt: true,
    deliveryDone: result.delivery_done, receiptDone: result.receipt_done,
  });
  const mail = await command('mail', {
    reference: event.reference, mail_lease: result.mail_lease, delivered, receipted,
  });
  // Let NMI retry a partial failure. Issuance is immutable and the transport
  // uses stable idempotency keys, even if the first result could not be saved.
  if (!mail.complete) throw new PaymentError('gift_delivery_pending', 503);
}
