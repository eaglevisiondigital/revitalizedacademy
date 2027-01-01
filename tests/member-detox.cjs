'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const read = file => fs.readFileSync(path.join(__dirname,'../member',file),'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
const today = '2024-03-11';

async function fixture(t, {intercept, past = [], diary = [], entries = []} = {}) {
  const w = new JSDOM(read('detox/index.html'),{
    url:'https://test.invalid/member/detox/?date=' + today, runScripts:'outside-only',
  }).window;
  t.after(() => w.close());
  const calls = [], items = [...entries];
  let auth, checkin;
  const doc = w.document;
  const client = {
    auth: { getUser:async () => ({data:{user:{id:'synthetic'}}}), onAuthStateChange(fn) { auth = fn; } },
    rpc: async (name, args) => {
      calls.push({name,args:structuredClone(args)});
      const response = intercept?.(name,args);
      if (response) return response;
      switch (name) {
        case 'get_my_client_nutrition_contact': return {data:'synthetic'};
        case 'member_health_questions': return {data:{answers:{health93:'2',health98:'5',lead2:'hidden'},roadmap:{urinary_symptoms:['None of these']}}};
        case 'get_my_detox_markers': {
          const selected = items.filter(row => row.day === args.p_date);
          const counts = past.filter(row => row.log_date <= args.p_date);
          if (selected.length) counts.push({log_date:args.p_date,
            bowel:selected.filter(row => row.kind === 'bowel').length,
            urine:selected.filter(row => row.kind === 'urine').length});
          return {data:{date:args.p_date,items:selected,counts,checkin}};
        }
        case 'save_my_detox_marker':
          items.push({id:w.crypto.randomUUID(),day:args.p_date,log_time:args.p_time,kind:args.p_kind,ease:args.p_ease,
            duration:args.p_duration,bristol_type:args.p_bristol_type,color:args.p_color,note:args.p_note});
          return {data:items.at(-1).id};
        case 'delete_my_bowel_entry':
        case 'delete_my_urination': {
          const index = items.findIndex(item => item.id === args.p_id);
          assert.notEqual(index,-1);
          items.splice(index,1);
          return {data:true};
        }
        case 'save_my_detox_checkin': checkin = {date:args.p_date,answers:args.p_answers}; return {data:true};
        case 'get_my_client_nutrition': return {data:{day:{date:args.p_log_date,items:[],targets:[],totals:{},
          ...diary.find(row => row.date === args.p_log_date)}}};
        case 'get_my_detox_nutrition':
          return {data:diary.filter(row => row.date <= args.p_end_date &&
            (Date.parse(args.p_end_date)-Date.parse(row.date))/86400000 < args.p_days)};
        default: return {error:{code:'PGRST202'}};
      }
    },
  };
  w.RVA_ENV = {};
  w.supabase = {createClient:() => client};
  for (const script of doc.querySelectorAll('script[src^="/member/"]')) {
    const file = new URL(script.src).pathname.slice('/member/'.length);
    if (file !== 'navigation/member-dock.js') w.eval(read(file));
  }
  await tick();
  const get = key => doc.querySelector('[data-marker="'+key+'"]');
  const range = async value => {
    get('range').value = value;
    get('range').dispatchEvent(new w.Event('change'));
    await tick();
  };
  return {w,doc,calls,items,auth,get,range,signout:() => auth('SIGNED_OUT')};
}

