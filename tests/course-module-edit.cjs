'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const { installBetaFixture } = require('./helpers/beta-core-fixture.cjs');

const read = path => fs.readFileSync(path, 'utf8');
const tick = () => new Promise(done => setImmediate(done));

function page(t, route) {
  const { window } = new JSDOM(read(route + '/index.html'), {
    url: 'https://example.invalid/' + route + '/', runScripts: 'outside-only'
  });
  t.after(() => window.close());
  return window;
}

async function builder(t, manage = true) {
  const w = page(t, 'portal');
  const { state } = installBetaFixture(w);
  const d = w.document;
  const token = { epoch: 1, userId: 'staff-a' };
  w.RA_PORTAL.captureStaffSession = () => token;
  w.RA_PORTAL.isStaffSessionCurrent = value => token === value;
  if (!manage) state.rights.delete('learning.manage');
  state.tables.learning_courses = [{ id: 'c', title: 'Practice course', status: 'published' }];
  state.tables.learning_modules = [
    { id: 'first', course_id: 'c', module_key: 'stable-key', title: 'First', description: 'Original',
      module_order: 1, active: true, metadata: { preserved: true } },
    { id: 'second', course_id: 'c', module_key: 'second-key', title: 'Second', description: null,
      module_order: 2, active: true }
  ];
  state.tables.learning_lessons = [
    { id: 'lesson', module_id: 'first', title: 'One', lesson_order: 1, status: 'published', content_html: '<p>Original lesson</p>' },
    { id: 'draft', module_id: 'first', title: 'Draft', lesson_order: 2, status: 'draft' },
    { id: 'other', module_id: 'second', title: 'Two', lesson_order: 1, status: 'published' }
  ];
  w.eval(read('portal/portal-programs.js'));
  await tick();
  const find = selector => d.querySelector(selector);
  const build = find('.program-content-row-actions button.edit');
  if (manage) {
    build.click();
    await tick();
    find('.course-builder-module .course-builder-module-actions button.primary').click();
  }
  const form = find('#course-module-editor');
  const writes = () => state.calls.filter(call => call.op === 'update');
  return { w, d, state, build, find, form, fields: form?.elements, writes };
}

test('editing a published module updates one row in place, preserves lessons, and reorders both views', async t => {
  const { d, state, find, form, fields, writes } = await builder(t);
  const before = structuredClone(state.tables.learning_lessons);
  assert.equal(fields.moduleTitle.value, 'First');
  assert.equal(fields.moduleDescription.value, 'Original');
  assert.equal(fields.moduleOrder.value, '1');
  const title = 'Updated <em>title</em>';
  fields.moduleTitle.value = title;
  fields.moduleDescription.value = 'New description';
  fields.moduleOrder.value = '3';
  form.requestSubmit();
  await tick();
  assert.match(form.textContent, /Module saved/);
  assert.equal(writes().length, 1);
  const [write] = writes();
  assert.equal(write.table, 'learning_modules');
  assert.deepEqual(write.payload, { title, description: 'New description', module_order: 3 });
  assert.deepEqual(Object.fromEntries(write.filters), {
    id: 'first', course_id: 'c', title: 'First', description: 'Original', module_order: 1
  });
  assert.equal(state.tables.learning_modules[0].module_key, 'stable-key');
  assert.equal(state.tables.learning_modules[0].active, true);
  assert.deepEqual(state.tables.learning_modules[0].metadata, { preserved: true });
  assert.deepEqual(state.tables.learning_lessons, before);
  const cards = d.querySelectorAll('.course-builder-module');
  assert.equal(cards[0].querySelector('strong').textContent, '2. Second');
  assert.equal(cards[1].querySelector('strong').textContent, '3. ' + title);
  assert.equal(cards[1].querySelector('em'), null);
  assert.match(cards[1].textContent, /New description/);
  assert.match(cards[1].textContent, /Edit LessonMove To Draft/);
  assert.equal(find('#course-builder-lesson-module').options[1].value, 'first');
  assert.equal(find('#course-builder-module-order').value, '4');
  find('[data-close-module-editor]').click();
  assert.equal(d.activeElement, cards[1].querySelector('.course-builder-module-actions button'));
  cards[1].querySelector('.course-builder-lesson-actions button.primary').click();
  await tick();
  assert.equal(find('#course-lesson-editor').elements.lessonContent.value, 'Original lesson');

  // The member RPC returns only active modules with published lessons, in module order.
  const w = page(t, 'member/courses');
  const c = { ...state.tables.learning_courses[0], enrollment_id: 'mine', course_id: 'c', status: 'active' };
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: 'member' } } }), onAuthStateChange() {} },
    async rpc(name, args) {
      if (name === 'member_paid_access_allowed') return { data: true };
      if (name === 'get_my_course_catalog') return { data: { enrolled: [c], available: [] } };
      if (name === 'get_my_migration_course_thumbnails') return { data: [] };
      assert.equal(name, 'get_my_migration_course');
      assert.equal(args.p_enrollment_id, 'mine');
      const lessons = state.tables.learning_modules.filter(m => m.active)
        .sort((a, b) => a.module_order - b.module_order)
        .flatMap(m => state.tables.learning_lessons.filter(l => l.module_id === m.id && l.status === 'published')
          .map(l => ({ module_id: m.id, module_title: m.title, lesson_id: l.id, lesson_title: l.title })));
      return { data: { ...c, lessons } };
    }
  };
  w.HTMLDialogElement.prototype.showModal = function() { this.open = true; };
  w.RVA_ENV = {};
  w.supabase = { createClient: () => client };
  w.eval(read('member/courses/catalog.js'));
  await tick();
  w.document.querySelector('.rva-course-featured-control').click();
  await tick();
  const modules = w.document.querySelectorAll('.rva-course-module');
  assert.deepEqual(Array.from(modules, m => m.querySelector('h3').textContent), ['Second', title]);
  assert.equal(modules[1].querySelector('a').textContent, 'One');
  assert.equal(modules[1].querySelectorAll('a').length, 1);
  assert.equal(modules[1].querySelector('em'), null);
});

