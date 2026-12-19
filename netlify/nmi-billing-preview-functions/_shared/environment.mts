import scope from '../../../config/nmi-billing-preview.json' with {type: 'json'};
import {previewPaymentEnvironment, type NetlifyPreviewContext} from '../../lib/preview-payment-environment.mts';
import {acceptanceDelivery} from './delivery.mts';

type Environment = {get(name: string): string | undefined};
const sandboxKeys = [
  'RVA_NMI_SANDBOX_API_KEY', 'RVA_NMI_SANDBOX_TOKENIZATION_KEY',
  'RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY', 'RVA_NMI_SANDBOX_CAD_PROCESSOR_ID',
];

const usdAliases = new Map([['ccprocessora', 'ccprocessora'], ['8548094', 'ccprocessora'],
  ['ccprocessorb', 'ccprocessorb'], ['8548095', 'ccprocessorb']]);
export function testUsdProcessorAlias(input: string | undefined) {
  return usdAliases.get(input?.trim() ?? '');
}

export function billingPreviewEnvironment(
  request: Request, context: NetlifyPreviewContext, runtime: Environment,
  {allowUnboundSandbox = false} = {},
) {
  if (runtime.get('RVA_BILLING_PREVIEW_REVIEW_ID') !== scope.review) {
    throw Error('Billing preview requires its approved review binding');
  }
  const database = new Map([
    ['RVA_PAYMENTS_SUPABASE_URL', runtime.get('RVA_BILLING_PREVIEW_SUPABASE_URL')],
    ['RVA_PAYMENTS_SUPABASE_ANON_KEY', runtime.get('RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY')?.trim()],
    ['RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY', runtime.get('RVA_BILLING_PREVIEW_SUPABASE_SERVICE_ROLE_KEY')?.trim()],
  ]);
  if ([...database.values()].some(value => !value)) throw Error('Billing preview requires its dedicated database bindings');
  const dedicatedRuntime = {get: (name: string) => database.has(name) ? database.get(name) : runtime.get(name)};

  const recipients = runtime.get('RVA_BILLING_PREVIEW_RECIPIENTS')?.split(',').map(email => email.trim()) ?? [];
  if (!recipients.length || recipients.some(email => !/^[^@\s*]+@[^@\s*]+$/.test(email))) {
    throw Error('Billing preview requires specific test recipients');
  }
  // An approval for one alias cannot authorize another. Immutable URLs
  // must also be bound to an explicitly approved deployment alias.
  const acceptanceAlias = `https://deploy-preview-${scope.acceptance.review}--${scope.host}`;
  const requested = new URL(request.url).origin;
  const activeScope = requested === acceptanceAlias || runtime.get('DEPLOY_PRIME_URL') === acceptanceAlias
    ? {...scope, ...scope.acceptance} : scope;
  const env = previewPaymentEnvironment(activeScope, request, context, dedicatedRuntime);
  // Checkout, holds and webhooks share one complete TEST configuration.
  // Billing approval remains separate. Never fill gaps from an older preview.
  const sandbox = new Map<string, string>();
  if (runtime.get('RVA_BILLING_NMI_SANDBOX_APPROVED') === 'true' &&
      runtime.get('RVA_NMI_SANDBOX_MERCHANT_ID') === '1376550') {
    sandbox.set('RVA_NMI_SANDBOX_MERCHANT_ID', '1376550');
    for (const key of sandboxKeys) {
      const value = runtime.get(key)?.trim();
      if (!value) {
        sandbox.clear();
        break;
      }
      sandbox.set(key, value);
    }
  }
  // Keep the complete canonical TEST binding mandatory. Only the exact #350
  // alias uses the reviewed CAD selector instead of the shared processor.
  if (sandbox.size && requested === acceptanceAlias) {
    const processor = scope.acceptance.cadProcessor;
    if (processor === 'ccprocessora') sandbox.set('RVA_NMI_SANDBOX_CAD_PROCESSOR_ID', processor);
    else sandbox.clear();
  }
  // The owner approved these two USD aliases on TEST merchant 1376550 for
  // #350 only. No other review, merchant, processor or live key can opt in.
  const usdApproval = runtime.get('RVA_BILLING_NMI_SANDBOX_USD_APPROVED');
  if (sandbox.size && requested === acceptanceAlias &&
      usdApproval === 'true') {
    // The shared processor selector belongs to other previews. Use only the
    // reviewed #350 selector. An absent or invalid selector keeps USD disabled.
    const alias = testUsdProcessorAlias(scope.acceptance.usdProcessor);
    if (alias) sandbox.set('RVA_NMI_SANDBOX_USD_PROCESSOR_ID', alias);
  }
  if (!sandbox.size && !allowUnboundSandbox) throw Error('Billing preview NMI sandbox is unavailable');

  const {payers, transport} = requested === acceptanceAlias && sandbox.size
    ? acceptanceDelivery(runtime.get('RVA_BILLING_PREVIEW_350_PAYER_EMAIL'), recipients)
    : {payers: recipients, transport: fetch};

  return {
    transport,
    get(name: string) {
      if (name === 'RVA_BILLING_PREVIEW_350_PAYER_EMAIL') return undefined;
      if (name.startsWith('RVA_NMI_') || name.startsWith('RVA_BILLING_NMI_')) return sandbox.get(name);
      if (name === 'RESEND_API_KEY') return runtime.get('RVA_BILLING_PREVIEW_RESEND_API_KEY')?.trim();
      if (name === 'REVITALIZED_EMAIL_FROM') return runtime.get('RVA_BILLING_PREVIEW_RESEND_FROM')?.trim();
      if (name === 'RVA_PAYMENTS_SANDBOX_RECIPIENTS') return payers.join(',');
      if (name === 'RVA_PAYMENTS_PROOF_RECIPIENTS') return recipients.join(',');
      return env.get(name);
    },
  };
}

export type {NetlifyPreviewContext};
