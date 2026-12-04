const previewOrigin = 'https://deploy-preview-275--revitalizedacademy.netlify.app';
const previewProject = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
const siteId = 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06';
const staffPath = '/api/health-hope-live/staff';
const overviewActions = new Set(['overview', 'history']);
const headers = {'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'X-Content-Type-Options': 'nosniff'};
const reply = (body, status = 200) => Response.json(body, {status, headers});

export function createHhlStaffPreview({origin, project, publicKey, fetcher = fetch}) {
  if (origin !== previewOrigin || project !== previewProject || !publicKey) {
    throw new Error('Health & Hope Live requires its isolated preview bindings');
  }

  return async function hhlStaffPreview(request, context) {
    if (context.deploy?.context !== 'deploy-preview' || context.site?.id !== siteId || request.url !== origin + staffPath) {
      return reply({error: 'not_found'}, 404);
    }
    if (request.method !== 'POST') return reply({error: 'method_not_allowed'}, 405);
    if (request.headers.get('Origin') !== origin) return reply({error: 'request_not_allowed'}, 403);
    const authorization = request.headers.get('Authorization') || '';
    if (!/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(authorization)) return reply({error: 'sign_in_required'}, 401);
    if (!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type') || '')) return reply({error: 'json_required'}, 415);

    const reader = request.body?.getReader();
    if (!reader) return reply({error: 'invalid_request'}, 400);
    let size = 0;
    const chunks = [];
    let body;
    try {
      for (;;) {
        const {done, value} = await reader.read();
        if (done) break;
        size += value.length;
        if (size > 16000) {
          await reader.cancel();
          return reply({error: 'request_too_large'}, 413);
        }
        chunks.push(Buffer.from(value));
      }
      body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      return reply({error: 'invalid_request'}, 400);
    }
    if (!body?.data || typeof body.data !== 'object' || Array.isArray(body.data)) return reply({error: 'invalid_request'}, 400);

    const registrants = body.action === 'registrants';
    if (!registrants && !overviewActions.has(body.action)) return reply({error: 'not_found'}, 404);
    const rpc = registrants ? 'hhl_staff_registrants' : 'hhl_staff_command';
    const input = registrants ? {p_data: body.data} : {p_action: body.action, p_data: body.data};
    try {
      // Supabase verifies the caller's token and the existing HHL predicates authorize the request.
      const response = await fetcher(`${project}/rest/v1/rpc/${rpc}`, {
        method: 'POST',
        headers: {Authorization: authorization, apikey: publicKey, 'Content-Type': 'application/json'},
        body: JSON.stringify(input),
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      });
      const result = await response.json();
      if (response.ok) return reply(result);
      if (response.status === 401 || response.status === 403 || result.code === '42501') return reply({error: 'event_access_denied'}, 403);
      return reply({error: 'event_request_unavailable'}, 409);
    } catch {
      return reply({error: 'event_database_unavailable'}, 503);
    }
  };
}
