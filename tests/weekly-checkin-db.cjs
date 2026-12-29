'use strict';
// RVA_TEST_PGPORT=55439 node --test tests/weekly-checkin-db.cjs
// Dedicated local PostgreSQL 17 cluster with test:backend roles. This test
// cannot accept a remote host, URL, existing database or Supabase project.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync, readdirSync} = require('node:fs');
const {Client} = require('pg');
const dir = 'supabase/environment-migrations/member-app';
const migrations = readdirSync(dir).filter(name => name.endsWith('_rva_weekly_checkin.sql'));
assert.equal(migrations.length, 1);
const migration = readFileSync(dir + '/' + migrations[0], 'utf8');
const id = n => '12345678-1234-4000-8000-' + String(n).padStart(12, '0');
const answers = {
  best_health:'A walk before breakfast', could_improve:'Earlier bedtime', mood:7,
  roadblocks:'A long commute', goal_clarity:8, energy:6, athletic:5, refined:7,
  organized:4, felt_healthy:9, symptoms:'No changes', coach_support:'Plan a short workout',
  sleep_hours:7.5, cognitive_clarity:8, stress:3, weight:147.25, waist:30.5, thigh:22, arm:11, neck:14
};

// Use the actual review trigger and its tables, without restoring unrelated
// application data or requiring pgvector and the entire release lineage.
function baseline() {
  const schema = readFileSync('supabase/baselines/2026-09-26/schema.sql', 'utf8');
  const tables = ['client_checkins', 'checkin_templates', 'checkin_template_fields',
    'progress_entries', 'progress_metric_catalog', 'health_observations',
    'client_coach_assignments', 'follow_up_tasks', 'contact_activity'];
  const statements = tables.map(name => {
    const start = schema.indexOf('CREATE TABLE "public"."' + name + '" (');
    assert.notEqual(start, -1);
    return schema.slice(start, schema.indexOf('\n);', start) + 3);
  });
  for (const line of schema.split('\n')) {
    const table = line.match(/^ALTER TABLE "public"\."(\w+)" ADD CONSTRAINT/);
    if (table && tables.includes(table[1]) && !line.includes('FOREIGN KEY')) statements.push(line);
    if (line.startsWith('CREATE UNIQUE INDEX client_checkins_week_unique_idx ')) statements.push(line);
    if (line.startsWith('CREATE TRIGGER process_submitted_client_checkin_trigger ')) {
      const start = schema.indexOf('CREATE OR REPLACE FUNCTION private.process_submitted_client_checkin()');
      statements.push(schema.slice(start, schema.indexOf('$function$\n;', start) + '$function$\n;'.length), line);
    }
  }
  return statements.join('\n');
}

