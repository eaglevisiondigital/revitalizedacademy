const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');const {JSDOM}=require('jsdom');
const root=path.resolve(__dirname,'..'),read=file=>fs.readFileSync(path.join(root,file),'utf8');const tick=()=>new Promise(r=>setTimeout(r,15));
async function member(options={}){
 const dom=new JSDOM(read('member/onboarding/index.html'),{url:'https://revitalizedacademy.com/member/onboarding/'+(options.hash||''),runScripts:'outside-only'}),w=dom.window;
 let user=options.user||null,callback;const calls=[];const contexts={a:{email:'a@example.invalid',enrollments:[{program_name:'Private A Program',amount_cents:8900,currency:'CAD',billing_choice:'monthly'}],agreements:[{client_agreement_id:'agreement-a',name:'Private A Agreement',template_version:'approved',content_text:'Private A terms',content_hash:'immutable-hash',status:'sent',accepted_signatures:0,required_client_signatures:1,signer_role:'primary_client',already_signed:false}]},b:{email:'b@example.invalid',enrollments:[],agreements:[]}};
 w.RVA_ENV={appOrigin:'https://revitalizedacademy.com',supabaseUrl:'https://voalfpxiyznnqfcqcymd.supabase.co',supabaseKey:'public-fixture'};
 const navigation=[],authReads=[];
 const location={
   get hash(){return w.location.hash;},
   get pathname(){return w.location.pathname;},
   replace(url){navigation.push(url);}
 };
 w.supabase={createClient:()=>({
   auth:{
     getUser:async()=>{authReads.push(user?.id);return {data:{user}};},
     onAuthStateChange:fn=>{callback=fn;},
     signInWithPassword:async args=>{
       calls.push(['signIn',args.email]);
       user={id:'a',email:args.email,email_confirmed_at:'now'};
       return {data:{user},error:null};
     },
     signUp:async args=>{calls.push(['signup',args]);return {data:{session:null},error:null};},
     verifyOtp:async args=>{
       calls.push(['verifyOtp',{...args},w.location.hash]);
       if(options.otpFailure)return options.otpFailure;
       user=options.confirmedUser;
       const session={user};
       callback('SIGNED_IN',session);
       return {data:{session,user},error:null};
     },
     signOut:async()=>{user=null;callback('SIGNED_OUT',null);return {error:null};}
   },
   rpc:async(name,args)=>{
     calls.push([name,args]);
     if(options.reject===name)return {error:new Error('PRIVATE-CLAIM-ERROR')};
     if(name==='my_program_packages'&&options.packages)return {data:await options.packages(),error:null};
     if(name==='my_onboarding_context'){
       if(options.context)return {data:await options.context(user),error:null};
       return {data:contexts[user.id],error:null};
     }
     return {data:true,error:null};
   },
   functions:{invoke:async(name,args)=>{calls.push([name,args]);return {data:{ok:true},error:null};}}
 })};
 // Keep jsdom's real URL/history for fragment removal. Capture cross-page
 // replacements separately because jsdom does not implement navigation.
 w.Function('location',read('member/onboarding/onboarding.js'))(location);
 await tick();
 return {dom,w,calls,navigation,authReads,setUser(next){user=next;callback('SIGNED_IN',{user});},close:()=>dom.window.close()};
}

function openAgreement(article){
 const review=article.querySelector('button.agreement-action');
 assert.equal(review.textContent,'Review and Sign Agreement');
 assert.equal(review.type,'button');
 const panel=article.ownerDocument.getElementById(review.getAttribute('aria-controls'));
 assert.equal(panel.hidden,true);
 assert.equal(review.getAttribute('aria-expanded'),'false');
 review.click();
 assert.equal(panel.hidden,false);
 assert.equal(review.getAttribute('aria-expanded'),'true');
 const form=panel.querySelector('form');
 assert.equal(article.ownerDocument.activeElement,form.querySelector('input[autocomplete=name]'));
 assert.equal(form.querySelector('[type=checkbox]').checked,false);
 assert.equal(form.querySelector('[type=submit]').textContent,'Sign Agreement');
 return form;
}

