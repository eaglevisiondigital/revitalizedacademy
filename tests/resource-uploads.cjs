'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const { JSDOM }=require('jsdom');
const { installBetaFixture }=require('./helpers/beta-core-fixture.cjs');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const read=file=>fs.readFileSync(file,'utf8');

async function editor(t) {
  const w=new JSDOM(read('portal/index.html'),{runScripts:'outside-only',url:'https://example.invalid/portal/'}).window;
  t.after(()=>w.close());
  const d=w.document;
  const {client,state}=installBetaFixture(w);
  const uploaded=[],removed=[],signed=[];
  client.storage={from(bucket){
    assert.equal(bucket,'learning-resources');
    return {
      async upload(path,file,options){uploaded.push({path,file,options});return {error:null};},
      async remove(paths){removed.push(...paths);return {error:null};},
      async createSignedUrl(path,ttl){signed.push([path,ttl]);return {data:{signedUrl:'https://example.invalid/file'}};}
    };
  }};
  w.HTMLAnchorElement.prototype.click=()=>{};
  w.eval(read('portal/portal-programs.js'));
  await tick();
  d.querySelector('[data-program-content="resources"]').click();
  d.getElementById('program-content-new').click();
  d.getElementById('program-content-title-input').value='Getting started';
  const input=d.getElementById('content-resource-file');
  const file=new w.File(['%PDF-1.4'],'private filename.pdf',{type:'application/pdf'});
  const choose=value=>Object.defineProperty(input,'files',{configurable:true,value:[value]});
  const save=async()=>{d.getElementById('program-content-form').requestSubmit();await tick();await tick();};
  return {d,state,uploaded,removed,signed,choose,file,save,url:d.getElementById('content-resource-url')};
}

test('Upload actual bytes, save durable reference and issue short-lived staff download',async t=>{
  const {d,state,uploaded,removed,signed,choose,file,save}=await editor(t);
  choose(file);
  await save();
  assert.equal(uploaded.length,1);
  const {path,options}=uploaded[0];
  assert.match(path,/^[0-9a-f-]{36}\.pdf$/);
  assert.equal(uploaded[0].file,file);
  assert.equal(options.upsert,false);
  const row=state.tables.resource_library[0];
  assert.equal(row.resource_url,'resource-file:'+path);
  assert.equal(row.status,'draft');
  assert.deepEqual(removed,[]);
  d.querySelector('.program-content-row-actions button.edit').click();
  await tick();
  assert.deepEqual(signed,[[path,60]]);
});

test('Reject unsupported files, unsafe URLs, oversized files and dual input; URL alone still saves',async t=>{
  const {state,uploaded,choose,file,url,save}=await editor(t);
  choose({type:'text/html',size:100});
  await save();
  choose({type:'application/pdf',size:26214401});
  await save();
  choose(null);url.value='javascript:alert(1)';
  await save();
  choose(file);url.value='https://example.invalid/file';
  await save();
  assert.equal(state.tables.resource_library,undefined);
  choose(null);
  await save();
  assert.equal(state.tables.resource_library[0].resource_url,url.defaultValue||'https://example.invalid/file');
  assert.deepEqual(uploaded,[]);
});

test('A rejected draft insert requests cleanup of only the just-uploaded object',async t=>{
  const {state,uploaded,removed,choose,file,save}=await editor(t);
  state.overrides.resource_library={error:{message:'Duplicate key'}};
  choose(file);
  await save();
  assert.deepEqual(removed,[uploaded[0].path]);
});

test('Members request their assigned resources and sign on click only',async t=>{
  const w=new JSDOM(read('member/courses/index.html'),{runScripts:'outside-only',url:'https://example.invalid/member/courses/?view=resources'}).window;
  t.after(()=>w.close());
  const {state,client}=installBetaFixture(w);
  state.overrides.member_paid_access_allowed={data:true};
  state.tables.my_resources=[{title:'Guide',resource_url:'resource-file:test.pdf'},{title:'Video',resource_url:'https://example.invalid/watch'}];
  const calls=[];
  client.storage={from:bucket=>({createSignedUrl:async(path,ttl)=>{calls.push([bucket,path,ttl]);return {data:{signedUrl:'https://example.invalid/file'}};}})};
  w.HTMLAnchorElement.prototype.click=()=>{};
  w.RVA_ENV={};w.supabase={createClient:()=>client};
  w.eval(read('member/courses/catalog.js'));
  await tick();
  const feed=w.document.querySelector('.rva-article-feed');
  assert.equal(feed.querySelector('a').href,'https://example.invalid/watch');
  assert.deepEqual(calls,[]);
  feed.querySelector('button').click();
  await tick();
  assert.deepEqual(calls,[['learning-resources','test.pdf',60]]);
});
