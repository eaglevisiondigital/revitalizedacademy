const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM,VirtualConsole}=require('jsdom');
const {resolve:resolveEnvironment}=require('../js/environment.js');

const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const html=read('portal/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
const modules=[
  'portal/portal-permissions.js',
  'portal/portal-staff-onboarding.js',
  'portal/portal-refuel.js',
  'portal/portal-community.js',
  'portal/portal-executive.js'
];
const guardedTables=[
  'my_staff_permissions_view','my_staff_agreements',
  'admin_refuel_pipeline','refuel_offers','admin_refuel_metrics',
  'admin_community_spaces','admin_community_feed','admin_community_metrics',
  'admin_platform_health_metrics','admin_conversion_funnel','admin_program_performance'
];
const wait=(ms=60)=>new Promise(resolve=>setTimeout(resolve,ms));
const session=user=>user?{access_token:'fixture-'+user,user:{id:user,user_metadata:{}}}:null;
const contactId='11111111-2222-4333-8444-555555555555';

function harness(t,{user='owner-a',staffStatus='active',delayModules=false,contactLink=false}={}){
  const messages=[];
  const virtualConsole=new VirtualConsole();
  for(const level of ['error','warn'])virtualConsole.on(level,(...args)=>messages.push(level+': '+args.map(String).join(' ')));
  virtualConsole.on('jsdomError',error=>{if(!/navigation/i.test(error.message))messages.push('jsdom: '+error.message);});
  const url=new URL('https://revitalizedacademy.com/portal/#dashboard');
  if(contactLink)url.searchParams.set('contact',contactId);
  const dom=new JSDOM(html,{url:url.href,runScripts:'outside-only',virtualConsole});
  const w=dom.window;
  const calls=new Map(),deferred=[];
  const pendingModules=new Set(guardedTables);
  let markModulesReady;
  const modulesReady=new Promise(resolve=>{markModulesReady=resolve;});
  let activeUser=user;
  const authListeners=new Set();
  const notify=event=>{for(const listener of authListeners)listener(event,session(activeUser));};
  const data={
    staff_directory:[{user_id:user,display_name:'Fixture Owner',role:'owner',contact_scope:'all'}],
    admin_dashboard_metrics:{},admin_followup_queue:[],admin_due_tasks:[],admin_contact_overview:[],
    admin_refuel_metrics:{},admin_community_metrics:{},admin_platform_health_metrics:{}
  };
  const resultFor=table=>({data:data[table]??[],error:null});
  const query=table=>{
    calls.set(table,(calls.get(table)||0)+1);
    const chain={};
    for(const method of ['select','eq','in','order','limit','neq','maybeSingle','single','insert','update','delete','upsert'])chain[method]=()=>chain;
    chain.then=(resolve,reject)=>{
      if(pendingModules.delete(table)&&!pendingModules.size)markModulesReady();
      if(delayModules&&(guardedTables.includes(table)||table==='contacts')){
        return new Promise(done=>deferred.push(()=>done({data:null,error:new Error('late signed-out response')}))).then(resolve,reject);
      }
      return Promise.resolve(resultFor(table)).then(resolve,reject);
    };
    return chain;
  };
  const client={
    from:query,
    rpc:async name=>name==='get_my_staff_access'
      ?{data:{status:staffStatus,display_name:'Fixture Owner',role:'owner',contact_scope:'all',onboarding_status:'complete'},error:null}
      :{data:null,error:null},
    functions:{invoke:async()=>({data:{ok:true},error:null})},
    auth:{
      getSession:async()=>({data:{session:session(activeUser)},error:null}),
      getUser:async()=>({data:{user:session(activeUser)?.user||null},error:null}),
      onAuthStateChange:callback=>{authListeners.add(callback);return {data:{subscription:{unsubscribe(){authListeners.delete(callback);}}}};},
      signInWithPassword:async()=>({data:{session:session(activeUser)},error:null}),
      signOut:async()=>{activeUser=null;notify('SIGNED_OUT');return {error:null};},
      stopAutoRefresh(){}
    }
  };
  w.RVA_ENV=resolveEnvironment({
    environment:'production',
    supabaseUrl:'https://voalfpxiyznnqfcqcymd.supabase.co',
    supabaseKey:'sb_publishable_fixture',
    appOrigin:w.location.origin,
    paymentMode:'existing'
  });
  w.supabase={createClient:()=>client};
  w.fetch=async url=>{
    assert.equal(url,'/api/health-hope-live/staff');
    return new Response(null,{status:403});
  };
  w.eval(read('portal/portal-dashboard-switcher.js'));
  w.eval(read('portal/portal.js'));
  for(const file of modules)w.eval(read(file));
  w.setTimeout(()=>notify('INITIAL_SESSION'),0);
  t.after(()=>dom.window.close());
  return {
    w,messages,calls,deferred,modulesReady,
    emit(event,nextUser){activeUser=nextUser;notify(event);},
    resolveDeferred(){for(const resolve of deferred.splice(0))resolve();}
  };
}

test('all five modules initialize only inside a valid authenticated staff epoch',{timeout:10000},async t=>{
  const h=harness(t);
  await h.modulesReady;
  for(const table of guardedTables)assert.ok((h.calls.get(table)||0)>0,table+' was not queried');
  assert.deepEqual(h.messages,[]);
});

test('signed-out and invalid-session bootstraps leave all five modules inert',async t=>{
  const signedOut=harness(t,{user:null,contactLink:true});
  const revoked=harness(t,{staffStatus:'inactive',contactLink:true});
  await wait(1200);
  for(const h of [signedOut,revoked]){
    for(const table of guardedTables)assert.equal(h.calls.get(table)||0,0,table+' queried without valid staff access');
    assert.equal(h.calls.get('contacts')||0,0);
    assert.equal(h.w.document.getElementById('contact-drawer').getAttribute('aria-hidden'),'true');
    assert.deepEqual(h.messages,[]);
  }
});

test('logout cancels stale module and linked contact responses',{timeout:10000},async t=>{
  const h=harness(t,{delayModules:true,contactLink:true});
  await h.modulesReady;
  assert.ok(h.deferred.length>=guardedTables.length);
  assert.equal(h.calls.get('contacts'),1);
  assert.equal(h.w.document.getElementById('contact-drawer').getAttribute('aria-hidden'),'false');
  h.w.document.getElementById('logout-button').click();
  await wait(20);
  h.resolveDeferred();
  await wait(80);
  assert.equal(h.w.document.getElementById('portal-view'),null);
  assert.equal(h.w.document.getElementById('contact-drawer'),null);
  assert.doesNotMatch(h.w.document.body.textContent,/late signed-out response/i);
  assert.deepEqual(h.messages,[]);
});

test('account transition tears down the old module epoch and a fresh account initializes cleanly',{timeout:10000},async t=>{
  const oldAccount=harness(t,{delayModules:true});
  await oldAccount.modulesReady;
  assert.equal(oldAccount.w.RA_PORTAL.currentUserId(),'owner-a');
  oldAccount.emit('SIGNED_IN','owner-b');
  oldAccount.resolveDeferred();
  await wait(80);
  assert.equal(oldAccount.w.document.getElementById('portal-view'),null);
  assert.deepEqual(oldAccount.messages,[]);

  const newAccount=harness(t,{user:'owner-b'});
  await newAccount.modulesReady;
  assert.equal(newAccount.w.RA_PORTAL.currentUserId(),'owner-b');
  for(const table of guardedTables)assert.ok((newAccount.calls.get(table)||0)>0,table+' did not reinitialize');
  assert.deepEqual(newAccount.messages,[]);
});

test('cache versions publish the guarded core and all five repaired modules',()=>{
  const source=read('portal/index.html');
  for(const file of ['portal.js','portal-mfa.js','portal-account.js']){
    const version=createHash('sha256').update(read('portal/'+file)).digest('hex').slice(0,16);
    assert.ok(source.includes(`src="${file}?v=${version}"`),file+' must load with its current content hash');
  }
  for(const expected of [
    /portal-executive\.js\?v=167/,
    /portal-community\.js\?v=wins-2["']/,
    /portal-refuel\.js\?v=167/,
    /portal-permissions\.js\?v=content-library-136["']/,
    /portal-staff-onboarding\.js\?v=advocate-onboarding-20261202-146["']/
  ])assert.match(source,expected);
});
