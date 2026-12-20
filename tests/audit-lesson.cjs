'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID, randomInt} = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const root = path.join(__dirname,'../member/courses/lesson');
const page = fs.readFileSync(path.join(root,'index.html'),'utf8');
const script = fs.readFileSync(path.join(root,'lesson.js'),'utf8');
const tick = () => new Promise(resolve=>setImmediate(resolve));
const embed = () => 'https://iframe.mediadelivery.net/embed/'+randomInt(1,1000000)+'/'+randomUUID();

async function open(t, options={}) {
  const user = randomUUID(), enrollment = randomUUID(), lesson = randomUUID();
  const query = new URLSearchParams({enrollment,lesson,...options.params});
  // JSDOM's default resource loader is disabled. Only the local lesson script runs.
  const dom = new JSDOM(page, {runScripts:'outside-only',url:'https://example.invalid/member/courses/lesson/?'+query});
  t.after(()=>dom.window.close());
  const w=dom.window, doc=w.document;
  const row = {user_id:user, enrollment_id:enrollment, lesson_id:lesson, lesson_title:'<b>Lesson</b>', media_url:embed(),...options.row};
  const calls = [];
  let authChange;
  w.RVA_ENV = {environment:'staging', supabaseUrl:'https://bvooallokgfktssadsrv.supabase.co', ...options.env};
  w.supabase = {createClient:()=>({
    auth:{
      getUser:async()=>options.auth || {data:{user:{id:user}}},
      onAuthStateChange:fn=>{authChange=fn;}
    },
    rpc:async name=>{calls.push(name); return options.access || {data:true};},
    from(table){
      calls.push(table);
      return {
        select(columns){calls.push(columns);return this;},
        eq(k,v){calls.push([k,v]);return this;},
        maybeSingle:async()=>table==='my_courses'?{data:{enrollment_id:enrollment,status:options.status||'active'}}:options.pending || {data:row,error:options.error}
      };
    }
  })};
  w.eval(script);
  await tick();
  return {w,doc,calls,row,authChange,frame:()=>doc.querySelector('iframe')};
}

test('the player filters on identity, enrollment and lesson and treats titles as text',async t=>{
  const {frame,row,doc,calls,authChange}=await open(t);
  assert.deepEqual(calls,['member_paid_access_allowed','my_courses','enrollment_id,status',['enrollment_id',row.enrollment_id],'my_course_lessons',
    'user_id,enrollment_id,lesson_id,lesson_title,media_url',
    ['user_id',row.user_id],['enrollment_id',row.enrollment_id],['lesson_id',row.lesson_id]]);
  assert.equal(frame().src,row.media_url);
  assert.equal(frame().title,row.lesson_title);
  assert.equal(doc.querySelector('h1 b'),null);
  assert.equal(frame().referrerPolicy,'strict-origin');
  authChange('SIGNED_OUT',null);
  assert.equal(frame(),null);
  assert.equal(doc.querySelector('h1').textContent,'Learn');
});

test('invalid IDs, wrong project, unauthenticated and unpaid sessions cannot query lessons',async t=>{
  for (const opts of [{status:'paused'},{status:'cancelled'},{params:{lesson:'bad'}},{params:{enrollment:''}},{env:{supabaseUrl:'https://example.invalid'}},
    {auth:{data:{user:null}}},{access:{data:false}},{access:{data:'true'}},{access:{data:true,error:{}}}]) {
    const {frame,calls}=await open(t,opts);
    assert(!calls.includes('my_course_lessons'));
    assert.equal(frame(),null);
  }
});

test('no frame for mismatched records, query errors, unapproved origins or non-embed paths',async t=>{
  for (const opts of [{row:{user_id:randomUUID()}},{row:{enrollment_id:randomUUID()}},{row:{lesson_id:randomUUID()}},
    {error:{}},{pending:Promise.resolve({data:null})}, ...[null,'',embed().replace('https:','http:'),
      embed().replace('.net/','.net.example.invalid/'),embed().replace('://','://user@'),
      embed().replace('/embed/','/play/'),embed()+'/extra','javascript:void(0)'].map(media_url=>({row:{media_url}}))]) {
    const {frame,doc}=await open(t,opts);
    assert.equal(frame(),null);
    assert.equal(doc.getElementById('lesson-status').textContent,'Lesson unavailable');
  }
});

test('pending lesson responses cannot restore the player after sign-out or pagehide',async t=>{
  for (const event of ['SIGNED_OUT','pagehide']) {
    let finish;
    const pending = new Promise(resolve=>{finish=resolve;});
    const {w,frame,row,authChange,calls}=await open(t,{pending});
    assert(calls.includes('my_course_lessons'));
    if (event==='SIGNED_OUT') authChange(event,null);
    else w.dispatchEvent(new w.Event(event));
    finish({data:row});
    await tick();
    assert.equal(frame(),null);
  }
});
