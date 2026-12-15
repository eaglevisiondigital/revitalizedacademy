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
