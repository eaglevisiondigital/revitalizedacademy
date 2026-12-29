'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const read = file => fs.readFileSync(path.join(__dirname,'../member/nutrition',file),'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));

async function fixture(t, {detox = false, intercept} = {}) {
  const folder = detox ? 'detox/' : '';
  const w = new JSDOM(read(folder+'index.html'),{
    url:'https://test.invalid/member/nutrition/'+folder+'?date=2026-12-26',runScripts:'outside-only',
  }).window;
  t.after(() => w.close());
  const calls = [], templates = [], items = [];
  let auth, checkin;
  const doc = w.document;
  w.HTMLElement.prototype.scrollIntoView = () => {};
  w.HTMLDialogElement.prototype.showModal = function() { this.open = true; };
  w.HTMLDialogElement.prototype.close = function() { this.open = false; };
  const foods = [{id:'1',name:'Apples',brand:'Hill Farm'},{id:'2',name:'Salmon',brand:'Hill Farm'}];
  const client = {
    auth: { getUser:async () => ({data:{user:{id:'synthetic'}}}), onAuthStateChange(fn) { auth = fn; },
      getSession:async () => ({data:{session:{access_token:'synthetic'}}}) },
    rpc: async (name, args) => {
      calls.push({name,args:structuredClone(args)});
      const response = intercept?.(name,args);
      if (response) return response;
      switch (name) {
        case 'get_my_client_nutrition_contact': return {data:'synthetic'};
        case 'member_health_questions': return {data:{answers:{health93:'2',health98:'5',lead2:'hidden'},roadmap:{urinary_symptoms:['None of these']}}};
        case 'get_my_detox_markers': return {data:{date:args.p_date,items,counts:[
          {log_date:'2025-12-26',bowel:2,urine:1},{log_date:'2026-12-26',bowel:1,urine:1}
        ],checkin}};
        case 'save_my_detox_marker':
          items.push({id:String(items.length),log_time:args.p_time,kind:args.p_kind,ease:args.p_ease,
            duration:args.p_duration,bristol_type:args.p_bristol_type,color:args.p_color,note:args.p_note});
          return {data:'id'};
        case 'save_my_detox_checkin': checkin = {date:args.p_date,answers:args.p_answers}; return {data:true};
        case 'get_my_client_nutrition': return {data:{day:{date:args.p_log_date,items:[],totals:{water_g:0,fiber_g:11},
          targets:[{nutrient_key:'protein_g',unit:'g',name:'Protein'}]},sources:{foods,recipes:[]},trends:[]}};
        case 'get_my_nutrition_library': return {data:{foods:[{id:'own',name:'Favorite kiwi',kind:'favorite',nutrition:{protein_g:1}}],recent:[]}};
        case 'get_my_meal_templates': return {data:templates};
        case 'save_my_meal_template':
          templates.push({id:'meal',meal_slot:args.p_meal_slot,available:true,weekdays:[],quantity:args.p_quantity,label:'Saved salmon'});
          return {data:'meal'};
        case 'search_my_nutrition_foods': return {data:foods.filter(row=>row.brand === args.p_query)};
        case 'log_my_meal_template': case 'log_my_client_nutrition_item': case 'log_my_client_nutrition_snapshot': return {data:'id'};
        default: return {error:{code:'PGRST202'}};
      }
    },
  };
  w.RVA_ENV = {};
  w.fetch = async () => ({ok:true,json:async () => ({foods:[]})});
  w.supabase = {createClient:() => client};
  w.eval(fs.readFileSync(path.join(__dirname,'../member/navigation/local-day.js'),'utf8'));
  for (const file of detox ? ['detox/checkin.js','detox/markers.js'] : ['personal-foods.js','food-search.js','diary.js']) w.eval(read(file));
  w.eval(read('nutrition.js'));
  await tick();
  return {w,doc,calls,signout:() => auth('SIGNED_OUT'),get:key=>doc.querySelector('[data-marker="'+key+'"]'),
    meal:key=>doc.querySelector('[data-nutrition="'+key+'"]'),find:key=>doc.querySelector('[data-food="'+key+'"]')};
}

