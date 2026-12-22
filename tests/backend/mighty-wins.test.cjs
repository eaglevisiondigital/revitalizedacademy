'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {Client} = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE || process.env.PGHOST !== '127.0.0.1') {
  throw new Error('Disposable loopback database required');
}

test('Mighty Wins keep their text, order, audience and moderation state on replay', async t => {
  const db = new Client();
  await db.connect();
  t.after(async () => { await db.query('rollback'); await db.end(); });
  await db.query('begin');
  const [member, outsider, space] = [randomUUID(), randomUUID(), randomUUID()];
  await db.query(`
    create or replace function private.full_member_access() returns boolean
      language sql stable security definer set search_path='' as $$
      select auth.uid() in ('${member}','${outsider}') $$;
  `);
  await db.query('insert into auth.users(id) values ($1), ($2)', [member, outsider]);
  await db.query(`insert into community_spaces(id,space_key,name,space_type,posting_mode,program_code)
    values ($1,'program:holistic-foundations','Synthetic group','program','members','holistic-foundations')`, [space]);
  await db.query('insert into community_memberships(user_id,space_id) values ($1,$2)', [member,space]);

  const body = "  Here's  a line 😊\n\n<text> & more  ";
  const records = Array.from({length:129}, (_,i) => {
    const date = i === 128 ? 'Updated Apr 1, 2026' : 'Mar 1, 2026';
    const end = i === 119 ? '\n## Batch 7 (final)\n' : '\n---\n';
    return 'AUTHOR: Example Writer\nDATE: ' + date + '\nBODY:\n' + (i === 119 ? body : 'Story ' + i) + end;
  });
  const capture = '# Synthetic\n' + records.join('') + '## End\n';
  async function as(role, actor, sql, values = []) {
    await db.query('savepoint check_role');
    try {
      await db.query('set local role ' + role);
      await db.query("select set_config('request.jwt.claim.sub',$1,true)", [actor || '']);
      return (await db.query(sql, values)).rows;
    } finally {
      await db.query('rollback to check_role');
      await db.query('release check_role');
    }
  }
  const rpc = 'select public.import_mighty_wins($1)';
  const insert = 'select private.insert_mighty_wins($1) as inserted';
  for (const role of ['anon','authenticated','service_role']) {
    await assert.rejects(as(role, null, insert, [capture]), {code:'42501'});
    await assert.rejects(as(role, null, rpc, [capture]), {code:role === 'service_role' ? '22023' : '42501'});
  }
  await assert.rejects(as('postgres',null,insert,[capture.replace('BODY:', 'Missing:')]), {code:'22023'});
  assert.equal((await db.query(insert, [capture])).rows[0].inserted, 129);

  const wins = 'select * from my_community_wins';
  const rows = await as('authenticated', member, wins);
  assert.equal(rows.length,129);
  assert.equal(rows[0].imported_date_label,'Updated Apr 1, 2026');
  assert.equal(rows[0].created_at.toISOString().slice(0,10),'2026-04-01');
  assert.equal(rows[1].imported_position,1);
  for (const row of rows) {
    const i = row.imported_position - 1;
    assert.equal(row.body, i === 119 ? body : 'Story ' + i);
  }
  assert(rows.every(row => row.author_name === 'Example Writer' && row.author_user_id === null && row.post_type === 'win'));
  assert.deepEqual(await as('authenticated', member, 'select * from my_community_feed'), []);
  assert.deepEqual(await as('authenticated', outsider, wins), []);
  await assert.rejects(as('anon',null,wins), {code:'42501'});
  await assert.rejects(as('authenticated',member,`insert into community_posts
    (space_id,post_type,body,imported_author,imported_date_label,imported_position)
    values ($1,'win','Spoof','Other','Mar 1, 2026',1)`,[space]), {code:'42501'});
  await assert.rejects(as('authenticated',member,`insert into community_posts
    (space_id,post_type,body,author_user_id,imported_author)
    values ($1,'win','Spoof',$2,'Other')`,[space,member]), {code:'23514'});
  await assert.rejects(as('postgres',null,`insert into community_posts(space_id,body)
    values ($1,'No author')`,[space]), {code:'23514'});
  await db.query("update community_posts set status='hidden' where id=$1",[rows[0].post_id]);
  assert.equal((await db.query(insert, [capture])).rows[0].inserted,0);
  assert.equal((await as('authenticated', member, wins)).length,128);
  assert.equal((await db.query('select count(*)::int n from auth.users')).rows[0].n,2);
});
