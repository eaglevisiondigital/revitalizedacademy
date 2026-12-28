'use strict';
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {prepareAccess,rules} = require('./founder-class-access-db.cjs');
const {db,id,first,role,staff,events,register,zoom,plan} = require('./founder-recurrence-db.cjs');

const read = file => readFileSync(join(__dirname,'..',file),'utf8');
const migration = 'supabase/environment-migrations/hhl-preview/20261217152413_hhl_class_groups.sql';
const adapter = 'scripts/staging/class-groups/20261217152537_hhl_test_class_group_guard.sql';

async function prepareGroups() {
  await prepareAccess();
  await db.exec('reset role');
  // Reuse the recovered Community tables and validations. The permissive
  // fixture policies intentionally allow even direct writes by members, to
  // test the new restrictive policies independently of all other checks.
  const schema = read('supabase/baselines/2026-09-26/schema.sql');
  for (const table of ['community_spaces','community_memberships']) {
    const name = '"public"."'+table+'"';
    const start = schema.indexOf('CREATE TABLE '+name+' (');
    assert.ok(start >= 0);
    await db.exec(schema.slice(start,schema.indexOf('\n);',start)+3));
    await db.exec(schema.split('\n').filter(line => line.startsWith('ALTER TABLE '+name+' ADD CONSTRAINT')
      && !/REFERENCES (program_catalog|wellness_challenges)/.test(line)).join('\n'));
    await db.exec(`
      ALTER TABLE ${name} ENABLE ROW LEVEL SECURITY;
      GRANT ALL ON ${name} TO authenticated;
      CREATE POLICY fixture ON ${name} FOR ALL TO authenticated USING (true) WITH CHECK (true);
    `);
  }
  await db.exec(`
    INSERT INTO public.contacts(id,first_name,last_name) VALUES
      ('${id(102)}','Riley','Test'), ('${id(112)}','Alex','Test'), ('${id(113)}','Jordan','Test');
    CREATE OR REPLACE FUNCTION private.hhl_staff_allowed(boolean,uuid DEFAULT NULL)
    RETURNS boolean LANGUAGE sql AS $$
      SELECT (auth.uid()='${id(1)}' OR (auth.uid()='${id(15)}' AND NOT $1))
        AND ($2 IS NULL OR $2<>'${id(4)}')
    $$;
    -- Simulate an independent old walkthrough reader, before applying its guard.
    CREATE FUNCTION public.hhl_test_member_events() RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
      SELECT private.hhl_schedule_before_access()
    $$;
  `);
  await db.exec(read(migration));
  await db.exec(read(adapter));
  await db.exec(read('supabase/environment-migrations/hhl-preview/20261220142953_hhl_group_programming.sql'));
  await db.exec('set role authenticated');
  await role(1);
}
module.exports = {prepareGroups};

