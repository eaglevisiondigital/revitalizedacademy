import {sendBillingEmail} from '../../functions/_shared/billing-mail.mjs';
import {paymentRpc, sandboxRecipient} from '../../functions/_shared/payment-rpc.mjs';
import {acceptanceOrigin} from './test-identity.mts';
import {isFixturePayer} from './delivery.mts';
import scope from '../../../config/nmi-billing-preview.json' with {type: 'json'};

type Env = {get(name: string): string | undefined};

// Called after signature verification and the normal private outbox capture.
// A receipt lookup is read-only. The event may arrive before the synchronous
// Query has verified the original and attached the vault, or the converse.
export async function deliverFirstReceipt(eventId: string, env: Env & {transport: typeof fetch}, runtime: Env) {
  const payer = runtime.get('RVA_BILLING_PREVIEW_350_PAYER_EMAIL')?.trim().toLowerCase();
  const key = env.get('RESEND_API_KEY'), from = env.get('REVITALIZED_EMAIL_FROM');
  if (!payer || !isFixturePayer(payer) || !key || !from || !/^[\w-]{1,100}$/.test(eventId) ||
      env.get('CONTEXT') !== 'deploy-preview' || env.get('RVA_PAYMENTS_MODE') !== 'sandbox' ||
      env.get('RVA_PAYMENT_GATEWAY') !== 'nmi' || env.get('RVA_NMI_SANDBOX_MERCHANT_ID') !== '1376550' ||
      env.get('RVA_PAYMENTS_ORIGIN') !== acceptanceOrigin || env.get('DEPLOY_PRIME_URL') !== acceptanceOrigin ||
      env.get('RVA_PAYMENTS_SUPABASE_URL') !== `https://${scope.projectRef}.supabase.co`) return false;
  sandboxRecipient(env, payer);
  const rpc = paymentRpc(env, env.transport);
  return await sendMatchedFirstReceipt(
    () => rpc('billing_test_first_receipt', {p_event_id: eventId}), env.transport, {key, from}, payer);
}

type FirstReceipt = {job: string; cents: number; currency: string; cycle: number};
// The server-only lookup also binds the exact membership, plan, consent,
// initial transaction, signed event and cadence to the captured invoice job.
const commissionedFirstAmounts = new Set([9900, 10000, 26700, 47400, 82800, 94800]);
export async function sendMatchedFirstReceipt(lookup: () => Promise<FirstReceipt | null>,
    transport: typeof fetch, bindings: {key: string; from: string}, payer: string) {
  for (const delay of [0, 200, 500, 1000, 2000, 3000]) {
    if (delay) await new Promise(resolve => setTimeout(resolve, delay));
    const receipt = await lookup();
    if (receipt === null) continue;
    if (receipt.cycle !== 1 || receipt.currency !== 'CAD' || !commissionedFirstAmounts.has(receipt.cents) ||
        !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(receipt.job)) return false;
    // Idempotency belongs to the unique invoice job, even for multiple
    // notification IDs. Only the existing pinned transport resolves a mailbox.
    await sendBillingEmail(transport, bindings, 'rva-first-receipt-' + receipt.job, payer,
      {kind: 'membership', mode: 'sandbox', currency: receipt.currency, cents: receipt.cents, cycle: receipt.cycle});
    return true;
  }
  return false;
}
