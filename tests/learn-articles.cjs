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
  const w=new JSDOM(read('member/courses/index.html'),{url:route+query,runScripts:'outside-only',pretendToBeVisual:true}).window;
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
        order(k,sort){if(table==='my_resources') return readArticles(call); call.order.push([k,sort.ascending]);return q;},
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

test('Detox links to the bowel log and shows only the member’s detox resources', async t => {
  const rows = ['Walking', 'Detox plan', 'Guide', 'Worksheet'].map(title => ({title, resource_url:'https://example.invalid/file'}));
  rows[2].category = 'Systemic detoxification';
  rows[3].tags = ['DETOX'];
  const {doc, calls, signOut} = await learn(t, {query:'?view=detox', readArticles:()=>({data:rows})});
  assert.deepEqual(calls.map(c => c.table), ['my_resources']);
  assert.equal(doc.querySelector('#course-workspace h1').textContent, 'Detox');
  assert.equal(doc.querySelector('#course-catalog a').search, '?section=program&action=bowel');
  assert.deepEqual([...doc.querySelectorAll('#course-catalog h3')].map(h => h.textContent), ['Detox plan','Guide','Worksheet']);
  signOut();
  assert.equal(doc.querySelector('#course-catalog h3'), null);
  const empty = await learn(t, {query:'?view=detox', readArticles:()=>({data:[]})});
  assert.match(empty.doc.querySelector('#course-catalog').textContent, /no assigned detox guides/);
  const trial = await learn(t, {query:'?view=detox', trial:true});
  assert.deepEqual(trial.calls, []);
  assert.equal(trial.doc.querySelector('#course-workspace h1').textContent, 'Learn');
});

test('Course-only trial cannot request the feed or a direct article',async t=>{
  const {calls,doc}=await learn(t,{trial:true,query:'?view=articles&article='+article(1).id});
  assert.equal(doc.querySelectorAll('.rva-course-switcher button').length,2);
  assert.equal(doc.querySelector('.rva-article-feed').hidden,true);
  assert.deepEqual(calls,[]);
});

test('Returning to an empty Learn tab shows the first publication without a reload',async t=>{
  const rows=[];
  const {doc,w,calls}=await learn(t,{readArticles:()=>({data:rows})});
  const panel=doc.querySelector('.rva-article-feed');
  assert.match(panel.textContent,/No articles have been published/);
  rows.push(article(1));
  doc.dispatchEvent(new w.Event('visibilitychange'));
  await tick();
  const link=panel.querySelector('.rva-article-card a');
  assert.equal(link?.textContent,rows[0].title);
  assert.equal(link.href,route+'?view=articles&article='+rows[0].id);
  assert.equal(calls.length,2);
  doc.querySelector('.rva-course-switcher button').click();
  doc.dispatchEvent(new w.Event('visibilitychange'));
  await tick();
  assert.equal(calls.length,2);
  assert.equal(panel.hidden,true);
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
  doc.dispatchEvent(new w.Event('visibilitychange'));
  await tick();
  assert.deepEqual(calls[2].range,[0,20]);
  assert.equal(doc.querySelectorAll('.rva-article-card').length,12);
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
  const link=find('#program-content-summary a');
  assert.equal(link.href,route+'?view=articles');
  assert.equal(link.target,'_blank');
  assert.match(link.getAttribute('aria-label'),/Articles 0.*new tab.*full membership required/);
  find('[data-program-content="articles"]').click();
  find('#program-content-new').click();
  find('#program-content-title-input').value='Demo';
  find('#content-body').value=' \t';
  find('#program-content-form').requestSubmit();
  await tick();
  assert.match(find('#program-content-form-status').textContent,/Enter article text/);
  find('#content-body').value='Draft text';
  state.rights.delete('learning.manage');
  w.document.dispatchEvent(new w.CustomEvent('ra:permissions-loaded'));
  find('#program-content-form').requestSubmit();
  await tick();
  assert.equal(find('#program-content-summary a'),null);
  assert.equal(state.calls.filter(call=>call.table==='learning_articles'&&call.op!=='select').length,0);
  w.document.dispatchEvent(new w.CustomEvent('ra:staff-access-reset'));
  assert.equal(find('#content-body').value,'');
  assert.equal(find('#program-content-modal').getAttribute('aria-hidden'),'true');
  find('[data-program-content="articles"]').click();
  assert.match(find('#program-content-list').textContent,/permission is required/);
  assert.equal(find('#program-content-list button'),null);
});

test('Core Content shows tagged posts and articles privately alongside assigned resources', async t => {
  const rows = Array.from({length:11}, (_,i) => ({
    id:i, tagged_at:article(i).published_at,
    ...(i ? {article_id:article(i).id,title:article(i).title} : {post_body:'<b>Meet at 9</b>'}),
  }));
  const {doc,calls,signOut} = await learn(t, {
    query:'?view=resources',readArticles:({table,range})=>table==='my_resources'
      ? {data:[{title:'Class notes',resource_url:'https://example.invalid/notes'}]}
      : {data:rows.slice(range[0],range[1]+1)}
  });
  const feed = doc.querySelector('#coach-content-feed');
  assert.deepEqual(calls.map(c=>c.table),['my_coach_content','my_resources']);
  assert.deepEqual(calls[0].order,[['tagged_at',false],['id',false]]);
  assert.match(doc.querySelector('#course-catalog').textContent,/Class notes/);
  assert.equal(feed.querySelector('.coach-post-body').textContent,rows[0].post_body);
  assert.equal(feed.querySelector('b'),null);
  assert.equal(feed.querySelector('a').href,route+'?view=articles&article='+article(1).id);
  assert.equal(feed.querySelectorAll('article').length,10);
  feed.querySelector('button').click();
  await tick();
  assert.equal(feed.querySelectorAll('article').length,11);
  signOut();
  assert.equal(doc.querySelector('#coach-content-feed'),null);
  const trial = await learn(t,{trial:true,query:'?view=resources'});
  assert.equal(trial.doc.querySelector('#coach-content-feed'),null);
  assert.deepEqual(trial.calls,[]);
});
