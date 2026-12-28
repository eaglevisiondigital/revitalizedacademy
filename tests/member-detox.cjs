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
        case 'get_my_client_nutrition': return {data:{day:{date:args.p_log_date,
          totals:diary.find(row => row.date === args.p_log_date)?.totals || {}}}};
        case 'get_my_nutrition_trends':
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
  assert.equal(get('points').textContent, '0 / 2');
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
  assert.equal(get('points').textContent,'1 / 2');
  get('urine').click();
  fields.time.value = '18:00';
  fields.urineEase.value = '1';
  fields.color.value = '3';
  fields.color.dispatchEvent(new w.Event('input'));
  assert.equal(fields.color.getAttribute('aria-valuetext'),'Deep yellow');
  submit();
  await tick();
  assert.match(get('list').textContent,/Deep yellow · Relaxed/);
  assert.equal(get('points').textContent,'2 / 2');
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
    assert.equal(get('points').textContent,remaining + ' / 2');
    assert.equal(get('status').textContent,'Entry deleted.');
  }
  assert.deepEqual(calls.filter(c => c.name.startsWith('delete_')).map(c => c.name),['delete_my_bowel_entry','delete_my_urination']);
  signout();
  assert.equal(doc.querySelector('#nutrition-feature').childElementCount,0);
});

test('All ranges align marker counts, logging coverage and nutrition across leap day and DST', async t => {
  const dates = ['2023-03-31','2023-04-01','2024-02-10','2024-02-11','2024-02-29','2024-03-04','2024-03-05','2024-03-10',today];
  const past = dates.slice(0,-1).map(log_date => ({log_date,bowel:1,urine:2}));
  const diary = dates.map(date => ({date,totals:{protein_g:2,water_g:250,fiber_g:null}}));
  const entries = ['bowel','urine','urine'].map((kind,i) => ({id:String(i+1),kind,day:today,log_time:'23:59:00'}));
  const {get,range,calls} = await fixture(t,{past,diary,entries});
  for (const [name,rows,count,possible] of [
    ['Daily',4,1,2],['Weekly',7,3,14],['Monthly',5,6,60],['Annual',12,8,692],['Daily',4,1,2],
  ]) {
    await range(name);
    assert.equal(get('chart').children.length,rows);
    assert.equal(get('bowel-count').textContent,'Bowel movements · ' + count);
    assert.equal(get('urine-count').textContent,'Urinations · ' + count*2);
    assert.equal(get('points').textContent,count*2 + ' / ' + possible);
    assert.ok(get('meals').textContent.includes((250*count).toLocaleString() + ' mL water'));
    assert.doesNotMatch(get('meals').textContent,/fiber/);
    if (name !== 'Daily') assert.match(get('chart').lastChild.textContent,/mL water/);
  }
  const trends = calls.filter(c => c.name === 'get_my_nutrition_trends');
  assert.ok(trends.length > 1);
  assert.ok(trends.every(c => c.args.p_days <= 90 && c.args.p_end_date < today));
});

test('All check-in sections retain answers and grade named flags before the majority',async t => {
  const {get,calls,w} = await fixture(t);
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
  assert.match(get('result').textContent,/Detox check-in Red/);
  assert.equal(get('result').querySelectorAll('dd').length,7);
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
    intercept:name => name === 'get_my_nutrition_trends' ? new Promise(resolve => { finish = resolve; }) : null,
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
  assert.equal(get('points').textContent,'0 / 2');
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
    intercept:name => name === 'get_my_nutrition_trends' ? new Promise(resolve => { finish = resolve; }) : null,
  });
  assert.match(get('list').textContent,/Private note/);
  await range('Weekly');
  auth('SIGNED_OUT');
  finish({data:[{date:'2024-03-09',totals:{water_g:1234}}]});
  await tick();
  assert.equal(doc.querySelector('#nutrition-feature').childElementCount,0);
  assert.doesNotMatch(doc.body.textContent,/Private note|1,234|Urinary symptoms/);
});
