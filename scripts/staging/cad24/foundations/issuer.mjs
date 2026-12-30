// Four synthetic enrollments only. The browser selects a fixture, never a payer or amount.
// No real account authority, provider, mail, database, activation or credential adapter.
import {createHash,randomBytes} from 'node:crypto';
import {sample,inputs} from './sample.mjs';
import {applicationAnswers} from './answers.mjs';
import {tiers,assess,held} from './product.mjs';
import {root,start,bill,stopped} from './page.mjs';

const site='ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06';
const cookie='__Host-rva471review';
const hash=data=>createHash('sha256').update(JSON.stringify(data)).digest('hex');
const nonce=()=>randomBytes(24).toString('hex');
function session(request,now){
  const values=(request.headers.get('cookie')||'').split(';').map(p=>p.trim())
    .filter(p=>p.startsWith(cookie+'='));
  if(values.length!==1)return null;
  const match=/^(\d{13})\.([0-9a-f]{48})$/.exec(values[0].slice(cookie.length+1));
  if(!match||now<Number(match[1])||now>=Number(match[1])+7200000)return null;
  return {opened:Number(match[1]),id:match[2]};
}
function enrollment(n,current,stamp,now){
  const form=inputs(n),snapshot=sample(n,current.opened),p=assess(snapshot,now);
  const answers=applicationAnswers(form,form);
  if(!p||p!==tiers[n-1]||Object.keys(answers).length!==13||
     !Object.entries(form).every(([k,v])=>answers[k]===v)||
     answers.holistic_billing_tier!==p.tier||answers.program_interest!=='Holistic Foundations'||
     answers.application_contact_consent!=='Yes')throw Error('Held');
  // Repeats within this exercise recover the same reference. No durable payment state is inferred.
  return hash([stamp.deploy,stamp.commit,current,snapshot,answers]);
}
export function route(stamp,css){
 return async (request,context,now=Date.now())=>{
  const url=new URL(request.url);
  const immutable='https://'+stamp.deploy+'--revitalizedacademy.netlify.app';
  const alias='https://deploy-preview-471--revitalizedacademy.netlify.app';
  const no=()=>new Response(null,{status:404,headers:{'cache-control':'no-store'}});
  if(stamp.review!=='471'||!/^([a-f0-9]{24})$/.test(stamp.deploy)||!/^[a-f0-9]{40}$/.test(stamp.commit)||
     context?.site?.id!==site||context.deploy?.context!=='deploy-preview'||context.deploy.id!==stamp.deploy||
     context.deploy.published!==false||![immutable,alias].includes(url.origin)||url.search||url.hash||
     !(url.pathname===root.slice(0,-1)||url.pathname.startsWith(root))||!['GET','POST'].includes(request.method)||
     !Number.isSafeInteger(now)||held.payment_enabled!==false||held.canadian_currency_verified!==false||
     held.enrollmentHeld!==true||held.collectionEnabled!==false||held.ledgerWrites!==false||held.accessGranted!==false)return no();
  const headers=new Headers({'content-type':'text/html; charset=utf-8','cache-control':'private, no-store, no-transform',
    'netlify-cdn-cache-control':'no-store','x-content-type-options':'nosniff','x-frame-options':'DENY',
    'referrer-policy':'same-origin','x-robots-tag':'noindex, nofollow, noarchive',
    'content-security-policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    'x-rva-deploy':stamp.deploy,'x-rva-test':'held-471','x-rva-commit':stamp.commit,
    'x-rva-hold':'payment_enabled=false; canadian_currency_verified=false; enrollmentHeld=true'});
  const reply=(body,status=200)=>new Response(body,{status,headers});
  const halt=()=>reply(stopped(css),422);
  try{
    const s=session(request,now),post=request.method==='POST';
    if(!post&&[root,root.slice(0,-1),root+'start'].includes(url.pathname)){
      if(!s)headers.set('set-cookie',cookie+'='+now+'.'+nonce()+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=7200');
      return reply(start(css));
    }
    if(!s)return halt();
    let data='';
    if(post){
      if(request.headers.get('origin')!==url.origin||
         request.headers.get('content-type')?.split(';')[0]!=='application/x-www-form-urlencoded'||
         Number(request.headers.get('content-length'))>80)return halt();
      data=await request.text();
      if(data.length>80)return halt();
    }
    if(post&&url.pathname===root+'enroll'){
      if(!/^plan=[1-4]$/.test(data))return halt();
      const id=enrollment(Number(data.at(-1)),s,stamp,now);
      headers.set('location',url.origin+root+'checkout/'+id);
      return reply(null,303);
    }
    const path=/^\/foundations-test\/checkout\/([a-f0-9]{64})(\/review)?$/.exec(url.pathname);
    if(!path||Boolean(path[2])!==post)return no();
    const n=[1,2,3,4].find(i=>enrollment(i,s,stamp,now)===path[1]);
    if(!n||post&&data!=='payment=yes&recurring=yes')return halt();
    return reply(bill(css,n,path[1],post));
  }catch{return halt()}
 };
}
