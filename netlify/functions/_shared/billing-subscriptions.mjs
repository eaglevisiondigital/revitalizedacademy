import {timingSafeEqual} from 'node:crypto';
import {PaymentError, hash, newToken, tokenHash} from './payment-domain.mjs';
import {rejectGatewayOverrides, requireEnrollmentNmi} from './payment-gateway.mjs';
import {nmiGateway, validNmiToken} from './nmi.mjs';
import {recordNmiOutcome} from './nmi-outcomes.mjs';
import {paymentEnvironment, paymentMode, paymentRpc, sandboxRecipient, sandboxRecipients, verifiedPaymentActor} from './payment-rpc.mjs';
import preview from '../../../config/nmi-billing-preview.json' with {type: 'json'};

const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const staffActions = new Set(['assign', 'link', 'pause', 'resume', 'cancel', 'retry', 'external', 'charge_due', 'refund']);
const staffChargeActions = new Set(['staff_charge_due', 'staff_retry']);
const publicActions = new Set(['summary', 'checkout', 'complete']);
const planChanges = new Set(['staff_change_plan', 'staff_cancel_change', 'change_summary', 'confirm_change']);
const validUuid = value => typeof value === 'string' && uuidPattern.test(value);
const approvedCycle = (cents, months) => (cents === 9900 && months === 1) || (cents === 26700 && months === 3);
const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T.+(?:Z|[+-]\d\d:\d\d)$/.test(value) &&
  Number.isFinite(Date.parse(value));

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

// This capability grants review of one proposed switch, never checkout, a
// charge, a new payment method, or a change to signed enrollment terms.
async function changePlan(action, body, req, env, fetcher, {origin, url, command}) {
  if (origin !== `https://deploy-preview-${preview.acceptance.review}--${preview.host}` ||
      url !== `https://${preview.projectRef}.supabase.co`) throw new PaymentError('request_not_allowed', 403);
  const exact = (...keys) => {
    if (Object.keys(body).length !== keys.length || keys.some(key => !Object.hasOwn(body, key))) {
      throw new PaymentError('invalid_request');
    }
  };
  const staff = action.startsWith('staff_');
  const proposing = action === 'staff_change_plan';
  let input, token;
  if (staff) {
    exact('subscription_id', proposing ? 'billing_plan_id' : 'change_id');
    if (!Object.values(body).every(validUuid)) throw new PaymentError('invalid_request');
    input = {...body, actor_id: await verifiedActor(req, env, url, fetcher)};
    if (proposing) {
      token = newToken();
      input.token_hash = hash(token);
    }
  } else {
    if (typeof body.token !== 'string') throw new PaymentError('link_unavailable', 404);
    input = {token_hash: tokenHash(body.token)};
    if (action === 'confirm_change') {
      exact('token', 'change_id', 'effective_at', 'consent_cents', 'consent_interval_months', 'recurring_consent');
      const {change_id, effective_at, consent_cents, consent_interval_months, recurring_consent} = body;
      if (!validUuid(change_id) || !validDate(effective_at) || recurring_consent !== true ||
          !approvedCycle(consent_cents, consent_interval_months)) throw new PaymentError('consent_required');
      // Possession of a staff-generated proposal is insufficient to authorize
      // reuse of a saved card. The RPC matches the verified payer to the member.
      const {actor_id, actor_email} = await verifiedPaymentActor(env, req, fetcher, true);
      if (!validUuid(actor_id) || typeof actor_email !== 'string' || !actor_email.trim()) {
        throw new PaymentError('verified_sign_in_required', 403);
      }
      const email = actor_email.trim().toLowerCase();
      sandboxRecipient(env, email);
      Object.assign(input, {change_id, effective_at, consent_cents, consent_interval_months, recurring_consent,
        actor_id, actor_email: email});
    } else exact('token');
  }
  const result = await command(action, input);
  const {change_id, status, amount_cents, interval_count, current_amount_cents, current_interval_count,
    effective_at, currency} = result || {};
  if (!validUuid(change_id) || (body.change_id && body.change_id !== change_id) ||
      !validDate(effective_at) || currency !== 'CAD' ||
      !approvedCycle(amount_cents, interval_count) || !approvedCycle(current_amount_cents, current_interval_count) ||
      amount_cents === current_amount_cents ||
      (proposing && status !== 'proposed') || (action === 'staff_cancel_change' && status !== 'cancelled') ||
      (action === 'change_summary' && !['proposed', 'scheduled'].includes(status)) ||
      (action === 'confirm_change' && (status !== 'scheduled' || amount_cents !== body.consent_cents ||
        interval_count !== body.consent_interval_months || effective_at !== body.effective_at))) {
    throw new PaymentError('billing_subscription_unavailable', 409);
  }
  // Expose exactly the terms needed for consent, even if the RPC grows.
  const change = {change_id, status, amount_cents, interval_count, currency, effective_at,
    current_amount_cents, current_interval_count};
  return json(staff ? {change, ...(token && {url: origin + '/pay/subscription/#change-' + token})} : change);
}

