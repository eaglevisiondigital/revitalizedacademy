// Copied into the isolated #459 functions directory by office.cjs.
import bindings from '../lib/binding.mjs';
import { createPreviewOffice } from '../lib/office-preview-handler.mjs';
import { createAffiliateOfficeHandler } from '../lib/affiliate-office-core.mjs';

export const config = {
  method: 'GET',
  path: ['/api/affiliate-office/session', '/api/affiliate-office/contacts', '/api/affiliate-office/tasks'],
};

const dashboard = createPreviewOffice(bindings, createAffiliateOfficeHandler({
  supabaseUrl: bindings.project, supabaseKey: bindings.publicKey,
}));

export default async function officeDashboard(request, context) {
  const url = new URL(request.url);
  if (context?.deploy?.context !== 'deploy-preview' ||
      context?.site?.id !== 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06' ||
      bindings.origin !== 'https://deploy-preview-459--revitalizedacademy.netlify.app' ||
      bindings.project !== 'https://ferlxtisjxdvkjkgkqiy.supabase.co' ||
      request.method !== 'GET' || !config.path.includes(url.pathname)) {
    return new Response(null, { status: 403, headers: {
      'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow, noarchive',
    } });
  }
  return dashboard(request, context);
}
