'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {JSDOM} = require('jsdom');
const tick = () => new Promise(resolve=>setImmediate(resolve));
const file = name => readFileSync('member/intake/'+name,'utf8');
const ones = {health92:'1',health123:'1',discovery62:'1'};

async function open(t,search,profile) {
  const {window:w} = new JSDOM(file('index.html'), {
    url:'https://example.invalid/member/intake/'+search,runScripts:'outside-only'
  });
  t.after(()=>w.close());
  w.HTMLElement.prototype.scrollIntoView = ()=>{};
  w.RVA_ENV = {};
  const saves = [];
  const query={select:()=>query,eq:()=>query,order:()=>query,limit:async()=>({data:[]})};
  w.supabase={createClient:()=>({
    auth:{onAuthStateChange(){},getUser:async()=>({data:{user:{id:'viewer'}}})},
    from:()=>query,rpc:async(name,{op,payload,target})=>{
      if(op==='summary') return {data:{roadmap_state:'in_progress'}};
      if(op==='clients') return {data:[{id:'member',name:'Test Member',email:'member@example.invalid'}]};
      if(op==='save'){
        assert.equal(name,'review_member_profile');
        saves.push(structuredClone(payload));
        return {data:{...payload,revision:payload.revision+1}};
      }
      assert.equal(op,'read');
      assert.equal(name,search==='?health-score'?'member_health_questions':'review_member_profile');
      if(search==='?coach') assert.equal(target,'member');
      return {data:{answers:{},carried:{},roadmap:{},roadmap_missing:false,items:{},revision:0,source:null,...profile}};
    }
  })};
  for(const script of ['questions','health-questions','health-guide','intake']) w.eval(file(script+'.js'));
  await tick();
  const doc=w.document;
  if(search==='?coach'){
    const picker=doc.querySelector('select[aria-label=Client]');
    picker.value='member';
    picker.dispatchEvent(new w.Event('change'));
    await tick();
  }
  const fields = () => {
    const seen = new Map();
    const pages=doc.querySelectorAll('form select[aria-label] option').length;
    for(let i=0;i<pages;i++){
      const jump=doc.querySelector('form select[aria-label]');
      jump.selectedIndex=i;
      jump.dispatchEvent(new w.Event('change'));
      for(const field of doc.querySelectorAll('form label [name]')){
        seen.set(field.name,{label:field.closest('label').firstChild.textContent,value:field.value});
      }
    }
    return seen;
  };
  return {doc,saves,fields};
}

test('Member edit and save leave legacy 1s and their original prompts intact',async t=>{
  const bytes=Buffer.from(JSON.stringify(ones));
  const {doc,saves,fields}=await open(t,'',{revision:8,mk4_edition:1,answers:{...ones}});
  doc.querySelector('#profile > button').click();
  await tick();
  const items=fields();
  for(const key of Object.keys(ones)) assert.equal(items.get(key).value,'1');
  assert.match(items.get('health92').label,/Do you have the consistency/);
  assert.match(items.get('health123').label,/1= Easily relaxed/);
  assert.match(items.get('discovery62').label,/\(1-10\)$/);
  [...doc.querySelectorAll('form button')].find(b=>b.textContent==='Save progress').click();
  await tick();
  assert.equal(saves.length,1);
  assert.equal(saves[0].mk4_edition,1);
  assert.equal(saves[0].revision,8);
  assert.deepEqual(Buffer.from(JSON.stringify(saves[0].answers)),bytes);
  t.diagnostic(bytes.length+' legacy answer bytes identical in the simulated save payload');
});