test('new account uses only the invitation signup function without a client redirect and clears the password',async()=>{
 const token='a'.repeat(64);
 const f=await member({hash:'#enroll='+token});
 try{
   const doc=f.w.document;
   assert.equal(f.w.location.hash,'');
   doc.getElementById('email').value='New@Example.invalid';
   doc.getElementById('password').value='local-passphrase';
   doc.getElementById('create-account').click();
   await tick();
   assert.deepEqual(structuredClone(f.calls),[['member-enrollment-signup',{body:{
     email:'new@example.invalid',password:'local-passphrase',enroll:token,invite:null
   }}]]);
   assert.equal(doc.getElementById('signup-confirmation').hidden,false);
   assert.equal(doc.getElementById('signup-email').textContent,'new@example.invalid');
   assert.equal(doc.getElementById('auth-panel').hidden,true);
   assert.equal(doc.getElementById('password').value,'');
   assert.doesNotMatch(doc.body.textContent,/reopen|local-passphrase|aaaaaaaaaa/i);
   assert.equal(f.w.location.href,'https://revitalizedacademy.com/member/onboarding/');
   assert.deepEqual(f.navigation,[]);
 }finally{f.close();}
});
test('reset request displays acknowledgement panel; client cannot enumerate accounts',async()=>{const f=await member();try{f.w.document.getElementById('open-recovery').click();f.w.document.getElementById('recovery-email').value='a@example.invalid';f.w.document.getElementById('recovery-form').dispatchEvent(new f.w.Event('submit',{cancelable:true}));await tick();assert.equal(f.w.document.getElementById('recovery-confirmation').hidden,false);assert.equal(f.w.document.getElementById('recovery-panel').hidden,true);assert.match(f.w.document.getElementById('recovery-confirmation').textContent,/If that email/);}finally{f.close();}});
test('authenticated account signs only the current agreement hash and still requires payment',async()=>{const f=await member({user:{id:'a',email:'a@example.invalid',email_confirmed_at:'now'}});try{assert.match(f.w.document.getElementById('enrollments').textContent,/Payment Required/);assert.match(f.w.document.getElementById('enrollments').textContent,/Awaiting Payment/);assert.equal(f.w.document.querySelector('a[href*="payment"]'),null);const form=openAgreement(f.w.document.querySelector('#agreements article'));form.querySelector('input[type=text],input:not([type])').value='Local Adult';form.querySelector('[type=checkbox]').checked=true;form.dispatchEvent(new f.w.Event('submit',{cancelable:true}));await tick();const sign=f.calls.find(c=>c[0]==='sign_client_agreement_atomic');assert.equal(sign[1].p_expected_content_hash,'immutable-hash');assert.equal(sign[1].p_signatures.length,1);assert.equal(sign[1].p_signatures[0].signer_role,'primary_client');assert.equal(f.calls.some(c=>/payment|activate/.test(c[0])),false);}finally{f.close();}});
test('member refresh renders enrollment and dashboard access from the server gates', async () => {
 const enrollment={program_name:'Holistic Foundations',amount_cents:8900,currency:'CAD',billing_choice:'monthly',
  payment_status:'paid',payment_satisfied:false,requirements_complete:false};
 const context={enrollments:[enrollment],agreements:[],full_access:false};
 const f=await member({user:{id:'a',email:'a@example.invalid',email_confirmed_at:'now'},context:async()=>context});
 try{
  const document=f.w.document,enrollments=document.getElementById('enrollments');
  const refresh=async()=>{document.getElementById('refresh').click();await tick();};
  assert.match(enrollments.textContent,/Awaiting Payment/);
  assert.equal(enrollments.querySelector('a'),null);
  enrollment.payment_satisfied=true;
  await refresh();
  assert.match(enrollments.textContent,/Payment Confirmed/);
  assert.equal(enrollments.querySelector('a'),null);
  enrollment.requirements_complete=true;
  await refresh();
  assert.match(enrollments.textContent,/Enrollment Complete/);
  assert.equal(enrollments.querySelector('a'),null);
  assert.deepEqual(f.navigation,[]);
  context.full_access=true;
  await refresh();
  assert.deepEqual(f.navigation,['/member/app/']);
  enrollment.payment_satisfied=false;
  enrollment.requirements_complete=false;
  context.full_access=false;
  await refresh();
  assert.match(enrollments.textContent,/Awaiting Payment/);
  assert.equal(enrollments.querySelector('a'),null);
  assert.deepEqual(f.navigation,['/member/app/']);
 }finally{f.close();}
});
test('normal logout immediately removes all private DOM and passwords',async()=>{const f=await member({user:{id:'a',email:'a@example.invalid',email_confirmed_at:'now'}});try{f.w.document.getElementById('sign-out').click();assert.equal(f.w.document.getElementById('agreements').textContent,'');assert.equal(f.w.document.getElementById('enrollments').textContent,'');await tick();assert.equal(f.w.document.getElementById('auth-panel').hidden,false);}finally{f.close();}});
test('delayed prior-account context cannot populate the next account',async()=>{let resolve;const f=await member({user:{id:'a',email:'a@example.invalid',email_confirmed_at:'now'},context:user=>user.id==='a'?new Promise(r=>{resolve=r;}):Promise.resolve({enrollments:[],agreements:[]})});try{f.setUser({id:'b',email:'b@example.invalid',email_confirmed_at:'now'});await tick();resolve({enrollments:[{program_name:'SECRET-A',currency:'USD',amount_cents:1}],agreements:[]});await tick();assert.ok(!f.w.document.body.textContent.includes('SECRET-A'));assert.equal(f.w.document.getElementById('account-email').textContent,'b@example.invalid');}finally{f.close();}});
test('unverified/wrong-account invitation cannot bypass claim; raw credential stripped from address',async()=>{const f=await member({hash:'#enroll='+ 'a'.repeat(64),user:{id:'a',email:'a@example.invalid',email_confirmed_at:null}});try{assert.equal(f.w.location.hash,'');assert.equal(f.calls.some(c=>c[0]==='claim_onboarding_enrollment'),false);assert.match(f.w.document.getElementById('status').textContent,/Verify your email/);}finally{f.close();}});
test('built allowlist and cache version include the lifecycle repair without server/private source',()=>{const files=require('../config/production-public-files.json');for(const file of ['portal/portal-client-lifecycle.js','portal/portal-client-lifecycle.css','member/onboarding/index.html','member/onboarding/onboarding.js','member/onboarding/onboarding.css','member/password-reset.html'])assert.ok(files.includes(file));assert.match(read('portal/index.html'),/portal-client-lifecycle\.js\?v=106/);assert.ok(!files.some(f=>f.startsWith('supabase/')||f.startsWith('netlify/private-')));});
test('staff enrollment payment opens the exact signed activation in secure link creation', async () => {
 const dom=new JSDOM(read('portal/index.html'),{url:'https://revitalizedacademy.com/portal/',runScripts:'outside-only'});
 const w=dom.window,document=w.document,writes=[];
 const activation={activation_id:'enrollment-a',plan_code:'holistic_foundations_3_month',enrollment_created:true,
  agreement_publication_status:'released',agreement_mapping_ready:true,agreement_status:'sent',
  payment_satisfied:false,member_access:'onboarding',market_code:'CA',currency:'CAD',
  merchant_route:'CA_AUTHORIZE_NET',billing_cadence:'monthly',amount_cents:8900};
 let nextRead;
 const db={
  auth:{getSession:async()=>({data:{session:{access_token:'local-fixture'}}}),onAuthStateChange:()=>{}},
  rpc:async name=>{
   if(name==='production_client_plan_options')return {data:{plans:[]},error:null};
   const data=nextRead||activation;
   nextRead=null;
   return {data,error:null};
  },
 };
 w.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};
 w.RA_PORTAL={authClient:db,currentUserId:()=> 'owner-a',currentStaffRole:()=> 'owner',hasPermission:()=>true};
 w.fetch=async(url,options)=>{
  if(url.endsWith('staff-create'))writes.push(JSON.parse(options.body));
  return {ok:true,json:async()=> url.endsWith('staff-create')?{url:'/pay/'+'x'.repeat(43)}:[]};
 };
 try{
  w.eval(read('portal/portal-client-lifecycle.js'));
  w.eval(read('portal/portal-payment-requests.js'));
  document.dispatchEvent(new w.CustomEvent('ra:contact-opened',{detail:{contact:{id:'contact-a'}}}));
  await tick();
  const button=document.getElementById('lifecycle-request-payment');
  assert.equal(button.disabled,true);
  activation.agreement_status='signed';
  document.dispatchEvent(new w.CustomEvent('ra:lifecycle-agreement-updated'));
  await tick();
  assert.equal(button.disabled,false);
  nextRead={...activation,activation_id:'enrollment-b'};
  button.click();
  await tick();
  let dialog=document.querySelector('dialog.payment-request-dialog');
  assert.equal(dialog.querySelector('[type=submit]').disabled,true);
  assert.match(dialog.querySelector('[data-status]').textContent,/enrollment changed/);
  dialog.querySelector('[data-close]').click();
  assert.equal(writes.length,0);

  button.click();
  await tick();
  dialog=document.querySelector('dialog.payment-request-dialog');
  assert.equal(dialog.querySelector('[name=product]').value,'program_plan');
  assert.equal(dialog.querySelector('[name=product]').disabled,true);
  dialog.querySelector('form').dispatchEvent(new w.Event('submit',{cancelable:true}));
  await tick();
  assert.equal(writes.length,1);
  assert.equal(writes[0].contact_id,'contact-a');
  assert.equal(writes[0].activation_id,'enrollment-a');
  assert.equal(writes[0].total_cents,8900);
  assert.match(dialog.querySelector('a').getAttribute('href'),/^\/pay\//);
 }finally{dom.window.close();}
});
test('lifecycle auth cleanup tolerates the private portal shell already being removed',()=>{
 const dom=new JSDOM(read('portal/index.html'),{url:'https://revitalizedacademy.com/portal/',runScripts:'outside-only'}),w=dom.window;let callback;
 const db={rpc:async()=>({data:null,error:null}),auth:{onAuthStateChange:fn=>{callback=fn;}}};
 w.RA_PORTAL={authClient:db,currentUserId:()=> 'owner-a',currentStaffRole:()=> 'owner',hasPermission:()=>true};
 try{w.eval(read('portal/portal-client-lifecycle.js'));w.document.getElementById('portal-view').remove();assert.doesNotThrow(()=>callback('SIGNED_OUT',null));}finally{dom.window.close();}
});
test('secure recovery exchanges once despite repeated Auth events; strips the credential before exchange',async()=>{
 const html=read('member/password-reset.html'),dom=new JSDOM(html,{url:'https://revitalizedacademy.com/member/password-reset.html?token_hash=LOCAL-OPAQUE',runScripts:'outside-only'}),w=dom.window;let handler,verifyCount=0,updates=0,signouts=0;
 w.RVA_ENV={supabaseUrl:'https://voalfpxiyznnqfcqcymd.supabase.co',supabaseKey:'public-fixture'};
 w.supabase={createClient:(url,key,options)=>{assert.equal(options.auth.persistSession,false);assert.equal(options.auth.detectSessionInUrl,false);return {auth:{onAuthStateChange:fn=>{handler=fn;},verifyOtp:async args=>{verifyCount++;assert.equal(w.location.search,'');assert.equal(args.type,'recovery');handler('SIGNED_IN');handler('PASSWORD_RECOVERY');return {data:{session:{user:{id:'local'}}},error:null};},updateUser:async()=>{updates++;return {error:null};},signOut:async()=>{signouts++;return {error:null};}}};}};
 try{w.eval([...html.matchAll(/<script>([\s\S]*?)<\/script>/g)][0][1]);await new Promise(r=>setTimeout(r,200));assert.equal(verifyCount,1);assert.equal(w.document.getElementById('password-panel').classList.contains('hidden'),false);
 w.document.getElementById('new-password').value='local-passphrase';w.document.getElementById('confirm-password').value='local-passphrase';const form=w.document.getElementById('reset-form');form.dispatchEvent(new w.Event('submit',{cancelable:true}));form.dispatchEvent(new w.Event('submit',{cancelable:true}));await tick();assert.equal(updates,1);assert.equal(signouts,1);assert.equal(form.querySelector('input').value,'');assert.match(w.document.getElementById('reset-status').textContent,/sign in with your new password/);
 }finally{dom.window.close();}
});
test('invalid recovery does not enable password updates or expose raw provider errors',async()=>{
 const html=read('member/password-reset.html'),dom=new JSDOM(html,{url:'https://revitalizedacademy.com/member/password-reset.html?token_hash=INVALID-CREDENTIAL',runScripts:'outside-only'}),w=dom.window;
 w.RVA_ENV={supabaseUrl:'https://voalfpxiyznnqfcqcymd.supabase.co',supabaseKey:'public-fixture'};w.supabase={createClient:()=>({auth:{onAuthStateChange:()=>{},verifyOtp:async()=>({error:Error('RAW-PRIVATE-PROVIDER'),data:{session:null}})}})};
 try{w.eval([...html.matchAll(/<script>([\s\S]*?)<\/script>/g)][0][1]);await new Promise(r=>setTimeout(r,200));assert.equal(w.location.search,'');assert.equal(w.document.getElementById('password-panel').classList.contains('hidden'),true);assert.match(w.document.getElementById('loading-status').textContent,/invalid, expired/);assert.ok(!w.document.body.textContent.includes('RAW-PRIVATE'));}finally{dom.window.close();}
});
test('legacy dispatcher excludes private lifecycle jobs; legacy account/sign handlers contain no privileged identity/acceptance writes',()=>{
 const notification=read('supabase/functions/notification-delivery/index.ts');assert.ok(notification.includes('.is("client_agreement_id",null)')&&notification.includes('.is("signer_invitation_id",null)'));
 for(const file of ['supabase/functions/member-account/index.ts','supabase/functions/agreement-sign/index.ts']){const s=read(file);assert.ok(!s.includes('createUser')&&!s.includes('.upsert(')&&!s.includes('email_confirm: true'));}
});
async function staffAgreement(options={}){
 const dom=new JSDOM(read('portal/index.html'),{url:'https://revitalizedacademy.com/portal/',runScripts:'outside-only'}),w=dom.window;let actor='owner';const calls=[],pending=[];
 const tables={agreement_templates:[{id:'mapped-contract',name:'Approved fixture contract',audience:'client',document_type:'client_contract',status:'published',version:'fixture'}],program_agreement_requirements:[{program_code:'holistic-foundations',agreement_template_id:'mapped-contract',plan_code:options.mappingPlan||'holistic_foundations_3_month',billing_choice:options.mappingPlan==='holistic_foundations_annual_established'?'one_time':'monthly',currency:'CAD',active:true,required:true}],program_catalog:[{program_code:'holistic-foundations',name:'Holistic Foundations'}],admin_client_agreements:[]};
 const defaultState={enrollment_created:true,program_code:'holistic-foundations',program_name:'Holistic Foundations',plan_code:'holistic_foundations_3_month',currency:'CAD',amount_cents:8900,billing_choice:'monthly',billing_cadence:'monthly',commitment_months:3,minimum_contract_amount_cents:26700,agreement_publication_status:'released'};
 const db={from:table=>{const query={};for(const name of ['select','eq','order','limit'])query[name]=()=>query;query.then=(resolve,reject)=>Promise.resolve({data:tables[table]||[],error:null}).then(resolve,reject);return query;},rpc:async(name,args)=>{calls.push([name,args]);if(name==='production_client_enrollment_state'){if(pending.length)return await pending.shift();return {data:{...defaultState,...options.state},error:null};}return {data:'agreement-a',error:null};},functions:{invoke:async(name,args)=>{calls.push([name,args]);return {data:{ok:true},error:null};}}};
 w.RA_PORTAL={authClient:db,currentUserId:()=>actor,hasPermission:()=>true,currentStaffRole:()=> 'owner',personName:c=>c.name||'Local Client',staffDirectory:()=>[],showStatus:(n,s)=>{n.textContent=s;},titleCase:s=>s,formatDate:()=>'',loadDashboard:async()=>{}};
 w.eval(read('portal/portal-agreements.js'));w.document.dispatchEvent(new w.CustomEvent('ra:permissions-loaded'));await tick();
 const open=id=>w.document.dispatchEvent(new w.CustomEvent('ra:contact-opened',{detail:{contactId:id,contact:{id,name:'Client '+id}}}));
 return {w,calls,pending,open,setActor:v=>{actor=v;w.document.dispatchEvent(new w.CustomEvent('ra:staff-access-reset'));},close:()=>dom.window.close()};
}
test('current agreement module selects only mapped contracts, captures enrollment and dispatches one exact agreement',async()=>{
 const f=await staffAgreement();try{f.open('a');await tick();f.w.document.getElementById('client-agreement-assign').click();await tick();const select=f.w.document.getElementById('client-agreement-template-select');assert.equal(select.options.length,2);select.value='mapped-contract';select.dispatchEvent(new f.w.Event('change'));await tick();assert.equal(f.w.document.getElementById('contract-client-name').value,'Client a');assert.equal(f.w.document.getElementById('contract-monthly-fee').value,'89.00');assert.match(f.w.document.getElementById('contract-appendix-a').value,/Holistic Foundations/);assert.equal(f.w.document.getElementById('contract-program-name').value,'Holistic Foundations');const form=f.w.document.getElementById('client-agreement-assign-form');form.dispatchEvent(new f.w.Event('submit',{cancelable:true}));form.dispatchEvent(new f.w.Event('submit',{cancelable:true}));await tick();assert.equal(f.calls.filter(c=>c[0]==='assign_enrollment_agreement').length,1);assert.equal(f.calls.find(c=>c[0]==='assign_enrollment_agreement')[1].p_contact_id,'a');assert.equal(f.calls.find(c=>c[0]==='client-lifecycle-delivery')[1].body.client_agreement_id,'agreement-a');}finally{f.close();}
});
test('Assignment without email uses the exact server-mapped contract and its locked two-phase terms', async () => {
  const state = {program_code:'six', program_name:'6-Month Wellness Intensive', plan_code:null,
    agreement_template_ids:['mapped-contract'], commitment_months:6, billing_choice:'one_time',
    enrollment_plan:{catalog_only:true}, external_payment:{
      total_cents:900000, threshold_cents:300000, deposit_cents:0, frequency:'biweekly',
      deposit_schedule:[{amount_cents:300000,due_date:'2027-01-01'}],
      schedule:[{amount_cents:300000,due_date:'2027-02-01'},{amount_cents:300000,due_date:'2027-02-15'}]
    }};
  const fixture=await staffAgreement({state});
  const el=id=>fixture.w.document.getElementById(id);
  try{
    fixture.open('TEST');
    await tick();
    el('client-agreement-assign').click();
    await tick();
    const picker=el('client-agreement-template-select');
    picker.value='mapped-contract';
    picker.dispatchEvent(new fixture.w.Event('change'));
    await tick();
    assert.equal(el('contract-term-duration').value,'6 months');
    assert.equal(el('contract-good-faith-deposit').value,'3000.00');
    assert.equal(el('contract-monthly-fee').value,'');
    assert.equal(el('contract-adjusted-monthly-payment').value,'');
    for(const field of ['monthly-fee','adjusted-monthly-payment','good-faith-deposit','appendix-a','term-duration']){
      assert.equal(el('contract-'+field).readOnly,true,field);
    }
    assert.match(el('contract-appendix-a').value,/9,000\.00[\s\S]*Deposit.*2027-01-01[\s\S]*Remainder.*2027-02-15/);
    el('client-agreement-send-now').checked=false;
    el('client-agreement-assign-form').requestSubmit();
    await tick();
    const assignments=fixture.calls.filter(([name])=>name==='assign_enrollment_agreement');
    assert.equal(assignments.length,1);
    assert.equal(assignments[0][1].p_send,false);
    assert.equal(fixture.calls.some(([name])=>name==='client-lifecycle-delivery'),false);
  }finally{fixture.close();}
});

