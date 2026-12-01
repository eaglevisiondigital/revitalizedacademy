const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');const {JSDOM,VirtualConsole}=require('jsdom');
const root=path.resolve(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8'),tick=()=>new Promise(r=>setTimeout(r,15));
const catalog=Array.from(read('supabase/migrations/20261006164158_production_durable_content.sql').matchAll(/\('([^']+)','([^']+)','([^']+)','([^']+)',(true|false),(\d+)\)/g),m=>({nutrient_key:m[1],name:m[2],category:m[3],unit:m[4],default_visible:m[5]==='true',sort_order:Number(m[6])}));
function harness(allowed=true){
 const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));
 const dom=new JSDOM(read('production-dist/portal/index.html'),{url:'https://revitalizedacademy.com/portal/',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:vc});const w=dom.window,calls=[];
 w.scrollTo=()=>{};w.HTMLDialogElement.prototype.showModal=function(){this.open=true};w.HTMLElement.prototype.scrollIntoView=function(){};w.alert=()=>{};
 const rows={nutrition_methodologies:[{id:'n',methodology_key:'revitalized-nutrition',name:'Production Nutrition',version:'1.0',status:'draft',philosophy:'Existing guidance',updated_at:'2026-10-01'}],fitness_methodologies:[{id:'f',name:'Production Fitness',status:'draft'}],nutrition_nutrient_catalog:catalog,recipes:[{id:'r',methodology_id:'n',title:'Real Example',status:'draft',servings:2,updated_at:'2026-10-01',nutrition:{protein_g:10},image_url:'https://example.invalid/photo.jpg',image_alt:'A dish'}],food_catalog:[{id:'fd',methodology_id:'n',name:'Food',active:false,nutrition:{},updated_at:'2026-10-01'}],exercise_catalog:[{id:'ex',methodology_id:'f',name:'Exercise',status:'published'}],workout_templates:[{id:'wk',methodology_id:'f',title:'Workout',status:'draft'}],fitness_programs:[{id:'fp',methodology_id:'f',title:'Program',status:'draft'}],meal_plan_templates:[{id:'mp',methodology_id:'n',title:'Meal',status:'draft',days_count:7}]};
 const db={from(table){let mutation=null,filters=[];const query={select(){return query},order(){return query},limit(){return query},eq(k,v){filters.push([k,v]);return query},single(){query.isSingle=true;return query},maybeSingle(){query.isSingle=true;return query},insert(payload){mutation=['insert',payload];return query},update(payload){mutation=['update',payload];return query},delete(){mutation=['delete',null];return query},then(ok,bad){calls.push({table,mutation,filters});let result=(rows[table]||[]).filter(row=>filters.every(([k,v])=>row[k]===undefined||row[k]===v));if(mutation)result=[{id:'saved'}];return Promise.resolve({data:query.isSingle?result[0]||null:result,error:null}).then(ok,bad)}};return query},rpc:async()=>({data:{complete:true},error:null})};
 w.RA_PORTAL={authClient:db,currentUserId:()=> 'owner',currentStaffRole:()=> 'owner',hasPermission:()=>allowed,permissions:()=>({'learning.manage':allowed}),showStatus:(node,text)=>{if(node)node.textContent=text},titleCase:s=>s,formatDate:s=>s,personName:()=>'',makeBadge:()=>w.document.createElement('span')};
 for(const f of ['portal-shell.js','portal-programs.js','portal-recipe-builder.js','portal-content-composition.js'])w.eval(read('production-dist/portal/'+f));
 return {dom,w,d:w.document,calls,errors,rows};
}
function open(p,type){p.d.querySelector('[data-program-content="'+type+'"]').click();p.d.getElementById('program-content-new').click();}
function submit(p,title='New Content'){p.d.getElementById('program-content-title-input').value=title;p.d.getElementById('program-content-form').dispatchEvent(new p.w.Event('submit',{bubbles:true,cancelable:true}));}
test('production manifest contains both builders; built config uses production only',()=>{
 const files=JSON.parse(read('config/production-public-files.json'));for(const f of ['portal/portal-recipe-builder.js','portal/portal-content-composition.js']){assert(files.includes(f));assert.equal(read('production-dist/'+f),read(f));}
 const config=read('production-dist/runtime-config.js');assert.match(config,/voalfpxiyznnqfcqcymd/);assert.doesNotMatch(config,/bvooallokgfktssadsrv|beta\.revitalizedacademy/);
});
test('no staging fixtures, methodology seed, roles/grants or client-private policies in candidate migration',()=>{
 const sql=read('supabase/migrations/20261006164158_production_durable_content.sql');assert.doesNotMatch(sql,/insert into public\.(?:contacts|staff_access|nutrition_methodologies|fitness_methodologies|client_access|client_memberships|staff_role_permission_defaults)/i);assert.doesNotMatch(sql,/policy[^;]*on public\.(?:contacts|client_access|client_meal_plans|client_fitness_programs)/i);assert.doesNotMatch(sql,/dave\+|rva-client@|dfowler|synthetic QA/i);
});
test('all nutrition/fitness shortcuts reuse existing content workspace',async()=>{
 const p=harness();await tick();for(const [label,key]of [['Nutrition','nutrition-methodology'],['Foods','foods'],['Recipes','recipes'],['Meal Plans','meal-plans'],['Fitness','fitness-methodology'],['Exercises','exercises'],['Workouts','workouts'],['Fitness Programs','fitness']]){[...p.d.querySelectorAll('.ra-sidebar button')].find(b=>b.textContent===label).click();assert(p.d.querySelector('[data-program-content="'+key+'"]').classList.contains('active'));}assert.deepEqual(p.errors,[]);p.dom.window.close();
});
for(const type of ['recipes','foods'])test(type+' full nutrient form serializes blank omission, real zero, and source media metadata',async()=>{
 const p=harness();await tick();open(p,type);assert.equal(p.d.querySelectorAll('[data-nutrient-key]').length,101);assert(p.d.querySelector('details').textContent.includes('Full Nutrient Profile'));p.d.querySelector('[data-nutrient-key="protein_g"]').value='0';p.d.querySelector('[data-nutrient-key="fiber_g"]').value='2.5';p.d.getElementById('content-image-url').value='https://example.invalid/photo.jpg';if(type==='foods'){p.d.getElementById('content-brand').value='Brand';p.d.getElementById('content-serving-size').value='1';p.d.getElementById('content-grams-serving').value='50';}
 submit(p);await tick();const call=p.calls.find(c=>c.table===(type==='foods'?'food_catalog':'recipes')&&c.mutation);assert.deepEqual(JSON.parse(JSON.stringify(call.mutation[1].nutrition)),{protein_g:0,fiber_g:2.5});assert.equal(call.mutation[1].image_url,'https://example.invalid/photo.jpg');assert.equal('description' in call.mutation[1],false);if(type==='foods'){assert.equal(call.mutation[1].active,false);assert.equal('created_by' in call.mutation[1],false);assert.equal(call.mutation[1].grams_per_serving,50);}assert.deepEqual(p.errors,[]);p.dom.window.close();
});
test('every detailed exercise type uses valid category; environment excludes pool',async()=>{
 const p=harness();await tick();for(const [type,category]of [['strength','strength'],['core','strength'],['bodyweight','strength'],['bands','strength'],['cardio','cardio'],['hiit','cardio'],['aquatic','cardio'],['mobility','mobility'],['stretching','mobility'],['recovery','recovery']]){open(p,'exercises');assert.deepEqual([...p.d.getElementById('content-environment').options].map(x=>x.value),['either','home','gym']);p.d.getElementById('content-movement-type').value=type;p.d.getElementById('content-secondary-muscles').value='Triceps, Shoulders';p.d.getElementById('content-equipment').value='Dumbbells, Bench';submit(p,type);await tick();const payload=p.calls.filter(c=>c.table==='exercise_catalog'&&c.mutation).at(-1).mutation[1];assert.equal(payload.category,category);assert.equal(payload.movement_type,type);assert.deepEqual(Array.from(payload.equipment),['dumbbells','bench']);assert.deepEqual(Array.from(payload.secondary_muscle_groups),['triceps','shoulders']);}assert.deepEqual(p.errors,[]);p.dom.window.close();
});
test('methodology editing retains existing key and exposes only schema-supported owner-authored text',async()=>{
 const p=harness();await tick();p.d.querySelector('[data-program-content="nutrition-methodology"]').click();[...p.d.querySelectorAll('#program-content-list button')].find(b=>b.textContent==='Edit').click();await tick();assert.equal(p.d.getElementById('content-philosophy').value,'Existing guidance');p.d.getElementById('content-philosophy').value='Approved text';submit(p,'Production Nutrition');await tick();const payload=p.calls.find(c=>c.table==='nutrition_methodologies'&&c.mutation).mutation[1];assert.equal(payload.methodology_key,'revitalized-nutrition');assert.equal(payload.philosophy,'Approved text');assert.equal('description' in payload,false);assert.equal('status' in payload,false);p.dom.window.close();
});
test('Recipe Builder opens from list and image thumbnail keeps alt text',async()=>{
 const p=harness();await tick();p.d.querySelector('[data-program-content="recipes"]').click();assert.equal(p.d.querySelector('.program-content-thumb').alt,'A dish');[...p.d.querySelectorAll('#program-content-list button')].find(b=>b.textContent==='Build Recipe').click();await tick();assert(p.d.querySelector('.recipe-builder-modal'));assert(p.calls.some(c=>c.table==='recipe_ingredients'));assert.deepEqual(p.errors,[]);p.dom.window.close();
});
test('recipe meal types survive Create, Recipes and Edit', async () => {
  const p = harness();
  p.rows.nutrition_methodologies[0].name = 'The Living Diet';
  p.w.RA_PORTAL.titleCase = value => value.charAt(0).toUpperCase() + value.slice(1);
  const expected = ['Breakfast', 'Lunch', 'Dinner', 'Snack', 'Beverage', 'Other', 'Remedy', 'Desserts'];

  try {
    await tick();
    for (const [key, label] of [['remedy', 'Remedy'], ['desserts', 'Desserts']]) {
      open(p, 'recipes');
      const mealType = p.d.getElementById('content-meal-type');
      const methodology = p.d.getElementById('content-methodology');
      assert.equal(methodology.selectedOptions[0].textContent, 'The Living Diet');
      assert.deepEqual(Array.from(mealType.options, option => option.textContent), expected);

      const title = `Fixture ${label}`;
      mealType.value = key;
      submit(p, title);
      await tick();
      const insert = p.calls.filter(call => call.table === 'recipes' && call.mutation?.[0] === 'insert').at(-1);
      assert.equal(insert.mutation[1].meal_type, key);
      assert.equal(insert.mutation[1].status, 'draft');

      p.rows.recipes.push({ ...insert.mutation[1], id: key });
      await p.w.RA_PROGRAM_CONTENT.reload();
      const row = Array.from(p.d.querySelectorAll('#program-content-list article'))
        .find(item => item.querySelector('strong')?.textContent === title);
      assert.equal(row.querySelector('.program-content-copy-text span').textContent, label);
      assert.equal(row.querySelector(':scope > span').textContent, label);

      row.querySelector('.program-content-row-actions button').click();
      await tick();
      const edited = p.d.getElementById('content-meal-type');
      assert.equal(edited.value, key);
      assert.equal(edited.selectedOptions[0].textContent, label);
      p.d.getElementById('program-content-cancel').click();
    }
    assert.deepEqual(p.errors, []);
  } finally {
    p.dom.window.close();
  }
});
test('unauthorized staff cannot open or submit authoring and mutation attempts remain absent',async()=>{
 const p=harness(false);await tick();open(p,'foods');assert(p.d.getElementById('program-content-modal').classList.contains('hidden'));submit(p);await tick();assert.equal(p.calls.filter(c=>c.mutation).length,0);assert(p.d.getElementById('program-content-new').classList.contains('hidden'));p.dom.window.close();
});
test('account/reset clears builder DOM and cached private authoring state',async()=>{
 const p=harness();await tick();await p.w.RA_RECIPE_BUILDER.open(p.rows.recipes[0]);assert(p.d.querySelector('.recipe-builder-modal'));p.d.dispatchEvent(new p.w.CustomEvent('ra:staff-access-reset'));await tick();assert.equal(p.d.querySelector('.recipe-builder-modal'),null);assert.equal(p.d.getElementById('program-content-list').childElementCount,0);assert(p.d.getElementById('program-content-modal').classList.contains('hidden'));p.dom.window.close();
});
test('portal initialization reaches getSession with current markup; legacy Account handler absent',async()=>{
 const p=harness();let called=0;const db={...p.w.RA_PORTAL.authClient,auth:{getSession:async()=>{called++;return{data:{session:null},error:null}},onAuthStateChange:()=>{},signOut:async()=>({error:null})}};
 p.w.supabase={createClient:()=>db};p.w.RVA_ENV={resolve:()=>({supabaseUrl:'https://voalfpxiyznnqfcqcymd.supabase.co',supabasePublishableKey:'public-test'})};p.w.eval(read('production-dist/portal/portal.js'));await tick();assert.equal(called,1);assert.equal(p.d.getElementById('login-form').classList.contains('hidden'),false);assert.doesNotMatch(read('portal/portal.js'),/el\("account-done"\)\.addEventListener/);assert.deepEqual(p.errors,[]);p.dom.window.close();
});
