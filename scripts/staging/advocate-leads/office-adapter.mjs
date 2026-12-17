// Appended to the TEST-only Office module by build.cjs. Accept either the
// original public route or the path produced by Netlify's splat rewrite.
const realOffice = createAffiliateOfficeHandler({supabaseUrl:bindings.project, supabaseKey:bindings.publicKey});
export default async function handle(request, context = {}) {
  const url = new URL(request.url);
  if (!validOrigin(url.origin)) return json({error:'preview_binding_unavailable'},403);
  url.pathname = url.pathname.replace(/^\/\.netlify\/functions\/advocate-office\//, base + '/');
  const route = /^\/api\/affiliate-office\/(session|contacts|tasks|referral-profile|links)(?:\/([^/]+)(\/notes)?)?\/?$/.exec(url.pathname);
  if (!route || (route[2] && (!uuid.test(route[2]) || !['contacts','tasks'].includes(route[1]))) ||
      (route[3] && route[1] !== 'contacts')) return json({error:'affiliate_record_not_found'},404);
  const params = route[2] ? {[route[1] === 'contacts' ? 'contactId' : 'taskId']:route[2]} : {};
  const wrapped = preview({...bindings,origin:url.origin},realOffice);
  return wrapped(new Request(url,request),{requestId:context.requestId,params});
}

// Direct function ZIP uploads use the Lambda-compatible request format.
export async function handler(event,context = {}) {
  const headers = new Headers(event.headers);
  const method = event.httpMethod;
  const body = ['GET','HEAD'].includes(method) ? undefined :
    Buffer.from(event.body || '', event.isBase64Encoded ? 'base64' : 'utf8');
  const url = event.rawUrl ? new URL(event.rawUrl) : new URL('https://' + headers.get('host') + event.path);
  if (!event.rawUrl) url.search = new URLSearchParams(event.queryStringParameters || {});
  const response = await handle(new Request(url,{method,headers,body}),{requestId:context.awsRequestId});
  return {statusCode:response.status,headers:Object.fromEntries(response.headers),body:await response.text()};
}
