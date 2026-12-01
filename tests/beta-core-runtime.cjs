const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('jsdom');
const {installBetaFixture}=require('./helpers/beta-core-fixture.cjs');
const root=process.env.RVA_BETA_ASSET_ROOT||'.';
const html=fs.readFileSync(root+'/portal/index.html','utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,'');
const tick=()=>new Promise(r=>setImmediate(r));
function harness(t,scripts){const dom=new JSDOM(html,{runScripts:'outside-only',url:'http://localhost/portal/'}),w=dom.window;w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};const f=installBetaFixture(w);for(const name of scripts)w.eval(fs.readFileSync(root+'/'+name,'utf8'));t.after(()=>w.close());return{...f,w,d:w.document,event:(name,detail)=>w.document.dispatchEvent(new w.CustomEvent(name,{detail}))};}
const composition='portal/portal-content-composition.js';
test('beta workout optional duration defaults to null while zero rest is preserved',async t=>{
 const h=harness(t,[composition]);await h.w.RA_CONTENT_COMPOSITION.open('workouts',{id:'workout-a'});
 const form=h.d.querySelector('.beta-composition form');form.querySelector('select').selectedIndex=1;
 assert.equal(form.elements.duration_seconds.value,'');assert(form.checkValidity());
 form.requestSubmit();await tick();await tick();
 assert.equal(h.state.tables.workout_template_exercises[0].duration_seconds,null);
 assert.equal(h.state.tables.workout_template_exercises[0].rest_seconds,0);
});
test('beta workout rejects zero duration and permits an empty optional duration',async t=>{
 const h=harness(t,[composition]);await h.w.RA_CONTENT_COMPOSITION.open('workouts',{id:'workout-a'});
 const form=h.d.querySelector('.beta-composition form');form.querySelector('select').selectedIndex=1;
 form.elements.duration_seconds.value='0';assert.equal(form.checkValidity(),false);form.requestSubmit();await tick();
 assert.equal(h.state.tables.workout_template_exercises.length,0);
 form.elements.duration_seconds.value='';assert.equal(form.checkValidity(),true);
});
test('beta workout positive duration survives editing and can be cleared to null',async t=>{
 const h=harness(t,[composition]);await h.w.RA_CONTENT_COMPOSITION.open('workouts',{id:'workout-a'});
 const form=h.d.querySelector('.beta-composition form');form.querySelector('select').selectedIndex=1;
 form.elements.duration_seconds.value='45';form.requestSubmit();await tick();await tick();
 assert.equal(h.state.tables.workout_template_exercises[0].duration_seconds,45);
 h.d.querySelector('.beta-composition-list button').click();assert.equal(form.elements.duration_seconds.value,'45');
 form.elements.duration_seconds.value='';form.requestSubmit();await tick();await tick();
 assert.equal(h.state.tables.workout_template_exercises[0].duration_seconds,null);
});
for(const [kind,id,table,child]of [['meal-plans','meals-a','meal_plan_template_items','recipe_id'],['workouts','workout-a','workout_template_exercises','exercise_id'],['fitness','fitness-a','fitness_program_workouts','workout_id']])test('beta composition create/edit/remove through existing '+table,async t=>{
 const h=harness(t,[composition]);await h.w.RA_CONTENT_COMPOSITION.open(kind,{id,title:'Fixture'});const form=h.d.querySelector('.beta-composition form');form.querySelector('select').selectedIndex=1;
 form.dispatchEvent(new h.w.Event('submit',{cancelable:true}));await tick();await tick();assert.equal(h.state.tables[table].length,1);assert(h.state.tables[table][0][child]);
 h.d.querySelector('.beta-composition-list button').click();form.elements.namedItem('notes').value='Updated notes';form.dispatchEvent(new h.w.Event('submit',{cancelable:true}));await tick();await tick();assert.equal(h.state.tables[table][0].notes,'Updated notes');
 h.d.querySelectorAll('.beta-composition-list button')[1].click();await tick();await tick();assert.equal(h.state.tables[table].length,0);
});
test('beta composition delayed read cannot repopulate a closed dialog',async t=>{const h=harness(t,[composition]);let finish;h.state.overrides.workout_templates=()=>new Promise(r=>finish=r);const pending=h.w.RA_CONTENT_COMPOSITION.open('workouts',{id:'workout-a'});await tick();h.w.RA_CONTENT_COMPOSITION.close();finish({data:h.state.tables.workout_templates[0]});await pending;assert.equal(h.d.querySelector('.beta-composition'),null);});
test('beta composition requires content permission and clears on staff reset',async t=>{const h=harness(t,[composition]);h.state.rights.clear();await h.w.RA_CONTENT_COMPOSITION.open('workouts',{id:'workout-a'});assert.equal(h.d.querySelector('dialog'),null);h.state.rights.add('learning.manage');await h.w.RA_CONTENT_COMPOSITION.open('workouts',{id:'workout-a'});h.event('ra:staff-access-reset');assert.equal(h.d.querySelector('dialog'),null);});
test('beta Recipe edit hydrates zero nutrition and preserves lifecycle fields',async t=>{const h=harness(t,['portal/portal-programs.js']);await tick();h.d.querySelector('[data-program-content="recipes"]').click();h.d.querySelector('.program-content-row-actions button').click();await tick();assert.equal(h.d.querySelector('[data-nutrient-key="energy_kcal"]').value,'0');h.d.getElementById('program-content-title-input').value='Updated recipe';h.d.getElementById('program-content-form').dispatchEvent(new h.w.Event('submit',{cancelable:true}));await tick();await tick();const call=h.state.calls.find(c=>c.table==='recipes'&&c.op==='update');assert(call);assert.equal(call.payload.title,'Updated recipe');assert.equal(call.payload.nutrition.energy_kcal,0);for(const key of ['status','created_by','methodology_id'])assert(!Object.hasOwn(call.payload,key));assert(call.filters.some(([key])=>key==='updated_at'));});
test('beta recipe meal types survive Create, Recipes and Edit', async t=>{
 const {d,w,state}=harness(t,['portal/portal-programs.js']);
 state.tables.nutrition_methodologies[0].name='The Living Diet';
 w.RA_PORTAL.titleCase=value=>String(value).replace(/^./,letter=>letter.toUpperCase());
 await tick();
 d.querySelector('[data-program-content="recipes"]').click();
 for(const [value,label] of [['remedy','Remedy'],['desserts','Desserts']]){
  d.getElementById('program-content-new').click();
  const select=d.getElementById('content-meal-type');
  assert.deepEqual(Array.from(select.options,option=>option.text),[
   'Breakfast','Lunch','Dinner','Snack','Beverage','Other','Remedy','Desserts'
  ]);
  const methodology=d.getElementById('content-methodology');
  methodology.value='synthetic-method';
  assert.equal(methodology.selectedOptions[0].text,'The Living Diet');
  const title=`Synthetic ${label}`;
  d.getElementById('program-content-title-input').value=title;
  select.value=value;
  d.getElementById('program-content-form').requestSubmit();
  await tick();
  assert.equal(state.tables.recipes.find(recipe=>recipe.title===title)?.meal_type,value);
  const row=Array.from(d.querySelectorAll('.program-content-row')).find(item=>item.querySelector('strong')?.textContent===title);
  assert.deepEqual(Array.from(row.querySelectorAll('.program-content-copy-text span, :scope > span:first-of-type'),item=>item.textContent),[label,label]);
  row.querySelector('.program-content-row-actions .edit').click();
  await tick();
  assert.equal(d.getElementById('content-meal-type').value,value);
 }
});
test('beta member recipe filter exposes and matches all recipe meal types', async t=>{
 const memberHtml=fs.readFileSync(root+'/member/index.html','utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,'');
 const dom=new JSDOM(memberHtml,{runScripts:'outside-only',url:'http://localhost/member/'});
 t.after(()=>dom.window.close());
 const w=dom.window,d=w.document,{state}=installBetaFixture(w);
 const keys=['breakfast','lunch','dinner','snack','beverage','other','remedy','desserts'];
 state.tables.recipes=keys.map(meal_type=>({id:meal_type,title:`Synthetic ${meal_type}`,status:'published',meal_type}));
 state.tables.recipes.push({id:'draft',title:'Synthetic draft',status:'draft',meal_type:'remedy'});
 w.eval(fs.readFileSync(root+'/member/member-recipes.js','utf8'));
 d.dispatchEvent(new w.CustomEvent('ra:member-screen-changed',{detail:{screen:'recipes'}}));
 await tick();
 const select=d.getElementById('rm-recipes-filter');
 assert.deepEqual(Array.from(select.options,option=>option.value),['all',...keys]);
 for(const key of ['beverage','remedy','desserts']){
  select.value=key;
  select.dispatchEvent(new w.Event('change'));
  assert.deepEqual(Array.from(d.querySelectorAll('.rm-recipes-item h3'),item=>item.textContent),[`Synthetic ${key}`]);
  assert.equal(d.querySelector('.rm-recipes-kicker').textContent,key.toUpperCase());
 }
});
test('beta Recipe ingredient delayed load cannot restore closed private DOM',async t=>{const h=harness(t,['portal/portal-recipe-builder.js']);let finish;h.state.overrides.recipe_ingredients=()=>new Promise(r=>finish=r);const pending=h.w.RA_RECIPE_BUILDER.open(h.state.tables.recipes[0]);await tick();h.w.RA_RECIPE_BUILDER.close();finish({data:[{ingredient:'STALE PRIVATE'}]});await pending;assert.equal(h.d.querySelector('.recipe-builder-modal'),null);assert(!h.d.body.textContent.includes('STALE PRIVATE'));});
for(const kind of ['meal','workout'])test('beta member '+kind+' detail is usable, text-safe and cleared on reset',async t=>{const h=harness(t,['member/member-assigned-content.js']);h.event('ra:member-dashboard-loaded',{healthContext:{contactId:'contact-a',userId:'member-a'}});h.event('ra:member-assignment-open',{kind,id:'assigned-a'});await tick();assert.match(h.d.querySelector('dialog').textContent,kind==='meal'?/Mix carefully/:/Move safely/);assert(h.state.calls.some(c=>c.name==='get_my_assigned_'+kind));assert(!h.state.calls.some(c=>c.table));h.event('ra:member-access-reset');assert.equal(h.d.querySelector('dialog'),null);});
test('beta member delayed assignment response cannot cross account transition',async t=>{const h=harness(t,['member/member-assigned-content.js']);let finish;h.state.overrides.get_my_assigned_meal=()=>new Promise(r=>finish=r);h.event('ra:member-dashboard-loaded',{healthContext:{contactId:'a',userId:'a'}});h.event('ra:member-assignment-open',{kind:'meal',id:'a'});h.event('ra:member-access-reset');h.event('ra:member-dashboard-loaded',{healthContext:{contactId:'b',userId:'b'}});finish({data:{title:'PRIVATE A'}});await tick();assert(!h.d.body.textContent.includes('PRIVATE A'));assert.equal(h.d.querySelector('dialog'),null);});
test('beta intended Add Person form supports six distinct clients and resets without duplicate creation',async t=>{
 const h=harness(t,['portal/portal-people.js']);for(let i=0;i<6;i++){
  h.d.getElementById('people-add-button').click();await tick();h.d.getElementById('people-first-name').value='Synthetic';h.d.getElementById('people-last-name').value='Beta '+i;h.d.getElementById('people-email').value='beta'+i+'@example.invalid';
  h.d.getElementById('people-add-form').dispatchEvent(new h.w.Event('submit',{cancelable:true}));await tick();await tick();assert.equal(h.d.getElementById('people-first-name').value,'');
 }assert.equal(h.state.tables.contacts.length,6);assert.equal(new Set(h.state.tables.contacts.map(c=>c.email)).size,6);assert(!h.state.calls.some(c=>c.alert));
});
test('beta Add Person blocks mismatched email/phone merge and literal wildcard email stays literal',async t=>{
 const h=harness(t,['portal/portal-people.js']);h.state.tables.contacts=[{id:'existing',first_name:'Private',last_name:'Person',email:'person@example.invalid',phone:'5551234567'}];h.d.getElementById('people-add-button').click();await tick();h.d.getElementById('people-first-name').value='Other';h.d.getElementById('people-last-name').value='Person';h.d.getElementById('people-email').value='other_%@example.invalid';h.d.getElementById('people-phone').value='5551234567';h.d.getElementById('people-add-form').dispatchEvent(new h.w.Event('submit',{cancelable:true}));await tick();assert.match(h.d.getElementById('people-form-status').textContent,/different email/);assert(!h.state.calls.some(c=>c.table==='contacts'&&c.op==='update'));assert.equal(h.state.tables.contacts.length,1);
});
function core(t){const h=harness(t,[]);let listener,signOutCalls=0,unsubscribeCalls=0,stopRefreshCalls=0;h.w.RVA_ENV={supabaseUrl:'http://localhost',supabaseKey:'synthetic',staffRedirect:'http://localhost/portal/'};h.client.auth.onAuthStateChange=cb=>{listener=cb;return{data:{subscription:{unsubscribe(){unsubscribeCalls++;}}}};};h.client.auth.stopAutoRefresh=()=>{stopRefreshCalls++;};h.client.auth.signOut=async()=>{signOutCalls++;listener('SIGNED_OUT',null);return{};};h.state.overrides.get_my_staff_access={data:[{role:'owner',display_name:'PRIVATE OWNER',status:'active',onboarding_status:'complete'}]};h.w.supabase={createClient:()=>h.client};h.w.eval(fs.readFileSync(root+'/portal/portal.js','utf8'));return{...h,emit:(name,session)=>listener(name,session),authCounts:()=>({signOutCalls,unsubscribeCalls,stopRefreshCalls})};}
test('beta staff logout clears identity and all private DOM before document restart',async t=>{const h=core(t);await tick();await tick();assert.equal(h.w.RA_PORTAL.currentUserId(),'staff-a');h.d.getElementById('staff-name').textContent='PRIVATE OWNER';h.emit('SIGNED_OUT',null);assert.equal(h.w.RA_PORTAL.currentUserId(),null);assert(!h.d.body.textContent.includes('PRIVATE OWNER'));assert(!h.d.getElementById('contact-drawer'));});
test('beta staff account switch retires the old auth runtime without signing out the new identity',async t=>{const h=core(t);await tick();await tick();h.emit('SIGNED_IN',{user:{id:'member-b'}});assert.equal(h.w.RA_PORTAL.currentUserId(),null);assert.equal(h.d.getElementById('portal-view'),null);assert.deepEqual(h.authCounts(),{signOutCalls:0,unsubscribeCalls:1,stopRefreshCalls:1});assert(!h.d.body.textContent.includes('PRIVATE OWNER'));assert.match(h.d.body.textContent,/previous staff workspace has been cleared/i);const recovery=h.d.querySelector('a');assert(recovery);assert.match(recovery.href,/staff_session=\d+/);});
test('beta delayed staff dashboard response cannot restore data after logout',async t=>{const h=core(t);await tick();await tick();let finish;h.state.overrides.admin_dashboard_metrics=()=>new Promise(r=>finish=r);const pending=h.w.RA_PORTAL.loadDashboard();await tick();h.emit('SIGNED_OUT',null);finish({data:{clients:777}});await pending;assert(!h.d.body.textContent.includes('777'));assert.equal(h.d.getElementById('portal-view'),null);});
test('beta delayed staff access response is ignored after sign-out',async t=>{const h=core(t);await tick();await tick();let finish;h.state.overrides.get_my_staff_access=()=>new Promise(r=>finish=r);h.emit('TOKEN_REFRESHED',{user:{id:'staff-a'}});await new Promise(r=>setTimeout(r,10));h.emit('SIGNED_OUT',null);finish({data:[{role:'owner',display_name:'STALE PRIVATE',status:'active'}]});await tick();assert(!h.d.body.textContent.includes('STALE PRIVATE'));assert.equal(h.w.RA_PORTAL.currentUserId(),null);});
test('beta normal Sign Out button clears once and ignores the Auth callback during restart',async t=>{const h=core(t);await tick();await tick();let resets=0;h.d.addEventListener('ra:staff-access-reset',()=>resets++);h.d.getElementById('logout-button').click();await tick();assert.equal(resets,1);assert.equal(h.authCounts().signOutCalls,1);assert.equal(h.w.RA_PORTAL.currentUserId(),null);assert.equal(h.d.getElementById('portal-view'),null);});
test('beta calculated recipe edit recalculates per-serving nutrition and preserves hidden catalog keys',async t=>{const h=harness(t,['portal/portal-programs.js']);h.state.tables.recipes[0].nutrition_calculated_at='2026-10-04';h.state.tables.recipes[0].nutrition.retired_nutrient=9;await tick();h.d.querySelector('[data-program-content="recipes"]').click();h.d.querySelector('.program-content-row-actions button').click();await tick();assert(h.d.querySelector('[data-nutrient-key="energy_kcal"]').disabled);h.d.getElementById('content-servings').value='4';h.d.getElementById('program-content-form').dispatchEvent(new h.w.Event('submit',{cancelable:true}));await tick();await tick();const update=h.state.calls.find(c=>c.table==='recipes'&&c.op==='update');assert.equal(update.payload.servings,4);assert(!Object.hasOwn(update.payload,'nutrition'));assert(h.state.calls.some(c=>c.name==='recalculate_recipe_nutrition'&&c.args.p_recipe_id==='recipe-a'));});
test('beta Wellness clears client plan names and rejects stale cross-client reads',async t=>{const h=harness(t,['portal/portal-wellness.js']);let finish;h.state.overrides.client_access=()=>new Promise(r=>finish=r);h.event('ra:contact-opened',{contactId:'a',contact:{id:'a'}});await tick();h.d.getElementById('wellness-active-meal').textContent='PRIVATE OLD PLAN';h.event('ra:contact-closed');assert.equal(h.d.getElementById('wellness-active-meal').textContent,'');finish({data:{contact_id:'a',membership_id:'membership-a'}});await tick();assert.equal(h.d.getElementById('wellness-active-meal').textContent,'');assert(h.d.getElementById('client-wellness-section').classList.contains('hidden'));});
test('beta permission refresh failure clears the previous authenticated staff document',async t=>{
 const h=core(t);await tick();await tick();h.w.console.error=()=>{};
 const observers=[],Observer=h.w.MutationObserver;h.w.MutationObserver=class extends Observer{constructor(callback){super(callback);observers.push(this);}};
 h.w.eval(fs.readFileSync(root+'/portal/portal-permissions.js','utf8'));
 h.event('ra:permissions-refresh');await tick();await tick();assert(h.w.RA_PORTAL.hasPermission('staff.view'));
 h.state.overrides.my_staff_permissions_view={data:null,error:{message:'Permission refresh denied'}};
 h.event('ra:permissions-refresh');await tick();await tick();assert.equal(h.w.RA_PORTAL.currentUserId(),null);assert.equal(h.d.getElementById('portal-view'),null);assert(!h.w.RA_PORTAL.hasPermission('staff.view'));
 observers.forEach(observer=>observer.disconnect());
});
