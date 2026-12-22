// Temporary integration check. Fixed synthetic fixtures, no caller-selected
// identity, redirect or action. No login links, session data or email leave it.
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
  if(req.url!==acceptanceOrigin+config.path||req.method!=='POST'||req.body!==null||
    req.headers.get('origin')!==acceptanceOrigin||Date.now()>=Date.parse('2026-12-22T18:05:31Z')||
    hash(req.headers.get('x-check')||'')!=='c645eaa599b8640c3aa979717e04d12b14c2c6214526b06784b2dba832f5ad68')return new Response(null,{status:404,headers});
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
      for(const fixture of fixtures){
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
      check(sessions.size===2&&sessions.get('financial')!==sessions.get('payer'));
      const safe=await post('staff safety','financial','payments/staff-checkout-safety',{contact_id:contact,currency:'CAD'});
      check(safe.checkout==='test');
      const invoices=await post('staff invoices','financial','payments/staff-invoice-list',{contact_id:contact});
      check(Array.isArray(invoices));log('scoped TEST access',{checkout:'test',invoices:invoices.length});
      const bearer=sessions.get('financial');check(bearer);
      const member=await fetch(project+'/rest/v1/client_memberships?select=id,primary_contact_id,activation_id,program_code,status,created_at',{
        ...defaults,method:'POST',signal:AbortSignal.timeout(5500),
        headers:{apikey:api,'Content-Type':'application/json',Authorization:'Bearer '+bearer,Prefer:'return=representation'},
        body:JSON.stringify({id:'26143aa1-5505-4200-917a-5190f0a06dc2',primary_contact_id:contact,program_code:'holistic-foundations',status:'paused',currency:'CAD',
          metadata:{synthetic:true,environment:'synthetic',purpose:'rva-350-subscription-save',run:'e9e5e841-49c6-4412-8281-70dcfc659bbd'}})});
      trace('scoped paused membership',member);
      if(member.ok){const row=(await member.json())[0];
        check(row.id==='26143aa1-5505-4200-917a-5190f0a06dc2'&&row.primary_contact_id===contact&&row.activation_id===null&&row.status==='paused');
        log('unlinked verified');
      }else{const code=(await member.json()).code;log('scoped membership declined',{code:/^[0-9A-Z]{5}$/.test(code)?code:'unknown'});}
      const draft=await post('new one-off','financial','payments/staff-invoice-one-off',{
        contact_id:contact,nonce:'a8496fae-a642-4a32-9ef6-e3a154dd8f3a',description:'TEST checkout verification 22 Dec e9e5e841',amount_cents:300});
      check(draft.kind==='one_off'&&draft.status==='draft'&&draft.contact_id===contact);
      log('draft confirmed',{invoice:draft.id});
      const checkout=await post('staff invoice checkout','financial','payments/staff-invoice-checkout',{invoice_id:draft.id});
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
