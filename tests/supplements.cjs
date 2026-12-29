'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');
const rows = require('../data/supplements.json');
const read = path => fs.readFileSync(path,'utf8');
const labels = read('js/supplements.js');
const schema = read('supabase/migrations/20261006164158_production_durable_content.sql');
const nutrients = [...schema.matchAll(/\('([^']+)','([^']+)','([^']+)','([^']+)',(?:true|false),\d+\)/g)]
  .map(([,nutrient_key,name,category,unit])=>({nutrient_key,name,category,unit}));
const tick = () => new Promise(resolve => setImmediate(resolve));

function setup(t, catalog=rows) {
  const {window:w} = new JSDOM('<main></main>', {url:'https://test.invalid/member/nutrition/',runScripts:'outside-only'});
  t.after(()=>w.close());
  w.HTMLElement.prototype.scrollIntoView=()=>{};
  w.eval(labels);
  w.fetch=async (path,options)=>{
    if (path==='/data/supplements.json') {
      assert.equal(options.credentials,'omit');
      return Response.json(catalog);
    }
    throw Error('USDA offline');
  };
  return w;
}

test('The public seed is searchable by brand, name, flavor, category and alias, with label units and active nutrient keys', async t=>{
  const w=setup(t), api=w.RVASupplements;
  assert.equal((await api.search('')).length,rows.length);
  assert.equal(nutrients.length,101);
  for (const row of rows) {
    const keys = Object.keys(row.nutrition);
    assert(!/^servings?$/i.test(row.serving_unit) || row.serving_size===1);
    assert(keys.every(key=>nutrients.some(item=>item.nutrient_key===key)));
    for (const term of [row.brand,row.name,row.category,row.brand+' '+row.name,...row.aliases||[]]) {
      assert((await api.search(term)).some(label=>label.id===row.id && label.supplement),term);
    }
    assert(api.summary(row).includes(row.grams_per_serving+' g'));
  }
  for(const category of ['Protein powder','Greens drink','Supplement']) assert(rows.some(r=>r.category===category));
  assert.equal((await api.search('*!')).length,0);
  assert.equal((await api.search('XYZ fish tacos')).length,0);
});

test('A new label is data only. Zero, missing values, bad records and a later retry remain distinct',async t=>{
  const w=setup(t);
  const seed={...rows[0],name:'New mix',brand:'Tést-Garden',id:'sample-new',nutrition:{fat_g:0,protein_g:12}};
  const api=w.RVASupplements;
  for(const invalid of [[seed,seed],[{...seed,id:null}],[{...seed,nutrition:{fat_g:-1}}],[{...seed,grams_per_serving:0}]]){
    w.fetch=async()=>Response.json(invalid);
    await assert.rejects(api.search('mix'));
  }
  w.fetch=async()=>Response.json([seed]);
  const [label]=await api.search('MIX test garden');
  assert.match(api.summary(label),/0 g fat/);
  assert.doesNotMatch(api.summary(label),/carbs|kcal/);
});

async function diary(t,code){
  const w=setup(t), root=w.document.querySelector('main'), writes=[];
  const client={
    auth:{getSession:async()=>({data:{session:{access_token:'synthetic'}}})},
    rpc:async(name,args)=>{
      if(name==='get_my_client_nutrition')return {data:{day:{items:[],totals:{},date:args.p_log_date,targets:nutrients},sources:{foods:[],recipes:[]},trends:[]}};
      if(name==='get_my_nutrition_library')return code?{error:{code}}:{data:{foods:[],recent:[]}};
      if(name==='get_my_meal_templates'||name==='search_my_nutrition_foods')return {data:[]};
      writes.push({name,args:structuredClone(args)});
      return {data:'saved'};
    }
  };
  w.eval(read('member/nutrition/personal-foods.js'));
  w.eval(read('member/nutrition/diary.js'));
  w.RVAClientNutrition.mount({root,client,initialDate:'2026-12-29'});
  await tick();
  const n=key=>root.querySelector('[data-nutrition="'+key+'"]');
  const p=key=>root.querySelector('[data-personal="'+key+'"]');
  return {w,n,p,writes};
}

test('A half portion by gram weight scales once and a saved greens drink uses label servings when USDA fails',async t=>{
  const {n,writes}=await diary(t);
  const greens=rows.find(r=>r.category==='Greens drink');
  async function choose(){
    n('search').value=greens.brand+' '+greens.name;
    n('search-form').requestSubmit();
    await tick();
    n('results').querySelector('button').click();
    n('slot').value='lunch';
  }
  await choose();
  n('unit').selectedIndex=1;
  n('quantity').value=greens.grams_per_serving/2;
  n('log-form').requestSubmit();
  await tick();
  const saved=writes[0].args;
  assert.equal(saved.p_basis,'serving');
  assert.equal(saved.p_quantity,0.5);
  assert.equal(saved.p_meal_slot,'lunch');
  assert.equal(saved.p_label,greens.brand+' · '+greens.name);
  assert.deepEqual(saved.p_nutrients,greens.nutrition);
  await choose();
  n('mode').value='fixed';
  n('log-form').requestSubmit();
  await tick();
  assert.equal(writes[1].args.p_source_type,'manual');
  assert.equal(writes[1].args.p_quantity,1);
});

for(const code of [null,'PGRST202','42501'])test('Recipe ingredient retains the brand and correct serving basis for '+(code||'the private library'),async t=>{
  const {n,p,writes}=await diary(t,code);
  if(code==='42501'){
    assert(p('actions').hidden);
    assert.equal(writes.length,0);
    return;
  }
  const powder=rows.find(row=>row.category==='Protein powder');
  p('new-recipe').click();
  p('ingredient-search').querySelector('input').value=powder.name;
  p('ingredient-search').requestSubmit();
  await tick();
  p('matches').querySelector('button').click();
  const form=p('recipe-form');
  form.elements.namedItem('title').value='Protein smoothie';
  form.elements.namedItem('yield').value=2;
  form.requestSubmit();
  await tick();
  if(!code){
    assert.equal(writes[0].name,'save_my_personal_food');
    const item=writes[0].args.p_food.ingredients[0];
    assert.equal(item.name,powder.brand+' · '+powder.name);
    assert.deepEqual(item.nutrition,powder.nutrition);
    assert.equal(item.quantity,1);
  }else{
    assert.equal(writes.length,0);
    n('log-form').requestSubmit();
    await tick();
    assert.equal(writes[0].args.p_label,'Protein smoothie');
    assert(writes[0].args.p_note.includes(powder.brand));
    assert.equal(writes[0].args.p_nutrients.protein_g,powder.nutrition.protein_g/2);
    assert.equal(writes[0].args.p_basis,'serving');
  }
});
