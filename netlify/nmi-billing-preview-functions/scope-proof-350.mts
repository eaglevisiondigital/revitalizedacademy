// Ephemeral, signed TEST provisioning check. Fixed subject, no mail, payments or returned session.
import {verify,randomBytes} from 'node:crypto';
import {billingPreviewEnvironment,type NetlifyPreviewContext} from './_shared/environment.mts';
import {acceptanceOrigin} from './_shared/test-identity.mts';
import {hash} from '../functions/_shared/payment-domain.mjs';
export const config={path:'/api/payments/test-scope-350'};
const db='https://nqijwrtgnivvkocwqkmh.supabase.co';
const expires=Date.parse('2026-12-22T23:15:00Z');
const verifyKey="-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAIYQBJVdC6UsDuK66OAjWHV5rZH+rhY+7ty6DCEjGRoA=\n-----END PUBLIC KEY-----\n";
const subjectHash='e37e88569b6d5410882aa7b216734c2fea4699afc7234b2be80fd70e12a91c2b';
const marker='a7d2e0b8-f558-46b0-8a17-1ca8e3869b51';
const contacts=['e5672155-df21-4df1-adec-4bfd334d0d1e','93d1fb07-88ea-451a-bd87-0a41ec3b01e3'];
const headers={'Cache-Control':'no-store','X-Robots-Tag':'noindex'};
const hidden=()=>new Response(null,{status:404,headers});
function expect(pass:unknown): asserts pass {if(!pass)throw Error();}
export default async function run(req:Request,ctx:NetlifyPreviewContext){
  if(req.method!=='POST'||req.url!==acceptanceOrigin+config.path||req.headers.get('origin')!==acceptanceOrigin||
    !ctx.deploy?.id||Date.now()>=expires||Number(req.headers.get('content-length'))>1024)return hidden();
  const body=await req.text();
  if(body.length>1024||!verify(null,Buffer.from(body),verifyKey,Buffer.from(req.headers.get('x-proof')||'','base64url')))return hidden();
  const cmd=JSON.parse(body);
  if(cmd.deploy!==ctx.deploy.id||!Number.isSafeInteger(cmd.at)||Math.abs(Date.now()-cmd.at)>30000||
    !['create','check'].includes(cmd.action)||typeof cmd.email!=='string'||hash(cmd.email)!==subjectHash||
    !/^rva-350-admin-[a-f0-9-]{36}@example\.invalid$/.test(cmd.email))return hidden();
  const env=billingPreviewEnvironment(req,ctx,Netlify.env);
  const api=env.get('RVA_PAYMENTS_SUPABASE_ANON_KEY'),service=env.get('RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY');
  if(!api||!service||env.get('RVA_PAYMENTS_SUPABASE_URL')!==db||env.get('RVA_PAYMENTS_MODE')!=='sandbox'||
    env.get('RVA_PAYMENTS_ORIGIN')!==acceptanceOrigin||env.get('RVA_NMI_SANDBOX_MERCHANT_ID')!=='1376550')return hidden();
  const steps:any[]=[],result:any={ok:false,steps};
  const suffixes=['APPROVED','MERCHANT_ID','API_KEY','TOKENIZATION_KEY','WEBHOOK_SIGNING_KEY','CAD_PROCESSOR_ID'];
  result.legacy=suffixes.map(s=>!!Netlify.env.get('RVA_BILLING_NMI_SANDBOX_'+s));
  result.runtime=suffixes.map((s,i)=>i===0?Netlify.env.get('RVA_BILLING_NMI_SANDBOX_APPROVED')==='true':!!env.get('RVA_NMI_SANDBOX_'+s));
  async function call(label:string,path:string,key:string,payload?:object,bearer?:string,denied=false){
    const res=await fetch(db+path,{method:payload?'POST':'GET',redirect:'error',credentials:'omit',cache:'no-store',
      headers:{apikey:key,'Content-Type':'application/json',
        ...(bearer?{Authorization:'Bearer '+bearer}:key.startsWith('eyJ')?{Authorization:'Bearer '+key}:{})},
      ...(payload&&{body:JSON.stringify(payload)}),signal:AbortSignal.timeout(6000)});
    const data=res.status===204?{}:await res.json().catch(()=>null);
    steps.push({label,status:res.status,time:new Date().toISOString(),ref:res.headers.get('sb-request-id'),
      ...(!res.ok&&{code:(data?.error_code??data?.code??'').toString().slice(0,48)})});
    if(denied){expect(res.status===403&&data?.code==='42501');return {};}
    expect(res.ok&&data!==null);return data;
  }
  function same(u:any){
    expect(u?.id&&u?.email===cmd.email&&u.email_confirmed_at&&!u.phone&&!u.is_anonymous&&
      u.app_metadata?.qa_pair_350===marker&&u.user_metadata?.first_name==='Synthetic'&&u.user_metadata?.last_name==='QA350');
  }
  let jwt:string|undefined;
  try {
    if(cmd.action==='create'){
      const u=await call('create confirmed QA subject','/auth/v1/admin/users',service,{email:cmd.email,email_confirm:true,
        password:randomBytes(48).toString('base64url')+'aA1!',
        app_metadata:{qa_pair_350:marker},user_metadata:{first_name:'Synthetic',last_name:'QA350'}});
      same(u);
      const checked=await call('verify exact new identity','/auth/v1/admin/users/'+u.id,service);
      same(checked);expect(u.id===checked.id);
      result.id=checked.id;result.confirmed=true;
    }else{
      expect(/^[a-f0-9-]{36}$/.test(cmd.id));
      const u=await call('verified subject','/auth/v1/admin/users/'+cmd.id,service);same(u);expect(u.id===cmd.id);
      const g=await call('create local sign-in challenge','/auth/v1/admin/generate_link',service,{type:'magiclink',email:cmd.email});
      expect(g.hashed_token);
      const session=await call('sign in','/auth/v1/verify',api,{type:'magiclink',token_hash:g.hashed_token});
      jwt=session.access_token;expect(jwt);
      const who=await call('verified session','/auth/v1/user',api,undefined,jwt);same(who);expect(who.id===cmd.id);
      const rpc='/rest/v1/rpc/';
      const status=await call('normal staff status at rest',rpc+'get_my_staff_access',api,{},jwt);
      expect(status?.length===1&&status[0].role==='admin'&&status[0].status==='suspended'&&status[0].onboarding_status==='complete');
      // The October TEST branch does not expose this routine to authenticated.
      // Check effective grants inside the confined RPC and by operator read-back.
      await call('direct permission list denied',rpc+'my_staff_permissions',api,{},jwt,true);
      const route=rpc+'billing_pair_review_350';
      const unrelated='b3d714f1-99b2-430d-aa8c-6399449e6360';
      await call('unassigned contact denied',route,api,{p_contact_id:unrelated},jwt,true);
      const other=await call('unrelated contact visibility','/rest/v1/contacts?select=id&id=eq.'+unrelated,api,undefined,jwt);
      const members=await call('unrelated membership visibility','/rest/v1/client_memberships?select=id&primary_contact_id=eq.'+unrelated,api,undefined,jwt);
      expect(other?.length===0&&members?.length===0);
      for(const contact of contacts){
        const response=await call('scoped enrollment review',route,api,{p_contact_id:contact},jwt);
        expect(response.contact===contact&&response.role==='admin'&&response.authorized===true&&response.scope==='assigned');
        steps.push({label:'read-back',...response});
      }
      const done=await call('access returned to idle',rpc+'get_my_staff_access',api,{},jwt);
      expect(done[0]?.status==='suspended');result.confirmed=true;
    }
    result.ok=true;
  }catch{result.ok=false;}
  finally{
    if(jwt)try{await call('local logout','/auth/v1/logout?scope=local',api,{},jwt);}catch{result.ok=false;}
  }
  return Response.json(result,{headers});
}
