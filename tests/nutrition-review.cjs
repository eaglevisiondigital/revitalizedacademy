'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM}=require('jsdom');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const catalogSql=read('supabase/migrations/20261006164158_production_durable_content.sql');
const targets=[...catalogSql.matchAll(/\('([^']+)','([^']+)','([^']+)','([^']+)',(?:true|false),\d+\)/g)]
  .map(([,nutrient_key,name,category,unit])=>({nutrient_key,name,category,unit}));

function syntheticClient(targets) {
  const calls=[];
  const templates=[];
  const diary=[];
  const recipes=[{id:'recipe1',title:'Synthetic test recipe'}];
  const rpc=async(name,args={})=>{
    calls.push({name,args});
    if(name==='get_my_client_nutrition_contact')return {error:{code:'PGRST202'}};
    if(name==='get_my_client_nutrition_access')return {data:{contact_id:'test'}};
    if(name==='get_my_meal_templates')return {data:templates};
    if(name==='get_my_client_nutrition'){
      const date=args.p_log_date;
      const items=diary.filter(i=>i.date===date);
      const totals={};
      for(const item of items)for(const [key,val] of Object.entries(item.nutrients))totals[key]=(totals[key]||0)+val;
      return {data:{day:{date,items,targets,totals},plan:null,trends:[],sources:{foods:[],recipes}}};
    }
    if(name==='search_my_nutrition_foods')return {data:[]};
    if(name==='log_my_client_nutrition_snapshot'){
      diary.push({date:args.p_log_date,label:args.p_label,meal_slot:args.p_meal_slot,quantity:args.p_quantity,
        serving_quantity:args.p_basis==='water'?args.p_nutrients.water_g:100,serving_unit:args.p_basis==='water'?'mL':'g',
        nutrients:Object.fromEntries(Object.entries(args.p_nutrients).map(([k,n])=>[k,n*args.p_quantity]))});
    }
    if(name==='save_my_meal_template'){
      templates.push({id:templates.length+1,weekdays:args.p_weekdays,meal_slot:args.p_meal_slot,
        quantity:args.p_quantity,label:args.p_label||recipes[0].title,note:args.p_note,available:true});
    }
    if(name==='log_my_meal_template'){
      const meal=templates.find(m=>m.id===args.p_template_id);
      diary.push({...meal,serving_quantity:1,date:args.p_log_date,nutrients:{energy_kcal:200,protein_g:10}});
    }
    return {data:'saved'};
  };
  const auth={getSession:async()=>({data:{session:{access_token:'fixture-token'}}}),
    getUser:async()=>({data:{user:{id:'fixture-user'}}}),onAuthStateChange:()=>{}};
  return {calls,templates,diary,rpc,auth};
}

const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function fixture(t,init) {
  const dom=new JSDOM(read('member/nutrition/index.html'),{url:'https://example.invalid/member/nutrition/',runScripts:'outside-only'});
  t.after(()=>dom.window.close());
  const w=dom.window,doc=w.document;
  w.HTMLElement.prototype.scrollIntoView=()=>{};
  const client=syntheticClient(targets);
  init?.(client,w);
  w.eval(read('member/nutrition/diary.js'));
  const root=doc.querySelector('#nutrition-feature');
  const dispose=w.RVAClientNutrition.mount({root,client,initialDate:'2026-12-13'});
  const el=name=>root.querySelector('[data-nutrition="'+name+'"]');
  function change(name,value){el(name).value=value;el(name).dispatchEvent(new w.Event('change',{bubbles:true}));}
  await tick();
  return {w,root,el,client,dispose,change};
}