async function run() {
  await prepareGroups();
  const denied = action => assert.rejects(action,{code:'42501'});
  const invalid = action => assert.rejects(action,{code:'22023'});
  const create = (name,group_type) => staff('group-create',{name,group_type});
  const save = args => staff('class-save',{...plan, ...args});
  const asDatabase = sql => db.exec('reset role;'+sql+';set role authenticated');
  const memberDays = async (n,series) => {
    await role(n);
    return (await events()).filter(item => item.id === series.id);
  };
  await asDatabase(`
    INSERT INTO auth.users VALUES ('${id(14)}'), ('${id(15)}');
    INSERT INTO public.client_access(contact_id,user_id,status) VALUES ('${id(4)}','${id(14)}','active');
    INSERT INTO public.community_spaces(id,space_key,name,space_type)
      VALUES ('${id(21)}','general','General community','community');
    INSERT INTO public.community_memberships(space_id,user_id,contact_id)
      VALUES ('${id(21)}','${id(13)}','${id(113)}')
  `);
  for (const name of ['', '  ', 'name\n', 'X'.repeat(81), 123, null]) await invalid(create(name));
  for (const type of ['', '  ', 'Club\n', 'X'.repeat(61), 123, null, ['Club']])
    await invalid(create('Rejected group',type));
  const group = await create('  Youth practice  ','  Movement club  ');
  assert.equal(group.name,'Youth practice');
  assert.equal(group.group_type,'Movement club');
  await assert.rejects(create('YOUTH practice'),{code:'23505'});
  const other = await create('Second group');
  assert.equal(other.group_type,null);
  const group_id = group.id;
  const update = (action,n) => staff('group-'+action,{group_id,contact_id:id(n)});
  const roster = query => staff('group-roster',{group_id,query});
  const roll = await roster();
  assert.deepEqual(roll.candidates.map(r=>r.name),['Alex Test','Jordan Test','Riley Test']);
  assert.deepEqual(roll.members,[]);
  assert.deepEqual((await roster('rIlEy')).candidates,[{name:'Riley Test',contact_id:id(102)}]);
  assert.equal((await roster('000113')).candidates[0].name,'Jordan Test');
  await invalid(roster('x'.repeat(81)));
  await denied(update('add',4));
  await denied(update('remove',4));
  await invalid(update('add',1000));
  await invalid(staff('group-roster',{group_id:id(21)}));
  await invalid(save({group_id:id(21)}));
  await invalid(save({group_id:null}));
  const meeting = {title:'Practice review',group_id,class_type_id:'',
    type_rules:{...rules,name:'Kids meeting',kind:'meeting'}};
  for (const kind of ['', 'staff', 'Meeting', 123, null, ['meeting']])
    await invalid(save({...meeting,type_rules:{...meeting.type_rules,kind}}));
  await invalid(save({...meeting,class_type_id:undefined}));
  await invalid(save({...meeting,class_type_id:null}));
  // A bad group must roll back the new type and the event together.
  await invalid(save({...meeting,group_id:id(21)}));
  const empty = await staff('overview');
  assert.deepEqual(empty.classes,[]);
  assert.deepEqual(empty.class_types,[]);
  const series = await save({title:'Junior movement',group_id});
  const open = await save({title:'Open stretch'});
  const kids = await save({title:'Kid type and group',class_type_id:'',type_rules:rules,group_id});
  await save({id:series.id,revision:1,title:'Junior movement'});
  const info = await staff('overview');
  assert.equal(info.group_programming,true);
  assert.deepEqual(info.groups,[other,group]);
  assert.equal(info.classes.find(c=>c.id===series.id).group_id,group_id);
  assert.equal(info.class_types[0].kind,'class');
  await assert.rejects(save({id:series.id,revision:1,group_id:''}),{code:'40001'});
  const longType = 'X'.repeat(60);
  assert.equal((await create('Boundary group',longType)).group_type,longType);
  await save({...meeting,status:'draft',type_rules:{...rules,name:'Practice class',kind:'class'}});
  const review = await save(meeting);
  const types = (await staff('overview')).class_types;
  assert.equal(types.find(t=>t.name==='Practice class').kind,'class');
  const type = types.find(t=>t.name===meeting.type_rules.name);
  assert.equal(type.kind,'meeting');
  const followUp = await save({title:'Practice questions',group_id,class_type_id:type.id});
  const edit = {id:review.id,revision:1,title:meeting.title,class_type_id:type.id};
  const shared = {revision:type.revision,visibility:'kids',registration:'closed'};
  await invalid(save({...edit,title:'Rejected edit',type_rules:{...shared,kind:'class'}}));
  const unchanged = await staff('overview');
  assert.deepEqual(unchanged.class_types.find(t=>t.id===type.id),type);
  assert.equal(unchanged.classes.find(c=>c.id===review.id).title,meeting.title);
  assert.equal(unchanged.classes.filter(c=>c.class_type_id===type.id && c.group_id===group_id).length,2);
  await role(15); // Can read event history, has no manager permission.
  const viewer = await staff('overview');
  assert.equal(viewer.groups,undefined);
  assert.equal(viewer.group_programming,undefined);
  assert.equal(viewer.class_types,undefined);
  assert.deepEqual(viewer.classes,[]);
  await denied(roster());
  await denied(update('add',102));
  await denied(create('Denied','Club'));
  await denied(save(meeting));
  await denied(save({id:series.id,revision:2,group_id:''}));
  assert.equal((await memberDays(2,series)).length,0);
  await role(1);
  await update('add',102);
  await update('add',102);
  assert.deepEqual((await roster()).members,[{name:'Riley Test',contact_id:id(102)}]);
  assert.equal((await roster()).candidates.length,2);
  await staff('group-add',{group_id:other.id,contact_id:id(113)});
  const child = await memberDays(2,series);
  assert.ok(child.length>1);
  assert.ok(child.every(item=>!item.member_meeting));
  assert.ok((await memberDays(2,kids)).length>1);
  const occurrence = (await memberDays(2,review)).find(item=>Date.parse(item.starts_at)>Date.now());
  assert.equal(occurrence.kind,'class');
  assert.equal(occurrence.member_meeting,true);
  assert.equal(occurrence.can_join,true);
  assert.doesNotMatch(JSON.stringify(occurrence),/group_id|group_type|Movement club|contact_id|class_type_id|Kids meeting|zoom\.us/);
  assert.equal(await register(occurrence),true);
  assert.equal(await zoom(occurrence),plan.zoom_url);
  assert.doesNotMatch(JSON.stringify(child),/group_id|Youth practice|contact_id|zoom\.us/);
  const row = child.find(item=>Date.parse(item.starts_at)>Date.now());
  assert.equal(await zoom(row),null);
  assert.equal(await register(row),true);
  assert.equal(await zoom(row),plan.zoom_url);
  assert.ok((await events()).some(item=>item.id===row.id && item.registered));
  const oldPreview = await first('public.hhl_test_member_events()');
  assert.ok(oldPreview.some(item=>item.id===open.id));
  assert.ok(!oldPreview.some(item=>item.id===series.id));
  assert.ok(!oldPreview.some(item=>item.id===review.id));
  for (const n of [12,13]) {
    assert.equal((await memberDays(n,series)).length,0);
    assert.equal((await memberDays(n,review)).length,0);
    await invalid(register(occurrence));
    assert.equal(await zoom(occurrence),null);
    assert.ok((await memberDays(n,open)).length>1);
    await invalid(register(row));
    assert.equal(await zoom(row),null);
    await denied(create('Test','Club'));
    await denied(save(meeting));
    await denied(update('add',113));
    await denied(update('remove',102));
    await denied(roster());
    await denied(save({id:series.id,revision:2,group_id:''}));
  }
  assert.equal(await first('(select count(*) from public.community_spaces)'),1);
  assert.equal(await first('(select count(*) from public.community_memberships)'),1);
  await denied(first('(select count(*) from private.hhl_class_types)'));
  await assert.rejects(db.query("update public.community_spaces set group_type='Club' where id=$1",[id(21)]),{code:'23514'});
  await denied(db.query('update public.community_memberships set space_id=$1 where space_id=$2',[group_id,id(21)]));
  await denied(db.query('insert into public.community_memberships(space_id,user_id) values($1,$2)',[group_id,id(13)]));
  await denied(db.query('update public.community_spaces set is_class_group=true where id=$1',[id(21)]));
  await denied(db.exec('truncate table public.community_memberships'));
  for (const call of ['private.hhl_schedule_before_groups()','private.hhl_test_before_groups()',
      "private.hhl_operations_before_groups('overview','{}')","private.hhl_group_operation('group-create','{}')"])
    await denied(first(call));
  await role(1);
  await update('add',113);
  assert.ok((await memberDays(13,series)).length>1);
  assert.equal((await memberDays(13,kids)).length,0);
  assert.equal((await memberDays(13,review)).length,0);
  // An older editor omits kind and group_id. Both must survive the shared edit.
  await role(1);
  await save({...edit,type_rules:shared});
  const edited = await staff('overview');
  assert.equal(edited.class_types.find(t=>t.id===type.id).kind,'meeting');
  assert.equal(edited.classes.find(c=>c.id===review.id).group_id,group_id);
  for (const item of [review,followUp]) {
    const days = await memberDays(2,item);
    assert.ok(days.length && days.every(day=>day.member_meeting===true && day.can_join===false));
  }
  assert.equal(await zoom(occurrence),null);
  await invalid(register(occurrence));
  await role(1);
  await update('remove',102);
  assert.equal((await memberDays(2,series)).length,0);
  assert.equal((await memberDays(2,review)).length,0);
  await invalid(register(row));
  assert.equal(await zoom(row),null);
  assert.equal((await db.query("update public.community_memberships set status='active' where space_id=$1",[group_id])).affectedRows,0);
  await role(1);
  await update('add',102);
  await role(2);
  assert.equal(await zoom(row),plan.zoom_url);
  for (const change of ["status='inactive'",'needs_onboarding_claim=true',"user_id=null"]) {
    await asDatabase(`update public.client_access set ${change} where contact_id='${id(102)}'`);
    assert.equal((await memberDays(2,series)).length,0);
    await invalid(register(row));
    assert.equal(await zoom(row),null);
    await role(1);
    await invalid(update('add',102));
    await asDatabase(`update public.client_access set status='active',needs_onboarding_claim=false,user_id='${id(2)}' where contact_id='${id(102)}'`);
  }
  await asDatabase(`
    update public.client_access set user_id=null where contact_id='${id(112)}';
    update public.client_access set user_id='${id(12)}' where contact_id='${id(102)}'
  `);
  assert.equal((await memberDays(12,series)).length,0);
  assert.equal((await memberDays(2,series)).length,0);
  await role(1);
  await assert.rejects(update('add',102),{code:'40001'});
  await asDatabase(`
    update public.client_access set user_id='${id(2)}' where contact_id='${id(102)}';
    update public.client_access set user_id='${id(12)}' where contact_id='${id(112)}';
    update public.community_spaces set status='closed' where id='${group_id}'
  `);
  await invalid(save({id:series.id,revision:2,group_id}));
  assert.equal((await memberDays(2,series)).length,0);
  assert.equal(await zoom(row),null);
  await role(1);
  await save({id:series.id,revision:2,group_id:''});
  assert.ok((await memberDays(12,series)).length>1);
  await db.exec('set role anon');
  await denied(events());
  await denied(create('Denied'));
  await denied(save(meeting));
  await denied(roster());
  console.log('Group types, class and meeting rules, access, registration, removal and older clients passed.');
}
if (require.main===module) run().catch(e=>{
  console.error(e.message,e.detail,e.where,e.stack);
  process.exitCode=1;
}).finally(()=>db.close());
