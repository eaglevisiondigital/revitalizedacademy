import {randomUUID} from 'node:crypto';
import {validNmiToken} from '../../../netlify/functions/_shared/nmi.mjs';
import {isBuildCheck} from './check/scope.mjs';
import {testGateway,sandboxReadiness} from './gateway.mjs';
import {alias, mailbox, sendNext} from './mail.mjs';
import {academyOperations,readAcademy} from './academy/guard.mjs';

const base='https://nqijwrtgnivvkocwqkmh.supabase.co';
const site='ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06';
const checks=['payment-check','delivery-check'];
const operations=[...checks,'ready','login','logout','status',...academyOperations,'replace','fields','retry','resend','recover','tick'];
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const account=v=>typeof v==='string'&&/^(member|financial)-[a-f0-9]{16}@recovery456\.invalid$/.test(v);
const session=/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/;
const headers={'Cache-Control':'private,no-store','Content-Type':'application/json','X-Content-Type-Options':'nosniff'};
const respond=(value,status=200)=>Response.json(value,{headers,status});
class Closed extends Error {constructor(status,code){super('Unavailable');this.status=status;this.code=code;}}
function requireThat(ok,status=409,code='check_history'){if(!ok) throw new Closed(status,code);}
function shape(obj,...keys){
  requireThat(obj && typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===keys.length&&
    keys.every(k=>Object.hasOwn(obj,k)),400,'invalid_request');
}

// Supabase Auth validates the member or staff session. The database assigns
// the account and role. No actor, amount, timing, method ID or mail address is
// taken from a browser. Anonymous and unrelated users never reach billing.
function backend(env,transport) {
  const anon=env.get('RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY');
  const service=env.get('RVA_BILLING_PREVIEW_SUPABASE_SERVICE_ROLE_KEY');
  requireThat(anon && service && anon!==service,503,'test_database_unavailable');
  async function request(path,auth,body,privileged=false) {
    const r=await transport(base+path,{method:body?'POST':'GET',redirect:'error',credentials:'omit',
      signal:AbortSignal.timeout(7000),cache:'no-store',headers:{'Content-Type':'application/json',
        apikey:privileged?service:anon,...(auth?{Authorization:auth}:{})},body:body?JSON.stringify(body):undefined});
    if(!r.ok||r.redirected) {
      if(privileged) throw new Closed(r.status===400?409:503,'billing_unavailable');
      throw new Closed(401,'sign_in_required');
    }
    return r.status===204?null:r.json();
  }
  return {
    async login(body) {
      shape(body,'email','password');
      requireThat(account(body.email)&&typeof body.password==='string'&&body.password.length>=16&&body.password.length<=128,403,'synthetic_only');
      const r=await request('/auth/v1/token?grant_type=password',null,body);
      requireThat(session.test('Bearer '+r?.access_token),401,'sign_in_required');
      return 'Bearer '+r.access_token;
    },
    logout:auth=>request('/auth/v1/logout?scope=local',auth,{}),
    async user(auth) {
      requireThat(session.test(auth),401,'sign_in_required');
      const u=await request('/auth/v1/user',auth);
      requireThat(uuid(u?.id)&&u.email_confirmed_at&&u.is_anonymous===false&&account(u.email),403,'synthetic_only');
      return u.id;
    },
    rpc:(action,actor,data)=>request('/rest/v1/rpc/rva_recovery26','Bearer '+service,
      {p_action:action,p_actor:actor,p_data:data},true),
    tick:(token,deploy)=>request('/rest/v1/rpc/rva_recovery26_tick','Bearer '+service,
      {p_token:token,p_deploy:deploy},true),
  };
}
// DT approved this selector for the isolated #456 review only. This adapter
// runs after the site, origin, deploy, database, and sandbox checks. Both
// readiness and member operations take the same route without reading or
// mutating the shared preview selector or using a different review's key.
function review456Bindings(env,deploy) {
  return Object.freeze({get(name) {
    if(name==='CONTEXT') return deploy.context;
    if(name==='RVA_RECOVERY456_CAD_SELECTOR') return 'ccprocessora';
    return env.get(name);
  }});
}

