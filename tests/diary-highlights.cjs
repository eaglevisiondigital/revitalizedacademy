'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {JSDOM} = require('jsdom');

const defaults = ['energy_kcal','protein_g','fat_g','carbohydrate_g','potassium_mg','calcium_mg','vitamin_c_mg','vitamin_b12_ug'];
const read = 'get_my_diary_highlights';
const missing = {data:null,error:{code:'PGRST202'}};
function setup(t) {
  const w = new JSDOM('<section hidden></section>',{runScripts:'outside-only'}).window;
  t.after(()=>w.close());
  for (const file of ['js/diary-preferences.js','member/nutrition/highlights.js']) {
    w.eval(readFileSync(__dirname + '/../' + file,'utf8'));
  }
  const env = {environment:'staging',paymentMode:'synthetic',supabaseKey:'public-test-key',
    supabaseUrl:'https://ferlxtisjxdvkjkgkqiy.supabase.co'};
  w.RVA_ENV = {...env};
  w.RVA_DIARY_TEST = true;
  const host = w.document.querySelector('section');
  const requests = [], calls = [], sessions = [];
  const client = {
    rpc:async(name,args)=>{ calls.push({name,args}); return {data:[],error:null}; },
    auth:{getSession:async()=>{
      sessions.push(1);
      return {data:{session:{access_token:'synthetic-session'}}};
    }}
  };
  w.fetch = async(path,options)=>{
    requests.push({path,options});
    return {ok:true,json:async()=>['iron_mg']};
  };
  const day = {
    targets:[...defaults,'iron_mg'].map(key=>({
      nutrient_key:key,name:key==='iron_mg'?'Iron':key,unit:key.split('_').pop()
    })),
    totals:{energy_kcal:210,protein_g:0,iron_mg:1.5},
    items:[{nutrients:{protein_g:0,iron_mg:1.5}},{nutrients:{protein_g:0}},{meal_slot:'water'}]
  };
  const render = (isCurrent=()=>true) => w.RVANutritionHighlights.render(host,day,{client,isCurrent});
  const keys = () => Array.from(host.querySelectorAll('[data-nutrient]'),row=>row.dataset.nutrient);
  const row = key => host.querySelector('[data-nutrient="'+key+'"] dd');
  return {w,host,day,client,render,keys,row,requests,calls,sessions,env,rpc:w.RVADiaryPreferences.rpc};
}

test('A new diary uses the eight defaults in order and reads only the signed-in member',async t=>{
  const h=setup(t);
  await h.render();
  assert.equal(h.host.hidden,false);
  assert.deepEqual(h.keys(),defaults);
  assert.deepEqual(Array.from(h.host.querySelectorAll('dt'),node=>node.textContent),
    ['Calories','Protein','Fat','Carbs','Potassium','Calcium','Vitamin C','Vitamin B12']);
  assert.equal(h.calls.length,1);
  assert.equal(h.calls[0].name,read);
  assert.deepEqual(Object.keys(h.calls[0].args),[]);
  assert.equal(h.requests.length,0);
  assert.equal(h.host.querySelector('p'),null);
});

test('Coach order preserves reported zero, partial and missing data, and excludes reference goals',async t=>{
  const h=setup(t);
  h.client.rpc=async()=>({data:['iron_mg','invalid','protein_g','iron_mg','calcium_mg']});
  Object.assign(h.day.targets.find(r=>r.nutrient_key==='protein_g'),{source:'coach',target:80});
  Object.assign(h.day.targets.find(r=>r.nutrient_key==='iron_mg'),{source:'program_reference',target:10});
  await h.render();
  assert.deepEqual(h.keys(),['iron_mg','protein_g','calcium_mg']);
  assert.equal(h.host.querySelector('dt').textContent,'Iron');
  assert.equal(h.row('iron_mg').firstChild.nodeValue,'1.5 mg');
  assert.equal(h.row('iron_mg').querySelector('small').textContent,'Partial');
  assert.doesNotMatch(h.row('iron_mg').textContent,/Goal/);
  assert.equal(h.row('protein_g').firstChild.nodeValue,'0 g');
  assert.equal(h.row('protein_g').querySelector('small').textContent,'Goal 80 g');
  assert.doesNotMatch(h.row('protein_g').textContent,/Partial/);
  assert.equal(h.row('calcium_mg').textContent,'Not logged');
});

test('A late response cannot replace a newer day or restore the previous member’s numbers',async t=>{
  const h=setup(t);
  let complete;
  h.client.rpc=()=>new Promise(resolve=>{complete=resolve;});
  const previous=h.render();
  h.client.rpc=async()=>({data:['protein_g']});
  await h.render();
  complete({data:['iron_mg']});
  await previous;
  assert.deepEqual(h.keys(),['protein_g']);
  await h.render(()=>false);
  assert.equal(h.host.hidden,true);
  assert.equal(h.host.textContent,'');
});

test('Denied calls stay denied. Missing preferences use labeled defaults and never try another identity',async t=>{
  const h=setup(t);
  const denied={error:{code:'42501'},data:null};
  h.client.rpc=async()=>denied;
  await h.render();
  assert.deepEqual(h.keys(),defaults);
  assert.match(h.host.querySelector('p').textContent,/Showing the defaults/);
  assert.equal(await h.rpc(h.client,'coach_set_diary_highlights',{}),denied);
  await assert.rejects(()=>h.rpc(h.client,'unrelated_action'),/Unknown diary action/);
  assert.equal(h.sessions.length,0);
  assert.equal(h.requests.length,0);
});

test('A missing RPC can reach the preview only in explicitly enabled synthetic staging on TEST',async t=>{
  const h=setup(t);
  h.client.rpc=async()=>missing;
  for(const override of [{environment:'production'},{environment:'local'},{paymentMode:'live'},
    {supabaseUrl:'https://other.invalid'}, {supabaseUrl:undefined}]) {
    h.w.RVA_ENV={...h.env,...override};
    assert.equal(await h.rpc(h.client,read),missing);
  }
  h.w.RVA_ENV=h.env;
  h.w.RVA_DIARY_TEST=false;
  assert.equal(await h.rpc(h.client,read),missing);
  assert.equal(h.sessions.length,0);
  h.w.RVA_DIARY_TEST=true;
  h.client.auth.getSession=async()=>({data:{session:null}});
  assert.equal(await h.rpc(h.client,read),missing);
  assert.equal(h.requests.length,0);
});

test('A signed-in TEST request uses the same action and arguments with no cookies or redirects',async t=>{
  const h=setup(t);
  h.client.rpc=async()=>missing;
  await h.render();
  assert.deepEqual(h.keys(),['iron_mg']);
  const name='coach_set_diary_highlights';
  const args={p_contact_id:'synthetic-client',p_nutrient_keys:['iron_mg']};
  await h.rpc(h.client,name,args);
  assert.equal(h.requests.length,2);
  assert.deepEqual(JSON.parse(h.requests[0].options.body),{name:read,args:{}});
  assert.deepEqual(JSON.parse(h.requests[1].options.body),{name,args});
  for(const {path,options} of h.requests){
    assert.equal(path,'/.netlify/functions/diary-highlights');
    assert.equal(options.method,'POST');
    assert.equal(options.credentials,'omit');
    assert.equal(options.redirect,'error');
    assert.equal(options.cache,'no-store');
    assert.equal(options.headers.authorization,'Bearer synthetic-session');
  }
});