test('Quick water and food search write measured amounts to one dated total and preserve real zero',async t=>{
  const {el,client,root,w}=await fixture(t);
  assert.equal(targets.length,101);
  assert.equal(root.querySelectorAll('.rvan-nutrient').length,101);
  assert.match(el('summary').textContent,/Not logged/);
  el('add-water').click();
  el('water-amount').value='0';
  el('water-form').querySelector('button').click();
  assert.equal(client.diary.length,0);
  el('water-amount').value='250';
  el('water-form').querySelector('button').click();
  el('water-form').querySelector('button').click();
  await tick();
  assert.equal(client.diary.length,1);
  assert.match(el('water-total').textContent,/250 mL/);
  w.fetch=async()=>({ok:true,json:async()=>({foods:[{id:'usda:1',fdc_id:1,name:'Water, test',nutrition:
    {energy_kcal:0,water_g:99.9,zinc_mg:0.002,opaque_field:44}}]})});
  el('search').value='water';
  el('search-form').querySelector('button').click();
  await tick();
  el('results').querySelector('button:last-child').click();
  el('quantity').value='2';
  el('log-form').querySelector('button').click();
  await tick();
  assert.equal(client.diary[1].date,'2026-12-13');
  assert.match(el('water-total').textContent,/449.8 mL/);
  assert.match(el('summary').textContent,/0 kcal/);
  const search=root.querySelector('.rvan-nutrients input');
  search.value='zinc';
  search.dispatchEvent(new w.Event('input'));
  assert.equal(root.querySelectorAll('.rvan-nutrient').length,1);
  assert.match(el('full-profile').textContent,/0.004 mg/);
  assert.ok(!Object.hasOwn(client.diary[1].nutrients,'opaque_field'));
});

test('Plain water is measurable from search even without provider results. Fluid ounces convert once.',async t=>{
  const {el,client,change}=await fixture(t);
  el('search').value='water';
  el('search-form').querySelector('button').click();
  await tick();
  el('results').querySelector('button').click();
  el('quantity').value='2.5';
  el('log-form').querySelector('button').click();
  await tick();
  assert.equal(client.diary[0].nutrients.water_g,250);
  el('add-water').click();
  change('water-unit','oz');
  el('water-amount').value='8';
  el('water-form').querySelector('button').click();
  await tick();
  assert.equal(client.diary[1].nutrients.water_g,236.588237);
  assert.match(el('water-total').textContent,/486.59 mL/);
});

test('Saving fixed and Sunday meals never logs them. Only matching days let a member log a repeat.',async t=>{
  const {el,change,client}=await fixture(t);
  const submit=el('log-form').querySelector('button');
  for(const mode of ['fixed','weekly']){
    el('create-meal').click();
    change('source','recipe:recipe1');
    change('mode',mode);
    if(mode==='weekly'){
      assert.equal(submit.disabled,true);
      el('weekdays').querySelector('input[value="0"]').click();
    }
    submit.click();
    await tick();
  }
  assert.equal(client.diary.length,0);
  assert.equal(client.templates.length,2);
  assert.deepEqual(Array.from(client.templates[1].weekdays),[0]);
  const selectable=()=>el('saved-list').querySelectorAll('.rvan-saved-item button:first-of-type:not(:only-of-type)');
  assert.equal(selectable().length,2);
  change('date','2026-12-14');
  await tick();
  assert.equal(selectable().length,1);
  change('date','2026-12-20');
  await tick();
  selectable()[1].click();
  await tick();
  assert.equal(client.diary[0].date,'2026-12-20');
  assert.equal(client.diary[0].id,2);
});

test('Access disposal prevents pending responses from restoring private meal data',async t=>{
  let finish;
  const {root,dispose}=await fixture(t,client=>{
    const rpc=client.rpc;
    client.rpc=(name,args)=>name==='get_my_meal_templates'?new Promise(resolve=>{finish=resolve;}):rpc(name,args);
  });
  dispose();
  finish({data:[{label:'Sensitive',weekdays:[]}]});
  await tick();
  assert.equal(root.childElementCount,0);
});

test('Nutrition access compatibility only handles missing RPCs and never retries a denial elsewhere',async t=>{
  for (const code of ['42501','PGRST202']) {
    const dom=new JSDOM(read('member/nutrition/index.html'),{url:'https://example.invalid/member/nutrition/',runScripts:'outside-only'});
    t.after(()=>dom.window.close());
    const w=dom.window;
    const client=syntheticClient(targets);
    const rpc=client.rpc;
    const names=[];
    client.rpc=async(name,args)=>{
      names.push(name);
      if(name==='get_my_client_nutrition_contact')return {error:{code}};
      return rpc(name,args);
    };
    w.RVA_ENV={supabaseUrl:'https://test.invalid',supabaseKey:'fixture'};
    w.supabase={createClient:()=>client};
    w.eval(read('member/nutrition/diary.js'));
    w.eval(read('member/nutrition/nutrition.js'));
    await tick();
    const feature=w.document.getElementById('nutrition-feature');
    if(code==='42501'){
      assert.deepEqual(names,['get_my_client_nutrition_contact']);
      assert.ok(feature.hidden);
      assert.equal(feature.childElementCount,0);
    } else {
      assert.ok(names.includes('get_my_client_nutrition_access'));
      assert.ok(!feature.hidden);
      assert.equal(feature.querySelectorAll('.rvan-nutrient').length,101);
    }
  }
});