test('Markers save both types, show intake, preserve zeroes and change period on a selected local day',async t => {
  const {get,w,calls,signout,doc} = await fixture(t,{detox:true});
  const form = get('entry');
  const fields = form.elements;
  get('bowel').click();
  assert.equal(form.hidden,false);
  assert.equal(fields.type.options.length,8);
  assert.equal(fields.bowelEase.value,'3');
  fields.type.value = '4';
  fields.duration.value = '1';
  fields.note.value = '<b>Synthetic bowel note</b>';
  w.dispatchEvent(new w.CustomEvent('rva:local-day',{detail:{previousDate:'2026-12-26'}}));
  form.querySelector('[type=submit]').click();
  await tick();
  assert.match(get('list').textContent,/Bristol type 4 · Under 3 minutes · 😐 Neutral/);
  assert.equal(get('list').querySelector('b'),null);
  get('urine').click();
  fields.urineEase.value = '1';
  fields.color.value = '3';
  fields.color.dispatchEvent(new w.Event('input'));
  assert.equal(fields.color.getAttribute('aria-valuetext'),'Deep yellow');
  form.querySelector('[type=submit]').click();
  await tick();
  assert.match(get('list').textContent,/Deep yellow · Relaxed/);
  const writes = calls.filter(x=>x.name === 'save_my_detox_marker');
  assert.deepEqual(writes.map(x=>[x.args.p_date,x.args.p_kind,x.args.p_bristol_type,x.args.p_color]),
    [['2026-12-26','bowel',4,null],['2026-12-26','urine',null,3]]);
  for (const [range,length] of Object.entries({Daily:7,Weekly:5,Monthly:6,Annual:2})) {
    get('range').value = range;
    get('range').dispatchEvent(new w.Event('change'));
    assert.equal(get('chart').children.length,length);
  }
  assert.equal(get('chart').firstChild.children[1].textContent,'2');
  assert.match(get('intake').textContent,/Bowel movements per day2/);
  assert.doesNotMatch(get('intake').textContent,/hidden/);
  assert.match(get('meals').textContent,/0 mL water · 11 g fiber/);
  signout();
  assert.equal(doc.querySelector('#nutrition-feature').childElementCount,0);
});

test('All check-in sections retain answers and grade named flags before the majority',async t => {
  const {get,calls,w} = await fixture(t,{detox:true});
  get('start').click();
  for (let i=0;i<7;i++) {
    const form = get('checkin');
    if (i===5) {
      form.elements.path.value = 'women';
      form.elements.path.dispatchEvent(new w.Event('change'));
    }
    const rows = form.querySelectorAll('fieldset');
    assert.equal(rows.length,[8,6,7,7,7,4,4][i]);
    for (const row of rows) row.querySelector('input').click();
    if (i===1) rows[1].querySelector('input[value=C]').click();
    form.querySelector('button[type=submit]').click();
  }
  await tick();
  const answers = calls.find(x=>x.name==='save_my_detox_checkin').args.p_answers;
  assert.deepEqual(answers, {colon:'AAAAAAAA',kidneys:'ACAAAA',liver:'AAAAAAA',lymph:'AAAAAAA',brain:'AAAAAAA',women:'AAAA',lungs:'AAAA'});
  assert.match(get('score').textContent,/Detox score Red/);
  assert.equal(get('score').querySelectorAll('dd').length,7);
  const score = patch => w.RVADetoxCheckin.score({...answers,kidneys:'AAAAAA',...patch});
  assert.equal(score({}).color,'Green');
  assert.equal(score({liver:'BBBBBBB',brain:'BBBBBBB',lungs:'BBBB',women:'BBBB'}).color,'Yellow');
  assert.equal(score({women:'AABB'}).systems[5].color,'Mixed');
  assert.equal(score({women:undefined,men:'CAAC'}).color,'Red');
  assert.equal(score({lymph:'AAAAAAC'}).color,'Red');
  assert.equal(score({colon:'AAAAAAA'}),null);
  get('start').click();
  assert.equal(get('checkin').querySelectorAll(':checked').length,8);
});

test('Delayed reads never restore a signed-out member. Unconfirmed writes lock until refresh.',async t=>{
  const {get,calls} = await fixture(t,{detox:true,intercept:name=>name==='save_my_detox_marker'?{error:{}}:null});
  get('urine').click();
  get('entry').elements.urineEase.value='2';
  get('entry').querySelector('[type=submit]').click();
  await tick();
  assert.match(get('status').textContent,/unconfirmed/);
  assert.equal(get('add').hidden,true);
  assert.equal(calls.filter(row=>row.name==='save_my_detox_marker').length,1);
  let finish;
  const pending = await fixture(t,{detox:true,intercept:name=>name==='get_my_detox_markers'?new Promise(r=>{finish=r;}):null});
  pending.signout();
  finish({data:{date:'2026-12-26',items:[{log_time:'07:00',note:'PRIVATE'}],counts:[]}});
  await tick();
  assert.doesNotMatch(pending.doc.body.textContent,/PRIVATE/);
});

