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

function enableFoodSearch(w) {
  w.HTMLDialogElement.prototype.showModal = function() { this.open = true; };
  w.HTMLDialogElement.prototype.close = function() { this.open = false; };
  w.eval(read('member/nutrition/food-search.js'));
}

test('search filters all sources and keeps a delayed response out of the next category and account', async t => {
  const pending = [];
  const {root, el, dispose, w} = await fixture(t,(client, w) => {
    enableFoodSearch(w);
    const base = client.rpc;
    client.rpc = (name,args) => {
      if (name === 'browse_my_usda_foods') return new Promise(resolve => pending.push({args,resolve}));
      if (name === 'search_my_nutrition_foods') return {data:[
        {id:'A',name:'Apple',brand:'Orchard',category:'Vegetables & Fruits'},
        {id:'B',name:'Salmon',brand:'Orchard',category:'Fish & Seafood'},
      ]};
      return base(name,args);
    };
  });
  el('browse').click();
  const search = root.querySelector('.rvan-food-browser');
  const results = search.querySelector('[data-food=results]');
  const categories = [...search.querySelectorAll('[data-food=categories] button')];
  assert.deepEqual(categories.map(button => button.textContent), ['All','Favorites','Vegetables & Fruits',
    'Meat & Animal Products','Fish & Seafood','Grains & Legumes','Nuts & Seeds','Fats & Oils',
    'Herbs & Spices','Natural Sweeteners','Supplements','Processed','Ultra-Processed','Recipes','Whole foods','Processed foods','Packaged foods','Drinks']);
  search.querySelector('input').value = 'Orchard';
  categories[2].click();
  categories[4].click();
  assert.equal(pending[0].args.p_query, 'Orchard');
  assert.ok(pending[0].args.p_terms.includes('apple'));
  assert.ok(pending[1].args.p_terms.includes('salmon'));
  pending[1].resolve({data:[]});
  await tick();
  assert.match(results.textContent, /Orchard · Salmon/);
  assert.doesNotMatch(results.textContent, /Apple/);
  pending[0].resolve({data:[{id:'usda:1',fdc_id:1,name:'Apple'}]});
  await tick();
  assert.doesNotMatch(results.textContent, /Apple/);
  categories[3].click();
  w.dispatchEvent(new w.CustomEvent('rva:local-day'));
  dispose();
  pending[2].resolve({data:[{id:'usda:2',fdc_id:2,name:'Test private'}]});
  await tick();
  assert.equal(root.childElementCount,0);
  assert.equal(results.childElementCount,0);
  assert.equal(search.open,false);
});

test('only a missing browse function falls back to the older provider, never an access denial', async t => {
  for (const code of ['PGRST202','42501']) {
    let calls = 0;
    const {root,el} = await fixture(t,(client,w) => {
      enableFoodSearch(w);
      const base = client.rpc;
      client.rpc = (name,args) => name === 'browse_my_usda_foods' ? {error:{ code }} : base(name,args);
      w.fetch = async () => {
        calls++;
        return {ok:true,json:async () => ({ foods:[{id:'usda:100',fdc_id:100,name:'Apple'}] })};
      };
    });
    el('search').value = 'apple';
    el('search-form').querySelector('button').click();
    await tick();
    assert.equal(calls, code === 'PGRST202' ? 1 : 0);
    assert.equal(root.querySelectorAll('[data-food=results] article').length, calls);
  }
});

test('older diaries can find their saved meals in Favorites unless library access is denied', async t => {
  for (const code of ['PGRST202', '42501']) {
    const {root,el,client} = await fixture(t, (client,w) => {
      enableFoodSearch(w);
      w.eval(read('member/nutrition/personal-foods.js'));
      client.templates.push({id:'lunch', label:'Apple and rice', quantity:1.5, meal_slot:'lunch', weekdays:[], available:true});
      const base = client.rpc;
      client.rpc = (name,args) => name === 'get_my_nutrition_library' ? {error:{code}} : base(name,args);
    });
    el('browse').click();
    root.querySelector('[data-food=categories] button:nth-child(2)').click();
    const results = root.querySelector('[data-food=results]');
    if (code === 'PGRST202') {
      assert.match(results.textContent, /Apple and riceLunch · 1.5/);
      results.querySelector('button').click();
      await tick();
      assert.equal(client.diary[0].meal_slot,'lunch');
      assert.equal(client.diary[0].quantity,1.5);
    } else {
      assert.equal(results.childElementCount,0);
    }
  }
});

