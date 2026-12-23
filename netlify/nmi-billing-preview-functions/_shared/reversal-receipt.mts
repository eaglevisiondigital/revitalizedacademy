import {sendTestReversalEmail} from '../../functions/_shared/billing-mail.mjs';
import {sandboxRecipient} from '../../functions/_shared/payment-rpc.mjs';
import {isFixturePayer} from './delivery.mts';
import {acceptanceOrigin} from './test-identity.mts';
import scope from '../../../config/nmi-billing-preview.json' with {type: 'json'};

type Env = {get(name: string): string | undefined};
type Receipt = {
  job: string;
  operation: 'refund' | 'void';
  currency: string;
  cents: number;
  original_cents: number;
};

// Server-only input after the matched signed event, Query result and negative
// ledger entry. Never use a customer request body or a provider event as proof.
export async function deliverReversalReceipt(receipt: Receipt, env: Env & {transport: typeof fetch}, runtime: Env) {
  const payer = runtime.get('RVA_BILLING_PREVIEW_350_PAYER_EMAIL')?.trim().toLowerCase();
  const key = env.get('RESEND_API_KEY'), from = env.get('REVITALIZED_EMAIL_FROM');
  if (!payer || !isFixturePayer(payer) || !key || !from ||
      env.get('CONTEXT') !== 'deploy-preview' || env.get('SITE_ID') !== scope.siteId ||
      env.get('RVA_PAYMENTS_MODE') !== 'sandbox' || env.get('RVA_PAYMENTS_ENABLED') !== 'true' ||
      env.get('RVA_PAYMENT_GATEWAY') !== 'nmi' || env.get('RVA_NMI_SANDBOX_MERCHANT_ID') !== '1376550' ||
      env.get('RVA_NMI_SANDBOX_CAD_PROCESSOR_ID') !== scope.acceptance.cadProcessor ||
      env.get('RVA_PAYMENTS_ORIGIN') !== acceptanceOrigin || env.get('DEPLOY_PRIME_URL') !== acceptanceOrigin ||
      env.get('RVA_PAYMENTS_SUPABASE_URL') !== `https://${scope.projectRef}.supabase.co`) return false;
  sandboxRecipient(env, payer);
  // billingPreviewEnvironment pins the payer and rewrites that exact address
  // to the designated TEST mailbox. No address is taken from the receipt.
  return sendMatchedReversalReceipt(receipt, env.transport, {key, from}, payer);
}

export async function sendMatchedReversalReceipt(receipt: Receipt, transport: typeof fetch,
    bindings: {key: string; from: string}, payer: string) {
  if (!receipt || typeof receipt.job !== 'string' ||
      !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(receipt.job) ||
      !['refund', 'void'].includes(receipt.operation) || receipt.currency !== 'CAD' ||
      !Number.isSafeInteger(receipt.cents) || receipt.cents < 1 || !Number.isSafeInteger(receipt.original_cents) ||
      (receipt.operation === 'refund' ? receipt.cents !== 1 || receipt.original_cents <= 1
        : receipt.original_cents !== receipt.cents)) return false;
  const {operation, currency, cents, original_cents} = receipt;
  // The operation's immutable job survives duplicate webhook event IDs.
  const id = 'rva-test-reversal-' + operation + '-' + receipt.job.toLowerCase();
  await sendTestReversalEmail(transport, bindings, id, payer, {mode: 'sandbox', operation, currency, cents, original_cents});
  return true;
}
