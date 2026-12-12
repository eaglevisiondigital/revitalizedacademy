import { handleRequest } from '../../supabase/functions/staff-management/handler.ts';
function assert(value:unknown,message='Assertion failed'):asserts value{if(!value)throw Error(message);}
const actor='10000000-0000-4000-8000-000000000001',target='10000000-0000-4000-8000-000000000002';
async function run(options:{
  action?:string; email?:string; match?:string; active?:boolean; permission?:boolean; race?:boolean; providerReject?:boolean
}={}){
 const env=Deno.env.get,fetch=globalThis.fetch;const calls:Array<{path:string;method:string;body:any}>=[];
 Deno.env.get=k=>({RVA_ENVIRONMENT:'local',RVA_APP_ORIGIN:'https://synthetic.invalid',RVA_PAYMENT_MODE:'synthetic',RVA_SYNTHETIC_EMAIL_ALLOWLIST:'beta@example.invalid',SUPABASE_URL:'https://synthetic.invalid',SUPABASE_SERVICE_ROLE_KEY:'test-key'}[k]);
 globalThis.fetch=async(input,init)=>{
  const request=new Request(input,init),url=new URL(request.url),text=await request.text(),body=text?JSON.parse(text):null;
  calls.push({path:url.pathname,method:request.method,body});
  let data:any=null,status=200;
  if(url.pathname==='/auth/v1/user')data={id:actor,email:'operator@example.invalid'};
  else if(url.pathname.endsWith('/rpc/staff_action_allowed')){
   assert(request.headers.get('authorization')==='Bearer caller');
   data=options.permission!==false;
  }else if(url.pathname.endsWith('/rpc/staff_invitation_conflict')){
   assert(request.headers.get('authorization')==='Bearer test-key');
   data=options.match??'available';
  }else if(url.pathname==='/auth/v1/invite'){
   if(options.providerReject){status=422;data={code:'email_exists',message:'Already registered'};}
   else data={id:target,email:'beta@example.invalid'};
  }else if(url.pathname.endsWith('/staff_access')&&request.method==='GET'){
   assert(request.headers.get('authorization')==='Bearer caller');
   data={user_id:actor,role:'admin',status:options.active===false?'inactive':'active'};
  }else if(url.pathname.endsWith('/profiles'))data={contact_id:'bound-contact'};
  else if(url.pathname.endsWith('/contacts'))data={id:'bound-contact',email:'beta@example.invalid',lifecycle_stage:'lead'};
  else if(url.pathname.endsWith('/staff_invitations')){
   if(options.race){status=409;data={code:'23505',message:'active invitation exists'};}
   else data={id:'invite'};
  }
  return new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json','x-supabase-api-version':'2024-01-01'}});
 };
 try{
  const response=await handleRequest(new Request('https://synthetic.invalid/function',{method:'POST',
   headers:{authorization:'Bearer caller','content-type':'application/json'},
   body:JSON.stringify({action:options.action??'invite',email:options.email??'  BeTa@example.INVALID ',display_name:'TEST Beta',role:'coach',contact_scope:'assigned'})}));
  return {response,calls};
 }finally{Deno.env.get=env;globalThis.fetch=fetch;}
}
for(const match of ['staff','member','pending']){
 Deno.test('staff invitations block '+match+' on preflight and direct submission without writing or sending',async()=>{
  for(const action of ['check_invite','invite']){
   const {response,calls}=await run({match,action});
   assert(response.status===(action==='invite'?409:200));
   const result=await response.json();
   assert((result.conflict||result.error).includes(match));
   const lookup=calls.find(c=>c.path.endsWith('/rpc/staff_invitation_conflict'));
   assert(lookup?.body.p_actor===actor&&lookup.body.p_email==='beta@example.invalid');
   assert(calls.every(c=>c.method==='GET'||c.path.includes('/rpc/staff_')));
   assert(!calls.some(c=>c.path.includes('/admin/users')||c.path.endsWith('/contacts')));
  }
 });
}
for(const option of [{permission:false},{active:false}])Deno.test('staff invitation denies missing authority '+JSON.stringify(option),async()=>{
 for(const action of ['check_invite','invite']){
  const {response,calls}=await run({...option,action});assert(response.status===403);
  assert(!calls.some(c=>c.path.includes('staff_invitation')||c.path==='/auth/v1/invite'||c.method==='PATCH'));
 }
});
Deno.test('staff invitations reject malformed email and fail closed on unknown lookup results',async()=>{
 for(const email of ['no-email','a@b@c.invalid','x'.repeat(310)+'@example.invalid']){
  const {response,calls}=await run({email});assert(response.status===400);
  assert(!calls.some(c=>c.path.includes('staff_invitation')||c.path==='/auth/v1/invite'));
 }
 const {response,calls}=await run({match:'unknown'});assert(response.status===503);
 assert(!calls.some(c=>c.path.endsWith('/staff_invitations')||c.path==='/auth/v1/invite'));
});
Deno.test('staff preflight permits an unused address without sending or reserving',async()=>{
 const {response,calls}=await run({action:'check_invite'});
 assert(response.status===200&&(await response.json()).conflict===null);
 assert(calls.every(c=>c.method==='GET'||c.path.includes('/rpc/staff_')));
});
Deno.test('a concurrent reservation loss stops the invitation before Auth',async()=>{
 const {response,calls}=await run({race:true});assert(response.status===409);
 assert(!calls.some(c=>c.path==='/auth/v1/invite'||c.path.endsWith('/staff_access')&&c.method==='POST'));
});
Deno.test('Auth refusal releases the pending row and never grants staff access',async()=>{
 const {response,calls}=await run({providerReject:true});assert(response.status===409,await response.text());
 assert(calls.some(c=>c.path.endsWith('/staff_invitations')&&c.body?.status==='failed'));
 assert(!calls.some(c=>c.path.endsWith('/staff_access')&&c.method==='POST'));
});
Deno.test('a new invitation reserves before one Auth send and grants the selected scope once',async()=>{
 const {response,calls}=await run();assert(response.status===200,await response.text());
 const reserved=calls.findIndex(c=>c.path.endsWith('/staff_invitations')&&c.body?.status==='pending');
 assert(reserved>0&&reserved<calls.findIndex(c=>c.path==='/auth/v1/invite'));
 assert(calls.filter(c=>c.path==='/auth/v1/invite').length===1);
 const staff=calls.filter(c=>c.path.endsWith('/staff_access')&&c.method==='POST');
 assert(staff.length===1&&staff[0].body.role==='coach'&&staff[0].body.contact_scope==='assigned');
 assert(calls.some(c=>c.path.endsWith('/staff_invitations')&&c.body?.status==='invited'&&c.body.auth_user_id===target));
});

