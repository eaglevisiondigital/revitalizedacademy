import {previewPaymentEnvironment, type NetlifyPreviewContext} from '../../lib/preview-payment-environment.mts';

const scope = {
  host: 'revitalizedacademy.netlify.app',
  projectRef: 'ferlxtisjxdvkjkgkqiy',
  review: '277',
  siteId: 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',
};

export function previewEnvironment(
  request: Request, context: NetlifyPreviewContext, runtime: {get(name: string): string | undefined},
) {
  return previewPaymentEnvironment(scope, request, context, runtime);
}

export type {NetlifyPreviewContext};
