import {PaymentError, cents} from '../functions/_shared/payment-domain.mjs';
import {requireEnrollmentNmi} from '../functions/_shared/payment-gateway.mjs';
import {paymentRpc, sandboxRecipients, verifiedPaymentActor} from '../functions/_shared/payment-rpc.mjs';
import {nmiRequiresReview, validNmiToken} from '../functions/_shared/nmi.mjs';
import {billingPreviewEnvironment, type NetlifyPreviewContext} from './_shared/environment.mts';
import {billingSandboxFetch, queryCondition} from './_shared/sandbox-transport.mts';
import scope from '../../config/nmi-billing-preview.json' with {type: 'json'};

const acceptanceAlias = `https://deploy-preview-${scope.acceptance.review}--${scope.host}`;
const uuid = (id: unknown): id is string => typeof id === 'string' &&
  /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id);
const validTransaction = (id: unknown): id is string =>
  typeof id === 'string' && /^\d{1,40}$/.test(id) && /[1-9]/.test(id);
const response = (data: object, status = 200) => Response.json(data, {status, headers: {
  'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex',
}});

type Env = ReturnType<typeof billingPreviewEnvironment>;

// Authorization tests share no sale, vault, subscription or receipt code path.
// A placement never issues a capture. A void is tied to a fresh held order.
async function submit(env: Env, fetcher: typeof fetch, holdId: string, token?: string, original?: string) {
  const operation = original ? 'void' : 'auth';
  const review = {status: original ? 'release_review' : 'hold_review', transaction_id: original ?? null};
  const order = 'rva_hold_' + holdId;
  async function post(path: 'query' | 'transact', fields: Record<string, string>) {
    const reply = await fetcher('https://sandbox.nmi.com/api/' + path + '.php', {
      method: 'POST',
      headers: {'Content-Type': 'application/x-www-form-urlencoded'},
      body: new URLSearchParams({security_key: env.get('RVA_NMI_SANDBOX_API_KEY')!, ...fields}),
      signal: AbortSignal.timeout(6000),
    });
    if (!reply.ok) throw Error('Sandbox unavailable');
    return reply.text();
  }
  async function verify(transactionId: string, releasing: boolean) {
    const xml = await post('query', {transaction_id: transactionId});
    return queryCondition(xml, {operation: releasing ? 'release' : 'auth',
      processorId: env.get('DEPLOY_PRIME_URL') === acceptanceAlias ? scope.acceptance.cadProcessor : undefined,
      transactionId, order, original: original ?? null, amount: '1.00'});
  }
  try {
    // A successful local claim is necessary, but not sufficient, to void.
    if (original && !await verify(original, false)) return review;
    const body: Record<string, string> = original
      ? {type: operation, transactionid: original}
      : {type: operation, payment: 'creditcard', payment_token: token!, orderid: order, amount: '1.00',
        currency: 'CAD', processor_id: env.get('RVA_NMI_SANDBOX_CAD_PROCESSOR_ID')!};
    const result = new URLSearchParams(await post('transact', body));
    const id = result.get('transactionid');
    const code = result.get('response_code');
    if ([...result.keys()].some(key => result.getAll(key).length !== 1) ||
        result.get('type') !== operation || (result.has('currency') && result.get('currency') !== 'CAD') ||
        (result.has('amount') && cents(result.get('amount')) !== 100) ||
        (result.has('orderid') && result.get('orderid') !== order) ||
        (result.has('partial_payment_balance') && !/^0(?:\.0+)?$/.test(result.get('partial_payment_balance')!))) return review;
    if (!original && result.get('response') === '2' && /^2\d\d$/.test(code ?? '') &&
        !nmiRequiresReview(code, result.get('responsetext'))) return {status: 'declined', transaction_id: null};
    if (result.get('response') !== '1' || code !== '100' || !validTransaction(id) || (original && original !== id)) return review;
    review.transaction_id = id;
    if (!await verify(id, Boolean(original))) return review;
    return {status: original ? 'released' : 'held', transaction_id: id};
  } catch {
    // An approval may have reached the processor. Never resend on uncertainty.
    return review;
  }
}

