import { handleRequest as memberCoaching } from "../../supabase/functions/member-coaching/handler.ts";
import { handleRequest as request } from "../../supabase/functions/coach-companion-request/handler.ts";
import { handleRequest as knowledge } from "../../supabase/functions/coach-companion-knowledge/handler.ts";
import { handleRequest as review } from "../../supabase/functions/coach-companion-review/handler.ts";
import { handleRequest as override } from "../../supabase/functions/journey-override/handler.ts";
import { handleRequest as staffSign } from "../../supabase/functions/staff-agreement-sign/handler.ts";
const uid="10000000-0000-4000-8000-000000000001";
const own="20000000-0000-4000-8000-000000000001";
const cross="20000000-0000-4000-8000-000000000002";
function assert(ok:unknown,message="Assertion failed"):asserts ok {if(!ok)throw Error(message);}
type Handler = (req: Request) => Promise<Response>;
async function loadProductionEntrypoint(load: () => Promise<unknown>): Promise<Handler> {
 const serve = Deno.serve;
 const entrypoint: { handler?: Handler } = {};
 Deno.serve = ((handler: Handler) => {entrypoint.handler = handler;}) as unknown as typeof Deno.serve;
 try {await load();} finally {Deno.serve = serve;}
 assert(entrypoint.handler, "Edge entrypoint did not register a request handler");
 return entrypoint.handler;
}
const memberAccount = await loadProductionEntrypoint(() => import("../../supabase/functions/member-account/index.ts"));
const clientSign = await loadProductionEntrypoint(() => import("../../supabase/functions/agreement-sign/index.ts"));
type Call={path:string;method:string;body:Record<string,unknown>|null;auth:string|null};
async function run(handler:(r:Request)=>Promise<Response>,body:unknown,options:{staff?:boolean;allowed?:boolean;auth?:boolean;signError?:boolean;paid?:boolean;claimError?:boolean;paymentFixture?:boolean;receipt?:Record<string,unknown>}={}) {
 const originalFetch=globalThis.fetch,originalEnv=Deno.env.get;
 const calls:Call[]=[];
 const production = handler === memberAccount || handler === clientSign;
 const appOrigin = production ? "https://revitalizedacademy.com" : "https://synthetic.invalid";
 const supabaseUrl = production ? "https://voalfpxiyznnqfcqcymd.supabase.co" : "https://synthetic.invalid";
 Deno.env.get=(key:string)=>({RVA_ENVIRONMENT:production?"production":"local",RVA_APP_ORIGIN:appOrigin,RVA_PAYMENT_MODE:"synthetic",SUPABASE_URL:supabaseUrl,SUPABASE_SERVICE_ROLE_KEY:"synthetic-service-key"}[key]);
 globalThis.fetch=async(input:Request|string|URL,init?:RequestInit)=>{
  const req=new Request(input,init);const url=new URL(req.url);
  const text=await req.text();const data=text?JSON.parse(text):null;
  calls.push({path:url.pathname,method:req.method,body:data,auth:req.headers.get('authorization')});
  let result:unknown=null;let status=200;
  if(url.pathname==='/auth/v1/user') {result=options.auth===false?{message:'invalid token'}:{id:uid,email:'synthetic@example.invalid',email_confirmed_at:'2026-01-01T00:00:00Z'};if(options.auth===false)status=401;}
  else if(url.pathname.endsWith('/rpc/claim_onboarding_enrollment')){result=options.claimError?{message:'Invitation unavailable',code:'42501'}:'enrollment';if(options.claimError)status=400;}
  else if(url.pathname.endsWith('/rpc/member_paid_access_allowed'))result=options.paid!==false;
  else if(url.pathname.endsWith('/rpc/staff_action_allowed')){assert(req.headers.get('authorization')==='Bearer synthetic-caller-token','Permission RPC lost caller identity');result=options.allowed!==false&&(!data.p_contact_id||data.p_contact_id===own);}
  else if(url.pathname.includes('/rpc/sign_')){result=options.signError?{message:'Agreement content changed',code:'P0001'}:'acceptance';if(options.signError)status=400;}
  else if(url.pathname.endsWith('/staff_access'))result=options.staff===false?null:{role:'admin',display_name:'Synthetic',status:'active',onboarding_status:'complete'};
  else if(url.pathname.endsWith('/coach_companion_question_types'))result={question_type:'other',handling_mode:'coach_review',label:'Synthetic'};
  else if(url.pathname.endsWith('/client_access'))result={contact_id:own,status:'active',membership_id:null};
  else if(url.pathname.endsWith('/coach_companion_requests'))result={id:'request',...data};
  else if(url.pathname.endsWith('/coach_companion_reviews'))result={id:'review',...data};
  else if(url.pathname.endsWith('/follow_up_tasks'))result=[];
  else if(url.pathname.endsWith('/contact_journeys'))result={id:own,contact_id:own,journey_key:'synthetic'};
  else if(url.pathname.endsWith('/contact_journey_steps'))result={id:own,status:'pending'};
  else if(url.pathname.endsWith('/payment_records'))result={id:own,...options.receipt,...data};
  else if(url.pathname.endsWith('/journey_enrollment_activations'))result=options.paymentFixture?{id:own,contact_id:own,amount_cents:10000,currency:'USD',payment_status:'pending',...data}:{id:own,contact_id:cross};
  else if(url.pathname.endsWith('/client_agreements'))result={id:own,contact_id:own,status:'sent',required_client_signatures:1,agreement_templates:{status:'published'}};
  else if(url.pathname.endsWith('/staff_agreements'))result={id:own,staff_user_id:uid,status:'sent'};
  return new Response(JSON.stringify(result),{status,headers:{'content-type':'application/json'}});
 };
 try {const response=await handler(new Request(appOrigin+'/function',{method:'POST',headers:{...(production?{origin:appOrigin}:{}),authorization:'Bearer synthetic-caller-token','content-type':'application/json'},body:JSON.stringify(body)}));return {response,calls};}
 finally{globalThis.fetch=originalFetch;Deno.env.get=originalEnv;}
}
for(const [name,options,contact] of [['missing permission',{allowed:false},own],['cross contact',{allowed:true},cross]] as const)Deno.test('staff companion denies '+name+' before any privileged write',async()=>{
 const {response,calls}=await run(request,{question:'Synthetic question',contact_id:contact},options);assert(response.status===403);assert(!calls.some(c=>c.method==='POST'&&!c.path.includes('/rpc/')));
});
Deno.test('authorized staff companion request succeeds and uses own scoped contact',async()=>{const {response,calls}=await run(request,{question:'Synthetic question',contact_id:own});assert(response.status===200);assert(calls.some(c=>c.path.endsWith('/coach_companion_requests')&&c.body?.contact_id===own));});
Deno.test('member self-service remains own-contact only despite supplied contact ID',async()=>{const {response,calls}=await run(request,{question:'Synthetic question',contact_id:cross},{staff:false});assert(response.status===200);assert(calls.some(c=>c.path.endsWith('/coach_companion_requests')&&c.body?.contact_id===own));assert(!calls.some(c=>c.path.endsWith('/rpc/staff_action_allowed')));});
for(const [name,handler] of [['knowledge',knowledge],['review',review]] as const)Deno.test(name+' requires central active-staff permission before data access',async()=>{const {response,calls}=await run(handler,{action:'resolve'},{allowed:false});assert(response.status===403);assert(!calls.some(c=>/coach_companion_(reviews|requests|knowledge_sources)/.test(c.path)));});
Deno.test('financial access override rejects cross-contact before update or audit',async()=>{const {response,calls}=await run(override,{action:'access_override',activation_id:own,access_status:'active',reason:'Synthetic'});assert(response.status===403);assert(!calls.some(c=>c.method==='PATCH'||c.path.endsWith('/manual_override_audit')));});
for(const [name,handler,idKey] of [['client',clientSign,'client_agreement_id'],['staff',staffSign,'staff_agreement_id']] as const)Deno.test(name+' signing forwards displayed hash and caller JWT to atomic SQL; stale rejection cannot write',async()=>{
 const {response,calls}=await run(handler,{action:'sign',[idKey]:own,signer_name:'Synthetic Signer',accepted_terms:true,expected_content_hash:'displayed-hash'},{signError:true});assert(response.status===409);const rpc=calls.find(c=>c.path.includes('/rpc/sign_'));assert(rpc?.body?.p_expected_content_hash==='displayed-hash');assert(rpc.auth==='Bearer synthetic-caller-token');assert(!calls.some(c=>c.method==='PATCH'||c.path.endsWith('/agreement_acceptances')||c.path.endsWith('/staff_agreement_acceptances')));
});
Deno.test('invalid authentication stops before data lookup',async()=>{const {response,calls}=await run(request,{question:'Synthetic'},{auth:false});assert(response.status===401);assert(calls.length===1);});

