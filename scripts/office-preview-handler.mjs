import { randomUUID } from 'node:crypto';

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

export function createPreviewOffice({ origin, project, publicKey }, office) {
  return async function previewOffice(request, context) {
    const url = new URL(request.url);
    const env = globalThis.Netlify?.env;
    if (url.origin !== origin || (request.headers.has('Origin') && request.headers.get('Origin') !== origin)) return denied(403);
    if (env?.get('RVA_AFFILIATE_OFFICE_ENABLED') !== 'true' ||
        env?.get('RVA_AFFILIATE_OFFICE_SUPABASE_URL') !== project ||
        env?.get('RVA_AFFILIATE_OFFICE_SUPABASE_PUBLIC_KEY') !== publicKey) return denied(503);

    // This acceptance build contains no referral destinations. Do not issue
    // links through the shared RPC, whose configured origin can differ.
    if (url.pathname.replace(/\/$/, '') === '/api/affiliate-office/links') return denied(403, 'preview_link_issuance_unavailable');

    const authorization = request.headers.get('Authorization');
    const expectedSubject = previewSubject(authorization, project);
    if (!expectedSubject) return denied(401, 'affiliate_access_unavailable');
    try {
      const auth = await fetch(new URL('/auth/v1/user', project), {
        headers: { Authorization: authorization, apikey: publicKey },
        cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(8000),
      });
      if ([400, 401, 403].includes(auth.status)) return denied(401, 'affiliate_access_unavailable');
      if (!auth.ok || auth.redirected) return denied(503);
      const user = await auth.json();
      if (user?.id !== expectedSubject || !user.email_confirmed_at) return denied(401, 'affiliate_access_unavailable');

      const response = await office(request, context);
      if (!response.ok) {
        const headers = new Headers(response.headers);
        for (const [name, value] of Object.entries(privateHeaders)) headers.set(name, value);
        return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
      }

      const body = await response.json();
      if (!body || typeof body !== 'object' || Array.isArray(body)) return denied(503);
      // A later upstream may already produce the envelope. Keep that response
      // only when the validated subject and exact contract still match.
      if (Object.hasOwn(body, 'schema_version') || Object.hasOwn(body, 'subject_user_id')) {
        if (body.schema_version !== 1 || body.subject_user_id !== user.id ||
            typeof body.request_id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/.test(body.request_id) ||
            !Object.hasOwn(body, 'data')) return denied(503);
        return Response.json({ schema_version: 1, subject_user_id: user.id, request_id: body.request_id, data: body.data }, { headers: privateHeaders });
      }
      return Response.json({ schema_version: 1, subject_user_id: user.id, request_id: randomUUID(), data: body }, { headers: privateHeaders });
    } catch {
      return denied(503);
    }
  };
}
