import type {NetlifyPreviewContext} from '../lib/preview-payment-environment.mts';
import {createAgreementDelivery, agreementDeliveryJson} from './_shared/agreement-delivery.mjs';
import {backofficePreviewEnvironment} from './_shared/environment.mts';

export default async function(request: Request, context: NetlifyPreviewContext) {
  try {
    const env = backofficePreviewEnvironment(request, context, Netlify.env);
    return await createAgreementDelivery(env)(request);
  } catch {
    return agreementDeliveryJson({error: 'agreement_delivery_unavailable'}, 503);
  }
}

export const config = {path: '/api/backoffice/agreements/deliver'};