test('Voice input requires explicit choice and on-device recognition. No availability probe on load or click.',async t=>{
  const events=[];
  const {el}=await fixture(t,(_,w)=>{
    w.isSecureContext=true;
    w.SpeechRecognition=class {
      static available(){events.push('probe');}
      constructor(){events.push('created');}
      get processLocally(){return this.local;}
      set processLocally(value){this.local=value;}
      start(){events.push(this.local?'on-device':'remote');}
      abort(){events.push('abort');}
    };
  });
  assert.deepEqual(events,[]);
  assert.equal(el('voice-controls').hidden,false);
  el('voice').click();
  assert.deepEqual(events,['created','on-device']);
  el('voice').click();
  assert.deepEqual(events,['created','on-device','abort']);
});

test('Speech services without on-device support stay inactive and typed search stays usable',async t=>{
  let created=false;
  const {el}=await fixture(t,(_,w)=>{
    w.isSecureContext=true;
    w.webkitSpeechRecognition=class {constructor(){created=true;}};
  });
  assert.equal(el('voice-controls').hidden,true);
  el('voice').click();
  assert.equal(created,false);
  assert.equal(el('search').disabled,false);
});

test('USDA household, ounce and gram changes scale the full panel once and retain the FDC ID', async t => {
  const { w, el, client } = await fixture(t);
  const food = require('../netlify/lib/fooddata.cjs').normalize(require('./fixtures/usda-foods.json').foods[0]);
  w.fetch = async () => ({ ok:true, json:async () => ({ foods:[{...food, id:'usda:'+food.fdc_id}] }) });
  el('search').value = 'apple';
  el('search-form').querySelector('button').click();
  await tick();
  el('results').querySelector('button').click();
  const select = el('unit');
  const update = (value, quantity) => {
    select.selectedIndex = value;
    el('quantity').value = quantity;
    el('quantity').dispatchEvent(new w.Event('input', {bubbles:true}));
  };
  update(3, 1);
  assert.equal(Number(select.value), food.source_portions[0].gram_weight / food.source_portions[0].amount / 100);
  assert.equal(el('portion').querySelectorAll('.rvan-nutrient').length, targets.length);
  assert.match(el('portion').textContent, /No data/);
  update(2, 2);
  assert.equal(Number(select.value), 28.349523125 / 100);
  update(1, 150);
  assert.match(el('portion').textContent, /1.5 serving/);
  assert.match(el('portion').textContent, /87.3/);
  el('note').value = 'At school';
  el('log-form').querySelector('button').click();
  await tick();
  const { args } = client.calls.find(c => c.name === 'log_my_client_nutrition_snapshot');
  assert.equal(args.p_quantity, 1.5);
  assert.equal(args.p_basis, '100g');
  assert.equal(args.p_note, 'USDA FDC #1750340 · At school');
  assert.equal(client.diary[0].nutrients.fiber_g, 1.5 * food.nutrition.fiber_g);
  assert.match(el('full-profile').textContent, /3.1125/);
});

test('a typed branded barcode uses the label serving and preserves missing protein on save', async t => {
  const { w, el, client } = await fixture(t, client => {
    const rpc = client.rpc;
    client.rpc = (name, params) => name === 'lookup_my_nutrition_barcode' ? { data:null } : rpc(name, params);
  });
  w.fetch = async (_, { body }) => {
    assert.deepEqual(JSON.parse(body), { action:'barcode', query:'00072940755050' });
    return {ok:true,json:async()=>({foods:[{ id:'usda:750854', fdc_id:750854, name:'Italian diced tomatoes',
      nutrition:{energy_kcal:33, sodium_mg:12}, source_portions:[{ amount:1,description:'Label serving',gram_weight:121 }] }]})};
  };
  el('barcode').value = '00072940755050';
  el('barcode-form').querySelector('button').click();
  await tick();
  el('unit').selectedIndex = 3;
  el('unit').dispatchEvent(new w.Event('input',{bubbles:true}));
  assert.match(el('portion').textContent,/39.93/);
  el('log-form').querySelector('button').click();
  await tick();
  assert.equal(client.diary[0].nutrients.energy_kcal,39.93);
  assert.equal(client.diary[0].nutrients.sodium_mg,14.52);
  assert.ok(!Object.hasOwn(client.diary[0].nutrients,'protein_g'));
});

