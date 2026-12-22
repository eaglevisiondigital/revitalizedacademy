// Expiring, transaction-free receiver and delivery check on the reviewed alias only.
import {createHmac,randomUUID} from 'node:crypto';
import {sendBillingEmail} from '../functions/_shared/payment-invoices.mjs';
import {billingPreviewEnvironment,type NetlifyPreviewContext} from './_shared/environment.mts';
import {acceptanceOrigin} from './_shared/test-identity.mts';
import {hash} from '../functions/_shared/payment-domain.mjs';

export const config={path:'/api/payments/test-check-350'};
const project='https://nqijwrtgnivvkocwqkmh.supabase.co';
const headers={'Cache-Control':'no-store','X-Robots-Tag':'noindex'};
function check(ok:unknown):asserts ok {if(!ok)throw Error();}
export default async function run(req:Request,ctx:NetlifyPreviewContext){
  if(req.url!==acceptanceOrigin+config.path||req.method!=='POST'||req.body!==null||
    req.headers.get('origin')!==acceptanceOrigin||Date.now()>=Date.parse('2026-12-22T18:09:08Z')||
    hash(req.headers.get('x-check')||'')!=='5d62870ae885d08d1817cb73e54f369162775b8bba2a7f28dfe7b968ddd41d93')return new Response(null,{status:404,headers});
  const steps:object[]=[];
  const out={deploy:ctx.deploy?.id,steps,ok:false};
  const log=(step:string,data:object={})=>steps.push({step,at:new Date().toISOString(),...data});
  try{
    const env=billingPreviewEnvironment(req,ctx,Netlify.env);
    check(env.get('RVA_PAYMENTS_ORIGIN')===acceptanceOrigin&&env.get('RVA_PAYMENTS_SUPABASE_URL')===project&&
      env.get('RVA_PAYMENTS_MODE')==='sandbox'&&env.get('RVA_PAYMENTS_ENABLED')==='true'&&
      env.get('RVA_NMI_SANDBOX_MERCHANT_ID')==='1376550'&&env.get('RVA_NMI_SANDBOX_CAD_PROCESSOR_ID')==='ccprocessora');
    const payer=Netlify.env.get('RVA_BILLING_PREVIEW_350_PAYER_EMAIL')?.trim().toLowerCase();
    const signing=env.get('RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY');
    const key=env.get('RESEND_API_KEY'),from=env.get('REVITALIZED_EMAIL_FROM');
    check(payer&&signing&&from&&key);
    const raw=JSON.stringify({event_type:'integration.delivery.check',event_id:'rva_check_e9e5e841-49c6-4412-8281-70dcfc659bbd',
      event_body:{diagnostic:true,features:{is_test_mode:true}}});
    const nonce=randomUUID();
    const sig=createHmac('sha256',signing).update(nonce+'.'+raw).digest('hex');
    const receiver=acceptanceOrigin+'/api/payments/nmi-webhook';
    for(const kind of ['tamper','signed','duplicate']){
      const response=await fetch(receiver,{method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),
        headers:{'Content-Type':'application/json','webhook-signature':'t='+nonce+',s='+sig},
        body:kind==='tamper'?raw+' ':raw});
      log(kind,{status:response.status,request:response.headers.get('x-nf-request-id'),deploy:response.headers.get('x-rva-preview-deploy')});

      if(kind==='tamper')check(response.status===401);
      else check(response.status===200&&(await response.json()).received===true);
    }
    const identity=await fetch(receiver,{method:'GET',redirect:'error'});
    check(identity.status===405&&identity.headers.get('x-rva-preview-deploy')===ctx.deploy?.id);
    log('receiver pinned',{deploy:ctx.deploy?.id,request:identity.headers.get('x-nf-request-id')});
    const mailId='rva-check-e9e5e841-49c6-4412-8281-70dcfc659bbd';
    let first:string|undefined;
    const transport:typeof fetch=async(url,opts)=>{
      check(url==='https://api.resend.com/emails'&&opts?.method==='POST'&&typeof opts.body==='string');
      const msg=JSON.parse(opts.body);
      check(msg.to.length===1&&msg.to[0]===payer&&new Headers(opts.headers).get('idempotency-key')===mailId);
      const r=await env.transport(url,{...opts,redirect:'error'});
      const result=await r.clone().json();
      log('receipt transport',{status:r.status,id:r.ok?result.id:undefined,duplicate:first===result.id&&!!first});
      check(r.ok&&result.id&&(!first||first===result.id));first=result.id;return r;
    };
    for(let i=0;i<2;i++)await sendBillingEmail(transport,{key,from},mailId,payer,
      'TEST · Receipt delivery check e9e5e841',
      'ReVitalized Academy\n\nThis TEST checks receipt delivery and duplicate suppression. No payment was made and no action is needed.\n\nCheck e9e5e841');
    out.ok=true;
  }catch{log('stopped');}
  return Response.json(out,{headers});
}