test('Markers save both types, preserve notes as text, show related intake only, count and delete',async t => {
  const {get,w,calls,signout,doc,items} = await fixture(t,{diary:[{date:today,totals:{water_g:0,fiber_g:11}}]});
  const form = get('entry');
  const fields = form.elements;
  const submit = () => form.querySelector('[type=submit]').click();
  assert.equal(get('points').textContent, '0');
  get('bowel').click();
  assert.equal(form.hidden,false);
  assert.deepEqual(Array.from(fields.type.options, option => option.value),['','1','2','3','4','5','6','7']);
  submit();
  assert.equal(items.length,0);
  fields.time.value = '09:30';
  fields.type.value = '4';
  fields.duration.value = '1';
  fields.note.value = '<b>Synthetic bowel note</b>';
  w.dispatchEvent(new w.CustomEvent('rva:local-day',{detail:{previousDate:today}}));
  submit();
  submit();
  await tick();
  assert.equal(items.length,1);
  assert.match(get('list').textContent,/Bristol type 4 · Under 3 minutes · 😐 Neutral/);
  assert.equal(get('list').querySelector('b'),null);
  assert.equal(get('points').textContent,'1');
  get('urine').click();
  fields.time.value = '18:00';
  fields.urineEase.value = '1';
  fields.color.value = '3';
  fields.color.dispatchEvent(new w.Event('input'));
  assert.equal(fields.color.getAttribute('aria-valuetext'),'Deep yellow');
  submit();
  await tick();
  assert.match(get('list').textContent,/Deep yellow · Relaxed/);
  assert.equal(get('points').textContent,'2');
  assert.deepEqual(Array.from(get('chart').querySelectorAll('i'), bar => bar.style.width),
    ['0%','0%','100%','0%','0%','0%','0%','100%']);
  const writes = calls.filter(x=>x.name === 'save_my_detox_marker');
  assert.deepEqual(writes.map(x=>[x.args.p_date,x.args.p_kind,x.args.p_bristol_type,x.args.p_color]),
    [[today,'bowel',4,null],[today,'urine',null,3]]);
  assert.match(get('intake').textContent,/Bowel movements per day2/);
  assert.match(get('intake').textContent,/Urinations per day5/);
  assert.doesNotMatch(get('intake').textContent,/hidden/);
  assert.match(get('meals').textContent,/0 mL water · 11 g fiber/);
  w.confirm = () => false;
  get('list').querySelector('button').click();
  assert.equal(items.length,2);
  w.confirm = () => true;
  for (const remaining of [1,0]) {
    get('list').querySelector('button').click();
    await tick();
    assert.equal(items.length,remaining);
    assert.equal(get('points').textContent,String(remaining));
    assert.equal(get('status').textContent,'Entry deleted.');
  }
  assert.deepEqual(calls.filter(c => c.name.startsWith('delete_')).map(c => c.name),['delete_my_bowel_entry','delete_my_urination']);
  signout();
  assert.equal(doc.querySelector('#nutrition-feature').childElementCount,0);
});

test('All graph ranges align counts and nutrition across leap day and DST while the score stays daily', async t => {
  const dates = ['2023-03-31','2023-04-01','2024-02-10','2024-02-11','2024-02-29','2024-03-04','2024-03-05','2024-03-10',today];
  const past = dates.slice(0,-1).map(log_date => ({log_date,bowel:1,urine:2}));
  const diary = dates.map(date => ({date,totals:{protein_g:2,water_g:250,fiber_g:null}}));
  const entries = ['bowel','urine','urine'].map((kind,i) => ({id:String(i+1),kind,day:today,log_time:'23:59:00'}));
  const {get,range,calls} = await fixture(t,{past,diary,entries});
  for (const [name,rows,count] of [
    ['Daily',4,1],['Weekly',7,3],['Monthly',5,6],['Annual',12,8],['Daily',4,1],
  ]) {
    await range(name);
    assert.equal(get('chart').children.length,rows);
    assert.equal(get('bowel-count').textContent,'Bowel movements · ' + count);
    assert.equal(get('urine-count').textContent,'Urinations · ' + count*2);
    assert.equal(get('points').textContent,'3');
    assert.ok(get('meals').textContent.includes((250*count).toLocaleString() + ' mL water'));
    assert.doesNotMatch(get('meals').textContent,/fiber/);
    if (name !== 'Daily') assert.match(get('chart').lastChild.textContent,/mL water/);
  }
  const trends = calls.filter(c => c.name === 'get_my_detox_nutrition');
  assert.deepEqual(trends.map(c => c.args),[7,30,346].map(p_days => ({p_days,p_end_date:today})));
});

