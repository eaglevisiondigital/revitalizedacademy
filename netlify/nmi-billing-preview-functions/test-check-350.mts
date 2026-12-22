// Expiring, signed operator check. Two fixed synthetic fixtures on #350.
// Only a setup link and one-use login challenge go to the pinned test client,
// encrypted for that client. Never accept a caller-selected user or charge.
import {verify,publicEncrypt} from 'node:crypto';
import {testIdentity} from './_shared/test-identity.mts';
import {queryCondition} from './_shared/sandbox-transport.mts';
import {paymentRpc} from '../functions/_shared/payment-rpc.mjs';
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

  const missing=()=>new Response(null,{status:404,headers});
  if(req.url!==acceptanceOrigin+config.path||req.method!=='POST'||req.headers.get('origin')!==acceptanceOrigin||
    !ctx.deploy?.id || Date.now()>=Date.parse('2026-12-22T20:30:15Z')|| Number(req.headers.get('content-length'))>2048)return missing();
  const raw=await req.text();
  if(raw.length>2048 || !verify(null,Buffer.from(raw),"-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAC59vUtQAfppR0imj98AgFcfTL7bvdXE0ZKlBRN+MjUc=\n-----END PUBLIC KEY-----\n",Buffer.from(req.headers.get('x-proof')||'','base64url')))return missing();
  const command=JSON.parse(raw);
  if(command.deploy!==ctx.deploy.id||!Number.isSafeInteger(command.time)||Math.abs(Date.now()-command.time)>45000||
    !['setup','read','verify','assign','proposal'].includes(command.action))return missing();
  let challenge:string|undefined;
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

    const plans=[{"cents":10000,"months":1,"member":"547822db-c601-5b6d-a52b-9e5faae6aa40","plan":"a50b3f6b-47af-4d43-a1de-e66cb6791025","code":"rva_flex"},{"cents":26700,"months":3,"member":"1bb12fda-f91f-56c4-8b04-19e83ccce92d","plan":"0383d0f8-3c53-429b-80c5-56a46e826ec9","code":"rva_3_month"},{"cents":47400,"months":6,"member":"5c02382f-a26e-584f-b477-805d9786e5ee","plan":"c0afc43d-54a3-46eb-bf57-781d9c735433","code":"rva_6_month"},{"cents":82800,"months":12,"member":"219cce53-0385-53ec-95c9-b9d9a7f9599b","plan":"84f1552d-c12b-4e13-9fb2-c3bf5160c3d4","code":"rva_annual"}];
    const selection=plans.find(p=>p.cents===command.cents);
    if(command.action!=='proposal'&&!selection)return missing();
    const p=selection||plans[0];
    const cents=p.cents;
    if(command.action==='verify'){
      const {transaction,order,event,job}=command;
      check(/^\d{1,35}$/.test(transaction)&&/^[a-f0-9-]{36}$/.test(order)&&/^[\w-]{1,100}$/.test(event));
      const receipt=await paymentRpc(env,env.transport)('billing_test_first_receipt',{p_event_id:event});
      check(receipt?.job===job&&receipt?.cents===cents&&receipt?.cycle===1&&receipt?.currency==='CAD');
      const profile=await testIdentity(env,Netlify.env,env.transport);
      const secret=profile.get('RVA_NMI_SANDBOX_API_KEY');check(secret);
      const r=await env.transport('https://secure.nmi.com/api/query.php',{...defaults,method:'POST',
        signal:AbortSignal.timeout(6000),body:new URLSearchParams({security_key:secret,transaction_id:transaction})});
      check(r.status===200&&!r.redirected);
      const xml=await r.text();
      const condition=queryCondition(xml,{operation:'sale',currency:'CAD',processorId:'ccprocessora',
          transactionId:transaction,order,original:null,amount:(cents/100).toFixed(2)});
      log('verified Query',{status:r.status,condition,matched:!!condition,transaction,order,
        sales:(xml.match(/<action_type>sale<\/action_type>/g)||[]).length,
        processor:xml.match(/<processor_id>(ccprocessora|8548094)<\/processor_id>/)?.[1]||null,
        cents,currency:'CAD',testMerchant:true,bothRoutes:true,firstReceiptMatched:true});
      check(condition);
      out.ok=true;return Response.json(out,{headers});
    }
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

        if(role==='payer'&&!['setup','proposal'].includes(command.action))continue;
        const generated=await auth(role+' test link','admin/generate_link',admin,{type:'magiclink',email:u.email});
        check(generated.id===id&&generated.hashed_token&&generated.verification_type==='magiclink');

        if(role==='payer'){
          check(generated.hashed_token.length<=110);
          challenge=generated.hashed_token;
          continue;
        }
        const result=await auth(role+' sign in','verify',api,{type:'magiclink',token_hash:generated.hashed_token});
        check(result.user?.id===id&&result.access_token);
        sessions.set(role,result.access_token);
        const verified=await auth(role+' session','user',api,undefined,result.access_token);
        check(verified.id===id&&verified.email_confirmed_at&&hash(verified.email.trim().toLowerCase())===pin);
        log(role+' confirmed',{identityMatched:true});
      }

      check(sessions.size===1&&sessions.has('financial'));
      const safe=await post('staff safety','financial','payments/staff-checkout-safety',{contact_id:contact,currency:'CAD'});
      check(safe.checkout==='test');
      const bearer=sessions.get('financial');check(bearer);
      const list=await paymentRpc(env,env.transport)('staff_billing_subscription_list',{p_contact:contact},bearer);
      check(Array.isArray(list));
      if(command.action==='proposal'){
        check(challenge);
        const sub='8bb3da98-6188-46c9-8c78-376ee0a8706b';
        const prev=list.find((s:any)=>s.subscription_id===sub);
        check(prev?.can_change_plan&&!prev.plan_change&&prev.status==='active'&&prev.amount_cents===9900&&prev.interval_count===1);
        const detail=await post('proposal','financial','billing-subscriptions/staff-change-plan',
          {subscription_id:sub,billing_plan_id:'0383d0f8-3c53-429b-80c5-56a46e826ec9'});
        const change=detail.change;
        const u=new URL(detail.url);
        check(change.status==='proposed'&&change.amount_cents===26700&&change.interval_count===3&&
         change.current_amount_cents===9900&&change.current_interval_count===1&&change.currency==='CAD'&&
         new Date(change.effective_at).toISOString()==='2027-01-22T19:15:22.172Z'&&
         u.origin===acceptanceOrigin&&u.pathname==='/pay/subscription/'&&/^#change-[A-Za-z0-9_-]{43}$/.test(u.hash));
        log('quote',change);
        Object.assign(out,{sealed:publicEncrypt({key:"-----BEGIN PUBLIC KEY-----\nMIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAvIIXbPoXWjYIzHaz0aRa\ne5j19+v8NqUT7yQ3bBDanV7mGrw+kFEN8eTBR8jHVfF9aaQblCNF9iyzdmCGjG7N\n3skeIl4qGkE870Lr7tuqYfLhQ9cfwyAscUkJs9BXua1TLIrFTejKUhOwYlSii64A\n0d13XlGK12susBkm9ARyVjnSPzDuS1sYm9OravpqEZSUiYpGvSW7uxWjkis+tkVt\nh287x65e5oYyaURqoiDFeLIMQkWbNY9rfN2kyPCCZCaBzh3RwGYw2fTEy1uzjyon\nPMi7g3riwnngkkLdmrFrKlqgVtNHdipmFbHyN/gm/9Zxe8DRyJ+ddoqADD+V9nBw\nRxkZXtHO++o3J0K1C/UpYtGdGTu9nTizAsJUbwDfQiERacLSWxe/H1Q86bRET4C/\nlZvrGPScrrue9IvXBnekPfleCYhJs9x3VuFwsTXTl7HD/NRQWG9hhKsZKAjpGCXl\nIu40kA12abMpcXm98LRk52+sPf9bmRUmVg/pGFAin7sLAgMBAAE=\n-----END PUBLIC KEY-----\n",oaepHash:'sha256'},
          Buffer.from(JSON.stringify({challenge,link:u.hash.slice(8)}))).toString('base64')});
      }else if(command.action==='assign'){
        check(!list.some((v:any)=>v.membership_id===p.member));
        const detail=await post('assign','financial','billing-subscriptions/staff-assign',
          {membership_id:p.member,billing_plan_id:p.plan});
        const s=detail.subscription;
        check(s?.status==='pending'&&s.amount_cents===cents&&s.interval_count===p.months&&s.currency==='CAD'&&!s.next_charge_at);
        log('assigned',{sub:s.subscription_id,cents,months:p.months});
      }else{
        const s=list.find((v:any)=>v.subscription_id===command.sub);
        check(s&&s.amount_cents===cents&&s.interval_count===p.months);
        const sub=s.subscription_id;
        log('independent staff list',{status:s.status,cents:s.amount_cents,interval:s.interval_count,next:s.next_charge_at,
            link:s.can_link,change:s.can_change_plan});
        if(command.action==='setup'){
          check(challenge&&s.status==='pending'&&!s.next_charge_at&&s.can_link);
          const detail=await post('new setup link','financial','billing-subscriptions/staff-link',{subscription_id:sub});
          const q=detail.subscription;
          check(q.status==='pending'&&q.amount_cents===cents&&q.interval_count===p.months&&q.currency==='CAD'&&
                !q.next_charge_at&&q.subscription_id===sub&&q.can_pay&&!q.payment_in_progress);
          const setup=new URL(detail.url);
          check(setup.origin===acceptanceOrigin&&setup.pathname==='/pay/subscription/'&&/^#[A-Za-z0-9_-]{43}$/.test(setup.hash));
          log('eligible setup',{amount:q.amount_cents,interval:q.interval_count,subscription:sub});
          Object.assign(out,{sealed:publicEncrypt({key:"-----BEGIN PUBLIC KEY-----\nMIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAvIIXbPoXWjYIzHaz0aRa\ne5j19+v8NqUT7yQ3bBDanV7mGrw+kFEN8eTBR8jHVfF9aaQblCNF9iyzdmCGjG7N\n3skeIl4qGkE870Lr7tuqYfLhQ9cfwyAscUkJs9BXua1TLIrFTejKUhOwYlSii64A\n0d13XlGK12susBkm9ARyVjnSPzDuS1sYm9OravpqEZSUiYpGvSW7uxWjkis+tkVt\nh287x65e5oYyaURqoiDFeLIMQkWbNY9rfN2kyPCCZCaBzh3RwGYw2fTEy1uzjyon\nPMi7g3riwnngkkLdmrFrKlqgVtNHdipmFbHyN/gm/9Zxe8DRyJ+ddoqADD+V9nBw\nRxkZXtHO++o3J0K1C/UpYtGdGTu9nTizAsJUbwDfQiERacLSWxe/H1Q86bRET4C/\nlZvrGPScrrue9IvXBnekPfleCYhJs9x3VuFwsTXTl7HD/NRQWG9hhKsZKAjpGCXl\nIu40kA12abMpcXm98LRk52+sPf9bmRUmVg/pGFAin7sLAgMBAAE=\n-----END PUBLIC KEY-----\n",oaepHash:'sha256'},
            Buffer.from(JSON.stringify({challenge,link:setup.hash.slice(1)}))).toString('base64')});
        }
      }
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
