'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { Client } = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE || process.env.PGHOST !== '127.0.0.1') {
  throw Error('Disposable loopback database required');
}

test('personal Wins reads the original posts for the member and assigned coach', async t => {
  const db = new Client();
  await db.connect();
  t.after(async () => { await db.query('rollback'); await db.end(); });
  const q = async (sql, args) => (await db.query(sql, args)).rows;
  const apply = file => q(readFileSync(resolve(__dirname, '../../supabase/environment-migrations/member-app', file), 'utf8'));
  // The diary helper lives in a separate migration stream. Use the same
  // fixture as the fitness journal, including the real assigned-coach gate.
  await q(`create function private.client_nutrition_membership() returns public.client_access
    language sql stable security definer set search_path = '' as $$
      select ca from public.client_access ca where ca.user_id = auth.uid() and private.full_member_access()
    $$;
    revoke all on function private.client_nutrition_membership() from public, anon, authenticated`);
  await apply('20261221183943_bowel_logging.sql');
  await apply('20270101154347_personal_win_history.sql');
  await q('begin');
  const [member, peer, coach, manager, unpaid] = Array.from({length: 5}, () => randomUUID());
  const group = randomUUID();
  // Isolate eligibility in this transaction. No billing or contract fixtures.
  await q(`create or replace function private.full_member_access() returns boolean
    language sql stable security definer set search_path = '' as $$
    select auth.uid() in ('${member}','${peer}','${manager}') $$;
    insert into staff_permission_catalog(permission_key,label,category)
      select p,p,'coaching' from unnest(array['crm.view','coaching.view','health.private.view','community.manage']) p
      on conflict do nothing;
    insert into staff_role_permission_defaults(role,permission_key,allowed)
      values ('coach','crm.view',true),('coach','coaching.view',true),('coach','health.private.view',true),
             ('coach','community.manage',false),('owner','community.manage',true)
      on conflict (role,permission_key) do update set allowed=excluded.allowed`);
  for (const id of [member, peer, coach, manager, unpaid]) {
    await q('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[id,id+'@example.invalid']);
  }
  await q("insert into staff_access(user_id,role,contact_scope) values ($1,'owner','all'),($2,'coach','assigned')", [manager, coach]);
  await q("update staff_access set onboarding_status='complete' where user_id=$1", [coach]);
  await q("insert into community_spaces(id,space_key,name,space_type) values($1,'walk','Walking','community')",[group]);
  async function connect(id) {
    const [{contact_id: contact}] = await q('select contact_id from profiles where user_id=$1', [id]);
    const [{id: membership}] = await q(`insert into client_memberships(primary_contact_id,program_code,status)
      values($1,'holistic-foundations','active') returning id`,[contact]);
    await q(`insert into client_access(membership_id,contact_id,user_id,status,needs_onboarding_claim)
      values($1,$2,$3,'active',false)`,[membership, contact, id]);
    await q("insert into contact_tags(contact_id,tag) values($1,'client') on conflict do nothing",[contact]);
    await q("insert into community_memberships(user_id,space_id,contact_id,status) values ($1,$2,$3,'active')",[id,group,contact]);
    return contact;
  }
  const first = await connect(member), second = await connect(peer);
  await connect(unpaid);
  const dual = await connect(manager);
  await q('insert into client_coach_assignments(contact_id,coach_user_id,assigned_by) values($1,$2,$3)', [first, coach, manager]);

  async function act(user, sql, args, role = user ? 'authenticated' : 'anon') {
    await q('savepoint caller');
    try {
      await q('set local role ' + role);
      await q("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.role',$2,true)",
        [user || '',role]);
      const rows = await q(sql,args);
      await q('reset role');
      await q("select set_config('request.jwt.claim.sub','',true),set_config('request.jwt.claim.role','',true)");
      return rows;
    } catch (err) {
      await q('rollback to caller');
      throw err;
    } finally {
      await q('release caller');
    }
  }
  const mine = user => act(user,'select * from get_my_win_history()');
  const client = (user, id) => act(user,'select * from get_client_win_history($1)',[id]);
  const denied = request => assert.rejects(request, {code:'42501'});
  const post = async (actor, contact, type, body) => (await act(actor,
    `insert into community_posts(author_user_id,author_contact_id,space_id,post_type,body)
      values($1,$2,$3,$4,$5) returning id`,[actor,contact,group,type,body]))[0].id;
  const win = await post(member,first,'win','Walked a mile');
  const story = await post(member,first,'testimonial','What my coach showed me');
  const legacy = await post(member,null,'win','A legacy win');
  const theirs = await post(peer,second,'win','A different author');
  await post(member,first,'discussion','Discussion');
  await q(`insert into community_posts(space_id,author_user_id,author_contact_id,post_type,body,status)
    values ($1,$2,$3,'win','Hidden','hidden'), ($1,$2,$3,'win','Removed','removed'),
           ($1,$2,$4,'win','Conflicting contact','published'), ($1,$5,null,'win','A staff import','published'),
           ($1,$2,null,'win','Shared from Mighty Networks with the author’s permission. Legacy import','published'),
           ($1,$5,$6,'win','The staff member’s own win','published')`,[group,member,first,second,manager,dual]);

  await t.test('published author history includes both kinds and safe legacy rows, never a peer or importer', async () => {
    const rows = await mine(member);
    assert.deepEqual(rows.map(row=>row.post_id).sort(), [win,story,legacy].sort());
    assert.deepEqual(rows.map(row=>row.post_type).sort(), ['testimonial','win','win']);
    assert.deepEqual(Object.keys(rows[0]).sort(), ['body','created_at','imported_date_label','post_id','post_type','space_name','title']);
    assert.deepEqual((await mine(peer)).map(row=>row.post_id), [theirs]);
    assert.deepEqual((await mine(manager)).map(row=>row.body), ['The staff member’s own win']);
    assert.deepEqual(await client(coach, first), rows);
    assert.equal((await act(coach, 'select * from my_community_wins')).length,0);
    await denied(client(coach, second));
    await denied(client(manager, first));
    await denied(client(member, first));
    await denied(client(member, null));
    await denied(mine(unpaid));
    await denied(mine(null));
    await denied(act(peer,'select * from private.personal_win_history($1,null,null,6)',[first]));
    await denied(client(null, first));
    await denied(act(member,'select * from get_my_win_history()',[],'service_role'));
    await denied(act(null,'select * from get_my_win_history()',[],'authenticated'));
  });

  await t.test('optional import dates survive only on attributed client posts', async t => {
    await q('savepoint dates');
    t.after(() => q('rollback to dates'));
    await q('alter table community_posts add column if not exists imported_date_label text');
    await q("update community_posts set imported_date_label='Spring 2024' where id in ($1,$2)", [win, legacy]);
    const rows = await mine(member);
    assert.equal(rows.length, 2);
    assert.equal(rows.find(row=>row.post_id===win).imported_date_label, 'Spring 2024');
    assert.equal(rows.some(row=>row.post_id===legacy), false);
    assert.deepEqual(await client(coach,first),rows);
  });

  await t.test('equal timestamps page once per post in both views. Pins and unrelated traffic cannot hide older wins', async t => {
    await q('savepoint pages');
    t.after(() => q('rollback to pages'));
    await q(`insert into community_posts(author_user_id,author_contact_id,space_id,post_type,body,created_at)
      select $1,$2,$3,'win','Entry '||n,date_trunc('day',now())-interval '1 day'+interval '457 microseconds' from generate_series(1,106) n`, [member,first,group]);
    await q("update community_posts set pinned=true where body='Entry 45'");
    const ids = [];
    let at=null, id=null;
    for (let page=0;page<12;page++) {
      const rows = await act(member,`select post_id,created_at::text as stamp from get_my_win_history($1,$2,11)`,[at,id]);
      assert.deepEqual(rows, await act(coach,
        'select post_id,created_at::text as stamp from get_client_win_history($1,$2,$3,11)',[first,at,id]));
      ids.push(...rows.map(row=>row.post_id));
      if (rows.length < 11) break;
      ({ stamp:at, post_id:id } = rows.at(-1));
    }
    assert.equal(ids.length,109);
    assert.equal(new Set(ids).size,109);
    assert.deepEqual(ids.slice(3),ids.slice(3).sort().reverse());
    for (const values of [[null,win,6],[null,null,0],[null,null,51],[null,null,null]]) {
      await assert.rejects(act(member,'select * from get_my_win_history($1,$2,$3)',values),{code:'22023'});
    }

  });

  await t.test('a minor stays outside coach visibility even with an otherwise valid assignment', async t => {
    await q('savepoint consent');
    t.after(() => q('rollback to consent'));
    const [{id}] = await q("insert into households(primary_contact_id,household_type) values($1,'family') returning id",[second]);
    await q("insert into household_members(household_id,contact_id,relationship_type,date_of_birth) values ($1,$2,'child',current_date-interval '13 years')",[id,first]);
    await denied(client(coach, first));
  });

  await t.test('moderation, group membership, permissions and assignment changes take effect on the next read', async () => {
    await act(manager,"select moderate_community_win($1,'hide_post','test')",[win]);
    assert.deepEqual((await mine(member)).map(r=>r.post_id).sort(),[story,legacy].sort());
    assert.deepEqual(await client(coach,first),await mine(member));
    await act(manager,"select moderate_community_win($1,'restore_post','test')",[win]);
    assert.equal((await mine(member)).length,3);
    for (const [status,count] of [['muted',3],['left',0],['removed',0],['active',3]]) {
      await q('update community_memberships set status=$1 where user_id=$2 and space_id=$3',[status,member,group]);
      assert.equal((await mine(member)).length,count);
      assert.equal((await client(coach,first)).length,count);
    }
    await q("update community_spaces set status='closed' where id=$1",[group]);
    assert.deepEqual(await mine(member),[]);
    assert.deepEqual(await client(coach,first),[]);
    await q("update community_spaces set status='active' where id=$1",[group]);
    for (const permission of ['health.private.view','coaching.view','crm.view']) {
      await q("insert into staff_permission_overrides(user_id,permission_key,allowed,updated_by) values ($1,$2,false,$3)",[coach,permission,manager]);
      await denied(client(coach,first));
      await q("delete from staff_permission_overrides where user_id=$1 and permission_key=$2",[coach,permission]);
    }
    assert.equal((await client(coach,first)).length,3);
    await q('update client_coach_assignments set ended_at=now() where coach_user_id=$1',[coach]);
    await denied(client(coach,first));
    await q('update client_coach_assignments set ended_at=null where coach_user_id=$1',[coach]);
    await q("update client_access set needs_onboarding_claim=true where user_id=$1",[member]);
    await denied(client(coach,first));
    await denied(mine(member));
  });
});
