// Isolated TEST only. Recheck Auth and the owner's contact grant before claiming
// one linked email. Never process the general queue or accept browser mail data.
const project = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
const sink = 'delivered@resend.dev';
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const preview = /^https:\/\/[0-9a-f]{24}--revitalizedacademy\.netlify\.app$/;

Deno.serve(async (req: Request) => {
  const origin = req.headers.get('origin') || '';
  if (Deno.env.get('SUPABASE_URL') !== project ||
      (origin && origin !== 'https://localhost:4123' && !preview.test(origin))) {
    return new Response(null, {status:403});
  }
  const headers = {
    'Access-Control-Allow-Origin': origin || 'null',
    'Access-Control-Allow-Headers':'authorization, apikey, x-client-info, content-type',
    'Access-Control-Allow-Methods':'POST, OPTIONS', 'Cache-Control':'no-store', 'Vary':'Origin'
  };
  const reply = (state: string, status = 200) => Response.json({state}, {headers, status});
  if (req.method === 'OPTIONS') return new Response(null, {headers});
  if (req.method !== 'POST') return reply('invalid',405);
  const token = req.headers.get('Authorization');
  if (!token?.match(/^Bearer [\w.-]+$/)) return reply('denied',401);
  const contact = (await req.json().catch(()=>null))?.contact_id;
  if (typeof contact !== 'string' || !uuid.test(contact)) return reply('invalid',400);
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!key) return reply('unavailable',503);
  async function call(path: string, auth: string, params?: object) {
    const r = await fetch(project+path,{method:params?'POST':'GET',redirect:'error',
      headers:{apikey:key!,Authorization:auth,'Content-Type':'application/json'},
      body:params?JSON.stringify(params):undefined,signal:AbortSignal.timeout(8000)});
    return r.ok ? await r.json() : null;
  }
  try {
    const user = await call('/auth/v1/user',token);
    if (!user?.email_confirmed_at || user.is_anonymous || !uuid.test(user.id)) return reply('denied',401);
    const access = await call('/rest/v1/rpc/staff_affiliate_contact_assignment',token,{p_contact_id:contact});
    if (!Array.isArray(access?.eligible_affiliates)) return reply('denied',403);
    const provider = Deno.env.get('RESEND_API_KEY');
    if (!provider) return reply('provider_unconfigured',503);
    const worker = (fields: object) => call('/rest/v1/rpc/advocate_test_delivery','Bearer '+key,
      {p_contact:contact,p_actor:user.id,...fields});
    const job = await worker({});
    if (job?.state !== 'claimed') return reply(job?.state || 'unavailable',job?.state==='sent'?200:409);
    if (job.to !== sink || !uuid.test(job.id)) return reply('blocked',403);
    let id = null;
    try {
      const sent = await fetch('https://api.resend.com/emails',{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
        headers:{Authorization:'Bearer '+provider,'Content-Type':'application/json',
          'Idempotency-Key':'revitalized-notification-'+job.id},
        body:JSON.stringify({from:'ReVitalized Academy TEST <noreply@auth.revitalizedacademy.com>',
          to:[sink],subject:job.subject,text:job.body})
      });
      const data = sent.ok ? await sent.json() : null;
      if (uuid.test(data?.id)) id=data.id;
    } catch { /* An ambiguous send must not be retried automatically. */ }
    const result = await worker({p_job:job.id,p_provider_id:id});
    return result?.state==='sent' ? reply('sent') : reply('unconfirmed',502);
  } catch {
    return reply('unconfirmed',503);
  }
});
