const test=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM}=require('jsdom');
const {resolve:resolveEnvironment}=require('../js/environment.js');

const previewOrigin='https://deploy-preview-276--revitalizedacademy.netlify.app';
const previewEnvironment=resolveEnvironment({
  environment:'staging',
  supabaseUrl:'https://abcdefghijklmnopqrst.supabase.co',
  supabaseKey:'sb_publishable_fixture',
  appOrigin:previewOrigin,
  paymentMode:'synthetic'
});

const root=process.env.RVA_STAFF_ASSET_ROOT||path.resolve(__dirname,'..');
const html=fs.readFileSync(path.join(root,'portal/index.html'),'utf8');
const source=fs.readFileSync(path.join(root,'portal/portal-staff-access.js'),'utf8');
const core=fs.readFileSync(path.join(root,'portal/portal.js'),'utf8');
const reset=fs.readFileSync(path.join(root,'portal/password-reset.html'),'utf8');
const resetFunction=fs.readFileSync(path.join(root,'supabase/functions/staff-password-reset/index.ts'),'utf8');
const staffHandler=fs.existsSync(path.join(root,'supabase/functions/staff-management/handler.ts'))
  ?fs.readFileSync(path.join(root,'supabase/functions/staff-management/handler.ts'),'utf8')
  :'';

test('pending staff email recovery is exposed through the current staff manager',()=>{
  assert.match(html,/id="staff-edit-email"[^>]*type="email"/);
  assert.match(html,/id="staff-reconcile-email"/);
  assert.match(html,/portal-staff-access\.js\?v=183/);
  assert.match(source,/action:"reconcile_pending_email"/);
  assert.match(source,/user_id:activeStaff\.user_id/);
  assert.match(source,/Enter a reason before changing a staff email/);
  assert.match(source,/Email updated and a fresh secure setup message was sent/);
});

