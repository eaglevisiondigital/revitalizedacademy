// Member traffic, signed funding and delivery are separate trust boundaries.
// Never accept an order status, actor, balance, route or mail payload from a browser.
import {createHmac, randomUUID} from 'node:crypto';
import {hash, PaymentError} from './payment-domain.mjs';
import {paymentEnvironment, paymentRpc} from './payment-rpc.mjs';
import {requireEnrollmentNmi} from './payment-gateway.mjs';
import {nmiGateway, validNmiToken} from './nmi.mjs';
import {giftAccount, giftQuery} from './gift-query.mjs';
import {recordGiftEvent, giftCodeDigest, dispatchGiftNotice} from './gift-live.mjs';
import {giftPage} from './gift-page.mjs';

const origin='https://revitalizedacademy.com';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const email=/^[^\s,;<>@]+@[^\s,;<>@]+\.[^\s,;<>@]+$/;
const requireOk=(ok,status=409)=>{if (!ok) throw new PaymentError('gift_unavailable',status);};
const headers={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex','X-Content-Type-Options':'nosniff'};
const reply=(data,status=200)=>Response.json(data,{status,headers});

// Netlify does not guarantee build variables in the function runtime. Trust
// only the invocation metadata, and reject conflicting configuration.
function privateService(env,fetcher,context) {
  const deploy=context?.deploy;
  const site=context?.site?.id;
  requireOk(site==='ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06' &&
    deploy?.context==='production' && deploy.published===true && /^[a-f0-9]{24}$/.test(deploy.id) &&
    (!env.get('CONTEXT') || env.get('CONTEXT')===deploy.context) &&
    (!env.get('SITE_ID') || env.get('SITE_ID')===site) &&
    (!env.get('DEPLOY_ID') || env.get('DEPLOY_ID')===deploy.id),503);
  const source=env;
  env={get:name=>name==='CONTEXT'?deploy.context:name==='SITE_ID'?site:source.get(name)};
  const key=env.get('RVA_GIFT_CODE_KEY');
  const release=env.get('RVA_GIFT_RELEASE');
  const separate=[key,...['RVA_NMI_LIVE_API_KEY','RVA_NMI_LIVE_TOKENIZATION_KEY',
    'RVA_NMI_LIVE_WEBHOOK_SIGNING_KEY','RVA_PAYMENTS_SUPABASE_ANON_KEY',
    'RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY','RESEND_API_KEY'].map(name=>env.get(name))];
  requireOk(env.get('CONTEXT')==='production' && env.get('RVA_PAYMENTS_ORIGIN')===origin &&
    env.get('SITE_ID')==='ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06' &&
    release==='gift-cad-v1' &&
    env.get('RVA_PAYMENT_GATEWAY')==='nmi' && requireEnrollmentNmi(env,'CAD')==='live' &&
    /^[1-9]\d{0,19}$/.test(env.get('RVA_NMI_LIVE_MERCHANT_ID')) &&
    /^[a-f0-9]{64}$/.test(key) && separate.every(s=>s?.trim() && s.trim()===s) &&
    new Set(separate).size===separate.length && env.get('REVITALIZED_EMAIL_FROM')?.trim(),503);
  const rpc=paymentRpc(env,fetcher);
  // The code is reproducible only inside the private delivery worker. Neither
  // the transport nor the database needs to retain the plaintext after sending.
  function codeFor(id) {
    const digest=createHmac('sha256',Buffer.from(key,'hex')).update('rva:gift:v1:'+id).digest();
    const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    return 'RVA-'+Array.from(digest.subarray(0,16),n=>alphabet[n&31]).join('').match(/.{4}/g).join('-');
  }
  const call=(action,data={})=>rpc('rva_gift_service',{p_action:action,p_data:{...data,stamp:hash(key),deploy_id:deploy.id}});
  return {call,codeFor,verifiedEnv:env};
}

async function member(env,fetcher,request) {
  const auth=request.headers.get('authorization');
  requireOk(/^Bearer [A-Za-z0-9_.-]{16,6000}$/.test(auth),401);
  const {url}=paymentEnvironment(env);
  const response=await fetcher(url+'/auth/v1/user',{headers:{apikey:env.get('RVA_PAYMENTS_SUPABASE_ANON_KEY'),
    Authorization:auth},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000)});
  requireOk(response.ok,401);
  const u=await response.json();
  requireOk(uuid.test(u.id) && u.is_anonymous===false && !u.deleted_at &&
    Number.isFinite(Date.parse(u.email_confirmed_at)) && typeof u.email==='string' && email.test(u.email),403);
  return {actor:u.id,email:u.email.toLowerCase()};
}

async function read(request,fields) {
  requireOk(/^application\/json(?:;|$)/i.test(request.headers.get('content-type')) &&
    Number(request.headers.get('content-length') ?? 0)<=2500,400);
  const reader=request.body?.getReader();
  requireOk(reader,400);
  const chunks=[];
  let length=0;
  for (;;) {
    const {done,value}=await reader.read();
    if (done) break;
    if ((length+=value.length)>2500) {await reader.cancel(); requireOk(false,413);}
    chunks.push(value);
  }
  const input=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  requireOk(input && !Array.isArray(input) && typeof input==='object' &&
    Object.keys(input).length===fields.length && fields.every(f=>Object.hasOwn(input,f)),400);
  return input;
}

