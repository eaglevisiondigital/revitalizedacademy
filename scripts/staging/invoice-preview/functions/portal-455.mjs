import ctx from './_private/context.mjs';
import {paymentApp} from './_private/payments.mjs';
import {createHash} from 'node:crypto';

const alias='https://deploy-preview-455--revitalizedacademy.netlify.app';
const immutable='https://'+ctx.deploy+'--revitalizedacademy.netlify.app';
const base='https://nqijwrtgnivvkocwqkmh.supabase.co';
const bridge=base+'/functions/v1/invoice455-portal';
const issuer='issuer-5b0c7cd@invoice455.invalid';
const create='/api/payments/staff-invoice-create', list='/api/payments/staff-invoice-list';
export const config={path:['/api/payments/staff-invoice-create','/api/payments/staff-invoice-list','/api/455/*']};
const blocked=()=>{throw Error('unavailable')};
const empty=status=>new Response(null,{status,headers:{'Cache-Control':'no-store'}});
const safe={'cache-control':'private, no-store','content-type':'application/json','referrer-policy':'no-referrer'};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const seed=createHash('sha256').update('fixture-only-455/'+ctx.relay).digest('hex');
const pinnedResources=new Set(['staff_directory','my_staff_permissions_view','contacts','workflow_records',
  'webinar_registrations','refuel_interest','contact_notes','follow_up_tasks','contact_tags','contact_activity',
  'admin_dashboard_metrics','admin_followup_queue','admin_due_tasks','admin_contact_overview']);
export default async function portal(req,context){
 try {
  const {origin,pathname:path,searchParams:q}=new URL(req.url);
  if(context.site?.id!=='ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06'||context.deploy?.context!=='deploy-preview'||
   context.deploy.id!==ctx.deploy||context.deploy.published!==false||![alias,immutable].includes(origin)||
   (req.method==='POST'&&req.headers.get('origin')!==origin)||
   !['GET','POST'].includes(req.method)||Number(req.headers.get('content-length')||0)>2048)return empty(404);
  const auth=req.headers.get('authorization')||'';
  const login=path==='/api/455/auth/v1/token'&&req.method==='POST'&&q.get('grant_type')==='password';
  if(!login&&!/^Bearer ([\w-]+\.){2}[\w-]+$/.test(auth))return empty(401);
  const raw=req.method==='POST'?await req.text():'';
  if(raw.length>2048)return empty(413);
  const body=raw?JSON.parse(raw):{};
  let last;
  async function send(op,data={}){
   const r=await fetch(bridge,{method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
    headers:{'Content-Type':'application/json',...(login?{}:{Authorization:auth})},
    body:JSON.stringify({deploy:ctx.deploy,cap:ctx.relay,op,data})});
   last=r.headers.get('sb-request-id');
   return r;
  }
  function result(r){
   const headers=new Headers(safe);
   if(last&&/^[a-z0-9-]{16,64}$/i.test(last))headers.set('X-TEST-request',last);
   return new Response(r.body,{headers,status:r.status});
  }
  if(login){
   if(body.email!==issuer||typeof body.password!=='string'||!/^P455![0-9a-f]{56}V$/.test(body.password))
    return Response.json({message:'Synthetic TEST login only.'},{status:403,headers:safe});
   return result(await send('login',{password:body.password}));
  }
  if(req.method==='GET'&&path==='/api/455/auth/v1/user')return result(await send('user'));
  if(req.method==='POST'&&path==='/api/455/auth/v1/logout')return result(await send('logout'));
  if(req.method==='GET'&&path.startsWith('/api/455/rest/v1/')){
   const name=path.slice('/api/455/rest/v1/'.length);
   if(!pinnedResources.has(name))return empty(403);
   const where=q.get('id')||q.get('contact_id');
   if(where&&(!where.startsWith('eq.')||!uuid.test(where.slice(3))))return empty(403);
   return result(await send('read',{name,contact:where?.slice(3)}));
  }
  if(req.method!=='POST')return empty(403);
  if(path==='/api/455/rest/v1/rpc/get_my_staff_access')return result(await send('staff'));
  if(path==='/api/455/rest/v1/rpc/production_client_enrollment_state'&&uuid.test(body.p_contact_id))
   return result(await send('state',{contact:body.p_contact_id}));
  if(![list,create].includes(path)||!uuid.test(body.contact_id))return empty(403);
  const fields=path===create?'activation_id,contact_id,nonce,plan_code':'contact_id';
  if(Object.keys(body).sort().join(',')!==fields)return empty(403);
  if(path===create&&(!uuid.test(body.activation_id)||!uuid.test(body.nonce)))return empty(403);
  const env={
   CONTEXT:'deploy-preview',SITE_ID:context.site.id,DEPLOY_URL:immutable,DEPLOY_PRIME_URL:alias,
   RVA_PAYMENTS_ORIGIN:origin,RVA_PAYMENTS_PREVIEW_ORIGIN:origin,RVA_PAYMENTS_SUPABASE_URL:base,
   RVA_PAYMENTS_SUPABASE_ANON_KEY:'isolated',RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY:seed,
   RVA_PAYMENT_GATEWAY:'nmi',RVA_PAYMENTS_MODE:'sandbox',RVA_PAYMENTS_ENABLED:'true',
   RVA_NMI_SANDBOX_CAD_PROCESSOR_ID:'inert',RVA_NMI_SANDBOX_API_KEY:'inert',
   RVA_NMI_SANDBOX_TOKENIZATION_KEY:'inert',RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY:'inert'
  };
  async function scoped(url,opts){
   if(url===base+'/auth/v1/user'&&opts.headers.Authorization===auth)return send('user');
   const rpc=base+'/rest/v1/rpc/';
   const data=JSON.parse(opts.body);
   if(url===rpc+'production_client_enrollment_state'&&opts.headers.Authorization===auth)
    return send('state',{contact:data.p_contact_id});
   if(opts.headers.Authorization!=='Bearer '+seed)return blocked();
   if(path===list&&url===rpc+'payment_invoice_command'&&data.p_action==='list')
    return send('list',{contact:data.p_data.contact_id,actor:data.p_data.actor_id});
   if(path===create&&url===rpc+'staff_create_cad_enrollment_invoice'&&data.p_mode==='sandbox')
    return send('issue',{...data,plan:body.plan_code});
   return blocked();
  }
  const app=paymentApp({get:key=>env[key]},{fetcher:scoped,nmiProviderFactory:blocked});
  return result(await app.handle(new Request(req.url,{method:'POST',headers:req.headers,body:raw})));
 }catch{return empty(503)}
}
