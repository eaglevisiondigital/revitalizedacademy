'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const read = file => fs.readFileSync(path.join(__dirname,'../member/nutrition',file),'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
const day = '2026-12-30';
const recipeId = '00000000-0000-4000-8000-000000000004';
const bowl = {
  name:'Berry bowl', id:'custom', kind:'recipe', yield:4, nutrition:{energy_kcal:75},
  ingredients:[
    {name:'Berries',quantity:2,nutrition:{energy_kcal:50,protein_g:0}},
    {name:'Yogurt',quantity:1,nutrition:{energy_kcal:200}},
  ],
};

async function fixture(t, {items=[], personal=[], intercept}={}) {
  const dom = new JSDOM(read('index.html'),{url:'https://example.invalid/member/nutrition/',runScripts:'outside-only'});
  const w = dom.window;
  t.after(()=>w.close());
  w.HTMLDialogElement.prototype.showModal=function(){ this.open=true; };
  w.HTMLDialogElement.prototype.close=function(){ this.open=false; };
  w.HTMLElement.prototype.scrollIntoView=()=>{};
  const root=w.document.getElementById('nutrition-feature');
  const find=selector=>root.querySelector(selector);
  const n=key=>find('[data-nutrition="'+key+'"]');
  const calls=[];
  const targets=['energy_kcal','protein_g','water_g'].map(nutrient_key=>({nutrient_key,name:nutrient_key}));
  const client={async rpc(name,args){
    calls.push({name,args:structuredClone(args)});
    const custom = intercept?.(name,args);
    if(custom) return custom;
    if(name==='get_my_client_nutrition') return {data:{
      day:{date:args.p_log_date,items,targets,totals:{}},sources:{foods:[],recipes:[
        {id:recipeId,title:'Garden salad'},{id:'retired',title:'Unavailable',can_log:false}
      ]},trends:[],
    }};
    if(name==='get_my_nutrition_library') return {data:{foods:personal,recent:[]}};
    if(name==='get_my_meal_templates' || name==='browse_my_usda_foods') return {data:[]};
    if(name==='log_my_client_nutrition_item'||name==='log_my_client_nutrition_snapshot'){
      items.push({meal_slot:args.p_meal_slot,note:args.p_note,label:args.p_label||'Garden salad',quantity:args.p_quantity,serving_quantity:1});
      return {data:args.p_request_id||'saved'};
    }
    throw Error(name);
  }};
  for(const file of ['food-search.js','personal-foods.js','diary.js']) w.eval(read(file));
  const renders=[];
  w.RVANutritionHighlights={render(el,day,access){renders.push({el,day,access});}};
  const dispose=w.RVAClientNutrition.mount({root,client,initialDate:day,userId:'member'});
  await tick();
  return {find,n,w,calls,items,renders,dispose,writes:()=>calls.filter(c=>c.name.startsWith('log_'))};
}

test('Four diary shortcuts use the existing dated water, recipe, food and supplement flows',async t=>{
  const {find,n,calls,writes,renders,dispose}=await fixture(t);
  const hot=name=>find('[data-hot="'+name+'"]').click();
  assert.equal(renders[0].day.date,day);
  assert.equal(renders[0].el,n('highlights'));
  assert.equal(renders[0].access.isCurrent(),true);
  hot('water');
  assert.equal(n('water-form').hidden,false);
  n('water-amount').value='220';
  n('water-form').querySelector('button').click();
  await tick();
  assert.deepEqual(writes()[0].args.p_nutrients,{water_g:220});
  assert.equal(renders[0].access.isCurrent(),false);
  hot('meal');
  assert.equal(n('meal-picker').open,true);
  find('[data-meal-recipe]').click();
  await tick();
  assert.equal(writes()[1].args.p_source_id,recipeId);
  hot('food');
  assert.equal(find('.rvan-food-browser').open,true);
  assert.equal(find('[data-food=categories] [aria-pressed=true]').textContent,'All');
  find('[data-food=close]').click();
  hot('supplement');
  assert.equal(find('[data-food=slot]').value,'supplement');
  assert.equal(find('[data-food=categories] [aria-pressed=true]').textContent,'Supplements');
  assert.ok(calls.find(c=>c.name==='browse_my_usda_foods').args.p_terms.includes('supplement'));
  assert.ok(writes().every(c=>c.args.p_log_date===day));
  dispose();
  assert.equal(renders.at(-1).access.isCurrent(),false);
});

