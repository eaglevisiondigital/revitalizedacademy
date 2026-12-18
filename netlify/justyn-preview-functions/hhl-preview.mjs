import {key, origin, project} from './_shared/binding.mjs';
import {joinPage, isJoinToken} from '../functions/_shared/hhl-email-join.mjs';
import {emailForJob} from '../functions/_shared/hhl-mail.mjs';

export const config = {path:'/api/health-hope-live/:action'};
const headers = {'Cache-Control':'private, no-store','X-Robots-Tag':'noindex','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};
const reply = (body, status=200) => Response.json(body,{status,headers});
const allowed = new Set(['overview','history','guests','registrants','session-save','class-save']);

// The test mailbox exists only on the isolated preview. SQL gates this single message to its synthetic recipient.
function mailbox() {
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1"><title>TEST registration email</title>
    <style>
      @font-face{font-family:"Noto Sans";src:url(/assets/fonts/noto-sans/noto-sans-latin-wght-normal.woff2) format("woff2")}
      body{margin:0;background:linear-gradient(145deg,#073D27,#0B5136);min-height:100svh;display:grid;place-content:center;font:1rem/1.55 "Noto Sans",sans-serif;color:#073D27}
      main{max-width:39rem;padding:1.6rem;margin:1rem;background:#FCFBF5;border-radius:1.25rem}h1{font-size:1.3rem}
      a{display:block;width:fit-content;padding:.6rem 1rem;border-radius:2rem;background:#073D27;color:#FCFBF5}p{white-space:pre-line}
    </style></head><body><main><strong>TEST mailbox · Captured before delivery</strong><h1></h1><p role="status">Loading your registration email…</p></main>
    <script src="/runtime-config.js"></script><script src="/js/supabase.min.js"></script><script>
    (async () => {
      const p = document.querySelector('p');
      try {
        const c = window.RVA_PUBLIC_CONFIG;
        const db = window.supabase.createClient(c.supabaseUrl,c.supabaseKey,{auth:{detectSessionInUrl:false}});
        const session = (await db.auth.getSession()).data.session;
        const r = await fetch(location.pathname, {method:'POST',headers:{'Authorization':'Bearer '+session.access_token,'Content-Type':'application/json'},body:'{}'});
        if (!r.ok) throw Error();
        const mail = await r.json();
        document.querySelector('h1').textContent = mail.subject;
        const [before,after] = mail.text.split(mail.link);
        const link = document.createElement('a');
        link.textContent = 'Open private joining link';
        link.href = mail.link;
        p.replaceChildren(before,link,after);
      } catch { p.textContent = 'Sign in as the TEST recipient to view this email.'; }
    })();
    </script></body></html>`,{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
}

export default async function hhlPreview(request, context) {
  const url = new URL(request.url), action = url.pathname.split('/').at(-1);
  if (!['https://deploy-preview-338--revitalizedacademy.netlify.app','https://deploy-preview-397--revitalizedacademy.netlify.app'].includes(origin) ||
      project !== 'https://ferlxtisjxdvkjkgkqiy.supabase.co' || url.origin !== origin ||
      context.deploy?.context !== 'deploy-preview' || context.site?.id !== 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06') {
    return reply({error:'not_found'},404);
  }
  if (request.method === 'GET' && action === 'join') return joinPage();
  if (request.method === 'GET' && action === 'test-mail') return mailbox();
  const authorization = request.headers.get('authorization') || '';
  const send = async (name, data, anonymous=false) => {
    const response = await fetch(project+'/rest/v1/rpc/'+name, {
      method:'POST', headers:{'Content-Type':'application/json', apikey:key, ...(anonymous ? {} : {authorization})},
      body:JSON.stringify(data), redirect:'error', signal:AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error(String(response.status));
    return response.json();
  };
  try {
    if (request.method === 'GET' && action === 'sessions') {
      const data = await send('hhl_test_public_sessions', {}, true);
      const sessions = data.sessions
        .filter(row => row.status === 'published' && /^68141214-0000-4000-8000-00000000006[12]$/.test(row.id))
        .map(({id, starts_at, closes_at, status, public_note, guest_name, guest_topic}) =>
          ({id, starts_at, closes_at, status, public_note, guest_name, guest_topic}));
      return reply({sessions, timezone:'America/New_York'});
    }
    if (request.method !== 'POST' || request.headers.get('origin') !== origin ||
        !/^application\/json(;|$)/i.test(request.headers.get('content-type') || '')) return reply({error:'invalid_request'},400);
    const raw = await request.text();
    if (raw.length > 16000) return reply({error:'invalid_request'},413);
    const body = JSON.parse(raw);
    if (action === 'join' && isJoinToken(body?.token)) {
      return await send('hhl_test_join',{p_token:body.token},true) === true
        ? reply({preview:true}) : reply({error:'join_unavailable'},409);
    }
    if (!/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(authorization)) return reply({error:'sign_in_required'},401);
    if (action === 'test-mail') {
      const invite = await send('hhl_test_member_mail',{});
      const mail = emailForJob({kind:'confirmation',starts_at:invite.starts_at,join_url:'https://zoom.us/j/000000000'},origin,invite);
      return reply({...mail,link:origin+'/api/health-hope-live/join#'+invite.token});
    }
    if (action !== 'staff' || !allowed.has(body.action) || !body.data || Array.isArray(body.data) ||
        typeof body.data !== 'object') return reply({error:'not_found'},404);
    // The review session editor can modify only the synthetic guest session.
    if (body.action === 'session-save' && body.data.id !== '68141214-0000-4000-8000-000000000062') return reply({error:'out_of_scope'},409);
    return reply(await send('hhl_event_operations',{p_action:body.action,p_data:body.data}));
  } catch (error) {
    const status = ['401','403'].includes(error.message) ? Number(error.message) : 409;
    return reply({error:'event_request_unavailable'},status);
  }
}
