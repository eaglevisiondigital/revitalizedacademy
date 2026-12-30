'use strict';

// Standalone local PostgreSQL test, no live credentials, network or disk DB.
// Install @electric-sql/pglite@0.6.3 in a scratch directory. From the repo:
// NODE_PATH=<scratch>/node_modules node --test tests/backend/held-roadmap-sections.cjs
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { readFileSync, readdirSync } = require('node:fs');
const { resolve } = require('node:path');
const { PGlite } = require('@electric-sql/pglite');

const file = name => readFileSync(resolve(__dirname, name), 'utf8');
const db = new PGlite();
const reviewer = randomUUID(), session = randomUUID(), other = randomUUID();
const issuer = 'https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1';
const selector = { backend_family: 'saved-v4', base_document_hash: 'b'.repeat(64) };
const drivers = {
  cellular_hydration: 'Cellular Hydration', systemic_detoxification: 'Systemic Detoxification',
  electrobiology_rhythms: 'Electrobiology Regulation', the_living_diet: 'The Living Diet',
  functional_training: 'Functional Training', holistic_recovery: 'Holistic Recovery',
  gastrointestinal_renovation: 'G.I. Renovation', hormone_balancing: 'Hormonal Balancing',
  neural_repatterning: 'Neural Repatterning', momentum_regimens: 'Momentum Regimens',
  mentality_realignment: 'Mentality Realignment', wise_budgeting: 'Wise Budgeting'
};

before(async () => {
  await db.exec(file('platform.sql'));
  // Only Auth, the active staff record and the two private authority helpers
  // are fixtures. Both migrations and the public RPC run unmodified.
  await db.exec(`
    create schema private;
    grant usage on schema private to authenticated;
    alter table auth.users add column is_anonymous boolean default false,
      add column deleted_at timestamptz, add column banned_until timestamptz;
    create table auth.sessions(id uuid primary key, user_id uuid, not_after timestamptz);
    create table public.staff_access(user_id uuid, role text, status text, onboarding_status text, contact_scope text);
    create function private.staff_has_permission(uuid,text) returns boolean language sql stable as $$
      select $2 in ('health.private.view','crm.view')
    $$;
    create function private.roadmap_b4_is_founder(uuid) returns boolean language sql stable as $$select false$$;
  `);
  await db.query('insert into auth.users(id,email_confirmed_at) values($1,now()),($2,now())', [reviewer, other]);
  await db.query('insert into auth.sessions(id,user_id) values ($1,$2)', [session, reviewer]);
  await db.query("insert into public.staff_access values($1,'owner','active','complete','all')", [reviewer]);
  const directory = resolve(__dirname, '../../supabase/migrations');
  await db.exec(file(directory + '/20261223151758_founder_roadmap_saved_case.sql'));
  const migrations = readdirSync(directory).filter(name => name.endsWith('_held_roadmap_sections.sql'));
  assert.equal(migrations.length, 1, 'Expected one held Roadmap sections migration');
  const sql = file(directory + '/' + migrations[0]);
  assert(sql.trim(), 'Missing section migration SQL');
  await db.exec(sql);
});
after(() => db.close());

async function rpc(report, action, payload = {}, { sub = reviewer, iss = issuer, sid = session } = {}) {
  await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",
    [sub, JSON.stringify({ sub, iss, session_id: sid, role: 'authenticated' })]);
  await db.exec('set role authenticated');
  try {
    const result = await db.query('select public.roadmap_saved_case($1,$2,$3) as data',
      [action, report, JSON.stringify({ ...selector, ...payload })]);
    return result.rows[0].data;
  } finally {
    await db.exec('reset role');
  }
}

