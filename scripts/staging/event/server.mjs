import {eventBackend, Closed, requireThat as ensure, shape, uuid, respond} from '../recovery/server.mjs';
import {validNmiToken} from '../../../netlify/functions/_shared/nmi.mjs';
import {eventGateway, prices} from './gateway.mjs';

const site='ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06';
export const alias='https://deploy-preview-457--revitalizedacademy.netlify.app';
const allowed=['ready','login','summary','logout','pay','replace','fields'];
const stage='https://nqijwrtgnivvkocwqkmh.supabase.co';
function terms(s){
  ensure(uuid(s?.invoice_id)&&typeof s.plan==='string'&&Object.hasOwn(prices,s.plan)&&
    s.amount_cents===prices[s.plan]&&s.currency==='CAD'&&s.agreement_ok===true&&typeof s.can_save==='boolean'&&
    ['open','paid','declined','processing','review'].includes(s.state)&&
    (s.state==='paid'?uuid(s.receipt_id):s.receipt_id===null));
  if(s.card!==null) ensure(Number.isSafeInteger(s.card?.version)&&s.card.version>0&&
    /^\d{4}$/.test(s.card.last4)&&/^20\d\d-(0[1-9]|1[0-2])$/.test(s.card.expiry));
  const {invoice_id,plan,amount_cents,currency,agreement_ok,can_save,state,receipt_id,card}=s;
  return {invoice_id,plan,amount_cents,currency,agreement_ok,can_save,state,receipt_id,
    card:card&&{last4:card.last4,version:card.version,expiry:card.expiry}};
}

export function eventHandler({transport=fetch,providerFactory=eventGateway}={}){
  return async(request,ctx,env)=>{
    try{
      const {origin,pathname,search}=new URL(request.url);
      const d=ctx?.deploy, op=pathname.split('/').at(-1);
      // The immutable URL can only exercise non-authenticated checks.
      const inspect=origin==='https://'+d?.id+'--revitalizedacademy.netlify.app'&&
        ['ready','summary','pay','fields'].includes(op)&&!request.headers.has('authorization');
      ensure(ctx?.site?.id===site&&d?.context==='deploy-preview'&&d.published===false&&
        /^[a-f0-9]{24}$/.test(d.id)&&(origin===alias||inspect)&&!search&&allowed.includes(op)&&
        pathname==='/api/event/'+op&&request.method==='POST',404,'not_found');
      ensure(request.headers.get('origin')===origin&&/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''),403,'denied');
      ensure(env.get('RVA_BILLING_PREVIEW_SUPABASE_URL')===stage,503,'test_database_unavailable');
      const raw=await request.text(); ensure(raw.length<=2048,413,'invalid_request');
      let body;
      try{body=JSON.parse(raw);}catch{throw new Closed(400,'invalid_request');}
      const api=eventBackend(env,transport);
      const checkScope=()=>{
        ensure(env.get('RVA_PAYMENTS_PREVIEW_ORIGINS')?.split(',').map(s=>s.trim()).includes(alias),403,'review_origin_unapproved');
        ensure(env.get('RVA_PAYMENTS_MODE')==='sandbox'&&env.get('RVA_PAYMENT_GATEWAY')==='nmi'&&
          env.get('RVA_PAYMENTS_ENABLED')==='true',503,'sandbox_unavailable');
      };
      if(op==='ready'){shape(body);checkScope();return respond({ready:true});}
      let auth=request.headers.get('authorization')||'';
      if(op==='login'){
        ensure(body?.email?.startsWith('member-'),403,'synthetic_only');
        auth=await api.login(body);
      }
      const actor=await api.user(auth);
      if(op==='logout'){shape(body);await api.logout(auth);return respond({ok:true});}
      const s=terms(await api.rpc('summary',actor,{}));
      if(op==='login')return respond({token:auth.slice(7)});
      if(op==='summary'){shape(body);return respond(s);}
      checkScope();
      ensure(s.state==='open');
      const preview={get:k=>k==='CONTEXT'?d.context:env.get(k)};
      if(op==='fields'){shape(body);ensure(s.can_save);return respond(await providerFactory(preview,transport,()=>false).cardForm());}
      const save=op==='replace',kind=save?'save':'pay';
      if(save){
        shape(body,'version','consent','token','invoice_id','plan');
        ensure(s.can_save&&body.invoice_id===s.invoice_id&&body.plan===s.plan);
        ensure(body.consent===true&&validNmiToken(body.token)&&/[a-z]/i.test(body.token),400,'invalid_request');
      }else{
        shape(body,'invoice_id','plan','version','confirm');
        ensure(body.confirm===true&&body.invoice_id===s.invoice_id&&body.plan===s.plan&&s.card);
      }
      ensure(body.version===(s.card?.version??0));
      const c=await api.rpc(kind,actor,{invoice_id:s.invoice_id,plan:s.plan,confirm:true,version:body.version});
      const expiry=Date.parse(c?.expires_at);
      ensure(uuid(c?.id)&&c.kind===kind&&c.version===body.version&&c.plan===s.plan&&c.invoice_id===s.invoice_id&&
        c.amount_cents===s.amount_cents&&c.currency==='CAD'&&c.merchant==='1376550'&&c.processor==='ccprocessora'&&
        expiry>Date.now()&&expiry-Date.now()<=120000);
      const provider=providerFactory(preview,transport,()=>Date.now()<expiry);
      let outcome={state:'review'};
      try{
        const x=save?await provider.validate({reference:c.id,paymentToken:body.token}):
          await provider.pay({reference:c.id,amountCents:c.amount_cents,plan:c.plan,
            vaultId:c.vault_id,initialTransactionId:c.initial_transaction});
        if(save&&x.status==='validated') outcome={state:'saved',vault_id:x.vaultId,last4:x.last4,
          expiry:x.expiryYear+'-'+String(x.expiryMonth).padStart(2,'0'),initial_transaction:x.initialTransactionId};
        else if(!save&&x.status==='paid'&&/^[1-9]\d{0,39}$/.test(x.transactionId)&&x.transactionId!==c.initial_transaction)
          outcome={state:'paid',query_verified:true,transaction_id:x.transactionId,amount_cents:c.amount_cents,currency:'CAD'};
        else if(['hard','soft','stop'].includes(x.status))outcome={state:'declined'};
      }catch{ /* Missing response or ambiguous approval must never permit another try. */ }
      ensure((await api.rpc('finish',actor,{id:c.id,...outcome}))?.ok===true);
      return respond({ok:true});
    }catch(e){return e instanceof Closed?respond({code:e.code},e.status):respond({code:'unavailable'},503);}
  };
}
