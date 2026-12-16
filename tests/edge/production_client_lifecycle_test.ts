import {sendReset} from '../../supabase/functions/member-password-reset/mail.ts';
import {canRecover, type Dependencies, createHandler as recovery} from '../../supabase/functions/member-password-reset/handler.ts';
import {createHandler as delivery} from '../../supabase/functions/client-lifecycle-delivery/handler.ts';
function assert(value:unknown):asserts value{if(!value)throw Error('Assertion failed');}
async function fixture(work:()=>Promise<void>){const old=Deno.env.get;Deno.env.get=key=>({RVA_ENVIRONMENT:'production',RESEND_API_KEY:'local',SUPABASE_URL:'https://voalfpxiyznnqfcqcymd.supabase.co',RVA_APP_ORIGIN:'https://revitalizedacademy.com'}[key]);try{await work();}finally{Deno.env.get=old;}}
const req=(body:unknown,origin='https://revitalizedacademy.com')=>new Request('https://voalfpxiyznnqfcqcymd.supabase.co/functions/v1/test',{method:'POST',headers:{origin,Authorization:'Bearer local-fixture','content-type':'application/json'},body:JSON.stringify(body)});
const email = 'new@example.invalid';
const contactId = '12345678-1234-4234-8234-123456789012';
const staffBody = {action:'staff_reset',contact_id:contactId};
const release = {rva_trial_reserved:false,rva_trial_confirm_before_invite:false,rva_trial_reservation_id:'operation-id'};
const member = {id:'member-id', email, confirmation_sent_at:'2026-12-10T22:20:00Z', app_metadata:release};
const props = {verification_type:'recovery',hashed_token:'LOCAL-SECRET&extra=1'};
function mock(overrides:Partial<Dependencies> = {}) {
  const calls:string[] = [];
  let captured = '';
  const handler = recovery({
    actor: async token => { calls.push('verify'); return token==='local-fixture'?'staff-id':null; },
    begin: async request => {
      calls.push(JSON.stringify(request));
      return {outcome:'pending',attempt_id:'attempt-id',member_id:member.id,email};
    },
    lookup: async id => { calls.push('lookup:'+id); return member; },
    generate: async recipient => { calls.push('generate:'+recipient);return {user:member,properties:props}; },
    mail: async (recipient,url,id) => {
      calls.push('mail:'+recipient+':'+id);
      await sendReset(recipient,url,id,async (to,options) => {
        assert(to==='https://api.resend.com/emails');
        assert(new Headers(options?.headers).get('Idempotency-Key')==='member-recovery-attempt-id');
        captured = String(options?.body);
        return Response.json({id:'capture'});
      });
    },
    finish: async (id,result) => { calls.push('finish:'+id+':'+result); },
    ...overrides,
  });
  return {handler,calls,mail:()=>captured};
}

for (const staff of [false,true]) Deno.test('released unconfirmed trial reaches sender via '+(staff?'staff':'self-service'),()=>fixture(async()=>{
  const t=mock(), r=await t.handler(req(staff?staffBody:{email:' New@Example.INVALID '})), data=await r.json();
  assert(r.status===200 && data.ok && (staff ? data.outcome==='accepted' : data.message.includes('If that email')));
  const body=JSON.parse(t.mail()), url=new URL(body.text.split('\n')[1]);
  assert(body.to.length===1 && body.to[0]===email && body.html.includes(url.href));
  assert(url.origin==='https://revitalizedacademy.com' && url.pathname==='/member/password-reset.html');
  assert(url.searchParams.size===1 && url.searchParams.get('token_hash')===props.hashed_token);
  assert(JSON.stringify(t.calls)===JSON.stringify([
    ...(staff?['verify']:[]), JSON.stringify(staff?{actorId:'staff-id',contactId}:{email}),
    'lookup:member-id','generate:'+email,'mail:'+email+':attempt-id','finish:attempt-id:accepted',
  ]));
  assert(!/LOCAL-SECRET|example.invalid|member-id/.test(JSON.stringify(data)));
}));