test('RVA weekly submission, history, Progress and coach review', async t => {
  const port = Number(process.env.RVA_TEST_PGPORT || 55439);
  assert(Number.isInteger(port) && port > 0 && port <= 65535);
  const connection = {host:'127.0.0.1', user:'postgres', port};
  const database = 'rva_weekly_' + process.pid + '_' + Date.now();
  const admin = new Client({...connection, database:'postgres'});
  const db = new Client({...connection, database});
  const retry = new Client({...connection, database});
  await admin.connect();
  let created = false;
  t.after(async () => {
    try {
      await Promise.all([db.end(), retry.end()]);
      if (created) await admin.query('DROP DATABASE ' + database);
    } finally { await admin.end(); }
  });
  await admin.query('CREATE DATABASE ' + database);
  created = true;
  await db.connect();
  await retry.connect();
  await db.query(readFileSync('tests/backend/platform.sql', 'utf8'));
  await db.query('create schema private; grant usage on schema private to authenticated;');
  await db.query(baseline());
  await db.query(`
    create table client_access(user_id uuid, membership_id uuid, contact_id uuid, status text);
    grant select on client_access to authenticated;
    insert into client_access values ('${id(1)}','${id(21)}','${id(11)}','active'),
                                     ('${id(2)}','${id(22)}','${id(12)}','active');
    create function private.member_intake_subject() returns table(membership_id uuid, contact_id uuid)
    language sql stable as $$
      select a.membership_id,a.contact_id from public.client_access a where a.user_id=auth.uid() and a.status='active'
    $$;
    create function private.habit_staff_access(uuid,boolean,boolean) returns boolean
    language sql stable as $$select auth.uid()='${id(41)}' and $1='${id(11)}'$$;
    -- Deliberately permissive grants to verify the new restrictive policies.
    alter table client_checkins enable row level security;
    grant select,insert,update on client_checkins to authenticated;
    grant select on checkin_templates,checkin_template_fields to authenticated;
    create policy legacy_access on client_checkins to authenticated using (true) with check (true);
    alter table progress_entries add foreign key(metric_key) references progress_metric_catalog;
    insert into client_coach_assignments(contact_id,coach_user_id) values ('${id(11)}','${id(41)}');
    insert into progress_metric_catalog(metric_key,label,category,unit,value_type,minimum_value,maximum_value)
      select key,key,'test','1-10','rating',1,10 from unnest(array['energy','mood','stress']) key;
    insert into progress_metric_catalog(metric_key,label,category,unit) values
      ('weight','Weight','Body','lb'),('sleep_hours','Sleep','Recovery','hours'),('waist','Waist','Body','in');
    insert into checkin_templates(id,template_key,name) values
      ('${id(31)}','weekly-revitalized-checkin','Weekly check-in'), ('${id(32)}','another-template','Other');
    insert into checkin_template_fields(template_id,field_key,label,field_type)
      select '${id(31)}',key,key,'textarea' from unnest(array['energy','mood','stress','sleep_hours','wins','challenges','questions']) key;
    insert into checkin_template_fields(template_id,field_key,label,field_type)
      values ('${id(32)}','wins','Unrelated field','textarea');
    insert into client_checkins(contact_id,membership_id,template_id,period_start,status,responses,created_by)
      values ('${id(11)}','${id(21)}','${id(31)}',current_date-200,'reviewed','{"wins":"Existing answer"}','${id(1)}');
  `);
  await db.query(migration);
  const guard = readdirSync(dir).find(name => name.endsWith('_protect_weekly_answers.sql'));
  await db.query(readFileSync(dir + '/' + guard, 'utf8'));
  const backfill = readdirSync(dir).find(name => name.endsWith('_previous_weekly_checkin.sql'));
  await db.query(readFileSync(dir + '/' + backfill, 'utf8'));
  const marker = readdirSync(dir).find(name => name.endsWith('_weekly_checkin_backfill_marker.sql'));
  await db.query(readFileSync(dir + '/' + marker, 'utf8'));
  const actor = (n, client=db) => client.query(`set role authenticated; set request.jwt.claim.sub='${id(n)}'`);
  const query = async (sql, args, client=db) => (await client.query(sql, args)).rows;
  const read = async (zone='UTC') => (await query('select get_my_weekly_progress_checkin($1) as data',[zone]))[0].data;
  const submit = async (values, client=db) => (await query(
    "select submit_my_weekly_progress_checkin($1::jsonb,'UTC') as data",[JSON.stringify(values)], client))[0].data;
  const previous = async (zone='UTC') => (await query(
    'select get_my_previous_weekly_progress_checkin($1) as data',[zone]))[0].data;
  const backdate = async (values, monday, zone='UTC', client=db) => (await query(
    'select submit_my_previous_weekly_progress_checkin($1::jsonb,$2,$3) as data',
    [JSON.stringify(values),monday,zone],client))[0].data;
  const daysBefore = (date, days) => new Date(Date.parse(date)-days*86400000).toISOString().slice(0,10);
  async function checkMarker(checkinId, isBackfill, metricCount) {
    assert.deepEqual(await query('select is_backfill from client_checkins where id=$1',[checkinId]),
      [{is_backfill:isBackfill}]);
    const metadata = {checkin_id:checkinId};
    if (isBackfill) metadata.is_backfill = true;
    const metrics = await query("select metadata from progress_entries where metadata->>'checkin_id'=$1",[checkinId]);
    assert.equal(metrics.length,metricCount);
    for (const row of metrics) assert.deepEqual(row.metadata,metadata);
    assert.deepEqual(await query("select metadata from contact_activity where metadata->>'checkin_id'=$1",[checkinId]),
      [{metadata}]);
  }

  await t.test('only an active member can open or submit their own check-in', async () => {
    await db.query('set role anon');
    await assert.rejects(read(), {code:'42501'});
    await assert.rejects(submit(answers), {code:'42501'});
    await assert.rejects(previous(), {code:'42501'});
    await assert.rejects(backdate(answers,null), {code:'42501'});
    await actor(3);
    await assert.rejects(read(), {code:'42501'});
    await assert.rejects(submit(answers), {code:'42501'});
    await assert.rejects(previous(), {code:'42501'});
    await assert.rejects(backdate(answers,null), {code:'42501'});
    await actor(1);
    await assert.rejects(read('Not/AZone'), {code:'22023'});
    await assert.rejects(previous('Not/AZone'), {code:'22023'});
    await assert.rejects(query(`insert into client_checkins(contact_id,template_id,responses)
      values ($1,$2,'{"wins":"Old client"}')`,[id(11),id(31)]), {code:'42501'});
  });

  const initial = await read();
  const last = await previous();
  await t.test('the server owns the marker and rejects attempts to set it in answers', async () => {
    for (const is_backfill of [true,false,null]) {
      await assert.rejects(submit({...answers,is_backfill}), {code:'22023'});
      await assert.rejects(backdate({...answers,is_backfill},last.period_start), {code:'22023'});
    }
    assert.deepEqual(await read(),initial);
    assert.deepEqual(await previous(),last);
  });

  await t.test('retrying a check-in originally submitted on time last week never relabels it', async () => {
    await db.query('begin');
    try {
      await db.query('reset role');
      // Model a week that closed after an on-time submission. The original
      // submission trigger produces the four baseline ratings and activity.
      await db.query(`insert into client_checkins
        (id,contact_id,membership_id,template_id,period_start,period_end,status,responses,submitted_at,created_by)
        values ($1,$2,$3,$4,$5,$6,'submitted',$7,$5::date + time '12:00',$8)`,
        [id(57),id(11),id(21),id(31),last.period_start,last.period_end,answers,id(1)]);
      await checkMarker(id(57),false,4);
      await actor(1);
      assert.equal((await backdate(answers,last.period_start)).checkin_id,id(57));
      await db.query('reset role');
      await checkMarker(id(57),false,4);
    } finally {
      await db.query('rollback');
    }
  });

  await t.test('only the previous local Monday is eligible, including at a change of week', async () => {
    for (const zone of ['America/Chicago','Pacific/Kiritimati','Pacific/Pago_Pago']) {
      const current = await read(zone);
      const prior = await previous(zone);
      assert.equal(prior.period_start,daysBefore(current.period_start,7));
      assert.equal(prior.period_end,daysBefore(current.period_start,1));
      assert.deepEqual(prior.fields,current.fields);
      assert.equal(prior.status,'not_started');
    }
    for (const days of [-7,0,1,6,8,14,21]) {
      await assert.rejects(backdate(answers,daysBefore(initial.period_start,days)), {code:'PT409'});
    }
    await assert.rejects(backdate(answers,null), {code:'PT409'});
    await assert.rejects(backdate({...answers,period_start:initial.period_start},last.period_start), {code:'22023'});
    await assert.rejects(backdate({...answers,energy:4.5},last.period_start), {code:'22023'});
    await assert.rejects(backdate({...answers,coach_support:''},last.period_start), {code:'22023'});
    assert.deepEqual(await previous(),last);
    assert.deepEqual(await read(),initial);
  });

  await t.test('backfill before this week leaves the current form open and dates all readings to last week', async () => {
    const zone = 'America/Chicago';
    const prior = await previous(zone);
    const current = await read(zone);
    await db.query('begin');
    try {
      await db.query('reset role');
      // Both observations fall just outside last week in the member's zone.
      await db.query(`insert into health_observations
        (contact_id,membership_id,provider_key,metric_key,unit,value_numeric,observed_at)
        select $1,$2,'apple_health','sleep_hours','hours',8,instant from (values
          (($3::date::timestamp at time zone $5) - interval '1 second'),
          ($4::date::timestamp at time zone $5)) as times(instant)`,
        [id(11),id(21),prior.period_start,current.period_start,zone]);
      await actor(1);
      assert.equal((await previous(zone)).smart_sleep,false);
      const saved = await backdate(answers,prior.period_start,zone);
      assert.equal(saved.status,'submitted');
      assert.equal(saved.period_start,prior.period_start);
      assert.equal(saved.period_end,prior.period_end);
      assert.deepEqual(saved.responses,answers);
      assert.deepEqual(await previous(zone),saved);
      const after = await read(zone);
      assert.deepEqual(after.history,[{period_start:prior.period_start,value:9}]);
      assert.equal(after.status,'not_started');
      assert.equal(after.checkin_id,null);
      assert.deepEqual(after.responses,{});
      await actor(2);
      assert.deepEqual(await query('select id from client_checkins where id=$1',[saved.checkin_id]),[]);
      assert.equal((await previous(zone)).status,'not_started');
      await actor(41);
      const rows = await query(`select period_start::text,period_end::text,submitted_at=now() as just_sent,
        responses,is_backfill from client_checkins where id=$1`,[saved.checkin_id]);
      assert.deepEqual(rows,[{period_start:prior.period_start,period_end:prior.period_end,just_sent:true,
        responses:answers,is_backfill:true}]);
      await db.query('savepoint coach_edit');
      await assert.rejects(query(`update client_checkins set status='reviewed',reviewed_by=auth.uid(),
        reviewed_at=now(),is_backfill=false where id=$1`,[saved.checkin_id]), {code:'42501'});
      await db.query('rollback to savepoint coach_edit');
      await db.query(`update client_checkins set status='reviewed',reviewed_by=auth.uid(),
        reviewed_at=now() where id=$1`,[saved.checkin_id]);
      await actor(1);
      assert.equal((await backdate(answers,prior.period_start,zone)).status,'reviewed');
      await db.query('reset role');
      await checkMarker(saved.checkin_id,true,10);
      const metrics = await query(`select (recorded_at at time zone $1)::date::text as day
        from progress_entries where metadata->>'checkin_id'=$2`,[zone,saved.checkin_id]);
      assert.equal(metrics.length,10);
      assert.ok(metrics.every(row => row.day === prior.period_end));
      assert.deepEqual(await query('select assigned_to,status from follow_up_tasks'),[{assigned_to:id(41),status:'open'}]);
      assert.deepEqual(await query('select metadata from contact_activity'),
        [{metadata:{checkin_id:saved.checkin_id,is_backfill:true}}]);
    } finally {
      await db.query('rollback');
    }
  });

  await t.test('only the new questions and closing fields are offered, with no invented history', async () => {
    assert.equal(initial.version,'rva-weekly-v2');
    assert.deepEqual(initial.fields.map(field => field.field_key), Object.keys(answers));
    assert.deepEqual(initial.fields.slice(0, 16).map(field => field.label), [
      'Best thing that happened for your health this week?', 'What could have gone better?',
      'Honestly rate overall mood.', 'Speedbumps/roadblocks?', 'Clarity on what to do to reach goals (1-10).',
      'Energized 1-10.', 'Athletic 1-10.', 'Refined 1-10.', 'Organized 1-10.',
      'Honestly, how healthy did you feel 1-10 (history over time).',
      'Changes in symptoms, positive or negative?', 'How could your coach and RVA help you better?',
      'Average Sleep', 'Cognitive clarity 1-10', 'Stress 1-10', 'Bodyweight'
    ]);
    assert.deepEqual(initial.history, []);
    assert.equal(initial.smart_sleep, false);
    assert.equal(new Date(initial.period_start).getUTCDay(), 1);
    assert.equal(Date.parse(initial.period_end)-Date.parse(initial.period_start), 6 * 86400000);
  });

  await t.test('invalid and incomplete payloads leave the week open', async () => {
    const bad = [null, [], 'string', {wins:'obsolete'}, {contact_id:id(12)}, {best_health:'   '},
      {symptoms:'a'.repeat(2001)}, {roadblocks:[]}, {energy:'7'}, {athletic:7.5}, {felt_healthy:0},
      {cognitive_clarity:11}, {stress:1.2}, {weight:0}, {thigh:-1}, {sleep_hours:24.01}];
    for (const patch of bad) {
      const value = patch && patch.constructor === Object ? {...answers, ...patch} : patch;
      await assert.rejects(submit(value), {code:'22023'});
    }
    for (const key of Object.keys(answers).slice(0, 16)) {
      const partial = {...answers};
      delete partial[key];
      await assert.rejects(submit(partial), {code:'22023'}, key);
    }
    assert.deepEqual(await read(), initial);
  });

  await t.test('a failed metric insert rolls back the submission, review task and all readings', async () => {
    await db.query('reset role');
    await db.query("alter table progress_entries add constraint unavailable check (metric_key <> 'cognitive_clarity')");
    await actor(1);
    await assert.rejects(submit(answers), {code:'23514'});
    await assert.rejects(backdate(answers,last.period_start), {code:'23514'});
    assert.deepEqual(await previous(),last);
    assert.deepEqual(await read(), initial);
    await db.query('reset role');
    for (const table of ['progress_entries','follow_up_tasks','contact_activity']) {
      assert.deepEqual(await query('select * from ' + table), []);
    }
    await db.query('alter table progress_entries drop constraint unavailable');
  });

  await db.query('reset role');
  await db.query(`
    insert into client_checkins(contact_id,membership_id,template_id,period_start,status,responses,created_by)
    select '${id(11)}',membership,template,$1::date-days,state,
      jsonb_build_object('best_health','Example','felt_healthy',rating),'${id(1)}'
    from (values
      ('${id(21)}'::uuid,'${id(31)}'::uuid,126,'reviewed',5),
      ('${id(21)}','${id(31)}',7,'reviewed',8),
      ('${id(21)}','${id(31)}',14,'draft',2),
      ('${id(21)}','${id(32)}',21,'reviewed',3),
      ('${id(22)}','${id(31)}',28,'reviewed',1)
    ) previous(membership,template,days,state,rating);
  `, [initial.period_start]);
  await db.query(`
    insert into client_checkins(contact_id,membership_id,template_id,period_start,status,responses,created_by)
    values ('${id(11)}','${id(21)}','${id(31)}',$1,'draft','{"energy":1,"wins":"Prior draft"}','${id(1)}')
  `, [initial.period_start]);
  await actor(1);
  assert.deepEqual((await read()).responses, {});
  assert.equal((await previous()).status,'reviewed');
  await assert.rejects(backdate(answers,last.period_start), {code:'23505'});
  await actor(1, retry);
  let receipt;
  await t.test('concurrent submissions and exact retries produce one receipt, dated series and review', async () => {
    const [a,b] = await Promise.all([submit(answers), submit(answers,retry)]);
    assert.equal(a.status, 'submitted');
    assert.ok(a.checkin_id);
    receipt = a.checkin_id;
    assert.equal(b.checkin_id, receipt);
    assert.deepEqual(a.responses, answers);
    assert.deepEqual(await read(), a);
    assert.deepEqual(a.history.map(item => item.value), [5,8,9]);
    assert.deepEqual(a.history.map(item => item.period_start), [126,7,0].map(days =>
      new Date(Date.parse(initial.period_start)-days*86400000).toISOString().slice(0,10)));
    await assert.rejects(submit({...answers, stress:6}), {code:'23505'});

    await db.query('reset role');
    await checkMarker(receipt,false,10);
    const metrics = await query(`select metric_key,value_numeric::float as value from progress_entries
      where contact_id=$1 and membership_id=$2 and metadata->>'checkin_id'=$3`, [id(11),id(21),receipt]);
    const expected = ['energy','mood','sleep_hours','cognitive_clarity','stress','weight','waist','thigh','arm','neck'];
    assert.deepEqual(metrics.map(row => row.metric_key).sort(), expected.sort());
    for (const row of metrics) assert.equal(row.value, answers[row.metric_key]);
    assert.deepEqual(await query('select assigned_to,status from follow_up_tasks'), [{assigned_to:id(41),status:'open'}]);
    assert.deepEqual(await query('select metadata from contact_activity'), [{metadata:{checkin_id:receipt}}]);
    assert.deepEqual(await query("select responses from client_checkins where responses ? 'wins' order by period_start"),
      [{responses:{wins:'Existing answer'}}, {responses:{energy:1,wins:'Prior draft'}}]);
    assert.deepEqual(await query("select label from checkin_template_fields where field_key='wins'"), [{label:'Unrelated field'}]);
    const archived = await query("select metadata->'previous_fields' as fields from checkin_templates where id=$1", [id(31)]);
    assert.equal(archived[0].fields.length, 7);
  });

  await t.test('only the scoped coach can read and review, and an exact retry preserves review', async () => {
    const row = () => query('select responses from client_checkins where id=$1', [receipt]);
    const review = () => query("update client_checkins set status='reviewed', reviewed_by=auth.uid(), reviewed_at=now() where id=$1 returning id", [receipt]);
    await actor(2);
    assert.deepEqual(await row(), []);
    assert.deepEqual(await review(), []);
    await actor(1);
    assert.deepEqual(await review(), []);
    await actor(41);
    for (const change of ["responses='{}'", "template_id=null", "period_start=period_start-7", "reviewed_by=null", "is_backfill=true"]) {
      const reviewer = change.startsWith('reviewed_by') ? '' : 'reviewed_by=auth.uid(),';
      await assert.rejects(query(`update client_checkins set status='reviewed', reviewed_at=now(),
        ${reviewer} ${change} where id=$1`, [receipt]), {code:'42501'});
    }
    assert.deepEqual(await row(), [{responses:answers}]);
    assert.deepEqual(await review(), [{id:receipt}]);
    await actor(1);
    assert.equal((await submit(answers)).status, 'reviewed');
    await db.query('reset role');
    await checkMarker(receipt,false,10);
  });

  await t.test('smart sleep is scoped to the member and week, and optional measurements are omittable', async () => {
    await db.query('reset role');
    await db.query(`
      insert into health_observations(contact_id,membership_id,provider_key,metric_key,unit,value_numeric,observed_at)
      values ('${id(11)}','${id(21)}','apple_health','sleep_hours','hours',7,now()),
             ('${id(12)}','${id(22)}','apple_health','sleep_hours','hours',8,
              date_trunc('week',timezone('UTC',now())) at time zone 'UTC' - interval '1 second'),
             ('${id(12)}','${id(22)}','apple_health','sleep_hours','hours',8,now()+interval '1 day');
    `);
    await actor(2);
    assert.deepEqual((await read()).history, []);
    assert.equal((await read()).smart_sleep, false);
    await db.query('reset role');
    await db.query(`
      insert into health_observations(contact_id,membership_id,provider_key,metric_key,unit,value_numeric,observed_at)
      values ('${id(12)}','${id(22)}','apple_health','sleep_duration','hours',7.75,now());
    `);
    await db.query(`
      insert into client_checkins(id,contact_id,membership_id,template_id,period_start,status,responses,created_by)
      values ('${id(55)}','${id(12)}','${id(22)}','${id(31)}',$1,'draft','{"best_health":"In progress"}','${id(2)}')
    `, [initial.period_start]);
    await actor(2);
    assert.equal((await read()).smart_sleep, true);
    await assert.rejects(submit(answers), {code:'22023'});
    const values = {...answers, felt_healthy:4};
    for (const key of ['sleep_hours','waist','thigh','arm','neck']) delete values[key];
    const saved = await submit(values);
    assert.equal(saved.checkin_id, id(55));
    assert.deepEqual(saved.responses, values);
    assert.deepEqual(saved.history.map(item => item.value), [4]);
    await db.query('reset role');
    await checkMarker(id(55),false,5);
    await actor(1);
    assert.deepEqual((await read()).history.map(item => item.value), [5,8,9]);
    assert.equal((await submit(answers)).checkin_id, receipt);
  });

  await t.test('a late draft resumes once after this week was submitted, with both weeks in history', async () => {
    await db.query('reset role');
    await db.query(`insert into client_checkins(id,contact_id,membership_id,template_id,period_start,status,responses,created_by)
      values ($1,$2,$3,$4,$5,'draft','{"best_health":"Started last week"}',$6)`,
      [id(56),id(12),id(22),id(31),last.period_start,id(2)]);
    await actor(2);
    await actor(2,retry);
    const current = await read();
    const prior = await previous();
    assert.equal(prior.status,'draft');
    assert.equal(prior.responses.best_health,'Started last week');
    assert.equal(prior.smart_sleep,true);
    await assert.rejects(backdate(answers,prior.period_start), {code:'22023'});
    const values = {...answers, felt_healthy:7};
    delete values.sleep_hours;
    const [first,second] = await Promise.all([backdate(values,prior.period_start),
      backdate(values,prior.period_start,'UTC',retry)]);
    assert.equal(first.checkin_id,id(56));
    assert.deepEqual(first,second);
    assert.deepEqual(first,await previous());
    assert.deepEqual(first.responses,values);
    assert.deepEqual(first.history,[{period_start:prior.period_start,value:7},...current.history]);
    assert.deepEqual(await read(),{...current,history:first.history});
    await assert.rejects(backdate({...values,stress:9},prior.period_start), {code:'23505'});
    await db.query('reset role');
    await checkMarker(id(55),false,5);
    await checkMarker(id(56),true,9);
    assert.equal((await query("select id from progress_entries where metadata->>'checkin_id'=$1",[id(56)])).length,9);
    assert.equal((await query("select id from contact_activity where metadata->>'checkin_id'=$1",[id(56)])).length,1);
  });
});