for(const search of ['','?health-score']) {
  test('Revised enrollment uses stable keys before filtering and pagination '+search,async t=>{
    const {doc,fields,saves}=await open(t,search,{mk4_edition:2});
    const items=fields();
    assert.equal(items.get('health92').label,'92. Are your bowel movements consistent in quality and frequency throughout the average week?');
    assert.equal(items.get('health123').label,'123. How easy is it for you to mentally and physically relax? (1= Very hard to relax, 10=Easily relaxed)');
    assert.equal(items.get('discovery62').label,'62. How confident are you that ReVitalized Academy will help you achieve your goals? (1= Almost zero confidence, 10=I KNOW ReVitalized Academy will help me!)');
    const names=[...items.keys()];
    const start=names.indexOf('health94');
    assert.deepEqual(names.slice(start,start+8),[94,95,97,96,98,99,100,101].map(n=>'health'+n));
    for(const id of names.slice(start,start+8)) assert.match(items.get(id).label,/\?$/);
    assert.match(items.get('health98').label,/how many times/);
    assert.match(items.get('health97').label,/97\. Do you feel predictable bloating/);
    assert.match(items.get('health96').label,/96\. Do you get periods/);
    const input=doc.querySelector('[name=discovery62]');
    input.value='1';
    input.dispatchEvent(new doc.defaultView.Event('input'));
    [...doc.querySelectorAll('form button')].find(b=>b.textContent==='Save progress').click();
    await tick();
    assert.equal(saves[0].mk4_edition,2);
    assert.deepEqual(saves[0].answers,{discovery62:'1'});
  });
}

test('Coach review resolves saved 1s by question version, including untagged profiles',async t=>{
  for(const version of [undefined,1,2]){
    const {doc,saves}=await open(t,'?coach',{mk4_edition:version,answers:{...ones},revision:12});
    const labels=[...doc.querySelectorAll('dt')].filter(dt=>dt.nextElementSibling.textContent==='1').map(dt=>dt.textContent);
    assert.equal(labels.length,3);
    assert.match(labels[0],version===2?/Are your bowel movements consistent/:/Do you have the consistency/);
    assert.match(labels[1],version===2?/1= Very hard to relax/:/1= Easily relaxed/);
    assert.match(labels[2],version===2?/1= Almost zero confidence/:/\(1-10\)$/);
    assert.equal(saves.length,0);
  }
});

test('Unknown versions never display or save answers under guessed labels',async t=>{
  const {doc,saves}=await open(t,'',{mk4_edition:3,answers:{...ones},revision:2});
  assert.equal(doc.querySelector('form'),null);
  assert.match(doc.querySelector('main > [role=status]').textContent,/Profile unavailable/);
  assert.equal(saves.length,0);
});

test('Linked matches fill only gaps on normal intake save and preserve revision and source',async t=>{
  const {doc,saves}=await open(t,'',{revision:4,source:'linked',mk4_edition:2,
    answers:{health3:'Saved response'},carried:{health93:'Every other day'},
    roadmap:{most_concerning_symptoms:['From Roadmap'],bowel_movement_frequency:['1/day'],
      regular_supplements:['Yes'],regular_supplements_details:['Iron'],
      primary_goals:['Energy','Sleep','Other'],primary_goals_other:['Mobility']}});
  assert.equal(saves.length,0);
  [...doc.querySelectorAll('form button')].find(b=>b.textContent==='Save progress').click();
  await tick();
  assert.deepEqual(saves,[{revision:4,source:'linked',mk4_edition:2,
    answers:{health3:'Saved response',health67:'Iron',discovery10:'Energy, Sleep, Mobility'}}]);
});

test('No unlinked or malformed Roadmap values become coach answers',async t=>{
  for(const profile of [
    {source:null,roadmap:{most_concerning_symptoms:['Unlinked']}},
    {source:'linked',roadmap:{most_concerning_symptoms:'Malformed',primary_goals:'Invalid',
      regular_supplements:['Yes'],regular_supplements_details:['Prefer not to answer'],
      bowel_movement_frequency:['Unknown'],ninety_day_goal:['Separate question']}}
  ]){
    const {doc,saves}=await open(t,'?coach',profile);
    const rows=[...doc.querySelectorAll('details')].filter(d=>d.querySelector('summary').textContent.startsWith('Part '));
    assert.equal(rows.length,2);
    for(const row of rows) for(const dd of row.querySelectorAll('dd')) assert.equal(dd.textContent,'Unanswered');
    assert.equal(saves.length,0);
  }
});
