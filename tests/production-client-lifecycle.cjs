const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');const {JSDOM}=require('jsdom');
const root=path.resolve(__dirname,'..'),read=file=>fs.readFileSync(path.join(root,file),'utf8');const tick=()=>new Promise(r=>setTimeout(r,15));
async function member(options={}){
 const dom=new JSDOM(read('member/onboarding/index.html'),{url:'https://revitalizedacademy.com/member/onboarding/'+(options.hash||''),runScripts:'outside-only'}),w=dom.window;
 let user=options.user||null,callback;const calls=[];const contexts={a:{email:'a@example.invalid',enrollments:[{program_name:'Private A Program',amount_cents:8900,currency:'CAD',billing_choice:'monthly'}],agreements:[{client_agreement_id:'agreement-a',name:'Private A Agreement',template_version:'approved',content_text:'Private A terms',content_hash:'immutable-hash',status:'sent',accepted_signatures:0,required_client_signatures:1,signer_role:'primary_client',already_signed:false}]},b:{email:'b@example.invalid',enrollments:[],agreements:[]}};
 w.RVA_ENV={appOrigin:'https://revitalizedacademy.com',supabaseUrl:'https://voalfpxiyznnqfcqcymd.supabase.co',supabaseKey:'public-fixture',backofficeEnrollmentEnabled:options.backofficeEnrollmentEnabled};
 w.fetch=options.fetch;
 w.supabase={createClient:()=>({auth:{getUser:async()=>({data:{user}}),getSession:async()=>({data:{session:{user,access_token:'client-fixture'}}}),onAuthStateChange:fn=>{callback=fn;},signInWithPassword:async args=>{calls.push(['signIn',args.email]);user={id:'a',email:args.email,email_confirmed_at:'now'};return {data:{user},error:null};},signUp:async args=>{calls.push(['signup',args.email,args.options.emailRedirectTo]);return {data:{session:null},error:null};},signOut:async()=>{user=null;callback('SIGNED_OUT',null);return {error:null};}},rpc:async(name,args)=>{calls.push([name,args]);if(name==='my_onboarding_context'){if(options.context) return {data:await options.context(user),error:null};return {data:contexts[user.id],error:null};}return {data:true,error:null};},functions:{invoke:async(name,args)=>{calls.push([name,args]);return {data:{ok:true},error:null};}}})};
 w.eval(read('member/onboarding/onboarding.js'));await tick();return {dom,w,calls,setUser(next){user=next;callback('SIGNED_IN',{user});},close:()=>dom.window.close()};
}
test('new-account action displays dedicated confirmation, clears password, preserves production-only redirect',async()=>{const f=await member();try{f.w.document.getElementById('email').value='New@Example.invalid';f.w.document.getElementById('password').value='local-passphrase';f.w.document.getElementById('create-account').click();await tick();assert.equal(f.w.document.getElementById('signup-confirmation').hidden,false);assert.equal(f.w.document.getElementById('auth-panel').hidden,true);assert.equal(f.w.document.getElementById('password').value,'');assert.deepEqual(f.calls.find(c=>c[0]==='signup'),['signup','new@example.invalid','https://revitalizedacademy.com/member/onboarding/']);}finally{f.close();}});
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
  assert.equal(enrollments.querySelector('a').getAttribute('href'),'/member/');
  enrollment.payment_satisfied=false;
  enrollment.requirements_complete=false;
  context.full_access=false;
  await refresh();
  assert.match(enrollments.textContent,/Awaiting Payment/);
  assert.equal(enrollments.querySelector('a'),null);
 }finally{f.close();}
});
test('normal logout immediately removes all private DOM and passwords',async()=>{const f=await member({user:{id:'a',email:'a@example.invalid',email_confirmed_at:'now'}});try{f.w.document.getElementById('sign-out').click();assert.equal(f.w.document.getElementById('agreements').textContent,'');assert.equal(f.w.document.getElementById('enrollments').textContent,'');await tick();assert.equal(f.w.document.getElementById('auth-panel').hidden,false);}finally{f.close();}});
test('preview onboarding displays the authenticated checkout link only on its matching pending enrollment', async t => {
  const ownUrl = 'https://revitalizedacademy.com/pay/' + 'a'.repeat(43);
  const user = {id:'a', email:'a@example.invalid', email_confirmed_at:'now'};
  const records = [
    {activation_id:'pending', program_name:'Pending Enrollment', payment_satisfied:false},
    {activation_id:'paid', program_name:'Paid Enrollment', payment_satisfied:true},
    {activation_id:'untrusted', program_name:'Another Enrollment', payment_satisfied:false},
  ];
  const requests = [];
  const fixture = await member({
    user, backofficeEnrollmentEnabled:true,
    context:async () => ({enrollments:records, agreements:[]}),
    fetch:async (url, options) => {
      requests.push([url, options.method, options.headers.Authorization, options.body]);
      return {ok:true, json:async () => [
        {activation_id:'pending', url:ownUrl},
        {activation_id:'paid', url:ownUrl},
        {activation_id:'untrusted', url:'https://untrusted.example/pay/' + 'b'.repeat(43)},
        {activation_id:'other-account', url:ownUrl},
      ]};
    },
  });
  t.after(fixture.close);
  const {document} = fixture.w;
  assert.deepEqual(requests, [['/api/payments/enrollment-deliveries', 'POST', 'Bearer client-fixture', '{}']]);
  const links = [...document.querySelectorAll('#enrollments a')];
  assert.equal(links.length, 1);
  assert.equal(links[0].textContent, 'Continue to payment');
  assert.equal(links[0].href, ownUrl);
  assert.match(links[0].closest('article').textContent, /Pending Enrollment/);
  document.getElementById('sign-out').click();
  assert.equal(document.querySelector('#enrollments a'), null);
});
test('delayed prior-account context cannot populate the next account',async()=>{let resolve;const f=await member({user:{id:'a',email:'a@example.invalid',email_confirmed_at:'now'},context:user=>user.id==='a'?new Promise(r=>{resolve=r;}):Promise.resolve({enrollments:[],agreements:[]})});try{f.setUser({id:'b',email:'b@example.invalid',email_confirmed_at:'now'});await tick();resolve({enrollments:[{program_name:'SECRET-A',currency:'USD',amount_cents:1}],agreements:[]});await tick();assert.ok(!f.w.document.body.textContent.includes('SECRET-A'));assert.equal(f.w.document.getElementById('account-email').textContent,'b@example.invalid');}finally{f.close();}});
test('unverified/wrong-account invitation cannot bypass claim; raw credential stripped from address',async()=>{const f=await member({hash:'#enroll='+ 'a'.repeat(64),user:{id:'a',email:'a@example.invalid',email_confirmed_at:null}});try{assert.equal(f.w.location.hash,'');assert.equal(f.calls.some(c=>c[0]==='claim_onboarding_enrollment'),false);assert.match(f.w.document.getElementById('status').textContent,/Verify your email/);}finally{f.close();}});
test('built allowlist and cache version include the lifecycle repair without server/private source',()=>{const files=require('../config/production-public-files.json');for(const file of ['portal/portal-client-lifecycle.js','portal/portal-client-lifecycle.css','member/onboarding/index.html','member/onboarding/onboarding.js','member/onboarding/onboarding.css','member/password-reset.html'])assert.ok(files.includes(file));assert.match(read('portal/index.html'),/portal-client-lifecycle\.js\?v=105/);assert.ok(!files.some(f=>f.startsWith('supabase/')||f.startsWith('netlify/private-')));});
test('preview enrollment actions use saved terms and remain scoped to the staff profile', async t => {
  const dom = new JSDOM(read('portal/index.html'), {
    url:'https://preview.example/portal/', runScripts:'outside-only'
  });
  t.after(() => dom.window.close());
  const {window} = dom;
  const {document} = window;
  const user = {id:'owner'};
  const activation = {
    activation_id:'enrollment-a', enrollment_created:true, amount_cents:8900, currency:'CAD',
    agreement_mapping_ready:true, agreement_status:'sent', member_access:'onboarding',
  };
  let role = 'owner';
  window.RVA_ENV = {backofficeEnrollmentEnabled:true};
  window.RA_PORTAL = {
    currentUserId:() => user.id, currentStaffRole:() => role, hasPermission:() => true,
    authClient:{
      auth:{getSession:async () => ({data:{session:{user, access_token:'staff-fixture'}}}), onAuthStateChange() {}},
      rpc:async name => ({data:name === 'production_client_plan_options' ? {plans:[]} : activation}),
    },
  };
  const writes = [];
  window.fetch = async (url, options) => {
    writes.push({url, authorization:options.headers.Authorization, body:JSON.parse(options.body)});
    return {ok:true, json:async () => url.endsWith('staff-enrollment-send')
      ? {status:'sent'} : {id:'invoice-a', total_cents:8900, currency:'CAD', status:'draft'}};
  };
  const updates = [];
  document.addEventListener('ra:lifecycle-invoice-created', event => updates.push(event.detail.contactId));
  const open = () => document.dispatchEvent(new window.CustomEvent('ra:contact-opened', {detail:{contact:{id:'contact-a'}}}));
  window.eval(read('portal/portal-client-lifecycle.js'));
  open();
  await tick();

  const send = document.getElementById('lifecycle-send-enrollment');
  const invoice = document.getElementById('lifecycle-create-invoice');
  const outcome = document.getElementById('lifecycle-outcome-status');
  assert.equal(send.hidden, false);
  assert.equal(send.disabled, true);
  assert.equal(invoice.disabled, false);
  invoice.click();
  await tick();
  assert.match(outcome.textContent, /invoice-a .*89\.00 CAD · draft/);
  assert.deepEqual(updates, ['contact-a']);
  assert.equal(writes[0].url, '/api/payments/staff-invoice-create');
  assert.equal(writes[0].authorization, 'Bearer staff-fixture');
  assert.deepEqual(writes[0].body, {contact_id:'contact-a', activation_id:'enrollment-a', nonce:writes[0].body.nonce});
  assert.match(writes[0].body.nonce, /^[\da-f-]{36}$/);

  activation.agreement_status = 'signed';
  document.dispatchEvent(new window.CustomEvent('ra:lifecycle-agreement-updated'));
  await tick();
  assert.equal(send.disabled, false);
  send.click();
  await tick();
  assert.deepEqual(writes[1], {
    url:'/api/payments/staff-enrollment-send', authorization:'Bearer staff-fixture',
    body:{contact_id:'contact-a', activation_id:'enrollment-a'}
  });
  assert.match(outcome.textContent, /Enrollment sent/);

  role = 'coach';
  open();
  await tick();
  assert.equal(send.hidden, true);
  assert.equal(invoice.hidden, true);
  assert.equal(outcome.hidden, true);
  send.click();
  invoice.click();
  assert.equal(writes.length, 2);
});
test('preview invoice card gates send on the agreement and shows dispatch and payment read-backs', async t => {
  const dom = new JSDOM(read('portal/index.html'), {url:'https://preview.example/portal/', runScripts:'outside-only'});
  t.after(() => dom.window.close());
  const {window} = dom;
  const {document} = window;
  const sentAt = '2026-12-08T04:00:00.000Z';
  const invoice = {
    id:'invoice-a', activation_id:'enrollment-a', description:'Holistic Foundations enrollment',
    currency:'CAD', total_cents:8900, provider_mode:'sandbox', status:'draft', agreement_ready:false,
  };
  let role = 'owner';
  window.RVA_ENV = {backofficeEnrollmentEnabled:true};
  window.RA_PORTAL = {
    currentStaffRole:() => role, hasPermission:() => true,
    authClient:{auth:{getSession:async () => ({data:{session:{access_token:'staff-fixture'}}})}},
  };
  const sends = [];
  window.fetch = async (url, options) => {
    if (url === '/api/payments/staff-invoice-list') return {ok:true, json:async () => [invoice]};
    assert.equal(url, '/api/payments/staff-invoice-send');
    assert.equal(options.headers.Authorization, 'Bearer staff-fixture');
    sends.push(JSON.parse(options.body));
    Object.assign(invoice, {status:'sent', mail_message_id:'resend-fixture', sent_at:sentAt});
    return {ok:true, json:async () => invoice};
  };
  window.eval(read('portal/portal-invoices.js'));
  const open = () => document.dispatchEvent(new window.CustomEvent('ra:contact-opened', {detail:{contact:{id:'contact-a'}}}));
  const card = document.getElementById('invoices-list');
  open();
  await tick();
  assert.equal(card.querySelector('button').disabled, true);
  card.querySelector('button').click();
  assert.deepEqual(sends, []);

  invoice.agreement_ready = true;
  role = 'coach';
  open();
  await tick();
  assert.equal(card.querySelector('button'), null);
  role = 'admin';
  document.dispatchEvent(new window.CustomEvent('ra:lifecycle-agreement-updated'));
  await tick();
  assert.equal(card.querySelector('button').disabled, false);
  card.querySelector('button').click();
  await tick();
  assert.deepEqual(sends, [{invoice_id:'invoice-a'}]);
  assert.match(card.textContent, /Sent · Awaiting payment/);
  assert.ok(card.textContent.includes('Resend message ID resend-fixture · ' + sentAt));
  assert.equal(card.querySelector('button'), null);

  Object.assign(invoice, {status:'paid', transaction_id:'123456789'});
  document.getElementById('invoice-refresh').click();
  await tick();
  assert.match(card.textContent, /Paid/);
  assert.match(card.textContent, /NMI test transaction ID 123456789/);
});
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
 const tables={agreement_templates:[{id:'mapped-contract',name:'Approved fixture contract',audience:'client',document_type:'client_contract',status:'published',version:'fixture'}],program_agreement_requirements:[{program_code:'holistic-foundations',agreement_template_id:'mapped-contract',plan_code:options.mappingPlan||'holistic_foundations_3_month',billing_choice:options.mappingPlan==='holistic_foundations_annual_established'?'one_time':'monthly',currency:'CAD',active:true,required:true}],program_catalog:[{program_code:'holistic-foundations',name:'Holistic Foundations'}],admin_client_agreements:options.agreements||[]};
 const defaultState={enrollment_created:true,program_code:'holistic-foundations',program_name:'Holistic Foundations',plan_code:'holistic_foundations_3_month',currency:'CAD',amount_cents:8900,billing_choice:'monthly',billing_cadence:'monthly',commitment_months:3,minimum_contract_amount_cents:26700,agreement_publication_status:'released'};
 const db={from:table=>{const query={};for(const name of ['select','eq','order','limit'])query[name]=()=>query;query.then=(resolve,reject)=>Promise.resolve({data:tables[table]||[],error:null}).then(resolve,reject);return query;},rpc:async(name,args)=>{calls.push([name,args]);if(name==='production_client_enrollment_state'){if(pending.length)return await pending.shift();return {data:{...defaultState,...options.state},error:null};}return {data:'agreement-a',error:null};},functions:{invoke:async(name,args)=>{calls.push([name,args]);return {data:{ok:true},error:null};}}};
 if(options.preview){
  w.RVA_ENV={backofficeEnrollmentEnabled:true};
  db.auth={getSession:async()=>({data:{session:{access_token:'staff-fixture',user:{id:actor}}}})};
  w.fetch=async(url,request)=>{
   calls.push([url,request]);
   const data=options.previewResponses?.shift()||{ok:true,provider_accepted:true};
   return {ok:data.ok===true,json:async()=>data};
  };
  w.alert=message=>calls.push(['alert',message]);
 }
 w.RA_PORTAL={authClient:db,currentUserId:()=>actor,hasPermission:()=>true,currentStaffRole:()=> 'owner',personName:c=>c.name||'Local Client',staffDirectory:()=>[],showStatus:(n,s)=>{n.textContent=s;},titleCase:s=>s,formatDate:()=>'',loadDashboard:async()=>{}};
 w.eval(read('portal/portal-agreements.js'));w.document.dispatchEvent(new w.CustomEvent('ra:permissions-loaded'));await tick();
 const open=id=>w.document.dispatchEvent(new w.CustomEvent('ra:contact-opened',{detail:{contactId:id,contact:{id,name:'Client '+id}}}));
 return {w,calls,pending,open,setActor:v=>{actor=v;w.document.dispatchEvent(new w.CustomEvent('ra:staff-access-reset'));},close:()=>dom.window.close()};
}
test('current agreement module selects only mapped contracts, captures enrollment and dispatches one exact agreement',async()=>{
 const f=await staffAgreement();try{f.open('a');await tick();f.w.document.getElementById('client-agreement-assign').click();await tick();const select=f.w.document.getElementById('client-agreement-template-select');assert.equal(select.options.length,2);select.value='mapped-contract';select.dispatchEvent(new f.w.Event('change'));await tick();assert.equal(f.w.document.getElementById('contract-client-name').value,'Client a');assert.equal(f.w.document.getElementById('contract-monthly-fee').value,'89.00');assert.match(f.w.document.getElementById('contract-appendix-a').value,/Holistic Foundations/);assert.equal(f.w.document.getElementById('contract-program-name').value,'Holistic Foundations');const form=f.w.document.getElementById('client-agreement-assign-form');form.dispatchEvent(new f.w.Event('submit',{cancelable:true}));form.dispatchEvent(new f.w.Event('submit',{cancelable:true}));await tick();assert.equal(f.calls.filter(c=>c[0]==='prepare_client_contract').length,1);assert.equal(f.calls.find(c=>c[0]==='prepare_client_contract')[1].p_contact_id,'a');assert.equal(f.calls.find(c=>c[0]==='client-lifecycle-delivery')[1].body.client_agreement_id,'agreement-a');}finally{f.close();}
});
test('the backoffice preview sends the prepared agreement through the preview route',async()=>{
 const f=await staffAgreement({preview:true,previewResponses:[{error:'agreement_delivery_pending'}]});
 try{
  f.open('a');
  await tick();
  f.w.document.getElementById('client-agreement-assign').click();
  await tick();
  const select=f.w.document.getElementById('client-agreement-template-select');
  select.value='mapped-contract';
  select.dispatchEvent(new f.w.Event('change'));
  await tick();
  const form=f.w.document.getElementById('client-agreement-assign-form');
  form.dispatchEvent(new f.w.Event('submit',{cancelable:true}));
  await tick();
  assert.match(f.w.document.getElementById('client-agreement-assign-status').textContent,/pending confirmation/);
  assert.equal(select.disabled,true);
  assert.equal(form.querySelector('[type="submit"]').textContent,'Retry Email');
  form.dispatchEvent(new f.w.Event('submit',{cancelable:true}));
  await tick();
  assert.equal(f.calls.some(([name])=>name==='client-lifecycle-delivery'),false);
  assert.equal(f.calls.filter(([name])=>name==='prepare_client_contract').length,1);
  const writes=f.calls.filter(([name])=>name==='/api/backoffice/agreements/deliver');
  assert.equal(writes.length,2);
  const [,request]=writes[0];
  assert.equal(request.method,'POST');
  assert.equal(request.headers.Authorization,'Bearer staff-fixture');
  assert.deepEqual(JSON.parse(request.body),{client_agreement_id:'agreement-a'});
  assert.equal(writes[1][1].body,request.body);
  assert.match(f.w.document.getElementById('client-agreement-assign-status').textContent,/Agreement prepared/);
 }finally{f.close();}
});
test('preview Resend retries an in-progress agreement and reissues only after a confirmed previous dispatch',async()=>{
 const agreement={id:'agreement-a',contact_id:'a',agreement_template_id:'mapped-contract',status:'sent'};
 const f=await staffAgreement({preview:true,agreements:[agreement],previewResponses:[
  {error:'agreement_delivery_in_progress'},{ok:true,provider_accepted:true,previously_accepted:true},
 ]});
 try{
  f.open('a');
  await tick();
  const resend=()=>f.w.document.querySelector('#client-agreements-list button').click();
  resend();
  await tick();
  assert.equal(f.calls.filter(([name])=>name==='prepare_client_contract').length,0);
  assert.match(f.calls.find(([name])=>name==='alert')[1],/pending confirmation/);
  resend();
  await tick();
  const actions=f.calls.filter(([name])=>['prepare_client_contract','/api/backoffice/agreements/deliver'].includes(name));
  assert.deepEqual(actions.map(([name])=>name),[
   '/api/backoffice/agreements/deliver','/api/backoffice/agreements/deliver',
   'prepare_client_contract','/api/backoffice/agreements/deliver',
  ]);
 }finally{f.close();}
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
