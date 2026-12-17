// TEST adaptation of the Stream embed contract from PR #315. Use the
// authenticated member's existing lesson RPC, never arbitrary recording IDs.
import { createHash } from 'node:crypto';

const project = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
const site = 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06';
const id = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const valid = value => typeof value === 'string' && id.test(value);
const unavailable = 'Playback unavailable';
const reply = (status, data) => Response.json(data, {status, headers:{
  'Cache-Control':'private, no-store', 'Referrer-Policy':'no-referrer',
  'X-Content-Type-Options':'nosniff',
}});

export async function servePlayback(request, context, binding, getSecret) {
  const {origin, immutable, key} = binding;
  const target = new URL(request.url);
  if (context.site?.id !== site || context.deploy?.context !== 'deploy-preview' ||
      !/^https:\/\/deploy-preview-[1-9]\d*--revitalizedacademy\.netlify\.app$/.test(origin) ||
      !/^https:\/\/[a-f0-9]{24}--revitalizedacademy\.netlify\.app$/.test(immutable) ||
      ![origin,immutable].includes(target.origin) || binding.project !== project ||
      !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return reply(404,{error:unavailable});
  if (request.method !== 'POST') return reply(405,{error:'POST required'});
  const source = request.headers.get('Origin');
  if (source && source !== target.origin) return reply(403,{error:'Access denied'});
  const authorization = request.headers.get('Authorization');
  if (!/^Bearer [\w.-]+$/i.test(authorization || '')) return reply(401,{error:'Sign in required'});
  if (!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type') || '')) {
    return reply(415,{error:'JSON required'});
  }
  const input = await request.json().catch(() => null);
  if (!valid(input?.enrollment) || !valid(input?.lesson) || Object.keys(input).length !== 2) {
    return reply(400,{error:'Invalid lesson'});
  }
  try {
    const result = await fetch(project + '/rest/v1/rpc/get_my_member_course_lesson', {
      method:'POST', redirect:'error', signal:AbortSignal.timeout(8000),
      headers:{apikey:key, authorization, 'Content-Type':'application/json'},
      body:JSON.stringify({p_enrollment_id:input.enrollment, p_lesson_id:input.lesson}),
    });
    if (result.status === 401) return reply(401,{error:'Sign in required'});
    if (result.status === 403) return reply(403,{error:'Access denied'});
    if (!result.ok) return reply(502,{error:unavailable});
    const lesson = await result.json();
    if (lesson?.lesson_id !== input.lesson || !valid(lesson.media_url)) return reply(404,{error:unavailable});
    const secret = getSecret()?.trim();
    if (!secret) return reply(503,{error:unavailable});
    const video = lesson.media_url.toLowerCase();
    const expires = Math.floor(Date.now()/1000) + 600;
    const token = createHash('sha256').update(secret + video + expires).digest('hex');
    const url = new URL('https://iframe.mediadelivery.net/embed/838059/' + video);
    url.search = new URLSearchParams({token, expires:String(expires), autoplay:'false', preload:'true'});
    return reply(200,{url:url.href});
  } catch {
    return reply(502,{error:unavailable});
  }
}
