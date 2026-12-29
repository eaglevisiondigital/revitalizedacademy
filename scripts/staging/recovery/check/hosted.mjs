// Disconnected rehearsal only. No build proof or default HTTP transport.
// The caller supplies the disposable local database simulation and spec.
import {hash,randomBytes} from 'node:crypto';
import {academyOperations,readAcademy} from '../academy/guard.mjs';
import {alias,letter} from '../mail.mjs';
import {replace,collect,safeSummary,review456Bindings} from '../server.mjs';
const fixed='https://nqijwrtgnivvkocwqkmh.supabase.co';
const digest=v=>hash('sha256',v);
const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const reply=(status,value={})=>Response.json(value,{status,headers:{
  'Cache-Control':'private,no-store','X-Content-Type-Options':'nosniff'}});
const actions=new Set(['login','logout','status','fields','replace','resend','retry','recover','letters',...academyOperations]);
function requireFixture(ok){if(!ok) throw Error('Invalid fixture');}
function exact(obj,...names){
  return !!obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===names.length&&
    names.every(name=>Object.hasOwn(obj,name));
}
function receipt(job){
  const v=letter(job);
  requireFixture(v.subject.startsWith('TEST · ')&&v.subject.endsWith(' · ReVitalized Academy')&&
    v.html.includes('CA$99.00')&&v.html.includes('ReVitalized Academy'));
  if(job.kind==='success')requireFixture(job.receipt_id && v.subject.includes('renewal receipt'));
  else requireFixture(['failure','past_due','resend'].includes(job.kind)&&
    v.html.includes('href="'+alias+'/member/billing/"')&&v.text.includes('Sign in to update'));
  return job.kind;
}
// Strictly fixed fictional outcomes. Never accept an account identifier,
// card number, routing choice, arbitrary fixture outcomes or destinations.
function fixture(c) {
  return {
    async validate({paymentToken}){
      const v=c.version+1;
      requireFixture(v>=1&&v<=3&&paymentToken==='fictional-v'+v);
      return {status:'validated',vaultId:'fixture-v'+v,initialTransactionId:'964560'+v,
        linked:true,queryVerified:true,brand:'Visa',last4:('0'+v).repeat(2),expiryYear:2034,expiryMonth:6};
    },
    async renew({amountCents,vaultId,initialTransactionId}){
      const v=c.kind==='manual'?2:3;
      requireFixture(c.version===v&&amountCents===9900&&vaultId==='fixture-v'+v&&initialTransactionId==='964560'+v);
      return {linked:true,queryVerified:true,...(v===2?{status:'soft',code:'nmi_202',transactionId:'9645620'}:
        {status:'paid',transactionId:'9645621'})};
    }
  };
}
// Check the additional evidence before adapting to the legacy fixture SQL.
function fixtureData(action,data){
  if(action!=='replace_finish'&&action!=='finish')return data;
  requireFixture(data.linked===true&&data.query_verified===true);
  const {id,status,vault_id,initial_transaction,last4,expiry,category,code,amount_cents,currency,transaction_id,query_verified}=data;
  if(action==='replace_finish'){
    requireFixture(status==='success'&&data.brand==='Visa');
    return {id,status,vault_id,initial_transaction,last4,expiry};
  }
  requireFixture(amount_cents===9900&&currency==='CAD');
  if(status==='declined'){
    requireFixture(transaction_id==='9645620');
    return {id,status,category,code,amount_cents,currency};
  }
  requireFixture(status==='success'&&transaction_id==='9645621');
  return {id,status,transaction_id,query_verified,amount_cents,currency};
}
export function exercise({spec,requestDB,ready=()=>503}={}){
  return async (request,context,env)=>{
    try{
      const {deploy,site}=context;
      const {pathname,origin,search}=new URL(request.url);
      const op=pathname.slice('/api/recovery/exercise-'.length);
      if(!spec||typeof requestDB!=='function'||requestDB===globalThis.fetch||
        !/^([a-f0-9]{24})$/.test(deploy?.id)||spec.deploy!==deploy.id||
        site?.id!=='ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06'||deploy.context!=='deploy-preview'||deploy.published!==false||
        origin!=='https://'+deploy.id+'--revitalizedacademy.netlify.app'||search||
        !actions.has(op)||pathname!=='/api/recovery/exercise-'+op||request.method!=='POST'||
        request.headers.get('origin')!==origin||request.headers.get('content-type')!=='application/json'||
        !(spec.until>Date.now()&&spec.until<=Date.now()+600000))return reply(404);
      const auth=request.headers.get('authorization')||'';
      const ticket=request.headers.get('x-review-challenge');
      const role=hex(ticket)?['member','staff'].find(k=>spec[k]===digest(ticket)):null;
      if(!role)return reply(403);
      if(op==='login'?auth!=='':!/^Bearer [a-f0-9]{64}$/.test(auth))return reply(403);
      const token=op==='login'?randomBytes(32).toString('hex'):auth.slice(7);
      const raw=await request.text();
      if(raw.length>1024)return reply(400);
      const data=JSON.parse(raw);
      if(env.get('RVA_BILLING_PREVIEW_SUPABASE_URL')!==fixed||
        !env.get('RVA_PAYMENTS_PREVIEW_ORIGINS')?.split(',').map(s=>s.trim()).includes(alias)||
        env.get('RVA_PAYMENTS_MODE')!=='sandbox'||env.get('RVA_PAYMENTS_ENABLED')!=='true'||
        env.get('RVA_PAYMENT_GATEWAY')!=='nmi'||ready(review456Bindings(env,deploy))!==200)return reply(503);
      const db=env.get('RVA_BILLING_PREVIEW_SUPABASE_SERVICE_ROLE_KEY');
      requireFixture(db==='local-only');
      const rpc=async(action,_actor,p_data)=>{
        const response=await requestDB(fixed+'/rest/v1/rpc/rva_probe456',{
          method:'POST',redirect:'error',credentials:'omit',signal:AbortSignal.timeout(8000),cache:'no-store',
          headers:{'content-type':'application/json',apikey:db,authorization:'Bearer '+db},
          body:JSON.stringify({p_op:action,p_deploy:deploy.id,p_role:action==='login'?role:null,
            p_digest:digest(deploy.id+'|'+role+'|'+token),p_data:fixtureData(action,p_data)})});
        if(response.status===400||response.status===403)return null;
        requireFixture(response.status===200&&!response.redirected);
        return response.json();
      };
      if(op==='login'||op==='logout'){
        if(!exact(data))return reply(400);
        if(!(await rpc(op,null,{}))?.ok)return reply(403);
        return reply(200,op==='login'?{token}:{ok:true});
      }
      const info=await rpc('status',null,{});
      if(!info||info.role!==role)return reply(403);
      const s=safeSummary(info);
      if(academyOperations.includes(op)){
        if(!exact(data))return reply(400);
        const lesson=await readAcademy({op,actor:info.actor,summary:s,rpc});
        return lesson?reply(200,lesson):reply(403);
      }
      if(op==='status')return exact(data)?reply(200,s):reply(400);
      if(role!==( ['retry','resend','letters'].includes(op)?'staff':'member'))return reply(403);
      if(op==='letters'){
        if(!exact(data))return reply(400);
        const jobs=await rpc('letters',null,{});
        return reply(200,{kinds:jobs.map(receipt)});
      }
      if(op==='fields')return exact(data)?reply(200,{gateway:'nmi',mode:'sandbox',fixture:true}):reply(400);
      if(op==='replace'){
        const version=s.card?.version??0;
        if(!exact(data,'token','consent','version')||data.version!==version||!data.consent||
          data.token!=='fictional-v'+(version+1)||!(version<2||version===2&&s.state==='past_due'))return reply(409);
        await replace(rpc,info.actor,data,fixture);
      }else{
        if(!s.prior_decline||data.prior_decline!==s.prior_decline)return reply(409);
        if(op==='resend'){
          if(!exact(data,'prior_decline')||!s.can_resend||!(await rpc(op,info.actor,data))?.ok)return reply(409);
        }else{
          if(!exact(data,'prior_decline','invoice_id','confirm')||data.confirm!==true||
            data.invoice_id!==s.invoice_id||!(op==='retry'?s.can_retry:s.can_recover))return reply(409);
          await collect(rpc,info.actor,{kind:op==='retry'?'manual':'recover',invoice_id:s.invoice_id,
            prior_decline:s.prior_decline},fixture);
        }
      }
      return reply(200,{ok:true});
    }catch{return reply(503);}
  };
}
