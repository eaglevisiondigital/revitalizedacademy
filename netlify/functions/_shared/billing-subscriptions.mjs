import {timingSafeEqual} from 'node:crypto';
import {PaymentError, hash, newToken, tokenHash} from './payment-domain.mjs';
import {rejectGatewayOverrides, requireEnrollmentNmi} from './payment-gateway.mjs';
import {nmiGateway, validNmiToken} from './nmi.mjs';
import {recordNmiOutcome} from './nmi-outcomes.mjs';
import {paymentEnvironment, paymentMode, paymentRpc, sandboxRecipient, sandboxRecipients} from './payment-rpc.mjs';

const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const staffActions = new Set(['assign', 'link', 'pause', 'resume', 'cancel', 'retry', 'external', 'charge_due', 'refund']);
const staffChargeActions = new Set(['staff_charge_due', 'staff_retry']);
const publicActions = new Set(['summary', 'checkout', 'complete']);
const validUuid = value => typeof value === 'string' && uuidPattern.test(value);

function billingEnvironment(env, fetcher) {
  const {origin, url} = paymentEnvironment(env);
  if (env.get('CONTEXT') !== 'deploy-preview' || env.get('RVA_PAYMENT_GATEWAY') !== 'nmi' ||
      paymentMode(env) !== 'sandbox') {
    throw new PaymentError('payments_unavailable', 503);
  }
  const recipients = sandboxRecipients(env);
  if (!recipients.length) throw new PaymentError('payments_unavailable', 503);

  const rpc = paymentRpc(env, fetcher);
  const command = (action, data = {}) => rpc('nmi_billing_subscription_command', {
    p_action: action,
    p_data: {...data, provider_mode: 'sandbox', sandbox_recipients: recipients},
  });
  const outcome = (action, data) => rpc('nmi_payment_command', {p_action: action, p_data: data});
  return {origin, url, command, outcome};
}

async function verifiedActor(req, env, url, fetcher) {
  const authorization = req.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) throw new PaymentError('sign_in_required', 401);
  const key = env.get('RVA_PAYMENTS_SUPABASE_ANON_KEY');
  if (!key) throw new PaymentError('database_not_configured', 503);
  const res = await fetcher(url + '/auth/v1/user', {
    headers: {apikey: key, authorization}, signal: AbortSignal.timeout(10000), redirect: 'error',
  });
  if (!res.ok) throw new PaymentError('invalid_session', 401);
  const user = await res.json();
  if (!validUuid(user.id) || !user.email_confirmed_at) {
    throw new PaymentError('verified_sign_in_required', 403);
  }
  return user.id;
}

function json(data, status = 200) {
  return Response.json(data, {status, headers: {
    'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex',
  }});
}

async function bill(claim, env, outcome, {fetcher, paymentToken}) {
  const {attempt} = claim;
  if (attempt.provider_mode !== 'sandbox' || attempt.currency !== 'CAD') {
    throw new PaymentError('provider_response_uncertain', 503);
  }
  sandboxRecipient(env, claim.payer_email);
  const provider = nmiGateway(env, fetcher);
  const result = await recordNmiOutcome(outcome, attempt, () => provider.sale({
    reference: attempt.reference,
    amountCents: attempt.amount_cents,
    currency: 'CAD',
    description: claim.description,
    email: claim.payer_email,
    billing: {country: 'CA', state: claim.region},
    ...(paymentToken
      ? {paymentToken, saveCard: true}
      : {vaultId: claim.vault_id, initialTransactionId: claim.initial_transaction_id}),
  }));
  return result.status;
}

async function refundSubscription(body, identity, env, fetcher, {command, outcome}) {
  const {contact_id, subscription_id, attempt_id} = body;
  if (!validUuid(contact_id) || !validUuid(attempt_id)) throw new PaymentError('invalid_request');
  const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
  const length = [...reason].length;
  if (length < 3 || length > 240 || /\p{Cc}/u.test(reason)) throw new PaymentError('invalid_reversal_reason');

  const input = {actor_id: identity, contact_id, subscription_id, attempt_id, reason};
  const context = await command('staff_refund_context', input);
  sandboxRecipient(env, context.payer_email);
  const provider = nmiGateway(env, fetcher);
  provider.assertReversalAvailable();
  const attempt = await command('staff_refund_claim', input);
  if (attempt.provider_mode !== 'sandbox' || attempt.currency !== 'CAD') {
    throw new PaymentError('provider_response_uncertain', 503);
  }
  const result = await recordNmiOutcome(outcome, attempt, () => provider.refund({
    reference: attempt.reference,
    transactionId: attempt.original_transaction_id,
    amountCents: attempt.amount_cents,
    currency: attempt.currency,
  }));
  return {status: result.status, reason_category: result.status === 'failed' ? result.reversal_reason_category || 'declined' : null};
}

