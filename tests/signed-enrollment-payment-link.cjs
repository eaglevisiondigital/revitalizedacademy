'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const path=require('node:path');
const {JSDOM}=require('jsdom');

const origin='https://isolated.example.invalid';
// Run the same checks against the hash-verified deployment overlay when supplied.
const assetRoot=process.env.RVA_SUPERSESSION_TEST_UI_DIR||path.resolve(__dirname,'..');
const body=file=>readFileSync(path.resolve(assetRoot,file),'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));

function corrected(){
  return {
    activation_id:'fresh',plan_code:null,program_name:'6-Month Intensive',currency:'CAD',
    amount_cents:900000,agreement_status:'sent',payment_satisfied:true,requirements_complete:false,
    external_payment:{
      supersession:true,currency:'CAD',paid_cents:300000,total_cents:900000,
      threshold_cents:300000,threshold_met:true,balance_cents:600000,due_today_cents:0,
      deposit_schedule:[],frequency:'monthly',
      schedule:Array.from({length:5},(_,i)=>({amount_cents:120000,due_date:'2027-0'+(i+1)+'-01'}))
    },
  };
}

const statementPath='/member/#payment/00000000-0000-4000-8000-000000000001';
const payPath='/pay/'+'X'.repeat(43);
function issued(args){
  const amount=args.p_amount_cents??args.p_expected_due_cents;
  return {data:{path:amount?payPath:statementPath,amount_cents:amount,currency:'CAD',
    kind:amount?'payment':'statement',expires_at:new Date(Date.now()+86400000).toISOString()}};
}
function active(){
  const state=corrected();
  Object.assign(state,{activation_status:'active',agreement_status:'signed',member_access:'active',market_code:'CA'});
  state.external_payment.due_today_cents=120000;
  return state;
}
function waiver(){
  return {activation_id:'fresh',amount_cents:0,currency:'CAD',payment_status:'waived',verified_zero_due:true,payment_satisfied:false,
    agreement_status:'sent',program_name:'Trial',signing_blocker:'Sign in to verify your trial.'};
}
async function staff(t,read,issue=issued,lifecycle=false){
  const {window:w}=new JSDOM(body('portal/index.html'),{runScripts:'outside-only',url:origin+'/portal/'});
  t.after(()=>w.close());
  const doc=w.document,requests=[],issuedLinks=[];
  const fire=(event,detail)=>doc.dispatchEvent(new w.CustomEvent(event,{detail}));
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  w.RA_PORTAL={hasPermission:()=>true,currentUserId:()=>'owner-id',currentStaffRole:()=>'owner',authClient:{
    auth:{getSession:async()=>({data:{session:{access_token:'mock'}}}),onAuthStateChange:()=>{}},
    rpc:async(name,args)=>{
      if(name==='production_client_plan_options')return {data:{plans:[]}};
      if(name==='issue_enrollment_payment_link'){
        issuedLinks.push({...args});
        return issue(args);
      }
      assert.equal(name,'production_client_enrollment_state');
      assert.equal(args.p_contact_id,'subject');
      return {data:await read()};
    }
  }};
  w.fetch=async url=>{requests.push(url);return {ok:true,json:async()=>[]};};
  if(lifecycle)w.eval(body('portal/portal-client-lifecycle.js'));
  w.eval(body('portal/portal-payment-requests.js'));
  fire('ra:contact-opened',{contact:{id:'subject',state:'ON'}});
  await settle();
  const open=async(activationId='fresh')=>{
    fire('ra:lifecycle-payment-requested',{contactId:'subject',activationId});
    await settle();
    return doc.querySelector('dialog.payment-request-dialog');
  };
  return {doc,w,fire,requests,open,issuedLinks};
}

async function create(panel){
  panel.querySelector('[data-create-enrollment-link]').click();
  await settle();
  return panel.querySelector('[data-issued-enrollment-link]');
}

test('an explicit request issues a private zero statement before and after signature, with copy and manual fallback',async t=>{
  const enrollment=corrected();
  const {doc,w,open,fire,requests,issuedLinks}=await staff(t,()=>enrollment);
  let panel=await open();
  assert.equal(panel.querySelector('a'),null);
  assert.equal(issuedLinks.length,0);
  assert.match(panel.textContent,/Due today · CAD \$0\.00/);
  assert.match(panel.textContent,/CAD \$3,000\.00 paid externally · CAD \$6,000\.00 remaining/);
  assert.equal(panel.querySelector('form,input,textarea,[type=submit]'),null);
  assert.equal((await create(panel)).href,origin+statementPath);
  assert.deepEqual(issuedLinks,[{p_contact_id:'subject',p_activation_id:'fresh',p_expected_paid_cents:300000,
    p_expected_due_cents:0,p_amount_cents:null,p_reason:null}]);
  assert.equal(panel.querySelector('[data-create-enrollment-link]'),null);
  const copy=panel.querySelector('[data-copy-enrollment-link]');
  copy.click();await settle();
  assert.match(panel.textContent,/Select and copy/);
  let copied;
  w.navigator.clipboard={writeText:async url=>{copied=url;}};
  copy.click();await settle();
  assert.equal(copied,origin+statementPath);
  fire('ra:lifecycle-enrollment-saved',{contactId:'subject'});
  assert.equal(doc.querySelector('dialog'),null);
  enrollment.agreement_status='signed';
  panel=await open();
  assert.equal((await create(panel)).href,origin+statementPath);
  fire('ra:permissions-reset');
  assert.equal(doc.querySelector('dialog'),null);
  assert.deepEqual(requests,['/api/payments/staff-list','/api/payments/staff-list']);
});

test('general payment dialog also resolves external plans before plan-code or provider checkout',async t=>{
  const {doc,w,requests,issuedLinks}=await staff(t,corrected);
  doc.getElementById('payment-request-create').click();
  await settle();
  const form=doc.querySelector('dialog form'),product=form.elements.product;
  product.value='program_plan';
  product.dispatchEvent(new w.Event('change'));
  await settle();
  assert.equal(doc.querySelector('dialog a'),null);
  assert.equal(doc.querySelector('dialog form'),null);
  form.dispatchEvent(new w.Event('submit',{cancelable:true}));
  await settle();
  assert.equal(issuedLinks.length,0);
  assert.equal((await create(doc.querySelector('dialog'))).href,origin+statementPath);
  assert.deepEqual(requests,['/api/payments/staff-list']);
});

test('an active signed CAD installment offers the computed amount or an audited partial payment',async t=>{
  const {open,requests,issuedLinks}=await staff(t,active);
  for(const [input,expected] of [['',null],['350.05',35005],['0.01',1],['1200',120000]]){
    const panel=await open();
    assert.match(panel.textContent,/Due today · CAD \$1,200\.00/);
    const reason=input?'Member requested a split payment.':null;
    panel.querySelector('[data-link-amount]').value=input;
    panel.querySelector('[data-link-reason]').value=reason?'  '+reason+'  ':'';
    assert.equal((await create(panel)).href,origin+payPath);
    assert.deepEqual(issuedLinks.at(-1),{p_contact_id:'subject',p_activation_id:'fresh',p_expected_paid_cents:300000,
      p_expected_due_cents:120000,p_amount_cents:expected,p_reason:reason});
    panel.querySelector('[data-close]').click();
  }
  assert.equal(issuedLinks.length,4);
  assert.ok(requests.every(url=>url==='/api/payments/staff-list'));
});

test('custom requests never waive, overcollect, round, or silently fall back to full due',async t=>{
  const {open,issuedLinks}=await staff(t,active);
  const panel=await open(),amount=panel.querySelector('[data-link-amount]'),reason=panel.querySelector('[data-link-reason]');
  reason.value='Member requested a split payment.';
  for(const input of ['','-1','0','0.00','0.001','1200.01','1e2','1,111','  ']){
    amount.value=input;
    assert.equal(await create(panel),null);
    assert.ok(panel.querySelector('[data-enrollment-link-status]').textContent);
  }
  amount.value='10.00';
  for(const text of ['   short note   ','a            b']){
    reason.value=text;
    assert.equal(await create(panel),null);
    assert.match(panel.textContent,/at least 12 characters/);
  }
  reason.value='';
  amount.value='   ';
  assert.equal(await create(panel),null);
  assert.equal(issuedLinks.length,0);
});

test('mixed receipts separate online and external amounts, preserving cumulative paid in the request',async t=>{
  const state=active();
  Object.assign(state.external_payment,{paid_cents:900000,gateway_paid_cents:600000,balance_cents:0,due_today_cents:0});
  const {doc,open,issuedLinks}=await staff(t,()=>state,issued,true);
  assert.match(doc.querySelector('#lifecycle-state').textContent,/Paid in full/);
  assert.doesNotMatch(doc.querySelector('#lifecycle-state').textContent,/Paid in full externally/);
  const panel=await open();
  assert.match(panel.textContent,/CAD \$3,000\.00 paid externally · CAD \$6,000\.00 paid online · CAD \$0\.00 remaining/);
  assert.equal((await create(panel)).href,origin+statementPath);
  assert.equal(issuedLinks[0].p_expected_paid_cents,900000);
  panel.querySelector('[data-close]').click();
  state.external_payment.gateway_paid_cents=900001;
  assert.match((await open()).textContent,/Unable to verify/);
});

test('waivers show the lifecycle action only when verified and issue a zero-only statement',async t=>{
  const state=waiver();
  const {doc,issuedLinks,requests,fire}=await staff(t,()=>state,issued,true);
  const button=doc.getElementById('lifecycle-request-payment');
  assert.equal(button.disabled,false);
  assert.match(doc.querySelector('#lifecycle-state').textContent,/Waived · CAD \$0\.00 due/);
  assert.match(doc.querySelector('#lifecycle-next').textContent,/Sign in to verify your trial/);
  button.click();await settle();
  const panel=doc.querySelector('dialog.payment-request-dialog');
  assert.match(panel.textContent,/Payment waived/);
  assert.match(panel.textContent,/Due today · CAD \$0\.00/);
  assert.equal(panel.querySelector('input,textarea,[type=submit],a'),null);
  assert.equal((await create(panel)).href,origin+statementPath);
  assert.deepEqual(issuedLinks,[{p_contact_id:'subject',p_activation_id:'fresh',p_expected_paid_cents:0,
    p_expected_due_cents:0,p_amount_cents:null,p_reason:null}]);
  assert.deepEqual(requests,['/api/payments/staff-list']);
  panel.querySelector('[data-close]').click();
  Object.assign(state,{verified_zero_due:false,account_claimed:true,agreement_mapping_ready:true,agreement_status:'signed'});
  fire('ra:lifecycle-agreement-updated');await settle();
  assert.equal(button.disabled,true);
  assert.match(doc.querySelector('#lifecycle-state').textContent,/Waived · Verification required/);
  assert.match(doc.querySelector('#lifecycle-state').textContent,/Verify the account and waiver/);
  assert.doesNotMatch(doc.querySelector('#lifecycle-state').textContent,/Verified account linked/);
});

test('unverified waiver and ineligible paid enrollments have no custom controls, payable link or gateway fallback',async t=>{
  let state;
  const {open,requests,issuedLinks}=await staff(t,()=>state);
  for(state of [{...waiver(),verified_zero_due:false,payment_satisfied:true},{...waiver(),amount_cents:1},{...waiver(),currency:null},
    {...active(),member_access:'suspended'},{...active(),agreement_status:'sent'},{...active(),activation_status:'pending'},
    {...active(),market_code:'US'}]){
    const panel=await open();
    if(state.payment_status==='waived')assert.match(panel.querySelector('[data-waived-enrollment]').textContent,/Sign in to verify your trial/);
    assert.equal(panel.querySelector('input,textarea,a,[data-create-enrollment-link],[type=submit]'),null);
    panel.querySelector('[data-close]').click();
  }
  assert.equal(issuedLinks.length,0);
  assert.deepEqual(requests,['/api/payments/staff-list']);
});

test('response path, type, expiry, amount and currency must all match, with no raw internal errors',async t=>{
  let state,alter;
  const {open}=await staff(t,()=>state,args=>alter(issued(args)));
  for(state of [corrected(),active()]){
    for(const change of [{path:'https://elsewhere.invalid/pay/'+'X'.repeat(43)},{path:'//elsewhere.invalid/'},
      {path:state.agreement_status==='signed'?statementPath:payPath},{path:'/pay/short'},{path:statementPath+'?token=bogus'},
      {kind:'unknown'},{expires_at:null},{expires_at:Date.now()+10000},{expires_at:'2020-01-01'},{amount_cents:3},{currency:'USD'}]){
      alter=({data})=>({data:{...data,...change}});
      const panel=await open();
      assert.equal(await create(panel),null);
      assert.match(panel.textContent,/Could not verify/);
      panel.querySelector('[data-close]').click();
    }
  }
  for(const [code,message] of [['40001','Refresh the saved schedule.'],['XX000','internal string']]){
    alter=()=>({error:{code,message}});
    const panel=await open();
    assert.equal(await create(panel),null);
    assert.doesNotMatch(panel.textContent,/internal string/);
    assert.match(panel.textContent,code==='40001'?/Refresh the saved schedule/:/Could not verify/);
    panel.querySelector('[data-close]').click();
  }
});

test('issuance checks staff scope at selection, submission and response, suppressing double clicks and stale links',async t=>{
  let resolve;
  const {open,fire,w,issuedLinks,doc}=await staff(t,active,args=>new Promise(done=>{resolve=()=>done(issued(args));}));
  w.RA_PORTAL.currentStaffRole=()=>'coach';
  assert.equal(await open(),null);
  w.RA_PORTAL.currentStaffRole=()=>'admin';
  const original=await open();
  w.RA_PORTAL.hasPermission=()=>false;
  assert.equal(await create(original),null);
  assert.equal(issuedLinks.length,0);
  w.RA_PORTAL.hasPermission=()=>true;
  for(const reset of [()=>{w.RA_PORTAL.currentUserId=()=>'different';},()=>fire('ra:contact-closed')]){
    const panel=await open(),count=issuedLinks.length;
    await create(panel);await create(panel);
    assert.equal(issuedLinks.length,count+1);
    reset();resolve();await settle();
    assert.equal(doc.querySelector('dialog'),null);
    assert.equal(panel.querySelector('a'),null);
  }
});

test('stale enrollment and unverifiable balances fail closed without a guessed zero',async t=>{
  const enrollment=corrected();
  const {open,requests}=await staff(t,()=>enrollment);
  const stale=await open('old');
  assert.match(stale.textContent,/enrollment changed/);
  assert.equal(stale.querySelector('[type=submit]').disabled,true);
  stale.querySelector('[data-close]').click();
  for(const due of [null,-1,600001,0.25]){
    enrollment.external_payment.due_today_cents=due;
    const panel=await open();
    assert.equal(panel.querySelector('[type=submit]').disabled,true);
    assert.equal(panel.querySelector('a'),null);
    assert.match(panel.textContent,/Unable to verify/);
    panel.querySelector('[data-close]').click();
  }
  assert.deepEqual(requests,['/api/payments/staff-list']);
});

test('a late response after closing the staff contact cannot expose the external balance',async t=>{
  let release;
  const {open,doc,fire}=await staff(t,()=>new Promise(resolve=>{release=resolve;}));
  await open();
  fire('ra:contact-closed');
  release(corrected());
  await settle();
  assert.equal(doc.querySelector('dialog'),null);
  assert.doesNotMatch(doc.body.textContent,/3,000\.00 paid externally/);
});

async function member(t,context){
  const {window:w}=new JSDOM(body('member/index.html'),{runScripts:'outside-only',url:origin+'/member/#payment'});
  t.after(()=>w.close());
  let user=null,authChange;
  const calls=[],doc=w.document;
  w.RVA_ENV={supabaseUrl:'https://auth.example.invalid',supabaseKey:'mock'};
  w.supabase={createClient:()=>({
    auth:{
      getUser:async()=>({data:{user}}),
      onAuthStateChange:f=>{authChange=f;},
      signInWithPassword:async()=>{user={id:'member',email:'member@example.invalid',email_confirmed_at:'verified'};return {};},
      signOut:async()=>{user=null;authChange('SIGNED_OUT');return {};}
    },
    rpc:async(name,args)=>{calls.push([name,args]);return {data:context};}
  })};
  w.eval(body('member/onboarding/onboarding.js'));
  await settle();
  assert.equal(doc.querySelector('#auth-panel').hidden,false);
  assert.equal(doc.querySelector('[data-external-due]'),null);
  assert.equal(calls.length,0);
  doc.getElementById('email').value='member@example.invalid';
  doc.getElementById('password').value='local-fixture';
  doc.getElementById('sign-in').click();
  await settle();
  return {doc,calls};
}

test('member link requires login, preserves signature priority and updates due after receipts',async t=>{
  const enrollment=corrected();
  const agreement={client_agreement_id:'replacement',name:'Agreement',template_version:'MK7-6-MONTH',
    status:'sent',accepted_signatures:0,required_client_signatures:1,content_text:'Fixture agreement',
    content_hash:'fixture',signer_role:'primary_client',already_signed:false};
  const context={enrollments:[enrollment],agreements:[agreement],full_access:false};
  const {doc,calls}=await member(t,context);
  assert.equal(doc.activeElement,doc.querySelector('#agreements summary'));
  assert.ok(doc.querySelector('#agreements form'));
  assert.match(doc.querySelector('[data-external-due]').textContent,/CAD \$0\.00/);
  assert.equal(doc.querySelectorAll('#enrollments details[open] li').length,5);
  assert.equal(doc.querySelector('#enrollments a'),null);
  agreement.status='signed';
  agreement.already_signed=true;
  enrollment.requirements_complete=context.full_access=true;
  const refresh=async()=>{doc.getElementById('refresh').click();await settle();};
  enrollment.external_payment.due_today_cents=120000;
  await refresh();
  assert.equal(doc.activeElement,doc.querySelector('[data-external-due]'));
  assert.match(doc.activeElement.textContent,/CAD \$1,200\.00/);
  assert.ok(doc.querySelector('a[href="/member/intake/"]'));
  Object.assign(enrollment.external_payment,{paid_cents:420000,balance_cents:480000,due_today_cents:0});
  await refresh();
  assert.match(doc.querySelector('#enrollments').textContent,/CAD \$0\.00.*4,800\.00.*4,200\.00/);
  assert.equal(doc.querySelector('a[href*="/pay/"]'),null);
  assert.ok(calls.every(([name,args])=>name==='my_onboarding_context'&&args===undefined));
  doc.getElementById('sign-out').click();
  assert.equal(doc.querySelector('[data-external-due]'),null);
});

test('a missing amount in authenticated context never renders as paid or zero due',async t=>{
  const enrollment=corrected();
  delete enrollment.external_payment.due_today_cents;
  const {doc}=await member(t,{enrollments:[enrollment],agreements:[]});
  assert.equal(doc.querySelector('[data-external-due]'),null);
  assert.match(doc.querySelector('#enrollments').textContent,/confirm the amount due/);
});
