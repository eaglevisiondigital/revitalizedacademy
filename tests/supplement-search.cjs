'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {JSDOM} = require('jsdom');
const labels = require('../data/supplements.json');
const read = path => fs.readFileSync(path, 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
const targets = [...new Set(labels.flatMap(row => Object.keys(row.nutrition)))].map(nutrient_key =>
  ({nutrient_key, name:nutrient_key, unit:nutrient_key.split('_').at(-1)}));

async function diary(t, {initial='', offline=false}={}) {
  const dom = new JSDOM(read('member/nutrition/index.html'), {
    url:'https://example.invalid/member/nutrition/'+initial, runScripts:'outside-only'
  });
  const w=dom.window;
  w.HTMLElement.prototype.scrollIntoView=()=>{};
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  w.HTMLDialogElement.prototype.close=function(){this.open=false;};
  w.fetch=async url=>{
    assert.equal(url,'/data/supplements.json');
    if(offline) throw Error('offline');
    return Response.json(labels);
  };
  const writes=[], browse=[];
  const client={rpc:async (name,args={})=>{
    if(name==='get_my_client_nutrition') return {data:{
      day:{items:[],totals:{},date:args.p_log_date,targets},sources:{foods:[],recipes:[]},trends:[]
    }};
    if(name==='get_my_nutrition_library') return {data:{foods:[{
      id:'my-favorite',kind:'favorite',name:'Favorite fruit',nutrition:{energy_kcal:95}
    }],recent:[]}};
    if(name==='get_my_meal_templates'||name==='search_my_nutrition_foods')return {data:[]};
    if(name==='browse_my_usda_foods'){
      browse.push(args.p_offset);
      const many=args.p_query==='whey';
      return {data:many ? Array.from({length:args.p_offset ? 1 : 25},(_,i)=>({
        name:'Whey drink',id:'usda:'+(i+args.p_offset+1),fdc_id:i+args.p_offset+1,
        nutrition:{energy_kcal:100},serving_size:100,serving_unit:'g'
      })) : []};
    }
    writes.push({name,args:structuredClone(args)});
    return {data:'saved'};
  }};
  for(const file of ['js/supplements.js','member/nutrition/food-search.js','member/nutrition/personal-foods.js','member/nutrition/diary.js'])
    w.eval(read(file));
  const root=w.document.querySelector('#nutrition-feature');
  const dispose=w.RVAClientNutrition.mount({root,client,initialDate:'2026-12-29'});
  t.after(()=>{ dispose(); w.close(); });
  const n=key=>root.querySelector('[data-nutrition="'+key+'"]');
  const f=key=>root.querySelector('[data-food="'+key+'"]');
  const dialog=root.querySelector('.rvan-food-browser');
  const categories=[...f('categories').children];
  const results=f('results');
  const search=async (term,category='All')=>{
    dialog.querySelector('input').value=term;
    categories.find(button=>button.textContent===category).click();
    await tick();
  };
  await tick();
  return {n,f,results,dialog,categories,search,writes,browse};
}

test('The food filters preserve favorites and USDA paging without duplicating label products',async t=>{
  const {n,f,search,results,categories,browse}=await diary(t);
  n('browse').click();
  assert.deepEqual(categories.slice(0,2).map(c=>c.textContent),['All','Favorites']);
  assert(categories.some(c=>c.textContent==='Whole foods'));
  await search('','Supplements');
  assert.equal(results.children.length,labels.length);
  await search('','Favorites');
  assert.equal(results.children.length,1);
  assert.match(results.textContent,/Favorite fruit/);
  await search('','Herbs & Spices');
  assert.doesNotMatch(results.textContent,/Power Greens/);
  await search('whey');
  assert.match(results.textContent,/Pure Protein · 100% Whey, Rich Chocolate/);
  assert.equal(results.querySelectorAll('[data-fdc-id]').length,24);
  f('more').click();
  await tick();
  assert.deepEqual(browse.slice(-2),[0,24]);
  assert.equal(results.querySelectorAll('[data-fdc-id]').length,25);
  assert.equal(results.querySelectorAll('[data-catalog-id="dsld-337368"]').length,1);
});

test('The Detox shortcut and quick add keep the brand, label serving, active meal and date',async t=>{
  const {f,results,search,dialog,writes}=await diary(t,{initial:'?slot=supplement#food-search'});
  assert(dialog.open);
  assert.equal(f('slot').value,'supplement');
  assert.equal(f('categories').querySelector('[aria-pressed=true]').textContent,'Supplements');
  await search('NuMedica mint','Supplements');
  assert.equal(results.children.length,1);
  assert.match(results.textContent,/1 scoop \(10 g\).*1 g protein.*9 g carbs.*45 kcal/);
  assert.equal(results.textContent.match(/kcal/g).length,1);
  f('slot').value='lunch';
  results.querySelector('article button:last-child').click();
  await tick();
  const {name,args}=writes[0];
  assert.equal(name,'log_my_client_nutrition_snapshot');
  assert.equal(args.p_label,'NuMedica · Power Greens, Refreshing Mint');
  assert.equal(args.p_meal_slot,'lunch');
  assert.equal(args.p_log_date,'2026-12-29');
  assert.equal(args.p_basis,'serving');
  assert.equal(args.p_quantity,1);
  assert.deepEqual(args.p_nutrients,labels.find(l=>l.id==='dsld-323678').nutrition);
});

test('Save a meal with a powder by alias and preserve its exact label nutrients',async t=>{
  const {n,f,search,results,writes}=await diary(t);
  n('save-slot').click();
  await search('ON whey double rich');
  assert.equal(results.children.length,1);
  results.querySelector('article button:last-child').click();
  assert.equal(writes.length,0);
  assert.match(f('total').textContent,/120 kcal.*24 g protein/);
  f('commit').click();
  await tick();
  const {name,args}=writes[0];
  assert.equal(name,'save_my_meal_template');
  assert.equal(args.p_source_type,'manual');
  assert.equal(args.p_quantity,1);
  assert.equal(args.p_nutrients.energy_kcal,120);
  assert.equal(args.p_nutrients.protein_g,24);
  assert.match(args.p_note,/NIH label #308405/);
});

test('Missing supplement data leaves ordinary food search and favorites usable',async t=>{
  const {n,search,results}=await diary(t,{offline:true});
  n('browse').click();
  await search('whey');
  assert.equal(results.querySelectorAll('[data-fdc-id]').length,24);
  await search('','Favorites');
  assert.match(results.textContent,/Favorite fruit/);
});

test('Supplement brand filters preserve the requested brands and show each label exactly once',async t=>{
  const {n,f,results,search,writes}=await diary(t);
  n('browse').click();
  await search('','Supplements');
  const filter=f('brand');
  const options=[...filter.options].map(o=>o.value).filter(Boolean);
  assert.deepEqual(options.slice(0,8),['Avena Originals','BiOptimizers','Silverceuticals','Z!nt','Terrasole','Lifewise.biz','Genuine Health','Purdyme']);
  assert.equal(options.length,new Set(options).size);
  for (const name of new Set(labels.map(label=>label.brand))) {
    assert(options.includes(name));
    filter.value=name;
    filter.onchange();
    await tick();
    const rows=labels.filter(label=>label.brand===name);
    assert.deepEqual([...results.children].map(el=>el.dataset.catalogId),rows.map(row=>row.id));
    for (const row of rows) assert(results.textContent.includes(name+' · '+row.name));
  }
  assert.equal(writes.length,0);
});
