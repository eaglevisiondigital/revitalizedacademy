import {createHmac} from 'node:crypto';
import {decimal, PaymentError, tokenHash} from './payment-domain.mjs';
import {requireEnrollmentNmi} from './payment-gateway.mjs';
import billingPreview from '../../../config/nmi-billing-preview.json' with {type: 'json'};
import {paymentMode, paymentRpc, sandboxRecipient, sandboxRecipients} from './payment-rpc.mjs';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const maxInvoiceCents = 2_000_000_000;
const statuses = new Set(['draft', 'sending', 'sent', 'paid', 'partially_paid', 'overdue', 'voided', 'refunded',
  'awaiting_payment', 'payment_review', 'payment_failed']);

function invalid() {
  throw new PaymentError('invalid_invoice');
}

function uuid(value) {
  if (typeof value !== 'string' || !uuidPattern.test(value)) invalid();
  return value.toLowerCase();
}

function text(value, limit, required = false) {
  if (value == null && !required) return null;
  if (typeof value !== 'string' || value.length > limit || (required && !value.trim())) invalid();
  return value.trim() || null;
}

function invoiceDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) invalid();
  const date = new Date(value + 'T00:00:00Z');
  if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== value || date.getUTCFullYear() === 0) invalid();
  return value;
}

function invoiceAmount(value) {
  if (!Number.isInteger(value) || value < 1 || value > maxInvoiceCents) invalid();
  return value;
}

function draftFields(body) {
  const legacy = body.line_items === undefined;
  const inputLines = legacy ? [{description: body.description, amount_cents: body.total_cents}] : body.line_items;
  if (!Array.isArray(inputLines) || inputLines.length < 1 || inputLines.length > 30) invalid();
  const lineItems = inputLines.map(line => ({description: text(line?.description, 500, true), amount_cents: invoiceAmount(line?.amount_cents)}));
  invoiceAmount(lineItems.reduce((total, line) => total + line.amount_cents, 0));
  return {line_items: lineItems, due_date: invoiceDate(body.due_date ?? (legacy ? new Date().toISOString().slice(0, 10) : null)), note: text(body.note, 1000)};
}

function requireBillingPreview(env) {
  if (env.get('CONTEXT') !== 'deploy-preview' || env.get('RVA_PAYMENTS_MODE') !== 'sandbox') {
    throw new PaymentError('payments_unavailable', 503);
  }
}

export function billingInvoiceTestMode(env) {
  requireBillingPreview(env);
  return requireEnrollmentNmi(env, 'CAD');
}

function emailBindings(env) {
  const key = env.get('RESEND_API_KEY');
  const from = env.get('REVITALIZED_EMAIL_FROM');
  if (!key || !from) throw new PaymentError('invoice_email_unavailable', 503);
  return {key, from};
}

export async function sendBillingEmail(fetcher, bindings, id, email, subject, text) {
  const result = await fetcher('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + bindings.key,
      'Content-Type': 'application/json',
      'Idempotency-Key': id,
    },
    body: JSON.stringify({from: bindings.from, to: [email], subject, text}),
    signal: AbortSignal.timeout(8000),
  });
  if (!result.ok) throw new PaymentError('invoice_email_unavailable', 503);
}

export async function dispatchInvoiceReceipts(env, fetcher) {
  if (env.get('CONTEXT') !== 'deploy-preview' || env.get('RVA_PAYMENTS_MODE') !== 'sandbox' ||
      !env.get('RESEND_API_KEY') || !env.get('REVITALIZED_EMAIL_FROM')) return {processed: 0};
  billingInvoiceTestMode(env);
  const recipients = sandboxRecipients(env);
  if (!recipients.length) return {processed: 0};
  const rpc = paymentRpc(env, fetcher);
  const call = (p_action, p_data) => rpc('payment_invoice_command', {p_action, p_data});
  const job = await call('receipt_claim', {recipients});
  if (!job) return {processed: 0};
  let delivered = false;
  try {
    sandboxRecipient(env, job.payer_email);
    const body = ['ReVitalized Academy', 'TEST receipt · No live funds were collected.', '',
      'Payment received: ' + decimal(job.amount_cents) + ' CAD', job.description].join('\n');
    await sendBillingEmail(fetcher, emailBindings(env), 'rva-billing-receipt-' + job.id, job.payer_email,
      'TEST · Your ReVitalized Academy payment receipt', body);
    delivered = true;
  } finally {
    await call('receipt_done', {id: job.id, claim: job.claim, delivered});
  }
  return {processed: 1};
}