Deno.test('payment-restricted member companion request is denied before any privileged write',async()=>{const {response,calls}=await run(request,{question:'Synthetic question'},{staff:false,paid:false});assert(response.status===403);assert(!calls.some(c=>c.path.endsWith('/coach_companion_requests')&&c.method==='POST'));});
Deno.test('client cannot send both signature roles through Edge',async()=>{const {response,calls}=await run(clientSign,{action:'sign',client_agreement_id:own,accepted_terms:true,signatures:[{signer_role:'primary_client',signer_name:'One'},{signer_role:'secondary_client',signer_name:'Two'}]});assert(response.status===400);assert(!calls.some(c=>c.path.includes('/rpc/sign_')));});

Deno.test('restricted coaching API stops before looking up assignments',async()=>{const {response,calls}=await run(memberCoaching,{action:'complete_assignment',assignment_id:own},{paid:false});assert(response.status===403);assert(!calls.some(c=>c.path.endsWith('/client_assignments')));});
Deno.test('onboarding claim forwards caller identity and never creates or changes Auth users',async()=>{const {response,calls}=await run(memberAccount,{token:'a'.repeat(64)});assert(response.status===200);const call=calls.find(c=>c.path.endsWith('/rpc/claim_onboarding_enrollment'));assert(call?.auth==='Bearer synthetic-caller-token');assert(!calls.some(c=>c.path.includes('/admin/users')||c.path.endsWith('/profiles')||c.path.endsWith('/client_access')));});
Deno.test('wrong onboarding recipient remains denied and cannot activate an account',async()=>{const {response,calls}=await run(memberAccount,{token:'a'.repeat(64)},{claimError:true});assert(response.status===403);assert(!calls.some(c=>c.method==='PATCH'||c.path.includes('/admin/users')));});

