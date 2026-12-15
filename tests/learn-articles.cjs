'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM}=require('jsdom');
const {installBetaFixture}=require('./helpers/beta-core-fixture.cjs');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const read=file=>fs.readFileSync(file,'utf8');
const route='https://example.invalid/member/courses/';
const article=i=>({id:'af220007-4000-4000-8000-'+String(i).padStart(12,'0'),title:'Guide '+i,description:'Learn '+i,
  status:'published',published_at:'2026-12-12T10:00:00Z'});

async function learn(t,{trial=false,query='?view=articles',readArticles}={}) {
  const w=new JSDOM(read('member/courses/index.html'),{url:route+query,runScripts:'outside-only'}).window;
  t.after(()=>w.close());
  const calls=[];
  let signOut;
  const client={
    auth:{getUser:async()=>({data:{user:{id:'member'}}}),onAuthStateChange(fn){signOut=()=>fn('SIGNED_OUT');}},
    rpc:async name=>({data:name==='member_paid_access_allowed'?!trial:name==='member_course_trial_ready'?trial:[]}),
    from(table) {
      const call={table,filters:{},order:[]};
      calls.push(call);
      const q={select(fields){call.fields=fields;return q;},eq(k,v){call.filters[k]=v;return q;},
        order(k,sort){call.order.push([k,sort.ascending]);return q;},
        range(start,end){call.range=[start,end];return readArticles(call);},
        maybeSingle(){return readArticles(call);}};
      return q;
    }
  };
  w.RVA_ENV={};
  w.supabase={createClient:()=>client};
  w.eval(read('member/courses/catalog.js'));
  await tick();
  return {doc:w.document,signOut,calls,w};
}

test('Course-only trial cannot request the feed or a direct article',async t=>{
  const {calls,doc}=await learn(t,{trial:true,query:'?view=articles&article='+article(1).id});
  assert.equal(doc.querySelectorAll('.rva-course-switcher button').length,2);
  assert.equal(doc.querySelector('.rva-article-feed').hidden,true);
  assert.deepEqual(calls,[]);
});

test('Articles load independently of enrollment, paginate and preserve course switching',async t=>{
  const rows=Array.from({length:12},(_,i)=>article(i));
  const {calls,doc,w}=await learn(t,{readArticles:({range:[start,end]})=>({data:rows.slice(start,end+1)})});
  assert.equal(doc.querySelectorAll('.rva-article-card').length,10);
  assert.equal(calls[0].table,'learning_articles');
  assert.equal(calls[0].filters.status,'published');
  assert.ok(!calls[0].fields.includes('body'));
  assert.deepEqual(calls[0].order,[['published_at',false],['id',false]]);
  doc.querySelector('.rva-article-feed button').click();
  await tick();
  assert.deepEqual(calls[1].range,[10,20]);
  assert.equal(doc.querySelectorAll('.rva-article-card').length,12);
  assert.equal(doc.activeElement.textContent,'Guide 10');
  doc.querySelector('.rva-course-switcher button').click();
  await tick();
  assert.equal(doc.querySelector('.rva-article-feed').childElementCount,0);
  assert.match(doc.querySelector('.rva-course-list').textContent,/No courses/);
  assert.equal(w.location.search,'?view=library');
});

test('Article detail checks publication, rejects malformed links and clears on sign-out',async t=>{
  const malformed=await learn(t,{query:'?view=articles&article=garbage'});
  assert.equal(malformed.calls.length,0);
  assert.match(malformed.doc.body.textContent,/article is unavailable/);
  let resolve;
  const item=article(1);
  const {calls,doc,signOut}=await learn(t,{query:'?view=articles&article='+item.id,
    readArticles:()=>new Promise(r=>{resolve=r;})});
  assert.deepEqual(calls[0].filters,{status:'published',id:item.id});
  signOut();
  resolve({data:{...item,body:'Private body'}});
  await tick();
  assert.doesNotMatch(doc.body.textContent,/Private body/);
  assert.equal(doc.querySelector('#course-workspace').hidden,true);
});

test('Read error offers a retry, empty responses do not strand a spinner',async t=>{
  let count=0;
  const {doc}=await learn(t,{readArticles:()=>++count===1?{error:{code:'42501'}}:{data:[]}});
  const panel=doc.querySelector('.rva-article-feed');
  assert.match(panel.textContent,/could not be loaded/);
  panel.querySelector('button').click();
  await tick();
  assert.match(panel.textContent,/No articles/);
  assert.doesNotMatch(panel.textContent,/Loading/);
});

test('Article authoring rejects empty text and loses write access on permission revocation',async t=>{
  const w=new JSDOM(read('portal/index.html'),{url:'https://example.invalid/portal/',runScripts:'outside-only'}).window;
  t.after(()=>w.close());
  const {state}=installBetaFixture(w);
  w.eval(read('portal/portal-programs.js'));
  await tick();
  const find=s=>w.document.querySelector(s);
  find('[data-program-content="articles"]').click();
  find('#program-content-new').click();
  find('#program-content-title-input').value='Demo';
  find('#content-body').value=' \t';
  find('#program-content-form').requestSubmit();
  await tick();
  assert.match(find('#program-content-form-status').textContent,/Enter article text/);
  find('#content-body').value='Draft text';
  state.rights.delete('learning.manage');
  find('#program-content-form').requestSubmit();
  await tick();
  assert.equal(state.calls.filter(call=>call.table==='learning_articles'&&call.op!=='select').length,0);
  w.document.dispatchEvent(new w.CustomEvent('ra:staff-access-reset'));
  assert.equal(find('#content-body').value,'');
  assert.equal(find('#program-content-modal').getAttribute('aria-hidden'),'true');
  find('[data-program-content="articles"]').click();
  assert.match(find('#program-content-list').textContent,/permission is required/);
  assert.equal(find('#program-content-list button'),null);
});
