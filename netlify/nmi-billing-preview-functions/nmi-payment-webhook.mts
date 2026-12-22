import {paymentMode, paymentRpc} from '../functions/_shared/payment-rpc.mjs';
import {nmiWebhook} from '../functions/_shared/nmi-webhook.mjs';
import {billingPreviewEnvironment, type NetlifyPreviewContext} from './_shared/environment.mts';
import {billingSandboxFetch} from './_shared/sandbox-transport.mts';
import {captureMatchedSale} from './_shared/managed-receipts.mts';
import {deliverFirstReceipt} from './_shared/first-receipt.mts';
import scope from '../../config/nmi-billing-preview.json' with {type: 'json'};

export default async function(request: Request, context: NetlifyPreviewContext) {
  try {
    const env = billingPreviewEnvironment(request, context, Netlify.env);
    const fetcher = billingSandboxFetch(env.transport);
    const reply = await nmiWebhook(env, {
      fetcher,
      async onMatchedPreviewSale(eventId: string) {
        const kind = await captureMatchedSale(eventId, env, fetcher);
        if (kind === 'managed') {
          await deliverFirstReceipt(eventId, env, Netlify.env);
        }
        return kind;
      },
      // Only reached *after* HMAC verification. A notice cannot initiate an
      // operation, settle an invoice or upgrade a hold to a payment.
      async onVerifiedPreviewEvent(event: {
        event_type: string; event_id: string;
        event_body?: {
          order_id?: string; transaction_type: string; transaction_id: string; currency: string;
          features?: {is_test_mode: boolean};
          action?: {action_type: string; amount: string; response_code?: string};
        };
      }) {
        const body = event?.event_body;
        const reference = body?.order_id || '';
        const named = /^rva_hold_([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.exec(reference);
        // Some void events omit the order. In that case require an existing
        // hold matching the transaction before diverting a sale-void notice.
        if (!named && (reference || event?.event_type !== 'transaction.void.success')) return false;
        const action = body?.action;
        if (!body || !action || !['auth', 'void'].includes(action.action_type) ||
            event.event_type !== 'transaction.' + action.action_type + '.success' ||
            body.features?.is_test_mode !== true || body.transaction_type !== 'cc' || body.currency !== 'CAD' ||
            !/^1(?:\.0{1,2})?$/.test(String(action.amount)) ||
            (action.response_code != null && String(action.response_code) !== '100') ||
            typeof event.event_id !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(event.event_id) ||
            typeof body.transaction_id !== 'string' || !/^\d{1,40}$/.test(body.transaction_id) || !/[1-9]/.test(body.transaction_id) ||
            env.get('RVA_NMI_SANDBOX_MERCHANT_ID') !== '1376550' || paymentMode(env) !== 'sandbox') return !!named;
        const result = await paymentRpc(env, fetcher)('billing_test_hold_command', {
          p_action: 'event', p_data: {hold_id: named?.[1], event_id: event.event_id, transaction_id: body.transaction_id,
            operation: action.action_type, status: 'success', currency: 'CAD', amount_cents: 100, provider_mode: 'sandbox'},
        });
        return !!named || result?.matched === true;
      },
    })(request);
    // Pin the receiver independently of cached static files. This is a
    // method rejection, never an event or evidence of gateway delivery.
    if (request.method === 'GET' && reply.status === 405 && context.deploy?.id &&
        new URL(request.url).origin === `https://deploy-preview-${scope.acceptance.review}--${scope.host}`) {
      reply.headers.set('X-RVA-Preview-Deploy', context.deploy.id);
    }
    return reply;
  } catch {
    return new Response(null, {status: 503, headers: {'Cache-Control': 'no-store'}});
  }
}

export const config = {path: '/api/payments/nmi-webhook'};
