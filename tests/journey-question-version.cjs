const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {JSDOM}=require('jsdom');
const read=file=>readFileSync(file,'utf8');
const v2='platform-build-checklist-mk4-step2-v2';

async function walk(t,savedAnswers) {
  const {window:w}=new JSDOM(read('health-profile.html'),{url:'https://example.invalid/health-profile.html',runScripts:'outside-only'});
  t.after(()=>w.close());
  w.scrollTo=()=>{};
  w.CSS={escape:value=>value};
  w.sessionStorage.setItem('ra_enrollment_context_v2',JSON.stringify({full_name:'Example Member',email:'member@example.invalid',enrollment_for:'self'}));
  let saved;
  w.RA_HEALTH_PROFILE_JOURNEY={savedAnswers,saveProgress:async data=>{saved=data.answers;}};
  for(const f of ['data-1','data-2','data-3','data-4','engine']) w.eval(read('js/health-profile91-'+f+'.js'));
  const questions=new Map();
  if(w.document.querySelector('[data-health91-form]').hidden){
    const recovery=w.document.querySelector('[data-health91-recovery]');
    return {questions,saved,warning:!recovery.hidden && recovery.querySelector('h2').textContent};
  }
  for(let i=0;i<50;i++){
    for(const el of w.document.querySelectorAll('[data-question-id]')) {
      questions.set(el.dataset.questionId,{label:el.querySelector('label').textContent,
        number:el.querySelector('.health91-question-number').textContent,
        answer:el.querySelector('input:checked, textarea')?.value});
    }
    const next=w.document.querySelector('[data-health91-next]');
    if(next.textContent.includes('Submit')) break;
    next.click();
    await new Promise(resolve=>setImmediate(resolve));
  }
  return {questions,saved};
}
test('legacy Journey ratings keep their question, value and type on resume',async t=>{
  const old={diagnostic_092:'1',diagnostic_123:1,discovery_62:1};
  const before=Buffer.from(JSON.stringify(old));
  const {questions:q,saved}=await walk(t,old);
  assert.match(q.get('diagnostic_092').label,/Do you have the consistency/);
  assert.match(q.get('diagnostic_123').label,/1= Easily relaxed/);
  assert.match(q.get('discovery_62').label,/\(1-10\)/);
  for(const id of Object.keys(old)) assert.equal(q.get(id).answer,'1');
  assert.equal(saved.health_profile_question_set,undefined);
  const after=Buffer.from(JSON.stringify(Object.fromEntries(Object.keys(old).map(id=>[id,saved[id]]))));
  assert.deepEqual(before,after);
  t.diagnostic(before.length+' bytes compared, 0 changed');
});
test('new and resumed v2 forms use revised prompts and display 97 before 96',async t=>{
  for(const a of [{},{health_profile_question_set:v2,diagnostic_092:'1'}]){
    const {questions:q,saved}=await walk(t,a);
    assert.equal(saved.health_profile_question_set,v2);
    assert.match(q.get('diagnostic_092').label,/consistent in quality and frequency/);
    assert.match(q.get('diagnostic_123').label,/1= Very hard to relax/);
    assert.match(q.get('discovery_62').label,/1= Almost zero confidence/);
    assert.equal(q.get('discovery_62').number,'62');
    const group=[...q].filter(([key])=>/^diagnostic_(09[4-9]|10[01])$/.test(key));
    assert.deepEqual(group.map(([,v])=>Number(v.number)),[94,95,97,96,98,99,100,101]);
    for(const [,v] of group) assert.match(v.label,/\?$/);
  }
});

test('an unknown edition cannot reinterpret a saved rating',async t=>{
  const {questions,saved,warning}=await walk(t,{health_profile_question_set:'unknown',diagnostic_092:1});
  assert.equal(questions.size,0);
  assert.equal(saved,undefined);
  assert.match(warning,/cannot open your saved answers/);
});