test('Every entry scores, grouped meals and daily water goals set separate targets',async t => {
  const items = [
    {meal_slot:'breakfast'}, {meal_slot:'breakfast'}, {meal_slot:'lunch'},
    {meal_slot:'snack',note:'Meal · Afternoon'}, {meal_slot:'snack',note:'Meal · Afternoon\nFruit'},
    {meal_slot:'snack',note:'Meal · Evening'}, {meal_slot:'supplement'}, {meal_slot:'water'},
  ];
  const targets = [
    {nutrient_key:'water_g',source:'program_reference',target:2000},
    {nutrient_key:'water_g',source:'coach',unit:'g',target:2500,minimum:1800},
  ];
  const entries = Array.from({length:8},(_,i)=>({
    day:today,id:String(i+1),kind:i<2?'bowel':'urine',log_time:'11:00',
  }));
  const {get,range,w,calls} = await fixture(t,{entries,diary:[{date:today,items,targets,totals:{water_g:510}}]});
  assert.equal(get('points').textContent,'8');
  assert.equal(get('target').textContent,' / 9');
  assert.match(get('bowel-target').textContent,/2 \/ 4.*4 meals logged/);
  assert.match(get('urine-target').textContent,/6 \/ 5.*2.5 L daily water goal/);
  assert.equal(get('urine-target').querySelector('progress').max,5);
  assert.equal(get('urine-target').querySelector('progress').value,5);
  assert.equal(get('bowel-target').querySelector('progress').value,2);
  await range('Monthly');
  assert.equal(get('target').textContent,' / 9');
  assert.equal(calls.filter(c=>c.name==='get_my_client_nutrition').length,1);
  w.confirm = () => true;
  get('list').querySelector('button').click();
  await tick();
  assert.equal(get('points').textContent,'7');
  assert.match(get('bowel-target').textContent,/1 \/ 4/);
});

test('Selected day uses its own meal count. Water references, minimums and unavailable goals are explicit',async t => {
  const water = {nutrient_key:'water_g',unit:'g'};
  const {get,doc,w} = await fixture(t,{diary:[
    {date:today,targets:[{...water,target:2000,source:'program_reference'}]},
    {date:'2024-03-10',items:[{meal_slot:'dinner'}],targets:[{...water,minimum:2250,source:'coach'}]},
    {date:'2024-03-09',items:[{meal_slot:'dinner'}],targets:[{...water,maximum:3000}],totals:{water_g:3000}},
  ]});
  assert.match(get('bowel-target').textContent,/No meals logged/);
  assert.match(get('urine-target').textContent,/0 \/ 4.*2 L general water reference/);
  assert.equal(get('target').textContent,' / 4');
  const picker = doc.querySelector('input[name=day]');
  async function select(date) {
    picker.value = date;
    picker.dispatchEvent(new w.Event('change'));
    assert.equal(get('target').textContent,'');
    await tick();
  }
  await select('2024-03-10');
  assert.match(get('bowel-target').textContent,/0 \/ 1.*1 meal logged/);
  assert.match(get('urine-target').textContent,/0 \/ 4.5.*2.25 L daily water minimum/);
  assert.equal(get('target').textContent,' / 5.5');
  await select('2024-03-09');
  assert.match(get('urine-target').textContent,/No daily water goal set/);
  assert.equal(get('target').textContent,' points');
});

test('A failed nutrition read leaves points and entry controls usable with no fabricated targets',async t => {
  const {get} = await fixture(t,{
    entries:[{day:today,id:'1',kind:'urine',log_time:'09:30'}],
    intercept:name=>name==='get_my_client_nutrition'?{error:{}}:null,
  });
  assert.equal(get('points').textContent,'1');
  assert.equal(get('target').textContent,' point');
  assert.match(get('score').textContent,/Meal count unavailable.*Water goal unavailable/s);
  assert.equal(get('score').querySelector('progress'),null);
  get('bowel').click();
  assert.equal(get('entry').hidden,false);
});

const green = {colon:'AAAAAAAA',kidneys:'AAAAAA',liver:'AAAAAAA',lymph:'AAAAAAA',brain:'AAAAAAA',women:'AAAA',lungs:'AAAA'};