// The setup link can display terms, but cannot by itself authorize storage
// or payment on the protected TEST route. Check the payer again on complete.
async function prepareInitialCheckout(prepareCheckout, action, req, env, fetcher, command, input, body) {
  const {actor_id, actor_email} = await verifiedPaymentActor(env, req, fetcher, true);
  const email = typeof actor_email === 'string' ? actor_email.trim().toLowerCase() : '';
  if (!validUuid(actor_id) || !email) throw new PaymentError('verified_sign_in_required', 403);
  sandboxRecipient(env, email);
  const summary = await command('summary', input);
  if (summary?.status !== 'pending' || summary.can_pay !== true || summary.payment_in_progress ||
      summary.currency !== 'CAD' || !validUuid(summary.subscription_id) ||
      !Number.isSafeInteger(summary.amount_cents) || summary.amount_cents < 1 ||
      !Number.isSafeInteger(summary.interval_count) || summary.interval_count < 1) {
    throw new PaymentError('billing_subscription_unavailable', 409);
  }
  if (action === 'complete' && (body.consent_cents !== summary.amount_cents ||
      body.consent_interval_months !== summary.interval_count)) throw new PaymentError('consent_required');
  const context = await command('checkout', input);
  if (context?.payer_email !== email) throw new PaymentError('verified_sign_in_required', 403);
  const actor = {actor_id, actor_email: email};
  const provider = await prepareCheckout({action, actor, summary, context, body});
  if (!provider || typeof provider.sale !== 'function') throw new PaymentError('payments_unavailable', 503);
  return {provider, email, summary};
}

// Only display fields may leave the protected route, even if the RPC grows.
function setupTerms({status, billing_plan_name, amount_cents, currency, interval_count, next_charge_at,
  started_at, failure_category, payment_in_progress, can_pay}) {
  return {status, billing_plan_name, amount_cents, currency, interval_count, next_charge_at,
    started_at, failure_category, payment_in_progress, can_pay};
}

