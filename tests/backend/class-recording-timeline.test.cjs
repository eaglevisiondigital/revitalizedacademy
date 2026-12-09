const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') || process.env.PGHOST !== '127.0.0.1') {
  throw new Error('Run with a disposable loopback database');
}

const db = new Client();
const query = (sql, params = []) => db.query(sql, params);
const first = async (sql, params) => (await query(sql, params)).rows[0];
const scalar = async (sql, params) => Object.values(await first(sql, params))[0];

async function act(uid, sql, params = [], role = 'authenticated') {
  await query('SAVEPOINT recording_actor');
  try {
    await query(`SET LOCAL ROLE ${role}`);
    await query("SELECT set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', $2, true)", [uid || '', role]);
    const result = await query(sql, params);
    await query('RESET ROLE');
    await query("SELECT set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claim.role', '', true)");
    await query('RELEASE SAVEPOINT recording_actor');
    return result.rows;
  } catch (error) {
    await query('ROLLBACK TO SAVEPOINT recording_actor');
    await query('RELEASE SAVEPOINT recording_actor');
    throw error;
  }
}

async function account(label) {
  const uid = randomUUID();
  await query('INSERT INTO auth.users (id, email, email_confirmed_at) VALUES ($1, $2, now())', [uid, `${label}-${uid}@example.invalid`]);
  return uid;
}

async function client(label) {
  const uid = await account(label);
  const contact = await scalar('SELECT contact_id FROM public.profiles WHERE user_id = $1', [uid]);
  const membership = await scalar(`
    INSERT INTO public.client_memberships (primary_contact_id, program_code, status)
    VALUES ($1, 'holistic-foundations', 'active') RETURNING id`, [contact]);
  await query(`INSERT INTO public.client_access (contact_id, membership_id, user_id, status)
    VALUES ($1, $2, $3, 'active') ON CONFLICT (contact_id) DO UPDATE
    SET membership_id = excluded.membership_id, user_id = excluded.user_id,
        status = 'active', needs_onboarding_claim = false`, [contact, membership, uid]);
  await query("INSERT INTO public.contact_tags (contact_id, tag) VALUES ($1, 'client')", [contact]);
  return { uid, contact };
}

async function makeCourse(key) {
  const course = await scalar(`INSERT INTO public.learning_courses (course_key, title, status, access_tag)
    VALUES ($1, $2, 'published', $3) RETURNING id`, [key, `Synthetic recording course ${key}`, `course:${key}`]);
  const module = await scalar(`INSERT INTO public.learning_modules (course_id, module_key, title, module_order)
    VALUES ($1, 'classes', 'Recorded classes', 1) RETURNING id`, [course]);
  const lesson = await scalar(`INSERT INTO public.learning_lessons (module_id, lesson_key, title, lesson_order, status, media_url)
    VALUES ($1, 'balance', $2, 1, 'published', 'https://example.invalid/recording.mp4') RETURNING id`, [module, `Balance class ${key}`]);
  return { course, lesson, tag: `course:${key}` };
}

const search = (actor, phrase, enrollment = null, lesson = null) =>
  act(actor, 'SELECT * FROM public.search_my_class_recordings($1, $2, $3)', [phrase, enrollment, lesson]);
const timeline = (actor, enrollment, lesson) =>
  act(actor, 'SELECT * FROM public.get_my_class_recording_timeline($1, $2)', [enrollment, lesson]);
const importTranscript = (actor, lesson, captions) => act(actor, 'SELECT public.replace_class_recording_transcript($1, $2) AS count',
  [lesson, JSON.stringify(captions)]);
const add = (actor, lesson, category, ms, body, enrollment = null) =>
  act(actor, 'SELECT public.add_class_recording_note($1, $2, $3, $4, $5) AS id', [lesson, category, ms, body, enrollment]);
const remove = (actor, lesson, id, enrollment = null) =>
  act(actor, 'SELECT public.remove_class_recording_note($1, $2, $3) AS removed', [lesson, id, enrollment]);
const grant = (contact, tag) => query('INSERT INTO public.contact_tags(contact_id, tag) VALUES ($1, $2)', [contact, tag]);

before(() => db.connect());
after(() => db.end());