test('staff invitation landing provides a guided password-setup recovery path',()=>{
  assert.match(html,/id="staff-setup-card"/);
  assert.match(html,/Finish setting up your staff account/);
  assert.match(html,/Email My Password Setup Link/);
  const version=createHash('sha256').update(core).digest('hex').slice(0,16);
  assert.ok(html.includes(`src="portal.js?v=${version}"`));
  assert.match(core,/initialQuery\.get\("setup"\) === "staff"/);
  assert.match(core,/functions\.invoke\("staff-password-reset"/);
  assert.match(core,/if \(isolated\) \{\s+await requestStaffPasswordEmail\(email, loginStatus\);\s+return;/);
  assert.match(core,/auth\.resetPasswordForEmail\(email, \{\s*redirectTo: binding\.recoveryRedirect\s*\}/);
  if(staffHandler){
    assert.match(staffHandler,/staffRedirect\+"\?setup=staff"/);
    assert.match(staffHandler,/emailRedirectTo:staffSetupRedirect/);
  }
});

test('dedicated reset exchanges a scrubbed recovery token in memory and closes the staff invitation',async t=>{
  for(const completed of [true,false]){
    const recoveryUrl=previewEnvironment.recoveryRedirect;
    const dom=new JSDOM(reset,{runScripts:'outside-only',url:recoveryUrl+'?token_hash=fixture-token'});
    t.after(()=>dom.window.close());
    const w=dom.window;
    const doc=w.document;
    const user={id:'fixture-staff',user_metadata:{staff_invite:true,display_name:'Fixture Staff'}};
    const session={user};
    const calls=[];
    let authOptions;
    w.RVA_ENV=previewEnvironment;
    w.supabase={createClient(_url,_key,options){
      authOptions=options.auth;
      return {
        auth:{
          async verifyOtp(input){
            calls.push(['verifyOtp',{...input},w.location.href]);
            return {data:{session},error:null};
          },
          getSession:async()=>({data:{session},error:null}),
          getUser:async()=>({data:{user},error:null}),
          mfa:{getAuthenticatorAssuranceLevel:async()=>({data:{currentLevel:'aal1'},error:null})},
          async updateUser(input){
            calls.push(['updateUser',input.password,{...input.data}]);
            return {data:{user},error:null};
          },
          async signOut(input){calls.push(['signOut',input.scope]);}
        },
        async rpc(name){
          calls.push(['rpc',name]);
          return {data:completed,error:null};
        }
      };
    }};

    assert.equal(doc.querySelector('meta[name="referrer"]').content,'no-referrer');
    w.eval([...doc.scripts].find(script=>!script.src).textContent);
    await new Promise(setImmediate);
    assert.equal(authOptions.persistSession,false);
    assert.equal(authOptions.autoRefreshToken,false);
    assert.equal(authOptions.detectSessionInUrl,false);
    assert.deepEqual(calls,[['verifyOtp',{token_hash:'fixture-token',type:'recovery'},recoveryUrl]]);
    assert(!doc.getElementById('password-panel').classList.contains('hidden'));

    doc.getElementById('new-password').value='fixture-password';
    doc.getElementById('confirm-password').value='fixture-password';
    doc.getElementById('reset-form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
    await new Promise(setImmediate);
    assert.deepEqual(calls.slice(1),[
      ['updateUser','fixture-password',{staff_invite:false,staff_invite_completed:true,display_name:'Fixture Staff'}],
      ['rpc','complete_my_staff_invitation'],
      ['signOut','local']
    ]);
    assert(!doc.getElementById('success-panel').classList.contains('hidden'));
    const status=doc.getElementById('success-status');
    assert.equal(status.hidden,completed);
    if(!completed)assert.match(status.textContent,/staff setup could not be finalized/);
  }
});

test('staff reset email sends a branded one-time token that the password page exchanges',()=>{
  assert.match(resetFunction,/actionUrl\.pathname!=="\/auth\/v1\/verify"/);
  assert.match(resetFunction,/actionUrl\.searchParams\.get\("type"\)!=="recovery"/);
  assert.match(resetFunction,/recoveryRedirect\+"\?token_hash="\+encodeURIComponent/);
  assert.match(resetFunction,/href="'\+safeHtmlLanding\+'/);
  assert.doesNotMatch(resetFunction,/href="'\+actionUrl\.href\+'/);
});

test('isolated preview sign-in does not loop on stale invitation metadata',()=>{
  const resolve=core.match(/async function resolveStaff\(session\)[\s\S]*?\n  async function loadDashboard/)?.[0]||'';
  assert.doesNotMatch(resolve,/invitedUser/);
  assert.match(resolve,/staffSetupRequested/);
  assert.match(html,/We could not match this account to staff access/);
  assert.match(html,/id="pending-password" class="secondary-button hidden"/);
  assert.match(core,/el\("pending-password"\)\.classList\.toggle\("hidden", isolated\)/);
});

test('setup callback without a browser session shows the guided recovery form and uses the branded reset function',async(t)=>{
  const documentHtml=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,'');
  const setupUrl=previewEnvironment.staffRedirect+'?setup=staff&contact=11111111-2222-4333-8444-555555555555';
  const dom=new JSDOM(documentHtml,{runScripts:'outside-only',url:setupUrl});
  t.after(()=>dom.window.close());
  const w=dom.window,calls=[],tables=[];
  const client={
    auth:{
      getSession:async()=>({data:{session:null},error:null}),
      onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),
      stopAutoRefresh(){}
    },
    functions:{invoke:async(name,options)=>{calls.push({name,options});return{data:{message:'Check your inbox.'},error:null};}},
    rpc:async()=>({data:[]}),
    from(table){
      tables.push(table);
      return {select(){return this;},order(){return this;},limit(){return Promise.resolve({data:[]});}};
    }
  };
  w.RVA_ENV=previewEnvironment;
  w.supabase={createClient:()=>client};
  w.eval(core);
  await new Promise(resolve=>setTimeout(resolve,400));
  assert(!w.document.getElementById('staff-setup-card').classList.contains('hidden'));
  assert(w.document.getElementById('login-form').classList.contains('hidden'));
  w.document.getElementById('staff-setup-email').value='coach@example.invalid';
  w.document.getElementById('staff-setup-form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(calls.length,1);
  assert.equal(calls[0].name,'staff-password-reset');
  assert.equal(calls[0].options.body.email,'coach@example.invalid');
  assert.match(w.document.getElementById('staff-setup-status').textContent,/Check your inbox/);

  w.document.getElementById('staff-setup-back').click();
  w.document.getElementById('login-email').value='coach@example.invalid';
  w.document.getElementById('forgot-password').click();
  await new Promise(setImmediate);
  assert.equal(calls.length,2);
  assert.equal(calls[1].name,'staff-password-reset');
  assert.equal(calls[1].options.body.email,'coach@example.invalid');
  assert(!tables.includes('contacts'));
  assert.equal(w.document.getElementById('contact-drawer').getAttribute('aria-hidden'),'true');
});

test('the staff email recovery does not create a second invite in the browser',()=>{
  const fn=source.match(/async function reconcilePendingEmail\(\)\{[\s\S]*?\n  \}/)?.[0]||'';
  assert.match(fn,/reconcile_pending_email/);
  assert.doesNotMatch(fn,/action:"invite"/);
  assert.doesNotMatch(fn,/from\("staff_invitations"\)/);
});

test('Invite Staff blocks duplicates before submit and discards stale preflight replies',async t=>{
  const dom=new JSDOM(html,{runScripts:'outside-only',url:previewOrigin+'/portal/'});
  t.after(()=>dom.window.close());
  const w=dom.window,doc=w.document,calls=[];
  const el=id=>doc.getElementById('staff-invite-'+id);
  const submit=el('form').querySelector('button[type="submit"]');
  let resolveOldCheck;
  const client={
    from(table){
      const data=table==='my_staff_permissions_view'
        ?['staff.view','staff.manage','referrals.manage'].map(permission_key=>({permission_key,allowed:true})):[];
      return {data,select(){return this;},order(){return this;},limit(){return this;}};
    },
    functions:{async invoke(name,{body}){
      calls.push({name,...body});
      if(body.action==='invite'){
        return {error:{context:new Response(JSON.stringify({error:'A staff invitation is already pending.'}),{status:409})}};
      }
      if(body.email==='test-old@example.invalid')return new Promise(resolve=>{resolveOldCheck=resolve;});
      const conflict=body.email==='test-new@example.invalid'?null:'This email already has a member account or record.';
      return {data:{ok:true,conflict}};
    }},
    async rpc(name){calls.push({name});return {data:true};}
  };
  w.RA_PORTAL={
    authClient:client,currentStaffRole:()=>'owner',captureStaffSession:()=>1,isStaffSessionCurrent:token=>token===1
  };
  w.RVA_PUBLIC_CONFIG={affiliateOfficeEnabled:true};
  w.eval(source);
  doc.dispatchEvent(new w.Event('ra:permissions-loaded'));
  await new Promise(setImmediate);
  el('button').click();
  el('name').value='TEST New';
  el('phone').value='555-0100';
  const input=async value=>{
    el('email').value=value;
    el('email').dispatchEvent(new w.Event('input'));
    assert.equal(submit.disabled,true);
    await new Promise(resolve=>setTimeout(resolve,340));
  };
  const forceSubmit=()=>el('form').dispatchEvent(new w.Event('submit',{cancelable:true}));
  await input('test-old@example.invalid');
  await input('  TEST-MEMBER@EXAMPLE.INVALID ');
  resolveOldCheck({data:{ok:true,conflict:null}});
  await new Promise(setImmediate);
  assert.match(el('status').textContent,/member account/);
  assert.equal(submit.disabled,true);
  forceSubmit();
  assert.deepEqual(calls.map(c=>[c.action,c.email]),[
    ['check_invite','test-old@example.invalid'],['check_invite','test-member@example.invalid']
  ]);

  await input('test-new@example.invalid');
  assert.equal(submit.disabled,false);
  assert.equal(el('status').textContent,'');
  el('role').value='admin';
  el('contact-scope').value='none';
  forceSubmit();
  await new Promise(resolve=>setTimeout(resolve,30));
  assert.match(el('status').textContent,/already pending/);
  assert.equal(submit.disabled,true);
  assert.equal(calls.at(-1).action,'invite');
  assert.equal(calls.at(-1).contact_scope,'none');
  assert.equal(calls.at(-1).role,'admin');
  assert.equal(calls.filter(c=>c.name==='set_staff_phone_by_email').length,0);

  await input('test-new@example.invalid');
  forceSubmit();
  await input('test-member@example.invalid');
  assert.equal(calls.at(-1).action,'check_invite');
  assert.equal(calls.at(-1).email,'test-member@example.invalid');
  assert.match(el('status').textContent,/member account/);
  assert.equal(submit.disabled,true);

  doc.querySelector('[data-staff-invite-close]').click();
  doc.getElementById('staff-advocate-invite-button').click();
  assert.equal(submit.disabled,false);
  assert.equal(submit.textContent,'Send Advocate Invitation');
  assert.equal(el('status').textContent,'');
  el('name').value='TEST Advocate';
  el('email').value='test-advocate@example.invalid';
  el('phone').value='555-0100';
  forceSubmit();
  await new Promise(setImmediate);
  assert.equal(calls.at(-1).name,'staff-advocate-onboarding');
  assert.equal('contact_scope' in calls.at(-1),false);
});
