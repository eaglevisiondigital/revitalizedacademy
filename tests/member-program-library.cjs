'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');

const html = fs.readFileSync('member/program-library/index.html', 'utf8');
const script = fs.readFileSync('member/program-library/route.js', 'utf8');
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const course = { title: 'Sample', enrollment_id: 'enrolled', progress_percent: 0, status: 'active' };
const first = { lesson_title: 'First', lesson_id: 'one', progress_status: 'not_started' };
const second = { lesson_title: 'Second', lesson_id: 'two', progress_status: 'in_progress' };
const plan = { id: 'plan', title: 'Strength' };

async function openLibrary(t, { user = 'member', allowed = true, courses = [], lessons = [],
  fitness = { available: true, plans: [] } } = {}) {
  const { window } = new JSDOM(html, {
    url: 'https://academy.example/member/program-library/', runScripts: 'outside-only'
  });
  t.after(() => window.close());
  const calls = [];
  let change;
  const client = {
    auth: {
      getUser: async () => ({ data: { user: user && { id: user } } }),
      onAuthStateChange(callback) { change = callback; },
    },
    async rpc(name, args) {
      calls.push([name, args]);
      const data = await ({
        member_paid_access_allowed: allowed,
        get_my_migration_courses: courses,
        get_my_client_workouts: fitness,
        get_my_migration_course: lessons instanceof Error ? lessons : { lessons },
      })[name];
      return data instanceof Error ? { error: data } : { data };
    },
  };
  window.RVA_ENV = {};
  window.supabase = { createClient: () => client };
  window.eval(script);
  await tick();
  const find = selector => window.document.querySelector(selector);
  const titles = () => Array.from(window.document.querySelectorAll('.library-list > li:not([hidden]) strong'),
    el => el.textContent);
  return { calls, change, find, titles, window };
}

test('the most advanced unfinished course precedes browse and resumes its last unfinished lesson', async t => {
  const { find, calls } = await openLibrary(t, {
    courses: [
      course,
      { ...course, title: 'Finished', status: 'completed', progress_percent: 85 },
      { ...course, title: 'All lessons done', progress_percent: 100 },
      { ...course, title: 'Started', progress_percent: 10 },
      { ...course, title: 'Current', enrollment_id: 'active & valid', last_lesson_id: 'two', progress_percent: 50 },
    ],
    lessons: [{ ...first, progress_status: 'in_progress' }, second],
  });
  assert.equal(find('#library-resume').hidden, false);
  assert.equal(find('#library-resume').nextElementSibling, find('#library-browse'));
  assert.equal(find('#library-resume h3').textContent, 'Current');
  assert.equal(find('progress').value, 50);
  assert.equal(find('.resume-next').textContent, 'Second');
  assert.equal(find('.resume-action').getAttribute('href'),
    '/member/courses/lesson/?enrollment=active+%26+valid&lesson=two');
  assert.deepEqual(calls.map(([name]) => name), ['member_paid_access_allowed', 'get_my_migration_courses',
    'get_my_client_workouts', 'get_my_migration_course']);
  assert.equal(calls[3][1].p_enrollment_id, 'active & valid');
  assert.match(calls[2][1].p_date, /^\d{4}-\d\d-\d\d$/);
});

test('a saved first visit counts at 0%, but a completed lesson advances to the next lesson', async t => {
  const { find } = await openLibrary(t, {
    courses: [{ ...course, last_lesson_id: 'one' }],
    lessons: [{ ...first, progress_status: 'completed' }, { ...second, progress_status: 'not_started' }],
  });
  assert.equal(find('.resume-next').textContent, 'Second');
  assert.equal(find('.resume-action').search, '?enrollment=enrolled&lesson=two');
});

test('type and title filters compose, course details link to real lessons and titles remain text', async t => {
  const { find, titles, window, calls } = await openLibrary(t, {
    courses: [{ ...course, title: '<b>Foundations</b>' }, null, { ...course, status: 'cancelled' }],
    lessons: [first], fitness: { available: true, plans: [plan] },
  });
  assert.equal(find('#library-resume').hidden, true);
  assert.deepEqual(titles(), ['<b>Foundations</b>', 'Strength']);
  assert.equal(find('strong b'), null);
  assert.equal(calls.length, 3);
  find('[value="workout"]').click();
  assert.equal(find('[aria-pressed="true"]').textContent, 'Workouts');
  assert.deepEqual(titles(), ['Strength']);
  assert.equal(find('.library-list a').pathname, '/member/workouts/');
  const input = find('input');
  input.value = 'FOUN';
  input.dispatchEvent(new window.Event('input'));
  assert.deepEqual(titles(), []);
  assert.match(find('.library-status').textContent, /No programs match/);
  find('[value="course"]').click();
  assert.deepEqual(titles(), ['<b>Foundations</b>']);
  find('summary').click();
  await tick();
  assert.equal(find('.library-lessons a').search, '?enrollment=enrolled&lesson=one');
});

