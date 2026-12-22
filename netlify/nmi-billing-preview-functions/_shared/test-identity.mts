import scope from '../../../config/nmi-billing-preview.json' with {type: 'json'};
import {hash} from '../../functions/_shared/payment-domain.mjs';
import {verifyTestAccount} from './test-account.mts';

type Env = {get(name:string):string|undefined};
export const acceptanceOrigin = `https://deploy-preview-${scope.acceptance.review}--${scope.host}`;

// Only inside billingPreviewEnvironment. Never make the private billing key
// available to any other review, worker, reversal, or the public form.
export async function testIdentity(env:Env, runtime:Env, transport:typeof fetch, trace:number[]=[]) {
  const key = runtime.get('RVA_BILLING_NMI_SANDBOX_API_KEY')?.trim();
  const fields = env.get('RVA_NMI_SANDBOX_TOKENIZATION_KEY');
  if (!key || !fields || env.get('CONTEXT') !== 'deploy-preview' ||
      env.get('RVA_PAYMENTS_ORIGIN') !== acceptanceOrigin || env.get('DEPLOY_PRIME_URL') !== acceptanceOrigin ||
      env.get('RVA_PAYMENTS_SUPABASE_URL') !== `https://${scope.projectRef}.supabase.co` ||
      env.get('RVA_PAYMENT_GATEWAY') !== 'nmi' || env.get('RVA_PAYMENTS_ENABLED') !== 'true' ||
      env.get('RVA_PAYMENTS_MODE') !== 'sandbox' || runtime.get('RVA_BILLING_NMI_SANDBOX_APPROVED') !== 'true' ||
      env.get('RVA_NMI_SANDBOX_MERCHANT_ID') !== '1376550' ||
      runtime.get('RVA_BILLING_NMI_SANDBOX_MERCHANT_ID')?.trim() !== '1376550' ||
      runtime.get('RVA_BILLING_NMI_SANDBOX_TOKENIZATION_KEY')?.trim() !== fields ||
      hash(fields) !== scope.acceptance.testFieldsKeySha256 ||
      env.get('RVA_NMI_SANDBOX_CAD_PROCESSOR_ID') !== 'ccprocessora' ||
      !env.get('RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY') ||
      key === fields || key === env.get('RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY') ||
      !await verifyTestAccount(key, transport,trace)) throw Error('TEST account unavailable');
  return {get(name:string) {
    return name === 'RVA_NMI_SANDBOX_API_KEY' ? key : env.get(name);
  }};
}
