'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const path=require('node:path');
const {JSDOM}=require('jsdom');
const root=process.env.RVA_SUPERSESSION_TEST_UI_DIR||path.resolve(__dirname,'..');
const read=file=>readFileSync(path.resolve(root,file),'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const linkId='970cc70c-e041-454b-bc45-ba64926e535a';
const activation='a9255eb9-3599-4052-b76a-aa33c20f6104';
const fragment='#payment/'+linkId;
const linkRpc='my_enrollment_payment_link';
const signedStatement=()=>({activation_id:activation,amount_cents:0,currency:'CAD',kind:'statement',expires_at:'2099-01-01T00:00:00Z'});
const agreement=()=>({client_agreement_id:'signed-replacement',content_hash:'hash',content_text:'Signed replacement terms',
  signer_role:'primary_client',status:'sent',name:'Test contract',template_version:'V1',required_client_signatures:1,accepted_signatures:0});
const replacement=()=>({
  activation_id:activation,program_name:'6-Month Intensive',payment_status:'paid',payment_satisfied:true,
  currency:'CAD',amount_cents:900000,external_payment:{
    supersession:true,paid_cents:300000,total_cents:900000,currency:'CAD',threshold_cents:300000,
    threshold_met:true,balance_cents:600000,due_today_cents:0,frequency:'monthly',deposit_schedule:[],
    schedule:Array.from({length:5},(_,i)=>({amount_cents:120000,due_date:'2098-0'+(i+1)+'-01'}))
  }
});
async function page(t,{row=replacement(),hash=fragment,resolve=signedStatement,agreements=[agreement()]}={}){
  const {window:w}=new JSDOM(read('member/index.html'),{
    runScripts:'outside-only',url:'https://isolated.example.invalid/member/'+hash
  });
  t.after(()=>w.close());
  const doc=w.document,$=selector=>doc.querySelector(selector);
  const calls=[],context={enrollments:[row],agreements,full_access:false};
  let user=null,authChanged;
  w.RVA_ENV={supabaseUrl:'https://auth.example.invalid',supabaseKey:'mock'};
  w.supabase={createClient:()=>({
    auth:{
      getUser:async()=>({data:{user}}),
      onAuthStateChange:fn=>{authChanged=fn;},
      signInWithPassword:async()=>{user={id:'synthetic-member',email:'verified@example.invalid',email_confirmed_at:'verified'};return {};},
      signOut:async()=>{user=null;authChanged('SIGNED_OUT');return {};}
    },
    rpc:async(name,args)=>{
      calls.push({name,...args});
      if(name==='my_onboarding_context')return {data:structuredClone(context)};
      if(name===linkRpc)return {data:await resolve()};
      if(name==='sign_client_agreement_atomic'){
        Object.assign(agreements[0],{status:'signed',already_signed:true,accepted_signatures:1});
        return {data:true};
      }
      throw Error('Unexpected RPC '+name);
    }
  })};
  w.eval(read('member/onboarding/onboarding.js'));
  await tick();
  assert.deepEqual(calls,[]);
  assert.equal($('[data-external-due]'),null);
  $('#email').value='verified@example.invalid';
  $('#password').value='fixture-password';
  $('#sign-in').click();
  await tick();
  const refresh=async()=>{$('#refresh').click();await tick();};
  return {w,doc,$,calls,context,refresh};
}
function assertUnavailable($){
  assert.match($('[data-payment-link-warning]').textContent,/unavailable.*expired/);
  assert.equal($('[data-payment-statement]'),null);
  assert.equal($('[data-external-due]'),null);
  assert.doesNotMatch($('#enrollments').textContent,/Due today|CAD|\$/);
}
test('Issued member statement resolves only after authentication and keeps the replacement agreement first',async t=>{
  const {doc,$,calls,context,refresh}=await page(t);
  assert.deepEqual(calls,[{name:'my_onboarding_context'},{name:linkRpc,p_link_id:linkId}]);
  assert.equal(doc.activeElement,$('#agreements summary'));
  assert.equal($('[data-payment-statement] [data-external-due]').textContent,'Due today · CAD $0.00');
  assert.equal(doc.querySelectorAll('#enrollments details[open] li').length,5);
  assert.equal($('a[href*="/pay/"]'),null);
  context.enrollments.push({activation_id:'different',program_name:'Unrelated enrollment',amount_cents:47400,currency:'CAD'});
  await refresh();
  assert.doesNotMatch($('#enrollments').textContent,/Unrelated|474\.00/);
  context.enrollments[0].external_payment.due_today_cents=120000;
  await refresh();
  assertUnavailable($);
  assert.ok($('#agreements form'));
});
test('An authenticated waived trial with no context currency uses the verified CAD statement',async t=>{
  const row={activation_id:activation,full_member_trial:true,amount_cents:0,
    payment_status:'waived',payment_satisfied:true,program_name:'Synthetic trial'};
  const {doc,$,refresh}=await page(t,{row,agreements:[]});
  assert.equal(doc.activeElement,$('[data-external-due]'));
  assert.equal(doc.activeElement.textContent,'Due today · CAD $0.00');
  if(process.env.RVA_SUPERSESSION_TEST_UI_DIR)assert.match($('#enrollments').textContent,/30-day full member trial/);
  row.payment_satisfied=false;
  await refresh();
  assertUnavailable($);
  row.currency='CAD';
  await refresh();
  assert.equal($('[data-external-due]').textContent,'Due today · CAD $0.00');
  assert.doesNotMatch($('#enrollments').textContent,/Payment Required|Awaiting Payment/);
  row.full_member_trial=false;
  await refresh();
  assert.equal($('[data-external-due]').textContent,'Due today · CAD $0.00');
  assert.doesNotMatch($('#enrollments').textContent,/Payment Required|Awaiting Payment|Enrollment Complete/);
  row.amount_cents=47400;
  await refresh();
  assertUnavailable($);
});
test('Invalid, expired, nonzero or unrelated statements never substitute for the current enrollment or prevent signature',async t=>{
  let statement=signedStatement();
  const {context,$,calls,refresh}=await page(t,{resolve:()=>statement});
  for(const change of [{expires_at:'2000-01-01T00:00:00Z'},{expires_at:null},{activation_id:'someone-else'},
    {amount_cents:120000},{amount_cents:null},{currency:'USD'},{kind:'checkout'}]){
    statement={...signedStatement(),...change};
    await refresh();
    assertUnavailable($);
    assert.ok($('#agreements form'));
  }
  statement=signedStatement();
  context.enrollments.push(replacement());
  await refresh();
  assertUnavailable($);
  $('#agreements form input').value='Synthetic Member';
  $('#agreements form input[type=checkbox]').click();
  $('#agreements form button').click();
  await tick();
  assert.equal(calls.filter(row=>row.name==='sign_client_agreement_atomic').length,1);
  assert.equal($('#agreements form'),null);
  assertUnavailable($);
});
test('Malformed issued link parameters never become an RPC payload or payment amount',async t=>{
  const {$,calls}=await page(t,{hash:fragment+'?amount=0'});
  assert.equal(calls.some(row=>row.name===linkRpc),false);
  assertUnavailable($);
});
test('A failed statement check leaves signing available and discloses no backend error',async t=>{
  const {$}=await page(t,{resolve:()=>{throw Error('Private database error');}});
  assertUnavailable($);
  assert.ok($('#agreements form'));
  assert.doesNotMatch($('#account-panel').textContent,/Private database error/);
});
test('A delayed statement response cannot be displayed after the member signs out',async t=>{
  let complete;
  const {$}=await page(t,{resolve:()=>new Promise(resolve=>{complete=resolve;})});
  assert.ok($('#agreements form'));
  assert.equal($('[data-external-due]'),null);
  $('#sign-out').click();
  complete(signedStatement());
  await tick();
  assert.equal($('#auth-panel').hidden,false);
  assert.equal($('#enrollments').textContent,'');
  assert.equal($('#agreements').textContent,'');
});
test('Same-page navigation does not reuse a statement after its link changes',async t=>{
  const {w,$,calls}=await page(t);
  assert.ok($('[data-payment-statement]'));
  const change=async hash=>{
    const changed=new Promise(resolve=>w.addEventListener('hashchange',resolve,{once:true}));
    w.location.hash=hash;
    await changed;
    await tick();
  };
  await change('#payment/bad');
  assertUnavailable($);
  await change('#payment');
  assert.equal($('[data-payment-statement]'),null);
  assert.equal($('[data-external-due]').textContent,'Due today · CAD $0.00');
  assert.equal(calls.filter(row=>row.name===linkRpc).length,1);
});
test('The receipt breakdown distinguishes installments collected online from external payments',async t=>{
  const row=replacement();
  const plan=row.external_payment;
  Object.assign(plan,{paid_cents:420000,balance_cents:480000,gateway_paid_cents:120000});
  const {$,refresh}=await page(t,{row});
  assert.match($('#enrollments').textContent,/3,000\.00 received externally and .*1,200\.00 paid online/);
  assert.doesNotMatch($('#enrollments').textContent,/4,200\.00 paid externally|outside this site/);
  Object.assign(plan,{paid_cents:900000,balance_cents:0,gateway_paid_cents:600000});
  await refresh();
  assert.doesNotMatch($('#enrollments').textContent,/Paid in full externally/);
  assert.match($('#enrollments').textContent,/Paid in full.*6,000\.00 paid online/);
  plan.gateway_paid_cents=1000000;
  await refresh();
  assertUnavailable($);
});
