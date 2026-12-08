const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { setImmediate: settle } = require('node:timers/promises');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

function setup(t, { authorized = true, rpc } = {}) {
  const dom = new JSDOM(readFileSync('portal/index.html', 'utf8'), { runScripts: 'outside-only' });
  const { window } = dom;
  const { document } = window;
  t.after(() => window.close());
  const calls = [];
  const db = {
    from() {
      const query = {
        select: () => query,
        order: () => query,
        eq: () => query,
        then: (resolve, reject) => Promise.resolve({ data: [] }).then(resolve, reject),
      };
      return query;
    },
    async rpc(name, arguments_) {
      calls.push({ name, arguments_ });
      return rpc ? rpc() : { data: { title: 'Written course', access_tag: 'course:written-course', modules: 1, lessons: 2, resources: 3 } };
    },
  };
  window.RA_PORTAL = {
    authClient: db,
    hasPermission: permission => authorized && permission === 'learning.manage',
    showStatus: (node, text) => { node.textContent = text; },
  };
  window.eval(readFileSync('portal/portal-programs.js', 'utf8'));

  const panel = document.getElementById('program-content-course-import');
  const form = document.getElementById('course-import-form');
  const toggle = document.getElementById('course-import-toggle');
  const input = document.getElementById('course-import-file');
  const submit = form.querySelector('button');
  const status = document.getElementById('course-import-status');
  const send = (source, size = source.length) => {
    Object.defineProperty(input, 'files', { configurable: true, value: [{ size, text: async () => source }] });
    form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  };
  return { window, document, panel, form, toggle, input, submit, status, send, calls };
}

test('the Courses import submits one parsed file and shows the draft receipt', async t => {
  const { panel, form, toggle, status, send, calls, document } = setup(t);
  await settle();
  const draft = { course_key: 'written-course', title: 'Written course', modules: [{ module_order: 1 }] };
  assert.equal(panel.hidden, false);
  assert.equal(form.hidden, true);
  toggle.click();
  assert.equal(toggle.getAttribute('aria-expanded'), 'true');
  send(JSON.stringify(draft));
  await settle();
  assert.equal(calls[0].name, 'import_learning_course_draft');
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0].arguments_)), { p_draft: draft });
  assert.match(status.textContent, /Written course · 1 module[s]?, 2 lessons and 3 resources added as drafts/);
  assert.match(status.textContent, /Account tag: course:written-course\./);
  document.querySelector('[data-program-content="recipes"]').click();
  assert.equal(panel.hidden, true);
});

test('malformed files, oversized files and unapproved staff cannot call the import RPC', async t => {
  const staff = setup(t);
  await settle();
  staff.send('invalid json');
  await settle();
  assert.match(staff.status.textContent, /valid JSON/);
  staff.send('{}', 2 * 1024 * 1024 + 1);
  assert.match(staff.status.textContent, /under 2 MB/);
  assert.equal(staff.calls.length, 0);
  const visitor = setup(t, { authorized: false });
  await settle();
  assert.equal(visitor.panel.hidden, true);
  visitor.send('{}');
  assert.equal(visitor.calls.length, 0);
});

test('account reset clears import state and discards a stale RPC response', async t => {
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  const { document, window, panel, form, toggle, submit, send, status, calls } = setup(t, { rpc: () => pending });
  await settle();
  toggle.click();
  send('{}');
  await settle();
  assert.equal(calls.length, 1);
  assert.equal(submit.disabled, true);
  document.dispatchEvent(new window.Event('ra:staff-access-reset'));
  finish({ data: { title: 'Old session draft', lessons: 1 } });
  await settle();
  assert.equal(panel.hidden, true);
  assert.equal(form.hidden, true);
  assert.equal(submit.disabled, false);
  assert.equal(status.textContent, '');
});
