const {test} = require('node:test');
const assert = require('node:assert/strict');
const store = require('../helpers/learn-article-store.cjs');

test('Learn articles enforce staff attribution, member access and publication boundaries',async t=>{
  const {owner,member,other,inactive,as,db,close}=await store();
  t.after(close);
  const add='insert into learning_articles(title,body) values($1,$2) returning id,status,published_at,updated_at';
  const read='select title,body from learning_articles';
  await assert.rejects(as('',read,[],'anon'),{code:'42501'});
  for(const user of [member,other,inactive])await assert.rejects(as(user,add,['Title','Body']),{code:'42501'});
  for(const fields of [['  ','text'],['test','\t\n'],['test','x'.repeat(50001)]]) {
    await assert.rejects(as(owner,add,fields),{code:'23514'});
  }
  await assert.rejects(as(owner,"insert into learning_articles(title,body,created_by) values('A','B',$1)",[member]),{code:'42501'});
  await assert.rejects(as(owner,"insert into learning_articles(title,body,status) values('A','B','published')"));
  const [draft]=await as(owner,add,['A','B']);
  assert.equal(draft.status,'draft');
  assert.equal(draft.published_at,null);
  assert.deepEqual(await as(member,read),[]);
  const [live]=await as(owner,"update learning_articles set status='published' where id=$1 returning published_at",[draft.id]);
  assert.ok(live.published_at);
  assert.deepEqual(await as(member,read),[{title:'A',body:'B'}]);
  assert.deepEqual(await as(other,read),[]);
  assert.deepEqual(await as(inactive,read),[]);
  await assert.rejects(as(member,'select created_by,updated_by from learning_articles'),{code:'42501'});
  await assert.rejects(as(owner,'update learning_articles set published_at=now()'),{code:'42501'});
  for(const user of [member,other,inactive])assert.deepEqual(await as(user,"update learning_articles set body='X' returning id"),[]);
  const [edited]=await as(owner,"update learning_articles set body='C' returning published_at");
  assert.deepEqual(edited.published_at,live.published_at);
  assert.deepEqual(await as(member,read),[{title:'A',body:'C'}]);
  const [audit]=(await db.query('select created_by,updated_by from learning_articles')).rows;
  assert.deepEqual(audit,{created_by:owner,updated_by:owner});
  await db.query("set local test.article_access='no'");
  assert.deepEqual(await as(member,read),[]);
  await db.query("set local test.article_access='yes'");
  await as(owner,"update learning_articles set status='archived'");
  assert.deepEqual(await as(member,read),[]);
  assert.deepEqual(await as(owner,read),[{title:'A',body:'C'}]);
  await assert.rejects(as(owner,'delete from learning_articles'),{code:'42501'});
});
