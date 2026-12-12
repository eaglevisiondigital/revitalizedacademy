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
    my_staff_permissions_view:options.permissions||[],
    ...options.tables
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
    rpc:async (name,args)=>{
      if(name!=='get_my_staff_access')return options.rpc?.(name,args)??{data:null,error:null};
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
  w.eval(source);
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

test('Team saves Coach independently and both assignment selectors refresh in the Owner session',async t=>{
  const staff={user_id:'owner-a',role:'owner',status:'active',is_coach:false,
    display_name:'TEST Owner',onboarding_status:'complete',contact_scope:'all'};
  const primary={...staff,user_id:'coach-b',role:'coach',display_name:'TEST Coach'};
  const inactive={...primary,user_id:'coach-c',status:'inactive',display_name:'TEST Inactive'};
  const secondary={...staff,user_id:'support-d',role:'support',is_coach:true,display_name:'TEST Secondary'};
  const directory=[staff,primary,inactive,secondary];
  const calls=[];
  const membership={id:'membership',assigned_coach_id:'coach-b'};
  const h=harness(t,authHub(),{
    staff,
    contact:{id:'client',first_name:'TEST',last_name:'Client'},
    permissions:['staff.view','staff.manage'].map(permission_key=>({permission_key,allowed:true})),
    tables:{
      admin_staff_access_directory:directory,admin_staff_workload:[staff],
      staff_directory:directory.map(({user_id,display_name,role})=>({user_id,display_name,role})),
      staff_assignment_directory:[staff,primary,secondary],
      client_access:{membership_id:'membership'},client_memberships:membership,
      admin_coach_capacity:[{user_id:'support-d',accepts_new_clients:false,active_clients:2,scheduled_sessions_this_week:0}]
    },
    rpc(name,args){
      calls.push([name,{...args}]);
      if(name==='staff_set_primary_coach'){
        membership.assigned_coach_id=args.p_coach_user_id;
        return {error:null};
      }
      if(name!=='set_staff_coach')throw Error('Unexpected test call');
      staff.is_coach=args.p_is_coach;
      return {data:staff.is_coach,error:null};
    }
  });
  const {w}=h;
  const el=id=>w.document.getElementById(id);
  const summary=()=>Array.from(el('staff-access-summary').querySelectorAll('strong'),node=>node.textContent);
  w.RA_PORTAL.hasPermission=key=>key==='coaching.view';
  w.eval(read('portal/portal-staff-access.js'));
  w.eval(read('portal/portal-coaching.js'));
  await wait();
  assert.deepEqual(summary(),['3','1','2','0','0']);
  el('staff-access-list').querySelector('.staff-access-actions button:last-child').click();
  assert.equal(el('staff-edit-role').value,'owner');
  el('staff-edit-coach').value='true';
  el('staff-save-coach').click();
  assert.match(el('staff-account-status').textContent,/reason/);
  assert.deepEqual(calls,[]);
  el('staff-edit-reason').value='TEST independent role';
  el('staff-save-coach').click();
  await wait();
  assert.deepEqual(calls,[['set_staff_coach',{p_user_id:'owner-a',p_is_coach:true,p_reason:'TEST independent role'}]]);
  assert.equal(el('staff-account-status').textContent,'Coach status saved.');
  assert.deepEqual(summary(),['3','1','3','0','0']);
  assert.match(el('staff-access-list').textContent,/Owner · Coach · All People/);
  assert.match(el('team-workload-list').textContent,/Owner · Coach/);
  assert.equal(w.RA_PORTAL.currentStaffRole(),'owner');
  w.document.querySelector('button[data-staff-permissions-close]').click();
  await w.RA_PORTAL.openContact('client');
  await wait();
  el('client-manage-coaching').click();
  for(const id of ['contact-assigned-to','coaching-primary-coach','coaching-session-coach']){
    const options=Array.from(el(id).options);
    const owner=options.filter(option=>option.value==='owner-a');
    assert.equal(owner.length,1);
    assert.match(owner[0].textContent,/^TEST Owner · Coach/);
    assert.equal(owner[0].disabled,false);
    assert.equal(options.some(option=>option.value==='coach-c'),false);
    if(id!=='contact-assigned-to'){
      assert.equal(el(id).value,'coach-b');
      assert.equal(options.find(option=>option.value==='support-d').disabled,true);
    }
  }
  assert.equal(el('coaching-save-coach').disabled,true);
  w.RA_PORTAL.hasPermission=key=>['coaching.view','coaching.manage','crm.manage'].includes(key);
  w.document.dispatchEvent(new w.CustomEvent('ra:permissions-loaded'));
  el('coaching-primary-coach').value='owner-a';
  el('coaching-save-coach').click();
  await wait();
  assert.deepEqual(calls.at(-1),['staff_set_primary_coach',{
    p_membership_id:'membership',p_coach_user_id:'owner-a',p_expected_coach_user_id:'coach-b'
  }]);
  assert.equal(el('coaching-coach-status').textContent,'Primary coach saved.');
  assert.equal(el('coaching-primary-coach').value,'owner-a');
  assert.deepEqual(h.errors,[]);
});

test('Scheduling never reuses an unavailable primary coach or resets another contact’s session',async t=>{
  const owner={user_id:'owner-a',role:'owner',display_name:'TEST Owner',is_coach:true};
  const former={user_id:'former',role:'coach',display_name:'TEST Former'};
  const limited={user_id:'limited',role:'coach',display_name:'TEST Closed'};
  const {w,errors}=harness(t,authHub(),{
    tables:{
      staff_directory:[owner,former,limited],staff_assignment_directory:[owner,limited],
      client_access:{membership_id:'membership'},client_memberships:{id:'membership',assigned_coach_id:'former'},
      admin_coach_capacity:[{user_id:'limited',accepts_new_clients:false,active_clients:2,scheduled_sessions_this_week:0}]
    }
  });
  const {document}=w;
  const el=id=>document.getElementById(id);
  const calls=[];
  const client=w.RA_PORTAL.authClient;
  const from=client.from;
  client.from=table=>{
    const query=from(table);
    if(table==='coaching_sessions')query.insert=row=>new Promise(resolve=>calls.push({row,resolve}));
    return query;
  };
  w.RA_PORTAL.hasPermission=key=>['coaching.view','coaching.manage'].includes(key);
  w.eval(read('portal/portal-coaching.js'));
  const open=async id=>{
    document.dispatchEvent(new w.CustomEvent('ra:contact-opened',{detail:{contactId:id,contact:{id}}}));
    await wait();
    el('client-manage-coaching').click();
  };
  await wait();
  await open('client-a');
  const primary=el('coaching-primary-coach');
  const coach=el('coaching-session-coach');
  const submit=()=>el('coaching-session-form').dispatchEvent(new w.Event('submit',{cancelable:true}));
  assert.equal(primary.value,'former');
  assert.equal(primary.selectedOptions[0].disabled,true);
  assert.equal(coach.value,'');
  assert(!Array.from(coach.options).some(option=>option.value==='former'));
  el('coaching-session-start').value='2026-12-13T10:00';
  submit();
  coach.value='limited';
  submit();
  assert.equal(calls.length,0);
  assert.match(el('coaching-session-status').textContent,/Choose a coach/);
  coach.value='owner-a';
  submit();
  submit();
  assert.equal(calls.length,1);
  assert.equal(calls[0].row.coach_user_id,'owner-a');
  calls[0].resolve({error:null});
  await wait();
  assert.equal(el('coaching-session-start').value,'');
  assert.match(el('coaching-session-status').textContent,/session scheduled/);

  coach.value='owner-a';
  el('coaching-session-start').value='2026-12-14T11:00';
  submit();
  assert.equal(calls.length,2);
  await open('client-b');
  el('coaching-session-agenda').value='TEST Client B';
  calls[1].resolve({error:null});
  await wait();
  assert.equal(el('coaching-session-agenda').value,'TEST Client B');
  assert.equal(el('coaching-session-status').textContent,'');
  assert.deepEqual(errors,[]);
});
