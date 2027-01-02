import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {createHash,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import {createClient} from '@supabase/supabase-js';
import {createHandler as privateDelivery} from '../supabase/functions/client-lifecycle-delivery/handler.ts';
import {createHandler as signup} from '../supabase/functions/member-enrollment-signup/handler.ts';
import {eligible} from '../supabase/functions/member-enrollment-signup/eligibility.ts';

const email='member@example.invalid',agreement=randomUUID(),activation=randomUUID(),claim='b'.repeat(64);
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const read=path=>readFileSync(path,'utf8');
function staff(t){
  const {window}=new JSDOM(read('portal/index.html'),{runScripts:'outside-only'});
  t.after(()=>window.close());
  const doc=window.document, el=name=>doc.getElementById('lifecycle-'+name);
  const state={email,enrollment_created:true,activation_id:activation,activation_status:'pending',
    agreement_status:'signed',account_claimed:false,member_access:'onboarding',terms_locked:true};
  const actions=[];
  const client={
    auth:{onAuthStateChange(){}},
    async rpc(name,args){
      if(name==='production_client_enrollment_state')return {data:structuredClone(state)};
      if(name==='production_client_plan_options')return {data:{plans:[]}};
      actions.push([name,structuredClone(args)]);
      return {data:agreement};
    },
    functions:{async invoke(name,params){actions.push([name,structuredClone(params)]);return {data:{provider_accepted:true}};}},
  };
  window.RA_PORTAL={authClient:client,currentStaffRole:()=> 'owner',currentUserId:()=> 'staff',hasPermission:()=>true};
  window.eval(read('portal/portal-client-lifecycle.js'));
  window.confirm=()=>true;
  const event=name=>doc.dispatchEvent(new window.CustomEvent(name,{detail:{contact:{id:'contact'}}}));
  return {window,client,el,state,actions,event,open:async()=>{event('ra:contact-opened');await tick();}};
}

test('signed unclaimed enrollment sends exactly one private invitation and leaves agreement locked',async t=>{
  const f=staff(t);await f.open();
  const invite=f.el('invite-account');
  assert.equal(invite.hidden,false);
  assert.equal(f.el('prepare-agreement').disabled,true);
  f.window.confirm=()=>false;invite.click();assert.deepEqual(f.actions,[]);
  f.window.confirm=message=>message.includes(email);
  invite.click();invite.click();await tick();
  assert.deepEqual(f.actions,[
    ['issue_signed_account_invitation',{p_contact_id:'contact',p_activation_id:activation,p_expected_email:email}],
    ['client-lifecycle-delivery',{body:{client_agreement_id:agreement}}],
  ]);
  assert.match(f.el('status').textContent,/provider accepted/);
  assert.equal(f.el('prepare-agreement').disabled,true);
  f.event('ra:contact-closed');
  assert.equal(invite.hidden,true);
});

test('no invite for claimed, unsigned, suspended, or stale contacts',async t=>{
  const f=staff(t);
  const original=structuredClone(f.state);
  for(const change of [{account_claimed:true},{agreement_status:'sent'},{member_access:'suspended'},
    {activation_status:'active'},{email:null}]){
    Object.assign(f.state,original,change);await f.open();
    assert.equal(f.el('invite-account').hidden,true);f.el('invite-account').click();
  }
  assert.deepEqual(f.actions,[]);
  Object.assign(f.state,original);await f.open();
  f.el('invite-account').click();
  f.event('ra:contact-closed');await tick();
  assert.equal(f.actions.length,1);
  assert.equal(f.el('status').textContent,'');
});

test('missing provider receipt never reports email accepted',async t=>{
  const f=staff(t);await f.open();
  f.client.functions.invoke=async()=>({data:{ok:true,queued_or_already_processed:true}});
  f.el('invite-account').click();await tick();
  assert.match(f.el('status').textContent,/could not be confirmed/);
});

test('private delivery handler accepts only a well-formed account link and exposes no token',async t=>{
  const origin='https://revitalizedacademy.com';
  // The existing handler requires production-shaped bindings. All dependencies
  // are in-memory fixtures. Neither Auth nor a provider receives any request.
  globalThis.Deno={env:{get:key=>({RVA_ENVIRONMENT:'production',RVA_APP_ORIGIN:origin,
    SUPABASE_URL:'https://voalfpxiyznnqfcqcymd.supabase.co'})[key]}};
  t.after(()=>delete globalThis.Deno);
  const mailbox=[],receipts=[];
  let link=origin+'/member/onboarding/#enroll='+claim;
  const handler=privateDelivery({
    user:async()=> 'owner',claim:async()=>({id:'job',account_setup:true,recipient:email,subject:'Set up your account',body:link}),
    send:async job=>{mailbox.push(job);return 'simulated:one';},
    finish:async(...args)=>{receipts.push(args);},
  });
  const run=()=>handler(new Request(origin,{method:'POST',headers:{origin},body:JSON.stringify({client_agreement_id:agreement})}));
  const response=await run();
  assert.deepEqual(await response.json(),{ok:true,provider_accepted:true});
  assert.equal(mailbox[0].recipient,email);
  assert.deepEqual(receipts,[['owner','job','simulated:one']]);
  link=origin+'/member/onboarding/#invite='+claim;
  assert.equal((await run()).status,502);
  assert.equal(mailbox.length,1);
});

test('account-only signup checks the delivered hash and email, then mails a verification link',async t=>{
  const config={RVA_ENVIRONMENT:'local',RVA_PAYMENT_MODE:'synthetic',RVA_APP_ORIGIN:'http://localhost:3000',
    SUPABASE_URL:'http://localhost:54321',RVA_SYNTHETIC_EMAIL_ALLOWLIST:email+',other@example.invalid'};
  globalThis.Deno={env:{get:key=>config[key]}};
  t.after(()=>delete globalThis.Deno);
  const mailbox=[],calls=[];
  const db=createClient(config.SUPABASE_URL,'synthetic',{global:{fetch:async(url,opts)=>{
    const u=new URL(url);
    assert.equal(u.origin,config.SUPABASE_URL);
    if(u.pathname.endsWith('/journey_access_links'))return Response.json([]);
    assert.ok(u.pathname.endsWith('/rpc/signed_account_signup_available'));
    calls.push(JSON.parse(opts.body));
    return Response.json(calls.at(-1).p_email===email);
  }}});
  const handler=signup({reserve:(...args)=>eligible(db,...args),generate:async()=> 'test-confirmation',
    mail:async(to,content)=>{mailbox.push({to,content});}});
  const request=address=>handler(new Request(config.RVA_APP_ORIGIN,{method:'POST',
    headers:{origin:config.RVA_APP_ORIGIN,'content-type':'application/json'},
    body:JSON.stringify({email:address,password:'synthetic-only',enroll:claim})}));
  assert.equal((await (await request('other@example.invalid')).json()).state,'unavailable');
  assert.equal(mailbox.length,0);
  assert.equal((await (await request(email)).json()).state,'sent');
  assert.deepEqual(calls.at(-1),{p_email:email,p_token_hash:createHash('sha256').update(claim).digest('hex')});
  assert.equal(mailbox.length,1);assert.equal(mailbox[0].to,email);
  assert.ok(mailbox[0].content.text.includes('#confirm=test-confirmation&enroll='+claim));
});