test('The seven-step Drainage Markers Assessment shows each grade as a section is completed and restores saved answers',async t => {
  const {get,calls,w} = await fixture(t);
  const result = get('result'), form = get('checkin');
  assert.equal(result.querySelector('h2').textContent,'Drainage Markers Assessment');
  assert.equal(get('add').querySelector('a[href="#check-in"]').textContent,'Drainage Markers Assessment');
  assert.equal(get('start').textContent,'Start assessment');
  assert.match(result.textContent,/before detox/);
  assert.match(result.textContent,/1 to 3 weeks/);
  assert.deepEqual(Array.from(result.querySelectorAll('.checkin-key [data-grade]'),chip=>chip.textContent),
    ['Green','Yellow','Red']);
  const submit = () => form.querySelector('button[type=submit]').click();
  const live = () => form.querySelector('[role=status] [data-grade]')?.textContent;
  const choose = path => {
    form.elements.path.value = path;
    form.elements.path.dispatchEvent(new w.Event('change'));
  };
  get('start').click();
  submit();
  assert.equal(form.querySelectorAll('fieldset').length,8);
  assert.equal(live(),undefined);
  for (let i=0;i<7;i++) {
    if (i===5) {
      submit();
      assert.equal(form.querySelectorAll('fieldset').length,0);
      assert.match(form.textContent,/bile and lymph/);
      choose('women');
    }
    const rows = form.querySelectorAll('fieldset');
    assert.equal(rows.length,[8,6,7,7,7,4,4][i]);
    for (const row of rows) {
      assert.equal(live(),undefined);
      assert.deepEqual(Array.from(row.querySelectorAll('label'),label=>label.textContent.slice(0,3)),['A. ','B. ','C. ']);
      row.querySelector('input').click();
    }
    assert.equal(live(),'Green');
    if (i===1) {
      rows[1].querySelector('input[value=C]').click();
      assert.equal(live(),'Red');
    }
    submit();
  }
  await tick();
  const saves = () => calls.filter(x=>x.name==='save_my_detox_checkin').map(row=>row.args.p_answers);
  assert.deepEqual(saves(),[{...green,kidneys:'ACAAAA'}]);
  assert.match(result.textContent,/Drainage Markers Assessment Red/);
  assert.match(result.textContent,/before increasing detox intensity/);
  assert.equal(result.querySelectorAll('dd').length,7);
  assert.match(result.textContent,/Holistic Clarity/);
  assert.match(result.textContent,/bile and lymph/);
  assert.equal(get('points').textContent,'0');
  get('start').click();
  for (let step=0;step<7;step++) {
    assert.equal(form.querySelectorAll('input:checked').length,[8,6,7,7,7,4,4][step]);
    if (step===1) {
      assert.equal(live(),'Red');
      form.querySelector('input[name=q1][value=A]').click();
      assert.equal(live(),'Green');
    }
    if (step===5) {
      choose('men');
      assert.equal(form.querySelectorAll('input:checked').length,0);
      assert.equal(live(),undefined);
      assert.match(form.textContent,/Libido/);
      for (const row of form.querySelectorAll('fieldset')) row.querySelector('input[value=B]').click();
      assert.equal(live(),'Yellow');
      choose('women');
      assert.equal(live(),'Green');
      choose('men');
      assert.equal(live(),'Yellow');
    }
    submit();
  }
  await tick();
  const {women,...unchanged} = green;
  assert.deepEqual(saves()[1],{...unchanged,men:'BBBB'});
  assert.match(result.textContent,/Drainage Markers Assessment Green/);
  assert.match(result.textContent,/hormone disruptors/);
  assert.equal(result.querySelectorAll('dd [data-grade=Yellow]').length,1);
});

test('Each named C flag outranks a green majority and multiple or split answers use the three specified colors',async t => {
  const {w} = await fixture(t);
  const {score} = w.RVADetoxCheckin;
  const {women,...rest} = green;
  const forMen = {...rest,men:'AAAA'};
  for (const [key,flags] of Object.entries({
    colon:[1,2,3,4,5,6,7,8], kidneys:[2,3,5], liver:[1,2,4,7], lymph:[5,6,7],
    brain:[4,5,6,7], women:[2,4], men:[], lungs:[1,2,3,4],
  })) {
    const answers = key==='men' ? forMen : green;
    for (let i=1;i<=answers[key].length;i++) {
      const single = answers[key].split('').with(i-1,'C').join('');
      const expected = flags.includes(i) ? 'Red' : 'Green';
      const result = score({...answers,[key]:single});
      assert.equal(result.systems.find(s=>s.key===key).color,expected,key+' '+i);
      assert.equal(result.color,expected,key+' '+i);
    }
  }
  assert.equal(score({...green,lymph:'CCAAAAA'}).color,'Red');
  assert.equal(score({...green,women:'CACA'}).color,'Red');
  assert.equal(score({...forMen,men:'CAAC'}).color,'Red');
  assert.equal(score({...green,kidneys:'CCCACC'}).color,'Red');
  assert.equal(score({...green,women:'AABB'}).systems[5].color,'Yellow');
  assert.equal(score({...green,brain:'AAABBBC'}).systems[4].color,'Red');
  assert.equal(score({...green,brain:'CAAAABB'}).systems[4].color,'Green');
  assert.equal(score({...green,brain:'CAAABBB'}).systems[4].color,'Yellow');
  assert.equal(score({...green,liver:'BBBBBBB',brain:'BBBBBBB',lungs:'BBBB',women:'BBBB'}).color,'Yellow');
  assert.equal(score({...green,liver:'BBBBBBB',brain:'BBBBBBB',lungs:'BBBB'}).color,'Green');
  for (const bad of [null,rest,{...green,men:'AAAA'},{...green,colon:'AAAAAAA'},{...green,brain:'XXXXXXX'}])
    assert.equal(score(bad),null);
});

