import {hash, newToken, PaymentError, tokenHash} from './payment-domain.mjs';
import {gateway, gatewayName, rejectGatewayOverrides, requireEnrollmentNmi} from './payment-gateway.mjs';
import {validNmiToken} from './nmi.mjs';
import {recordNmiOutcome} from './nmi-outcomes.mjs';
import {paymentEnvironment, paymentMode, paymentRpc, sandboxRecipient} from './payment-rpc.mjs';

const name = 'Monthly Coaching Membership';
const provinces = new Set(['AB','BC','MB','NB','NL','NS','NT','NU','ON','PE','SK','YT']);
const liveTerms = row => row?.provider_mode === 'live' && row.amount_cents === 9900 &&
  row.currency === 'CAD' && row.country === 'CA' && provinces.has(row.region);
const json = (body, status = 200) => Response.json(body, {
  status, headers: {'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex'},
});

export function coachingMembershipApp(env, {fetcher = fetch} = {}) {
  const {origin, url} = paymentEnvironment(env);
  const expectedMode = origin === 'https://revitalizedacademy.com' ? 'live' : 'sandbox';
  const rpc = paymentRpc(env, fetcher);
  const command = (action, data = {}) => rpc('coaching_membership_command', {
    p_action: action, p_data: {...data, provider_mode: expectedMode},
  });
  const outcomes = (action, data) => rpc('nmi_payment_command', {p_action: action, p_data: data});

  function requirePaymentRoute() {
    const mode = paymentMode(env);
    gatewayName(env);
    if (mode === 'live') {
      if (env.get('CONTEXT') !== 'production' || env.get('RVA_PAYMENT_GATEWAY') !== 'nmi') {
        throw new PaymentError('payments_unavailable', 503);
      }
      requireEnrollmentNmi(env, 'CAD');
    }
    return mode;
  }

  function authorization(request) {
    const auth = request.headers.get('authorization');
    if (!auth?.startsWith('Bearer ') || auth.length <= 7) throw new PaymentError('sign_in_required', 401);
    return auth;
  }

  async function verifiedPayer(request) {
    const auth = authorization(request);
    const key = env.get('RVA_PAYMENTS_SUPABASE_ANON_KEY');
    if (!key) throw new PaymentError('database_not_configured', 503);
    const result = await fetcher(url + '/auth/v1/user', {
      headers: {apikey: key, Authorization: auth}, signal: AbortSignal.timeout(10000),
    });
    if (!result.ok) throw new PaymentError('verified_sign_in_required', 403);
    const user = await result.json();
    if (!user.id || user.is_anonymous || !user.email_confirmed_at || typeof user.email !== 'string' ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.email)) {
      throw new PaymentError('verified_sign_in_required', 403);
    }
    return {actor_id: user.id, actor_email: user.email.toLowerCase()};
  }

  async function dispatchCharge(provider, claim, paymentToken, context) {
    const attempt = claim?.attempt;
    if (!attempt || attempt.provider_mode !== expectedMode || provider.mode !== expectedMode ||
        claim.tokenized !== Boolean(paymentToken)) {
      throw new PaymentError('payment_processing', 409);
    }
    // The same boundary protects card entry, a replacement card and the due worker.
    // Reject a changed claim without submitting it or retrying an uncertain attempt.
    if (expectedMode === 'live') {
      const cycle = attempt.membership_cycle;
      const matchingPayer = context && context.id === attempt.membership_id &&
        context.payer_email === claim.payer_email && context.region === claim.region;
      if (!liveTerms({...attempt, country: claim.country, region: claim.region}) ||
          !claim.payer_email || !attempt.membership_id || !Number.isSafeInteger(cycle) || cycle < 1 ||
          attempt.status !== 'processing' || attempt.original_attempt_id || attempt.provider_transaction_id ||
          attempt.payment_request_id || attempt.installment_id ||
          attempt.purpose !== (cycle === 1 ? 'membership_start' : 'membership_renewal') ||
          (claim.tokenized ? !matchingPayer : (cycle === 1 || !claim.vault_id || !claim.initial_transaction_id))) {
        throw new PaymentError('payment_processing', 409);
      }
    }
    return recordNmiOutcome(outcomes, attempt, () => {
      sandboxRecipient(env, claim.payer_email);
      return provider.sale({
        reference: attempt.reference,
        amountCents: attempt.amount_cents,
        currency: attempt.currency,
        description: name,
        email: claim.payer_email,
        billing: {country: claim.country, state: claim.region ?? undefined},
        ...(claim.tokenized ? {saveCard: true, paymentToken} : {
          vaultId: claim.vault_id, initialTransactionId: claim.initial_transaction_id,
        }),
      });
    });
  }

  return {
    async handle(request) {
      try {
        if (request.method !== 'POST' || request.headers.get('origin') !== origin) {
          throw new PaymentError('request_not_allowed', 403);
        }
        if (Number(request.headers.get('content-length') || 0) > 8192) {
          throw new PaymentError('request_too_large', 413);
        }
        const raw = await request.text();
        if (raw.length > 8192) throw new PaymentError('request_too_large', 413);
        let body;
        try { body = JSON.parse(raw); } catch { throw new PaymentError('invalid_request'); }
        if (!body || typeof body !== 'object' || Array.isArray(body)) throw new PaymentError('invalid_request');
        rejectGatewayOverrides(body);
        const action = new URL(request.url).pathname.split('/').at(-1);

        if (['staff-list', 'staff-create', 'staff-link', 'staff-cancel'].includes(action)) {
          const jwt = authorization(request).slice(7);
          const staffAction = action.slice(6);
          if (staffAction === 'create' || staffAction === 'link') requirePaymentRoute();
          const token = ['create', 'link'].includes(staffAction) ? newToken() : null;
          const result = await rpc('staff_coaching_membership', {
            p_action: staffAction,
            p_contact: body.contact_id,
            p_data: {provider_mode: expectedMode, membership_id: body.membership_id, token_hash: token ? hash(token) : null},
          }, jwt);
          if (token && expectedMode === 'live' && !liveTerms(result)) throw new PaymentError('plan_not_available', 409);
          return json(token ? {url: origin + '/pay/coaching/index.html#' + token, membership: result} : result);
        }
        if (!['status', 'cancel', 'checkout', 'charge'].includes(action)) throw new PaymentError('invalid_request');
        const input = {token_hash: tokenHash(body.token)};
        if (action === 'status') return json(await command('summary', input));
        if (action === 'cancel') return json(await command('cancel', {...input, ...await verifiedPayer(request)}));

        const mode = requirePaymentRoute();
        if (mode === 'live') {
          const allowed = ['token', 'country', 'region', 'consent', 'saved_method_consent'];
          if (action === 'charge') allowed.push('payment_token');
          if (Object.keys(body).some(key => !allowed.includes(key))) throw new PaymentError('invalid_request');
          if (body.consent !== true || body.saved_method_consent !== true) throw new PaymentError('consent_required');
          Object.assign(input, await verifiedPayer(request), {
            consent: true, saved_method_consent: true, country: body.country, region: body.region,
          });
        }
        const provider = gateway(env, fetcher);
        const context = await command('checkout', input);
        if (mode === 'live') {
          if (!liveTerms(context) || !context.id) throw new PaymentError('plan_not_available', 409);
          if (context.payer_email !== input.actor_email) throw new PaymentError('verified_sign_in_required', 403);
          if (context.country !== body.country) throw new PaymentError('coaching_market_unavailable');
          if (context.region !== body.region) throw new PaymentError('coaching_province_mismatch');
        }
        sandboxRecipient(env, context.payer_email);
        const cardForm = provider.cardForm(context.currency);
        if (action === 'checkout') return json({...cardForm, membership: contextForPayer(context)});

        if (!validNmiToken(body.payment_token)) throw new PaymentError('invalid_payment_method');
        const claim = await command('token_claim', {
          ...input, consent: body.consent === true, country: body.country, region: body.region,
        });
        await dispatchCharge(provider, claim, body.payment_token, context);
        return json(await command('summary', input));
      } catch (error) {
        return json({error: error instanceof PaymentError ? error.code : 'request_unavailable'},
          error instanceof PaymentError ? error.status : 503);
      }
    },

    async worker() {
      const mode = requirePaymentRoute();
      await outcomes('review_stale', {provider_mode: mode});
      const recipients = (env.get('RVA_PAYMENTS_SANDBOX_RECIPIENTS') || '').split(',')
        .map(value => value.trim().toLowerCase()).filter(Boolean);
      if (mode === 'sandbox' && (!recipients.length || recipients.some(value => value.includes('*')))) {
        return {processed: 0};
      }
      const provider = gateway(env, fetcher);
      const claim = await command('due_claim', {sandbox_recipients: mode === 'sandbox' ? recipients : []});
      if (!claim) return {processed: 0};
      const outcome = await dispatchCharge(provider, claim);
      return {processed: 1, outcome: outcome.status};
    },
  };
}

function contextForPayer({payer_email, ...summary}) {
  return summary;
}
