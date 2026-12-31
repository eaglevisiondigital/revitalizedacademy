// Server-only. The build fixture never calls Auth and is never a visitor.
// One TEST origin and the caller's own authenticated permissions only.
import {finance} from './staff-catalog.mjs';
import {page} from './staff-page.mjs';
const origin='https://'+finance.project+'.supabase.co';
// Use only the project's public browser configuration, as in js/environment.js.
// A missing or unrelated legacy anon setting cannot establish a staff identity.
export function publicSetting(value){
 if(typeof value!=='string')return null;
 if(/^sb_publishable_[a-zA-Z0-9_-]+$/.test(value))return value;
 if(!/^eyJ[\w-]+\.[\w-]+\.[\w-]+$/.test(value))return null;
 try{
   const info=JSON.parse(Buffer.from(value.split('.')[1],'base64url').toString());
   return info.role==='anon'&&info.ref===finance.project?value:null;
 }catch{return null;}
}
const setting=k=>globalThis.Netlify?.env?.get(k)??process.env[k];
const synthetic=email=>typeof email==='string'&&/^[a-z0-9._+-]+@[a-z0-9.-]+\.invalid$/i.test(email);
export function signInPage(css,available){
 const box=available?'<form method="post" action="/staff-payments-test/sign-in">'+
   '<label>TEST staff email<input type="email" name="email" autocomplete="username" required></label>'+
   '<label>TEST password<input type="password" name="password" autocomplete="current-password" required></label>'+
   '<button type="submit">Sign in to TEST</button></form>':
   '<p class="meta">Sign-in is unavailable for this preview. No staff session has been opened.</p>';
 return page(css,0,'Finance sign-in','<p class="lead">Reserved for the assigned synthetic finance operator. Never enter personal or live account information.</p>'+box);
}
export function financeAuth(env=setting,send=globalThis.fetch){
 const config=()=>{
   const key=publicSetting(env('RVA_R12_PREVIEW_PUBLISHABLE_KEY'));
   if(key)return {key};
   return null;
 };
 async function call(path,token,body){
   const {key}=config();
   const res=await send(origin+path,{method:body?'POST':'GET',redirect:'error',cache:'no-store',
     headers:{apikey:key,...(token?{Authorization:'Bearer '+token}:{}),...(body?{'content-type':'application/json'}:{})},
     body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(4500)});
   if(!res.ok)throw Error('TEST verification unavailable');
   return res.json();
 }
 const subject=user=>user?.id===finance.id&&user.is_anonymous===false&&user.role==='authenticated'&&
   synthetic(user.email)&&Number.isFinite(Date.parse(user.email_confirmed_at));
 return {
   ready:()=>!!config(),
   async login(form){
     if(!config()||form.size!==2||!synthetic(form.get('email'))||!form.get('password'))return null;
     const r=await call('/auth/v1/token?grant_type=password',null,Object.fromEntries(form));
     if(!subject(r.user)||r.user.email!==form.get('email')||r.token_type!=='bearer'||typeof r.access_token!=='string')return null;
     return r.access_token;
   },
   async verify(token){
     if(!config()||!token||!subject(await call('/auth/v1/user',token)))return false;
     const rows=await call('/rest/v1/staff_access?user_id=eq.'+finance.id+
       '&select=user_id,role,status,contact_scope,onboarding_status',token);
     if(!Array.isArray(rows)||rows.length!==1)return false;
     const [s]=rows;
     if(s.user_id!==finance.id||s.role!==finance.role||s.status!=='active'||s.contact_scope!=='none'||
       s.onboarding_status!=='complete')return false;
     const checks=await Promise.all(finance.permissions.map(p_permission_key=>
       call('/rest/v1/rpc/staff_action_allowed',token,{p_permission_key,p_contact_id:null})));
     return checks.every(v=>v===true);
   }
 };
}
