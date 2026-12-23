import scope from '../../../config/gift-card-preview.json' with {type: 'json'};
import {previewPaymentEnvironment, type NetlifyPreviewContext} from '../../lib/preview-payment-environment.mts';

export function previewEnvironment(
  request: Request, context: NetlifyPreviewContext, runtime: {get(name: string): string | undefined},
) {
  const env = previewPaymentEnvironment(scope, request, context, runtime);
  // Set only after the site, unpublished preview, allowed origin, project,
  // NMI and sandbox checks above. Never accept this marker from HTTP input.
  return {...env, giftPreview: scope.review};
}

export type {NetlifyPreviewContext};
