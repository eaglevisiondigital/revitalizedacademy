import type {NetlifyPreviewContext} from '../lib/preview-payment-environment.mts';
import {backofficePreviewEnvironment} from './_shared/environment.mts';
import {createStaffPasswordReset, staffRecoveryJson} from './_shared/staff-password-reset.mjs';

export default async function(request: Request, context: NetlifyPreviewContext) {
  try {
    const env = backofficePreviewEnvironment(request, context, Netlify.env);
    return await createStaffPasswordReset(env)(request);
  } catch {
    return staffRecoveryJson({error: 'staff_recovery_unavailable'}, 503);
  }
}

export const config = {path: '/api/backoffice/staff-password-reset'};