function fixture({ eol = '\n', legacy = false, standalone = false } = {}) {
  const scores = { 'Overall Health Score': 77 };
  const sections = { overview: ['YOUR ROADMAP', '', '  Café ☕  ', 'THE TWELVE DRIVERS'].join(eol) };
  const notes = ['FOUNDER-ONLY REVIEW NOTES | Fictional example', 'Keep this private.', 'Source answers | Wise Budgeting', 'Sample · Yes.'];
  const cards = Object.entries(drivers);
  if (legacy) cards.splice(9, 0, cards.pop());
  for (const [key, name] of cards) {
    scores[name] = 50;
    const suffix = key === 'wise_budgeting' ? ' | separate planning score' : '';
    sections[key] = [name + ' | 50' + (legacy ? ' / 100' : '') + suffix, '',
      'What your answers suggest', '  A  line for ' + name + '.  ', '',
      'Coach’s recommendations', '1. Take a break.', '', 'How we review', '\tKeep the spacing.  '].join(eol);
  }
  if (standalone) sections.recommendations = ['RECOMMENDATIONS', 'Try a short walk.'].join(eol);
  const body = [...Object.values(sections), notes.join(eol)].join(eol + eol);
  const plan = Array.from({ length: 40 }, (_, i) => 'Day ' + (i + 1) + ': Keep a note.').join(eol);
  if (!standalone) sections.recommendations = plan;
  return { sections, document: { body, plan, scores, stage: 'Review', q92: 'One', q123: 'Two' } };
}

async function seed(opts = {}) {
  const report = randomUUID(), { sections, document } = fixture(opts);
  if (opts.changeBody) document.body = opts.changeBody(document.body, sections);
  await db.query(`insert into private.roadmap_queue_cases(report_id,proof,title,document_hash,member_release)
    values ($1,true,'Example',$2,'held')`, [report, selector.base_document_hash]);
  await db.query(`insert into private.roadmap_queue_events(report_id,proof,sequence,version,kind,seat,reason,document)
    values ($1,true,1,1,'original','Founder TEST','Fictional original',$2)`, [report, JSON.stringify(document)]);
  await db.query(`insert into private.roadmap_queue_access(report_id,proof,reviewer,seat,expires_at)
    values ($1,true,$2,'Test founder 1',now()+interval '1 hour')`, [report, reviewer]);
  return { report, sections, document };
}

const events = async report => (await db.query(`select to_jsonb(e) as event from private.roadmap_queue_events e
  where report_id=$1 order by sequence`, [report])).rows;
const patch = (before, section, text) => ({
  expected_version: before.version, expected_review_revision: before.review_revision, section, text
});
const assertStable = (before, after) => {
  for (const key of ['version','approvals','history','document_hash','report_id','proof','member_release']) {
    assert.deepEqual(after[key], before[key], key);
  }
  assert.equal(after.member_release, 'held');
  assert.equal(after.review_revision, before.review_revision + 1);
};

for (const legacy of [false, true]) {
  test((legacy ? 'Legacy scores and CRLF' : 'Current scores and LF') + ' preserve all 14 sections and event bytes', async () => {
    const { report, document, sections } = await seed({ legacy, eol: legacy ? '\r\n' : '\n' });
    const original = await events(report);
    let before = await rpc(report, 'read');
    assert.deepEqual(before.document, document);
    assert.deepEqual(before.sections, sections);
    for (const key of ['gastrointestinal_renovation','overview','wise_budgeting','recommendations','overview']) {
      const source = sections[key], old = key === 'overview' ? 'Café' : key === 'recommendations' ? 'Day 21: Keep' : 'A  line';
      const revised = source.replace(old, old + ' 📌  Edited');
      assert.notEqual(revised, source);
      const receipt = await rpc(report, 'save_section', patch(before, key, revised));
      assert.equal(receipt.saved, true);
      assert.equal(receipt.member_release, 'held');
      const after = await rpc(report, 'read');
      sections[key] = revised;
      if (key === 'recommendations') document.plan = revised;
      else document.body = document.body.replace(source, revised);
      assert.deepEqual(after.document, document);
      assert.deepEqual(after.sections, sections);
      assertStable(before, after);
      const check = await rpc(report, 'check');
      assert.equal(check.review_revision, after.review_revision);
      assert(!check.document && !check.sections);
      assert.deepEqual(await events(report), original);
      before = after;
    }
  });
}

test('standalone recommendations stay separate from Wise Budgeting, private notes and the plan', async () => {
  const { report, sections, document } = await seed({ standalone: true });
  const before = await rpc(report, 'read');
  assert.deepEqual(before.sections, sections);
  const revised = sections.recommendations.replace('short', 'relaxed');
  await rpc(report, 'save_section', patch(before, 'recommendations', revised));
  const after = await rpc(report, 'read');
  assert.deepEqual(after.document, { ...document, body: document.body.replace(sections.recommendations, revised) });
  assertStable(before, after);
});