Deno.test('recording a partial payment preserves the contracted amount and currency',async()=>{
 const {response,calls}=await run(override,{action:'record_payment',journey_id:own,payment_method:'cash',amount_cents:100,currency:'USD',reason:'Synthetic partial payment'},{paymentFixture:true});
 assert(response.status===200,await response.text());
 const updates=calls.filter(c=>c.path.endsWith('/journey_enrollment_activations')&&c.method==='PATCH');assert(updates.length>0);
 assert(updates.every(c=>!Object.hasOwn(c.body||{},'amount_cents')&&!Object.hasOwn(c.body||{},'currency')),'Payment receipt must not reset contract price');
 assert(calls.some(c=>c.path.endsWith('/payment_records')&&c.body?.amount_cents===100&&!Object.hasOwn(c.body,'provider')));
});

Deno.test('manual receipts cannot claim online processing or edit payments outside their scope',async()=>{
 for(const [payment_method, amount_cents] of [['integrated_processor',100],['paypal',100],['cash',0],['cash',1.5]]){
  const {response,calls}=await run(override,{action:'record_payment',journey_id:own,payment_method,amount_cents,currency:'USD',reason:'Test'});
  assert(response.status===400);
  assert(!calls.some(c=>c.path.endsWith('/payment_records')||c.method==='PATCH'));
 }
 for(const [receipt,status] of [
  [{contact_id:cross,payment_method:'cash'},403],
  [{contact_id:own,payment_method:'integrated_processor'},409],
  [{contact_id:own,payment_request_id:own},409],
 ] as const){
  const {response,calls}=await run(override,{action:'reverse_payment',payment_id:own,reason:'Test'},{receipt:{status:'recorded',...receipt}});
  assert(response.status===status);
  assert(!calls.some(c=>c.method==='PATCH'||c.path.endsWith('/manual_override_audit')));
 }
});

Deno.test('manual receipts reject provider fields and gateway payment methods before writing', async () => {
 const receipt = {action:'record_payment', journey_id:own, payment_method:'cash', amount_cents:100, currency:'USD', reason:'Fixture'};
 for (const extra of [{provider:'ignored'}, {provider:'nmi'}, {provider:null}, {provider_customer_id:'fixture'}, {gateway:'other'},
   {payment_method:'integrated_processor'}, {payment_method:'paypal'}]) {
   const {response, calls} = await run(override, {...receipt, ...extra}, {paymentFixture:true});
   assert(response.status === 400);
   assert(calls.every(c=>c.method==='GET' || c.path.endsWith('/rpc/staff_action_allowed')));
 }
});