test('only personalized or assigned goals contribute to adherence', async t => {
  const { el } = await fixture(t, client => {
    const rpc = client.rpc;
    client.rpc = async (name, params) => {
      const response = await rpc(name, params);
      if (response.data?.day) Object.assign(response.data.day, {
        totals:{energy_kcal:800,protein_g:40},targets:[
          { nutrient_key:'energy_kcal',name:'Energy',source:'program_reference',target:2000,unit:'kcal' },
          { nutrient_key:'protein_g',name:'Protein',source:'coach',target:80,unit:'g' },
        ],
      });
      return response;
    };
  });
  for (const id of ['targets','summary','full-profile']) assert.doesNotMatch(el(id).textContent,/2,?000|40%/);
  assert.match(el('targets').textContent,/50% of target/);
  assert.match(el('full-profile').textContent,/Target 80 g/);
});

const recipe = {
  id: '01234567-89ab-cdef-0123-456789abcdef', title: 'Garden stew',
  nutrition: { energy_kcal: 400, protein_g: 20, carbohydrate_g: 60, fat_g: 0 },
};
function withPlan(client, showRecipe = true) {
  const rpc = client.rpc;
  client.rpc = async (name, args) => {
    const response = await rpc(name, args);
    if (name === 'log_my_client_nutrition_item') {
      client.diary.push({ date: args.p_log_date, meal_slot: args.p_meal_slot, label: recipe.title,
        quantity: args.p_quantity, serving_quantity: 1, serving_unit: 'serving',
        nutrients: Object.fromEntries(Object.entries(recipe.nutrition).map(([k,n]) => [k, n * args.p_quantity])) });
    }
    if (name === 'get_my_client_nutrition' && args.p_log_date === '2026-12-13') {
      const { data } = response;
      data.plan = { personalized: true, title: 'Training days', starts_on: args.p_log_date,
        notes: 'Three meals\n<img src=x>Enjoy lunch after practice.', items: [
          { meal_slot: 'lunch', title: 'Post-run lunch', recipe, notes: 'Add fresh herbs.' },
          { meal_slot: 'dinner', title: recipe.title, recipe: null },
        ] };
      data.sources.recipes = showRecipe ? [{ id: recipe.id, title: recipe.title }] : [];
      data.day.targets = [
        ['energy_kcal', 2000], ['protein_g', 100], ['carbohydrate_g', 240], ['fat_g', 75],
      ].map(([nutrient_key,target]) => ({ nutrient_key, target, name: nutrient_key,
        unit: nutrient_key === 'energy_kcal' ? 'kcal' : 'g', source: 'coach' }));
    }
    return response;
  };
}

test('plan recipes open the library and prefill the dated diary before a member confirms a portion', async t => {
  const { client, w, el, change } = await fixture(t, client => withPlan(client));
  const plan = el('plan');
  assert.match(plan.textContent, /Training days/);
  assert.match(plan.textContent, /Enjoy lunch after practice/);
  assert.equal(plan.querySelector('img'), null);
  assert.equal(plan.querySelectorAll('a').length, 1, 'a title alone cannot link to a recipe');
  assert.equal(plan.querySelector('a').getAttribute('href'), '/member/recipes/detail/?recipe=' + recipe.id);
  assert.equal(plan.querySelectorAll('button').length, 1);
  const goal = key => plan.querySelector(`[data-goal="${key}"]`).textContent;
  assert.match(goal('protein_g'), /Target 100 gNot logged/);
  assert.equal(plan.querySelectorAll('.rvan-target-bar').length, 0);
  change('mode', 'weekly');
  el('manual').click();
  el('note').value = 'Unrelated draft';
  plan.querySelector('button').click();
  assert.equal(el('mode').value, 'log');
  assert.equal(el('slot').value, 'lunch');
  assert.equal(el('source').value, 'recipe:' + recipe.id);
  assert.equal(el('source').options.length, 2);
  assert.equal(el('quantity').value, '1');
  assert.equal(client.diary.length, 0);
  el('quantity').value = '1.5';
  el('quantity').dispatchEvent(new w.Event('input', { bubbles: true }));
  assert.match(el('portion').textContent, /600 kcal/);
  const submit = el('log-form').querySelector('button');
  submit.click();
  submit.click();
  await tick();
  const writes = client.calls.filter(c => c.name.startsWith('log_'));
  assert.deepEqual(structuredClone(writes), [{ name: 'log_my_client_nutrition_item', args: {
    p_source_type: 'recipe', p_source_id: recipe.id, p_meal_slot: 'lunch',
    p_log_date: '2026-12-13', p_quantity: 1.5, p_note: null,
  } }]);
  assert.match(el('diary-list').textContent, /Garden stew/);
  assert.match(goal('energy_kcal'), /600 \/ 2,?000 kcal30%/);
  assert.match(goal('protein_g'), /30 \/ 100 g30%/);
  assert.match(goal('carbohydrate_g'), /90 \/ 240 g37\.5%/);
  assert.match(goal('fat_g'), /0 \/ 75 g0%/);
  assert.equal(w.document.activeElement, plan.querySelector('.rvan-plan-progress'));
});

