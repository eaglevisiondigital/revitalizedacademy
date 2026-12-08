const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { after, before, test } = require('node:test');
const { Client } = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') || process.env.PGHOST !== '127.0.0.1') {
  throw new Error('Run through the disposable loopback database test runner');
}

const db = new Client();
const sql = (statement, parameters = []) => db.query(statement, parameters);

async function asUser(uid, statement, parameters = [], role = 'authenticated') {
  await sql('savepoint course_import_actor');
  try {
    await sql(role === 'anon' ? 'set local role anon' : 'set local role authenticated');
    await sql("select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', $2, true)", [uid, role]);
    const result = await sql(statement, parameters);
    await sql('reset role');
    await sql("select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claim.role', '', true)");
    await sql('release savepoint course_import_actor');
    return result;
  } catch (error) {
    await sql('rollback to savepoint course_import_actor');
    await sql('release savepoint course_import_actor');
    throw error;
  }
}

async function user() {
  const uid = randomUUID();
  await sql('insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())', [uid, `course-${uid}@example.invalid`]);
  return uid;
}

async function setup() {
  const author = await user();
  const inactive = await user();
  const member = await user();
  const outsider = await user();
  await sql(`insert into public.staff_access (user_id, role, contact_scope, status)
    values ($1, 'owner', 'all', 'active'), ($2, 'owner', 'all', 'inactive')`, [author, inactive]);
  await sql(`insert into public.staff_permission_catalog (permission_key, label, category)
    values ('learning.manage', 'Manage learning', 'Learning'), ('crm.view', 'View contacts', 'CRM'),
      ('crm.manage', 'Manage contacts', 'CRM') on conflict do nothing`);
  await sql(`insert into public.staff_role_permission_defaults (role, permission_key, allowed)
    values ('owner', 'learning.manage', true), ('owner', 'crm.view', true), ('owner', 'crm.manage', true)
    on conflict (role, permission_key) do update set allowed = true`);
  await sql(`insert into public.achievement_catalog (achievement_key, title, description)
    values ('first_course_complete', 'First completed course', 'Synthetic course completion') on conflict do nothing`);

  const { rows: [{ contact_id: contact }] } = await sql('select contact_id from public.profiles where user_id = $1', [member]);
  const { rows: [{ id: membership }] } = await sql(`insert into public.client_memberships
    (primary_contact_id, program_code, status) values ($1, 'holistic-foundations', 'active') returning id`, [contact]);
  await sql(`insert into public.client_access (contact_id, user_id, membership_id, status, needs_onboarding_claim)
    values ($1, $2, $3, 'active', false) on conflict (contact_id) do update
    set user_id = excluded.user_id, membership_id = excluded.membership_id, status = 'active', needs_onboarding_claim = false`,
  [contact, member, membership]);
  await sql("insert into public.contact_tags (contact_id, tag) values ($1, 'client') on conflict do nothing", [contact]);
  return { author, inactive, member, outsider, contact };
}

const draft = () => ({
  course_key: 'course-import-proof',
  title: 'Course import proof',
  modules: [{
    module_key: 'module-1',
    title: 'Orientation',
    module_order: 1,
    lessons: [{
      lesson_key: 'lesson-1',
      title: 'Welcome',
      lesson_order: 1,
      content_html: '<p>Written lesson body.</p>',
      metadata: { questions: [{ id: 'next-step', prompt: 'What is your next step?' }] },
      resources: [{ title: 'Guide', url: 'https://example.invalid/guide.pdf', type: 'pdf' }],
    }],
  }],
});
const importDraft = 'select public.import_learning_course_draft($1::jsonb) as receipt';

before(() => db.connect());
after(() => db.end());