test('Each meal plus logs one serving to the chosen category. A named lunch regroups after reload.',async t=>{
  const {n,find,writes,items}=await fixture(t);
  for(const slot of ['breakfast','lunch','dinner','snack','supplement','other']){
    find('[data-meal-add="'+slot+'"]').click();
    assert.equal(n('meal-select').value,slot);
    assert.equal(find('[data-meal-recipe=retired]'),null);
    const action=find('[data-meal-recipe]');
    action.click();
    action.click();
    await tick();
    assert.deepEqual(writes().at(-1).args,{
      p_log_date:day,p_meal_slot:slot,p_quantity:1,p_source_type:'recipe',
      p_source_id:recipeId,p_custom_label:null,p_note:null,
    });
  }
  assert.equal(writes().length,6);
  n('add-type').click();
  n('type-name').value='  lUNch  ';
  n('type-form').querySelector('button').click();
  assert.match(n('type-error').textContent,/new meal name/);
  n('type-name').value='Lunch 2';
  n('type-slot').value='lunch';
  n('type-form').querySelector('button').click();
  find('[data-meal-add="lunch:Lunch 2"]').click();
  find('[data-meal-recipe]').click();
  await tick();
  assert.equal(writes().length,7);
  assert.equal(writes().at(-1).args.p_meal_slot,'lunch');
  assert.equal(writes().at(-1).args.p_note,'Meal · Lunch 2');
  const reopened=await fixture(t,{items});
  assert.ok(reopened.find('[data-meal-add="lunch:Lunch 2"]'));
  const headings=[...reopened.n('diary-list').querySelectorAll('h4')].map(n=>n.textContent);
  assert.equal(headings.filter(h=>h==='Lunch 2').length,1);
  assert.equal(headings.filter(h=>h==='Lunch').length,1);
});

test('One tap can add all measured ingredients for a serving. An interrupted save retries only the unconfirmed ingredient.',async t=>{
  let stopped=false;
  const {n,find,writes}=await fixture(t,{personal:[bowl],intercept(name,args){
    if(name==='log_my_client_nutrition_snapshot'&&args.p_label==='Yogurt'&&!stopped){
      stopped=true;
      return {error:{code:'TIMEOUT'}};
    }
  }});
  find('[data-meal-add=dinner]').click();
  find('[data-meal-ingredients]').click();
  await tick();
  assert.equal(writes().length,2);
  assert.match(n('meal-status').textContent,/Retry/);
  find('[data-meal-ingredients]').click();
  await tick();
  const [fruit,dairy,retry]=writes().map(c=>c.args);
  assert.equal(writes().length,3);
  assert.equal(fruit.p_quantity,.5);
  assert.equal(dairy.p_quantity,.25);
  assert.deepEqual(dairy,retry);
  assert.notEqual(fruit.p_request_id,dairy.p_request_id);
  assert.deepEqual(fruit.p_nutrients,{energy_kcal:50,protein_g:0});
  assert.deepEqual(dairy.p_nutrients,{energy_kcal:200});
  assert.ok(writes().every(c=>c.args.p_meal_slot==='dinner'&&c.args.p_log_date===day));
  assert.equal(n('meal-picker').open,false);
});

test('Changing date or leaving the account invalidates any open recipe choice',async t=>{
  const {find,n,writes,dispose}=await fixture(t);
  find('[data-meal-add=breakfast]').click();
  const old=find('[data-meal-recipe]');
  n('next').click();
  await tick();
  assert.equal(n('meal-picker').open,false);
  old.click();
  find('[data-meal-add=breakfast]').click();
  const current=find('[data-meal-recipe]');
  dispose();
  current.click();
  assert.equal(writes().length,0);
});