export async function handleInvoiceAction(action, body, {
  env, fetcher, identity, invoiceCommand, nmiProviderFactory,
}) {
  const actor = {actor_id: identity.actor_id};
  if (action === 'staff-invoice-list') return invoiceCommand('list', {...actor, contact_id: uuid(body.contact_id)});
  if (action === 'staff-invoice-global-list') {
    const {status, contact_id, offset = 0, limit = 50} = body;
    if (status && !statuses.has(status) || !Number.isInteger(offset) || offset < 0 || offset > 9999999 ||
        !Number.isInteger(limit) || limit < 1 || limit > 100) invalid();
    return invoiceCommand('global_list', {...actor, status: status || null, contact_id: contact_id ? uuid(contact_id) : null, offset, limit});
  }
  requireBillingPreview(env);
  if (action.startsWith('staff-invoice-series-')) {
    // Draft generation never contacts a processor. Issuing a link still
    // requires all the existing sandbox, payer and delivery checks below.
    if (env.get('RVA_PAYMENTS_SUPABASE_URL') !== 'https://' + billingPreview.projectRef + '.supabase.co' ||
        paymentMode(env) !== 'sandbox') throw new PaymentError('payments_unavailable', 503);
    const command = action.slice('staff-invoice-series-'.length);
    const data = {...actor, provider_mode: 'sandbox'};
    if (command === 'create') {
      if (![1, 3, 6, 12].includes(body.interval_months) || !Array.isArray(body.line_items) ||
          (body.currency !== undefined && body.currency !== 'CAD') ||
          (body.country !== undefined && body.country !== 'CA')) invalid();
      Object.assign(data, {
        contact_id: uuid(body.contact_id), nonce: uuid(body.nonce), interval_months: body.interval_months,
        ...draftFields(body),
      });
      if (data.due_date > '9998-12-31') invalid();
    } else if (command === 'generate' || command === 'stop') {
      data.invoice_id = uuid(body.invoice_id);
    } else invalid();
    return paymentRpc(env, fetcher)('test_invoice_series_command', {p_action: command, p_data: data});
  }
  if (action === 'staff-invoice-create') {
    return invoiceCommand('create', {...actor, contact_id: uuid(body.contact_id), nonce: uuid(body.nonce), ...draftFields(body)});
  }

  if (action === 'staff-invoice-one-off') {
    if ((body.contact_id == null) === (body.payer == null)) invalid();
    const input = {
      ...actor, nonce: uuid(body.nonce),
      line_items: [{description: text(body.description, 500, true), amount_cents: invoiceAmount(body.amount_cents)}],
    };
    if (body.payer != null) {
      const email = text(body.payer.email, 254, true).toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) invalid();
      sandboxRecipient(env, email);
      input.payer = {
        first_name: text(body.payer.first_name, 100, true),
        last_name: text(body.payer.last_name, 100, true), email,
      };
    } else input.contact_id = uuid(body.contact_id);
    return invoiceCommand('one_off', input);
  }

  const input = {...actor, invoice_id: uuid(body.invoice_id)};
  if (action === 'staff-invoice-edit') return invoiceCommand('edit', {...input, ...draftFields(body)});
  if (action === 'staff-invoice-external') return invoiceCommand('external', {
    ...input, nonce: uuid(body.nonce), amount_cents: invoiceAmount(body.amount_cents),
    received_date: invoiceDate(body.received_date), method_note: text(body.method_note, 250, true),
  });
  if (action === 'staff-invoice-void') return invoiceCommand('void', {...input, reason: text(body.reason, 1000, true)});
  if (action === 'staff-invoice-reconcile') return invoiceCommand('reconcile', input);
  if (action === 'staff-invoice-mark-paid') return invoiceCommand('mark_paid', input);
  const staffCheckout = action === 'staff-invoice-checkout';
  if (!staffCheckout && action !== 'staff-invoice-send') invalid();

  const delivery = await invoiceCommand(staffCheckout ? 'checkout_context' : 'delivery_context', input);
  if (delivery.invoice) return delivery.invoice;
  // Never replace the route or currency of a previously issued invoice.
  if ((delivery.gateway != null && delivery.gateway !== 'nmi') ||
      (delivery.currency != null && delivery.currency !== 'CAD')) {
    throw new PaymentError('invoice_market_unavailable');
  }
  const mode = billingInvoiceTestMode(env);
  sandboxRecipient(env, delivery.payer_email);
  nmiProviderFactory(env, fetcher).cardForm('CAD');
  const signingKey = env.get('RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY');
  if (!signingKey) throw new PaymentError('invoice_email_unavailable', 503);

  // The alias keeps delivery retries byte-identical across the alias and immutable preview URL.
  const alias = env.get('DEPLOY_PRIME_URL');
  const token = createHmac('sha256', signingKey)
    .update('rva-payment-invoice-link-v1\0' + alias + '\0' + input.invoice_id).digest('base64url');
  if (staffCheckout) {
    // Only a scoped, verified staff session can exchange this second reference.
    const reference = createHmac('sha256', signingKey)
      .update('rva-staff-checkout-v1\0' + alias + '\0' + input.invoice_id).digest('base64url');
    const issued = await invoiceCommand('checkout', {
      ...input, provider_mode: mode, token_hash: tokenHash(token), checkout_hash: tokenHash(reference),
      payer_email: delivery.payer_email,
    });
    if (issued?.id !== input.invoice_id) throw new PaymentError('invoice_locked', 409);
    return {checkout: mode === 'sandbox' ? 'test' : 'live',
      url: env.get('RVA_PAYMENTS_ORIGIN') + '/pay/' + reference + '?staff_checkout=1'};
  }

  const bindings = emailBindings(env);
  const job = await invoiceCommand('claim_send', {
    ...input, gateway: 'nmi', provider_mode: mode,
    token_hash: tokenHash(token), payer_email: delivery.payer_email,
  });
  if (job.invoice) return job.invoice;

  try {
    const content = [
      'ReVitalized Academy', 'TEST invoice · Use a test card only.', '',
      ...job.line_items.map(line => line.description + ' — ' + decimal(line.amount_cents) + ' CAD'),
      '', 'Amount due: ' + decimal(job.amount_due_cents) + ' CAD',
      ...(job.due_date ? ['Due by ' + job.due_date] : []),
      ...(job.note ? ['', job.note] : []),
      '', 'Open TEST checkout at ' + alias + '/pay/' + token,
    ].join('\n');
    await sendBillingEmail(fetcher, bindings, 'rva-invoice-' + input.invoice_id, job.payer_email,
      'TEST · Your ReVitalized Academy invoice', content);
  } catch {
    await invoiceCommand('release_send', {...input, claim_id: job.claim_id});
    throw new PaymentError('invoice_email_unavailable', 503);
  }

  return invoiceCommand('sent', {...input, claim_id: job.claim_id});
}