test('Full-page brand and category search, saved lunch and one-tap diary addition',async t=>{
  const {doc,meal,find,calls,w,signout} = await fixture(t);
  const dialog = doc.querySelector('.rvan-food-browser');
  meal('quick-slots').querySelector('[value=lunch]').click();
  meal('save-slot').click();
  assert.ok(dialog.open);
  assert.equal(find('slot').value,'lunch');
  assert.equal(find('categories').children.length,13);
  dialog.querySelector('input').value='Hill Farm';
  find('categories').children[4].click();
  await tick();
  assert.match(find('results').textContent,/Hill Farm · Salmon/);
  assert.doesNotMatch(find('results').textContent,/Apples/);
  find('results').querySelector('article button:last-child').click();
  await tick();
  assert.equal(calls.find(row=>row.name==='save_my_meal_template').args.p_meal_slot,'lunch');
  assert.ok(!dialog.open);
  assert.equal(calls.filter(row=>row.name.startsWith('log_')).length,0);
  meal('quick-items').querySelector('button').click();
  await tick();
  assert.equal(calls.find(row=>row.name==='log_my_meal_template').args.p_template_id,'meal');
  meal('quick-slots').querySelector('[value=dinner]').click();
  assert.doesNotMatch(meal('quick-items').textContent,/Saved salmon/);
  doc.querySelector('#nutrition-open-search').click();
  find('categories').children[1].click();
  assert.match(find('results').textContent,/Favorite kiwi/);
  find('results').querySelector('article button:last-child').click();
  await tick();
  assert.equal(calls.find(row=>row.name==='log_my_client_nutrition_snapshot').args.p_meal_slot,'dinner');
  meal('browse').click();
  find('categories').children[2].click();
  assert.match(find('results').textContent,/Apples/);
  assert.doesNotMatch(find('results').textContent,/Salmon/);
  dialog.querySelector('input').value='No result';
  dialog.querySelector('form').dispatchEvent(new w.Event('submit',{cancelable:true}));
  signout();
  await tick();
  assert.equal(doc.querySelector('.rvan-food-browser'),null);
});

test('Absent TEST library, templates and lookups still allow category search and direct catalog logging',async t=>{
  const unavailable = ['get_my_nutrition_library','get_my_meal_templates','search_my_usda_foods','search_my_nutrition_foods'];
  const {doc,meal,find,calls,w} = await fixture(t,{intercept:name=>unavailable.includes(name)?{error:{code:'PGRST202'}}:null});
  w.RVA_ENV.environment='staging';
  let fetched = false;
  w.fetch = async () => { fetched = true; throw Error(); };
  assert.equal(meal('save-slot').hidden,true);
  assert.equal(meal('create-meal').hidden,true);
  assert.equal(meal('mode').closest('label').hidden,true);
  meal('quick-slots').querySelector('[value=lunch]').click();
  assert.match(meal('quick-items').textContent,/add a serving to Lunch/);
  meal('browse').click();
  const dialog = doc.querySelector('.rvan-food-browser');
  find('categories').children[1].click();
  assert.match(dialog.querySelector('[role=status]').textContent,/Favorites are unavailable/);
  dialog.querySelector('input').value='Hill Farm';
  find('categories').children[2].click();
  await tick();
  assert.equal(fetched,false);
  assert.ok(unavailable.every(name=>calls.some(row=>row.name===name)));
  assert.match(find('results').textContent,/Apples/);
  assert.doesNotMatch(find('results').textContent,/Salmon/);
  find('results').querySelector('[data-catalog-id="1"] button:last-child').click();
  await tick();
  assert.deepEqual(calls.filter(row=>row.name.startsWith('log_') || row.name.startsWith('save_')),[
    {name:'log_my_client_nutrition_item',args:{p_source_id:'1',p_quantity:1,p_source_type:'food',
      p_note:null,p_log_date:'2026-12-26',p_meal_slot:'lunch'}}]);
});

test('A diary recipe retains its actual source id, type and serving on quick add',async t=>{
  const {meal,find,calls} = await fixture(t,{intercept:(name,args)=>name==='get_my_client_nutrition'?
    {data:{day:{date:args.p_log_date,items:[],targets:[],totals:{}},trends:[],
      sources:{foods:[],recipes:[{id:'3',title:'Salmon and rice'}]}}}:null});
  meal('quick-slots').querySelector('[value=dinner]').click();
  meal('browse').click();
  find('categories').children[4].click();
  assert.match(find('results').textContent,/Salmon and riceOne recipe serving/);
  find('results').querySelector('article button:last-child').click();
  await tick();
  assert.deepEqual(calls.find(row=>row.name==='log_my_client_nutrition_item').args,
    {p_source_id:'3',p_quantity:1,p_source_type:'recipe',p_note:null,p_log_date:'2026-12-26',p_meal_slot:'dinner'});
});

test('An open food browser stays on the member’s day through midnight, even before typing',async t=>{
  const {meal,calls,w,doc} = await fixture(t);
  meal('today').click();
  await tick();
  meal('browse').click();
  const previous = calls.length;
  w.dispatchEvent(new w.CustomEvent('rva:local-day'));
  await tick();
  assert.equal(calls.length,previous);
  assert.equal(doc.querySelector('.rvan-food-browser').open,true);
  assert.match(meal('diary-status').textContent,/A new local day/);
});
