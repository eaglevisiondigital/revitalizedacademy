import {createHmac} from 'node:crypto';
import {decimal, PaymentError, tokenHash} from './payment-domain.mjs';
import {gateway} from './payment-gateway.mjs';
import {paymentMode} from './payment-rpc.mjs';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function uuid(value) {
  if (typeof value !== 'string' || !uuidPattern.test(value)) throw new PaymentError('invalid_invoice');
  return value.toLowerCase();
}

export async function handleInvoiceAction(action, body, {
  env, fetcher, origin, sandboxRecipient, identity, invoiceCommand,
}) {
  const actor = {actor_id: identity.actor_id};
  const preview = env.get('CONTEXT') === 'deploy-preview' && env.get('RVA_PAYMENTS_MODE') === 'sandbox';
  if (action === 'staff-invoice-list') return invoiceCommand('list', {...actor, contact_id: uuid(body.contact_id)});
  if (action === 'staff-invoice-create') {
    const {description, total_cents} = body;
    if (typeof description !== 'string' || !description.trim() || description.length > 500 ||
        !Number.isInteger(total_cents) || total_cents < 1 || total_cents > 2_000_000_000) {
      throw new PaymentError('invalid_invoice');
    }
    return invoiceCommand('create', {
      ...actor, contact_id: uuid(body.contact_id), nonce: uuid(body.nonce), description: description.trim(), total_cents,
      // The TEST billing schema accepts the existing single-line form as an
      // invoice due today. Keep the legacy fields for the base schema.
      ...(preview && {
        line_items: [{description: description.trim(), amount_cents: total_cents}],
        due_date: new Date().toISOString().slice(0, 10),
      }),
    });
  }

  const input = {...actor, invoice_id: uuid(body.invoice_id)};
  if (action === 'staff-invoice-reconcile') return invoiceCommand('reconcile', input);
  if (action === 'staff-invoice-mark-paid') return invoiceCommand('mark_paid', input);
  if (action !== 'staff-invoice-send') throw new PaymentError('invalid_invoice');

  const delivery = await invoiceCommand('delivery_context', input);
  if (delivery.invoice) return delivery.invoice;
  // An unsent invoice has no route yet. Never reroute an already-issued link.
  if (delivery.gateway != null && delivery.gateway !== 'nmi') {
    throw new PaymentError('invoice_market_unavailable');
  }
  const mode = paymentMode(env);
  sandboxRecipient(delivery.payer_email);
  gateway(env, fetcher).cardForm(delivery.currency ?? (preview ? 'CAD' : undefined));
  const key = env.get('RESEND_API_KEY');
  const from = env.get('REVITALIZED_EMAIL_FROM');
  const signingKey = env.get('RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY');
  if (!key || !from || !signingKey) throw new PaymentError('invoice_email_unavailable', 503);

  // The same link can be reconstructed for a delivery retry. Only its hash is stored.
  const linkOrigin = preview ? env.get('DEPLOY_PRIME_URL') : origin;
  const token = createHmac('sha256', signingKey)
    .update('rva-payment-invoice-link-v1\0' + linkOrigin + '\0' + input.invoice_id)
    .digest('base64url');
  const job = await invoiceCommand('claim_send', {
    ...input, gateway: 'nmi', provider_mode: mode,
    token_hash: tokenHash(token), payer_email: delivery.payer_email,
  });
  if (job.invoice) return job.invoice;

  try {
    const itemized = preview && Array.isArray(job.line_items);
    if (itemized) {
      sandboxRecipient(job.payer_email);
      if (job.currency !== 'CAD' || job.payer_email !== delivery.payer_email) {
        throw new PaymentError('invoice_market_unavailable');
      }
    }
    const text = [
      'ReVitalized Academy',
      '',
      ...(itemized ? job.line_items.map(line => line.description + ' — ' + decimal(line.amount_cents) + ' CAD') : [job.description]),
      'Amount due: ' + decimal(itemized ? job.amount_due_cents : job.total_cents) + ' ' + job.currency,
      ...(itemized && job.due_date ? ['Due by ' + job.due_date] : []),
      '',
      'Pay your invoice at ' + linkOrigin + '/pay/' + token,
    ].join('\n');
    const result = await fetcher('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + key,
        'Content-Type': 'application/json',
        'Idempotency-Key': 'rva-invoice-' + input.invoice_id,
      },
      body: JSON.stringify({from, to: [job.payer_email], subject: 'Your ReVitalized Academy invoice', text}),
      signal: AbortSignal.timeout(10_000),
    });
    if (!result.ok) throw new PaymentError('invoice_email_unavailable', 503);
  } catch {
    await invoiceCommand('release_send', {...input, claim_id: job.claim_id});
    throw new PaymentError('invoice_email_unavailable', 503);
  }

  return invoiceCommand('sent', {...input, claim_id: job.claim_id});
}
