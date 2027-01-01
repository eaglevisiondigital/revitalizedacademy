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

test('More options opens the collapsed photo, barcode and manual panel from search',async t=>{
  const {n,find}=await fixture(t);
  const tools=n('more-tools');
  assert.equal(tools.open,false);
  for(const key of ['meal-capture','barcode','manual','log-form'])assert(tools.contains(n(key)));
  find('[data-hot=food]').click();
  find('[data-food=options]').click();
  assert.equal(find('.rvan-food-browser').open,false);
  assert.equal(tools.open,true);
});

test('Daily profile follows the diary, starts open and water shows the assigned goal', async t=>{
  const {n,w}=await fixture(t,{intercept:(name,args)=>{
    if(name==='get_my_client_nutrition')return {data:{
      day:{date:args.p_log_date,items:[],targets:[{nutrient_key:'water_g',name:'Water',target:2000,source:'coach'}],
        totals:{water_g:2500}},sources:{foods:[],recipes:[]},trends:[]}};
  }});
  assert(n('diary-list').compareDocumentPosition(n('full-profile')) & w.Node.DOCUMENT_POSITION_FOLLOWING);
  assert(n('diary-list').compareDocumentPosition(n('summary')) & w.Node.DOCUMENT_POSITION_FOLLOWING);
  assert(n('full-profile').querySelector('details').open);
  assert.match(n('water-total').textContent,/125%/);
  const meter=n('water-total').querySelector('progress');
  assert.equal(meter.max,2000);
  assert.equal(meter.value,2000);
});

test('A reference value never becomes a water goal',async t=>{
  const {n}=await fixture(t,{intercept:(name,args)=>{
    if(name==='get_my_client_nutrition')return {data:{
      day:{date:args.p_log_date,items:[],targets:[{nutrient_key:'water_g',name:'Water',target:2500,source:'program_reference'}],
        totals:{water_g:0}},sources:{foods:[],recipes:[]},trends:[]}};
  }});
  assert.equal(n('water-total').querySelector('progress'),null);
  assert.match(n('water-total').textContent,/No daily water target/);
});

test('Entries expand on demand, show zero and missing nutrients, and save scoped edits',async t=>{
  const item={id:'abc',meal_slot:'breakfast',note:'first',can_remove:true,label:'Toast',quantity:1,
    serving_quantity:1,serving_unit:'slice',nutrients:{energy_kcal:90,protein_g:0}};
  const {find,calls}=await fixture(t,{items:[item,{...item,id:'readonly',can_remove:false}],
    intercept:name=>name==='edit_my_diary_entry'?{data:true}:undefined});
  const rows=find('[data-nutrition=diary-list]').querySelectorAll('.rvan-diary-item');
  for (const row of rows) {
    assert.equal(row.open,false);
    const toggled=new Promise(resolve=>row.addEventListener('toggle',resolve,{once:true}));
    row.querySelector('summary').click();
    await toggled;
    assert.match(row.querySelector('.rvan-nutrient-list').textContent,/protein_g0/);
    assert.match(row.querySelector('.rvan-nutrient-list').textContent,/No data/);
  }
  assert.equal(rows[1].querySelector('form'),null);
  const form=rows[0].querySelector('form');
  form.querySelector('input').value='1.5';
  form.querySelector('select').value='lunch';
  form.querySelector('textarea').value='second';
  form.requestSubmit();
  await tick();
  assert.deepEqual(calls.find(c=>c.name==='edit_my_diary_entry').args,{
    p_id:'abc',p_date:day,p_previous_quantity:1,p_previous_slot:'breakfast',p_previous_note:'first',
    p_quantity:1.5,p_slot:'lunch',p_note:'second'});
});

test('Search defaults to history, switches to recipes and filters foods or supplement brands',async t=>{
  const {find,w}=await fixture(t,{intercept:name=>{
    if(name==='get_my_nutrition_library')return {data:{foods:[bowl],recent:[
      {id:'fruit',name:'Pear',nutrition:{energy_kcal:80}},
      {id:'soup',name:'Pea soup',is_recipe:true,nutrition:{energy_kcal:160}}]}};
    if(name==='browse_my_usda_foods')return {data:[]};
    if(name==='get_my_client_nutrition')return {data:{day:{date:day,items:[],targets:[],totals:{}},
      sources:{recipes:[{id:recipeId,title:'Garden salad'}],foods:[
        {id:'1',name:'Apple',category:'Whole foods'},{id:'2',name:'Iced tea'},
        {id:'5',name:'Pickled onion'},{id:'6',name:'Cereal',barcode:'12345678'},
        {id:'3',name:'Capsules',brand:'Brand X'},{id:'4',name:'Capsules',brand:'Brand Y'}]},trends:[]}};
  }});
  find('[data-hot=food]').click();
  const results=find('[data-food=results]');
  assert.match(results.textContent,/Pear.*Pea soup/);
  assert.doesNotMatch(results.textContent,/Garden salad/);
  async function change(key,value){
    const control=find('[data-food='+key+']');
    control.value=value;control.dispatchEvent(new w.Event('change'));await tick();
  }
  await change('group','Recipes');
  assert.match(results.textContent,/Garden salad/);
  assert.match(results.textContent,/Berry bowl/);
  assert.doesNotMatch(results.textContent,/Apple/);
  await change('group','Foods');
  assert.doesNotMatch(results.textContent,/Garden salad|Capsules/);
  for(const [group,food] of [['Whole foods','Apple'],['Processed foods','Pickled onion'],['Packaged foods','Cereal']]){
    await change('filter',group);
    assert.match(results.textContent,new RegExp(food));
    assert.doesNotMatch(results.textContent,/Garden salad|Capsules/);
  }
  await change('filter','Drinks');
  assert.match(results.textContent,/Iced tea/);
  assert.doesNotMatch(results.textContent,/Apple/);
  await change('group','Supplements');
  await change('brand','Brand Y');
  assert.match(results.textContent,/Brand Y/);
  assert.doesNotMatch(results.textContent,/Brand X/);
});
