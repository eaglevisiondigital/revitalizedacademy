'use strict';
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {prepareGroups} = require('./class-groups-db.cjs');
const {db,id,first,role,events,staff,plan} = require('./founder-recurrence-db.cjs');
async function prepareMeetings() {
  await prepareGroups();
  await db.exec(`reset role;
    alter table public.staff_access add column role text;
    insert into public.staff_access(user_id,role) values ('${id(1)}','owner'),('${id(15)}','coach');
    create function private.active_staff_session() returns boolean language sql as $$
      select auth.uid() in ('${id(1)}','${id(15)}') $$;
    create function private.affiliate_referral_authority(uuid) returns boolean language sql as $$
      select $1='${id(12)}' $$;`);
  await db.exec(readFileSync(join(__dirname,'../supabase/environment-migrations/hhl-preview/20261218123135_hhl_team_meetings.sql'),'utf8'));
  await db.exec('set role authenticated');
}
const team = (action,data={})=>first('public.hhl_team_schedule($1,$2)',[action,JSON.stringify(data)]);
module.exports={prepareMeetings,team};
async function run(){
  await prepareMeetings();
  const save = data=>team('save',{...plan,audience:'team',...data});
  const shared=await save({});
  const coach=await save({audience:'staff'});
  const advocate=await save({audience:'advocates'});
  await save({status:'draft'});
  assert.equal((await team('manage')).length,4);
  assert.equal((await staff('overview')).classes.length,0);
  await assert.rejects(save({audience:'members'}),{code:'23514'});
  await assert.rejects(save({zoom_url:'https://zoom.us.example.org/j/123456789'}),{code:'23514'});
  await assert.rejects(save({id:shared.id,revision:0}),{code:'40001'});
  await role(15);
  const schedule=await team('list');
  const meeting=schedule.find(e=>e.id===shared.id);
  assert.ok(schedule.filter(e=>e.id===shared.id).length>=23);
  assert.doesNotMatch(JSON.stringify(schedule),/zoom\.us/);
  assert.deepEqual(new Set(schedule.map(e=>e.id)),new Set([coach.id,shared.id]));
  assert.equal(await team('join',meeting),plan.zoom_url);
  await assert.rejects(team('manage'),{code:'42501'});
  await assert.rejects(save({}),{code:'42501'});
  await role(12);
  assert.deepEqual(new Set((await team('list')).map(e=>e.id)),new Set([advocate.id,shared.id]));
  assert.equal(await team('join',meeting),plan.zoom_url);
  assert.equal(await team('join',{...meeting,id:coach.id}),null);
  assert.equal((await events()).some(e=>e.kind==='class'),false);
  assert.equal((await first('public.hhl_test_member_events()')).some(e=>e.kind==='class'),false);
  await role(1);
  await save({id:shared.id,revision:1,status:'cancelled'});
  await role(12);
  assert.equal(await team('join',meeting),null);
  await role(2);
  for (const action of ['list','join','manage','save']) await assert.rejects(team(action,meeting),{code:'42501'});
  await assert.rejects(first('(select count(*) from private.hhl_team_meetings)'),{code:'42501'});
  await db.exec('set role anon');
  await assert.rejects(team('list'),{code:'42501'});
  console.log('Team scheduling, audiences, private links, cancellation, member isolation and permissions passed.');
}
if(require.main===module)run().catch(e=>{console.error(e.message,e.where,e.stack);process.exitCode=1}).finally(()=>db.close());