async function bill(claim, env, outcome, {fetcher, paymentToken, initial}) {
  const {attempt} = claim;
  if (attempt.provider_mode !== 'sandbox' || attempt.currency !== 'CAD') {
    throw new PaymentError('provider_response_uncertain', 503);
  }
  sandboxRecipient(env, claim.payer_email);
  const provider = initial ? initial.provider : nmiGateway(env, fetcher);
  const result = await recordNmiOutcome(outcome, attempt, () => {
    // Reject a changed claim before the gateway call and record it for review.
    if (initial && (!paymentToken || claim.payer_email !== initial.email ||
        attempt.purpose !== 'membership_start' || claim.vault_id || claim.initial_transaction_id ||
        attempt.billing_subscription_id !== initial.summary.subscription_id ||
        attempt.amount_cents !== initial.summary.amount_cents)) {
      throw new PaymentError('provider_response_uncertain', 503);
    }
    return provider.sale({
      reference: attempt.reference,
      amountCents: attempt.amount_cents,
      currency: 'CAD',
      description: claim.description,
      email: claim.payer_email,
      billing: {country: 'CA', state: claim.region},
      ...(paymentToken
        ? {paymentToken, saveCard: true}
        : {vaultId: claim.vault_id, initialTransactionId: claim.initial_transaction_id}),
    });
  });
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

export async function runBillingSubscriptionCharge(env, {fetcher = fetch, collectRenewal} = {}) {
  const {command, outcome, origin} = billingEnvironment(env, fetcher);
  if (origin === `https://deploy-preview-${preview.acceptance.review}--${preview.host}`) {
    if (typeof collectRenewal !== 'function') throw new PaymentError('request_not_allowed', 403);
    // Never run the unscoped stale sweep or the older shared vault transport on #350.
    return collectRenewal({action: 'due_claim', input: {}, outcome, fetcher});
  }
  if (collectRenewal !== undefined) throw new PaymentError('request_not_allowed', 403);
  requireEnrollmentNmi(env, 'CAD');
  await command('review_stale');
  const claim = await command('due_claim');
  if (!claim) return {processed: 0};
  const status = await bill(claim, env, outcome, {fetcher});
  return {processed: 1, status};
}

export async function handleBillingSubscriptions(req, env, {fetcher = fetch, prepareCheckout, collectRenewal} = {}) {
  try {
    const {origin, url, command, outcome} = billingEnvironment(env, fetcher);
    const requestUrl = new URL(req.url);
    if (req.method !== 'POST' || requestUrl.origin !== origin) throw new PaymentError('request_not_allowed', 403);
    const action = requestUrl.pathname.split('/').at(-1).replaceAll('-', '_');
    const acceptance = origin === `https://deploy-preview-${preview.acceptance.review}--${preview.host}`;
    const stored = action === 'run_due' || staffChargeActions.has(action);
    if ((prepareCheckout !== undefined && (typeof prepareCheckout !== 'function' ||
        !acceptance || url !== `https://${preview.projectRef}.supabase.co`)) ||
        (collectRenewal !== undefined && (!prepareCheckout || typeof collectRenewal !== 'function')) ||
        (acceptance && stored && (!collectRenewal || requestUrl.search))) {
      throw new PaymentError('request_not_allowed', 403);
    }
    if (action === 'run_due') {
      const secret = env.get('RVA_BILLING_PREVIEW_WORKER_TOKEN');
      const credential = req.headers.get('authorization') ?? '';
      if (!secret || secret.length < 32 || credential.length > 512 || !timingSafeEqual(
        Buffer.from(hash('Bearer ' + secret), 'hex'), Buffer.from(hash(credential), 'hex'),
      )) throw new PaymentError('request_not_allowed', 403);
      // The isolated scheduler serializes an empty POST as {}. No caller
      // may supply any charge coordinates, even with the worker secret.
      if (collectRenewal && req.body !== null) {
        const length = Number(req.headers.get('content-length'));
        if (!Number.isInteger(length) || length < 0 || length > 32) throw new PaymentError('invalid_request');
        const raw = await req.text();
        if (raw.length > 32 || !/^\s*(?:\{\s*\})?\s*$/.test(raw)) throw new PaymentError('invalid_request');
      }
      return json(await runBillingSubscriptionCharge(env, {fetcher, collectRenewal}));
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
    if (planChanges.has(action)) return await changePlan(action, body, req, env, fetcher, {origin, url, command});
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
      if (action === 'staff_charge_due' && ('expected_change_id' in body || 'expected_amount_cents' in body)) {
        const {expected_change_id, expected_amount_cents} = body;
        if (!validUuid(expected_change_id) || ![9900, 26700].includes(expected_amount_cents)) {
          throw new PaymentError('invalid_request');
        }
        Object.assign(input, {expected_change_id, expected_amount_cents});
      }
      if (action === 'staff_external') {
        const {amount_cents, received_at, method_note} = body;
        if (!Number.isSafeInteger(amount_cents) || amount_cents < 1 || amount_cents > 2147483647 ||
            typeof received_at !== 'string' || !Number.isFinite(Date.parse(received_at)) ||
            typeof method_note !== 'string' || method_note.trim().length < 2 || method_note.trim().length > 240) {
          throw new PaymentError('billing_external_amount_invalid');
        }
        Object.assign(input, {amount_cents, received_at, method_note: method_note.trim()});
      }
      if (charges && collectRenewal) {
        if (Object.keys(body).some(key => key === 'actor_id' || !Object.hasOwn(input, key))) {
          throw new PaymentError('invalid_request');
        }
        return json(await collectRenewal({action, input, outcome, fetcher}));
      }
      const result = await command(action, input);
      if (charges) {
        return json({status: await bill(result, env, outcome, {fetcher})});
      }
      return json({subscription: result, ...(token && {url: origin + '/pay/subscription/#' + token})});
    }
    if (!publicActions.has(action)) throw new PaymentError('invalid_request');
    const input = {token_hash: tokenHash(body.token)};
    const summary = async () => {
      const data = await command('summary', input);
      return prepareCheckout ? setupTerms(data) : data;
    };
    if (action === 'summary') return json(await summary());
    requireEnrollmentNmi(env, 'CAD');
    if (action === 'complete') {
      if (!validNmiToken(body.payment_token)) throw new PaymentError('invalid_payment_method');
      if (body.recurring_consent !== true || !Number.isInteger(body.consent_cents) ||
          !Number.isInteger(body.consent_interval_months)) throw new PaymentError('consent_required');
    }
    const initial = prepareCheckout
      ? await prepareInitialCheckout(prepareCheckout, action, req, env, fetcher, command, input, body)
      : null;
    if (action === 'checkout') {
      if (initial) {
        const {gateway, mode, tokenizationKey, testCaptureReady} = initial.provider.cardForm('CAD');
        if (gateway !== 'nmi' || mode !== 'sandbox' || typeof tokenizationKey !== 'string' ||
            !tokenizationKey || testCaptureReady !== true) {
          throw new PaymentError('payments_unavailable', 503);
        }
        return json({gateway, mode, tokenizationKey, testCaptureReady});
      }
      const context = await command('checkout', input);
      sandboxRecipient(env, context.payer_email);
      return json(nmiGateway(env, fetcher).cardForm('CAD'));
    }

    const claim = await command('token_claim', {...input, recurring_consent: true,
      consent_cents: body.consent_cents, consent_interval_months: body.consent_interval_months});
    const status = await bill(claim, env, outcome, {fetcher, paymentToken: body.payment_token, initial});
    return json({...await summary(), payment_outcome: status});
  } catch (error) {
    return json({error: error instanceof PaymentError ? error.code : 'payments_unavailable'},
      error instanceof PaymentError ? error.status : 503);
  }
}
