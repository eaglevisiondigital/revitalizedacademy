import scope from '../../../config/backoffice-enrollment-preview.json' with {type: 'json'};
import {previewPaymentEnvironment, type NetlifyPreviewContext} from '../../lib/preview-payment-environment.mts';

type Environment = {get(name: string): string | undefined};

export function backofficePreviewEnvironment(request: Request, context: NetlifyPreviewContext, runtime: Environment): Environment {
  const env = previewPaymentEnvironment(scope, request, context, runtime);
  const recipients = [env.get('RVA_PAYMENTS_SANDBOX_RECIPIENTS'), runtime.get('RVA_BACKOFFICE_TEST_RECIPIENTS')]
    .filter(Boolean).join(',');

  return {get(name) {
    if (name === 'RVA_BACKOFFICE_ENROLLMENT') return 'true';
    if (name === 'RVA_PAYMENTS_SANDBOX_RECIPIENTS') return recipients;
    return env.get(name);
  }};
}