test('only the selected day can supply a planned recipe outside the picker', async t => {
  const { el, change } = await fixture(t, client => withPlan(client, false));
  const log = el('plan').querySelector('button');
  log.click();
  assert.equal(el('source').value, 'recipe:' + recipe.id);
  assert.equal(el('source').disabled, false);
  change('date', '2026-12-14');
  assert.equal(el('plan').textContent, '');
  await tick();
  log.click();
  assert.match(el('plan').textContent, /No meal plan assigned/);
  assert.doesNotMatch(el('source').textContent, /Garden stew/);
  assert.equal(el('source').value, '');
  assert.equal(el('plan').querySelector('.rvan-plan-progress'), null);
});

test('the summary links to the published recipe and clears the private plan on disposal', async t => {
  const { root, w, client, dispose } = await fixture(t, client => withPlan(client));
  dispose();
  const close = w.RVAClientNutrition.mountSummary({ root, client, initialDate: '2026-12-13' });
  await tick();
  assert.match(root.textContent, /Training days/);
  assert.equal(root.querySelector('.rvan-recipe-actions a').search, '?recipe=' + recipe.id);
  assert.equal(root.querySelector('.rvan-recipe-actions button'), null);
  close();
  assert.equal(root.textContent, '');
});

test('switching members removes the old plan immediately and ignores a late refresh', async t => {
  const dom = new JSDOM(read('member/nutrition/index.html'), {
    url: 'https://example.invalid/member/nutrition/?date=2026-12-13', runScripts: 'outside-only',
  });
  const w = dom.window;
  t.after(() => w.close());
  const a = syntheticClient([]), b = syntheticClient([]);
  withPlan(a);
  let account = 'a', onChange;
  const pending = Promise.withResolvers(), loaded = Promise.withResolvers();
  const client = {
    auth: {
      getUser: async () => ({ data: { user: { id: account } } }),
      onAuthStateChange: callback => { onChange = callback; },
    },
    rpc: async (name, args) => {
      if (name === 'get_my_client_nutrition_contact') return { data: account };
      const owner = account === 'a' ? a : b;
      if (name === 'get_my_client_nutrition') {
        if (account === 'b') loaded.resolve();
        else if (a.calls.some(call => call.name === name)) await pending.promise;
      }
      return owner.rpc(name, args);
    },
  };
  w.RVA_ENV = { supabaseUrl: 'https://test.invalid', supabaseKey: 'fixture' };
  w.supabase = { createClient: () => client };
  w.eval(read('member/nutrition/diary.js'));
  w.eval(read('member/nutrition/nutrition.js'));
  const root = w.document.getElementById('nutrition-feature');
  await tick();
  assert.match(root.textContent, /Training days/);
  root.querySelector('[data-nutrition="date"]').dispatchEvent(new w.Event('change'));
  account = 'b';
  onChange('SIGNED_IN', { user: { id: account } });
  assert.equal(root.childElementCount, 0);
  await loaded.promise;
  pending.resolve();
  await tick();
  assert.equal(a.calls.filter(call => call.name === 'get_my_client_nutrition').length, 2);
  assert.match(root.textContent, /No meal plan assigned/);
  assert.doesNotMatch(root.textContent, /Training days|Post-run lunch|Enjoy lunch after practice/);
});
