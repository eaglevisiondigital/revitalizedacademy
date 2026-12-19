import {hash, newToken, PaymentError} from '../functions/_shared/payment-domain.mjs';
import {requireEnrollmentNmi} from '../functions/_shared/payment-gateway.mjs';
import {paymentRpc, sandboxRecipients, verifiedPaymentActor} from '../functions/_shared/payment-rpc.mjs';
import {billingPreviewEnvironment, type NetlifyPreviewContext} from './_shared/environment.mts';
import {billingSandboxFetch} from './_shared/sandbox-transport.mts';

const uuid = (value: unknown) => typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
const reply = (body: object, status = 200) => Response.json(body, {status, headers: {
  'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex',
}});

// Issue a single private link for one of two approved TEST USD cases. The payer still
// uses the ordinary TEST checkout, consent, single-use token and signed events.
export default async function(request: Request, context: NetlifyPreviewContext) {
  try {
    const env = billingPreviewEnvironment(request, context, Netlify.env);
    const origin = env.get('RVA_PAYMENTS_ORIGIN');
    if (request.method !== 'POST' || request.headers.get('origin') !== origin) {
      throw new PaymentError('request_not_allowed', 403);
    }
    if (requireEnrollmentNmi(env, 'USD') !== 'sandbox') throw new PaymentError('payments_unavailable', 503);
    if (Number(request.headers.get('content-length')) > 1024) throw new PaymentError('request_too_large', 413);
    const raw = await request.text();
    if (raw.length > 1024) throw new PaymentError('request_too_large', 413);
    let data;
    try { data = JSON.parse(raw); } catch { throw new PaymentError('invalid_request'); }
    if (data?.mode !== 'sandbox' || !uuid(data.contact_id) || !uuid(data.nonce) ||
        !['refund', 'void'].includes(data.test_case) || Object.keys(data).length !== 4) throw new PaymentError('invalid_request');
    const fetcher = billingSandboxFetch(env.transport);
    const {actor_id} = await verifiedPaymentActor(env, request, fetcher, true);
    const token = newToken();
    const receipt = await paymentRpc(env, fetcher)('billing_test_usd_link', {p_data: {
      actor_id, contact_id: data.contact_id, nonce: data.nonce, token_hash: hash(token),
      test_case: data.test_case, provider_mode: 'sandbox', sandbox_recipients: sandboxRecipients(env),
    }});
    if (receipt?.provider_mode !== 'sandbox' || receipt?.currency !== 'USD' ||
        receipt.test_case !== data.test_case || receipt.amount_cents !== 8900) {
      throw new PaymentError('payments_unavailable', 503);
    }
    return reply({url: origin + '/pay/' + token, checkout: 'test', test_case: data.test_case, currency: 'USD', amount_cents: receipt.amount_cents});
  } catch (error) {
    return error instanceof PaymentError ? reply({error: error.code}, error.status) : reply({error: 'payments_unavailable'}, 503);
  }
}

export const config = {path: '/api/payments/staff-test-usd'};
