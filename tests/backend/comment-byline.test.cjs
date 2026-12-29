'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { Client } = require('pg');

if (process.env.PGHOST !== '127.0.0.1' || process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE ||
    !/^rva_gate_\d+_\d+$/.test(process.env.PGDATABASE)) throw Error('Disposable loopback database required');

test('a published comment shares a first name and current photo only with its audience', async t => {
  const db = new Client();
  await db.connect();
  t.after(async () => { await db.query('rollback'); await db.end(); });
  const query = (sql, args) => db.query(sql, args);
  // The shared test runner creates an isolated database for this file and
  // restores the main lineage. Install only the two Round C dependencies.
  for (const file of ['20261223101927_community_comment_byline.sql','20261223101943_member_comment_profile_photos.sql']) {
    await query(readFileSync(join(__dirname,'../../supabase/environment-migrations/round-c',file),'utf8'));
  }
  const [author, peer, other, inactive, space, post] = Array.from({ length: 6 }, () => randomUUID());
  async function as(user, sql, args = []) {
    await query('savepoint actor');
    try {
      const role = user ? 'authenticated' : 'anon';
      await query('set local role ' + role);
      await query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.role',$2,true)",
        [user || '', role]);
      const result = await query(sql, args);
      await query('reset role');
      return result.rows;
    } catch (err) {
      await query('rollback to actor');
      throw err;
    } finally {
      await query('release actor');
    }
  }
  await query('begin');
  // Isolate paid eligibility in this transaction. Exercise the real comment,
  // roster, Storage and photo pointer RLS under the browser roles.
  await query(`
    create or replace function private.full_member_access() returns boolean
    language sql stable security definer set search_path='' as $$
      select auth.uid() in ('${author}','${peer}','${other}') $$;
  `);
  for (const user of [author, peer, other, inactive]) {
    await query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [user,user+'@example.invalid']);
  }
  const { rows: [{contact_id:contact}] } = await query('select contact_id from profiles where user_id=$1',[author]);
  const { rows: [{contact_id:wrongContact}] } = await query('select contact_id from profiles where user_id=$1',[other]);
  await query("update contacts set first_name='Casey',last_name='Private' where id=$1",[contact]);
  await query("update contacts set first_name='Another' where id=$1",[wrongContact]);
  await query("insert into client_access(contact_id,user_id,status,needs_onboarding_claim) values($1,$2,'active',false)",
    [contact,author]);
  await query("insert into community_spaces(id,space_key,name,space_type) values($1,'walk','Walk','community')",[space]);
  await query(`insert into community_memberships(user_id,space_id,status) values
    ($1,$4,'active'),($2,$4,'muted'),($3,$4,'active')`,[author,peer,inactive,space]);
  await query("insert into community_posts(id,space_id,author_user_id,body) values($1,$2,$3,'Walk today?')",
    [post,space,peer]);
  const path = () => author+'/'+randomUUID()+'.jpg';
  const upload = (user, photo) => as(user,`insert into storage.objects(id,bucket_id,owner_id,name)
    values($1,'member-profile-photos',$2,$3)`,[randomUUID(),user,photo]);
  const link = (user, photo) => as(user,'select set_my_member_profile_photo($1) as path',[photo]);
  const photos = user => as(user,'select object_path from get_visible_member_profile_photos(array[$1::uuid])',[author]);
  const files = user => as(user,"select name from storage.objects where bucket_id='member-profile-photos'");
  const names = user => as(user,'select author_name from my_community_comments where post_id=$1',[post]);
  const denied = promise => assert.rejects(promise, {code:'42501'});
  const original = path(), replacement = path();
  await denied(upload(other,original));
  await denied(upload(author,author+'/bad.jpg'));
  await denied(link(author,original));
  await upload(author,original);
  await denied(link(other,original));
  assert.deepEqual(await link(author,original),[{path:original}]);
  assert.deepEqual(await as(author,'select get_my_member_profile_photo() as path'),[{path:original}]);
  assert.deepEqual(await photos(peer),[]);
  assert.deepEqual(await files(peer),[]);

  // The comment's contact field must never grant access to another name.
  await as(author,`insert into community_comments(post_id,author_user_id,author_contact_id,body)
    values($1,$2,$3,'Count me in.')`,[post,author,wrongContact]);
  await denied(names(null));
  await denied(photos(null));
  for (const viewer of [other,inactive]) {
    assert.deepEqual(await names(viewer),[]);
    assert.deepEqual(await photos(viewer),[]);
    assert.deepEqual(await files(viewer),[]);
  }
  for (const viewer of [peer,author]) {
    assert.deepEqual(await names(viewer),[{author_name:'Casey'}]);
    assert.deepEqual(await photos(viewer),[{object_path:original}]);
    assert.deepEqual(await files(viewer),[{name:original}]);
  }
  await upload(author,replacement);
  await link(author,replacement);
  assert.deepEqual(await files(peer),[{name:replacement}]);
  await query("update community_comments set status='hidden' where post_id=$1",[post]);
  assert.deepEqual(await names(peer),[]);
  assert.deepEqual(await photos(peer),[]);
  assert.deepEqual(await files(peer),[]);
  await query("update community_comments set status='published' where post_id=$1",[post]);
  await query("update community_posts set status='hidden' where id=$1",[post]);
  assert.deepEqual(await names(peer),[]);
  assert.deepEqual(await photos(peer),[]);
  await query("update community_posts set status='published' where id=$1",[post]);
  await query("update community_memberships set status='removed' where user_id=$1 and space_id=$2",[author,space]);
  assert.deepEqual(await names(peer),[{author_name:null}]);
  assert.deepEqual(await photos(peer),[]);
  await query("update community_memberships set status='active' where user_id=$1 and space_id=$2",[author,space]);
  await query("savepoint inactive_author");
  await query("update client_access set status='inactive' where user_id=$1",[author]);
  assert.deepEqual(await names(peer),[{author_name:null}]);
  assert.deepEqual(await photos(peer),[]);
  await query("rollback to inactive_author");
  assert.deepEqual(await photos(peer),[{object_path:replacement}]);
  await query("update community_memberships set status='left' where user_id=$1 and space_id=$2",[peer,space]);
  assert.deepEqual(await names(peer),[]);
  assert.deepEqual(await files(peer),[]);
});
