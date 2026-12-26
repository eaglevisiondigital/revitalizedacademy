import {createHmac} from 'node:crypto';
import {PaymentError, tokenHash} from './payment-domain.mjs';
import {sendBillingEmail} from './billing-mail.mjs';
import {checkCadInvoiceTerms} from './production-billing.mjs';
import {gateway, requireEnrollmentNmi} from './payment-gateway.mjs';
import {paymentMode} from './payment-rpc.mjs';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function uuid(value) {
  if (typeof value !== 'string' || !uuidPattern.test(value)) throw new PaymentError('invalid_invoice');
  return value.toLowerCase();
}

// The enrollment RPC uses the nonce as the invoice ID. Creation and
// subsequent delivery must derive the same link without storing its secret.
function invoiceToken(env, origin, invoiceId) {
  const signingKey = env.get('RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY');
  if (!signingKey) throw new PaymentError('database_not_configured', 503);
  return createHmac('sha256', signingKey)
    .update('rva-payment-invoice-link-v1\0' + origin + '\0' + invoiceId)
    .digest('base64url');
}

async function enrollmentDraft(body, env, origin, identity, rpc) {
  // A reviewed plan code is a stale-dialog guard, never a price source.
  if (typeof body.plan_code !== 'string' ||
      Object.keys(body).some(k => !['contact_id', 'activation_id', 'nonce', 'plan_code'].includes(k))) {
    throw new PaymentError('invalid_invoice');
  }
  const contact = uuid(body.contact_id);
  const activation = uuid(body.activation_id);
  const nonce = uuid(body.nonce);
  if (env.get('RVA_PAYMENT_GATEWAY') !== 'nmi') throw new PaymentError('provider_not_configured', 503);
  const mode = requireEnrollmentNmi(env, 'CAD');
  const state = await rpc('production_client_enrollment_state', {p_contact_id: contact}, identity.jwt);
  if (state?.activation_id !== activation || state.plan_code !== body.plan_code ||
      state.currency !== 'CAD' || state.market_code !== 'CA' || state.program_code !== 'holistic-foundations' ||
      state.agreement_mapping_ready !== true || state.agreement_status !== 'signed' ||
      state.external_payment || state.supersession || state.payment_satisfied || state.payment_status !== 'pending' ||
      state.enrollment_plan?.catalog_only || ['inactive', 'suspended'].includes(state.member_access)) {
    throw new PaymentError('plan_not_available', 409);
  }
  checkCadInvoiceTerms(state);
  // This procedure rechecks staff scope, locks the activation, resolves terms
  // and creates the request and draft together. Never fall back to one-time.
  const draft = await rpc('staff_create_cad_enrollment_invoice', {
    p_contact: contact, p_activation: activation, p_actor: identity.actor_id,
    p_nonce: nonce, p_token_hash: tokenHash(invoiceToken(env, origin, nonce)), p_mode: mode,
  });
  if (draft?.id !== nonce || draft.activation_id !== activation || draft.status !== 'draft' ||
      draft.currency !== 'CAD' || draft.total_cents !== state.amount_cents ||
      draft.merchant_route !== 'CA_NMI' || draft.provider_mode !== mode) {
    throw new PaymentError('invoice_review_required', 409);
  }
  return {id: draft.id, currency: draft.currency, total_cents: draft.total_cents, status: draft.status};
}

export async function handleInvoiceAction(action, body, {
  env, fetcher, origin, sandboxRecipient, identity, invoiceCommand, rpc,
}) {
  const actor = {actor_id: identity.actor_id};
  if (action === 'staff-invoice-list') return invoiceCommand('list', {...actor, contact_id: uuid(body.contact_id)});
  if (action === 'staff-invoice-create') {
    if (Object.hasOwn(body, 'activation_id') || Object.hasOwn(body, 'plan_code')) {
      return enrollmentDraft(body, env, origin, identity, rpc);
    }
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

  const delivery = await invoiceCommand('delivery_context', input);
  if (delivery.invoice) return delivery.invoice;
  // An unsent invoice has no route yet. Never reroute an already-issued link.
  if (delivery.gateway != null && delivery.gateway !== 'nmi') {
    throw new PaymentError('invoice_market_unavailable');
  }
  const mode = paymentMode(env);
  sandboxRecipient(delivery.payer_email);
  gateway(env, fetcher).cardForm(delivery.currency);
  const key = env.get('RESEND_API_KEY');
  const from = env.get('REVITALIZED_EMAIL_FROM');
  if (!key || !from) throw new PaymentError('invoice_email_unavailable', 503);
  const token = invoiceToken(env, origin, input.invoice_id);
  const job = await invoiceCommand('claim_send', {
    ...input, gateway: 'nmi', provider_mode: mode,
    token_hash: tokenHash(token), payer_email: delivery.payer_email,
  });
  if (job.invoice) return job.invoice;

  try {
    if (job.payer_email !== delivery.payer_email || job.currency !== delivery.currency) {
      throw new PaymentError('invoice_email_unavailable', 503);
    }
    sandboxRecipient(job.payer_email);
    await sendBillingEmail(fetcher, {key, from}, 'rva-invoice-' + input.invoice_id, job.payer_email, {
      mode, kind: 'invoice', currency: job.currency, cents: job.total_cents, checkout: origin + '/pay/' + token,
    });
  } catch {
    await invoiceCommand('release_send', {...input, claim_id: job.claim_id});
    throw new PaymentError('invoice_email_unavailable', 503);
  }

  return invoiceCommand('sent', {...input, claim_id: job.claim_id});
}