test('A stale picker cannot assign a superseded template and a failed delivery still refreshes signing status', async () => {
  const state = {agreement_template_ids:['mapped-contract']};
  const fixture=await staffAgreement({state});
  const el=id=>fixture.w.document.getElementById(id);
  try{
    fixture.open('TEST');
    await tick();
    el('client-agreement-assign').click();
    await tick();
    const picker=el('client-agreement-template-select');
    state.agreement_template_ids=[];
    picker.value='mapped-contract';
    picker.dispatchEvent(new fixture.w.Event('change'));
    await tick();
    assert.match(el('client-agreement-assign-status').textContent,/no longer matches/);
    el('client-agreement-assign-form').dispatchEvent(new fixture.w.Event('submit',{cancelable:true}));
    assert.equal(fixture.calls.some(([name])=>name==='assign_enrollment_agreement'),false);
    state.agreement_template_ids=['mapped-contract'];
    picker.dispatchEvent(new fixture.w.Event('change'));
    await tick();
    let updates=0;
    fixture.w.document.addEventListener('ra:lifecycle-agreement-updated',()=>updates++);
    fixture.w.RA_PORTAL.authClient.functions.invoke=async()=>({error:Error('TEST email failed')});
    el('client-agreement-assign-form').requestSubmit();
    await tick();
    assert.match(el('client-agreement-assign-status').textContent,/Agreement assigned.*delivery failed/);
    assert.equal(updates,1);
  }finally{fixture.close();}
});
test('delayed staff agreement prefill cannot reinsert private values after account reset',async()=>{
 const f=await staffAgreement();try{f.open('a');await tick();f.w.document.getElementById('client-agreement-assign').click();await tick();let resolve;f.pending.push(new Promise(r=>resolve=r));const select=f.w.document.getElementById('client-agreement-template-select');select.value='mapped-contract';select.dispatchEvent(new f.w.Event('change'));await tick();f.setActor('next-owner');resolve({data:{enrollment_created:true,program_name:'SECRET-A',amount_cents:123456,currency:'USD',billing_choice:'monthly'}});await tick();assert.ok(!f.w.document.getElementById('contract-appendix-a').value.includes('SECRET-A'));assert.equal(f.w.document.getElementById('client-agreement-assign-modal').classList.contains('hidden'),true);}finally{f.close();}
});
test('actual portal core clears private DOM synchronously on logout or a different authenticated identity',async()=>{
 for(const event of ['SIGNED_OUT','SIGNED_IN']){
  const errors=[];const {VirtualConsole}=require('jsdom');const vc=new VirtualConsole();vc.on('jsdomError',e=>{if(!e.message.includes('navigation'))errors.push(e.message);});
  const dom=new JSDOM(read('portal/index.html'),{url:'https://revitalizedacademy.com/portal/',runScripts:'outside-only',virtualConsole:vc}),w=dom.window;let callback,resets=0;
  const db={from:table=>{const q={};for(const name of ['select','eq','order','limit','single'])q[name]=()=>q;q.then=(resolve,reject)=>Promise.resolve({data:table==='staff_directory'?[{user_id:'owner-a',display_name:'Owner A',role:'owner'}]:table==='admin_dashboard_metrics'?{}:[],error:null}).then(resolve,reject);return q;},rpc:async()=>({data:{status:'active',display_name:'Owner A',role:'owner'},error:null}),auth:{getSession:async()=>({data:{session:{user:{id:'owner-a',user_metadata:{}}}},error:null}),onAuthStateChange:fn=>{callback=fn;},signOut:async()=>({error:null})}};
 db.auth.stopAutoRefresh=()=>{};db.auth.onAuthStateChange=fn=>{callback=fn;return {data:{subscription:{unsubscribe(){}}}};};
 w.supabase={createClient:()=>db};w.document.addEventListener('ra:staff-access-reset',()=>resets++);
 w.fetch=async()=>{assert.fail('Unexpected network request');};
  try{w.eval(read('portal/portal-dashboard-switcher.js'));w.eval(read('portal/portal.js'));await tick();assert.equal(w.RA_PORTAL.currentUserId(),'owner-a');const privateNode=w.document.createElement('div');privateNode.textContent='PRIVATE-OWNER-A';w.document.body.append(privateNode);callback(event,event==='SIGNED_IN'?{user:{id:'owner-b'}}:null);assert.equal(w.document.body.textContent.includes('PRIVATE-OWNER-A'),false);assert.equal(w.document.getElementById('portal-view'),null);assert.equal(resets,1);assert.deepEqual(errors,[]);}finally{dom.window.close();}
 }
});

