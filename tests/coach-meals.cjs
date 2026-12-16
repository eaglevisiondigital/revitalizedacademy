'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {readFileSync}=require('node:fs');
const {JSDOM}=require('jsdom');
const read=name=>readFileSync(path.join(process.env.RVA_REVIEW_ASSET_ROOT||path.join(__dirname,'..'),'portal',name),'utf8');
const section=new JSDOM(read('index.html')).window.document.getElementById('client-nutrition-review-section').outerHTML;
const turn=()=>new Promise(resolve=>setImmediate(resolve));
const meals='coach_get_client_meals';
const targets='admin_get_client_nutrition_targets';
const trends='admin_get_client_nutrition_trends';
const save='admin_set_client_nutrient_target';
const program='coach_add_client_meal';

function fixture(t){
  const w=new JSDOM(section+'<section id="panel"></section>',{runScripts:'outside-only'}).window;
  t.after(()=>w.close());
  const d=w.document;
  const controller=new w.AbortController();
  const permissions=new Set(['health.private.view','plan.override']);
  const calls=[],rpc={};
  function send(name,detail){d.dispatchEvent(new w.CustomEvent('ra:'+name,{detail}));}
  function change(selector,value){
    const input=d.querySelector(selector);
    input.value=value;
    input.dispatchEvent(new w.Event('change'));
  }
  const totals={protein_g:20,carbohydrate_g:30,fat_g:10,zinc_mg:0};
  const goals=[
    {name:'Protein',nutrient_key:'protein_g',unit:'g',minimum:18,target:25,maximum:30,source:'program'},
    {name:'Carbohydrate',nutrient_key:'carbohydrate_g',unit:'g',target:25,source:'coach'},
    {name:'Fat',nutrient_key:'fat_g',unit:'g',target:10,source:'coach'},
    {name:'Zinc',nutrient_key:'zinc_mg',unit:'mg',target:0,source:'coach'},
    {name:'Iron',nutrient_key:'iron_mg',unit:'mg',default_visible:false}
  ];
  rpc[meals]=args=>({data:{can_program:false,day:{date:args.p_day,totals,items:[
    {label:'Synthetic '+args.p_day,meal_slot:'breakfast',quantity:.5,serving_quantity:100,serving_unit:'g',nutrients:totals,note:'AI estimate'},
    {label:'Other item',meal_slot:'snack',nutrients:{fat_g:0}}
  ]}}});
  rpc[targets]=()=>({data:goals});
  rpc[trends]=args=>({data:{series:[
    {date:'2034-05-01',totals:{protein_g:0}},
    {date:'2034-05-02',totals:{fat_g:12}},
    {date:args.p_end_date,totals}
  ],logged_days:3,averages:{protein_g:10}}});
  w.RA_PORTAL={
    hasPermission:key=>permissions.has(key),
    showStatus:(node,text)=>{node.textContent=text;},
    authClient:{rpc(name,args){calls.push({name,args});return rpc[name](args);}}
  };
  for(const file of ['portal-nutrition-review.js','portal-coach-meals.js'])w.eval(read(file));
  const panel=d.querySelector('#panel');
  function open(){send('coach-programming-open',{action:'meals',contactId:'synthetic',signal:controller.signal,panel});}
  return {w,d,controller,permissions,calls,rpc,send,change,panel,open};
}

test('A denied Meals read never falls back to the drawer or loads target and trend data',async t=>{
  const h=fixture(t);
  h.rpc[meals]=()=>({error:{message:'Contact denied'}});
  h.open();
  await turn();
  assert.deepEqual(h.calls.map(call=>call.name),[meals]);
  assert.match(h.panel.textContent,/could not be loaded/);
  assert.equal(h.panel.querySelector('form').hidden,true);
  assert.equal(h.panel.querySelector('[data-coach-meals="diary"]').textContent,'');
  h.permissions.clear();
  h.change('#coach-meal-day','2034-05-09');
  assert.equal(h.calls.length,1);
});

test('A late target response from a stale day cannot restore data after a denied date',async t=>{
  const h=fixture(t);
  let release;
  h.rpc[targets]=()=>new Promise(resolve=>{release=resolve;});
  h.open();
  await turn();
  assert.doesNotMatch(h.panel.textContent,/Synthetic/);
  h.rpc[meals]=()=>({error:{message:'Contact denied'}});
  h.change('#coach-meal-day','2034-05-09');
  release({data:[]});
  await turn();
  assert.doesNotMatch(h.panel.textContent,/Synthetic/);
  assert.equal(h.panel.querySelector('#meal-nutrition-review-panel'),null);
});

