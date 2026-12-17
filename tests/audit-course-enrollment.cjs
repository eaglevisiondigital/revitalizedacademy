'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');

const read = path => fs.readFileSync('member/courses/' + path, 'utf8');
const tick = () => new Promise(done => setImmediate(done));
const offer = { course_id: 'offered', title: 'Example <i>class</i>', first_lesson_title: 'First steps' };
const catalog = { data: { enrolled: [], available: [offer] } };

async function learn(t, { trial = false, reader = catalog, enroll } = {}) {
  const { window: w } = new JSDOM(read('index.html'), {
    url: 'https://example.invalid/member/courses/', runScripts: 'outside-only'
  });
  t.after(() => w.close());
  const calls = [];
  let signOut;
  const client = {
    auth: {
      getUser: async () => ({ data: { user: { id: 'synthetic' } } }),
      onAuthStateChange(f) { signOut = () => f('SIGNED_OUT'); }
    },
    async rpc(name, args) {
      calls.push([name, args && { ...args }]);
      if (name === 'member_paid_access_allowed') return { data: !trial };
      if (name === 'member_course_trial_ready') return { data: trial };
      if (name === 'get_my_course_catalog') return reader;
      if (name === 'get_my_migration_courses') return { data: [] };
      if (name === 'enroll_my_available_course') return enroll();
      throw Error('Unexpected request');
    }
  };
  w.RVA_ENV = {};
  w.supabase = { createClient: () => client };
  w.eval(read('catalog.js'));
  await tick();
  const find = selector => w.document.querySelector(selector);
  return { calls, find, signOut };
}

test('an explicit course offer has one acceptance request, no user ID, and a recoverable error', async t => {
  let finish;
  const { calls, find } = await learn(t, { enroll: () => new Promise(resolve => { finish = resolve; }) });
  assert.deepEqual(calls.map(([name]) => name), ['member_paid_access_allowed', 'get_my_course_catalog']);
  assert.equal(find('.rva-course-offer h3').textContent, offer.title);
  assert.equal(find('.rva-course-offer i'), null);
  assert.match(find('.rva-course-offer p').textContent, /First steps/);
  const button = find('.rva-course-offer button');
  button.click();
  button.click();
  assert.equal(button.disabled, true);
  assert.deepEqual(calls.slice(2), [['enroll_my_available_course', { p_course_id: 'offered' }]]);
  finish({ error: { code: '42501' } });
  await tick();
  assert.equal(button.disabled, false);
  assert.match(find('.rva-course-offer [role=status]').textContent, /check your access/);
});

test('trial members never request the paid catalog and legacy catalogs offer no self-enrollment', async t => {
  for (const config of [{ trial: true }, { reader: { error: { code: 'PGRST202' } } }]) {
    const { calls, find } = await learn(t, config);
    assert.equal(find('.rva-course-offer'), null);
    assert.equal(calls.at(-1)[0], 'get_my_migration_courses');
    if (config.trial) assert.ok(!calls.some(([name]) => name === 'get_my_course_catalog'));
  }
});

test('a denied catalog cannot fall through to the older reader that automatically assigns courses', async t => {
  for (const reader of [{ error: { code: '42501' } }, { data: null }]) {
    const { calls, find } = await learn(t, { reader });
    assert.equal(calls.at(-1)[0], 'get_my_course_catalog');
    assert.match(find('.rva-course-list').textContent, /could not be loaded/);
    assert.equal(find('.rva-course-offer'), null);
  }
});

test('a late enrollment result cannot restore signed-out content', async t => {
  let finish;
  const { find, signOut } = await learn(t, { enroll: () => new Promise(resolve => { finish = resolve; }) });
  find('.rva-course-offer button').click();
  signOut();
  finish({ data: { enrollment_id: 'private', lesson_id: 'first' } });
  await tick();
  assert.equal(find('.rva-course-offer'), null);
  assert.equal(find('#course-workspace').hidden, true);
  assert.match(find('#course-access-status').textContent, /signed out/);
});
