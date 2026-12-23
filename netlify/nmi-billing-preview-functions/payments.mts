import {sandboxRecipient} from '../functions/_shared/payment-rpc.mjs';
import {paymentApp} from '../functions/_shared/payments.mjs';
import {billingPreviewEnvironment, type NetlifyPreviewContext} from './_shared/environment.mts';
import {sandboxNmiEvidence} from './_shared/sandbox-transport.mts';
import {enrollmentCheckoutEnvironment, invoiceCheckout} from './_shared/test-sale.mts';

const offlineInvoicePaths = new Set([
  '/api/payments/staff-invoice-list',
  '/api/payments/staff-invoice-global-list',
  '/api/payments/staff-invoice-create',
  '/api/payments/staff-invoice-series-create',
  '/api/payments/staff-invoice-series-generate',
  '/api/payments/staff-invoice-series-stop',
  '/api/payments/staff-invoice-one-off',
  '/api/payments/staff-invoice-edit',
  '/api/payments/staff-invoice-external',
  '/api/payments/staff-invoice-void',
  '/api/payments/staff-invoice-reconcile',
  '/api/payments/staff-invoice-mark-paid',
]);

export default async function(request: Request, context: NetlifyPreviewContext) {
  try {
    const allowUnboundSandbox = offlineInvoicePaths.has(new URL(request.url).pathname);
    const env = billingPreviewEnvironment(request, context, Netlify.env, {allowUnboundSandbox});
    const proof = sandboxNmiEvidence(env.transport);
    const rpc = env.get('RVA_PAYMENTS_SUPABASE_URL') + '/rest/v1/rpc/nmi_payment_command';
    let checked: {transaction_id: string; order_id: string; operation: string} | undefined;
    // Inspect only the server's scoped reversal context. The standard handler
    // owns identity, reason, original-attempt locking and outcome recording.
    const fetcher: typeof fetch = async (url, options) => {
      if (url !== rpc || typeof options?.body !== 'string') return proof.fetcher(url, options);
      const input = JSON.parse(options.body);
      if (input.p_action === 'reversal_claim' && checked) {
        const preview = checked;
        checked = undefined;
        return proof.fetcher(url, {...options, body: JSON.stringify({...input, p_data: {...input.p_data, preview}})});
      }
      const result = await proof.fetcher(url, options);
      if (!result.ok || input.p_action !== 'reversal_context') return result;
      const sale = await result.clone().json();
      if (sale.currency !== 'USD') return result;
      const processorId = env.get('RVA_NMI_SANDBOX_USD_PROCESSOR_ID');
      const securityKey = env.get('RVA_NMI_SANDBOX_API_KEY');
      const operation = input.p_data.purpose;
      sandboxRecipient(env, sale.payer_email);
      if (!processorId || !securityKey || sale.amount_cents !== 8900 || sale.test_case !== operation ||
          !await proof.preflightUsdReversal({operation, transactionId: sale.transaction_id,
            order: sale.order_id, amountCents: sale.amount_cents, securityKey, processorId})) {
        return Response.json({message: 'reversal_not_available'}, {status: 409});
      }
      checked = {transaction_id: sale.transaction_id, order_id: sale.order_id, operation};
      return result;
    };
    const checkoutEnv = await enrollmentCheckoutEnvironment(request,env);
    const app = paymentApp(checkoutEnv, {fetcher, prepareCheckout:invoiceCheckout(checkoutEnv, Netlify.env)});
    const response = await app.handle(request);
    await proof.verify();
    return response;
  } catch {
    return Response.json({error: 'payments_unavailable'}, {status: 503, headers: {'Cache-Control': 'no-store'}});
  }
}

export const config = {path: [
  '/api/payments/summary',
  '/api/payments/staff-list',
  '/api/payments/staff-checkout-safety',
  '/api/payments/staff-create',
  '/api/payments/begin',
  '/api/payments/complete',
  '/api/payments/refresh',
  '/api/payments/cancel-recurring',
  '/api/payments/staff-invoice-list',
  '/api/payments/staff-invoice-global-list',
  '/api/payments/staff-invoice-create',
  '/api/payments/staff-invoice-series-create',
  '/api/payments/staff-invoice-series-generate',
  '/api/payments/staff-invoice-series-stop',
  '/api/payments/staff-invoice-one-off',
  '/api/payments/staff-invoice-edit',
  '/api/payments/staff-invoice-send',
  '/api/payments/staff-invoice-checkout',
  '/api/payments/staff-invoice-external',
  '/api/payments/staff-invoice-void',
  '/api/payments/staff-invoice-reconcile',
  '/api/payments/staff-invoice-mark-paid',
  '/api/payments/staff-nmi-reverse',
]};