test('established annual enrollment never populates its total as a monthly contract fee',async()=>{const f=await staffAgreement({mappingPlan:'holistic_foundations_annual_established',state:{plan_code:'holistic_foundations_annual_established',amount_cents:94800,billing_choice:'one_time',billing_cadence:'annual',commitment_months:12,coverage_months:12,minimum_contract_amount_cents:94800}});try{f.open('a');await tick();f.w.document.getElementById('client-agreement-assign').click();await tick();const select=f.w.document.getElementById('client-agreement-template-select');select.value='mapped-contract';select.dispatchEvent(new f.w.Event('change'));await tick();assert.equal(f.w.document.getElementById('contract-monthly-fee').value,'');assert.equal(f.w.document.getElementById('contract-adjusted-monthly-payment').value,'');assert.match(f.w.document.getElementById('client-agreement-assign-status').textContent,/approved pay-in-full/);assert.match(f.w.document.getElementById('contract-appendix-a').value,/948/);assert.equal(f.w.document.getElementById('contract-term-duration').value,'12-month paid term');}finally{f.close();}});
test('agreement picker excludes a contract mapped to a different plan',async()=>{const f=await staffAgreement({state:{plan_code:'holistic_foundations_annual_established',amount_cents:94800,billing_choice:'one_time',billing_cadence:'annual'}});try{f.open('a');await tick();f.w.document.getElementById('client-agreement-assign').click();await tick();const select=f.w.document.getElementById('client-agreement-template-select');assert.equal(select.options.length,1);assert.match(select.options[0].textContent,/No billing-specific/);}finally{f.close();}});

