'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync:read} = require('node:fs');
const fixture = require('./member-profile-score-db.cjs');
const {JSDOM} = require('jsdom');

test('MK4 saves Part 2 with its edition and restores all three prompts without changing keys',async t=>{
  const {db,call,actor} = await fixture();
  t.after(()=>db.close());
  await db.exec('reset role');
  await db.exec(read('supabase/environment-migrations/member-profile/20261220021500_mk4_edition.sql','utf8'));
  await db.exec('set role authenticated');
  await actor(3);
  const first = await call('read');
  assert.equal(first.mk4_edition,2);
  const answers = {health92:'Consistent',health123:'2',discovery62:'8'};
  const saved = await call('save',null,{...first,answers});
  assert.equal(saved.mk4_edition,2);
  assert.deepEqual((await call('read')).answers,answers);
  await assert.rejects(call('save',null,{...saved,mk4_edition:1}),{code:'40001'});
  const w = new JSDOM(read('member/intake/index.html','utf8'),{
    url:'https://example.invalid/member/intake/',runScripts:'outside-only'
  }).window;
  t.after(()=>w.close());
  w.HTMLElement.prototype.scrollIntoView=()=>{};
  const query={select:()=>query,eq:()=>query,order:()=>query,limit:async()=>({data:[]})};
  w.RVA_ENV={};
  w.supabase={createClient:()=>({
    auth:{onAuthStateChange(){},getUser:async()=>({data:{user:{id:'member'}}})},
    from:()=>query,rpc:async(name,{op,payload})=>({data:await call(op,null,payload)})
  })};
  for(const f of ['questions','health-questions','health-guide','intake'])
    w.eval(read('member/intake/'+f+'.js','utf8'));
  const doc=w.document;
  await new Promise(resolve=>setTimeout(resolve,100));
  Array.from(doc.querySelectorAll('button')).find(b=>b.textContent==='Edit saved answers').click();
  const seen={};
  for(let i=0;i<doc.querySelector('form select[aria-label]').options.length;i++){
    const jump=doc.querySelector('form select[aria-label]');
    jump.selectedIndex=i;
    jump.dispatchEvent(new w.Event('change'));
    for(const name of Object.keys(answers)){
      const input=doc.querySelector('[name="'+name+'"]');
      if(!input) continue;
      assert.equal(input.value,answers[name]);
      seen[name]=input.closest('label').firstChild.textContent;
      if(name==='health92'){
        input.value='Consistent all week';
        input.dispatchEvent(new w.Event('input'));
        Array.from(doc.querySelectorAll('button')).find(b=>b.textContent==='Save progress').click();
        await new Promise(resolve=>setTimeout(resolve,100));
        assert.equal((await call('read')).answers.health92,input.value);
      }
    }
  }
  assert.deepEqual(seen,{
    health92:'92. Are your bowel movements consistent in quality and frequency throughout the average week?',
    health123:'123. How easy is it for you to mentally and physically relax? (1= Very hard to relax, 10=Easily relaxed)',
    discovery62:'62. How confident are you that ReVitalized Academy will help you achieve your goals? (1= Almost zero confidence, 10=I KNOW ReVitalized Academy will help me!)'
  });
});
