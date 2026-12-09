import scope from '../../../config/enrollment-payment-preview.json' with {type: 'json'};
import {previewPaymentEnvironment, type NetlifyPreviewContext} from '../../lib/preview-payment-environment.mts';

export function previewEnvironment(
  request: Request, context: NetlifyPreviewContext, runtime: {get(name: string): string | undefined},
) {
  return previewPaymentEnvironment(scope, request, context, runtime);
}

export type {NetlifyPreviewContext};