export async function runBillingSubscriptionCharge(env, {fetcher = fetch} = {}) {
  const {command, outcome} = billingEnvironment(env, fetcher);
  requireEnrollmentNmi(env, 'CAD');
  await command('review_stale');
  const claim = await command('due_claim');
  if (!claim) return {processed: 0};
  const status = await bill(claim, env, outcome, {fetcher});
  return {processed: 1, status};
}

export async function handleBillingSubscriptions(req, env, {fetcher = fetch} = {}) {
  try {
    const {origin, url, command, outcome} = billingEnvironment(env, fetcher);
    const requestUrl = new URL(req.url);
    if (req.method !== 'POST' || requestUrl.origin !== origin) throw new PaymentError('request_not_allowed', 403);
    const action = requestUrl.pathname.split('/').at(-1).replaceAll('-', '_');
    if (action === 'run_due') {
      const secret = env.get('RVA_BILLING_PREVIEW_WORKER_TOKEN');
      const credential = req.headers.get('authorization') ?? '';
      if (!secret || secret.length < 32 || credential.length > 512 || !timingSafeEqual(
        Buffer.from(hash('Bearer ' + secret), 'hex'), Buffer.from(hash(credential), 'hex'),
      )) throw new PaymentError('request_not_allowed', 403);
      return json(await runBillingSubscriptionCharge(env, {fetcher}));
    }
    if (req.headers.get('origin') !== origin) throw new PaymentError('request_not_allowed', 403);
    if (Number(req.headers.get('content-length') || 0) > 4096) {
      throw new PaymentError('request_too_large', 413);
    }
    const raw = await req.text();
    if (raw.length > 4096) throw new PaymentError('request_too_large', 413);
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      throw new PaymentError('invalid_request');
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new PaymentError('invalid_request');

    rejectGatewayOverrides(body);
    if (action.startsWith('staff_') && staffActions.has(action.slice(6))) {
      const charges = staffChargeActions.has(action);
      if (charges || action === 'staff_refund') requireEnrollmentNmi(env, 'CAD');
      const actor = await verifiedActor(req, env, url, fetcher);
      const {membership_id, billing_plan_id, subscription_id} = body;
      const assign = action === 'staff_assign';
      if (assign ? !validUuid(membership_id) || !validUuid(billing_plan_id) : !validUuid(subscription_id)) {
        throw new PaymentError('invalid_request');
      }
      if (action === 'staff_refund') return json(await refundSubscription(body, actor, env, fetcher, {command, outcome}));

      const token = assign || action === 'staff_link' ? newToken() : null;
      const input = {actor_id: actor, ...(assign ? {membership_id, billing_plan_id} : {subscription_id})};
      if (token) input.token_hash = hash(token);
      if (action === 'staff_external') {
        const {amount_cents, received_at, method_note} = body;
        if (!Number.isSafeInteger(amount_cents) || amount_cents < 1 || amount_cents > 2147483647 ||
            typeof received_at !== 'string' || !Number.isFinite(Date.parse(received_at)) ||
            typeof method_note !== 'string' || method_note.trim().length < 2 || method_note.trim().length > 240) {
          throw new PaymentError('billing_external_amount_invalid');
        }
        Object.assign(input, {amount_cents, received_at, method_note: method_note.trim()});
      }
      const result = await command(action, input);
      if (charges) {
        return json({status: await bill(result, env, outcome, {fetcher})});
      }
      return json({subscription: result, ...(token && {url: origin + '/pay/subscription/#' + token})});
    }
    if (!publicActions.has(action)) throw new PaymentError('invalid_request');
    const input = {token_hash: tokenHash(body.token)};
    if (action === 'summary') return json(await command('summary', input));
    requireEnrollmentNmi(env, 'CAD');
    if (action === 'checkout') {
      const context = await command('checkout', input);
      sandboxRecipient(env, context.payer_email);
      return json(nmiGateway(env, fetcher).cardForm('CAD'));
    }

    if (!validNmiToken(body.payment_token)) throw new PaymentError('invalid_payment_method');
    if (body.recurring_consent !== true || !Number.isInteger(body.consent_cents) ||
        !Number.isInteger(body.consent_interval_months)) throw new PaymentError('consent_required');
    const claim = await command('token_claim', {...input, recurring_consent: true,
      consent_cents: body.consent_cents, consent_interval_months: body.consent_interval_months});
    const status = await bill(claim, env, outcome, {fetcher, paymentToken: body.payment_token});
    return json({...await command('summary', input), payment_outcome: status});
  } catch (error) {
    return json({error: error instanceof PaymentError ? error.code : 'payments_unavailable'},
      error instanceof PaymentError ? error.status : 503);
  }
}
