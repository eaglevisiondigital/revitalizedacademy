import {randomUUID} from 'node:crypto';
import {validNmiToken} from '../../../netlify/functions/_shared/nmi.mjs';
import {isBuildCheck} from './check/scope.mjs';
import {testGateway,sandboxReadiness} from './gateway.mjs';
import {alias, mailbox, sendApproved} from './mail.mjs';
import stamp from './check/build-proof.mjs';
import {authority,AuthorityHeld,base,site,uuid,account,operations,sandbox,recheckProofInputs} from './authority.mjs';
import {nonbillingProof,proofGuard} from './proof.mjs';
import {emptyProofRequest} from './proof-input.mjs';
import {verifyWebhook} from './webhook.mjs';
import {academyOperations,readAcademy} from './academy/guard.mjs';

const checks=['payment-check','delivery-check'];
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
function backend(env,transport,gate) {
  const anon=env.get('RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY');
  const service=env.get('RVA_BILLING_PREVIEW_SUPABASE_SERVICE_ROLE_KEY');
  requireThat(anon && service && anon!==service && service!==env.get('RVA_RECOVERY456_POLICY_READER'),503,'test_database_unavailable');
  async function request(path,auth,body,privileged=false) {
    await gate.requireOpen();
    const r=await transport(base+path,{method:body?'POST':'GET',redirect:'error',credentials:'omit',
      signal:AbortSignal.timeout(7000),cache:'no-store',headers:{'Content-Type':'application/json',
        apikey:privileged?service:anon,...(auth?{Authorization:auth}:{})},body:body?JSON.stringify(body):undefined});
    if(!r.ok||r.redirected) {
      if(privileged) throw new Closed(r.status===400?409:503,'billing_unavailable');
      throw new Closed(401,'sign_in_required');
    }
    const result=r.status===204?null:await r.json();
    await gate.requireOpen();
    return result;
  }
  return {
    async login(body) {
      shape(body,'email','password');
      requireThat(account(body.email)&&typeof body.password==='string'&&body.password.length>=16&&body.password.length<=128,403,'synthetic_only');
      const target=gate.actor(body.email);
      requireThat(await this.rpc('login_check',target,{})===true,403,'synthetic_only');
      const r=await request('/auth/v1/token?grant_type=password',null,body);
      requireThat(session.test('Bearer '+r?.access_token),401,'sign_in_required');
      return 'Bearer '+r.access_token;
    },
    logout:auth=>request('/auth/v1/logout?scope=local',auth,{}),
    async user(auth) {
      requireThat(session.test(auth),401,'sign_in_required');
      const u=await request('/auth/v1/user',auth);
      requireThat(uuid(u?.id)&&u.email_confirmed_at&&u.is_anonymous===false&&account(u.email),403,'synthetic_only');
      gate.actor(u.email,u.id);
      return u;
    },
    rpc:(action,actor,data)=>request('/rest/v1/rpc/rva_recovery456','Bearer '+service,
      {p_scope:gate.scope,p_action:action,p_actor:actor,p_data:data},true),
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
  const result=x.status==='validated'&&x.linked===true&&x.queryVerified===true&&x.brand?{status:'success',vault_id:x.vaultId,initial_transaction:x.initialTransactionId,brand:x.brand,query_verified:true,linked:true,
    last4:x.last4,expiry:x.expiryYear+'-'+String(x.expiryMonth).padStart(2,'0')}:
    {status:['soft','hard','stop'].includes(x.status)&&x.queryVerified===true?'declined':'unknown'};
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
    Number.isSafeInteger(c.version)&&c.version>0&&Date.parse(c.due_at)<=Date.now()&&
    typeof c.vault_id==='string'&&/^[a-zA-Z0-9_-]{1,64}$/.test(c.vault_id)&&
    typeof c.initial_transaction==='string'&&/^[1-9]\d{0,39}$/.test(c.initial_transaction));
  const x=await provider(c).renew({reference:c.id,amountCents:c.amount_cents,vaultId:c.vault_id,
    initialTransactionId:c.initial_transaction}).catch(()=>({status:'unknown'}));
  let outcome={status:'unknown'};
  if(x.linked===true&&x.queryVerified===true&&typeof x.transactionId==='string'&&
      /^[1-9]\d{0,39}$/.test(x.transactionId)&&x.transactionId!==c.initial_transaction){
    const evidence={transaction_id:x.transactionId,query_verified:true,linked:true,amount_cents:9900,currency:'CAD'};
    if(x.status==='paid')outcome={status:'success',...evidence};
    else if(['soft','hard','stop'].includes(x.status)&&/^nmi_\d{3}$/.test(x.code))
      outcome={status:'declined',category:x.status,code:x.code.slice(4),...evidence};
  }
  // The SQL join accepts either arrival order. A missing signed event leaves
  // this claim locked and pending. It cannot advance access or start a retry.
  const r=await rpc('finish',null,{id:c.id,...outcome});
  requireThat(r?.ok===true&&outcome.status!=='unknown');
  return true;
}

