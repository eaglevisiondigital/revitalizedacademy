'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {Client} = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE || process.env.PGHOST !== '127.0.0.1') {
  throw new Error('Disposable loopback database required');
}

test('wins and testimonials keep audience, posting and moderation boundaries', async t => {
  const db = new Client();
  await db.connect();
  t.after(async()=>{await db.query('rollback');await db.end();});
  await db.query('begin');
  const [author,peer,manager,other,expired] = Array.from({length:5},()=>randomUUID());
  const [group,unknown,locked] = Array.from({length:3},()=>randomUUID());
  await db.query(`
    insert into staff_permission_catalog(permission_key,label,category)
      values ('community.manage','Manage community','Community') on conflict do nothing;
    insert into staff_role_permission_defaults(role,permission_key,allowed)
      values ('owner','community.manage',true) on conflict do nothing;
    -- Isolate the paid eligibility decision. This replacement is scoped
    -- to the transaction and does not change any community permission.
    create or replace function private.full_member_access() returns boolean
      language sql stable security definer set search_path='' as $$
      select auth.uid() in ('${author}','${peer}','${other}') $$;
  `);
  for (const actor of [author,peer,manager,other,expired]) {
    await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[actor,actor+'@example.invalid']);
  }
  await db.query("insert into staff_access(user_id,role) values($1,'owner')",[manager]);
  await db.query(`insert into community_spaces(id,space_key,name,space_type,posting_mode) values
    ($1,'walk','Walking','community','members'),($2,'other','Other','community','members'),
    ($3,'news','News','community','staff_only')`,[group,unknown,locked]);
  await db.query(`insert into community_memberships(user_id,space_id,status) values
    ($1,$5,'active'),($2,$5,'muted'),($3,$6,'active'),($4,$5,'active'),($1,$7,'active')`,
    [author,peer,other,expired,group,unknown,locked]);
  async function act(user,sql,args=[]) {
    await db.query('savepoint actor');
    try {
      await db.query('set local role '+(user?'authenticated':'anon'));
      await db.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.role',$2,true)",
        [user||'',user?'authenticated':'anon']);
      const result = await db.query(sql,args);
      await db.query('reset role');
      return result.rows;
    } catch (error) {
      await db.query('rollback to actor');
      throw error;
    } finally {
      await db.query('release actor');
    }
  }
  const denied = promise=>assert.rejects(promise,{code:'42501'});
  const post = (actor,kind='win',space=group,by=actor,pinned=false)=>act(actor,`
    insert into community_posts(author_user_id,space_id,post_type,body,pinned)
    values ($1,$2,$3,'A mile on foot',$4) on conflict (id) do nothing returning id`,[by,space,kind,pinned]);
  const wins = actor=>act(actor,'select post_id,post_type from my_community_wins');
  const [{id}] = await post(author);
  const [{id:testimonial}] = await post(author,'testimonial');
  const [{id:discussion}] = await post(author,'discussion');
  await db.query(`insert into community_posts(author_user_id,space_id,body)
    select $1,$2,'Discussion '||n from generate_series(1,102) n`,[author,group]);
  const feed = await act(author,'select post_type from my_community_feed');
  assert.equal(feed.length,100);
  assert(feed.every(row=>row.post_type==='discussion'));
  assert.deepEqual((await wins(peer)).map(row=>row.post_id).sort(),[id,testimonial].sort());
  assert.deepEqual(await wins(other),[]);
  assert.deepEqual(await wins(expired),[]);
  await denied(wins(null));
  await denied(post(peer));
  await denied(post(author,'win',unknown));
  await denied(post(author,'testimonial',locked));
  await denied(post(author,'win',group,peer));
  await denied(post(author,'win',group,author,true));
  await denied(act(peer,"update community_memberships set status='active' where user_id=$1",[peer]));
  await denied(act(other,"update community_memberships set space_id=$1 where user_id=$2",[group,other]));
  await denied(act(author,"update community_posts set post_type='discussion' where id=$1",[id]));
  await denied(act(author,"update community_posts set status='hidden' where id=$1",[id]));
  const moderate = (actor,action,target=id,reason='Synthetic report')=>act(actor,
    'select moderate_community_win($1,$2,$3)',[target,action,reason]);
  await denied(moderate(author,'hide_post'));
  await denied(moderate(manager,'hide_post',discussion));
  await assert.rejects(moderate(manager,'hide_post',id,' '),{code:'22023'});
  await act(manager,'select toggle_community_post_pin($1,true)',[id]);
  assert.deepEqual(await act(manager,'select pinned from admin_community_feed where post_id=$1',[id]),[{pinned:true}]);
  await moderate(manager,'hide_post');
  assert.deepEqual((await wins(peer)).map(row=>row.post_id),[testimonial]);
  await moderate(manager,'restore_post');
  assert.equal((await wins(peer)).length,2);
  assert.equal((await db.query('select * from community_moderation_events where post_id=$1 and actor_user_id=$2',[id,manager])).rowCount,2);
  await t.test('preview batch imports eligible text into real Wins, never overrides author, scope or moderation', async () => {
    const { review, selectedPosts, sample } = await import('../../previews/wins-import/import.mjs');
    const [space] = await act(author,'select * from my_community_spaces where space_id=$1',[group]);
    const rows = await review(sample,{actor:author,group:space});
    const batch = selectedPosts(rows,[1,2],true);
    const insert = (who,posts) => act(who,`
      insert into community_posts(id,space_id,author_user_id,post_type,body,status,pinned)
        select id,space_id,author_user_id,post_type,body,status,pinned from jsonb_to_recordset($1::jsonb)
          as batch(id uuid,space_id uuid,author_user_id uuid,post_type text,body text,status text,pinned boolean)
      on conflict(id) do nothing returning id`,[JSON.stringify(posts)]);
    const ids = batch.map(p=>p.id);
    const read = who => act(who,'select post_id,author_user_id,body from my_community_wins where post_id=any($1::uuid[])',[ids]);
    await denied(insert(null,batch));
    await denied(insert(peer,batch.map(p=>({...p,author_user_id:peer}))));
    await denied(insert(expired,batch.map(p=>({...p,author_user_id:expired}))));
    await denied(insert(author,[batch[0],{...batch[1],author_user_id:other}]));
    await denied(insert(author,[batch[0],{...batch[1],space_id:locked}]));
    assert.deepEqual(await read(author),[],'rejected batch leaves no partial records');
    assert.equal((await insert(author,batch)).length,2);
    assert.deepEqual(await insert(author,batch),[]);
    const imported = await read(peer);
    assert.equal(imported.length,2);
    assert.ok(imported.every(row=>row.author_user_id===author && batch.some(p=>p.id===row.post_id && p.body===row.body)));
    assert.deepEqual(await read(other),[]);
    assert.deepEqual(await read(expired),[]);
    assert.deepEqual(await act(author,'select post_id from my_community_feed where post_id=any($1::uuid[])',[ids]),[]);
    assert.equal((await act(manager,'select post_id from admin_community_feed where post_id=any($1::uuid[])',[ids])).length,2);
    await moderate(manager,'hide_post',ids[0]);
    assert.deepEqual(await insert(author,batch),[]);
    assert.deepEqual((await read(peer)).map(p=>p.post_id),[ids[1]],'replay cannot republish a hidden win');
  });
  await db.query("update community_spaces set status='closed' where id=$1",[group]);
  assert.deepEqual(await wins(author),[]);
  await denied(post(author));
});