Deno.test('only already confirmed or released, invited trial accounts can recover',()=>{
  assert(!member.hasOwnProperty('email_confirmed_at') && canRecover(member, member.id, email));
  const confirmed={...member,email_confirmed_at:'2026-12-10',app_metadata:{}};
  assert(canRecover(confirmed,member.id,email));
  for(const overrides of [
    {id:'other'}, {email:'wrong@example.invalid'}, {confirmation_sent_at:undefined},
    {app_metadata:{}}, {app_metadata:{...release,rva_trial_reservation_id:' '}},
    {app_metadata:{...release,rva_trial_confirm_before_invite:undefined}},
    {app_metadata:{...release,rva_trial_reserved:true}},
    {app_metadata:{...release,rva_trial_confirm_before_invite:true}},
    {deleted_at:'2026-12-10'}, {banned_until:'2099-01-01'}, {banned_until:'invalid'},
  ]) assert(!canRecover({...member,...overrides},member.id,email));
  assert(!canRecover({...confirmed,app_metadata:{rva_trial_reserved:true}},member.id,email));
  assert(!canRecover({...confirmed,app_metadata:{rva_trial_confirm_before_invite:true}},member.id,email));
});

Deno.test('recovery rejects foreign origins, forged recipients, missing staff identity and denied scope before delivery',()=>fixture(async()=>{
  const t=mock();
  assert((await t.handler(req({email},'https://beta.revitalizedacademy.com'))).status===403);
  assert((await t.handler(req({...staffBody,email}))).status===400);
  assert((await t.handler(req({...staffBody,actor_id:'owner'}))).status===400);
  assert((await t.handler(req({...staffBody,contact_id:'bad'}))).status===400);
  const anonymous=req(staffBody); anonymous.headers.delete('authorization');
  assert((await t.handler(anonymous)).status===401 && !t.calls.length);
  const denied=mock({begin:async()=>null});
  assert((await denied.handler(req(staffBody))).status===403 && denied.calls.join()==='verify');
  const wrong=mock({actor:async()=>null});
  assert((await wrong.handler(req(staffBody))).status===401 && !wrong.calls.length);
}));

