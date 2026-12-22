// Temporary, one TEST sale only. Financial authorization, invoice and identity
// checks remain in paymentApp. The proof matches a single TEST callback and
// random secret together. No public form or credential is accepted in its place.
import {paymentApp} from '../functions/_shared/payments.mjs';
import {invoiceCheckout} from './_shared/test-sale.mts';
import {billingSandboxFetch,queryCondition} from './_shared/sandbox-transport.mts';
import {billingPreviewEnvironment,type NetlifyPreviewContext} from './_shared/environment.mts';
import {acceptanceOrigin} from './_shared/test-identity.mts';
import {hash} from '../functions/_shared/payment-domain.mjs';

export const config={path:'/api/payments/test-check-350'};
const project='https://nqijwrtgnivvkocwqkmh.supabase.co';
const contact='b3d714f1-99b2-430d-aa8c-6399449e6360';
const fixtures=[{"id":"0b635a3e-f4c1-43fb-873b-c2d38fed3526","pin":"bc5f7533e962843549bfcd9c8c91608f2ddb3e21beb1630298c53204cab39020","role":"financial"},{"id":"9bce4951-9794-43b8-b1c5-c7fe28ff793f","pin":"71cf57f8d6ea88433e75e0bc677de92ca8e312b3130fcf559737bd9e19e0e7c0","role":"payer"}];
const headers={'Cache-Control':'no-store','X-Robots-Tag':'noindex'};
function check(ok:unknown):asserts ok {if(!ok)throw Error();}
export default async function run(req:Request,ctx:NetlifyPreviewContext){
  if(req.url!==acceptanceOrigin+config.path||req.method!=='POST'||req.headers.get('origin')!==acceptanceOrigin||
     Date.now()>=Date.parse('2026-12-22T18:15:30Z')||Number(req.headers.get('content-length')||'0')>512||
     !req.headers.get('x-check'))return new Response(null,{status:404,headers});
  const card=await req.text();
  if(hash(req.headers.get('x-check')+':'+card)!=='1fb6164c31d4d7ed1725609655d880ffa7e065a50afd488b8d81a89f06fe46f8')return new Response(null,{status:404,headers});
  const steps:object[]=[];

  const out={deploy:ctx.deploy?.id,steps,ok:false};
  const sessions=new Map<string,string>();
  const log=(step:string,data:object={})=>steps.push({step,at:new Date().toISOString(),...data});
  try{
    const env=billingPreviewEnvironment(req,ctx,Netlify.env);
    check(env.get('RVA_PAYMENTS_ORIGIN')===acceptanceOrigin&&env.get('RVA_PAYMENTS_SUPABASE_URL')===project&&
      env.get('RVA_PAYMENTS_MODE')==='sandbox'&&env.get('RVA_PAYMENTS_ENABLED')==='true'&&
      env.get('RVA_NMI_SANDBOX_MERCHANT_ID')==='1376550'&&env.get('RVA_NMI_SANDBOX_CAD_PROCESSOR_ID')==='ccprocessora');
    const api=env.get('RVA_PAYMENTS_SUPABASE_ANON_KEY');
    const admin=env.get('RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY');
    const payer=Netlify.env.get('RVA_BILLING_PREVIEW_350_PAYER_EMAIL')?.trim().toLowerCase();
    check(api&&admin&&payer&&hash(payer)===fixtures[1].pin);
    const defaults={redirect:'error',cache:'no-store',credentials:'omit'} as const;
    const trace=(step:string,r:Response)=>log(step,{status:r.status,request:r.headers.get('x-nf-request-id')||r.headers.get('sb-request-id')});
    async function auth(step:string,path:string,key:string,body?:object,token?:string){
      const r=await fetch(project+'/auth/v1/'+path,{...defaults,signal:AbortSignal.timeout(5200),
        method:body?'POST':'GET',headers:{apikey:key,'Content-Type':'application/json',
          ...(token?{Authorization:'Bearer '+token}:key.startsWith('eyJ')?{Authorization:'Bearer '+key}:{})},
        ...(body&&{body:JSON.stringify(body)})});
      trace(step,r);check(r.ok);return r.status===204?{}:await r.json();
    }
    async function post(step:string,role:string,path:string,body:object){
      const bearer=sessions.get(role);check(bearer);
      const r=await fetch(acceptanceOrigin+'/api/'+path,{...defaults,method:'POST',signal:AbortSignal.timeout(9000),
        headers:{'content-type':'application/json',authorization:'Bearer '+bearer,origin:acceptanceOrigin},
        body:JSON.stringify(body)});
      trace(step,r);
      if(!r.ok){const e=(await r.json())?.error;if(/^[a-z_]{3,48}$/.test(e))log('error',{code:e});check(false);}
      return r.json();
    }
    try{
      const names=['APPROVED','MERCHANT_ID','API_KEY','TOKENIZATION_KEY','WEBHOOK_SIGNING_KEY','CAD_PROCESSOR_ID'];
      log('bindings',{legacy:names.map(k=>!!Netlify.env.get('RVA_BILLING_NMI_SANDBOX_'+k)),
        runtime:names.map((k,i)=>i?!!env.get('RVA_NMI_SANDBOX_'+k):Netlify.env.get('RVA_BILLING_NMI_SANDBOX_APPROVED')==='true'),
        confirmedPayer:true,receiptConfig:!!env.get('RESEND_API_KEY')&&!!env.get('REVITALIZED_EMAIL_FROM')});
      for(const fixture of fixtures.slice(0,1)){
        const {role,id,pin}=fixture;
        const u=await auth(role+' fixture','admin/users/'+id,admin);
        check(u.id===id&&u.email_confirmed_at&&hash(u.email.trim().toLowerCase())===pin&&!u.is_anonymous&&
          !u.factors?.length&&!u.banned_until&&!u.deleted_at);
        const generated=await auth(role+' test link','admin/generate_link',admin,{type:'magiclink',email:u.email});
        check(generated.id===id&&generated.hashed_token&&generated.verification_type==='magiclink');
        const result=await auth(role+' sign in','verify',api,{type:'magiclink',token_hash:generated.hashed_token});
        check(result.user?.id===id&&result.access_token);
        sessions.set(role,result.access_token);
        const verified=await auth(role+' session','user',api,undefined,result.access_token);
        check(verified.id===id&&verified.email_confirmed_at&&hash(verified.email.trim().toLowerCase())===pin);
        log(role+' confirmed',{identityMatched:true});
      }
      check(sessions.size===1);
      const safe=await post('staff safety','financial','payments/staff-checkout-safety',{contact_id:contact,currency:'CAD'});
      check(safe.checkout==='test');
      const invoices=await post('staff invoices','financial','payments/staff-invoice-list',{contact_id:contact});
      check(Array.isArray(invoices));log('scoped TEST access',{checkout:'test',invoices:invoices.length});
      check(invoices.filter((i:any)=>i.id==='6d2391ef-6268-4e67-8401-10f64e67cf64'&&i.delivery_method==='checkout'&&i.kind==='one_off'&&i.total_cents===300).length===1);
      const checkout=await post('staff invoice checkout','financial','payments/staff-invoice-checkout',{invoice_id:'6d2391ef-6268-4e67-8401-10f64e67cf64'});
      const link=new URL(checkout.url);
      check(checkout.checkout==='test'&&link.origin===acceptanceOrigin&&link.search==='?staff_checkout=1');
      const body={staff_checkout:true,token:link.pathname.split('/').at(-1)};
      const summary=await post('reopen','financial','payments/refresh',body);
      check(summary.currency==='CAD'&&summary.provider_mode==='sandbox'&&summary.status==='pending'&&
        summary.paid_cents===0&&summary.contract_total_cents===300&&summary.invoice);
      log('verified one-off',{amount:300,paid:0,status:'pending'});
      const form=await post('invoice begin','financial','payments/begin',{...body,consent:true,invoice_amount_cents:300});
      check(form.mode==='sandbox'&&form.invoice_amount_cents===300&&form.testCaptureReady===true);
      log('one-off TEST form approved');
      const bearer=sessions.get('financial');check(bearer);
      const key=Netlify.env.get('RVA_BILLING_NMI_SANDBOX_API_KEY')?.trim();check(key);
      const tag=body.token;check(tag);
      let sent=false;
      let order='',txn='';
      const observed:typeof fetch=async (url,init)=>{
        const f=init?.body;
        check(f instanceof URLSearchParams&&init?.method==='POST'&&init.redirect==='error'&&f.get('security_key')===key);
        if(url==='https://secure.nmi.com/api/transact.php'){
          check(!sent&&f.get('payment_token')===card&&f.get('test_mode')==='enabled'&&f.get('type')==='sale'&&
            f.get('amount')==='3.00'&&f.get('currency')==='CAD'&&f.get('processor_id')==='ccprocessora'&&
            !f.has('customer_vault')&&!f.has('customer_vault_id')&&!f.has('email'));
          order=f.get('orderid')||'';check(/^[A-Za-z0-9_-]{1,100}$/.test(order));
          sent=true;log('one TEST sale',{order,processor:'ccprocessora',cents:300,currency:'CAD',saved:false});
          const r=await env.transport(url,init);
          const reply=new URLSearchParams(await r.clone().text());
          const raw=reply.get('responsetext')||'';
          const safe=(x:string|null)=>x&&/^[0-9]{1,40}$/.test(x)?x:null;
          txn=safe(reply.get('transactionid'))||'';
          const message=raw.length<=340&&/^[a-zA-Z0-9 .,_!:'"#()\[\]\/=-]*$/.test(raw)&&!raw.includes(card)&&
             !raw.includes(key)&&!/[0-9]{13,}/.test(raw)?raw:'[withheld]';
          log('gateway reply',{status:r.status,response:safe(reply.get('response')),code:safe(reply.get('response_code')),message,
             transaction:txn||null,ref:raw.match(/(?:refid|ref)[\s:#=]*(\d{6,12})/i)?.[1]??null});
          return r;
        }
        check(url==='https://secure.nmi.com/api/query.php');
        if(!sent){
          const report=f.get('report_type');check(report==='test_mode_status'||report==='profile');
          const r=await env.transport(url,init);
          log(report,{status:r.status});
          return r;
        }
        check(txn&&f.get('transaction_id')===txn);
        const r=await env.transport(url,init);
        const xml=await r.clone().text();
        const condition=queryCondition(xml,{operation:'sale',currency:'CAD',processorId:'ccprocessora',order,
          transactionId:txn,original:null,amount:'3.00'});
        log('sale query',{status:r.status,condition,matched:!!condition,transaction:txn,order,
          processor:xml.match(/<processor_id>(ccprocessora|ccprocessorb|8548094|8548095)<\/processor_id>/)?.[1]||null,
          sales:(xml.match(/<action_type>sale<\/action_type>/g)||[]).length,
          notFound:/user not found/i.test(xml)});
        return r;
      };
      const app=paymentApp(env,{fetcher:billingSandboxFetch(env.transport),
        prepareCheckout:invoiceCheckout({...env,transport:observed},Netlify.env)});
      const response=await app.handle(new Request(acceptanceOrigin+'/api/payments/complete',{
        method:'POST',headers:{origin:acceptanceOrigin,Authorization:'Bearer '+bearer,'Content-Type':'application/json'},
        body:JSON.stringify({staff_checkout:true,token:tag,consent:true,invoice_amount_cents:300,payment_token:card})}));
      const result=await response.json();
      log('completion',{status:response.status,outcome:result.payment_outcome,paid:result.paid_cents,state:result.status,
        error:/^[a-z_]{3,60}$/.test(result.error)?result.error:null});
      check(sent&&response.ok&&result.payment_outcome==='succeeded'&&result.paid_cents===300);
      out.ok=true;
    }finally{
      for(const [role,bearer] of sessions){
        try{await auth(role+' local sign out','logout?scope=local',api,{},bearer);}
        catch{out.ok=false;log('logout unconfirmed');}
      }
    }
  }catch{log('stopped');}
  return Response.json(out,{headers});
}
