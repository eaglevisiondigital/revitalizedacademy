// One approved CONTACT ONLY, via the existing synthetic TEST Administrator.
// Signed operator request, preview- and deployment-bound. No returned credentials.
import {verify} from 'node:crypto';
import {billingPreviewEnvironment,type NetlifyPreviewContext} from './_shared/environment.mts';
import {hash} from '../functions/_shared/payment-domain.mjs';
import scope from '../../config/nmi-billing-preview.json' with {type:'json'};
export const config={path:'/api/payments/test-client-350'};
const db='https://nqijwrtgnivvkocwqkmh.supabase.co';
const expires=Date.parse('2026-12-23T04:20:00Z');
const verifyKey="-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAa/kMQEMNxQmKrTkbn24SkbmY7VOKyCsSaDEnguMD4gE=\n-----END PUBLIC KEY-----\n";
const acceptanceOrigin='https://deploy-preview-350--revitalizedacademy.netlify.app';
const clientDigest='e9a6cc6aea46d9dd7479abce7c4e621c2238dd9ba2ca06a6f82ccc6020fa5763';
const requestId='1adc17fa-2d51-43b2-b727-93df2b3fc3b9';
const adminId='7e43a0e7-396f-4557-b307-bb379bf8fa46';
const adminMarker='a7d2e0b8-f558-46b0-8a17-1ca8e3869b51';
const headers={'Cache-Control':'no-store','X-Robots-Tag':'noindex'};
const hidden=()=>new Response(null,{status:404,headers});
const isId=(s:unknown)=>typeof s==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(s);

export default async function run(req:Request,ctx:NetlifyPreviewContext){
  if(req.method!=='POST'||req.url!==acceptanceOrigin+config.path||req.headers.get('origin')!==acceptanceOrigin||
     !ctx.deploy?.id||Date.now()>=expires||Number(req.headers.get('content-length'))>1024||
     scope.acceptance.review!=='350'||scope.acceptance.branch!=='codex/rva-acceptance-payments-20261215')return hidden();
  const body=await req.text();
  let cmd,env;
  try{
    if(body.length>1024||!verify(null,Buffer.from(body),verifyKey,Buffer.from(req.headers.get('x-proof')||'','base64url')))return hidden();
    cmd=JSON.parse(body);
    if(cmd.deploy!==ctx.deploy.id||!Number.isSafeInteger(cmd.at)||Math.abs(Date.now()-cmd.at)>30000||

      cmd.requestId!==requestId || hash(JSON.stringify(cmd.payload))!==clientDigest ||
      Object.keys(cmd).sort().join(',')!=='at,deploy,payload,requestId')return hidden();
    env=billingPreviewEnvironment(req,ctx,Netlify.env);
  }catch{return hidden();}
  const api=env.get('RVA_PAYMENTS_SUPABASE_ANON_KEY'),service=env.get('RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY');
  if(!api||!service||env.get('RVA_PAYMENTS_SUPABASE_URL')!==db||env.get('RVA_PAYMENTS_MODE')!=='sandbox'||
     env.get('RVA_PAYMENTS_ORIGIN')!==acceptanceOrigin||env.get('RVA_NMI_SANDBOX_MERCHANT_ID')!=='1376550')return hidden();

  const email='rva-350-admin-'+adminMarker+'@example.invalid';
  const steps:any[]=[],result:any={ok:false,steps};
  let failure='';
  function check(pass:unknown,reason:string):asserts pass {if(!pass){failure=reason;throw Error();}}
  async function call(label:string,path:string,key:string,payload?:object,bearer?:string){
    if(!path.startsWith('/auth/v1/logout'))check(Date.now()<expires,'expired');
    const step:any={label,time:new Date().toISOString()};
    steps.push(step);
    const res=await fetch(db+path,{method:payload?'POST':'GET',redirect:'error',credentials:'omit',cache:'no-store',
      headers:{apikey:key,'Content-Type':'application/json',
        ...(bearer?{Authorization:'Bearer '+bearer}:key.startsWith('eyJ')?{Authorization:'Bearer '+key}:{})},
      ...(payload&&{body:JSON.stringify(payload)}),signal:AbortSignal.timeout(6000)});
    step.status=res.status;
    const ref=res.headers.get('sb-request-id');
    if(isId(ref))step.ref=ref;
    const data=res.status===204?{}:await res.json().catch(()=>null);
    if(!res.ok){
      const code=data?.error_code??data?.code;
      if(label==='create client'){
        const m=data?.message||'';
        if(/^[a-zA-Z_0-9 .()'"-]{1,130}$/.test(m)&&!/[0-9]{6}|[A-Za-z0-9]{30}/.test(m))step.hint=m;
      }
      if(typeof code==='string'&&/^(?:[A-Z0-9]{5}|PGRST[0-9]{3}|[a-z_]{1,38})$/.test(code))step.code=code;
    }
    check(res.ok&&data!==null,'http_or_format');
    return data;
  }

  function same(u:any,actor:string){
    check(actor===adminId&&u?.id===adminId&&u.email===email&&u.email_confirmed_at&&!u.phone&&!u.is_anonymous&&
      u.user_metadata?.first_name==='Synthetic'&&u.user_metadata?.last_name==='QA350'&&
      u.app_metadata?.qa_pair_350===adminMarker,'identity_scope');
  }
  let jwt:string|undefined;
  try{
      const actor=adminId;
      const u=await call('verify pinned identity','/auth/v1/admin/users/'+actor,service);
      same(u,actor);
      const g=await call('generate local challenge','/auth/v1/admin/generate_link',service,{type:'magiclink',email});
      check(g.hashed_token,'missing_challenge');
      const session=await call('verify challenge','/auth/v1/verify',api,{type:'magiclink',token_hash:g.hashed_token});
      jwt=session.access_token;check(jwt,'missing_session');
      const who=await call('verify exact session','/auth/v1/user',api,undefined,jwt);
      same(who,actor);
      const rpc='/rest/v1/rpc/';

      const state=await call('confirm active role',rpc+'get_my_staff_access',api,{},jwt);
      check(state?.length===1&&state[0].role==='admin'&&state[0].status==='active'&&
         state[0].onboarding_status==='complete','active admin only');
      const contact=await call('create client',rpc+'create_production_client',api,
        {p_request_id:requestId,p_payload:cmd.payload},jwt);
      check(isId(contact),'contact expected');
      result.contact=contact;
    result.ok=true;
  }catch{result.error=failure||'request_failed';}
  finally{if(jwt)try{await call('local logout','/auth/v1/logout?scope=local',api,{},jwt);}
    catch{result.ok=false;result.error=result.error||'logout_failed';}}
  return Response.json(result,{headers});
}
