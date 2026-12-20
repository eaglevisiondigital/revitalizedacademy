'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {JSDOM} = require('jsdom');

const tick = () => new Promise(resolve=>setImmediate(resolve));
const source = name => readFileSync('member/intake/'+name,'utf8');
const labels = ["What's your birthday?",'What are the names of your immediate family?',
  "What's your shipping address",'Who is your emergency contact?'];

async function open(t,record={},search='') {
  const {window:w} = new JSDOM(source('index.html'),{
    url:'https://example.invalid/member/intake/'+search,runScripts:'outside-only'
  });
  t.after(()=>w.close());
  w.HTMLElement.prototype.scrollIntoView = ()=>{};
  const query={select:()=>query,eq:()=>query,order:()=>query,limit:async()=>({data:[]})};
  w.RVA_ENV={};
  w.supabase={createClient:()=>({
    auth:{onAuthStateChange(){},getUser:async()=>({data:{user:{id:'member'}}})},
    from:()=>query, rpc:async (name,{op})=>{
      if(op==='summary') return {data:{roadmap_state:'in_progress'}};
      if(op==='clients') return {data:[{id:'member',name:'Rowan Example',email:'test@example.invalid'}]};
      assert.equal(op,'read');
      return {data:{answers:{},carried:{},roadmap:{},roadmap_missing:false,items:{},revision:0,...record}};
    }
  })};
  for(const file of ['questions','health-questions','health-guide','intake']) w.eval(source(file+'.js'));
  await tick();
  return w.document;
}

test('Both entry points show exactly the four original enrollment fields, then Measurements, Diagnostic and Discovery',async t=>{
  for(const mode of ['','?health-score']){
    const doc = await open(t,{},mode);
    assert.deepEqual([...doc.querySelectorAll('form label')].map(l=>l.textContent),
      labels.map((label,i)=>(i+1)+'. '+label));
    assert.deepEqual([...doc.querySelectorAll('form [name]')].map(c=>c.name),['basic1','basic2','basic3','basic4']);
    const titles = [...doc.querySelectorAll('form select[aria-label] option')].map(o=>o.text.split(' · ')[0]);
    assert.deepEqual([...new Set(titles)],['Basic Info','Measurements','Part 1 - Health Diagnostic','Part 2 - Discovery Profile']);
    assert.equal(titles.lastIndexOf('Part 1 - Health Diagnostic')+1,titles.indexOf('Part 2 - Discovery Profile'));
    assert.doesNotMatch(doc.body.textContent,/New Lead/);
  }
});

test('A stale completed marker cannot suppress missing Basic Info. Editing starts at the saved first field.',async t=>{
  const doc=await open(t,{completed:true,revision:1,answers:{basic1:'1960-01-01',basic3:'Legacy address',discovery1:'Alex'}});
  assert.match(doc.querySelector('main > [role=status]').textContent,/in progress/i);
  assert.match(doc.querySelector('#profile summary').textContent,/Basic Info · 2 of 4 saved/);
  assert.deepEqual([...doc.querySelectorAll('form [name]')].map(c=>c.name),['basic2','basic4']);
  doc.querySelector('#profile > button').click();
  await tick();
  assert.equal(doc.querySelector('form [name]').value,'1960-01-01');
  assert.equal(doc.querySelector('[name=basic3]').value,'Legacy address');
});

test('Coach review maps prior answers to their original IDs in the new order',async t=>{
  const doc=await open(t,{answers:{lead8:'Historical',basic3:'Shipping',rating1:'8',health2:'Concern',discovery1:'Name'}},'?coach');
  const picker=doc.querySelector('select[aria-label=Client]');
  picker.value='member';
  picker.dispatchEvent(new doc.defaultView.Event('change'));
  await tick();
  const sections=[...doc.querySelectorAll('details')];
  assert.deepEqual(sections.map(s=>s.querySelector('summary').textContent),
    ['Earlier responses','Basic Info','Measurements','Part 1 - Health Diagnostic','Part 2 - Discovery Profile']);
  assert.match(sections[1].textContent,/Shipping/);
  assert.match(sections[3].textContent,/Concern/);
  assert.match(sections[4].textContent,/Name/);
  assert.equal(doc.querySelector('form'),null);
});

test('The secure Journey asks for the enrollment link before exposing any questions',async t=>{
  const {window:w} = new JSDOM(readFileSync('health-profile.html','utf8'),{
    url:'https://example.invalid/health-profile.html',runScripts:'outside-only'
  });
  t.after(()=>w.close());
  w.RVA_ENV={edgeBaseUrl:'https://example.invalid/functions/v1'};
  w.sessionStorage.setItem('ra_enrollment_context_v2',JSON.stringify({email:'other@example.invalid'}));
  for (const path of ['health-profile107-bridge','health-profile91-engine']) w.eval(readFileSync('js/'+path+'.js','utf8'));
  assert.equal(w.sessionStorage.getItem('ra_enrollment_context_v2'),null);
  assert.equal(w.document.querySelector('[data-health91-form]').hidden,true);
  assert.equal(w.document.querySelector('[data-health91-recovery]').hidden,false);
  assert.equal(w.document.querySelectorAll('[data-health91-stage] [name]').length,0);
});

