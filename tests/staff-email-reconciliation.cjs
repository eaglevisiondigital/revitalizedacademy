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

for (const backoffice of [false, true]) test(`setup callback and forgot password use the ${backoffice ? 'back-office preview' : 'branded Edge'} recovery route`,async(t)=>{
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
  w.RVA_ENV={...previewEnvironment,backofficeEnrollmentEnabled:backoffice};
  w.fetch=async(url,options)=>{
    calls.push({name:url,options:{body:JSON.parse(options.body)}});
    assert.equal(options.method,'POST');
    assert.equal(options.credentials,'omit');
    assert.equal(options.redirect,'error');
    return {ok:true,json:async()=>({ok:true,message:'Check your inbox.'})};
  };
  w.supabase={createClient:()=>client};
  w.eval(core);
  await new Promise(resolve=>setTimeout(resolve,400));
  assert(!w.document.getElementById('staff-setup-card').classList.contains('hidden'));
  assert(w.document.getElementById('login-form').classList.contains('hidden'));
  w.document.getElementById('staff-setup-email').value='coach@example.invalid';
  w.document.getElementById('staff-setup-form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(calls.length,1);
  const route=backoffice?'/api/backoffice/staff-password-reset':'staff-password-reset';
  assert.equal(calls[0].name,route);
  assert.equal(calls[0].options.body.email,'coach@example.invalid');
  assert.match(w.document.getElementById('staff-setup-status').textContent,/Check your inbox/);

  w.document.getElementById('staff-setup-back').click();
  w.document.getElementById('login-email').value='coach@example.invalid';
  w.document.getElementById('forgot-password').click();
  await new Promise(setImmediate);
  assert.equal(calls.length,2);
  assert.equal(calls[1].name,route);
  assert.equal(calls[1].options.body.email,'coach@example.invalid');
  assert(!tables.includes('contacts'));
  assert.equal(w.document.getElementById('contact-drawer').getAttribute('aria-hidden'),'true');
});

test('the back-office recovery page requests a new preview link after an expired link',async t=>{
  const dom=new JSDOM(reset,{runScripts:'outside-only',url:previewEnvironment.recoveryRedirect+'#type=recovery&token_hash=expired-fixture'});
  t.after(()=>dom.window.close());
  const w=dom.window, calls=[];
  w.RVA_ENV={...previewEnvironment,backofficeEnrollmentEnabled:true};
  w.supabase={createClient:()=>({
    auth:{async verifyOtp(input){
      calls.push(['verify',input.type,input.token_hash,w.location.href]);
      return {error:new Error('expired')};
    }},
    functions:{invoke(){assert.fail('The back-office page must use its same-origin route');}}
  })};
  w.fetch=async(url,options)=>{
    calls.push(['request',url,options.method,options.credentials,JSON.parse(options.body).email]);
    return {ok:true};
  };
  w.eval([...w.document.scripts].find(script=>!script.src).textContent);
  await new Promise(setImmediate);
  assert(!w.document.getElementById('request-panel').classList.contains('hidden'));
  w.document.getElementById('recovery-email').value='owner@example.invalid';
  w.document.getElementById('request-form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
  await new Promise(setImmediate);
  assert.deepEqual(calls,[
    ['verify','recovery','expired-fixture',previewEnvironment.recoveryRedirect],
    ['request','/api/backoffice/staff-password-reset','POST','omit','owner@example.invalid']
  ]);
  assert.match(w.document.getElementById('request-status').textContent,/you’ll receive a password reset link/);
});

test('the staff email recovery does not create a second invite in the browser',()=>{
  const fn=source.match(/async function reconcilePendingEmail\(\)\{[\s\S]*?\n  \}/)?.[0]||'';
  assert.match(fn,/reconcile_pending_email/);
  assert.doesNotMatch(fn,/action:"invite"/);
  assert.doesNotMatch(fn,/from\("staff_invitations"\)/);
});
