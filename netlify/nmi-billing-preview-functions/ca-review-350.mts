// Expiring operator on TEST preview 350. No signing, payments, invitations, mail or returned sessions.
import {verify,randomBytes} from 'node:crypto';
import {billingPreviewEnvironment,type NetlifyPreviewContext} from './_shared/environment.mts';
import {acceptanceOrigin} from './_shared/test-identity.mts';
import {hash} from '../functions/_shared/payment-domain.mjs';
import scope from '../../config/nmi-billing-preview.json' with {type:'json'};
export const config={path:'/api/payments/ca-review-350'};
const db='https://nqijwrtgnivvkocwqkmh.supabase.co';
const expires=Date.parse('2026-12-23T01:30:00Z');
const verifyKey="-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAXW5YU+p3OS5g2w2Q5Zf8LiSL1isuiztTtdeyjbYXmD8=\n-----END PUBLIC KEY-----\n";
const template='5b581f7a-dcae-475c-a93f-9dc38a27c7f7';
const version='CA-3M-TEST-20261222.1';
const plan='holistic_foundations_3_month';
const adminId='7e43a0e7-396f-4557-b307-bb379bf8fa46';
const adminMarker='a7d2e0b8-f558-46b0-8a17-1ca8e3869b51';
const headers={'Cache-Control':'no-store','X-Robots-Tag':'noindex'};
const hidden=()=>new Response(null,{status:404,headers});
const isId=(s:unknown)=>typeof s==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(s);
const isDigest=(s:unknown)=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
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
      !['create','save','assign','review'].includes(cmd.action)||!['monthly','prepaid'].includes(cmd.option)||
      Object.keys(cmd).sort().join(',')!==(cmd.action==='review'?'action,agreement,at,deploy,hash,option,user':'action,at,deploy,option')||
      (cmd.action==='review'&&(!isId(cmd.user)||cmd.user===adminId||!isId(cmd.agreement)||!isDigest(cmd.hash))))return hidden();
    env=billingPreviewEnvironment(req,ctx,Netlify.env);
  }catch{return hidden();}
  const api=env.get('RVA_PAYMENTS_SUPABASE_ANON_KEY'),service=env.get('RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY');
  if(!api||!service||env.get('RVA_PAYMENTS_SUPABASE_URL')!==db||env.get('RVA_PAYMENTS_MODE')!=='sandbox'||
     env.get('RVA_PAYMENTS_ORIGIN')!==acceptanceOrigin||env.get('RVA_NMI_SANDBOX_MERCHANT_ID')!=='1376550')return hidden();
  const monthly=cmd.option==='monthly',admin=cmd.action==='save'||cmd.action==='assign';
  const contact=monthly?'e5672155-df21-4df1-adec-4bfd334d0d1e':'93d1fb07-88ea-451a-bd87-0a41ec3b01e3';
  const email=admin?'rva-350-admin-'+adminMarker+'@example.invalid':'rva-350-'+cmd.option+'-'+contact+'@example.invalid';
  const last=admin?'QA350':monthly?'Monthly QA350':'Prepaid QA350';
  const steps:any[]=[],result:any={ok:false,steps};
  const names=['APPROVED','MERCHANT_ID','API_KEY','TOKENIZATION_KEY','WEBHOOK_SIGNING_KEY','CAD_PROCESSOR_ID'];
  result.legacy=names.map(n=>!!Netlify.env.get('RVA_BILLING_NMI_SANDBOX_'+n));
  result.effective=names.map((n,i)=>i===0?Netlify.env.get('RVA_BILLING_NMI_SANDBOX_APPROVED')==='true':!!env.get('RVA_NMI_SANDBOX_'+n));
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
      if(label==='save plan'||label==='assign without mail'){
        const m=data?.message||'';
        if(/^[a-zA-Z_0-9 .()'"-]{1,130}$/.test(m)&&!/[0-9]{6}|[A-Za-z0-9]{30}/.test(m))step.hint=m;
      }
      if(typeof code==='string'&&/^(?:[A-Z0-9]{5}|PGRST[0-9]{3}|[a-z_]{1,38})$/.test(code))step.code=code;
    }
    check(res.ok&&data!==null,'http_or_format');
    return data;
  }
  function same(u:any,id?:string){
    check(isId(u?.id)&&(!id||id===u.id)&&u?.email===email&&u.email_confirmed_at&&!u.phone&&!u.is_anonymous&&
      u.user_metadata?.first_name==='Synthetic'&&u.user_metadata?.last_name===last&&
      (admin?u.id===adminId&&u.app_metadata?.qa_pair_350===adminMarker:
        u.id!==adminId&&u.app_metadata?.qa_ca350===contact&&!u.app_metadata?.qa_pair_350),'identity_scope');
  }
  let jwt:string|undefined;
  try{
    if(cmd.action==='create'){
      const u=await call('create confirmed synthetic payer','/auth/v1/admin/users',service,{
        email,email_confirm:true,password:randomBytes(48).toString('base64url')+'aA1!',
        app_metadata:{qa_ca350:contact},user_metadata:{first_name:'Synthetic',last_name:last}});
      same(u);
      const confirmed=await call('verify synthetic payer','/auth/v1/admin/users/'+u.id,service);
      same(confirmed,u.id);
      result.id=confirmed.id;result.confirmed=true;
    }else{
      const actor=admin?adminId:cmd.user;
      const u=await call('verify pinned identity','/auth/v1/admin/users/'+actor,service);
      same(u,actor);
      const g=await call('generate local challenge','/auth/v1/admin/generate_link',service,{type:'magiclink',email});
      check(g.hashed_token,'missing_challenge');
      const session=await call('verify challenge','/auth/v1/verify',api,{type:'magiclink',token_hash:g.hashed_token});
      jwt=session.access_token;check(jwt,'missing_session');
      const who=await call('verify exact session','/auth/v1/user',api,undefined,jwt);
      same(who,actor);
      const rpc='/rest/v1/rpc/';
      async function idle(label:string){
        const status=await call(label,rpc+'get_my_staff_access',api,{},jwt);
        check(admin?status?.length===1&&status[0].role==='admin'&&status[0].status==='suspended'&&status[0].onboarding_status==='complete':
          Array.isArray(status)&&status.length===0,'staff_scope');
      }
      await idle('verify idle role');
      if(cmd.action==='save'){
        const saved=await call('save plan',rpc+'save_production_client_plan_intent',api,{p_contact_id:contact,p_plan_code:plan},jwt);
        const activation=typeof saved==='string'?saved:saved?.activation_id;
        check(isId(activation)&&(!saved?.plan_code||saved.plan_code===plan)&&(!saved?.contact_id||saved.contact_id===contact)&&
          (!saved?.currency||saved.currency==='CAD')&&(!saved?.amount_cents||saved.amount_cents===9900)&&
          (!saved?.commitment_months||saved.commitment_months===3),'plan_readback');
        result.activation=activation;
      }else if(cmd.action==='assign'){
        const assigned=await call('assign without mail',rpc+'assign_enrollment_agreement',api,{
          p_contact_id:contact,p_agreement_template_id:template,p_merge_values:{},p_send:false},jwt);
        check(isId(assigned),'assignment_readback');
        result.agreement=assigned;
      }else{
        const state=await call('read own onboarding',rpc+'my_onboarding_context',api,{},jwt);
        check(state?.email===email&&state?.enrollments?.length===1&&state?.agreements?.length===1,'onboarding_scope');
        const a=state.enrollments[0],g=state.agreements[0];
        check(isId(a?.activation_id)&&a.program_code==='holistic-foundations'&&a.currency==='CAD'&&a.amount_cents===9900&&
          a.commitment_months===3&&!a.payment_satisfied,'enrollment_scope');
        check(g?.client_agreement_id===cmd.agreement&&g.template_version===version&&g.signer_role==='primary_client'&&
          g.already_signed===false&&g.accepted_signatures===0&&g.required_client_signatures===1,'agreement_scope');
        const content=g.content_text;
        check(typeof content==='string'&&g.content_hash===cmd.hash&&hash(content)===cmd.hash,'document_hash');
        check(!content.includes('{{')&&content.includes('Enrollee: Synthetic '+last)&&content.includes('TEST only')&&
          content.includes('minimum of three months')&&content.includes('monthly rate is CA$99')&&
          content.includes('Good Faith deposit is CA$99')&&content.includes('CA$267 up front')&&
          content.includes(monthly?'Monthly selected':'Prepaid selected')&&
          !content.includes(monthly?'Prepaid selected':'Monthly selected'),'rendered_election');
        result.review={id:g.client_agreement_id,hash:cmd.hash,version,activation:a.activation_id,
          role:'primary_client',election:cmd.option,accepted:0,matched:true};
      }
      if(admin)await idle('verify suspended after operation');
    }
    result.ok=true;
  }catch{result.error=failure||'request_failed';}
  finally{if(jwt)try{await call('local logout','/auth/v1/logout?scope=local',api,{},jwt);}
    catch{result.ok=false;result.error=result.error||'logout_failed';}}
  return Response.json(result,{headers});
}