test('Each grade displays matching guidance for all seven pathways',async t => {
  const {get,w} = await fixture(t);
  const result = get('result');
  for (const [answer,color,steps] of [
    ['A','Green',[/fiber/,/mineral-rich/,/nutrition/,/whole body/,/sleep schedule/,/agreed on/,/breathing practice/]],
    ['B','Yellow',[/4-meal window/,/drink water/,/whole-food/,/lymph flow/,/stimulation/,/hormone disruptors/,/noticing your breathing/]],
    ['C','Red',Array(7).fill(/Contact your coach/)],
  ]) {
    const answers = Object.fromEntries(Object.entries(green).map(([id,row])=>[id,answer.repeat(row.length)]));
    w.RVADetoxCheckin.summary(result,{date:today,answers});
    assert.equal(result.querySelector('h2 [data-grade]').textContent,color);
    const details = result.querySelectorAll('dd');
    assert.equal(details.length,steps.length);
    steps.forEach((pattern,i) => {
      assert.equal(details[i].querySelector('[data-grade]').textContent,color);
      assert.match(details[i].textContent,pattern);
    });
    if (color==='Red') assert.match(details[0].textContent,/before continuing detox/);
  }
});

test('Delayed reads never restore a signed-out member. Unconfirmed writes lock until refresh.',async t=>{
  const {get,calls} = await fixture(t,{intercept:name=>name==='save_my_detox_marker'?{error:{}}:null});
  get('urine').click();
  get('entry').elements.urineEase.value='2';
  get('entry').querySelector('[type=submit]').click();
  await tick();
  assert.match(get('status').textContent,/unconfirmed/);
  assert.equal(get('add').hidden,true);
  assert.equal(calls.filter(row=>row.name==='save_my_detox_marker').length,1);
  let finish;
  const pending = await fixture(t,{intercept:name=>name==='get_my_detox_markers'?new Promise(r=>{finish=r;}):null});
  pending.signout();
  finish({data:{date:'2026-12-26',items:[{log_time:'07:00',note:'PRIVATE'}],counts:[]}});
  await tick();
  assert.doesNotMatch(pending.doc.body.textContent,/PRIVATE/);
});

test('Changing date or range clears stale nutrition and markers, even after late successes', async t => {
  let finish;
  const {get,range,doc,w} = await fixture(t, {
    entries:[{id:'one',day:today,kind:'urine',log_time:'14:20',color:2,ease:1,note:'First day'}],
    diary:[{date:today,totals:{water_g:100}},{date:'2024-03-09',totals:{fiber_g:9}}],
    intercept:name => name === 'get_my_detox_nutrition' ? new Promise(resolve => { finish = resolve; }) : null,
  });
  assert.match(get('meals').textContent,/100 mL/);
  await range('Annual');
  assert.match(get('meals').textContent,/Loading/);
  await range('Daily');
  const picker = doc.querySelector('input[name=day]');
  picker.value = '2024-03-09';
  picker.dispatchEvent(new w.Event('change'));
  assert.doesNotMatch(get('list').textContent,/First day/);
  assert.equal(get('points').textContent,'');
  await tick();
  finish({data:[{date:'2024-03-10',totals:{water_g:999}}]});
  await tick();
  assert.equal(get('meals').textContent,'9 g fiber');
  assert.equal(get('points').textContent,'0');
  assert.ok(get('diary').href.endsWith('?date=2024-03-09'));
});