function providerFor(providerFactory,gate,preview,transport,rpc,actor,slot){
  return c=>{
    const recheck=async(step)=>{
      const dependent=step==='sale'?['transaction','webhook']:step==='validate'?['transaction']:[];
      if(['fields','sale','validate'].includes(step))dependent.push('test_mode_status','profile');
      await gate.requireOpen(...[slot,step,...dependent].filter(Boolean));
      requireThat(!c||Date.parse(c.expires_at)>Date.now());
    };
    const authorize=async(step,reference,lookup)=>{
      await recheck(step);
      requireThat((c?.id??null)===reference);
      const ok=await rpc('authorize',actor,{step,id:reference,lookup:lookup??null});
      await recheck(step);
      return ok===true;
    };
    return providerFactory(preview,transport,authorize);
  };
}

// Validate the trusted route context once. A later successful read must
// never erase an earlier interruption on an already bound proof worker.
function routeDeploy(context,build,guard){
  try{
    const deploy=context?.deploy,id=deploy?.id;
    requireThat(context?.site?.id===site && deploy?.context==='deploy-preview' &&
      deploy.published===false && typeof id==='string' && /^[0-9a-f]{24}$/.test(id) &&
      (!guard.hasReader() || id===build.deploy),404,'not_found');
    return {deploy,id};
  }catch(error){
    if(guard.hasReader()) guard.interrupt();
    throw error;
  }
}

