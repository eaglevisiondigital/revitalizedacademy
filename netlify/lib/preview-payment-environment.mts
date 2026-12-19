type PreviewScope = {
  host: string;
  projectRef: string;
  review: string;
  siteId: string;
};

export type NetlifyPreviewContext = {
  ip?: string;
  site?: {id?: string};
  deploy?: {context?: string; id?: string; published?: boolean};
};

type Environment = {get(name: string): string | undefined};

export function previewPaymentEnvironment(
  scope: PreviewScope, request: Request, {site, deploy}: NetlifyPreviewContext, runtime: Environment,
  {allowDisabled = false} = {},
): Environment {
  const origin = new URL(request.url).origin;
  const alias = `https://deploy-preview-${scope.review}--${scope.host}`;
  const supabaseUrl = `https://${scope.projectRef}.supabase.co`;
  const approvedOrigins = (runtime.get('RVA_PAYMENTS_PREVIEW_ORIGINS') ?? '').split(',').map(value => value.trim());
  const enabled = runtime.get('RVA_PAYMENTS_ENABLED');
  if (site?.id !== scope.siteId || deploy?.context !== 'deploy-preview' || deploy.published !== false ||
      !/^[a-f0-9]{24}$/.test(deploy.id ?? '') || !approvedOrigins.includes(alias) ||
      runtime.get('RVA_PAYMENTS_SUPABASE_URL') !== supabaseUrl || runtime.get('RVA_PAYMENTS_MODE') !== 'sandbox' ||
      (enabled !== 'true' && !(allowDisabled && enabled === 'false')) || runtime.get('RVA_PAYMENT_GATEWAY') !== 'nmi') {
    throw Error('Enrollment payment preview is unavailable');
  }

  const immutable = `https://${deploy.id}--${scope.host}`;
  if (origin !== alias && origin !== immutable) throw Error('Enrollment payment preview host is unavailable');

  const recipients = [
    runtime.get('RVA_PAYMENTS_SANDBOX_RECIPIENTS'),
    runtime.get('RVA_PAYMENTS_PROOF_RECIPIENTS'),
  ].filter(Boolean).join(',');
  const bindings = new Map([
    ['CONTEXT', 'deploy-preview'],
    ['SITE_ID', scope.siteId],
    ['DEPLOY_PRIME_URL', alias],
    ['DEPLOY_URL', immutable],
    ['RVA_PAYMENTS_ORIGIN', origin],
    ['RVA_PAYMENTS_PREVIEW_ORIGIN', origin],
    ['RVA_PAYMENTS_SANDBOX_RECIPIENTS', recipients],
    ['RVA_NMI_SANDBOX_USD_PROCESSOR_ID', ''],
  ]);
  return {get: name => bindings.get(name) ?? runtime.get(name)};
}
