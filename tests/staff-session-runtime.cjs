const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM,VirtualConsole}=require('jsdom');
const {resolve:resolveEnvironment}=require('../js/environment.js');

const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const html=read('portal/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
const source=read('portal/portal.js');
const wait=(ms=35)=>new Promise(resolve=>setTimeout(resolve,ms));
const makeSession=(user,token='fixture-token')=>user?{access_token:token,user:{id:user,user_metadata:{}}}:null;

function authHub(user='owner-a'){
  const clients=new Set();
  return {
    user,
    token:'fixture-token',
    signOutCalls:0,
    attach(client){clients.add(client);},
    detach(client){clients.delete(client);},
    emit(event,next=this.user,token=this.token){
      this.user=next;
      this.token=token;
      for(const client of clients){
        client.user=next;
        client.listener?.(event,makeSession(next,token));
      }
    },
    async signOut(){
      this.signOutCalls++;
      this.emit('SIGNED_OUT',null);
      return {error:null};
    }
  };
}

function harness(t,hub,options={}){
  const errors=[];
  const console=new VirtualConsole();
  console.on('jsdomError',error=>{if(!/navigation/i.test(error.message))errors.push(error.message);});
  const url='https://revitalizedacademy.com/portal/'+(options.search||'')+'#dashboard';
  const dom=new JSDOM(html,{url,runScripts:'outside-only',virtualConsole:console});
  const w=dom.window;
  let listener=null;
  let getSessionCalls=0;
  let staffAccessCalls=0;
  let clientOptions=null;
  let stopped=false;
  const contactReads=[];
  const state={user:hub.user,get listener(){return listener;}};
  hub.attach(state);

  const staff=options.staff||{status:'active',display_name:'Synthetic Owner',role:'owner',contact_scope:'all'};
  const rows={
    staff_directory:[{user_id:hub.user,display_name:staff.display_name,role:staff.role,contact_scope:staff.contact_scope}],
    admin_dashboard_metrics:{},
    admin_followup_queue:[],
    admin_due_tasks:[],
    admin_contact_overview:options.contacts||[],
    contacts:options.contact||null,
    my_staff_permissions_view:options.permissions||[]
  };
  const query=table=>{
    const chain={};
    for(const name of ['select','order','limit','single','maybeSingle'])chain[name]=()=>chain;
    chain.eq=(key,value)=>{
      if(table==='contacts'&&key==='id')contactReads.push(value);
      return chain;
    };
    chain.then=(resolve,reject)=>Promise.resolve({data:rows[table]??[],error:null}).then(resolve,reject);
    return chain;
  };
  const client={
    from:query,
    rpc:async name=>{
      if(name!=='get_my_staff_access')return {data:null,error:null};
      staffAccessCalls++;
      if(options.staffAccess)return options.staffAccess(staffAccessCalls);
      return {data:staff,error:null};
    },
    auth:{
      getSession:async()=>{
        getSessionCalls++;
        if(options.sessionError)return {data:{session:null},error:new Error('Synthetic expired session')};
        if(options.initialNull&&getSessionCalls===1)return {data:{session:null},error:null};
        return {data:{session:makeSession(state.user,hub.token)},error:null};
      },
      getUser:async()=>({data:{user:state.user?{id:state.user,user_metadata:{}}:null},error:null}),
      onAuthStateChange:callback=>{listener=callback;return {data:{subscription:{unsubscribe(){listener=null;}}}};},
      signInWithPassword:async()=>({data:{session:makeSession(state.user,hub.token)},error:null}),
      signOut:()=>hub.signOut(),
      stopAutoRefresh(){stopped=true;}
    }
  };

  w.RVA_ENV=resolveEnvironment({
    environment:'production',
    supabaseUrl:'https://voalfpxiyznnqfcqcymd.supabase.co',
    supabaseKey:'sb_publishable_fixture',
    appOrigin:w.location.origin,
    paymentMode:'existing'
  });
  w.supabase={createClient(_url,_key,config){clientOptions=config;return client;}};
  w.fetch=async(url,init)=>{
    assert.equal(new URL(url,w.location.href).pathname,'/api/health-hope-live/staff');
    assert.equal(init.method,'POST');
    assert.deepEqual(JSON.parse(init.body),{action:'overview',data:{query:''}});
    assert.equal(new Headers(init.headers).get('Authorization'),`Bearer ${hub.token}`);
    return options.healthHope?Response.json(options.healthHope):new Response(null,{status:403});
  };
  if(options.officeEnabled!==undefined)w.RVA_PUBLIC_CONFIG={affiliateOfficeEnabled:options.officeEnabled};
  w.eval(read('portal/portal-dashboard-switcher.js'));
  w.RVA_DASHBOARD_SWITCHER.checkAdvocate=async()=>options.officeEnabled===true&&Boolean(options.officeAccess);
  if (options.officeConnection) {
    w.fixtureOffice = {connectLiveAffiliateOffice: options.officeConnection};
    w.eval(source.replace('await import("/portal/affiliate-office/connected.mjs")', 'window.fixtureOffice'));
  } else {
    w.eval(source);
  }
  if(options.officeEnabled!==undefined)w.eval(read('portal/portal-permissions.js'));
  if(options.autoInitial!==false)w.setTimeout(()=>listener?.('INITIAL_SESSION',makeSession(state.user,hub.token)),0);
  t.after(()=>{hub.detach(state);dom.window.close();});
  return {
    w,dom,errors,contactReads,
    emit:(event,user=state.user,token=hub.token)=>{state.user=user;listener?.(event,makeSession(user,token));},
    getSessionCalls:()=>getSessionCalls,
    staffAccessCalls:()=>staffAccessCalls,
    clientOptions:()=>clientOptions,
    stopped:()=>stopped
  };
}

test('Health & Hope Live mounts the shared dashboard switcher in its staff header', t => {
  const dom = new JSDOM(read('portal/health-hope-live.html'), {
    url: 'https://revitalizedacademy.com/portal/health-hope-live',
  });
  t.after(() => dom.window.close());
  const { document, Node } = dom.window;
  const mount = document.querySelector('header #hhl-dashboard-switcher[data-dashboard-switcher]');
  assert.ok(mount?.hidden, 'keep the switcher hidden until session access is verified');
  assert.ok(document.querySelector('link[rel="stylesheet"][href="/portal/portal-dashboard-switcher.css"]'));
  const switcher = document.querySelector('script[defer][src="/portal/portal-dashboard-switcher.js"]');
  const page = document.querySelector('script[defer][src^="/portal/health-hope-live.js"]');
  assert.ok(switcher && page);
  assert.ok(switcher.compareDocumentPosition(page) & Node.DOCUMENT_POSITION_FOLLOWING);
  assert.ok(document.querySelector('header a[href="/health-hope-live"][aria-label="Public Event Page"]'));
});

test('staff auth client keeps persistent storage and automatic token refresh enabled',async t=>{
  const h=harness(t,authHub());
  await wait();
  assert.equal(h.clientOptions().auth.persistSession,true);
  assert.equal(h.clientOptions().auth.autoRefreshToken,true);
  assert.equal(h.clientOptions().auth.detectSessionInUrl,true);
});

test('plain portal checks independent Advocate access for inactive staff on first login', async t => {
  for (const [status, granted, shouldOpen] of [
    ['inactive', true, true], ['inactive', false, false], ['suspended', true, false],
  ]) {
    const hub = authHub('synthetic-advocate');
    let checks = 0;
    const {w} = harness(t, hub, {
      staff: {role: 'coach', status}, officeEnabled: true,
      officeConnection: () => {
        checks++;
        return {ready: granted ? Promise.resolve() : Promise.reject(Error('Office access denied')), dispose() {}};
      },
    });
    await wait();
    const visible = id => {
      const element = w.document.getElementById(id);
      return !!element && !element.classList.contains('hidden');
    };
    assert.equal(checks > 0, status === 'inactive');
    assert.equal(visible('advocate-workspace'), shouldOpen);
    assert.equal(visible('portal-view'), false);
    assert.equal(hub.signOutCalls > 0, !shouldOpen);
  }
});

test('temporary empty startup session remains neutral until INITIAL_SESSION restores staff',async t=>{
  const h=harness(t,authHub(),{initialNull:true,autoInitial:false});
  await wait();
  assert(!h.w.document.getElementById('session-restore-card').classList.contains('hidden'));
  assert(h.w.document.getElementById('login-card').classList.contains('hidden'));
  h.emit('INITIAL_SESSION','owner-a');
  await wait();
  assert(!h.w.document.getElementById('portal-view').classList.contains('hidden'));
  assert.equal(h.w.RA_PORTAL.currentUserId(),'owner-a');
  assert.equal(h.staffAccessCalls(),1);
  assert.deepEqual(h.errors,[]);
});

test('normal refresh, hard-refresh bootstrap and a second tab restore one staff identity',async t=>{
  const hub=authHub();
  const first=harness(t,hub);
  const refreshed=harness(t,hub,{initialNull:true});
  const secondTab=harness(t,hub);
  await wait(80);
  for(const h of [first,refreshed,secondTab]){
    assert.equal(h.w.RA_PORTAL.currentUserId(),'owner-a');
    assert(!h.w.document.getElementById('portal-view').classList.contains('hidden'));
  }
  assert.equal(hub.signOutCalls,0);
});

test('duplicate restore events do not issue duplicate staff bootstrap requests',async t=>{
  const h=harness(t,authHub());
  await wait();
  h.emit('INITIAL_SESSION','owner-a');
  h.emit('SIGNED_IN','owner-a');
  await wait();
  assert.equal(h.staffAccessCalls(),1);
});

test('contact deep link opens the existing drawer once after staff access is restored',async t=>{
  const id='11111111-2222-4333-8444-555555555555';
  const staff={status:'active',display_name:'Synthetic Owner',role:'owner',contact_scope:'all',onboarding_status:'complete'};
  const contact={id,first_name:'Synthetic',last_name:'Guest',email:'guest@example.invalid',follow_up_status:'needs_follow_up'};
  const h=harness(t,authHub(),{staff,contact,search:'?contact='+id,initialNull:true,autoInitial:false});
  const {document}=h.w;
  await wait();
  assert.deepEqual(h.contactReads,[]);
  h.emit('INITIAL_SESSION','owner-a');
  await wait();
  assert.deepEqual(h.contactReads,[id]);
  assert.equal(document.getElementById('contact-drawer').getAttribute('aria-hidden'),'false');
  assert.equal(document.getElementById('contact-title').textContent,'Synthetic Guest');
  assert.match(document.getElementById('contact-email-action').href,/^mailto:guest%40example\.invalid/);
  assert.equal(document.getElementById('contact-followup-status').value,'needs_follow_up');
  assert.equal(h.w.location.search,'');
  assert.equal(h.w.location.hash,'#dashboard');

  document.getElementById('contact-close').click();
  h.emit('TOKEN_REFRESHED','owner-a','refreshed-token');
  await wait();
  assert.deepEqual(h.contactReads,[id]);
  assert.equal(document.getElementById('contact-drawer').getAttribute('aria-hidden'),'true');
  assert.deepEqual(h.errors,[]);
});

test('contact deep links respect staff onboarding and exact contact IDs',async t=>{
  const id='11111111-2222-4333-8444-555555555555';
  const staff={status:'active',display_name:'Synthetic Coach',role:'coach',contact_scope:'assigned',onboarding_status:'pending'};
  const pending=harness(t,authHub(),{staff,search:'?contact='+id});
  const malformed=harness(t,authHub(),{staff:{...staff,onboarding_status:'complete'},search:'?contact='+id+'%0A'});
  await wait();
  for(const h of [pending,malformed]){
    assert.deepEqual(h.contactReads,[]);
    assert.equal(h.w.document.getElementById('contact-drawer').getAttribute('aria-hidden'),'true');
  }
});

const paths={account:'/portal/',advocate:'/portal/?workspace=affiliate','health-hope-live':'/portal/health-hope-live'};
function assertDashboards(h,operationsLabel,expected){
  const switcher=h.w.document.querySelector('#portal-view [data-dashboard-switcher]');
  assert.equal(switcher.querySelector('summary').textContent.trim(),operationsLabel);
  const entries=[...switcher.querySelectorAll('a[data-dashboard]')].filter(link=>!link.closest('[hidden],.hidden'));
  const homeEntries=[...h.w.document.querySelectorAll('#portal-workspace-entries a[data-dashboard]')];
  assert.deepEqual(entries.map(link=>link.dataset.dashboard),expected);
  assert.deepEqual(homeEntries.map(link=>link.dataset.dashboard),expected);
  assert.equal(switcher.querySelector('[aria-current="page"]').dataset.dashboard,'account');
  for(const link of [...entries,...homeEntries]){
    assert.equal(link.getAttribute('href'),paths[link.dataset.dashboard]);
    assert(link.classList.contains('workspace-entry-button'));
  }
}

test('staff dashboard options follow the current account grants and route checks',async t=>{
  const owner=authHub();
  const coach={status:'active',display_name:'Synthetic Staff',role:'coach',contact_scope:'assigned',onboarding_status:'complete'};
  const grants=[{permission_key:'referrals.manage',allowed:true}];
  const ownerOptions={officeEnabled:true,officeAccess:true,healthHope:{sessions:[]},permissions:grants};
  const allowedOwner=harness(t,owner,ownerOptions);
  const allowedCoach=harness(t,authHub('coach'),{officeEnabled:true,staff:coach,permissions:[...grants]});
  const advocate=harness(t,authHub('advocate'),{officeEnabled:true,officeAccess:true,staff:coach,permissions:[...grants]});
  const missingGrant=harness(t,authHub('other-coach'),{officeEnabled:true,officeAccess:true,staff:coach,permissions:[{permission_key:'referrals.manage',allowed:false}]});
  const flagOff=harness(t,authHub('flag-off'),{officeEnabled:false,officeAccess:true,staff:coach,permissions:[...grants]});
  const pendingAgreement=harness(t,authHub('pending-coach'),{officeEnabled:true,officeAccess:true,staff:{...coach,onboarding_status:'pending'},permissions:[...grants]});
  await wait();
  assertDashboards(allowedOwner,'Owner',['account','health-hope-live','advocate']);
  assertDashboards(advocate,'Staff',['account','advocate']);
  for(const h of [allowedCoach,missingGrant,flagOff,pendingAgreement])assertDashboards(h,'Staff',['account']);
  grants[0].allowed=false;
  owner.emit('TOKEN_REFRESHED','owner-a','fresh-owner-token');
  await wait();
  assertDashboards(allowedOwner,'Owner',['account','health-hope-live']);

  ownerOptions.healthHope={};
  owner.emit('TOKEN_REFRESHED','owner-a','next-owner-token');
  await wait();
  assertDashboards(allowedOwner,'Owner',['account']);
});

test('token refresh preserves visible workspace while reauthorizing, then fails closed if revoked',async t=>{
  let resolveRefresh;
  let revoked=false;
  const h=harness(t,authHub(),{staffAccess:call=>{
    if(call===2)return new Promise(resolve=>{resolveRefresh=resolve;});
    return {data:{status:revoked?'inactive':'active',display_name:'Scoped Coach',role:'coach',contact_scope:'assigned'},error:null};
  }});
  await wait();
  const secret=h.w.document.createElement('p');secret.textContent='PRIVATE ASSIGNED CLIENT';h.w.document.body.append(secret);
  h.emit('TOKEN_REFRESHED','owner-a','refreshed-token');
  await wait(10);
  assert(!h.w.document.getElementById('portal-view').classList.contains('hidden'));
  assert(h.w.document.body.textContent.includes('PRIVATE ASSIGNED CLIENT'));
  resolveRefresh({data:{status:'active',display_name:'Scoped Coach',role:'coach',contact_scope:'assigned'},error:null});
  await wait();
  revoked=true;
  h.emit('TOKEN_REFRESHED','owner-a','revoked-token');
  await wait();
  assert.equal(h.w.document.getElementById('portal-view'),null);
  assert.match(h.w.document.body.textContent,/securing your account change/i);
  assert(!h.w.document.body.textContent.includes('PRIVATE ASSIGNED CLIENT'));
});

test('logout clears private state across tabs and remains logged out after a new bootstrap',async t=>{
  const hub=authHub();
  const first=harness(t,hub),second=harness(t,hub);
  await wait();
  first.w.document.body.append(Object.assign(first.w.document.createElement('p'),{textContent:'PRIVATE OWNER'}));
  second.w.document.body.append(Object.assign(second.w.document.createElement('p'),{textContent:'PRIVATE OWNER'}));
  first.w.document.getElementById('logout-button').click();
  await wait();
  assert.equal(hub.signOutCalls,1);
  assert(!first.w.document.body.textContent.includes('PRIVATE OWNER'));
  assert(!second.w.document.body.textContent.includes('PRIVATE OWNER'));
  const afterRefresh=harness(t,hub);
  await wait();
  assert(!afterRefresh.w.document.getElementById('login-card').classList.contains('hidden'));
  assert(afterRefresh.w.document.getElementById('portal-view').classList.contains('hidden'));
  assert.equal(afterRefresh.w.document.querySelector('[data-dashboard-switcher]').closest('.hidden').id,'portal-view');
  assert.equal(afterRefresh.w.document.querySelector('#portal-workspace-entries a'),null);
  assert.equal(afterRefresh.w.document.querySelector('#logout-button').closest('.hidden').id,'portal-view');
});

test('different-account event destroys the prior staff document before resolving the new account',async t=>{
  const h=harness(t,authHub());
  await wait();
  h.w.document.body.append(Object.assign(h.w.document.createElement('p'),{textContent:'PRIVATE OWNER A'}));
  h.emit('SIGNED_IN','owner-b','owner-b-token');
  assert(!h.w.document.body.textContent.includes('PRIVATE OWNER A'));
  assert.equal(h.w.document.getElementById('portal-view'),null);
  assert(h.stopped());
});

test('Portal Auth and MFA share the validated preview project and only use legacy bindings on production hosts',async t=>{
  const productionOrigin='https://revitalizedacademy.com';
  const productionProject='https://voalfpxiyznnqfcqcymd.supabase.co';
  const previewOrigin='https://deploy-preview-257--revitalizedacademy.netlify.app';
  const previewProject='https://ferlxtisjxdvkjkgkqiy.supabase.co';
  const previewConfig={
    environment:'staging',supabaseUrl:previewProject,supabaseKey:'sb_publishable_fixture',
    appOrigin:previewOrigin,paymentMode:'synthetic'
  };
  for(const [origin,publicConfig,project] of [
    [previewOrigin,undefined,null],
    [previewOrigin,{...previewConfig,supabaseUrl:productionProject},null],
    [productionOrigin,previewConfig,null],
    [previewOrigin,previewConfig,previewProject],
    [productionOrigin,undefined,productionProject]
  ]){
    const dom=new JSDOM(html,{url:origin+'/portal/',runScripts:'outside-only'});
    const w=dom.window;
    t.after(()=>w.close());
    const clients=[];
    w.supabase={createClient:url=>{
      clients.push(url);
      return {auth:{
        getSession:async()=>({data:{session:null},error:new Error('Signed out')}),
        onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})
      }};
    }};
    if(publicConfig){
      w.RVA_PUBLIC_CONFIG=publicConfig;
      const environmentScript=read('js/environment.js');
      if(project)w.eval(environmentScript);
      else assert.throws(()=>w.eval(environmentScript));
    }
    w.eval(read('portal/portal-mfa.js'));
    w.eval(source);
    assert.deepEqual(clients,project?[project]:[]);
    if(project){
      const now=Math.floor(Date.now()/1000);
      const claims={iss:project+'/auth/v1',aud:'authenticated',sub:'fixture',
        session_id:'11111111-1111-4111-8111-111111111111',exp:now+3600,aal:'aal1'};
      assert(w.RA_MFA.claimsOK(claims,'fixture',now));
      if(project===previewProject)assert.equal(w.RA_MFA.claimsOK({...claims,iss:productionProject+'/auth/v1'},'fixture',now),false);
    }else{
      assert.equal(w.RA_PORTAL,undefined);
      assert.equal(w.RA_MFA,undefined);
    }
  }
  await wait(0);
});
