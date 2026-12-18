// Dashboard reads only. Auth and affiliate_friday_operation each validate the
// current bearer. The existing Office transport rechecks the envelope's subject.
const backend = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
const actions = new Map([['/session','session'], ['/contacts','contacts.list'], ['/tasks','tasks.list'],
  ['/referral-profile','referral-profile']]);
export async function readOffice(fetchImpl, route, options) {
  const config = window.RVA_PUBLIC_CONFIG;
  const url = new URL(route, config.appOrigin);
  const action = actions.get(url.pathname);
  if (config.supabaseUrl !== backend || config.appOrigin !== location.origin ||
      url.origin !== config.appOrigin || !action || options.method !== 'GET') {
    return new Response(null, {status:405});
  }
  const headers = {Authorization:options.headers.Authorization, apikey:config.supabaseKey};
  const request = {headers, redirect:'error', cache:'no-store', signal:options.signal};
  const auth = await fetchImpl(backend + '/auth/v1/user', request);
  if (!auth.ok) return auth;
  const user = await auth.json();
  if (!user.id || user.is_anonymous || !user.email_confirmed_at) return new Response(null, {status:403});
  const input = {};
  if (url.searchParams.has('cursor')) input.cursor = url.searchParams.get('cursor');
  if (url.searchParams.has('limit')) input.limit = Number(url.searchParams.get('limit'));
  const response = await fetchImpl(backend + '/rest/v1/rpc/affiliate_friday_operation', {
    ...request, method:'POST', headers:{...headers, 'Content-Type':'application/json'},
    body:JSON.stringify({p_action:action, p_input:input, p_idempotency_key:null}),
  });
  if (!response.ok) return response;
  const data = await response.json();
  if (!data || typeof data !== 'object' || Array.isArray(data)) return new Response(null, {status:502});
  if (Object.hasOwn(data, 'schema_version') || Object.hasOwn(data, 'subject_user_id')) {
    if (data.subject_user_id !== user.id) return new Response(null, {status:403});
    return Response.json(data);
  }
  return Response.json({schema_version:1, subject_user_id:user.id, request_id:crypto.randomUUID(), data});
}