test('Client enrollment shows fresh ordered package text only for its own program and clears on sign out', async () => {
  const description = 'TEST <a> program';
  let items = ['Session <b>one</b>', 'Second visit'];
  const f = await member({
    user:{id:'a',email:'a@example.invalid',email_confirmed_at:'now'},
    context:()=>({enrollments:[{program_code:'test',program_name:'TEST Program'}]}),
    packages:()=>[{program_code:'other',description:'Unrelated'}, {program_code:'test',description,inclusions:items}]
  });
  try {
    const doc = f.w.document, card=doc.getElementById('enrollments');
    assert.ok(card.textContent.includes(description));
    assert.deepEqual(Array.from(card.querySelectorAll('li'),x=>x.textContent),items);
    assert.equal(card.querySelector('a,b'),null);
    assert.doesNotMatch(card.textContent,/Unrelated/);
    items=[];
    doc.getElementById('refresh').click();
    await tick();
    assert.equal(card.querySelector('ul'),null);
    doc.getElementById('sign-out').click();
    await tick();
    assert.equal(card.textContent,'');
  } finally { f.close(); }
});

const verifiedClient={id:'a',email:'a@example.invalid',email_confirmed_at:'now'};
const pendingAgreement={
  client_agreement_id:'current',name:'TEST current terms',template_version:'fixture',
  status:'sent',accepted_signatures:0,required_client_signatures:1,signer_role:'primary_client',
  content_text:'Terms <b>as signed</b>',content_hash:'displayed-hash',already_signed:false
};
test('signup confirmation exchanges the stripped token once, displays the confirmed account and signs directly into home',async()=>{
  const hash='f'.repeat(64),prior={id:'b',email:'prior@example.invalid',email_confirmed_at:'now'};
  const context={full_access:false,agreements:[pendingAgreement],enrollments:[]};
  const f=await member({
    hash:'#confirm='+hash+'&enroll='+'a'.repeat(64),user:prior,confirmedUser:verifiedClient,
    context:user=>user.id===verifiedClient.id?context:{full_access:true,agreements:[]}
  });
  try{
    const doc=f.w.document;
    assert.equal(f.w.location.hash,'');
    assert.deepEqual(structuredClone(f.calls),[['verifyOtp',{token_hash:hash,type:'signup'},''],['claim_onboarding_enrollment',{p_token:'a'.repeat(64)}],['my_onboarding_context',undefined]]);
    assert.deepEqual(f.authReads,[verifiedClient.id]);
    assert.deepEqual(f.navigation,[]);
    assert.equal(doc.getElementById('auth-panel').hidden,true);
    assert.equal(doc.getElementById('account-panel').hidden,false);
    assert.equal(doc.getElementById('account-email').textContent,verifiedClient.email);
    assert.equal(doc.getElementById('agreements').previousElementSibling.textContent,'Required Agreements');
    assert.doesNotMatch(doc.body.textContent,/prior@example|reopen|fffffffffff/i);
    const article=doc.querySelector('#agreements article');
    const form=openAgreement(article);
    assert.equal(article.querySelector('.agreement-copy').textContent,pendingAgreement.content_text);
    assert.equal(article.querySelector('b'),null);
    form.querySelector('input').value='Test Adult';
    form.querySelector('[type=checkbox]').checked=true;
    context.agreements=[{...pendingAgreement,status:'signed',already_signed:true}];
    context.full_access=true;
    form.querySelector('button').click();
    await tick();
    assert.deepEqual(f.calls.map(([name])=>name),[
      'verifyOtp','claim_onboarding_enrollment','my_onboarding_context','sign_client_agreement_atomic','my_onboarding_context'
    ]);
    assert.equal(f.calls[3][1].p_expected_content_hash,pendingAgreement.content_hash);
    assert.deepEqual(f.navigation,['/member/app/']);
  }finally{f.close();}
});