test('a partially completed assigned plan opens the next scheduled workout when no course is active', async t => {
  const { find } = await openLibrary(t, {
    fitness: { available: true, plans: [plan], today: '2026-12-15', workouts: [
      { plan_id: plan.id, status: 'completed' },
      { plan_id: plan.id, status: 'assigned', title: 'Upper body', scheduled_date: '2026-12-15' },
    ] },
  });
  assert.equal(find('#library-resume h3').textContent, plan.title);
  assert.equal(find('.resume-next').textContent, 'Upper body');
  assert.equal(find('.resume-action').pathname, '/member/workouts/');
});

test('denied workouts stay private and a detail failure offers My Courses without a guessed lesson', async t => {
  const { find, titles } = await openLibrary(t, {
    courses: [{ ...course, progress_percent: 15 }], lessons: new Error('private'),
    fitness: { available: false, plans: [plan] },
  });
  assert.deepEqual(titles(), ['Sample']);
  assert.equal(find('.resume-action').getAttribute('href'), '/member/courses/?view=mine');
  assert.match(find('.library-status').textContent, /does not include Workouts/);
  assert.doesNotMatch(find('#client-section-content').textContent, /private|Strength/);
});

test('a course outage leaves assigned plans usable', async t => {
  const { titles, find } = await openLibrary(t, {
    courses: new Error('private'), fitness: { available: true, plans: [plan] },
  });
  assert.match(find('.library-status').textContent, /Courses could not be loaded/);
  assert.deepEqual(titles(), ['Strength']);
  assert.equal(find('#library-resume').hidden, true);
});

test('only an authenticated, approved member can load the library', async t => {
  const anonymous = await openLibrary(t, { user: null });
  assert.equal(anonymous.calls.length, 0);
  const denied = await openLibrary(t, { allowed: false });
  assert.deepEqual(denied.calls.map(([name]) => name), ['member_paid_access_allowed']);
  assert.equal(denied.find('#client-section-workspace').hidden, true);
  assert.equal(denied.find('#library-browse'), null);
});

test('sign-out discards pending reads and clears rendered content', async t => {
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  const view = await openLibrary(t, { courses: pending });
  view.change('SIGNED_OUT');
  finish([course]);
  await tick();
  assert.equal(view.find('#client-section-content').childElementCount, 0);
  assert.equal(view.find('#client-section-workspace').hidden, true);
  const loaded = await openLibrary(t, { courses: [course] });
  loaded.change('SIGNED_OUT');
  assert.deepEqual(loaded.titles(), []);
});

test('My Program occupies the former Learn slot before and after mounting, and Learn remains in More', t => {
  const dock = fs.readFileSync('member/navigation/member-dock.js', 'utf8');
  const { window } = new JSDOM(fs.readFileSync('member/app/index.html', 'utf8'), {
    url: 'https://academy.example/member/app/', runScripts: 'outside-only',
  });
  t.after(() => window.close());
  const home = window.document;
  const check = () => {
    const links = [...home.querySelectorAll('.rva-home-dock > a')];
    assert.deepEqual(links.map(a => a.textContent), ['Home', 'Community', 'Events', 'My Program', 'AI Advisor']);
    assert.equal(links[3].pathname, '/member/program-library/');
    assert.equal(home.querySelector('#more-links a[href="/member/courses/"]').textContent, 'Learn');
    assert.equal(home.querySelector('#more-links a[href="/member/program-library/"]'), null);
    assert.equal(home.querySelector('[data-panel="more"]').getAttribute('aria-label'), 'More');
  };
  check();
  window.eval(dock);
  check();
  const page = new JSDOM(html, {url: 'https://academy.example/member/program-library/', runScripts: 'outside-only'});
  t.after(() => page.window.close());
  page.window.eval(dock);
  const doc = page.window.document;
  assert.equal(doc.querySelector('nav [aria-current="page"]').textContent, 'My Program');
  assert.equal(doc.querySelector('summary').hasAttribute('data-current'), false);
  assert.equal(doc.querySelector('#library-view').content.querySelector('h1').textContent, 'My Program');
  assert.doesNotMatch(html, /Program Library/);
});

test('Learn and My Courses share a path but only the selected destination is current', t => {
  const page = new JSDOM(fs.readFileSync('member/courses/index.html', 'utf8'), {
    url: 'https://academy.example/member/courses/', runScripts: 'outside-only',
  });
  const {document, history, Event} = page.window;
  t.after(() => page.window.close());
  page.window.eval(fs.readFileSync('member/navigation/member-dock.js', 'utf8'));
  assert.equal(document.querySelector('#section-links [href="/member/program-library/"]').textContent, 'My Program');
  const details = document.querySelector('.rva-dock-more');
  assert.ok(details.querySelector('summary').hasAttribute('data-current'));
  for (const [params, expected] of [['', 'Learn'], ['?view=mine', 'My Courses'],
    ['?view=articles&article=123', 'Learn'], ['?view=library', 'Learn']]) {
    history.replaceState(null, '', '/member/courses/' + params);
    details.open = true;
    details.dispatchEvent(new Event('toggle'));
    assert.deepEqual([...document.querySelectorAll('nav a[aria-current="page"]')].map(a => a.textContent), [expected]);
    details.open = false;
  }
});
