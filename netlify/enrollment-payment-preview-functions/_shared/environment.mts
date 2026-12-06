import scope from '../../../config/enrollment-payment-preview.json' with {type: 'json'};

type NetlifyPreviewContext = {
  ip?: string;
  site?: {id?: string};
  deploy?: {context?: string; id?: string; published?: boolean};
};

const alias = `https://deploy-preview-${scope.review}--${scope.host}`;
const supabaseUrl = `https://${scope.projectRef}.supabase.co`;

export function previewEnvironment(
  request: Request, {site, deploy}: NetlifyPreviewContext, runtime: {get(name: string): string | undefined},
) {
  const origin = new URL(request.url).origin;
  if (site?.id !== scope.siteId || deploy?.context !== 'deploy-preview' || deploy.published !== false ||
      !/^[a-f0-9]{24}$/.test(deploy.id ?? '') || runtime.get('RVA_PAYMENTS_PREVIEW_ORIGIN') !== alias ||
      runtime.get('RVA_PAYMENTS_SUPABASE_URL') !== supabaseUrl || runtime.get('RVA_PAYMENTS_MODE') !== 'sandbox' ||
      runtime.get('RVA_PAYMENTS_ENABLED') !== 'true' || runtime.get('RVA_PAYMENT_GATEWAY') !== 'nmi') {
    throw Error('Enrollment payment preview is unavailable');
  }
  const immutable = `https://${deploy.id}--${scope.host}`;
  if (origin !== alias && origin !== immutable) throw Error('Enrollment payment preview host is unavailable');
  const binding = new Map([
    ['CONTEXT', 'deploy-preview'],
    ['SITE_ID', scope.siteId],
    ['DEPLOY_PRIME_URL', alias],
    ['DEPLOY_URL', immutable],
    ['RVA_PAYMENTS_ORIGIN', origin],
    ['RVA_PAYMENTS_PREVIEW_ORIGIN', origin],
  ]);
  return {get: (name: string) => binding.get(name) ?? runtime.get(name)};
}

export type {NetlifyPreviewContext};