test('invalid, sessionless or unconfirmed OTP never loads the previously signed-in account',async()=>{
  for(const otpFailure of [
    {error:new Error('PRIVATE-OTP-ERROR'),data:{}},
    {error:null,data:{session:null,user:verifiedClient}},
    {error:null,data:{session:{},user:{...verifiedClient,email_confirmed_at:null}}}
  ]){
    const hash='e'.repeat(64),f=await member({hash:'#confirm='+hash+'&enroll='+'b'.repeat(64),user:verifiedClient,otpFailure});
    try{
      const doc=f.w.document;
      assert.equal(f.w.location.hash,'');
      assert.deepEqual(structuredClone(f.calls),[['verifyOtp',{token_hash:hash,type:'signup'},'']]);
      assert.deepEqual(f.authReads,[]);
      assert.deepEqual(f.navigation,[]);
      assert.equal(doc.getElementById('auth-panel').hidden,false);
      assert.equal(doc.getElementById('account-panel').hidden,true);
      assert.equal(doc.getElementById('account-email').textContent,'');
      assert.equal(doc.getElementById('agreements').textContent,'');
      assert.match(doc.getElementById('status').textContent,/invalid or expired/i);
      assert.doesNotMatch(doc.body.textContent,/PRIVATE-OTP-ERROR|Private A|a@example|eeeeeeeeee/);
    }finally{f.close();}
  }
});

test('plain onboarding visits use member login or home while pending signatures still take precedence',async()=>{
  const anonymous=await member();
  try{
    assert.equal(anonymous.w.location.pathname,'/member/');
    assert.equal(anonymous.w.document.querySelector('main h1').textContent,'Member Sign In');
    assert.equal(anonymous.w.document.getElementById('auth-panel').hidden,false);
  }finally{anonymous.close();}
  const context={full_access:true,agreements:[{...pendingAgreement,status:'signed',already_signed:true}]};
  const active=await member({user:verifiedClient,context:()=>context});
  try{
    assert.deepEqual(active.navigation,['/member/app/']);
    assert.equal(active.w.document.getElementById('account-panel').hidden,true);
  }finally{active.close();}
  context.agreements.push({...pendingAgreement,client_agreement_id:'next',signer_role:'secondary_client'});
  const pending=await member({user:verifiedClient,context:()=>context});
  try{
    assert.deepEqual(pending.navigation,[]);
    openAgreement(pending.w.document.querySelector('#agreements article'));
  }finally{pending.close();}
});

