import {getStore} from '@netlify/blobs';

// Only the current TEST preview may store a synthetic member's ordered keys.
// Every request rechecks the caller with TEST and relies on the caller's RLS.
const project = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
const reply = (keys, status=200) => Response.json(keys, {status,headers:{'cache-control':'private, no-store'}});
const denied = () => reply({},403);
export default async function highlights(request, context) {
  const url = new URL(request.url);
  if (context.deploy?.context !== 'deploy-preview' || context.site?.id !== 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06' ||
      !/^[a-f0-9]{24}$/.test(context.deploy.id) ||
      !/^https:\/\/(deploy-preview-[1-9]\d*|[a-f0-9]{24})--revitalizedacademy\.netlify\.app$/.test(url.origin) ||
      request.method !== 'POST' || request.headers.get('origin') !== url.origin ||
      request.headers.get('content-type') !== 'application/json') return denied();
  const apikey = request.headers.get('apikey'), authorization = request.headers.get('authorization');
  if (!/^sb_publishable_[\w-]+$/.test(apikey) || !authorization?.startsWith('Bearer ')) return denied();
  const call = async (path,body) => {
    const result = await fetch(project + path,{method:body?'POST':'GET',headers:{apikey,authorization,'content-type':'application/json'},
      body:body ? JSON.stringify(body) : undefined, redirect:'error',signal:AbortSignal.timeout(9000)});
    if (!result.ok) throw Error('TEST access denied');
    return result.json();
  };
  try {
    const raw = await request.text();
    if (raw.length > 8192) return denied();
    const {name,args} = JSON.parse(raw);
    const user = await call('/auth/v1/user');
    if (!user.email_confirmed_at || !user.email.endsWith('@example.invalid')) return denied();
    const write = name === 'coach_set_diary_highlights';
    let contact, catalog;
    if (name === 'get_my_diary_highlights') {
      if (Object.keys(args).length) return denied();
      contact = (await call('/rest/v1/rpc/get_my_client_nutrition_access',{})).contact_id;
    } else if (write || name === 'coach_get_diary_highlights') {
      contact = args.p_contact_id;
      if (!/^[a-f0-9-]{36}$/.test(contact)) return denied();
      const [assignments,permissions,targets] = await Promise.all([
        call('/rest/v1/client_coach_assignments?select=role&contact_id=eq.'+contact+'&coach_user_id=eq.'+user.id+'&status=eq.active'),
        call('/rest/v1/my_staff_permissions_view?select=permission_key,allowed'),
        call('/rest/v1/rpc/admin_get_client_nutrition_targets',{p_contact_id:contact})
      ]);
      const can = key => permissions.some(p=>p.permission_key===key && p.allowed===true);
      if (!assignments.length || !can('coaching.view') || !can('health.private.view') || !targets.length ||
          (write && (!(can('plan.override') || can('health.progress.manage')) || !targets.every(t=>t.can_override===true)))) return denied();
      catalog = new Set(targets.map(t=>t.nutrient_key));
    } else return denied();
    if (contact !== 'ef8637f6-8b80-4195-a55d-8e17b670924b') return denied();
    const store = getStore({name:'nutrition-test-'+context.deploy.id,consistency:'strong'});
    if (!write) return reply(await store.get(contact,{type:'json'}) || []);
    const keys = args.p_nutrient_keys;
    if (!Array.isArray(keys) || keys.length!==new Set(keys).size || !keys.every(k=>catalog.has(k))) return reply({},400);
    if (keys.length) await store.setJSON(contact,keys);
    else await store.delete(contact);
    return reply(keys);
  } catch { return denied(); }
}
