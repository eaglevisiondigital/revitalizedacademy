const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');const {JSDOM}=require('jsdom');
const root=path.resolve(__dirname,'..'),read=file=>fs.readFileSync(path.join(root,file),'utf8');const tick=()=>new Promise(r=>setTimeout(r,15));
async function member(options={}){
 const dom=new JSDOM(read('member/onboarding/index.html'),{url:(options.origin||'https://revitalizedacademy.com')+'/member/onboarding/'+(options.hash||''),runScripts:'outside-only'}),w=dom.window;
 let user=options.user||null,callback;const calls=[];const contexts={a:{email:'a@example.invalid',enrollments:[{program_name:'Private A Program',amount_cents:8900,currency:'CAD',billing_choice:'monthly'}],agreements:[{client_agreement_id:'agreement-a',name:'Private A Agreement',template_version:'approved',content_text:'Private A terms',content_hash:'immutable-hash',status:'sent',accepted_signatures:0,required_client_signatures:1,signer_role:'primary_client',already_signed:false}]},b:{email:'b@example.invalid',enrollments:[],agreements:[]}};
 w.RVA_ENV={appOrigin:'https://revitalizedacademy.com',supabaseUrl:'https://voalfpxiyznnqfcqcymd.supabase.co',supabaseKey:'public-fixture'};
 if(options.env) w.RVA_ENV=options.env;
 w.supabase={createClient:()=>({auth:{getUser:async()=>({data:{user}}),onAuthStateChange:fn=>{callback=fn;},signInWithPassword:async args=>{calls.push(['signIn',args.email]);user={id:'a',email:args.email,email_confirmed_at:'now'};return {data:{user},error:null};},signUp:async args=>{calls.push(['signup',args.email,args.options.emailRedirectTo]);return {data:{session:null},error:null};},signOut:async()=>{user=null;callback('SIGNED_OUT',null);return {error:null};}},rpc:async(name,args)=>{calls.push([name,args]);if(options.reject===name)return {error:new Error('PRIVATE-CLAIM-ERROR')};if(name==='my_program_packages'&&options.packages)return {data:await options.packages(),error:null};if(name==='my_onboarding_context'){if(options.context) return {data:await options.context(user),error:null};return {data:contexts[user.id],error:null};}return {data:true,error:null};},functions:{invoke:async(name,args)=>{calls.push([name,args]);return {data:{ok:true},error:null};}}})};
 w.testNavigate=url=>calls.push(['navigate',url]);
 w.eval(read('js/foundations-pricing.js'));
 w.eval(read('member/onboarding/onboarding.js').replace('location.replace(', 'window.testNavigate('));await tick();return {dom,w,calls,setUser(next){user=next;callback('SIGNED_IN',{user});},close:()=>dom.window.close()};
}
test('new-account action displays dedicated confirmation, clears password, preserves production-only redirect',async()=>{const f=await member();try{f.w.document.getElementById('email').value='New@Example.invalid';f.w.document.getElementById('password').value='local-passphrase';f.w.document.getElementById('create-account').click();await tick();assert.equal(f.w.document.getElementById('signup-confirmation').hidden,false);assert.equal(f.w.document.getElementById('auth-panel').hidden,true);assert.equal(f.w.document.getElementById('password').value,'');assert.deepEqual(f.calls.find(c=>c[0]==='signup'),['signup','new@example.invalid','https://revitalizedacademy.com/member/onboarding/']);}finally{f.close();}});
test('confirmation returns only to a staging preview listed in the validated configuration',async()=>{
 const preview='https://deploy-preview-411--revitalizedacademy.netlify.app';
 const env={environment:'staging',appOrigin:'https://beta.revitalizedacademy.com',fallbackOrigins:[preview]};
 for(const [origin,expected] of [[preview,preview],['https://other.example.invalid',env.appOrigin]]){
   const f=await member({origin,env});
   try{
     f.w.document.getElementById('email').value='new@example.invalid';
     f.w.document.getElementById('password').value='x'.repeat(12);
     f.w.document.getElementById('create-account').click();
     await tick();
     assert.equal(f.calls.find(c=>c[0]==='signup')[2],expected+'/member/onboarding/');
   }finally{f.close();}
 }
});
test('reset request displays acknowledgement panel; client cannot enumerate accounts',async()=>{const f=await member();try{f.w.document.getElementById('open-recovery').click();f.w.document.getElementById('recovery-email').value='a@example.invalid';f.w.document.getElementById('recovery-form').dispatchEvent(new f.w.Event('submit',{cancelable:true}));await tick();assert.equal(f.w.document.getElementById('recovery-confirmation').hidden,false);assert.equal(f.w.document.getElementById('recovery-panel').hidden,true);assert.match(f.w.document.getElementById('recovery-confirmation').textContent,/If that email/);}finally{f.close();}});
test('authenticated account signs only the current agreement hash and still requires payment',async()=>{const f=await member({user:{id:'a',email:'a@example.invalid',email_confirmed_at:'now'}});try{assert.match(f.w.document.getElementById('enrollments').textContent,/Payment Required/);assert.match(f.w.document.getElementById('enrollments').textContent,/Awaiting Payment/);assert.equal(f.w.document.querySelector('a[href*="payment"]'),null);const form=f.w.document.querySelector('#agreements form');form.querySelector('input[type=text],input:not([type])').value='Local Adult';form.querySelector('[type=checkbox]').checked=true;form.dispatchEvent(new f.w.Event('submit',{cancelable:true}));await tick();const sign=f.calls.find(c=>c[0]==='sign_client_agreement_atomic');assert.equal(sign[1].p_expected_content_hash,'immutable-hash');assert.equal(sign[1].p_signatures.length,1);assert.equal(sign[1].p_signatures[0].signer_role,'primary_client');assert.equal(f.calls.some(c=>/payment|activate/.test(c[0])),false);}finally{f.close();}});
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
  context.full_access=true;
  await refresh();
  assert.equal(enrollments.querySelector('a').getAttribute('href'),'/member/app/');
  enrollment.payment_satisfied=false;
  enrollment.requirements_complete=false;
  context.full_access=false;
  await refresh();
  assert.match(enrollments.textContent,/Awaiting Payment/);
  assert.equal(enrollments.querySelector('a'),null);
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
  document.dispatchEvent(new w.CustomEvent('ra:contact-opened',{detail:{contact:{id:'contact-a',state:'ON'}}}));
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
  for(const name of ['provider','gateway','merchant_route','route'])assert(!Object.hasOwn(writes[0],name));
  assert.match(dialog.querySelector('a').getAttribute('href'),/^\/pay\//);
 }finally{dom.window.close();}
});
test('lifecycle auth cleanup tolerates the private portal shell already being removed',()=>{
 const dom=new JSDOM(read('portal/index.html'),{url:'https://revitalizedacademy.com/portal/',runScripts:'outside-only'}),w=dom.window;let callback;
 const db={rpc:async()=>({data:null,error:null}),auth:{onAuthStateChange:fn=>{callback=fn;}}};
 w.RA_PORTAL={authClient:db,currentUserId:()=> 'owner-a',currentStaffRole:()=> 'owner',hasPermission:()=>true};
 try{w.eval(read('portal/portal-client-lifecycle.js'));w.document.getElementById('portal-view').remove();assert.doesNotThrow(()=>callback('SIGNED_OUT',null));}finally{dom.window.close();}
});
test('secure recovery scrubs on preview and exchanges once only after Continue',async()=>{
 const html=read('member/password-reset.html'),dom=new JSDOM(html,{url:'https://revitalizedacademy.com/member/password-reset.html?token_hash=LOCAL-OPAQUE',runScripts:'outside-only'}),w=dom.window;let verifyCount=0,updates=0,signouts=0;
 w.RVA_ENV={supabaseUrl:'https://voalfpxiyznnqfcqcymd.supabase.co',supabaseKey:'public-fixture'};
 w.supabase={createClient:(url,key,options)=>{assert.equal(options.auth.persistSession,false);assert.equal(options.auth.detectSessionInUrl,false);return {auth:{verifyOtp:async args=>{verifyCount++;assert.equal(w.location.search,'');assert.equal(args.type,'recovery');assert.equal(args.token_hash,'LOCAL-OPAQUE');return {data:{session:{user:{id:'local'}}},error:null};},updateUser:async()=>{updates++;return {error:null};},signOut:async()=>{signouts++;return {error:null};}}};}};
 try{w.eval([...html.matchAll(/<script>([\s\S]*?)<\/script>/g)][0][1]);await new Promise(r=>setTimeout(r,200));assert.equal(verifyCount,0);
 assert.equal(w.location.search,'');
 assert.ok(w.document.getElementById('password-panel').classList.contains('hidden'));
 const verify=w.document.getElementById('verify-link');
 verify.click();verify.click();await tick();
 assert.equal(verifyCount,1);assert.equal(w.document.getElementById('password-panel').classList.contains('hidden'),false);
 w.document.getElementById('new-password').value='local-passphrase';w.document.getElementById('confirm-password').value='local-passphrase';const form=w.document.getElementById('reset-form');form.dispatchEvent(new w.Event('submit',{cancelable:true}));form.dispatchEvent(new w.Event('submit',{cancelable:true}));await tick();assert.equal(updates,1);assert.equal(signouts,1);assert.equal(form.querySelector('input').value,'');assert.match(w.document.getElementById('reset-status').textContent,/sign in with your new password/);
 }finally{dom.window.close();}
});
test('invalid recovery does not enable password updates or expose raw provider errors',async()=>{
 const html=read('member/password-reset.html'),dom=new JSDOM(html,{url:'https://revitalizedacademy.com/member/password-reset.html?token_hash=INVALID-CREDENTIAL',runScripts:'outside-only'}),w=dom.window;
 w.RVA_ENV={supabaseUrl:'https://voalfpxiyznnqfcqcymd.supabase.co',supabaseKey:'public-fixture'};w.supabase={createClient:()=>({auth:{onAuthStateChange:()=>{},verifyOtp:async()=>({error:Error('RAW-PRIVATE-PROVIDER'),data:{session:null}})}})};
 try{w.eval([...html.matchAll(/<script>([\s\S]*?)<\/script>/g)][0][1]);w.document.getElementById('verify-link').click();await tick();assert.equal(w.location.search,'');assert.equal(w.document.getElementById('password-panel').classList.contains('hidden'),true);assert.match(w.document.getElementById('loading-status').textContent,/invalid, expired/);assert.ok(!w.document.body.textContent.includes('RAW-PRIVATE'));}finally{dom.window.close();}
});
test('legacy dispatcher excludes private lifecycle jobs; legacy account/sign handlers contain no privileged identity/acceptance writes',()=>{
 const notification=read('supabase/functions/notification-delivery/index.ts');assert.ok(notification.includes('.is("client_agreement_id",null)')&&notification.includes('.is("signer_invitation_id",null)'));
 for(const file of ['supabase/functions/member-account/index.ts','supabase/functions/agreement-sign/index.ts']){const s=read(file);assert.ok(!s.includes('createUser')&&!s.includes('.upsert(')&&!s.includes('email_confirm: true'));}
});
async function staffAgreement(options={}){
 const dom=new JSDOM(read('portal/index.html'),{url:'https://revitalizedacademy.com/portal/',runScripts:'outside-only'}),w=dom.window;let actor='owner';const calls=[],pending=[];
 const tables={agreement_templates:[{id:'mapped-contract',name:'Approved fixture contract',audience:'client',document_type:'client_contract',status:'published',version:'fixture'}],program_agreement_requirements:[{program_code:'holistic-foundations',agreement_template_id:'mapped-contract',plan_code:options.mappingPlan||'holistic_foundations_monthly_99',billing_choice:options.mappingPlan==='holistic_foundations_annual_established'?'one_time':'monthly',currency:'CAD',active:true,required:true}],program_catalog:[{program_code:'holistic-foundations',name:'Holistic Foundations'}],admin_client_agreements:[]};
 const defaultState={enrollment_created:true,program_code:'holistic-foundations',program_name:'Holistic Foundations',plan_code:'holistic_foundations_monthly_99',currency:'CAD',amount_cents:9900,billing_choice:'monthly',billing_cadence:'monthly',commitment_months:3,minimum_contract_amount_cents:29700,agreement_publication_status:'released'};
 const db={from:table=>{const query={};for(const name of ['select','eq','order','limit'])query[name]=()=>query;query.then=(resolve,reject)=>Promise.resolve({data:tables[table]||[],error:null}).then(resolve,reject);return query;},rpc:async(name,args)=>{calls.push([name,args]);if(name==='production_client_enrollment_state'){if(pending.length)return await pending.shift();return {data:{...defaultState,...options.state},error:null};}return {data:'agreement-a',error:null};},functions:{invoke:async(name,args)=>{calls.push([name,args]);return {data:{ok:true},error:null};}}};
 w.RA_PORTAL={authClient:db,currentUserId:()=>actor,hasPermission:()=>true,currentStaffRole:()=> 'owner',personName:c=>c.name||'Local Client',staffDirectory:()=>[],showStatus:(n,s)=>{n.textContent=s;},titleCase:s=>s,formatDate:()=>'',loadDashboard:async()=>{}};
 w.eval(read('js/foundations-pricing.js'));
 w.eval(read('portal/portal-agreements.js'));w.document.dispatchEvent(new w.CustomEvent('ra:permissions-loaded'));await tick();
 const open=id=>w.document.dispatchEvent(new w.CustomEvent('ra:contact-opened',{detail:{contactId:id,contact:{id,name:'Client '+id}}}));
 return {w,calls,pending,open,setActor:v=>{actor=v;w.document.dispatchEvent(new w.CustomEvent('ra:staff-access-reset'));},close:()=>dom.window.close()};
}
test('current agreement module selects only mapped contracts, captures enrollment and dispatches one exact agreement',async()=>{
 const f=await staffAgreement();try{f.open('a');await tick();f.w.document.getElementById('client-agreement-assign').click();await tick();const select=f.w.document.getElementById('client-agreement-template-select');assert.equal(select.options.length,2);select.value='mapped-contract';select.dispatchEvent(new f.w.Event('change'));await tick();assert.equal(f.w.document.getElementById('contract-client-name').value,'Client a');assert.equal(f.w.document.getElementById('contract-monthly-fee').value,'99.00');assert.match(f.w.document.getElementById('contract-appendix-a').value,/Holistic Foundations/);assert.equal(f.w.document.getElementById('contract-program-name').value,'Holistic Foundations');const form=f.w.document.getElementById('client-agreement-assign-form');form.dispatchEvent(new f.w.Event('submit',{cancelable:true}));form.dispatchEvent(new f.w.Event('submit',{cancelable:true}));await tick();assert.equal(f.calls.filter(c=>c[0]==='assign_enrollment_agreement').length,1);assert.equal(f.calls.find(c=>c[0]==='assign_enrollment_agreement')[1].p_contact_id,'a');assert.equal(f.calls.find(c=>c[0]==='client-lifecycle-delivery')[1].body.client_agreement_id,'agreement-a');}finally{f.close();}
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
test('ordinary login puts expanded pending terms before billing and history even while optional program copy is stalled',async()=>{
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
    assert.equal(first.querySelector('details').open,true);
    assert.equal(first.querySelector('summary'),doc.activeElement);
    assert.equal(first.querySelector('.agreement-copy').textContent,pendingAgreement.content_text);
    assert.equal(first.querySelector('b'),null);
    assert.equal(doc.querySelectorAll('#agreements form').length,1);
    assert.equal(f.calls.some(([name])=>name==='claim_onboarding_enrollment'),false);
    const form=first.querySelector('form');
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
    const form=doc.querySelector('#agreements article:first-child form');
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
test('external deposit and schedule never request checkout, and only a refreshed active context opens intake',async()=>{
  const schedule=Array.from({length:5},(_,i)=>({amount_cents:120000,due_date:'2027-0'+(i+1)+'-15'}));
  const enrollment={program_name:'6-Month Wellness Intensive',currency:'CAD',amount_cents:900000,
    payment_satisfied:true,requirements_complete:false,external_payment:{
      currency:'CAD',total_cents:900000,deposit_cents:300000,installment_count:5,
      paid_cents:300000,threshold_cents:300000,threshold_met:true,deposit_schedule:[],
      frequency:'monthly',first_due_date:'2027-01-15',installment_cents:120000,schedule
    }};
  const context={enrollments:[enrollment],agreements:[pendingAgreement],full_access:false};
  const f=await member({context:()=>context,user:verifiedClient});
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
    assert.equal(doc.querySelector('#account-panel article').parentElement,card);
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

test('signing at zero deposit leaves intake closed until the threshold is reached and preserves both schedules',async()=>{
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
    const doc=f.w.document,card=doc.getElementById('enrollments'),form=doc.querySelector('#agreements form');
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
    plan.paid_cents=300000;
    plan.threshold_met=enrollment.payment_satisfied=enrollment.requirements_complete=context.full_access=true;
    doc.getElementById('refresh').click();
    await tick();
    assert.ok(card.querySelector('a[href="/member/intake/"]'));
    assert.deepEqual(schedules(),original);
    assert.doesNotMatch(card.textContent,/Payment Required|pay in full|checkout|payment link/);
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
    assert.ok(doc.querySelector('#agreements details[open]'));
    assert.ok(doc.querySelector('#agreements form'));
    assert.doesNotMatch(card.textContent,/pay in full|payment link|payment required|checkout/i);
    assert.equal(card.querySelector('a'),null);
  }finally{f.close();}
});

async function agreementLibrary(t,role='owner'){
  const dom=new JSDOM(read('portal/index.html'),{runScripts:'outside-only'}),w=dom.window;
  t.after(()=>w.close());
  const calls=[],plans=[
    {key:'a',label:'Plan A · CAD',previous:null,blocker:'Publication is on hold.'},
    {key:'b',label:'Plan B · USD',previous:'prior',replaces:'Synthetic v1',blocker:null}
  ];
  const source={id:'version-b',agreement_key:'local',name:'Synthetic',content_text:'Local text',
    content_hash:'fixture-hash',document_type:'client_contract',version:'2',status:'draft'};
  const tables={agreement_templates:[source],admin_client_agreements:[{status:'signed'}]};
  const db={
    from(table){
      const query={};for(const method of ['select','eq','order','limit'])query[method]=()=>query;
      query.then=(resolve)=>resolve({data:tables[table]||[]});
      return query;
    },
    async rpc(name,args){
      calls.push({name,args});
      return {data:name==='staff_agreement_plans'?plans:'saved'};
    }
  };
  w.RA_PORTAL={authClient:db,currentUserId:()=>role,currentStaffRole:()=>role,hasPermission:()=>true,
    titleCase:v=>v,showStatus:(node,text)=>{node.textContent=text;}};
  w.eval(read('portal/portal-agreements.js'));
  w.document.dispatchEvent(new w.Event('ra:permissions-loaded'));
  await tick();
  const el=id=>w.document.getElementById(id);
  return {w,calls,el,field:key=>el('agreement-template-'+key),
    action:label=>Array.from(w.document.querySelectorAll('.agreement-template-actions button')).find(n=>n.textContent===label)};
}

test('library editor preserves the original and submits a single draft revision',async t=>{
  const {calls,el,field,action}=await agreementLibrary(t);
  assert.match(el('agreement-library-metrics').textContent,/Signed1/);
  action('Edit as new version').click();
  assert.ok(field('key').readOnly);
  assert.equal(field('content').value,'Local text');
  assert.equal(field('version').value,'');
  field('version').value='2';
  field('form').requestSubmit();
  assert.equal(calls.length,0);
  field('version').value='3';
  field('content').value='Revised';
  field('form').requestSubmit();field('form').requestSubmit();
  await tick();
  assert.equal(calls.length,1);
  assert.equal(calls[0].name,'staff_draft_agreement');
  assert.equal(calls[0].args.p_source,'version-b');
  assert.equal(calls[0].args.p_expected_hash,'fixture-hash');
  assert.equal(calls[0].args.p_kind,'client_contract');
  assert.equal(calls[0].args.p_content,'Revised');
});

test('library requires a plan and confirmation, blocks held options and passes the precise version and predecessor',async t=>{
  const {w,calls,field,action}=await agreementLibrary(t,'admin');
  action('Publish & attach').click();await tick();
  assert.ok(field('content').readOnly);
  assert.ok(field('submit').disabled);
  field('plan').value='a';field('plan').dispatchEvent(new w.Event('change'));
  assert.ok(field('submit').disabled);
  field('plan').value='b';field('plan').dispatchEvent(new w.Event('change'));
  field('form').requestSubmit();
  assert.equal(calls.length,1);
  field('confirm').checked=true;
  field('form').requestSubmit();await tick();
  assert.equal(calls.length,2);
  assert.equal(calls[1].name,'staff_attach_agreement');
  assert.deepEqual({...calls[1].args},{p_template_id:'version-b',p_expected_hash:'fixture-hash',
    p_plan_key:'b',p_previous:'prior',p_expected_status:'draft'});
});

test('library clears draft and options on access loss, including a late plan reply',async t=>{
  const {w,calls,field,action,el}=await agreementLibrary(t);
  action('Publish & attach').click();
  w.document.dispatchEvent(new w.Event('ra:staff-access-reset'));await tick();
  assert.ok(el('agreement-library-panel').classList.contains('hidden'));
  assert.equal(field('content').value,'');
  assert.equal(field('plan').options.length,0);
  field('form').dispatchEvent(new w.Event('submit',{cancelable:true}));
  assert.equal(calls.length,1);
});

test('library does not expose authoring to a coach with no enrollment authority',async t=>{
  const {el,calls,action}=await agreementLibrary(t,'coach');
  assert.ok(el('agreement-new-template').disabled);
  assert.equal(action('Publish & attach'),undefined);
  assert.equal(calls.length,0);
});

test('returning to an empty Enrollment Center finds a new assignment without resetting a signature',async()=>{
  const context={enrollments:[],agreements:[]};
  const f=await member({context:()=>context,user:verifiedClient});
  try{
    const d=f.w.document;
    Object.defineProperty(d,'visibilityState',{value:'visible'});
    const resume=async()=>{d.dispatchEvent(new f.w.Event('visibilitychange'));await tick();};
    assert.match(d.getElementById('agreements').textContent,/No agreements are linked/);
    context.agreements.push(pendingAgreement);
    await resume();
    const input=d.querySelector('#agreements form input');
    input.value='TEST Adult';
    await resume();
    assert.equal(d.querySelector('#agreements form input').value,'TEST Adult');
    assert.equal(f.calls.filter(([name])=>name==='my_onboarding_context').length,2);
  }finally{f.close();}
});

test('confirmation in another tab claims the in-memory invitation before listing issued terms',async()=>{
  const token='d'.repeat(64);
  const f=await member({hash:'#enroll='+token});
  try{
    assert.equal(f.w.location.hash,'');
    f.setUser(verifiedClient);
    await tick();
    assert.deepEqual(f.calls.slice(0,2).map(([name])=>name),['claim_onboarding_enrollment','my_onboarding_context']);
    assert.equal(f.calls[0][1].p_token,token);
    assert.equal(f.w.document.querySelector('#agreements details').open,true);
    assert.equal(f.w.sessionStorage.length+f.w.localStorage.length,0);
  }finally{f.close();}
});

test('verified account sees Review and Sign and only returns home after the last signature and access check',async()=>{
  const context={enrollments:[{program_name:'TEST',requirements_complete:true}],agreements:[pendingAgreement],full_access:true};
  const f=await member({user:verifiedClient,context:()=>context});
  try {
    const doc=f.w.document, next=()=>f.calls.filter(([name])=>name==='navigate');
    const sign=async()=>{
      const form=doc.querySelector('#agreements form');
      form.querySelector('input').value='Example Member';
      form.querySelector('[type=checkbox]').checked=true;
      form.querySelector('button').click();
      await tick();
    };
    assert.equal(doc.querySelector('summary').textContent,'Review and Sign');
    assert.deepEqual(next(),[]);
    const signed={...pendingAgreement,status:'signed',already_signed:true};
    context.agreements=[signed,{...pendingAgreement,client_agreement_id:'second'}];
    await sign();
    assert.deepEqual(next(),[]);
    context.agreements=[signed,{...signed,client_agreement_id:'second'}];
    await sign();
    assert.deepEqual(next(),[['navigate','/member/app/']]);
  }finally{f.close();}
});

const foundationsTiers = [
  ['monthly_99', 9900, 1, '99.00/month · 3-month minimum'],
  ['3_month', 26700, 3, '267.00 for 3 months paid up front'],
  ['6_month', 47400, 6, '474.00 for 6 months'],
  ['annual', 82800, 12, '828.00 for 12 months'],
];

test('the enrollment card labels the actual period even when the context only says monthly', async t => {
  const enrollments = foundationsTiers.map(([, amount_cents], i) => ({
    program_code:'holistic-foundations', program_name:'Holistic Foundations', currency:i%2?'CAD':'USD',
    amount_cents, billing_choice:'monthly', billing_interval_months:1, payment_status:'pending'
  }));
  const f = await member({
    user:{id:'a', email:'member@example.invalid', email_confirmed_at:'now'},
    context:async()=>({enrollments, agreements:[]})
  });
  t.after(()=>f.close());
  const cards = f.w.document.querySelectorAll('#enrollments article');
  assert.equal(cards.length, 4);
  foundationsTiers.forEach(([, , months, label], i) => {
    const text = cards[i].textContent;
    assert.ok(text.includes(enrollments[i].currency+' '+label), text);
    assert.doesNotMatch(text, /equivalent|(?:89|267|474|828)\.00\s*\/\s*month/);
    if(months>1)assert.doesNotMatch(text, /monthly/i);
  });
});

test('agreement prefill keeps period totals out of both monthly fields and identifies the term', async t => {
  for (const [code, amount_cents, months, label] of foundationsTiers) {
    const plan_code = 'holistic_foundations_'+code;
    const f = await staffAgreement({mappingPlan:plan_code, state:{plan_code, amount_cents,
      billing_interval_months:months, commitment_months:Math.max(3,months),
      minimum_contract_amount_cents:months===1?29700:amount_cents}});
    t.after(()=>f.close());
    const el = id=>f.w.document.getElementById(id);
    f.open('a');
    await tick();
    el('client-agreement-assign').click();
    await tick();
    const select=el('client-agreement-template-select');
    select.value='mapped-contract';
    select.dispatchEvent(new f.w.Event('change'));
    await tick();
    const expected = months===1?'99.00':'';
    assert.equal(el('contract-monthly-fee').value, expected);
    assert.equal(el('contract-adjusted-monthly-payment').value, expected);
    assert.ok(el('contract-appendix-a').value.includes('CAD '+label));
    assert.equal(el('contract-term-duration').value, months===1?'3-month minimum':
      months===3?'3 months paid up front':months+' months');
    assert.ok(!f.calls.some(([name])=>name==='assign_enrollment_agreement'));
  }
});

test('a stored one-month term is flagged and never rewritten as a three-month contract', async t => {
  const plan_code='holistic_foundations_monthly_99';
  const f=await staffAgreement({mappingPlan:plan_code, state:{
    plan_code,amount_cents:9900,commitment_months:1,minimum_contract_amount_cents:9900
  }});
  t.after(()=>f.close());
  const el=id=>f.w.document.getElementById(id);
  f.open('a');
  await tick();
  el('client-agreement-assign').click();
  await tick();
  const select=el('client-agreement-template-select');
  select.value='mapped-contract';
  select.dispatchEvent(new f.w.Event('change'));
  await tick();
  assert.match(el('client-agreement-assign-status').textContent,/3-month minimum.*saved minimum of 1 month/);
  assert.equal(el('contract-monthly-fee').value,'');
  assert.doesNotMatch(el('contract-term-duration').value + el('contract-appendix-a').value,/3-month/);
});

async function preparePrice(t, state) {
  const f=await staffAgreement({state:{agreement_template_ids:['mapped-contract'],...state}});
  t.after(()=>f.close());
  const el=id=>f.w.document.getElementById(id);
  f.open('a');
  await tick();
  el('client-agreement-assign').click();
  await tick();
  const select=el('client-agreement-template-select');
  select.value='mapped-contract';
  select.dispatchEvent(new f.w.Event('change'));
  await tick();
  return {el, calls:f.calls};
}

const intensiveTerms = {
  program_code:'total-wellness-12',program_name:'12-Month Intensive',plan_code:'total_wellness_12_annual',
  amount_cents:3000000,minimum_contract_amount_cents:3000000,commitment_months:12,coverage_months:12,
  billing_choice:'one_time',billing_cadence:'annual'
};
for (const currency of ['CAD','USD']) {
  test(currency+' annual Intensive previews total, signing amount and remaining amount before assignment',async t=>{
    const {el,calls}=await preparePrice(t,{...intensiveTerms,currency});
    assert.equal(el('contract-term-duration').value,'12 months');
    assert.equal(el('contract-monthly-fee').value,'');
    assert.equal(el('contract-good-faith-deposit').value,'10000.00');
    assert.equal(el('contract-good-faith-deposit').readOnly,true);
    assert.equal(el('contract-appendix-a').value,[
      '12-Month Intensive · Total '+currency+' 30000.00',
      'Due at signing: '+currency+' 10000.00',
      'Remaining after signing payment: '+currency+' 20000.00'
    ].join('\n'));
    el('client-agreement-assign-form').requestSubmit();
    await tick();
    const assignment=calls.find(([name])=>name==='assign_enrollment_agreement');
    assert.equal(assignment[1].p_merge_values.currency,currency);
    assert.equal(assignment[1].p_merge_values.good_faith_deposit.replace(/\s+/,' '),currency+' 10,000.00');
  });

  test(currency+' retired and mismatched terms require a correction, with no assignment',async t=>{
    for(const [data,reason] of [
      [{plan_code:'holistic_foundations_3_month',amount_cents:8900},/Retired/],
      [{plan_code:'holistic_foundations_3_month',amount_cents:9900},/price and interval/],
      [{minimum_contract_amount_cents:9900},/interval and minimum/],
      [{...intensiveTerms,amount_cents:1000000},/Intensive total/]
    ]){
      const {el,calls}=await preparePrice(t,{...data,currency});
      assert.match(el('client-agreement-assign-status').textContent,reason);
      assert.equal(el('contract-monthly-fee').value,'');
      assert.equal(el('contract-appendix-a').value,'');
      el('client-agreement-assign-form').requestSubmit();
      await tick();
      assert.equal(calls.some(([name])=>name==='assign_enrollment_agreement'),false);
    }
  });
}