export function giftWorkflow(source,{fetcher=fetch,context}={}) {
  return async request=>{
    let submitting=false;
    try {
      const url=new URL(request.url);
      requireOk(url.origin===origin && !url.search,404);
      const {call,codeFor,verifiedEnv:env}=privateService(source,fetcher,context);
      if (request.method==='GET' && ['/api/gifts','/api/gifts/'].includes(url.pathname)) {
        requireOk(await call('ready')===true,503);
        return giftPage(headers);
      }
      requireOk(request.method==='POST' && request.headers.get('origin')===origin,403);
      const user=await member(env,fetcher,request);
      if (url.pathname==='/api/gifts/invoices') {
        await read(request,[]);
        return reply({invoices:await call('invoices',{actor:user.actor})});
      }
      if (url.pathname==='/api/gifts/redeem') {
        const {code,invoice,cents,consent}=await read(request,['code','invoice','cents','consent']);
        requireOk(typeof invoice==='string' && uuid.test(invoice) && consent===true && Number.isInteger(cents) && cents>=1 && cents<=100000,400);
        requireOk(await call('redeem_access',{actor:user.actor})===true,429);
        const result=await call('redeem',{invoice,cents,consent,digest:giftCodeDigest(code),actor:user.actor});
        return reply({applied_cents:result.applied_cents,balance_cents:result.balance_cents});
      }
      if (url.pathname==='/api/gifts/form') {
        await read(request,[]);
        requireOk(await call('purchase_access',{actor:user.actor})===true,429);
        await call('invoices',{actor:user.actor});
        await giftAccount(env,fetcher);
        return reply(nmiGateway(env,fetcher).cardForm('CAD'));
      }
      requireOk(url.pathname==='/api/gifts/buy',404);
      const {recipient,cents,consent,nonce,token}=await read(request,['recipient','cents','consent','nonce','token']);
      requireOk(typeof recipient==='string' && recipient.length<=254 && email.test(recipient) &&
        recipient.toLowerCase()!==user.email && Number.isInteger(cents) && cents>=1000 && cents<=100000 &&
        consent===true && typeof nonce==='string' && uuid.test(nonce) && validNmiToken(token),400);
      requireOk(await call('purchase_access',{actor:user.actor})===true,429);
      await call('invoices',{actor:user.actor});
      await giftAccount(env,fetcher);
      const id=randomUUID();
      const code=codeFor(id);
      const order=await call('create',{id,nonce,actor:user.actor,recipient,cents,consent,digest:giftCodeDigest(code),last4:code.slice(-4)});
      requireOk(order.id===id && order.reference==='gift-'+id && order.status==='pending' &&
        order.amount_cents===cents && order.currency==='CAD' && order.provider_mode==='live' &&
        order.purchaser_email===user.email && order.recipient_email===recipient.toLowerCase());
      submitting=true;
      const result=await nmiGateway(env,fetcher).sale({reference:order.reference,currency:'CAD',
        amountCents:cents,paymentToken:token,description:'ReVitalized Academy gift card',saveCard:false});
      if (result.status==='paid') {
        await call('response',{id,tx:result.provider_transaction_id});
      }
      // Even an apparent decline cannot unlock this order for another charge.
      return reply({status:result.status==='paid'?'awaiting_verification':'review_required'},202);
    } catch (error) {
      if (submitting) return reply({status:'review_required'},202);
      return reply({error:'gift_unavailable'},error instanceof PaymentError?error.status:400);
    }
  };
}

// Called only after NMI signature validation. recordGiftEvent verifies the
// signature again against the pinned key before any posting or email claim.
export async function acceptGiftEvent(source,fetcher,event,raw,signature,context) {
  const {call,codeFor,verifiedEnv:env}=privateService(source,fetcher,context);
  const id=event.reference.slice(5);
  requireOk(uuid.test(id) && event.operation==='sale' && event.status==='paid');
  const order=await call('inspect',{id});
  requireOk(order.id===id && order.reference===event.reference && order.amount_cents===event.amount_cents &&
    event.currency==='CAD' && event.provider_mode==='live');
  const store={
    async commitOnce(cmd) {
      if (cmd.action==='issue') return call('post',{id,version:cmd.expected_version,event:cmd.event});
      requireOk(cmd.action==='claim_notice');
      return call('claim',{id,version:cmd.expected_version,kind:cmd.kind,key:cmd.delivery_key});
    },
    markAccepted:(key,ack)=>call('ack',{id,key,ack}),
  };
  if (order.status==='pending') {
    await recordGiftEvent({env,order,raw,signature,store,lookup:tx=>giftQuery(env,fetcher,tx)});
  } else {
    requireOk(order.status==='issued' && order.transaction_id===event.provider_transaction_id);
  }
  // A retry may finish unclaimed work, but never resend an uncertain delivery.
  for (const kind of ['buyer','recipient']) {
    const current=await call('inspect',{id});
    requireOk(current.id===id && current.status==='issued' && current.transaction_id===event.provider_transaction_id);
    if (current.notices?.[kind]!=='queued') continue;
    let ack;
    const transport=async (url,options)=>{
      const res=await fetcher(url,options);
      requireOk(res.ok);
      ack=(await res.clone().json()).id;
      requireOk(typeof ack==='string' && /^[A-Za-z0-9_-]{1,150}$/.test(ack));
      return res;
    };
    const deliveryStore={...store,markAccepted:key=>store.markAccepted(key,ack)};
    await dispatchGiftNotice({env,order:current,kind,code:kind==='recipient'?codeFor(id):undefined,
      store:deliveryStore,fetcher:transport});
  }
}
