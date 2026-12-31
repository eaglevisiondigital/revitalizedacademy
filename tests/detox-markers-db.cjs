'use strict';
// Run with @electric-sql/pglite, like the other nutrition SQL tests. Use the
// real #420 member gate and writes over the isolated diary fixture.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {nutritionDb} = require('./fixtures/nutrition-db.cjs');
const read = file => fs.readFileSync(__dirname + '/../supabase/environment-migrations/member-app/' + file, 'utf8');

test('Diary scope, shared bowel history and private detox observations', async t => {
  const db = await nutritionDb();
  t.after(() => db.close());
  await db.exec(`
    alter table public.client_access add column needs_onboarding_claim boolean default false;
    grant usage on schema private,auth to authenticated;
    -- Staff is outside the scope of this local fixture.
    create function private.bowel_coach(p_contact_id uuid) returns boolean language sql as $$ select false $$;
  `);
  const bowel = read('20261221183943_bowel_logging.sql');
  await db.exec(bowel.slice(0, bowel.indexOf('CREATE FUNCTION private.bowel_coach')) +
                bowel.slice(bowel.indexOf('CREATE POLICY bowel_read')));
  await db.exec(read('20261226144224_member_detox_markers.sql'));
  await db.exec(read('20261228055438_member_detox_nutrition.sql'));
  await db.exec(`
    with users as (
      select min(id::text)::uuid as a, max(id::text)::uuid as b from auth.users
    )
    insert into public.nutrition_diary_items(contact_id,created_by,log_date,nutrient_snapshot,note)
    select contact_id, creator, day::date, snapshot::jsonb, 'Private note'
      from users cross join lateral (values
        (a,a,'2026-12-19','{"water_g":700}'),
        (a,a,'2026-12-20','{"water_g":250,"fiber_g":0,"protein_g":"x","sodium_mg":7}'),
        (a,a,'2026-12-26','{"water_g":100,"fiber_g":2.5,"protein_g":12,"energy_kcal":17}'),
        (a,a,'2026-12-26','{"water_g":50,"fiber_g":1.2,"energy_kcal":-1}'),
        (a,a,'2026-12-27','{"water_g":777}'),
        (b,a,'2026-12-26','{"fiber_g":990}'),
        (a,b,'2026-12-26','{"fiber_g":991}'),
        (b,b,'2026-12-26','{"water_g":500}')
      ) as diary(contact_id,creator,day,snapshot)
  `);
  const trends = "get_my_detox_nutrition('2026-12-26',7)";
  const rpc = async (sql, args = []) => (await db.query('select public.' + sql + ' as result', args)).rows[0].result;
  const day = "get_my_detox_markers('2026-12-26')";
  const denied = {code:'42501'}, invalid = {code:'22023'};
  const setUser = n => db.exec("set role authenticated; set app.user_id='00000000-0000-4000-8000-00000000000"+n+"'");
  await db.exec('set role anon');
  await assert.rejects(rpc(day), denied);
  await assert.rejects(rpc(trends), denied);
  await setUser(1);
  assert.deepEqual(await rpc(trends),[
    {date:'2026-12-20',totals:{water_g:250,fiber_g:0}},
    {date:'2026-12-26',totals:{water_g:150,fiber_g:3.7,protein_g:12,energy_kcal:17}},
  ]);
  assert.equal((await rpc("get_my_detox_nutrition('2026-12-26',366)")).length,3);
  for (const args of ["null,1","'infinity',1","'2026-12-26',0","'2026-12-26',367","'2026-12-26',null"]) {
    await assert.rejects(rpc('get_my_detox_nutrition(' + args + ')'),invalid);
  }
  await assert.rejects(db.query('select * from private.urination_entries'), denied);
  await assert.rejects(db.query('select * from private.detox_bowel_details'), denied);
  await assert.rejects(db.query('select * from private.detox_checkins'), denied);
  assert.equal((await rpc(day)).items.length, 0);
  const stool = await rpc("save_my_detox_marker('2026-12-26','04:22','bowel',3,null,4,1,'saved')");
  const urine = await rpc("save_my_detox_marker('2026-12-26','09:22','urine',2,3)");
  await rpc("save_my_bowel_entry(null,'2026-12-25','08:30',1,'private history')");
  const answers = {colon:'AAAAAAAA',kidneys:'AAAAAA',liver:'BBBBBBB',lymph:'AAAAAAA',brain:'AAAAAAA',men:'BBBB',lungs:'CCCC'};
  const checkin = "save_my_detox_checkin('2026-12-26',$1)";
  await rpc(checkin,[answers]);
  for (const bad of [{...answers,extra:'AAAA'},{...answers,men:'XAAA'},{...answers,women:'AAAA'},{...answers,lungs:null},{...answers,colon:'A'}]) {
    await assert.rejects(rpc(checkin,[bad]),invalid);
  }
  for (const args of ["'urine',5,1","'urine',1,6","'urine',1,1,4","'bowel',2,null,8,2","'bowel',2,null,3,0","'bogus',1,2"]) {
    await assert.rejects(rpc("save_my_detox_marker('2026-12-26','06:45',"+args+")"),invalid);
  }
  const data = await rpc(day);
  assert.deepEqual(data.checkin.answers,answers);
  assert.equal(data.items[0].id,urine);
  assert.equal(data.items[1].id,stool);
  assert.equal(data.items[1].duration,1);
  assert.deepEqual(data.counts,[{log_date:'2026-12-25',bowel:1,urine:0},{log_date:'2026-12-26',bowel:1,urine:1}]);
  assert.ok(!JSON.stringify(data).includes('private history'));
  assert.equal((await rpc("get_my_bowel_day('2026-12-26')")).items[0].id,stool);
  await setUser(2);
  assert.deepEqual(await rpc(trends),[{date:'2026-12-26',totals:{water_g:500}}]);
  assert.deepEqual(await rpc(day),{date:'2026-12-26',items:[],counts:[],checkin:null});
  assert.equal(await rpc('delete_my_urination($1)',[urine]),false);
  assert.equal(await rpc('delete_my_bowel_entry($1)',[stool]),false);
  await setUser(1);
  assert.equal(await rpc('delete_my_urination($1)',[urine]),true);
  assert.equal(await rpc('delete_my_bowel_entry($1)',[stool]),true);
  assert.equal((await rpc(day)).items.length,0);
  await db.exec('reset role; update public.client_access set status=\'inactive\'; set role authenticated');
  await assert.rejects(rpc(day),denied);
  await assert.rejects(rpc(trends),denied);
  await assert.rejects(rpc(checkin,[answers]),denied);
  await assert.rejects(rpc("save_my_detox_marker('2026-12-26','09:22','urine',2,3)"),denied);
});