test('submitted answers stay verbatim and full report replacements are refused', async () => {
  const key = 'functional_training';
  const inline = '\r\n\r\nYour answers\r\nFounder review only · Submitted questionnaire\r\nName · Sample';
  const { report } = await seed({ eol: '\r\n',
    changeBody: (body, sections) => body.replace(sections[key], sections[key] + inline)
  });
  const before = await rpc(report, 'read');
  assert(before.sections[key].endsWith(inline));
  const edit = patch(before, key, before.sections[key].replace('A  line', 'A revised line'));
  await assert.rejects(rpc(report, 'save_section', { ...edit, text: edit.text.replace('Sample','Changed') }), { code: '22023' });
  await assert.rejects(rpc(report, 'save_section', { ...edit, text: edit.text.replace(inline,'') }), { code: '22023' });
  await assert.rejects(rpc(report, 'save_section', { ...edit, approvals: [] }), { code: '22023' });
  for (const field of ['body','plan']) {
    await assert.rejects(rpc(report, 'save', {
      expected_version: before.version, expected_review_revision: before.review_revision,
      fields: { [field]: before.document[field] + 'Replacement' }, reason: 'Test replacement'
    }), { code: '22023' });
  }
  assert.deepEqual(await rpc(report, 'read'), before);
  await rpc(report, 'save_section', edit);
  const after = await rpc(report, 'read');
  assert(after.sections[key].endsWith(inline));
  assert.equal(after.document.body, before.document.body.replace(before.sections[key], edit.text));
  assertStable(before, after);
});

test('a later version inherits the edit and isolates future changes from the original snapshot', async () => {
  const { report } = await seed();
  const first = await rpc(report, 'read');
  await rpc(report, 'save_section', patch(first, 'overview', 'First revision'));
  const revised = await rpc(report, 'read');
  const original = await events(report);
  // Exercise the existing review-item version form separately from the editor.
  await rpc(report, 'save', {
    expected_version: revised.version, expected_review_revision: revised.review_revision,
    fields: { q92: 'Test decision' }, reason: 'Fictional review'
  });
  const second = await rpc(report, 'read');
  assert.equal(second.version, 2);
  assert.deepEqual(second.document, { ...revised.document, q92: 'Test decision' });
  assert.equal((await events(report)).length, 2);
  await rpc(report, 'save_section', patch(second, 'overview', 'Another revision'));
  const updated = await rpc(report, 'read');
  assert.equal(updated.sections.overview, 'Another revision');
  assertStable(second, updated);
  const historical = await rpc(report, 'version', { version: 1 });
  assert.deepEqual(historical.document, revised.document);
  assert.deepEqual(historical.sections, revised.sections);
  assert.deepEqual((await events(report))[0], original[0]);
});

test('a storage error after the write rolls back the section and its revision', async () => {
  const { report } = await seed();
  const before = await rpc(report, 'read'), original = await events(report);
  await db.exec(`
    create function private.reject_test_edit() returns trigger language plpgsql as $$
    begin raise exception 'test write failure'; end $$;
    create trigger test_failure after insert on private.roadmap_section_edits
      for each row execute function private.reject_test_edit();
  `);
  try {
    await assert.rejects(rpc(report, 'save_section', patch(before, 'overview', 'Test update')), /test write failure/);
    assert.deepEqual(await rpc(report, 'read'), before);
    assert.deepEqual(await events(report), original);
  } finally {
    await db.exec('drop trigger test_failure on private.roadmap_section_edits; drop function private.reject_test_edit();');
  }
});

test('a stale reviewer cannot overwrite a newer section or use an old version number', async () => {
  const { report, sections } = await seed();
  const first = await rpc(report, 'read');
  const edit = patch(first, 'overview', sections.overview + ' (revised)');
  await rpc(report, 'save_section', edit);
  const saved = await rpc(report, 'read');
  await assert.rejects(rpc(report, 'save_section', { ...edit, text: 'Stale edit' }), { code: '40001' });
  await assert.rejects(rpc(report, 'save_section', { ...edit, expected_review_revision: saved.review_revision, expected_version: 0 }), { code: '40001' });
  assert.deepEqual(await rpc(report, 'read'), saved);
});

