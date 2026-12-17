import scope from '../../../config/nmi-billing-preview.json' with {type: 'json'};
import {previewPaymentEnvironment, type NetlifyPreviewContext} from '../../lib/preview-payment-environment.mts';

type Environment = {get(name: string): string | undefined};
const sandboxFields = ['API_KEY', 'TOKENIZATION_KEY', 'WEBHOOK_SIGNING_KEY', 'CAD_PROCESSOR_ID'];
const adapterPrefix = 'RVA_NMI_SANDBOX_';
const dedicatedPrefix = 'RVA_BILLING_NMI_SANDBOX_';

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
  const sandboxRecipients = recipients.join(',');
  // An approval for one alias cannot authorize another. Immutable URLs
  // must also be bound to an explicitly approved deployment alias.
  const acceptanceAlias = `https://deploy-preview-${scope.acceptance.review}--${scope.host}`;
  const requested = new URL(request.url).origin;
  const activeScope = requested === acceptanceAlias || runtime.get('DEPLOY_PRIME_URL') === acceptanceAlias
    ? {...scope, ...scope.acceptance} : scope;
  const env = previewPaymentEnvironment(activeScope, request, context, dedicatedRuntime);
  const dedicated = runtime.get(dedicatedPrefix + 'APPROVED') === 'true' &&
    runtime.get(dedicatedPrefix + 'MERCHANT_ID') === '1376550' &&
    sandboxFields.every(field => Boolean(runtime.get(dedicatedPrefix + field)?.trim()));
  if (!dedicated && !allowUnboundSandbox) throw Error('Billing preview NMI sandbox is unavailable');

  return {
    get(name: string) {
      if (name.startsWith('RVA_NMI_LIVE_')) return undefined;
      if (name === 'RESEND_API_KEY') return runtime.get('RVA_BILLING_PREVIEW_RESEND_API_KEY')?.trim();
      if (name === 'REVITALIZED_EMAIL_FROM') return runtime.get('RVA_BILLING_PREVIEW_RESEND_FROM')?.trim();
      if (name.startsWith(adapterPrefix)) {
        const field = name.slice(adapterPrefix.length);
        return dedicated && sandboxFields.includes(field) ? runtime.get(dedicatedPrefix + field)?.trim() : undefined;
      }
      if (name === 'RVA_PAYMENTS_SANDBOX_RECIPIENTS' || name === 'RVA_PAYMENTS_PROOF_RECIPIENTS') {
        return sandboxRecipients;
      }
      return env.get(name);
    },
  };
}

export type {NetlifyPreviewContext};
