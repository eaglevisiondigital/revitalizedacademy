// Temporary, expiring #350 receipt-copy proof. No payment RPC, database or gateway access.
import {sendBillingEmail,isTestBillingMail} from '../functions/_shared/billing-mail.mjs';
import {billingPreviewEnvironment,type NetlifyPreviewContext} from './_shared/environment.mts';
import {acceptanceOrigin} from './_shared/test-identity.mts';
import {hash} from '../functions/_shared/payment-domain.mjs';

export const config={path:'/api/payments/test-check-350'};
const headers={'Cache-Control':'no-store','X-Robots-Tag':'noindex'};
function check(ok:unknown):asserts ok {if(!ok)throw Error();}
export default async function run(req:Request,ctx:NetlifyPreviewContext){
  if(req.url!==acceptanceOrigin+config.path||req.method!=='POST'||req.body!==null||
    req.headers.get('origin')!==acceptanceOrigin||Date.now()>=Date.parse('2026-12-22T18:24:32Z')||
    hash(req.headers.get('x-check')||'')!=='baa7d2082b9c9cc29be74ff9e778aeb8ebc1050163f14d97986912f8d943fa66')return new Response(null,{status:404,headers});
  const steps:object[]=[];
  const out={deploy:ctx.deploy?.id,steps,ok:false};
  try{
    const env=billingPreviewEnvironment(req,ctx,Netlify.env);
    check(env.get('RVA_PAYMENTS_ORIGIN')===acceptanceOrigin&&env.get('RVA_PAYMENTS_MODE')==='sandbox'&&
      env.get('RVA_PAYMENTS_SUPABASE_URL')==='https://nqijwrtgnivvkocwqkmh.supabase.co'&&
      env.get('RVA_NMI_SANDBOX_MERCHANT_ID')==='1376550');
    const payer=Netlify.env.get('RVA_BILLING_PREVIEW_350_PAYER_EMAIL')?.trim().toLowerCase();
    const key=env.get('RESEND_API_KEY'),from=env.get('REVITALIZED_EMAIL_FROM');
    check(payer&&from&&key);
    const id='rva-test-receipt-copy-42c6f2c4c5f9c158ef08739378c92978';
    const transport:typeof fetch=async(url,opts)=>{
      check(!steps.length&&url==='https://api.resend.com/emails'&&opts?.method==='POST'&&typeof opts.body==='string');
      const msg=JSON.parse(opts.body);
      check(isTestBillingMail(msg)&&msg.to.length===1&&msg.to[0]===payer&&
        new Headers(opts.headers).get('idempotency-key')===id&&hash(msg.html)==='db0947bc537121e4caada74d03d060a7a81c613d79e43718f320b0d3773dd32f');
      const response=await env.transport(url,opts);
      const result=await response.clone().json();
      steps.push({step:'TEST branded receipt copy',at:new Date().toISOString(),status:response.status,
        htmlSha256:hash(msg.html),id:response.ok?result.id:undefined,code:response.ok?undefined:result.name});
      check(response.ok&&result.id);
      return response;
    };
    await sendBillingEmail(transport,{key,from},id,payer,{"mode":"sandbox","kind":"receipt","cents":300,"currency":"CAD","copy":true,"description":"TEST checkout verification 22 Dec e9e5e841"});
    out.ok=true;
  }catch{steps.push({step:'stopped'});}
  return Response.json(out,{headers});
}