export default async function(request: Request, context: NetlifyPreviewContext) {
  try {
    const env = billingPreviewEnvironment(request, context, Netlify.env);
    if (request.method !== 'POST' || request.headers.get('origin') !== env.get('RVA_PAYMENTS_ORIGIN')) {
      throw new PaymentError('request_not_allowed', 403);
    }
    if (requireEnrollmentNmi(env, 'CAD') !== 'sandbox' ||
        env.get('RVA_NMI_SANDBOX_MERCHANT_ID') !== '1376550') throw new PaymentError('payments_unavailable', 503);
    // The immutable deployment can inherit a different shared selector.
    // Never claim a #350 hold on a route other than the reviewed CAD route.
    if (env.get('DEPLOY_PRIME_URL') === acceptanceAlias &&
        env.get('RVA_NMI_SANDBOX_CAD_PROCESSOR_ID') !== scope.acceptance.cadProcessor) {
      throw new PaymentError('payments_unavailable', 503);
    }
    if (Number(request.headers.get('content-length')) > 4096) throw new PaymentError('request_too_large', 413);
    const raw = await request.text();
    if (raw.length > 4096) throw new PaymentError('request_too_large', 413);
    let body;
    try { body = JSON.parse(raw); } catch { throw new PaymentError('invalid_request'); }
    const {action, contact_id, mode, nonce, payment_token, hold_id} = body ?? {};
    const fields = ['action', 'contact_id', 'mode'];
    if (action === 'place') fields.push('nonce', 'payment_token');
    if (action === 'release') fields.push('hold_id');
    if (!['place', 'release', 'status'].includes(action) || !uuid(contact_id) || mode !== 'sandbox' ||
        Object.keys(body).some(name => !fields.includes(name)) ||
        (action === 'place' && (!uuid(nonce) || !validNmiToken(payment_token))) ||
        (action === 'release' && !uuid(hold_id))) throw new PaymentError('invalid_request');

    const fetcher = billingSandboxFetch(env.transport);
    const {actor_id} = await verifiedPaymentActor(env, request, fetcher, true);
    const rpc = paymentRpc(env, fetcher);
    async function command(name: string, data: object) {
      const result = await rpc('billing_test_hold_command', {
        p_action: name,
        p_data: {provider_mode: 'sandbox', actor_id, contact_id, sandbox_recipients: sandboxRecipients(env), ...data},
      });
      if (result?.provider_mode !== 'sandbox' || result.amount_cents !== 100 || result.currency !== 'CAD') {
        throw new PaymentError('payments_unavailable', 503);
      }
      return result;
    }
    let record = await command(action, {nonce, hold_id});
    if (action !== 'status') {
      const release = action === 'release';
      if (!uuid(record.hold_id) || record.status !== (release ? 'releasing' : 'placing') ||
          (release && (record.hold_id !== hold_id || !validTransaction(record.transaction_id)))) {
        throw new PaymentError('request_not_available', 409);
      }
      const result = await submit(env, fetcher, record.hold_id, payment_token, release ? record.transaction_id : undefined);
      record = await command('record', {hold_id: record.hold_id, operation: release ? 'void' : 'auth', ...result});
    }
    const showForm = action === 'status' && ['none', 'released', 'declined'].includes(record.status);
    return response({mode: 'sandbox', hold_id: record.hold_id, status: record.status,
      can_release: record.can_release, auth_event: record.auth_event, void_event: record.void_event,
      ...(showForm && {form: {mode: 'sandbox', gateway: 'nmi', tokenizationKey: env.get('RVA_NMI_SANDBOX_TOKENIZATION_KEY')}}),
    });
  } catch (error) {
    if (error instanceof PaymentError) return response({error: error.code}, error.status);
    return response({error: 'payments_unavailable'}, 503);
  }
}

export const config = {path: '/api/payments/test-hold'};