export function reviewHandler({transport=fetch,providerFactory=testGateway,build=stamp}={}){
  const observeProof=proofGuard();
  const workerId=randomUUID(); // One per handler instance, never supplied by the caller.
  return async (request,context,env)=>{
    try{
      let deploy,op,machine,inspect;
      try{
        const {origin,pathname,search}=new URL(request.url);
        op=pathname.split('/').at(-1);
        // All recovery paths share this worker. A disposable build has no
        // other route. Reject before consuming an unrelated request body.
        if(op!=='proof' && (observeProof.hasReader() || (build && Object.hasOwn(build,'proofRun')))){
          throw new AuthorityHeld();
        }
        const route=routeDeploy(context,build,observeProof);
        deploy=route.deploy;
        machine=['identity','webhook','tick','deliver','proof'].includes(op);
        inspect=origin==='https://'+route.id+'--revitalizedacademy.netlify.app'&&
          ['ready','status','retry','resend','fields',...academyOperations,...checks].includes(op)&&!request.headers.has('authorization');
        requireThat((origin===alias||inspect)&&!search&&[...operations,...checks,'ready','proof'].includes(op)&&
          pathname==='/api/recovery/'+op&&request.method==='POST',404,'not_found');
        if(op==='proof') observeProof.checkLocalStop(env);
        requireThat((machine?!request.headers.has('origin'):request.headers.get('origin')===origin)&&
          /^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get('content-type')||''),403,'denied');
      }catch(error){
        // Recheck trusted inputs even when routing failed before an
        // operation could be determined. Never bind on this path.
        if(observeProof.hasReader()) recheckProofInputs(env,context,build,observeProof);
        throw error;
      }
      try {
        requireThat(env.get('RVA_BILLING_PREVIEW_SUPABASE_URL')===base,503,'test_database_unavailable');
      } catch(error) {
        // This trusted check precedes the reader. Its failure must also
        // interrupt a concurrent proof, even if the setting is restored.
        if(op==='proof') observeProof.interrupt();
        throw error;
      }
      let body;
      if(op==='proof'){
        const checkBinding=()=>recheckProofInputs(env,context,build,observeProof);
        checkBinding();
        requireThat(request.url===alias+'/api/recovery/proof' && !request.headers.has('cookie'),403,'denied');
        try{
          requireThat(await emptyProofRequest(request,checkBinding),400,'invalid_request');
        }finally{
          checkBinding();
        }
      }else if(op!=='webhook'){
        requireThat(Number(request.headers.get('content-length'))<=2048,413,'invalid_request');
        const raw=await request.text();
        requireThat(Buffer.byteLength(raw)<=2048,413,'invalid_request');
        try{body=JSON.parse(raw);}catch{throw new Closed(400,'invalid_request');}
      }
      const buildCheck=checks.includes(op);
      if(buildCheck) requireThat(inspect&&isBuildCheck(body,deploy.id),404,'not_found');
      // A disposable build has one operator route. No readiness response,
      // billing API, Auth, service role, provider or delivery is reachable.
      if(op==='proof'){
        try{
          let decision;
          try{
            decision=await nonbillingProof(request,env,context,build,transport,workerId,observeProof);
          }finally{recheckProofInputs(env,context,build,observeProof);}
          const {status,body:result}=decision;
          if(status===200) observeProof.checkFinalGrant(result.reads.at(-1));
          return respond(result,status);
        }catch{throw new Closed(403,'held');}
      }
      requireThat(!(build && Object.hasOwn(build,'proofRun')) &&
        env.get('RVA_RECOVERY456_DISPOSABLE_RUN')===undefined,403,'held');
      const preview=review456Bindings(env,deploy);
      if(op==='ready'||buildCheck){
        if(!buildCheck) shape(body);
        // This local liveness response confers no operating authority.
        requireThat(env.get('RVA_PAYMENTS_PREVIEW_ORIGINS')?.split(',').map(x=>x.trim()).includes(alias),
          403,'review_origin_unapproved');
        requireThat(sandbox(env),503,'sandbox_unavailable');
        if(op==='payment-check'){
          const status=sandboxReadiness(preview);
          return respond({ready:status===200},status);
        }
        if(op==='delivery-check'){
          try { mailbox(preview); } catch { return respond({ready:false},424); }
        }
        return respond({ready:true});
      }
      let auth=request.headers.get('authorization')||'',actor=null,s;
      if(!machine&&op!=='login')requireThat(session.test(auth),401,'sign_in_required');
      requireThat(!inspect&&sandbox(env),503,'sandbox_unavailable');
      let gate;
      try{gate=await authority(env,context,build,op,transport);}catch{throw new Closed(403,'held');}
      const api=backend(env,transport,gate),rpc=api.rpc;
      if(op==='webhook'){
        requireThat(!auth,403,'denied');
        const event=await verifyWebhook(request,preview);
        requireThat((await rpc('webhook',null,event))?.ok===true);
        return respond({ok:true});
      }
      if(op==='identity'||op==='deliver'){
        gate.operator(request);
        shape(body);
        if(op==='identity'){
          await gate.requireOpen('test_mode_status','profile');
          requireThat(await rpc('identity',null,{})===true);
          const provider=providerFor(providerFactory,gate,preview,transport,rpc,null)();
          requireThat((await provider.identity())?.verified===true);
          requireThat(await rpc('identity_finish',null,{})===true);
        }else{
          await gate.requireOpen('mail_claim','mail_send');
          const grant=gate.delivery();
          const scope=await rpc('mail_select',null,grant);
          requireThat(Object.keys(grant).every(key=>scope?.[key]===grant[key]));
          const authorized=async(step,chosen)=>{
            await gate.requireOpen('mail_claim','mail_send');
            const ok=await rpc('mail_authorize',null,{step,...chosen});
            await gate.requireOpen('mail_claim','mail_send');
            return ok===true;
          };
          requireThat(await sendApproved(rpc,preview,transport,scope,authorized));
        }
        return respond({ok:true});
      }
      if(op==='tick'){
        shape(body,'token');
        requireThat(!auth&&typeof body.token==='string'&&/^[a-f0-9]{64}$/.test(body.token)&&
          await rpc('tick',null,body)===true,403,'denied');
        const due=await rpc('due',null,{});
        if(due){
          requireThat([0,3,7].includes(due.slot));
          const slot='day'+due.slot;
          await gate.requireOpen(slot,'sale','transaction','webhook','test_mode_status','profile');
          await collect(rpc,null,{kind:'auto',invoice_id:due.invoice_id,prior_decline:due.prior_decline},
            providerFor(providerFactory,gate,preview,transport,rpc,null,slot));
        }
        return respond({ok:true});
      }
      if(op==='login'){
        requireThat(!auth,403,'denied');
        auth=await api.login(body);
      }
      const user=await api.user(auth);
      actor=user.id;
      if(op==='login')requireThat(user.email===body.email,403,'denied');
      if(op==='logout'){shape(body);await api.logout(auth);return respond({ok:true});}
      s=safeSummary(await rpc('status',actor,{}));
      requireThat(user.email.startsWith(s.role==='staff'?'financial-':'member-'),403,'denied');
      if(op==='login') return respond({token:auth.slice(7)});
      if(op==='status'){shape(body);return respond(s);}
      if(academyOperations.includes(op)){
        shape(body);
        const result=await readAcademy({op,actor,summary:s,rpc});
        requireThat(result,403,'billing_only');
        return respond(result);
      }
      requireThat(s.role===(['resend','retry'].includes(op)?'staff':'member'),403,'denied');
      const provider=providerFor(providerFactory,gate,preview,transport,rpc,actor);
      if(op==='fields'){
        shape(body);
        await gate.requireOpen('test_mode_status','profile');
        requireThat(await rpc('fields',actor,{})===true);
        const form=await provider().cardForm();
        await gate.requireOpen('fields','test_mode_status','profile');
        return respond(form);
      }
      if(op==='replace'){
        await gate.requireOpen('validate','transaction','test_mode_status','profile');
        await replace(rpc,actor,body,provider);
      }else if(op==='resend'){
        shape(body,'prior_decline');
        requireThat(s.can_resend&&uuid(body.prior_decline)&&body.prior_decline===s.prior_decline);
        requireThat((await rpc('resend',actor,body))?.ok===true);
      }else{
        shape(body,'prior_decline','invoice_id','confirm');
        requireThat(body.confirm===true&&uuid(body.prior_decline)&&s.prior_decline===body.prior_decline&&
          s.invoice_id===body.invoice_id&&(op==='retry'?s.can_retry:s.can_recover));
        await gate.requireOpen('sale','transaction','webhook','test_mode_status','profile');
        await collect(rpc,actor,{kind:op==='retry'?'manual':'recover',invoice_id:s.invoice_id,
          prior_decline:s.prior_decline},provider);
      }
      return respond({ok:true});
    }catch(e){
      if(e instanceof AuthorityHeld) return respond({code:'held'},403);
      return e instanceof Closed?respond({code:e.code},e.status):respond({code:'unavailable'},503);
    }
  };
}

// The local, disconnected rehearsal imports these pure helpers.
export {collect,replace,review456Bindings,safeSummary};