Deno.test('failures stay neutral to the public, staff see sanitized results, errors are never logged verbatim',()=>fixture(async()=>{
  const failure=async()=>{throw Error('RAW-PROVIDER-SECRET');};
  const outcomes:[string,Partial<Dependencies>][]=[
    ['invalid',{begin:async()=>({outcome:'invalid'})}],
    ['no_match',{begin:async()=>({outcome:'no_match'})}],
    ['limited',{begin:async()=>({outcome:'limited'})}],
    ['ineligible',{begin:async()=>({outcome:'ineligible'})}],
    ['unavailable',{begin:failure}],
    ['lookup_failed',{lookup:failure}],
    ['identity',{lookup:async()=>({...member,app_metadata:{}})}],
    ['identity',{generate:async()=>({user:{...member,id:'other'},properties:props})}],
    ['identity',{generate:async()=>({user:{...member,email:'other@example.invalid'},properties:props})}],
    ['identity',{generate:async()=>({user:{...member,app_metadata:{rva_trial_reserved:true}},properties:props})}],
    ['token_failed',{generate:failure}],
    ['token_failed',{generate:async()=>({user:member,properties:{...props,verification_type:'signup'}})}],
    ['token_failed',{generate:async()=>({user:member,properties:null})}],
    ['send_failed',{mail:failure}],
    ['send_failed',{mail:(to,url,id)=>sendReset(to,url,id,async()=>Response.json({error:'RAW-PROVIDER-SECRET'},{status:429}))}],
    ['send_failed',{mail:(to,url,id)=>sendReset(to,url,id,async()=>Response.json({}))}],
    ['audit_failed',{finish:failure}],
  ];
  const log:string[]=[],warn=console.warn,error=console.error;
  console.warn=console.error=(...args)=>log.push(args.join(' '));
  try {
    const expected=await (await mock().handler(req({email}))).text();
    for(const [outcome,overrides] of outcomes) {
      const t=mock(overrides),result=await t.handler(req({email}));
      assert(result.status===200 && await result.text()===expected);
      if(outcome!=='audit_failed') assert(!t.mail());
      if(!overrides.begin && !overrides.finish) assert(t.calls.at(-1)==='finish:attempt-id:'+outcome);
      const staff=await mock(overrides).handler(req(staffBody));
      assert(JSON.stringify(await staff.json())===JSON.stringify({ok:false,outcome}));
      assert(log.at(-1)?.endsWith(outcome));
    }
    assert(!/LOCAL-SECRET|RAW-PROVIDER-SECRET|example.invalid|member-id|staff-id|local-fixture/.test(log.join(' ')));
  } finally {console.warn=warn; console.error=error;}
}));
for(const kind of ['normal','already-processed','unauthorized','provider-failed','beta-url'])Deno.test('agreement dispatcher '+kind,()=>fixture(async()=>{
 const finishes:any[]=[];let sends=0;const handler=delivery({user:async()=>kind==='unauthorized'?null:'owner',claim:async()=>kind==='already-processed'?null:{id:'job',recipient:'local@example.invalid',subject:'Agreement',body:(kind==='beta-url'?'https://beta.revitalizedacademy.com':'https://revitalizedacademy.com')+'/member/onboarding/#enroll=LOCAL-SECRET'},send:async()=>{sends++;if(kind==='provider-failed')throw Error('LOCAL-SECRET');return 'provider-id';},finish:async(...args)=>{finishes.push(args);}});
 const result=await handler(req({client_agreement_id:'12345678-1234-4234-8234-123456789012'})),text=await result.text();assert(!text.includes('LOCAL-SECRET'));
 if(kind==='normal'){assert(sends===1&&finishes[0][2]==='provider-id'&&result.status===200);}if(kind==='unauthorized')assert(result.status===401&&sends===0);if(kind==='already-processed')assert(sends===0);if(kind==='provider-failed'||kind==='beta-url')assert(result.status===502&&finishes[0][2]===null);
}));
Deno.test('agreement dispatcher cannot send malformed ID or foreign-origin request',()=>fixture(async()=>{const handler=delivery({user:async()=> 'owner',claim:async()=>{throw Error('must not call');},send:async()=>'',finish:async()=>{}});assert((await handler(req({client_agreement_id:'bad'}))).status===400);assert((await handler(req({},'https://beta.revitalizedacademy.com'))).status===403);}));
Deno.test('legacy activation no longer creates or auto-verifies Auth users; requires caller-verified claim',()=>fixture(async()=>{
 const {createHandler}=await import('../../supabase/functions/member-account/handler.ts');const calls:any[]=[];
 const handler=createHandler({verified:async()=>true,claim:async(...args)=>{calls.push(args);}});const token='a'.repeat(64);
 assert((await handler(req({token,password:'must-never-be-used',email:'different@example.invalid'}))).status===200);assert(calls.length===1&&calls[0][0]==='local-fixture'&&calls[0][1]===token);
 const get=new Request('https://voalfpxiyznnqfcqcymd.supabase.co/functions/v1/member-account?token='+token,{headers:{origin:'https://revitalizedacademy.com'}});assert((await handler(get)).status===405);
}));
Deno.test('legacy activation cannot claim an unverified account',()=>fixture(async()=>{const {createHandler}=await import('../../supabase/functions/member-account/handler.ts');const handler=createHandler({verified:async()=>false,claim:async()=>{throw Error('must not call');}});assert((await handler(req({token:'a'.repeat(64)}))).status===401);}));
Deno.test('legacy signing cannot forge two adult signatures or replace the expected content hash',()=>fixture(async()=>{
 const {createHandler}=await import('../../supabase/functions/agreement-sign/handler.ts'),calls:any[]=[];const handler=createHandler({verified:async()=>true,rpc:async(...args)=>{calls.push(args);}}),id='12345678-1234-4234-8234-123456789012';
 const base={action:'sign',client_agreement_id:id,accepted_terms:true,expected_content_hash:'current-hash',signatures:[{signer_role:'primary_client',signer_name:'Local Adult'}]};
 assert((await handler(req({...base,signatures:[...base.signatures,...base.signatures]}))).status===400);assert(calls.length===0);
 assert((await handler(req(base))).status===200);assert(calls[0][0]==='local-fixture'&&calls[0][1]==='sign_client_agreement_atomic'&&calls[0][2].p_expected_content_hash==='current-hash');
}));
Deno.test('legacy signing denies unverified users and never exposes backend errors',()=>fixture(async()=>{const {createHandler}=await import('../../supabase/functions/agreement-sign/handler.ts');let valid=false;const handler=createHandler({verified:async()=>valid,rpc:async()=>{throw Error('PRIVATE-ANSWERS');}}),body={action:'view',client_agreement_id:'12345678-1234-4234-8234-123456789012'};assert((await handler(req(body))).status===401);valid=true;const r=await handler(req(body));assert(r.status===409&&!(await r.text()).includes('PRIVATE-ANSWERS'));}));