function safeSummary(s) {
  requireThat(['member','staff'].includes(s?.role)&&s.currency==='CAD'&&s.amount_cents===9900&&uuid(s.invoice_id));
  const pick=(obj,keys)=>Object.fromEntries(keys.split(' ').map(k=>[k,obj[k]]));
  return {...pick(s,'role state accelerated paid_access invoice_id amount_cents currency due_at next_retry_at prior_decline can_recover can_retry can_resend'),
    card:s.card?pick(s.card,'last4 version expiry'):null,
    history:s.history.map(row=>pick(row,'id invoice_id at status amount_cents currency kind receipt_id last4 due_at')),
    notices:s.notices.map(row=>pick(row,'id at status kind'))};
}

function checkClaim(c){
  const remaining=Date.parse(c?.expires_at)-Date.now();
  requireThat(uuid(c?.id)&&uuid(c.invoice_id)&&c.amount_cents===9900&&c.currency==='CAD'&&c.merchant==='1376550'&&
    c.processor==='ccprocessora'&&remaining>0&&remaining<=125000);
}
async function replace(rpc,actor,body,provider) {
  shape(body,'token','consent','version');
  requireThat(body.consent===true&&Number.isSafeInteger(body.version)&&body.version>=0&&
    validNmiToken(body.token)&&/[a-z]/i.test(body.token),400,'invalid_request');
  const c=await rpc('replace_claim',actor,{version:body.version,request_id:randomUUID(),consent:true});
  checkClaim(c);
  requireThat(c.version===body.version);
  const x=await provider(c).validate({reference:c.id,paymentToken:body.token}).catch(()=>({status:'unknown'}));
  const result=x.status==='validated'?{status:'success',vault_id:x.vaultId,initial_transaction:x.initialTransactionId,
    last4:x.last4,expiry:x.expiryYear+'-'+String(x.expiryMonth).padStart(2,'0')}:
    {status:['soft','hard','stop'].includes(x.status)?'declined':'unknown'};
  const confirmed=await rpc('replace_finish',null,{id:c.id,...result});
  requireThat(confirmed?.ok===true&&result.status==='success');
}

// Exactly one request may consume a due slot. Every non-terminal transport
// result freezes the cycle, including a dropped response after submission.
async function collect(rpc,actor,data,provider){
  const c=await rpc('claim',actor,data);
  if(!c&&data.kind==='auto') return false;
  checkClaim(c);
  requireThat(c.kind===data.kind&&c.invoice_id===data.invoice_id&&c.prior_decline===data.prior_decline&&
    c.version>0&&Date.parse(c.due_at)<=Date.now());
  const x=await provider(c).renew({reference:c.id,amountCents:c.amount_cents,vaultId:c.vault_id,
    initialTransactionId:c.initial_transaction}).catch(()=>({status:'unknown'}));
  let outcome={status:'unknown'};
  if(x.status==='paid'&&/^[1-9]\d{0,39}$/.test(x.transactionId)&&x.transactionId!==c.initial_transaction)
    outcome={status:'success',query_verified:true,transaction_id:x.transactionId,amount_cents:9900,currency:'CAD'};
  else if(['soft','hard','stop'].includes(x.status)&&/^nmi_\d{3}$/.test(x.code))
    outcome={status:'declined',category:x.status,code:x.code.slice(4)};
  const r=await rpc('finish',null,{id:c.id,...outcome});
  requireThat(r?.ok===true&&outcome.status!=='unknown');
  return true;
}

