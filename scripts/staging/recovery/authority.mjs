// This module is included only by the #456 preview function. A build stamp,
// an unexpired server policy, and the corresponding DB exercise are required.
// No wildcard, implicit approval, request override or shared setting fallback.
import {hash, randomUUID, timingSafeEqual} from 'node:crypto';
import {academyOperations} from './academy/guard.mjs';
import {alias} from './mail.mjs';

export const base='https://nqijwrtgnivvkocwqkmh.supabase.co';
export const site='ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06';
export const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v)&&/[1-9a-f]/.test(v);
export const account=v=>typeof v==='string'&&/^(member|financial)-[a-f0-9]{16}@recovery456\.invalid$/.test(v);
export const operations=['login','logout','status',...academyOperations,'fields','replace','retry',
  'recover','tick','resend','identity','webhook','deliver'];
const permissions=new Set([...operations,'day0','day3','day7','test_mode_status','profile','validate',
  'sale','transaction','vault','mail_claim','mail_send']);
const date=value=>typeof value==='string'&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString()===value;
function insist(value){if(!value) throw Error('Permission denied');}

export function sandbox(env){
  return env.get('RVA_BILLING_PREVIEW_SUPABASE_URL')===base &&
    env.get('RVA_PAYMENTS_PREVIEW_ORIGINS')?.split(',').map(v=>v.trim()).includes(alias) &&
    env.get('RVA_PAYMENTS_MODE')==='sandbox'&&env.get('RVA_PAYMENT_GATEWAY')==='nmi'&&
    env.get('RVA_PAYMENTS_ENABLED')==='true';
}

// Neither issuer nor recipient can grant permission through a browser.
// A policy change during a request invalidates it, even when less restrictive.
export function authority(env,context,build,op){
  const source=env.get('RVA_RECOVERY456_POLICY');
  insist(typeof source==='string'&&source.length<=8192);
  const policy=JSON.parse(source);
  const {head,deploy,exercise_id,starts_at,expires_at,allow,actors}=policy;
  insist(build&&build.head===head&&build.deploy===deploy&&/^[a-f0-9]{40}$/.test(head)&&
    /^[a-f0-9]{24}$/.test(deploy)&&uuid(exercise_id)&&operations.includes(op)&&
    date(starts_at)&&date(expires_at)&&allow&&typeof allow==='object'&&!Array.isArray(allow)&&
    Object.entries(allow).every(([k,v])=>permissions.has(k)&&date(v)&&v>starts_at&&v<=expires_at));
  insist(Array.isArray(actors)&&actors.length<=3&&actors.every(a=>uuid(a?.id)&&account(a.email))&&
    new Set(actors.map(a=>a.id)).size===actors.length&&new Set(actors.map(a=>a.email)).size===actors.length&&
    actors.filter(a=>a.email.startsWith('member-')).length<=2&&actors.filter(a=>a.email.startsWith('financial-')).length<=1);
  function requireOpen(...steps){
    const now=Date.now();
    insist(env.get('RVA_RECOVERY456_STOP')==='false'&&env.get('RVA_RECOVERY456_POLICY')===source&&
      context.site?.id===site&&context.deploy?.context==='deploy-preview'&&context.deploy.published===false&&
      context.deploy.id===deploy&&sandbox(env)&&Date.parse(starts_at)<=now&&now<Date.parse(expires_at));
    if(['identity','webhook','fields','replace','tick','retry','recover'].includes(op)){
      const api=env.get('RVA_RECOVERY456_TEST_API_KEY');
      const signer=env.get('RVA_RECOVERY456_TEST_WEBHOOK_SIGNING_KEY');
      insist(policy.attested===true&&api&&signer&&api!==signer&&
        hash('sha256',api)===policy.api_digest&&hash('sha256',signer)===policy.signing_digest);
    }
    for(const key of [op,...steps]) insist(Object.hasOwn(allow,key)&&Date.parse(allow[key])>now);
  }
  requireOpen();
  return {
    scope:Object.freeze({exercise_id,head,deploy,op,request_id:randomUUID()}),
    requireOpen,
    actor(email,id){
      const entry=actors.find(a=>a.email===email);
      insist(entry&&(!id||entry.id===id));
      return entry.id;
    },
    delivery(){
      const job=policy.delivery;
      insist(op==='deliver' && job && uuid(job.invoice_id) && uuid(job.attempt_id) && uuid(job.job_id) &&
        ['failure','past_due','resend','success'].includes(job.kind) && Object.keys(job).length===4);
      return Object.freeze({...job,exercise_id});
    },
    operator(request){
      insist(['identity','deliver'].includes(op));
      const token=request.headers.get('authorization')||'';
      const pin=policy[op+'_digest'];
      insist(/^Bearer [0-9a-f]{64}$/.test(token)&&typeof pin==='string'&&/^[0-9a-f]{64}$/.test(pin)&&
        policy.identity_digest!==policy.deliver_digest&&
        timingSafeEqual(hash('sha256',token.slice(7),'buffer'),Buffer.from(pin,'hex')));
    }
  };
}