async function runReconcile(options:{role?:string;onboarding?:string;collision?:boolean;email?:string}={}){
 const env=Deno.env.get,fetch=globalThis.fetch;const calls:Array<{path:string;method:string;body:any;search:string}>=[];
 const nextEmail=options.email||'beta@example.invalid',oldEmail='old-beta@example.invalid';
 Deno.env.get=k=>({RVA_ENVIRONMENT:'local',RVA_APP_ORIGIN:'https://synthetic.invalid',RVA_PAYMENT_MODE:'synthetic',RVA_SYNTHETIC_EMAIL_ALLOWLIST:'beta@example.invalid',SUPABASE_URL:'https://synthetic.invalid',SUPABASE_SERVICE_ROLE_KEY:'test-key'}[k]);
 globalThis.fetch=async(input,init)=>{
  const request=new Request(input,init),url=new URL(request.url),text=await request.text(),body=text?JSON.parse(text):null;calls.push({path:url.pathname,method:request.method,body,search:url.search});
  let data:any=null;
  if(url.pathname==='/auth/v1/user')data={id:actor,email:'operator@example.invalid'};
  else if(url.pathname.endsWith('/rpc/staff_action_allowed'))data=true;
  else if(url.pathname.endsWith('/staff_access')){
   data=url.search.includes(actor)
    ?{user_id:actor,role:options.role||'owner',status:'active'}
    :{user_id:target,role:'coach',display_name:'Synthetic Beta',status:'active',onboarding_status:options.onboarding||'pending',contact_scope:'assigned'};
  }
  else if(url.pathname===`/auth/v1/admin/users/${target}`){
   data=request.method==='GET'?{id:target,email:oldEmail,email_confirmed_at:null,user_metadata:{staff_invite:true}}:{id:target,email:nextEmail};
  }
  else if(url.pathname==='/auth/v1/admin/users')data={users:options.collision?[{id:'other',email:nextEmail}]:[{id:target,email:oldEmail}]};
  else if(url.pathname.endsWith('/profiles'))data={contact_id:'bound-contact'};
  else if(url.pathname.endsWith('/contacts'))data=request.method==='GET'?[]:{id:'bound-contact',email:nextEmail};
  else if(url.pathname.endsWith('/staff_invitations'))data=[];
  else if(url.pathname.endsWith('/staff_access_audit'))data=[];
  else if(url.pathname==='/auth/v1/resend')data={};
  return new Response(JSON.stringify(data),{headers:{'content-type':'application/json'}});
 };
 try{
  const response=await handleRequest(new Request('https://synthetic.invalid/function',{method:'POST',headers:{authorization:'Bearer caller','content-type':'application/json'},body:JSON.stringify({action:'reconcile_pending_email',user_id:target,email:nextEmail,reason:'Replace rejected staging plus-address.'})}));
  return{response,calls};
 }finally{Deno.env.get=env;globalThis.fetch=fetch;}
}

Deno.test('pending staff email reconciliation preserves identity and reissues one setup message',async()=>{
 const {response,calls}=await runReconcile();assert(response.status===200,await response.text());
 const authUpdates=calls.filter(c=>c.path===`/auth/v1/admin/users/${target}`&&['PUT','PATCH'].includes(c.method));
 assert(authUpdates.length===1&&authUpdates[0].body.email==='beta@example.invalid');
 assert(calls.some(c=>c.path.endsWith('/contacts')&&['PUT','PATCH'].includes(c.method)));
 assert(calls.some(c=>c.path.endsWith('/staff_invitations')&&['PUT','PATCH'].includes(c.method)));
 assert(calls.filter(c=>c.path==='/auth/v1/resend').length===1);
 const resend=calls.find(c=>c.path==='/auth/v1/resend');
 assert(new URLSearchParams(resend?.search).get('redirect_to')==='https://synthetic.invalid/portal/?setup=staff');
 assert(!calls.some(c=>c.path==='/auth/v1/invite'||c.method==='DELETE'));
});
Deno.test('pending staff email reconciliation is owner-only',async()=>{
 const {response,calls}=await runReconcile({role:'admin'});assert(response.status===403);
 assert(!calls.some(c=>c.path.startsWith('/auth/v1/admin/users')));
});
Deno.test('pending staff email reconciliation refuses completed onboarding and collisions',async()=>{
 for(const options of [{onboarding:'complete'},{collision:true}]){
  const {response,calls}=await runReconcile(options);assert(response.status===409);
  assert(!calls.some(c=>c.path===`/auth/v1/admin/users/${target}`&&['PUT','PATCH'].includes(c.method)));
  assert(!calls.some(c=>c.path==='/auth/v1/resend'));
 }
});