test('class search preserves course gates, note privacy and authorized atomic transcript replacement', async () => {
  await query('BEGIN');
  try {
    const author = await account('recording-author');
    const unprivileged = await account('other-coach');
    await query("INSERT INTO public.staff_access (user_id, role) VALUES ($1, 'coach'), ($2, 'coach')", [author, unprivileged]);
    await query(`INSERT INTO public.staff_permission_catalog (permission_key, label, category)
      VALUES ('learning.manage', 'Manage learning', 'Learning') ON CONFLICT DO NOTHING`);
    await query(`INSERT INTO public.staff_permission_overrides (user_id, permission_key, allowed, updated_by)
      VALUES ($1, 'learning.manage', true, $1), ($2, 'learning.manage', false, $1)`, [author, unprivileged]);
    const primary = await client('recording-member');
    const fellow = await client('fellow-recording-member');
    const visible = await makeCourse('visible-recording');
    const hidden = await makeCourse('hidden-recording');
    await grant(primary.contact, visible.tag);
    await grant(fellow.contact, visible.tag);
    await grant(fellow.contact, hidden.tag);

    const [{ enrollment_id: primaryEnrollment }] = await act(primary.uid, 'SELECT * FROM public.get_my_migration_courses()');
    const [{ enrollment_id: fellowEnrollment }] = await act(fellow.uid, 'SELECT * FROM public.get_my_migration_courses() WHERE course_id = $1', [visible.course]);
    const captions = [{ start_ms: 1250, end_ms: 2500, body: 'Balance transcript' }];
    assert.deepEqual(await importTranscript(author, visible.lesson, captions), [{ count: 1 }]);
    await importTranscript(author, hidden.lesson, [{ ...captions[0], body: 'Balance restricted class' }]);
    await add(author, visible.lesson, 'coach_note', 3250, 'Balance coach note');
    await add(author, visible.lesson, 'coach_highlight', 6250, 'Balance coach highlight');
    const [{ id: privateNote }] = await add(primary.uid, visible.lesson, 'client_note', 7500, 'Balance private reminder', primaryEnrollment);
    await assert.rejects(add(primary.uid, visible.lesson, 'client_note', 7000, 'Wrong enrollment', fellowEnrollment), { code: '42501' });
    await assert.rejects(add(primary.uid, visible.lesson, 'coach_note', 7000, 'Forbidden publication'), { code: '42501' });
    await assert.rejects(importTranscript(unprivileged, visible.lesson, captions), { code: '42501' });
    await assert.rejects(importTranscript(author, visible.lesson, [{ ...captions[0], end_ms: 1000 }]), { code: '23514' });
    await assert.rejects(act(primary.uid, 'SELECT * FROM private.class_recording_cues'), { code: '42501' });
    await assert.rejects(act(null, "SELECT public.search_my_class_recordings('balance')", [], 'anon'), { code: '42501' });

    const categories = ['transcript', 'coach_note', 'coach_highlight', 'client_note'];
    assert.deepEqual((await timeline(primary.uid, primaryEnrollment, visible.lesson)).map(row => row.category), categories);
    assert.deepEqual((await timeline(fellow.uid, fellowEnrollment, visible.lesson)).map(row => row.category), categories.slice(0, 3));
    assert.deepEqual(await timeline(fellow.uid, primaryEnrollment, visible.lesson), []);
    assert.deepEqual(await timeline(author, primaryEnrollment, visible.lesson), []);
    assert.deepEqual(new Set((await search(primary.uid, 'balance')).map(row => row.category)), new Set(categories));
    assert.deepEqual((await search(primary.uid, '"balance transcript"')).map(row => row.start_ms), [1250]);
    assert.deepEqual(await search(fellow.uid, '"private reminder"'), []);
    assert.deepEqual(await search(primary.uid, '"restricted class"'), []);
    assert.equal((await search(fellow.uid, '"restricted class"')).length, 1);
    assert.deepEqual(await search(fellow.uid, '"restricted class"', fellowEnrollment, visible.lesson), []);
    assert.deepEqual(await remove(fellow.uid, visible.lesson, privateNote, fellowEnrollment), [{ removed: false }]);
    assert.deepEqual(await remove(author, visible.lesson, privateNote), [{ removed: false }]);
    const [{ data: authoring }] = await act(author, 'SELECT public.get_class_recording_authoring($1) AS data', [visible.lesson]);
    assert.equal(authoring.transcript_count, 1);
    assert.deepEqual(authoring.annotations.map(note => note.category), categories.slice(1, 3));

    await query("UPDATE public.learning_lessons SET status = 'draft' WHERE id = $1", [visible.lesson]);
    assert.deepEqual(await search(primary.uid, 'balance'), []);
    assert.deepEqual(await timeline(primary.uid, primaryEnrollment, visible.lesson), []);
    await query("UPDATE public.learning_lessons SET status = 'published' WHERE id = $1", [visible.lesson]);
    assert.deepEqual(await remove(primary.uid, visible.lesson, privateNote, primaryEnrollment), [{ removed: true }]);
    assert.deepEqual(await search(primary.uid, '"private reminder"'), []);
    await query('DELETE FROM public.contact_tags WHERE contact_id = $1 AND tag = $2', [primary.contact, visible.tag]);
    assert.deepEqual(await search(primary.uid, 'balance'), []);
    assert.deepEqual(await timeline(primary.uid, primaryEnrollment, visible.lesson), []);
  } finally {
    await query('ROLLBACK');
  }
});