test('Water accepts fractional liters and US cups with the same 10 L cap',async t=>{
  const {el,change,client}=await fixture(t);
  for(const [unit,value,expected] of [['l','1.5',1500],['cup','1',236.588237],['cup','0.5',118.294118],['l','0.005',5]]){
    el('add-water').click();
    change('water-unit',unit);
    const input=el('water-amount');
    input.value=unit==='l'?'10.01':'43';
    assert.equal(input.checkValidity(),false);
    input.value=value;
    assert.equal(input.checkValidity(),true);
    const before=client.diary.length;
    el('water-form').querySelector('button').click();
    await tick();
    assert.equal(client.diary.length,before+1);
    assert.equal(client.diary.at(-1).nutrients.water_g,expected);
  }
});

async function descriptorSearch(t, data) {
  const queries=[];
  const {root,el,w}=await fixture(t,(client,w)=>{
    enableFoodSearch(w);
    const original=client.rpc;
    client.rpc=(name,args)=>{
      if(name==='browse_my_usda_foods'){
        queries.push([args.p_query,args.p_offset]);
        return data(args.p_query,args.p_offset);
      }
      if(name==='search_my_nutrition_foods')return {data:[{id:'other',name:'Organic sour cream'}]};
      return original(name,args);
    };
  });
  el('browse').click();
  const dialog=root.querySelector('.rvan-food-browser');
  const input=dialog.querySelector('input[type=search]');
  const results=dialog.querySelector('[data-food=results]');
  const search=async term=>{
    input.value=term;
    dialog.querySelector('form').requestSubmit();
    await tick();
    return [...results.querySelectorAll('article')].map(el=>el.dataset.fdcId);
  };
  return {search,queries,dialog,results,w};
}
const tartarFoods=[
  {id:'usda:1',fdc_id:1,name:'Cream of tartar'},
  {id:'usda:2',fdc_id:2,name:'Leavening agents, cream of tartar'},
];
const unrelated={id:'usda:3',fdc_id:3,name:'Organic sour cream with tartar sauce'};

test('organic cream of tartar keeps the food identity when the descriptor has no match', async t=>{
  const h=await descriptorSearch(t,q=>({data:q.startsWith('organic')?[unrelated]:tartarFoods}));
  const base=await h.search('cream of tartar');
  const organic=await h.search('organic cream of tartar');
  console.log('Base and descriptor result IDs',base,organic);
  assert.deepEqual(base,['1','2']);
  assert.deepEqual(organic,base);
  assert.match(h.dialog.querySelector('[role=status]').textContent,/not confirmed/i);
  assert.doesNotMatch(h.results.textContent,/sour cream/i);
});

test('organic matches narrow the list and exclude other foods or brand-only organic claims',async t=>{
  const exact={id:'usda:4',fdc_id:4,name:'Cream of Tartar, Organic'};
  const h=await descriptorSearch(t,()=>({data:[{...tartarFoods[0],brand:'Organic Valley'},unrelated,exact]}));
  assert.deepEqual(await h.search(' Organic  CREAM of Tartar '),['4']);
  assert.deepEqual(await h.search('cream of tartar organic'),['4']);
  assert.equal(h.queries.length,2);
});

test('descriptor fallback never retries a denied lookup',async t=>{
  const h=await descriptorSearch(t,()=>({error:{code:'42501'}}));
  assert.deepEqual(await h.search('organic cream of tartar'),[]);
  assert.equal(h.queries.length,1);
  assert.match(h.dialog.querySelector('[role=status]').textContent,/unavailable/);
});

test('More results keeps the base search and disclosure, then resets for a new query',async t=>{
  const page=Array.from({length:25},(_,i)=>({id:'usda:'+i,fdc_id:i+1,name:'Cream of tartar '+i}));
  const h=await descriptorSearch(t,(q,offset)=>({data:q==='cream of tartar'?page.slice(offset):[]}));
  assert.equal((await h.search('organic cream of tartar')).length,24);
  h.dialog.querySelector('[data-food=more]').click();
  await tick();
  assert.equal(h.results.childElementCount,25);
  assert.match(h.dialog.querySelector('[role=status]').textContent,/organic status not confirmed/i);
  assert.deepEqual(h.queries.at(-1),['cream of tartar',24]);
  await h.search('cream of tartar');
  assert.doesNotMatch(h.dialog.querySelector('[role=status]').textContent,/organic status not confirmed/i);
});

test('do not discard allergy restrictions or treat non-organic as organic',async t=>{
  const h=await descriptorSearch(t,()=>({data:[{...tartarFoods[0],name:'Non-organic cream of tartar'}]}));
  await h.search('organic cream of tartar');
  assert.match(h.dialog.querySelector('[role=status]').textContent,/organic status not confirmed/i);
  assert.deepEqual(await h.search('gluten free cream of tartar'),[]);
  assert.equal(h.queries.at(-1)[0],'gluten free cream of tartar');
});