test('ordinary login puts pending terms before billing and history even while optional program copy is stalled',async()=>{
  const context={
    enrollments:[{program_code:'test',program_name:'TEST Program'}],
    agreements:[
      {...pendingAgreement,client_agreement_id:'prior',name:'Prior terms',status:'signed',already_signed:true},
      {...pendingAgreement,status:'viewed'}
    ]
  };
  let finish;
  const f=await member({context:()=>context,packages:()=>new Promise(resolve=>{finish=resolve;})});
  try{
    const doc=f.w.document;
    doc.getElementById('email').value=verifiedClient.email;
    doc.getElementById('password').value='local-fixture';
    doc.getElementById('sign-in').click();
    await tick();
    const first=doc.querySelector('#account-panel article');
    assert.equal(first.parentElement.id,'agreements');
    assert.match(first.textContent,/TEST current terms/);
    assert.equal(first.querySelector('.agreement-action'),doc.activeElement);
    const form=openAgreement(first);
    assert.equal(first.querySelector('.agreement-copy').textContent,pendingAgreement.content_text);
    assert.equal(first.querySelector('b'),null);
    assert.equal(doc.querySelectorAll('#agreements form').length,1);
    assert.equal(f.calls.some(([name])=>name==='claim_onboarding_enrollment'),false);
    form.querySelector('input').value='Test Adult';
    form.querySelector('[type=checkbox]').checked=true;
    form.querySelector('button').click();
    await tick();
    const sign=f.calls.find(([name])=>name==='sign_client_agreement_atomic');
    assert.equal(sign[1].p_client_agreement_id,'current');
    assert.equal(sign[1].p_expected_content_hash,'displayed-hash');
    doc.getElementById('sign-out').click();
    finish([{program_code:'test',description:'Private old package'}]);
    await tick();
    assert.doesNotMatch(doc.body.textContent,/Private old package|TEST current terms/);
  }finally{f.close();}
});
test('a stale link does not hide an independently authorized assignment or create a second signing slot',async()=>{
  const f=await member({
    hash:'#enroll='+'a'.repeat(64),user:verifiedClient,reject:'claim_onboarding_enrollment',
    context:()=>({agreements:[
      {...pendingAgreement,already_signed:true}, {...pendingAgreement,status:'declined'},
      {...pendingAgreement,status:'not_sent'}, {...pendingAgreement,signer_role:null},
      {...pendingAgreement,content_hash:null}, {...pendingAgreement,content_text:''},
      {...pendingAgreement,client_agreement_id:'secondary',signer_role:'secondary_client'}
    ]})
  });
  try{
    const doc=f.w.document;
    assert.deepEqual(f.calls.map(([name])=>name),['claim_onboarding_enrollment','my_onboarding_context']);
    assert.equal(f.w.location.hash,'');
    assert.doesNotMatch(doc.body.textContent,/PRIVATE-CLAIM-ERROR/);
    assert.equal(doc.querySelectorAll('#agreements form').length,1);
    const form=openAgreement(doc.querySelector('#agreements article:first-child'));
    form.querySelector('input').value='Test Co-signer';
    form.querySelector('[type=checkbox]').checked=true;
    form.querySelector('button').click();
    await tick();
    const sign=f.calls.find(([name])=>name==='sign_client_agreement_atomic');
    assert.equal(sign[1].p_client_agreement_id,'secondary');
    assert.equal(sign[1].p_signatures[0].signer_role,'secondary_client');
    assert.equal(doc.querySelector('a[href="/member/intake/"]'),null);
  }finally{f.close();}
});
test('explicit payment statements retain the external schedule without checkout and only show intake after activation',async()=>{
  const schedule=Array.from({length:5},(_,i)=>({amount_cents:120000,due_date:'2027-0'+(i+1)+'-15'}));
  const enrollment={program_name:'6-Month Wellness Intensive',currency:'CAD',amount_cents:900000,
    payment_satisfied:true,requirements_complete:false,external_payment:{
      currency:'CAD',total_cents:900000,deposit_cents:300000,installment_count:5,
      paid_cents:300000,threshold_cents:300000,threshold_met:true,deposit_schedule:[],
      frequency:'monthly',first_due_date:'2027-01-15',installment_cents:120000,schedule
    }};
  const context={enrollments:[enrollment],agreements:[pendingAgreement],full_access:false};
  const f=await member({hash:'#payment',context:()=>context,user:verifiedClient});
  try{
    const doc=f.w.document,card=doc.getElementById('enrollments');
    const refresh=async()=>{doc.getElementById('refresh').click();await tick();};
    const noCheckout=()=>assert.doesNotMatch(card.textContent,/pay in full|payment link|payment required|awaiting payment|checkout/i);
    noCheckout();
    assert.match(card.textContent,/Deposit paid externally.*3,000\.00.*9,000\.00/);
    assert.match(card.textContent,/Balance schedule · 5 × .*1,200\.00 monthly starting 2027-01-15/);
    assert.equal(card.querySelectorAll('ol li').length,5);
    assert.match(card.querySelector('ol li:last-child').textContent,/2027-05-15.*1,200\.00/);
    assert.equal(card.querySelector('a'),null);
    context.agreements=[{...pendingAgreement,status:'signed',already_signed:true}];
    enrollment.requirements_complete=true;
    await refresh();
    noCheckout();
    assert.equal(card.querySelector('a'),null);
    context.full_access=true;
    await refresh();
    assert.deepEqual(f.navigation,[]);
    assert.equal(doc.querySelector('#account-panel article').parentElement,card);
    assert.ok(card.querySelector('a[href="/member/app/"]'));
    assert.ok(card.querySelector('a[href="/member/intake/"]'));
    noCheckout();
    Object.assign(enrollment.external_payment,{installment_count:0,deposit_cents:900000,paid_cents:900000,
      installment_cents:0,frequency:null,first_due_date:null,schedule:[]});
    await refresh();
    assert.match(card.textContent,/Paid in full externally/);
    assert.equal(card.querySelector('ol'),null);
    noCheckout();
    context.full_access=false;
    enrollment.requirements_complete=enrollment.payment_satisfied=false;
    enrollment.external_payment.schedule=null;
    await refresh();
    assert.match(card.textContent,/confirm your external payment schedule/);
    assert.equal(card.querySelector('a'),null);
    noCheckout();
  }finally{f.close();}
});

test('signing at zero deposit keeps both schedules and opens member home only at the threshold',async()=>{
  const plan={
    currency:'CAD',total_cents:900000,deposit_cents:0,paid_cents:0,threshold_cents:300000,threshold_met:false,
    deposit_frequency:'weekly',deposit_schedule:[
      {due_date:'2027-01-01',amount_cents:150000},{due_date:'2027-01-08',amount_cents:150000}
    ],
    frequency:'biweekly',schedule:[
      {due_date:'2027-01-22',amount_cents:300000},{due_date:'2027-02-05',amount_cents:300000}
    ]
  };
  const enrollment={program_name:'6-Month Wellness Intensive',payment_satisfied:false,
    requirements_complete:false,external_payment:plan};
  const context={enrollments:[enrollment],agreements:[pendingAgreement],full_access:false};
  const f=await member({context:()=>context,user:verifiedClient});
  try{
    const doc=f.w.document,card=doc.getElementById('enrollments'),form=openAgreement(doc.querySelector('#agreements article'));
    const schedules=()=>Array.from(card.querySelectorAll('details'),row=>row.textContent);
    const original=schedules();
    assert.match(original[0],/Deposit schedule · 2 × .*1,500\.00 weekly/);
    assert.match(original[1],/Balance schedule · 2 × .*3,000\.00 every two weeks/);
    assert.match(card.textContent,/Deposit progress .*0\.00 of .*3,000\.00/);
    assert.doesNotMatch(card.textContent,/Payment Required|pay in full|checkout|payment link/);
    form.querySelector('input').value='TEST Adult';
    form.querySelector('[type=checkbox]').checked=true;
    context.agreements=[{...pendingAgreement,status:'signed',already_signed:true}];
    form.querySelector('button').click();
    await tick();
    assert.equal(f.calls.filter(([name])=>name==='sign_client_agreement_atomic').length,1);
    assert.equal(doc.querySelector('#agreements form'),null);
    assert.equal(card.querySelector('a'),null);
    plan.paid_cents=150000;
    doc.getElementById('refresh').click();
    await tick();
    assert.match(card.textContent,/Deposit progress .*1,500\.00 of .*3,000\.00/);
    assert.equal(card.querySelector('a'),null);
    assert.deepEqual(schedules(),original);
    assert.deepEqual(f.navigation,[]);
    plan.paid_cents=300000;
    plan.threshold_met=enrollment.payment_satisfied=enrollment.requirements_complete=context.full_access=true;
    doc.getElementById('refresh').click();
    await tick();
    assert.deepEqual(f.navigation,['/member/app/']);
    const statement=await member({hash:'#payment',context:()=>context,user:verifiedClient});
    try{
      const updated=statement.w.document.getElementById('enrollments');
      assert.deepEqual(statement.navigation,[]);
      assert.ok(updated.querySelector('a[href="/member/intake/"]'));
      assert.deepEqual(Array.from(updated.querySelectorAll('details'),row=>row.textContent),original);
      assert.doesNotMatch(updated.textContent,/Payment Required|pay in full|checkout|payment link/);
    }finally{statement.close();}
  }finally{f.close();}
});