test('cancel, unchanged input, whitespace, invalid or duplicate order and expired permissions cannot write', async t => {
  const { w, d, state, find, form, fields, writes } = await builder(t);
  form.requestSubmit();
  assert.match(form.textContent, /No changes/);
  fields.moduleTitle.value = '   ';
  form.requestSubmit();
  assert.match(form.textContent, /Enter a module title/);
  fields.moduleTitle.value = 'Title';
  for (const invalid of ['', '0', '1.5', '2147483648']) {
    fields.moduleOrder.value = invalid;
    assert.equal(form.checkValidity(), false);
    form.requestSubmit();
  }
  fields.moduleOrder.value = '2';
  form.requestSubmit();
  assert.match(form.textContent, /unused number/);
  find('[data-close-module-editor]').click();
  assert.equal(form.hidden, true);
  find('.course-builder-module .course-builder-module-actions button.primary').click();
  assert.equal(fields.moduleTitle.value, 'First');
  fields.moduleTitle.value = 'Unauthorized';
  state.rights.delete('learning.manage');
  form.requestSubmit();
  d.dispatchEvent(new w.CustomEvent('ra:permissions-loaded'));
  await tick();
  assert.equal(form.hidden, true);
  assert.equal(find('#course-builder-list').childElementCount, 0);
  assert.equal(writes().length, 0);
  assert.equal((await builder(t, false)).build, null);
});

test('a concurrent description change is preserved and a retry cannot double-submit', async t => {
  const { state, form, fields, writes } = await builder(t);
  state.tables.learning_modules[0].description = 'Other edit';
  fields.moduleTitle.value = 'Proposed';
  form.requestSubmit();
  form.requestSubmit();
  await tick();
  assert.equal(writes().length, 1);
  assert.match(form.textContent, /Reopen the course/);
  assert.equal(state.tables.learning_modules[0].description, 'Other edit');
  assert.equal(state.tables.learning_modules[0].title, 'First');
  assert.equal(fields.moduleTitle.value, 'Proposed');
  assert.equal(fields.moduleTitle.disabled, false);
});

test('an order collision remains editable and late saves cannot restore a closed session', async t => {
  const { w, d, state, form, fields, find } = await builder(t);
  fields.moduleOrder.value = '3';
  state.overrides.learning_modules = { error: { code: '23505' } };
  form.requestSubmit();
  await tick();
  assert.match(form.textContent, /unused number/);
  assert.equal(fields.moduleOrder.disabled, false);
  let resolve;
  state.overrides.learning_modules = new Promise(done => { resolve = done; });
  fields.moduleOrder.value = '4';
  form.requestSubmit();
  await tick();
  d.dispatchEvent(new w.CustomEvent('ra:staff-access-reset'));
  resolve({ data: { ...state.tables.learning_modules[0], title: 'Late', module_order: 4 } });
  await tick();
  assert.equal(form.hidden, true);
  assert.equal(fields.moduleTitle.value, '');
  assert.equal(find('#course-builder-list').childElementCount, 0);
  assert.doesNotMatch(form.textContent, /Module saved/);
});

test('reordering modules preserves the draft lesson target and revocation clears the editor', async t => {
  const { w, d, fields, state, form, find } = await builder(t);
  const destination = find('#course-builder-lesson-module');
  assert.equal(destination.value, 'first');
  find('#course-builder-lesson-title').value = 'Draft in progress';
  fields.moduleOrder.value = '3';
  form.requestSubmit();
  await tick();
  assert.equal(destination.options[0].value, 'second');
  assert.equal(destination.value, 'first');
  find('#course-builder-add-lesson').click();
  await tick();
  const lesson = state.tables.learning_lessons.find(item => item.title === 'Draft in progress');
  assert.equal(lesson.module_id, 'first');
  assert.equal(lesson.status, 'draft');
  d.dispatchEvent(new w.CustomEvent('ra:staff-access-unavailable'));
  assert.equal(form.hidden, true);
  assert.equal(fields.moduleTitle.value, '');
  assert.equal(find('#course-builder-list').childElementCount, 0);
});
