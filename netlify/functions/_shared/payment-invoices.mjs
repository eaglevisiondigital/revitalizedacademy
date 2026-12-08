import {createHmac} from 'node:crypto';
import {decimal, PaymentError, tokenHash} from './payment-domain.mjs';
import {gateway, requireEnrollmentNmi} from './payment-gateway.mjs';
import {paymentMode} from './payment-rpc.mjs';
import {configuredResend} from './resend-mail.mjs';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function uuid(value) {
  if (typeof value !== 'string' || !uuidPattern.test(value)) throw new PaymentError('invalid_invoice');
  return value.toLowerCase();
}

export function invoiceLinkToken(signingKey, origin, invoiceId) {
  return createHmac('sha256', signingKey)
    .update(`rva-payment-invoice-link-v1\0${origin}\0${invoiceId}`)
    .digest('base64url');
}

export async function handleInvoiceAction(action, body, {
  env, fetcher, origin, configured, sandboxRecipient, identity, invoiceCommand, gatewayName, nmiProviderFactory,
}) {
  const actor = {actor_id: identity.actor_id};
  const backofficePreview = env.get('RVA_BACKOFFICE_ENROLLMENT') === 'true';
  if (action === 'staff-invoice-list') return invoiceCommand('list', {...actor, contact_id: uuid(body.contact_id)});
  if (action === 'staff-invoice-create') {
    if (body.activation_id !== undefined) {
      if (!backofficePreview || env.get('CONTEXT') !== 'deploy-preview' || paymentMode(env) !== 'sandbox') {
        throw new PaymentError('invoice_not_available', 403);
      }
      if (Object.keys(body).some(key => !['contact_id', 'activation_id', 'nonce'].includes(key))) {
        throw new PaymentError('invalid_invoice');
      }
      return invoiceCommand('create_enrollment_draft', {
        ...actor, provider_mode: 'sandbox', contact_id: uuid(body.contact_id),
        activation_id: uuid(body.activation_id), nonce: uuid(body.nonce),
      });
    }
    if (backofficePreview) throw new PaymentError('invoice_not_available', 403);
    const {description, total_cents} = body;
    if (typeof description !== 'string' || !description.trim() || description.length > 500 ||
        !Number.isInteger(total_cents) || total_cents < 1 || total_cents > 2_000_000_000) {
      throw new PaymentError('invalid_invoice');
    }
    return invoiceCommand('create', {
      ...actor, contact_id: uuid(body.contact_id), nonce: uuid(body.nonce), description: description.trim(), total_cents,
    });
  }

  const input = {...actor, invoice_id: uuid(body.invoice_id)};
  if (action === 'staff-invoice-reconcile') return invoiceCommand('reconcile', input);
  if (action === 'staff-invoice-mark-paid') return invoiceCommand('mark_paid', input);
  if (action !== 'staff-invoice-send') throw new PaymentError('invalid_invoice');

  const checkoutOrigin = backofficePreview ? env.get('DEPLOY_PRIME_URL') : origin;
  if (backofficePreview) {
    if (env.get('CONTEXT') !== 'deploy-preview' || paymentMode(env) !== 'sandbox') {
      throw new PaymentError('invoice_not_available', 403);
    }
    if (Object.keys(body).some(key => key !== 'invoice_id')) throw new PaymentError('invalid_invoice');
    input.preview_origin = checkoutOrigin;
  }

  const delivery = await invoiceCommand('delivery_context', input);
  if (delivery.invoice) return delivery.invoice;
  const selected = delivery.gateway || gatewayName;
  if (backofficePreview) {
    if (selected !== 'nmi') throw new PaymentError('invoice_market_unavailable');
    requireEnrollmentNmi(env, delivery.currency);
  }
  await configured(selected);
  sandboxRecipient(delivery.payer_email);
  if (selected === 'authorize_net' && delivery.currency !== 'CAD') {
    throw new PaymentError('invoice_market_unavailable');
  }
  const provider = backofficePreview ? nmiProviderFactory(env, fetcher) : gateway(env, fetcher, selected);
  // The NMI card form check validates credentials and the currency route without submitting a transaction.
  if (selected === 'nmi') provider.cardForm(delivery.currency);
  const key = env.get('RESEND_API_KEY');
  const from = env.get('REVITALIZED_EMAIL_FROM');
  const signingKey = env.get('RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY');
  if (!signingKey || (!backofficePreview && (!key || !from))) throw new PaymentError('invoice_email_unavailable', 503);
  const resend = backofficePreview ? configuredResend(env, 'invoice_email_unavailable', fetcher) : null;

  // The same link can be reconstructed for a delivery retry. Only its hash is stored.
  const token = invoiceLinkToken(signingKey, checkoutOrigin, input.invoice_id);
  const job = await invoiceCommand('claim_send', {
    ...input, gateway: selected, provider_mode: env.get('RVA_PAYMENTS_MODE'),
    token_hash: tokenHash(token), payer_email: delivery.payer_email,
  });
  if (job.invoice) return job.invoice;

  const completion = {...input, claim_id: job.claim_id};
  try {
    const subject = 'Your ReVitalized Academy invoice';
    const idempotencyKey = 'rva-invoice-' + input.invoice_id;
    const text = [
      'ReVitalized Academy',
      '',
      job.description,
      'Amount due: ' + decimal(job.total_cents) + ' ' + job.currency,
      '',
      'Pay your invoice at ' + checkoutOrigin + '/pay/' + token,
    ].join('\n');
    if (resend) {
      completion.mail_message_id = await resend({idempotencyKey, to: job.payer_email, subject, text});
      completion.mail_provider = 'resend';
    } else {
      const result = await fetcher('https://api.resend.com/emails', {
        method: 'POST',
        headers: {Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey},
        body: JSON.stringify({from, to: [job.payer_email], subject, text}),
        signal: AbortSignal.timeout(10_000),
      });
      if (!result.ok) throw new PaymentError('invoice_email_unavailable', 503);
    }
  } catch {
    await invoiceCommand('release_send', completion);
    throw new PaymentError('invoice_email_unavailable', 503);
  }

  return invoiceCommand('sent', completion);
}