test('invalid section requests are atomic and do not create events', async () => {
  const { report, sections } = await seed();
  const before = await rpc(report, 'read'), original = await events(report);
  for (const [key, text] of [
    ['overview', sections.overview], ['overview', '   \t'], ['overview', null],
    ['overview', ['not a string']], ['overview', 'x'.repeat(60001)], ['body','Replacement'],
    ['stage','Other'], ['cellular_hydration','Replacement without heading'],
    ['overview', sections.overview + '\nWise Budgeting | 50\nNew text'],
    ['wise_budgeting', sections.wise_budgeting + '\nFOUNDER-ONLY REVIEW NOTES\nPrivate'],
    ['recommendations', sections.recommendations.replace('Day 20:', 'Day 17:')]
  ]) {
    await assert.rejects(rpc(report, 'save_section', patch(before,key,text)), { code: /^(22023|42501)$/ }, key);
  }
  assert.deepEqual(await rpc(report, 'read'), before);
  assert.deepEqual(await events(report), original);
});

test('missing and duplicate Driver headings cannot be edited as a complete report', async () => {
  for (const changeBody of [
    (body, sections) => body.replace(sections.mentality_realignment, ''),
    (body, sections) => sections.the_living_diet + '\n\n' + body
  ]) {
    const { report } = await seed({ changeBody });
    const original = await events(report);
    const edit = patch({ version: 1, review_revision: 1 }, 'overview', 'Revised overview');
    await assert.rejects(rpc(report, 'save_section', edit), { code: /^(22023|42501)$/ });
    assert.deepEqual(await events(report), original);
  }
});

test('queue data stays private and the public RPC only admits authenticated callers', async () => {
  const roles = ['anon','authenticated','service_role'];
  for (const role of roles) {
    const result = await db.query(`select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='private' and c.relname like 'roadmap%' and c.relkind='r'
        and (not c.relrowsecurity or has_table_privilege($1,c.oid,'SELECT,INSERT,UPDATE,DELETE'))`, [role]);
    assert.deepEqual(result.rows, []);
    const acl = await db.query(`select has_function_privilege($1,'public.roadmap_saved_case(text,uuid,jsonb)','EXECUTE') as allowed`, [role]);
    assert.equal(acl.rows[0].allowed, role === 'authenticated');
  }
});

test('approval records on the current version block section changes without altering the hold', async () => {
  const { report } = await seed();
  // Pre-existing history is a fixture. The suite never calls the approval action.
  await db.query(`insert into private.roadmap_queue_events(report_id,proof,sequence,version,kind,actor,seat,reason)
    values ($1,true,2,1,'approve',$2,'Test founder 2','Historical decision')`, [report,other]);
  const before = await rpc(report, 'read'), original = await events(report);
  assert.deepEqual(before.approvals, ['Test founder 2']);
  await assert.rejects(rpc(report, 'save_section', patch(before, 'overview', 'Revised overview')));
  assert.deepEqual(await rpc(report, 'read'), before);
  assert.deepEqual(await events(report), original);
});

test('each save rechecks reviewer, session, TEST issuer, document binding and revocation', async () => {
  const { report } = await seed();
  const before = await rpc(report, 'read'), original = await events(report);
  const edit = patch(before, 'overview', 'Revised overview');
  for (const identity of [{ sub: other }, { sid: randomUUID() }, { iss: 'https://other.invalid/auth/v1' }]) {
    await assert.rejects(rpc(report, 'save_section', edit, identity), { code: '42501' });
  }
  await assert.rejects(rpc(report, 'save_section', { ...edit, base_document_hash: 'a'.repeat(64) }), { code: '42501' });
  await db.query('update private.roadmap_queue_access set expires_at=now() where report_id=$1', [report]);
  await assert.rejects(rpc(report, 'save_section', edit), { code: '42501' });
  await db.query('delete from private.roadmap_queue_access where report_id=$1', [report]);
  await assert.rejects(rpc(report, 'save_section', edit), { code: '42501' });
  await assert.rejects(rpc(report, 'read'), { code: '42501' });
  assert.deepEqual(await events(report), original);
});