// Justyn Oliver, Enrollment Form Changes Part 1, Basecamp 10614847189.
const instructions = [
  "Think specifically about the past 30 days and rate your lifestyle on how consistently you practice these habits and how well it seems to be working for you.",
  "The only wrong answer is a dishonest one",
  "1= Weak. Rarely doing it, with minimal results",
  "10= Strong. Very consistent, with clear, reliable results"
];
const hydration = 'From 1-10, how consistently are you keeping hydrated, whole foods, staying physically active, getting restful sleep and how regularly are you having comfortable, regular bowel movements & urination?';
const gut = 'From 1–10, how consistently do you eat a wide variety of plant foods, fermented foods, and fibers that you digest well, and how well does your gut respond through digestion, stool quality, and regularity?';
const hormones = 'From 1–10, how well have you tried to eliminate hormone disruptors from your daily life and support a athletic physique and stable energy, mood, and libido by prioritizing your sleep, nutrition, exercise, recovery, and stress-management habits?';
const onset = '10. Was there a specific illness, injury, pregnancy, surgery, medication, stressful event, infection, lifestyle change, or other event around the time the health symptoms started?';
const order = ['1b','1a','1d','1e','1c','1f'];

test('Member enrollment and Health Score apply all Dec 17 diagnostic changes with stable answer keys',async t=>{
  for(const mode of ['','?health-score']){
    const doc=await open(t,{},mode);
    const goTo = index=>{
      const jump=doc.querySelector('form select[aria-label]');
      jump.selectedIndex=index;
      jump.dispatchEvent(new doc.defaultView.Event('change'));
    };
    const question = name=>doc.querySelector('[name="'+name+'"]').closest('label').firstChild.textContent;
    goTo(2);
    assert.deepEqual([...doc.querySelectorAll('form > p')].slice(0,4).map(p=>p.textContent),instructions);
    const fields = [...doc.querySelectorAll('form label select')];
    assert.deepEqual(fields.map(f=>f.name),['rating2','rating1','rating4','rating5','rating3','rating6']);
    assert.deepEqual(fields.map(f=>question(f.name).split('.')[0]),order);
    assert.equal(question('rating1'),'1a. '+hydration);
    goTo(3);
    assert.equal(question('rating7'),'1g. '+gut);
    assert.equal(question('rating8'),'1h. '+hormones);
    goTo(5);
    assert.equal(question('health10'),onset);
  }
});

test('Journey displays the same diagnostic edits and restores each answer under its original ID',async t=>{
  const {window:w}=new JSDOM(readFileSync('health-profile.html','utf8'),{
    url:'https://example.invalid/health-profile.html',runScripts:'outside-only'
  });
  t.after(()=>w.close());
  w.scrollTo=()=>{};
  w.CSS={escape:value=>value};
  w.sessionStorage.setItem('ra_enrollment_context_v2',JSON.stringify({
    full_name:'Test Member',email:'member@example.invalid',enrollment_for:'self'
  }));
  let saved;
  w.RA_HEALTH_PROFILE_JOURNEY={
    savedAnswers:{diagnostic_01a:'8',diagnostic_01b:'5'},
    saveProgress:async data=>{saved=data;}
  };
  for(const file of ['data-1','data-2','data-3','data-4','engine']){
    w.eval(readFileSync('js/health-profile91-'+file+'.js','utf8'));
  }
  const next=async()=>{w.document.querySelector('[data-health91-next]').click(); await tick();};
  const stage=w.document.querySelector('[data-health91-stage]');
  const label=id=>stage.querySelector('[data-question-id="diagnostic_'+id+'"] label').textContent;
  await next();
  assert.equal(saved.sectionKey,'diagnostic_01a');
  assert.deepEqual([...stage.querySelectorAll('header p')].map(p=>p.textContent),instructions);
  assert.deepEqual([...stage.querySelectorAll('.health91-question-number')].slice(0,6).map(n=>n.textContent),order);
  assert.equal(label('01a'),hydration);
  assert.equal(label('01g'),gut);
  assert.equal(label('01h'),hormones);
  await next();
  assert.equal(saved.answers.diagnostic_01a,'8');
  assert.equal(saved.answers.diagnostic_01b,'5');
  assert.equal('10. '+label('010'),onset);
  assert.equal(stage.querySelector('[data-question-id=diagnostic_010] .health91-question-number').textContent,'10');
});

test('Coach reads stored Diagnostic 92/123 and Discovery 62 with original labels and literal answers',async t=>{
  for(const edition of [undefined,1,2]){
    const answers={health92:'Same all week',health123:'2',discovery62:'9'};
    const doc=await open(t,{answers,...(edition ? {mk4_edition:edition} : {})},'?coach');
    const picker=doc.querySelector('select[aria-label=Client]');
    picker.value='member';
    picker.dispatchEvent(new doc.defaultView.Event('change'));
    await tick();
    const fields=[...doc.querySelectorAll('dt')];
    const expected=edition===2
      ? ['92. Are your bowel movements','123. How easy','62. How confident']
      : ['92. Do you have the consistency','123. How easy','62. How confident'];
    for(const [index,start] of expected.entries()){
      const field=fields.find(f=>f.textContent.startsWith(start));
      assert.equal(field.nextElementSibling.textContent,Object.values(answers)[index]);
      if(index===1) assert.ok(field.textContent.includes(edition===2?'1= Very hard to relax':'1= Easily relaxed'));
      if(index===2) assert.ok(field.textContent.includes(edition===2?'Almost zero confidence':'(1-10)'));
    }
  }
});
