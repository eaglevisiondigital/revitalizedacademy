import {createHmac} from 'node:crypto';
import {PaymentError, tokenHash} from './payment-domain.mjs';
import {sendBillingEmail} from './billing-mail.mjs';
import {checkCadInvoiceTerms, foundationsMode} from './production-billing.mjs';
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
  const mode = foundationsMode(env);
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

const signingFields = new Set(['kind', 'contact_id', 'activation_id', 'nonce', 'fx_rate', 'fx_date', 'fx_source']);
const signingCents = 1_000_000;
const torontoDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Toronto', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function requireIntensiveNmi(env, currency) {
  if (currency !== 'CAD' || env.get('RVA_PAYMENT_GATEWAY') !== 'nmi') {
    throw new PaymentError('provider_not_configured', 503);
  }
  return requireEnrollmentNmi(env, 'CAD');
}

// Both checkout RPC replies carry the signed obligation and the day of the
// quote. Recheck before submission even if the claim crosses Toronto midnight.
export function checkIntensiveQuote(quote) {
  if (quote.fx_date !== torontoDate.format(new Date())) throw new PaymentError('invoice_fx_expired', 409);
  const cad = quote.obligation_currency === 'CAD';
  if (quote.obligation_cents !== signingCents || (!cad && quote.obligation_currency !== 'USD') ||
      quote.payer_country !== (cad ? 'CA' : 'US') || (cad && quote.fx_rate !== 1) ||
      !Number.isSafeInteger(quote.amount_cents) || quote.amount_cents <= 0 || quote.amount_cents > 2_000_000_000 ||
      quote.fx_rate !== quote.amount_cents / signingCents) {
    throw new PaymentError('invoice_review_required', 409);
  }
}

async function intensiveDraft(body, env, origin, identity, rpc) {
  const contact = uuid(body.contact_id);
  const activation = uuid(body.activation_id);
  const nonce = uuid(body.nonce);
  const source = typeof body.fx_source === 'string' ? body.fx_source.trim() : '';
  const rateParts = typeof body.fx_rate === 'string' && /^(0|[1-9]\d{0,3})(?:\.(\d{1,6}))?$/.exec(body.fx_rate);
  if (body.kind !== 'intensive_signing' || Object.keys(body).some(key => !signingFields.has(key)) ||
      !rateParts || !source || source.length > 160 || /[\u0000-\u001f\u007f]/.test(source) ||
      typeof body.fx_date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.fx_date)) {
    throw new PaymentError('invalid_invoice');
  }
  if (body.fx_date !== torontoDate.format(new Date())) throw new PaymentError('invoice_fx_expired', 409);
  // The signing payment is exactly one million cents, so each millionth of
  // the confirmed exchange rate adds exactly one CAD cent.
  const expected = Number(rateParts[1]) * signingCents + Number((rateParts[2] || '').padEnd(6, '0'));
  if (expected <= 0 || expected > 2_000_000_000) throw new PaymentError('invalid_invoice');
  const rate = Number(body.fx_rate);
  const mode = requireIntensiveNmi(env, 'CAD');
  const state = await rpc('production_client_enrollment_state', {p_contact_id: contact}, identity.jwt);
  if (state?.activation_id !== activation || state.program_code !== 'total-wellness-12' ||
      state.agreement_mapping_ready !== true || state.agreement_status !== 'signed' ||
      state.payment_satisfied || state.payment_status !== 'pending' || state.external_payment || state.supersession ||
      ['inactive', 'suspended'].includes(state.member_access) ||
      state.billing_choice !== 'one_time' || state.amount_cents !== 3_000_000 ||
      !(state.enrollment_plan?.catalog_only === true || (state.plan_code && state.billing_cadence === 'annual')) ||
      !((state.currency === 'USD' && state.market_code === 'US') ||
        (state.currency === 'CAD' && state.market_code === 'CA'))) {
    throw new PaymentError('plan_not_available', 409);
  }
  if (state.currency === 'CAD' && rate !== 1) throw new PaymentError('invalid_invoice');

  // The locked database procedure resolves the signed obligation and total.
  // The calculation above only verifies the returned snapshot.
  const draft = await rpc('staff_create_intensive_invoice', {
    p_contact: contact, p_activation: activation, p_actor: identity.actor_id,
    p_nonce: nonce, p_token_hash: tokenHash(invoiceToken(env, origin, nonce)), p_mode: mode,
    p_fx_rate: rate, p_fx_date: body.fx_date, p_fx_source: source,
  });
  if (draft?.id !== nonce || draft.activation_id !== activation || draft.status !== 'draft' ||
      draft.currency !== 'CAD' || draft.merchant_route !== 'CA_NMI' || draft.provider_mode !== mode ||
      draft.obligation_currency !== state.currency || draft.obligation_cents !== signingCents ||
      draft.total_cents !== expected || draft.fx_rate !== rate ||
      draft.fx_date !== body.fx_date || draft.fx_source !== source) {
    throw new PaymentError('invoice_review_required', 409);
  }
  return {
    id: draft.id, activation_id: activation, status: draft.status, currency: draft.currency,
    total_cents: draft.total_cents, obligation_currency: draft.obligation_currency,
    obligation_cents: draft.obligation_cents, fx_rate: rate, fx_date: draft.fx_date, fx_source: source,
  };
}

export async function handleInvoiceAction(action, body, {
  env, fetcher, origin, sandboxRecipient, identity, invoiceCommand, rpc,
}) {
  const actor = {actor_id: identity.actor_id};
  if (action === 'staff-invoice-list') return invoiceCommand('list', {...actor, contact_id: uuid(body.contact_id)});
  if (action === 'staff-invoice-create') {
    if (Object.hasOwn(body, 'kind') || Object.keys(body).some(key => key.startsWith('fx_'))) {
      return intensiveDraft(body, env, origin, identity, rpc);
    }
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
  const mode = delivery.intensive_signing === true
    ? requireIntensiveNmi(env, delivery.currency) : paymentMode(env);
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

  let receipt;
  try {
    if (job.payer_email !== delivery.payer_email || job.currency !== delivery.currency ||
        (delivery.intensive_signing === true && !job.signing_quote)) {
      throw new PaymentError('invoice_email_unavailable', 503);
    }
    sandboxRecipient(job.payer_email);
    receipt = await sendBillingEmail(fetcher, {key, from}, 'rva-invoice-' + input.invoice_id, job.payer_email, {
      mode, kind: 'invoice', currency: job.currency, cents: job.total_cents, checkout: origin + '/pay/' + token,
      signingQuote: delivery.intensive_signing === true ? job.signing_quote : undefined,
    });
  } catch {
    await invoiceCommand('release_send', {...input, claim_id: job.claim_id});
    throw new PaymentError('invoice_email_unavailable', 503);
  }

  return invoiceCommand('sent', {...input, claim_id: job.claim_id,
    ...(delivery.intensive_signing === true ? {mail_message_id: receipt} : {})});
}