test('Only absent profile functions fall back. Access failures do not reveal prior or partial records', async t => {
  const backup = await fixture(t, {intercept:name => {
    if (name === 'member_health_questions') return {error:{code:'PGRST202'}};
    if (name === 'review_member_profile') return {data:{carried:{health93:'Carried answer'}}};
  }});
  assert.match(backup.get('intake').textContent,/Carried answer/);
  const denied = await fixture(t,{intercept:name => {
    if (name === 'member_health_questions') return {error:{code:'42501'}};
    if (name === 'get_my_detox_markers') return {data:{date:today,items:[{kind:'urine',note:'hidden'}],counts:[]}};
  }});
  assert.equal(denied.calls.some(call => call.name === 'review_member_profile'),false);
  assert.match(denied.get('intake').textContent,/could not be loaded/);
  assert.equal(denied.get('add').hidden,true);
  assert.equal(denied.get('frequency').hidden,true);
  assert.equal(denied.get('list').textContent,'');
  assert.equal(denied.get('refresh').hidden,false);
});

test('Losing account scope erases sensitive content before pending requests resolve', async t => {
  let finish;
  const {get,doc,auth,range} = await fixture(t, {
    entries:[{id:'test',day:today,kind:'bowel',log_time:'06:00',bristol_type:null,note:'Private note'}],
    intercept:name => name === 'get_my_detox_nutrition' ? new Promise(resolve => { finish = resolve; }) : null,
  });
  assert.match(get('list').textContent,/Private note/);
  await range('Weekly');
  auth('SIGNED_OUT');
  finish({data:[{date:'2024-03-09',totals:{water_g:1234}}]});
  await tick();
  assert.equal(doc.querySelector('#nutrition-feature').childElementCount,0);
  assert.doesNotMatch(doc.body.textContent,/Private note|1,234|Urinary symptoms/);
});

test('Daily buttons open one entry with centered ease, all five colors, and four urine options',async t => {
  const {get,w} = await fixture(t);
  const {bowelEase,duration,color,urineEase} = get('entry').elements;
  const labels = input => [1,2,3,4,5].map(value => {
    input.value = value;
    input.dispatchEvent(new w.Event('input'));
    return input.getAttribute('aria-valuetext');
  });
  assert.deepEqual(Array.from(get('add').querySelectorAll('b'), b=>b.textContent),['💩 +1','🚽 +1']);
  get('bowel').click();
  assert.equal(bowelEase.value,'3');
  assert.deepEqual(labels(bowelEase),['😊 Very easy','🙂 Easy','😐 Neutral','🙁 Difficult','😢 Very difficult']);
  assert.deepEqual(Array.from(duration.options, o=>o.text).slice(1),['Under 3 minutes','3 to 10 minutes','Over 10 minutes']);
  get('cancel').click();
  get('urine').click();
  assert.deepEqual(labels(color),['Crystal clear','Pale yellow','Deep yellow','Light orange','Brownish orange']);
  assert.deepEqual(Array.from(urineEase.options, o=>o.text).slice(1),['Relaxed','Rushed','Uncomfortable','Painful']);
});

test('Supplements use the selected date, ignore late responses and meals, and clear on logout',async t => {
  let finish;
  const {get,doc,w,calls,range,signout} = await fixture(t,{intercept:(name,args) => {
    if (name === 'member_health_questions') return {data:{answers:{health67:'Herbs',health109:'Prior note',health118:'Other'}}};
    if (name !== 'get_my_client_nutrition') return;
    if (args.p_log_date === today) return new Promise(resolve=>{finish = resolve;});
    return {data:{day:{date:args.p_log_date,totals:{},items:[
      {label:'<b>Example</b>',meal_slot:'supplement',quantity:1,serving_quantity:5,serving_unit:'g'},
      {label:'Lunch item',meal_slot:'lunch'},
    ]}}};
  }});
  assert.match(get('intake').textContent,/Herbs.*Prior note/);
  assert.doesNotMatch(get('intake').textContent,/Other/);
  await range('Weekly');
  const picker = doc.querySelector('input[name=day]');
  picker.value = '2024-03-09';
  picker.dispatchEvent(new w.Event('change'));
  await tick();
  assert.ok(get('log-supplement').href.endsWith('?date=2024-03-09&slot=supplement#food-search'));
  finish({data:{day:{date:today,items:[{label:'Delayed',meal_slot:'supplement'}]}}});
  await tick();
  await range('Daily');
  assert.equal(calls.filter(c=>c.name==='get_my_client_nutrition').length,2);
  assert.equal(get('supplement-list').textContent,'<b>Example</b>1 × 5 g');
  assert.equal(get('supplement-list').querySelector('b'),null);
  signout();
  assert.doesNotMatch(doc.body.textContent,/Example|Prior note/);
});
