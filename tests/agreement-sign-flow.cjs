const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const { createClient } = require('@supabase/supabase-js');
const { createHandler } = require('../supabase/functions/member-enrollment-signup/handler.ts');
const { eligible } = require('../supabase/functions/member-enrollment-signup/eligibility.ts');
const origin = 'http://localhost:3000', email = 'client@example.invalid', other = 'helper@example.invalid';
const token = 'a'.repeat(64), link = origin+'/member/onboarding/#enroll='+token;
const env = { RVA_ENVIRONMENT:'local', RVA_PAYMENT_MODE:'synthetic', RVA_APP_ORIGIN:origin,
  SUPABASE_URL:'http://localhost:54321', RVA_SYNTHETIC_EMAIL_ALLOWLIST:[email,other].join(',') };
global.Deno = { env:{ get:key=>env[key] } };
const html = fs.readFileSync('member/onboarding/index.html','utf8');
const script = fs.readFileSync('member/onboarding/onboarding.js','utf8');
const tick = () => new Promise(resolve=>setTimeout(resolve,10));

function fixture({stale=false, duplicate=false, mailError=false, invalid=false}={}){
  const calls=[], messages=[];
  const created_at='2026-12-30T12:00:00.000001Z';
  const rows={
    journey_access_links:{contact_id:'contact',journey_id:'journey',created_at},
    contacts:{email}, client_access:{membership_id:'membership'},
    notification_delivery_jobs:{client_agreement_id:'agreement',recipient:email},
    client_agreements:{activation_id:'activation'},client_memberships:{activation_id:'activation'},
    journey_enrollment_activations:{id:'activation'}
  };
  // Exercise the real PostgREST filters, including the delivery timestamp
  // which stops matching the agreement after a resend.
  const db=createClient(env.SUPABASE_URL,'local',{global:{fetch:async url=>{
    const u=new URL(url),table=u.pathname.split('/').pop(),q=u.searchParams;
    if(table==='journey_access_links' && (invalid || q.get('token_hash')!=='eq.'+require('crypto').createHash('sha256').update(token).digest('hex')))return Response.json([]);
    if(table==='client_agreements'){
      if(q.get('sent_at')==='gt.'+created_at)return Response.json(stale?[{id:'agreement'}]:[]);
      assert.equal(q.get('sent_at'),'eq.'+created_at);
      assert.equal(q.get('company_approved_at'),'eq.'+created_at);
      if(stale)return Response.json([]);
    }
    return Response.json([rows[table]]);
  }}});
  const handler=createHandler({
    reserve:(...args)=>eligible(db,...args),
    generate:async address=>{calls.push(['generate',address]);return duplicate?null:'confirmation';},
    mail:async (_,content)=>{if(mailError)throw Error('private');messages.push(content.text.match(/http:\/\/\S+/)[0]);}
  });
  async function page(url){
    const dom=new JSDOM(html,{url,runScripts:'outside-only'}),w=dom.window,d=w.document;
    const el=id=>d.getElementById(id);
    let current=null,notify,signed=false;
    w.RVA_ENV={appOrigin:origin};
    w.supabase={createClient:()=>({
      functions:{invoke:async(name,{body})=>{
        assert.equal(name,'member-enrollment-signup');
        const r=await handler(new Request(origin,{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(body)}));
        return {data:await r.json(),error:!r.ok};
      }},
      auth:{
        getUser:async()=>({data:{user:current}}),
        onAuthStateChange:fn=>{notify=fn;},
        signInWithPassword:async()=>{calls.push(['login']);return {error:{code:'invalid_credentials'}};},
        verifyOtp:async args=>{
          calls.push(['verify',args.token_hash,args.type]);
          if(args.token_hash!=='confirmation')return {error:true};
          current={id:'client',email,email_confirmed_at:'now'};
          const session={user:current};
          notify('SIGNED_IN',session);
          return {data:{session,user:current}};
        }
      },
      rpc:async(name,args)=>{
        calls.push([name,args]);
        if(name==='sign_client_agreement_atomic')signed=true;
        return {data:{enrollments:[],agreements:[{name:'Test',client_agreement_id:'agreement',signer_role:'primary_client',
          status:signed?'signed':'sent',already_signed:signed,content_text:'Synthetic terms',content_hash:'snapshot'}]}};
      }
    })};
    w.eval(script);await tick();
    assert.equal(w.location.hash,'');
    async function submit(address,button='create-account'){
      el('email').value=address;el('password').value='synthetic-password';el(button).click();
      for(let n=0;n<100 && el(button).disabled;n++)await tick();
    }
    return {el,d,submit,close:()=>w.close()};
  }
  return {page,calls,messages};
}

test('private link → signup → new confirmation tab → verified claim → review and sign',async()=>{
  const f=fixture(),first=await f.page(link);
  await first.submit(email.toUpperCase());
  assert.equal(first.el('signup-confirmation').hidden,false);
  assert.equal(first.el('password').value,'');
  first.close();
  const next=await f.page(f.messages[0]);
  assert.deepEqual(f.calls.map(c=>c[0]),['generate','verify','claim_onboarding_enrollment','my_onboarding_context']);
  assert.equal(f.calls[2][1].p_token,token);
  assert.equal(next.d.querySelector('details').open,true);
  assert.equal(next.d.querySelector('.agreement-copy').textContent,'Synthetic terms');
  const form=next.d.querySelector('#agreements form');
  form.querySelector('input').value='Synthetic Client';
  form.querySelector('[type=checkbox]').checked=true;
  form.querySelector('button').click();await tick();
  assert.equal(f.calls[4][0],'sign_client_agreement_atomic');
  assert.equal(f.calls[4][1].p_expected_content_hash,'snapshot');
  assert.match(next.el('agreements').textContent,/Agreement Signed/);
  next.close();
});

for(const option of ['stale','duplicate','mailError','invalid'])test(option+' cannot report confirmation sent',async()=>{
  const f=fixture({[option]:true}),p=await f.page(link);
  await p.submit(email);
  assert.match(p.el('status').textContent,/newest agreement email/);
  if(option==='stale'){
    assert.match(p.el('status').textContent,/link was replaced/);
    await p.submit(email,'sign-in');
    assert.match(p.el('status').textContent,/newest agreement email/);
  }
  assert.equal(p.el('signup-confirmation').hidden,true);
  assert.equal(f.messages.length,0);
  if(option==='stale'||option==='invalid')assert.equal(f.calls.length,0);
  p.close();
});
test('wrong address at signup and login shows only current primary recipient without creating a user',async()=>{
  const f=fixture(),p=await f.page(link);
  for(const button of ['create-account','sign-in']){
    await p.submit(other,button);
    assert.ok(p.el('status').textContent.includes(email));
  }
  assert.equal(f.calls.length,0);
  p.close();
  const bad=await fixture({invalid:true}).page(link);
  await bad.submit(other);
  assert.ok(!bad.el('status').textContent.includes(email));
  bad.close();
});
test('failed confirmation cannot claim or render',async()=>{
  const f=fixture(),p=await f.page(link+'&confirm=expired');
  assert.match(p.el('status').textContent,/expired/);
  assert.deepEqual(f.calls.map(c=>c[0]),['verify']);
  p.close();
});
