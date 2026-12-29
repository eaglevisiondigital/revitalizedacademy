'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { randomUUID } = require('node:crypto');
const { JSDOM } = require('jsdom');
const tick = () => new Promise(resolve => setImmediate(resolve));

async function thread(t, {comments = [], sign}) {
  const dom = new JSDOM('<main></main>', {url:'https://example.test/member/community/',runScripts:'outside-only'});
  const {window} = dom;
  global.window = window;
  global.document = window.document;
  t.after(() => { window.close(); delete global.window; delete global.document; });
  window.eval(readFileSync('member/profile-photo/profile-photo.js','utf8'));
  const { renderFeed } = await import('../member/community/feed-groups.mjs');
  const post = {post_id: randomUUID(),space_id:randomUUID(),body:'Walk today?'};
  const person = randomUUID();
  const origin = 'https://test.supabase.co';
  const path = id => id+'/'+id+'.jpg';
  const client = {
    supabaseUrl:origin,
    from(table) {
      let result = comments;
      const request = {
        select(columns) {
          if (table==='my_community_comments') assert.match(columns,/author_name/);
          else assert.equal(columns,'id');
          return request;
        },
        eq(k,v) { result=result.filter(row => row[k]===v); return request; },
        order() { return request; },
        limit(n) { return Promise.resolve({data:result.slice(0,n), count:result.length}); },
        upsert(entry) {
          assert.equal(table,'community_comments');
          assert.equal(entry.author_user_id,person);
          assert.equal(entry.author_name,undefined);
          comments.unshift({...entry, author_name:'Casey',created_at:new Date().toISOString()});
          return request;
        },
        maybeSingle() { return Promise.resolve({data:result[0]}); },
      };
      return request;
    },
    async rpc(name, {p_user_ids}) {
      assert.equal(name,'get_visible_member_profile_photos');
      return {data:p_user_ids.map(id=>({user_id:id,object_path:path(id)}))};
    },
    storage:{from:bucket=>({
      async createSignedUrls(paths, seconds) {
        assert.equal(bucket,'member-profile-photos');
        assert.equal(seconds,300);
        return {data:await sign(paths, p=>origin+'/storage/v1/object/sign/'+bucket+'/'+p+'?token=example')};
      },
    })},
  };
  let current = true;
  comments.forEach(entry=>{entry.post_id=post.post_id;});
  const main = document.querySelector('main');
  renderFeed(main,[post],new Map(),'',()=>null,'',{
    client,userId:person,activeSpaces:new Set([post.space_id]),liked:new Set(),isCurrent:()=>current,
  });
  const toggle = main.querySelector('[aria-controls]');
  toggle.click();
  await tick();
  return {main,toggle,person,signOut:()=>{current=false;}};
}

test('comments use the author’s name and signed profile photo, including after posting', async t=>{
  const peer = randomUUID(), blocked = randomUUID();
  const comments = [
    {author_user_id:blocked,body:'New here'},
    {author_user_id:peer,author_name:'Sam <i>',body:'I’m in.'},
  ];
  const {main,person} = await thread(t,{comments,sign:(paths,url)=>paths.map(path=>({
    path,signedUrl:path.startsWith(blocked)?'https://unknown.example/picture':url(path),
  }))});
  const headings = () => [...main.querySelectorAll('.community-comment-byline')];
  assert.deepEqual(headings().map(h=>h.textContent),['Sam <i>','ReVitalized member']);
  assert.equal(headings()[0].querySelector('i'),null);
  assert.match(headings()[0].querySelector('img').src,new RegExp('/'+peer+'/'));
  assert.equal(headings()[1].querySelector('img'),null);
  main.querySelector('textarea').value='See you at eight.';
  main.querySelector('form button').click();
  await tick();
  assert.match(main.textContent,/Comment posted/);
  const own = headings().at(-1);
  assert.equal(own.querySelector('strong').textContent,'Casey');
  assert.match(own.querySelector('img').src,new RegExp('/'+person+'/'));
  assert.equal(own.querySelector('img').referrerPolicy,'no-referrer');
  own.querySelector('img').dispatchEvent(new window.Event('error'));
  assert.equal(own.querySelector('img'),null);
  assert.equal(own.querySelector('strong').textContent,'Casey');
});

test('comments stay readable during a failed photo request and discard stale results', async t=>{
  let done, calls = 0;
  const {main,toggle,signOut} = await thread(t,{
    comments:[{author_user_id:randomUUID(),author_name:'Jordan',body:'Thanks!'}],
    sign(paths,url) {
      if (++calls===1) throw Error('Storage unavailable');
      return new Promise(resolve=>{done=()=>resolve(paths.map(path=>({path,signedUrl:url(path)})));});
    },
  });
  assert.match(main.textContent,/JordanThanks!/);
  for (const stop of [()=>toggle.click(),signOut]) {
    if (toggle.getAttribute('aria-expanded')==='true') toggle.click();
    toggle.click();
    await tick();
    assert.match(main.textContent,/JordanThanks!/);
    stop();
    done();
    await tick();
    assert.equal(main.querySelector('img'),null);
  }
});
