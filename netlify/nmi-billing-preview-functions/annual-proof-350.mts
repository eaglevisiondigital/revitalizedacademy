// Short-lived #350 recovery for one captured, paid annual receipt.
// No caller-specified job, amount, URL, address or payment operation.
import {verify} from 'node:crypto';
import {billingPreviewEnvironment, type NetlifyPreviewContext} from './_shared/environment.mts';
import {deliverFirstReceipt} from './_shared/first-receipt.mts';
import {acceptanceOrigin} from './_shared/test-identity.mts';
import {hash} from '../functions/_shared/payment-domain.mjs';

export const config={path:'/api/payments/test-annual-receipt-350'};
const event='12e43f36-668f-41cd-b93d-f4566e5a1fc3';
const job='9941820d-f1b9-4030-805c-122fc399caaf';
const rpc='https://nqijwrtgnivvkocwqkmh.supabase.co/rest/v1/rpc/billing_test_first_receipt';
const until=Date.parse('2026-12-22T22:04:00Z');
const headers={'Cache-Control':'no-store','X-Robots-Tag':'noindex'};
export default async function run(req:Request,ctx:NetlifyPreviewContext){
  const missing=()=>new Response(null,{status:404,headers});
  if(req.url!==acceptanceOrigin+config.path||req.method!=='POST'||req.headers.get('origin')!==acceptanceOrigin||
      Date.now()>=until||!ctx.deploy?.id||Number(req.headers.get('content-length'))>256)return missing();
  const raw=await req.text();
  if(raw.length>256||!verify(null,Buffer.from(raw),"-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAFgZ7kwKPo2W7WrL9xoyOeg5tevxSWjDsbYzDwyghVUw=\n-----END PUBLIC KEY-----\n",Buffer.from(req.headers.get('x-proof')||'','base64url')))return missing();
  const cmd=JSON.parse(raw);
  if(cmd.deploy!==ctx.deploy.id||!Number.isSafeInteger(cmd.at)||Math.abs(Date.now()-cmd.at)>30000||
    !['verify','receipt'].includes(cmd.action))return missing();
  const base=billingPreviewEnvironment(req,ctx,Netlify.env);
  const ready={verified:false,receipt:false,sent:false,lookup:0,status:0,id:'',destination:false};
  const suffixes=['APPROVED','MERCHANT_ID','API_KEY','TOKENIZATION_KEY','WEBHOOK_SIGNING_KEY','CAD_PROCESSOR_ID'];
  const legacy=suffixes.map(s=>!!Netlify.env.get('RVA_BILLING_NMI_SANDBOX_'+s));
  const runtime=suffixes.map((s,i)=>i===0?Netlify.env.get('RVA_BILLING_NMI_SANDBOX_APPROVED')==='true':!!base.get('RVA_NMI_SANDBOX_'+s));
  const mailbox=base.get('RVA_PAYMENTS_PROOF_RECIPIENTS')?.split(',').map(s=>s.trim().toLowerCase())||[];
  ready.destination=mailbox.filter(s=>hash(s)==='369b727e15aa10e94fa4dc082f5b37b9f783b0e905b40074690d5189fd9f6b00').length===1;
  const transport:typeof fetch=async(input,options)=>{
    if(!ready.destination||typeof input!=='string'||options?.method!=='POST'||typeof options.body!=='string'||Date.now()>=until)throw Error();
    if(input===rpc&&!ready.lookup){
      if(options.body!==JSON.stringify({p_event_id:event}))throw Error();
      const h=new Headers(options.headers);
      h.set('x-rva-annual-receipt',job);
      const r=await base.transport(input,{...options,headers:h,redirect:'error'});
      ready.lookup=r.status;
      const v=await r.clone().json();
      if(!r.ok||v?.job!==job||v.cents!==94800||v.currency!=='CAD'||v.cycle!==1)throw Error();
      ready.receipt=true;
      return r;
    }
    if(input!=='https://api.resend.com/emails'||!ready.receipt||ready.status||Date.now()>=until||
        new Headers(options.headers).get('idempotency-key')!=='rva-first-receipt-'+job)throw Error();
    const m=JSON.parse(options.body);
    if(m.subject!=='TEST · Membership payment receipt'||m.text!==''||m.to?.length!==1||
       m.to[0]!==Netlify.env.get('RVA_BILLING_PREVIEW_350_PAYER_EMAIL')?.trim().toLowerCase()||
       !m.html.includes('CA$948.00')||!m.html.includes('Cycle 1')||!m.html.includes('revitalized-logo-dark-approved-v69.png'))throw Error();
    ready.verified=true;
    if(cmd.action!=='receipt')throw Error();
    ready.status=-1;
    const r=await base.transport(input,options);
    ready.status=r.status;
    if(r.ok){const ref=(await r.clone().json()).id;if(/^[a-f0-9-]{36}$/.test(ref))ready.id=ref;}
    return r;
  };
  try { ready.sent=await deliverFirstReceipt(event,{get:name=>base.get(name),transport},Netlify.env); }catch{}
  return Response.json({...ready,legacy,runtime},{headers});
}