export function reviewHandler({transport=fetch,providerFactory=testGateway,mailboxCheck=mailbox}={}){
  return async (request,context,env)=>{
    try{
      const {origin,pathname,search}=new URL(request.url), deploy=context?.deploy;
      const op=pathname.split('/').at(-1);
      // Immutable builds support only anonymous readiness and denial checks.
      const inspect=origin==='https://'+deploy?.id+'--revitalizedacademy.netlify.app'&&
        ['ready','status','retry','resend','fields',...academyOperations,...checks].includes(op)&&!request.headers.has('authorization');
      requireThat(context?.site?.id===site&&deploy?.context==='deploy-preview'&&deploy.published===false&&
        /^[0-9a-f]{24}$/.test(deploy.id)&&(origin===alias||inspect)&&!search&&operations.includes(op)&&
        pathname==='/api/recovery/'+op&&request.method==='POST',404,'not_found');
      requireThat((op==='tick'?!request.headers.has('origin'):request.headers.get('origin')===origin)&&
        /^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''),403,'denied');
      requireThat(env.get('RVA_BILLING_PREVIEW_SUPABASE_URL')===base,503,'test_database_unavailable');
      const raw=await request.text();
      requireThat(raw.length<=2048,413,'invalid_request');
      let body;
      try{body=JSON.parse(raw);}catch{throw new Closed(400,'invalid_request');}
      const buildCheck=checks.includes(op);
      if(buildCheck) requireThat(inspect&&isBuildCheck(body,deploy.id),404,'not_found');
      const api=backend(env,transport),rpc=api.rpc;
      if(op==='ready'||buildCheck){
        if(!buildCheck) shape(body);
        // Only the public review's availability. No provider call or identifiers.
        requireThat(env.get('RVA_PAYMENTS_PREVIEW_ORIGINS')?.split(',').map(x=>x.trim()).includes(alias),
          403,'review_origin_unapproved');
        requireThat(env.get('RVA_PAYMENTS_MODE')==='sandbox'&&env.get('RVA_PAYMENT_GATEWAY')==='nmi'&&
          env.get('RVA_PAYMENTS_ENABLED')==='true',503,'sandbox_unavailable');
        if(op==='payment-check'){
          const status=sandboxReadiness(review456Bindings(env,deploy));
          return respond({ready:status===200},status);
        }
        if(op==='delivery-check'){
          try { mailbox(env); } catch { return respond({ready:false},424); }
        }
        return respond({ready:true});
      }
      let auth=request.headers.get('authorization')||'',actor=null,s;
      if(op==='tick'){
        shape(body,'token');
        requireThat(typeof body.token==='string'&&/^[a-f0-9]{64}$/.test(body.token)&&
          await api.tick(body.token,deploy.id)===true,403,'denied');
      }else{
        if(op==='login') auth=await api.login(body);
        actor=await api.user(auth);
        if(op==='logout'){shape(body);await api.logout(auth);return respond({ok:true});}
        s=safeSummary(await rpc('status',actor,{}));
        if(op==='login') return respond({token:auth.slice(7)});
        if(op==='status'){shape(body);return respond(s);}
        if(academyOperations.includes(op)){
          shape(body);
          const result=await readAcademy({op,actor,summary:s,rpc});
          requireThat(result,403,'billing_only');
          return respond(result);
        }
        requireThat(s.role===(['resend','retry'].includes(op)?'staff':'member'),403,'denied');
      }

      // A branch-specific TEST approval is required independently of the #350
      // harness. Never infer this approval from a base review or a user header.
      requireThat(env.get('RVA_PAYMENTS_PREVIEW_ORIGINS')?.split(',').map(x=>x.trim()).includes(alias),
        503,'review_origin_unapproved');
      requireThat(env.get('RVA_PAYMENTS_MODE')==='sandbox'&&env.get('RVA_PAYMENT_GATEWAY')==='nmi'&&
        env.get('RVA_PAYMENTS_ENABLED')==='true',503,'sandbox_unavailable');
      const preview=review456Bindings(env,deploy);
      const provider=c=>providerFactory(preview,transport,()=>!c||Date.parse(c.expires_at)>Date.now());
      if(op==='fields'){
        shape(body);
        return respond(await provider().cardForm());
      }
      if(op==='replace'){
        await replace(rpc,actor,body,provider);
        return respond({ok:true});
      }
      mailboxCheck(env);
      if(op==='resend'){
        shape(body,'prior_decline');
        requireThat(s.can_resend&&uuid(body.prior_decline)&&body.prior_decline===s.prior_decline);
        requireThat((await rpc('resend',actor,body))?.ok===true);
      } else if(op==='tick'){
        await rpc('screen_expiry',null,{});
        const due=await rpc('due',null,{});
        if(due) await collect(rpc,null,{kind:'auto',invoice_id:due.invoice_id,prior_decline:due.prior_decline},provider);
      } else {
        shape(body,'prior_decline','invoice_id','confirm');
        requireThat(body.confirm===true&&uuid(body.prior_decline)&&s.prior_decline===body.prior_decline&&
          s.invoice_id===body.invoice_id&&(op==='retry'?s.can_retry:s.can_recover));
        await collect(rpc,actor,{kind:op==='retry'?'manual':'recover',invoice_id:s.invoice_id,prior_decline:s.prior_decline},provider);
      }
      // The durable outbox remains independent of the payment result.
      await sendNext(rpc,env,transport).catch(()=>{});
      return respond({ok:true});
    }catch(e){
      return e instanceof Closed?respond({code:e.code},e.status):respond({code:'unavailable'},503);
    }
  };
}

// Reuse the claim validation and member-safe responses in the isolated build checks.
export {collect,replace,review456Bindings,safeSummary};