test('Meal and macro math uses reported values, including zero, and counts only measured days',async t=>{
  const h=fixture(t);
  h.open();
  await turn();
  const row=h.panel.querySelector('.client-nutrition-target-row');
  assert.match(row.textContent,/20 g · Partial data · 80% of target · Within range/);
  assert.match(row.textContent,/Average 10 g · 2 of 3 logged days measured · 40% of current target · 1 of 2 within current range/);
  assert.match(h.panel.textContent,/Logged · 27.6% \/ 41.4% \/ 31%/);
  assert.match(h.panel.textContent,/Current targets · 34.5% \/ 34.5% \/ 31%/);
  assert.match(h.panel.textContent,/0.5 servings · 50 g/);
  assert.match(h.panel.textContent,/AI estimate/);
  assert.match(h.panel.textContent,/0 mg · Partial data · At target/);
  assert.doesNotMatch(h.panel.textContent,/Infinity|NaN/);
  h.panel.querySelector('[data-nutrition-days="30"]').click();
  await turn();
  h.change('#coach-meal-day','2034-05-09');
  await turn();
  assert.equal(h.calls.filter(c=>c.name===trends).at(-1).args.p_days,30);
  assert.equal(h.panel.querySelector('[data-nutrition-days].active').dataset.nutritionDays,'30');
});

test('A new micronutrient accepts bounds without a target and rejects blank and contradictory entries',async t=>{
  const h=fixture(t);
  let release;
  h.rpc[save]=()=>new Promise(resolve=>{release=resolve;});
  h.open();
  await turn();
  h.change('[aria-label="Add nutrient target"]','iron_mg');
  const min=h.panel.querySelector('[aria-label="Iron Min"]');
  const max=h.panel.querySelector('[aria-label="Iron Max"]');
  const button=min.closest('article').querySelector('button');
  button.click();
  min.value='10';max.value='5';
  button.click();
  assert.equal(h.calls.filter(c=>c.name===save).length,0);
  max.value='15';button.click();button.click();
  const writes=h.calls.filter(c=>c.name===save);
  assert.equal(writes.length,1);
  assert.deepEqual({...writes[0].args},{p_contact_id:'synthetic',p_nutrient_key:'iron_mg',p_minimum:10,p_target:null,p_maximum:15});
  h.controller.abort();
  release({data:'target-id'});
  await turn();
  assert.equal(h.calls.filter(c=>c.name===meals).length,1);
  assert.equal(h.panel.querySelector('[data-coach-meals="diary"]').textContent,'');
});

test('Refresh synchronously clears drafts and private results, then rechecks write access',async t=>{
  const h=fixture(t);
  h.open();
  await turn();
  const input=h.panel.querySelector('#coach-meal-notes');
  input.value='Synthetic sensitive note';
  h.send('permissions-refresh');
  assert.equal(input.value,'');
  assert.doesNotMatch(h.panel.textContent,/Synthetic/);
  h.change('#coach-meal-day','2034-05-09');
  assert.equal(h.calls.filter(c=>c.name===meals).length,1);
  h.permissions.delete('plan.override');
  h.send('permissions-loaded');
  await turn();
  assert.match(h.panel.textContent,/Synthetic 2034-05-09/);
  assert.equal(h.panel.querySelectorAll('.client-nutrition-target-row button:enabled').length,0);
  assert.equal(h.panel.querySelector('[aria-label="Add nutrient target"]'),null);
});

test('Existing custom meal programming still retries idempotently and reloads the plan',async t=>{
  const h=fixture(t);
  let added=false;
  const original=h.rpc[meals];
  h.rpc[meals]=args=>({data:{...original(args).data,can_program:true,plan:{items:added?[{title:'Test lunch',meal_slot:'lunch'}]:[]}}});
  h.rpc[program]=args=>{
    if(h.calls.filter(c=>c.name===program).length===1)throw Error('Lost response');
    added=true;
    return {data:args.p_request_id};
  };
  h.open();
  await turn();
  h.panel.querySelector('#coach-meal-name').value='Test lunch';
  h.change('#coach-meal-slot','lunch');
  h.panel.querySelector('#coach-meal-save').click();
  await turn();
  h.panel.querySelector('#coach-meal-save').click();
  await turn();
  const writes=h.calls.filter(c=>c.name===program);
  assert.equal(writes.length,2);
  assert.ok(writes[0].args.p_request_id);
  assert.equal(writes[0].args.p_request_id,writes[1].args.p_request_id);
  assert.equal(writes[1].args.p_slot,'lunch');
  assert.match(h.panel.querySelector('[data-coach-meals="plan"]').textContent,/Test lunch/);
});
