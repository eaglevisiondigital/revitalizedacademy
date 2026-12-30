// Four synthetic enrollments only. The browser selects a fixture, never a payer or amount.
// No real account authority, provider, mail, database, activation or credential adapter.
import {randomBytes} from 'node:crypto';
import {parseApplication} from './sample.mjs';
import {submit,read} from './enrollment.mjs';
import {held} from './product.mjs';
import {root,start,bill,stopped} from './page.mjs';

const site='ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06';
const cookie='__Host-rva471review';
const nonce=()=>randomBytes(24).toString('hex');
function session(request,now){
  const values=(request.headers.get('cookie')||'').split(';').map(p=>p.trim())
    .filter(p=>p.startsWith(cookie+'='));
  if(values.length!==1)return null;
  const match=/^(\d{13})\.([0-9a-f]{48})$/.exec(values[0].slice(cookie.length+1));
  if(!match||now<Number(match[1])||now>=Number(match[1])+7200000)return null;
  return {opened:Number(match[1]),id:match[2]};
}
function confirm(headers,saved,stage){
  headers.set('x-rva-enrollment',saved.record.enrollment.id);
  headers.set('x-rva-revision',saved.digest);
  headers.set('x-rva-storage',stage);
  headers.set('x-rva-answers',String(Object.keys(saved.record.answers).length));
}
export function route(stamp,css,role,open){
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
    const writer=[root,root.slice(0,-1),root+'start',root+'enroll'].includes(url.pathname);
    if(role!==(writer?'enroll':'checkout'))return no();
    if(!post&&[root,root.slice(0,-1),root+'start'].includes(url.pathname)){
      if(!s)headers.set('set-cookie',cookie+'='+now+'.'+nonce()+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=7200');
      return reply(start(css));
    }
    if(!s)return halt();
    let data='';
    if(post){
      if(request.headers.get('origin')!==url.origin||
         request.headers.get('content-type')?.split(';')[0]!=='application/x-www-form-urlencoded'||
         Number(request.headers.get('content-length'))>1024)return halt();
      data=await request.text();
      if(data.length>1024)return halt();
    }
    if(post&&url.pathname===root+'enroll'){
      const application=parseApplication(data);
      if(!application)return halt();
      const saved=await submit(open(),stamp,s,application,now);
      confirm(headers,saved,saved.stage);
      headers.set('location',url.origin+root+'checkout/'+saved.ref);
      return reply(null,303);
    }
    const path=/^\/foundations-test\/checkout\/([1-4])-([a-f0-9]{64})(\/review)?$/.exec(url.pathname);
    if(!path||Boolean(path[3])!==post)return no();
    if(post&&data!=='payment=yes&recurring=yes')return halt();
    const saved=await read(open(),stamp,s,Number(path[1]),now);
    if(!saved||saved.digest!==path[2])return halt();
    const html=bill(css,saved.record,saved.ref,post);
    confirm(headers,saved,post?'reviewed':'read');
    return reply(html);
  }catch{
    // Only the operation is reported. Never log the application, cookie or reference.
    headers.set('x-rva-storage','unavailable');
    return reply(stopped(css),503);
  }
 };
}