test('catalog-only assignment has no checkout or full-payment request before external terms are recorded',async()=>{
  const context={full_access:false,agreements:[],enrollments:[{
    catalog_only:true,program_name:'6-Month Wellness Intensive',billing_choice:'one_time',
    currency:'CAD',amount_cents:900000,payment_satisfied:false,requirements_complete:false
  }]};
  const f=await member({context:()=>context,user:verifiedClient});
  try{
    const doc=f.w.document,card=doc.getElementById('enrollments');
    assert.match(card.textContent,/coach will confirm the payment schedule/);
    assert.doesNotMatch(card.textContent,/pay in full|payment link|payment required|checkout/i);
    context.agreements=[pendingAgreement];
    doc.getElementById('refresh').click();
    await tick();
    openAgreement(doc.querySelector('#agreements article'));
    assert.ok(doc.querySelector('#agreements .agreement-action[aria-expanded=true] + div:not([hidden]) form'));
    assert.doesNotMatch(card.textContent,/pay in full|payment link|payment required|checkout/i);
    assert.equal(card.querySelector('a'),null);
  }finally{f.close();}
});

test('only the outstanding enrollment gets its own checkout action and logout removes it',async()=>{
  const path='/pay/'+'p'.repeat(43);
  const first={activation_id:'first',program_name:'First',amount_cents:26700,currency:'CAD',
    billing_choice:'monthly',program_code:'holistic-foundations',payment_satisfied:false,payment_status:'pending'};
  const second={...first,program_name:'Second',activation_id:'second',payment_url:'https://revitalizedacademy.com'+path};
  const f=await member({user:verifiedClient,context:()=>({enrollments:[first,second],agreements:[]})});
  try{
    const doc=f.w.document;
    const [one,two]=doc.querySelectorAll('#enrollments article');
    assert.equal(one.querySelector('a'),null);
    assert.match(one.textContent,/Awaiting Payment.*ReVitalized Academy will send you a payment link/);
    assert.doesNotMatch(one.textContent,/Your checkout link|Use the private payment link|Pay Now/);
    const pay=two.querySelector('a.pay-now');
    assert.equal(pay.textContent,'Pay Now');
    assert.equal(pay.href,second.payment_url);
    assert.equal(pay.referrerPolicy,'no-referrer');
    assert.match(two.textContent,/quarterly billing terms/);
    assert.doesNotMatch(two.textContent,/will send you|Use the private payment link/);
    assert.equal(f.calls.some(([name])=>/payment|checkout/.test(name)),false);
    second.payment_satisfied=true;
    doc.getElementById('refresh').click();await tick();
    assert.equal(doc.querySelector('.pay-now'),null);
    second.payment_satisfied=false;second.payment_url=null;second.checkout_url=path;
    doc.getElementById('refresh').click();await tick();
    assert.equal(doc.querySelector('.pay-now').getAttribute('href'),path);
    doc.getElementById('sign-out').click();await tick();
    assert.equal(doc.querySelector('.pay-now'),null);
    assert(!doc.body.innerHTML.includes(path));
  }finally{f.close();}
});

test('no checkout for invalid links, statements, ineligible states or nonpositive amounts',async()=>{
  const valid='/pay/'+'p'.repeat(43);
  const cases=[
    ...['','https://foreign.invalid'+valid,'https://revitalizedacademy.com.evil.invalid'+valid,'//other.invalid'+valid,
      'javascript:alert(1)','/member/#payment/id',valid+'#ref',valid+'?a=1','/pay/id',
      '/pay/../'+valid.slice(1),'https://someone@revitalizedacademy.com'+valid].map(payment_url=>({payment_url})),
    {payment_link_expires_at:'2000-01-01T00:00:00Z'},{payment_link_expires_at:'invalid'},{activation_id:null},
    {payment_status:'paid'},{payment_status:'voided'},{payment_status:'waived'},{payment_status:'processing'},
    {payment_status:'cancelled'},{access_status:'suspended'},{payment_satisfied:true},{amount_cents:0},
    {amount_cents:-1},{catalog_only:true}
  ];
  const enrollments=cases.map((row,i)=>({program_name:'Plan',activation_id:'a'+i,amount_cents:9900,currency:'CAD',
    billing_choice:'monthly',payment_status:'pending',payment_url:valid,payment_satisfied:false,...row}));
  const f=await member({user:verifiedClient,context:()=>({enrollments,agreements:[]})});
  try{
    const cards=f.w.document.querySelectorAll('#enrollments article');
    assert.equal(cards.length,cases.length);
    for(const card of cards){
      assert.equal(card.querySelector('a'),null);
      assert.doesNotMatch(card.textContent,/Pay Now|Your checkout link|Use the private payment link/);
    }
  }finally{f.close();}
});

test('agreement button opens just its own review, preserves the form, and leaves signed agreements unchanged',async()=>{
  const other={...pendingAgreement,client_agreement_id:'other',signer_role:'secondary_client'};
  const signed={...pendingAgreement,client_agreement_id:'signed',status:'signed',already_signed:true};
  const f=await member({user:verifiedClient,context:()=>({agreements:[signed,pendingAgreement,other]})});
  try{
    const doc=f.w.document;
    const [first,second,history]=doc.querySelectorAll('#agreements article');
    const form=openAgreement(second);
    assert.equal(first.querySelector('.agreement-action').getAttribute('aria-expanded'),'false');
    assert.equal(second.querySelector('.agreement-copy').textContent,other.content_text);
    assert.equal(history.querySelector('p').textContent,'Agreement Signed');
    assert.equal(history.querySelector('summary').textContent,'Review Full Agreement');
    assert.equal(history.querySelector('button,form'),null);
    const toggle=second.querySelector('.agreement-action');
    form.querySelector('input').value='Test Adult';
    toggle.click();assert(form.parentElement.hidden);
    toggle.click();assert(!form.parentElement.hidden);
    assert.equal(form.querySelector('input').value,'Test Adult');
    assert.equal(f.calls.some(([name])=>name==='sign_client_agreement_atomic'),false);
  }finally{f.close();}
});