test('staff imports one standalone draft, which only matching tagged members can open when published', async () => {
  await sql('begin');
  try {
    const { author, member, outsider, contact } = await setup();
    const pkg = draft();
    const first = (await asUser(author, importDraft, [pkg])).rows[0].receipt;
    assert.deepEqual(first, { course_id: first.course_id, title: pkg.title, access_tag: 'course:course-import-proof', modules: 1, lessons: 1, resources: 1 });
    const retry = (await asUser(author, importDraft, [pkg])).rows[0].receipt;
    assert.deepEqual(retry, { ...first, modules: 0, lessons: 0, resources: 0 });
    const { rows: [lesson] } = await sql(`select l.id, l.status, l.created_by from public.learning_lessons l
      join public.learning_modules m on m.id = l.module_id where m.course_id = $1`, [first.course_id]);
    assert.equal(lesson.status, 'draft');
    assert.equal(lesson.created_by, author);
    assert.equal((await asUser(member, 'select * from public.get_my_migration_courses()')).rowCount, 0);

    assert.equal((await asUser(author, "update public.learning_lessons set status = 'published' where id = $1", [lesson.id])).rowCount, 1);
    assert.equal((await asUser(author, "update public.learning_courses set status = 'published' where id = $1", [first.course_id])).rowCount, 1);
    await assert.rejects(asUser(author, "insert into public.program_course_access (program_code, course_id) values ('holistic-foundations', $1)", [first.course_id]), { code: '23514' });
    assert.equal((await asUser(member, 'select * from public.get_my_migration_courses()')).rowCount, 0);
    await asUser(author, 'insert into public.contact_tags (contact_id, tag) values ($1, $2)', [contact, first.access_tag]);
    const { rows: [{ enrollment_id: enrollment }] } = await asUser(member, 'select enrollment_id from public.get_my_migration_courses()');
    const player = 'select public.get_my_migration_course($1::uuid) as content';
    const { rows: [{ content }] } = await asUser(member, player, [enrollment]);
    assert.equal(content.title, pkg.title);
    assert.equal(content.lessons[0].content_html, pkg.modules[0].lessons[0].content_html);
    assert.deepEqual(content.lessons[0].questions, pkg.modules[0].lessons[0].metadata.questions);
    assert.deepEqual(content.lessons[0].resources, [{ title: 'Guide', url: 'https://example.invalid/guide.pdf' }]);
    assert.equal((await asUser(outsider, player, [enrollment])).rows[0].content, null);
    await asUser(member, 'select public.update_my_migration_lesson($1, $2, true)', [enrollment, lesson.id]);
    await asUser(author, 'delete from public.contact_tags where contact_id = $1 and tag = $2', [contact, first.access_tag]);
    assert.equal((await asUser(member, 'select * from public.get_my_migration_courses()')).rowCount, 0);
    assert.equal((await asUser(member, player, [enrollment])).rows[0].content, null);
    assert.equal((await asUser(member, 'select id from public.learning_lessons where id = $1', [lesson.id])).rowCount, 0);
    await assert.rejects(asUser(member, 'select public.update_my_migration_lesson($1, $2, true)', [enrollment, lesson.id]), { code: '42501' });
    await asUser(author, 'insert into public.contact_tags (contact_id, tag) values ($1, $2)', [contact, first.access_tag.toUpperCase()]);
    const { rows: [restored] } = await asUser(member, 'select enrollment_id, progress_percent from public.get_my_migration_courses()');
    assert.deepEqual(restored, { enrollment_id: enrollment, progress_percent: 100 });
    const { rows: [second] } = await asUser(author, `insert into public.learning_courses(course_key,title,status) values
      ('second-standalone-course','Second course','published') returning access_tag`);
    assert.equal(second.access_tag, 'course:second-standalone-course');
    assert.equal((await asUser(member, 'select * from public.get_my_migration_courses()')).rowCount, 1);
    await asUser(author, 'insert into public.contact_tags (contact_id, tag) values ($1, $2)', [contact, second.access_tag]);
    assert.equal((await asUser(member, 'select * from public.get_my_migration_courses()')).rowCount, 2);
  } finally {
    await sql('rollback');
  }
});

test('malformed imports roll back all rows and key collisions preserve existing modules', async () => {
  await sql('begin');
  try {
    const { author } = await setup();
    const invalid = draft();
    invalid.modules[0].lessons[0].resources[0].url = 'http://example.invalid/guide';
    await assert.rejects(asUser(author, importDraft, [invalid]), { code: '22023' });
    assert.equal((await sql('select id from public.learning_courses where course_key = $1', [invalid.course_key])).rowCount, 0);
    const pkg = draft();
    const { rows: [{ receipt }] } = await asUser(author, importDraft, [pkg]);
    const newModule = { ...pkg.modules[0], module_key: 'module-2', module_order: 2 };
    const collision = { ...pkg.modules[0], title: 'Conflicting title' };
    await assert.rejects(asUser(author, importDraft, [{ ...pkg, modules: [newModule, collision] }]), { code: '23505' });
    const { rows } = await sql('select title from public.learning_modules where course_id = $1', [receipt.course_id]);
    assert.deepEqual(rows, [{ title: 'Orientation' }]);
  } finally {
    await sql('rollback');
  }
});

test('existing legacy course access continues and the draft importer cannot append to that course', async () => {
  await sql('begin');
  try {
    const { author, member } = await setup();
    const pkg = draft();
    // A row created before standalone tags has a null access tag.
    await sql('alter table public.learning_courses disable trigger set_standalone_course_tag');
    const { rows: [legacy] } = await sql(`insert into public.learning_courses(course_key,title,status)
      values ($1,$2,'published') returning id, access_tag`, [pkg.course_key, pkg.title]);
    await sql('alter table public.learning_courses enable trigger set_standalone_course_tag');
    assert.equal(legacy.access_tag, null);
    await asUser(author, "insert into public.program_course_access (program_code,course_id) values ('holistic-foundations',$1)", [legacy.id]);
    assert.equal((await asUser(member, 'select course_id from public.get_my_migration_courses()')).rows[0].course_id, legacy.id);
    await assert.rejects(asUser(author, importDraft, [pkg]), { code: '23505' });
    assert.equal((await sql('select id from public.learning_modules where course_id = $1', [legacy.id])).rowCount, 0);
  } finally {
    await sql('rollback');
  }
});

test('anonymous, ordinary client and inactive staff cannot import through the RPC', async () => {
  await sql('begin');
  try {
    const { member, inactive } = await setup();
    for (const uid of [member, inactive]) {
      await assert.rejects(asUser(uid, importDraft, [draft()]), { code: '42501' });
    }
    await assert.rejects(asUser('', importDraft, [draft()], 'anon'), { code: '42501' });
  } finally {
    await sql('rollback');
  }
});
