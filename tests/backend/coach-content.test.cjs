'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {readFileSync} = require('node:fs');
const {Client} = require('pg');

if (process.env.PGHOST !== '127.0.0.1' || process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE ||
    !/^rva_gate_\d+_\d+$/.test(process.env.PGDATABASE)) throw Error('Disposable loopback database required');

test('one ping and private Core Content tags follow coach scope, client identity and publication', async t => {
  const db = new Client();
  await db.connect();
  t.after(async () => { await db.query('rollback'); await db.end(); });
  const query = (sql,args) => db.query(sql,args);
  const first = async (sql,args) => (await query(sql,args)).rows[0];
  async function as(user,sql,args) {
    await query('savepoint actor');
    try {
      const role = user ? 'authenticated' : 'anon';
      await query('set local role ' + role);
      await query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.role',$2,true)",
        [user || '', role]);
      const result = await query(sql,args);
      await query('reset role');
      return result.rows;
    } catch (error) {
      await query('rollback to actor');
      throw error;
    } finally { await query('release actor'); }
  }
  const [coach,owner,member,peer] = Array.from({length:4},()=>randomUUID());
  // This review migration lives outside the automatic migration directory.
  await query(readFileSync('supabase/environment-migrations/round-c/20261223101904_coach_ping_and_core_content.sql','utf8'));
  await query('begin');
  // Isolate payment and signature state inside the rollback. Exercise the
  // actual role, assignment, contact and source RLS boundaries.
  await query(`
    create or replace function private.full_member_access() returns boolean
      language sql stable security definer set search_path='' as $$
        select auth.uid() in ('${member}','${peer}') and current_setting('test.paid',true)='yes' $$;
    create or replace function private.habit_member_access(p_contact_id uuid) returns boolean
      language sql stable security definer set search_path='' as $$
        select exists(select from public.client_access where user_id=auth.uid()
          and contact_id=p_contact_id and status='active' and not needs_onboarding_claim) $$;
    set local test.paid='yes';
    insert into staff_permission_catalog(permission_key,label,category)
      values ('crm.view','View contacts','CRM'),('coaching.view','View coaching','Coaching'),
        ('coaching.manage','Manage coaching','Coaching') on conflict do nothing;
    insert into staff_role_permission_defaults(role,permission_key,allowed)
      values ('coach','crm.view',true),('coach','coaching.view',true),('coach','coaching.manage',true)
      on conflict(role,permission_key) do update set allowed=excluded.allowed;
  `);
  for (const id of [coach,owner,member,peer]) {
    await query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[id,id+'@example.invalid']);
  }
  await query(`insert into staff_access(user_id,role,contact_scope,display_name)
    values ($1,'coach','assigned','Coach Sam'),($2,'owner','all','Owner')`,[coach,owner]);
  await query("update staff_access set onboarding_status='complete' where user_id=$1",[coach]);
  async function client(user) {
    const {contact_id} = await first('select contact_id from profiles where user_id=$1',[user]);
    const {id} = await first(`insert into client_memberships(primary_contact_id,program_code,status)
      values($1,'holistic-foundations','active') returning id`,[contact_id]);
    await query("insert into client_access(membership_id,contact_id,user_id,status) values($1,$2,$3,'active')",[id,contact_id,user]);
    return contact_id;
  }
  const a = await client(member), b = await client(peer);
  await query('insert into client_coach_assignments(contact_id,coach_user_id,assigned_by) values($1,$2,$3)',[a,coach,owner]);
  const {id:space} = await first(`insert into community_spaces(space_key,name,space_type,posting_mode)
    values('walk','Walking','community','members') returning id`);
  await query('insert into community_memberships(user_id,space_id) values($1,$3),($2,$3)',[member,peer,space]);
  const {id:post} = await first(`insert into community_posts(author_user_id,space_id,body)
    values($1,$2,'Walking together') returning id`,[peer,space]);
  const {id:article} = await first(`insert into learning_articles(created_by,updated_by,title,body,status,published_at)
    values($1,$1,'Weekly walks','Walk outside','published',now()) returning id`,[owner]);
  const {id:draft} = await first(`insert into learning_articles(created_by,updated_by,title,body)
    values($1,$1,'Draft','Draft text') returning id`,[owner]);

  const denied = promise => assert.rejects(promise,{code:'42501'});
  const ping = (user,contact,text) => as(user,'select send_coach_ping($1,$2)',[contact,text]);
  const inbox = user => as(user,'select id,message,coach_name from my_coach_ping');
  const feed = user => as(user,'select title,post_body from my_coach_content order by title');
  const tag = (user,contact,kind,id) => as(user,'select tag_core_content($1,$2,$3)',[contact,kind,id]);
  const choices = (user,contact,search='') => as(user,'select title from coach_core_content($1,$2) order by title',[contact,search]);
  for (const [actor,contact] of [[null,a],[member,a],[peer,a],[coach,b]]) {
    await denied(ping(actor,contact,'Hello'));
    await denied(tag(actor,contact,'article',article));
    await denied(choices(actor,contact));
  }
  await denied(inbox(null));
  await denied(feed(null));
  for (const text of [' \t ', 'x'.repeat(401)]) await assert.rejects(ping(coach,a,text),{code:'23514'});
  await ping(coach,a,'First');
  const [{id}] = await inbox(member);
  await ping(coach,a,'Take a short walk');
  await as(member,'select dismiss_coach_ping($1)',[id]);
  const current = await inbox(member);
  assert.deepEqual(current,[{id:current[0].id,message:'Take a short walk',coach_name:'Coach Sam'}]);
  assert.deepEqual(await inbox(peer),[]);
  await as(peer,'select dismiss_coach_ping($1)',[current[0].id]);
  assert.deepEqual(await inbox(member),current);

  assert.deepEqual(await choices(coach,a),[{title:'Walking together'},{title:'Weekly walks'}]);
  assert.deepEqual(await choices(coach,a,'WEEK'),[{title:'Weekly walks'}]);
  await denied(tag(coach,a,'article',draft));
  await denied(tag(coach,a,'article',post));
  await tag(coach,a,'article',article);
  await tag(coach,a,'post',post);
  await tag(coach,a,'post',post);
  assert.deepEqual(await feed(member),[{title:'Weekly walks',post_body:null},{title:null,post_body:'Walking together'}]);
  assert.deepEqual(await feed(peer),[]);
  assert.deepEqual(await feed(coach),[]);
  await query("set local test.paid='no'");
  assert.deepEqual(await feed(member),[]);
  assert.deepEqual(await inbox(member),[]);
  await query("set local test.paid='yes'");
  await as(member,'select dismiss_coach_ping($1)',[current[0].id]);
  assert.deepEqual(await inbox(member),[]);
  await query("update community_memberships set status='left' where user_id=$1",[member]);
  assert.deepEqual(await feed(member),[{title:'Weekly walks',post_body:null}]);
  await denied(tag(coach,a,'post',post));
  await query("update learning_articles set status='archived' where id=$1",[article]);
  assert.deepEqual(await feed(member),[]);
  await denied(tag(coach,a,'article',article));
  await query("update staff_access set status='inactive' where user_id=$1",[coach]);
  await denied(ping(coach,a,'Hello'));
  await denied(tag(coach,a,'article',article));
});
