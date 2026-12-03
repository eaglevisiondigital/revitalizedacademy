const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const privateHeaders = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow, noarchive' };

function denied(status, error = 'preview_binding_unavailable') {
  return Response.json({ error }, { status, headers: privateHeaders });
}

function previewSubject(bearer, project) {
  if (typeof bearer !== 'string' || bearer.length > 8192) return null;
  const match = /^Bearer [\w-]+\.([\w-]+)\.[\w-]+$/.exec(bearer);
  if (!match) return null;
  try {
    // This is an issuer/subject prefilter. Only the fixed provider can verify the bearer.
    const claims = JSON.parse(Buffer.from(match[1], 'base64url').toString('utf8'));
    if (claims.iss === project + '/auth/v1' && claims.role === 'authenticated' &&
        claims.aud === 'authenticated' && typeof claims.sub === 'string' && uuid.test(claims.sub) &&
        Number.isFinite(claims.exp) && claims.exp > Date.now() / 1000) return claims.sub;
  } catch {}
  return null;
}

export function createPreviewOffice({ origin, project, publicKey, useBuildBindings = false }, office) {
  return async function previewOffice(request, context) {
    const url = new URL(request.url);
    const env = globalThis.Netlify?.env;
    if (url.origin !== origin || (request.headers.has('Origin') && request.headers.get('Origin') !== origin)) return denied(403);
    if (!useBuildBindings && (env?.get('RVA_AFFILIATE_OFFICE_ENABLED') !== 'true' ||
        env?.get('RVA_AFFILIATE_OFFICE_SUPABASE_URL') !== project ||
        env?.get('RVA_AFFILIATE_OFFICE_SUPABASE_PUBLIC_KEY') !== publicKey)) return denied(503);

    // This acceptance build contains no referral destinations. Do not issue
    // links through the shared RPC, whose configured origin can differ.
    if (url.pathname.replace(/\/$/, '') === '/api/affiliate-office/links') return denied(403, 'preview_link_issuance_unavailable');

    const authorization = request.headers.get('Authorization');
    const expectedSubject = previewSubject(authorization, project);
    if (!expectedSubject) return denied(401, 'affiliate_access_unavailable');
    try {
      const response = await office(request, context, expectedSubject);
      if (response.status === 503) return denied(503);
      const headers = new Headers(response.headers);
      for (const [name, value] of Object.entries(privateHeaders)) headers.set(name, value);
      return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
    } catch {
      return denied(503);
    }
  };
}
