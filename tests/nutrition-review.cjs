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

test('search combines verified hits by relevance, keeps imported order and leaves unverified foods last', async t => {
  const { el, client, w } = await fixture(t);
  const rpc = client.rpc;
  const local = [
    { id: '1', name: 'Apple pie', source_verified: true },
    { id: '2', name: 'Apple', source_verified: false },
    { id: '3', name: 'Crackers', brand: 'Apple Mills', nutrition_available: true },
    { id: '4', name: 'Apple', nutrition_available: true },
  ];
  client.rpc = (name, params) => name === 'search_my_nutrition_foods' ? { data: local } : rpc(name, params);
  const found = ['Apples, raw', 'Apples, Fuji, with skin, raw'].map((name, i) =>
    ({ name, id: 'usda:' + (i+1), fdc_id: i+1, source_version: 'fixture' }));
  w.fetch = async () => ({ ok: true, json: async () => ({ foods: found }) });
  el('search').value = 'APPLE';
  el('search-form').querySelector('button').click();
  await tick();
  assert.deepEqual([...el('results').querySelectorAll('strong')].map(row => row.textContent),
    ['Apple', 'Apples, raw', 'Apples, Fuji, with skin, raw', 'Apple pie', 'Apple Mills · Crackers', 'Apple']);
});

test('a shared word in the maker and food names does not turn a generic search into a brand request', async t => {
  const { el, client, w } = await fixture(t);
  const rpc = client.rpc;
  for (const [query, brand, name, generic] of [
    ['greek yogurt', 'The Greek Gods', 'Greek yogurt', 'Yogurt, Greek, plain'],
    ['brown rice', 'RiceSelect', 'Jasmati brown rice', 'Rice, brown, cooked'],
    ['apple juice', 'Apple & Eve', 'Juice', 'Apple juice, unsweetened'],
  ]) {
    const local = [{ id: '1', name, brand, source_verified: true }];
    client.rpc = (method, params) => method === 'search_my_nutrition_foods' ? { data: local } : rpc(method, params);
    const foods = [{ id: 'usda:1', fdc_id: 1, name: generic, source_version: 'fixture' }];
    w.fetch = async () => ({ ok: true, json: async () => ({ foods }) });
    el('search').value = query;
    el('search-form').querySelector('button').click();
    await tick();
    assert.deepEqual([...el('results').querySelectorAll('strong')].map(row => row.textContent),
      [generic, brand + ' · ' + name], query);
  }
});

test('an explicit brand and partial product outrank ingredient matches even when USDA is unavailable', async t => {
  const { el, client, w } = await fixture(t);
  const rpc = client.rpc;
  const local = [
    { id: '1', name: 'Breakfast parfait', source_verified: true },
    { id: '2', name: 'Greek yogurt', brand: 'Hilltop', source_verified: true },
  ];
  client.rpc = (name, params) => name === 'search_my_nutrition_foods' ? { data: local } : rpc(name, params);
  w.fetch = async () => ({ ok: false });
  el('search').value = 'hilltop greek yog';
  el('search-form').querySelector('button').click();
  await tick();
  assert.equal(el('results').querySelector('strong').textContent, 'Hilltop · Greek yogurt');
  assert.match(el('find-status').textContent, /temporarily unavailable/);
});
