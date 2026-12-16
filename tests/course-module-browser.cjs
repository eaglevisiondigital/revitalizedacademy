'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { existsSync, readFileSync, mkdirSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const { chromium } = require(process.env.RVA_PLAYWRIGHT_PATH || 'playwright');
const { installBetaFixture } = require('./helpers/beta-core-fixture.cjs');

const origin = 'https://founder-f7.test';
const shots = process.env.RVA_MODULE_SHOTS;
const read = file => readFileSync(file, 'utf8');
const documentHtml = read('portal/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
const types = { css: 'text/css', png: 'image/png', woff2: 'font/woff2' };

function setupSession() {
  const { client, state } = window.fixture;
  state.tables.learning_courses = [{ id: 'course-a', title: 'Daily routines', status: 'published' }];
  state.tables.learning_modules = [{ id: 'first', course_id: 'course-a', title: 'A steady start',
    description: 'Choose a daily habit.', module_order: 2, active: true }];
  state.tables.learning_lessons = [];
  // The shared fixture treats .order() as a no-op. Honor the builder’s ORDER BY
  // when reopening, so a saved position is independent of insertion order.
  const from = client.from;
  client.from = table => {
    const query = from(table);
    if (table === 'learning_modules') query.order = column => {
      state.tables[table].sort((a, b) => a[column] - b[column]);
      return query;
    };
    return query;
  };
  const session = { userId: 'staff-a' };
  client.auth.getSession = async () => ({ data: { session: { user: { id: 'staff-a' }, access_token: 'fixture' } } });
  Object.assign(window.RA_PORTAL, {
    captureStaffSession: () => session,
    isStaffSessionCurrent: s => s === session,
    createAuthenticatedTaskGuard: () => ({ begin: () => ({ session }), current: task => task.session === session, cancel() {} })
  });
  document.querySelector('#auth-view').classList.add('hidden');
  document.querySelector('#portal-view').classList.remove('hidden');
  document.querySelector('#staff-name').textContent = 'Alex Testgarden';
  document.querySelector('#staff-role').textContent = 'Owner';
}

async function preview(page, before) {
  const source = file => before ? execFileSync('git', ['show', '48d0a0d:' + file], { encoding: 'utf8' }) : read(file);
  const articles = ['billing', 'clients', 'content', 'operations']
    .flatMap(name => JSON.parse(source('portal/help-seeds/' + name + '.json')))
    .map(article => ({ ...article, lastUpdated: '2026-12-14T00:00:00Z' }));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/portal/') return route.fulfill({ contentType: 'text/html', body: documentHtml });
    if (url.pathname === '/api/staff-help' && route.request().method() === 'GET') {
      return route.fulfill({ json: { articles, canEdit: false } });
    }
    const path = url.pathname.slice(1);
    if (!/^(portal|css|assets)\/[\w./-]+\.(css|png|woff2)$/.test(path) || !existsSync(path)) return route.abort();
    return route.fulfill({ contentType: types[path.split('.').pop()], path });
  });
  await page.goto(origin + '/portal/#help');
  await page.addScriptTag({ content: 'window.fixture = (' + installBetaFixture + ')(window)' });
  await page.evaluate(setupSession);
  for (const name of ['programs', 'staff-help', 'shell']) {
    await page.addScriptTag({ content: source('portal/portal-' + name + '.js') });
  }
}

test('Help to Course Builder, draft lesson selection and module persistence', async t => {
  const browser = await chromium.launch({ executablePath: process.env.RVA_CHROMIUM_EXECUTABLE });
  t.after(() => browser.close());
  if (shots) mkdirSync(shots, { recursive: true });
  for (const before of [true, false]) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await preview(page, before);
    const find = selector => page.locator(selector);
    async function capture(name, selector) {
      for (const width of [390, 1440]) {
        await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
        await page.evaluate(() => document.fonts.ready);
        await find(selector).evaluate(el => {
          el.scrollIntoView({ block: 'start', behavior: 'instant' });
          el.scrollTop = 0;
        });
        assert.ok(await find(selector).evaluate(el => el.scrollWidth <= el.clientWidth + 1), name + width);
        if (shots) await page.screenshot({ path: shots + '/' + name + '-' + width + '.png' });
      }
      await page.setViewportSize({ width: 390, height: 844 });
    }
    const search = find('#staff-help-search');
    await search.fill('How do I edit a module?');
    await search.press('Enter');
    const link = find('a[href="#help/edit-a-course-module"]');
    if (before) {
      assert.equal(await link.count(), 0);
      await capture('help-before', '#staff-help-panel');
      await page.close();
      continue;
    }
    await link.click();
    await find('.staff-help-article').waitFor();
    await capture('help-after', '#staff-help-panel');
    await page.getByRole('button', { name: 'Open Courses' }).click();
    const build = find('#program-content-list').getByRole('button', { name: 'Build Course' });
    await build.click();
    await find('#course-builder-module-title').fill('Evening routine');
    await find('#course-builder-module-description').fill('Plan tomorrow.');
    await find('#course-builder-add-module').click();
    const edit = page.getByRole('button', { name: 'Edit module: Evening routine' });
    await edit.waitFor();
    const target = find('#course-builder-lesson-module');
    const [moduleId] = await target.selectOption({ label: '3. Evening routine' });
    await find('#course-builder-lesson-title').fill('Small steps');
    await find('#course-builder-add-lesson').click();
    await find('.course-builder-lesson').waitFor();
    const beforeLessons = await page.evaluate(() => fixture.state.tables.learning_lessons);
    assert.equal(beforeLessons[0].module_id, moduleId);
    await target.selectOption({ label: '2. A steady start' });
    await capture('builder-before', '.course-builder-dialog');
    await edit.click();
    const form = find('#course-module-editor');
    assert.equal(await form.locator('[name=moduleTitle]').inputValue(), 'Evening routine');
    await form.locator('[name=moduleTitle]').fill('Morning routine');
    await form.locator('[name=moduleDescription]').fill('Set a goal before breakfast.');
    await form.locator('[name=moduleOrder]').fill('1');
    await form.getByRole('button', { name: 'Save module' }).click();
    await form.getByText(/Module saved/).waitFor();
    assert.equal(await target.inputValue(), 'first');
    await capture('saved', '.course-builder-dialog');
    await find('.course-builder-close').click();
    await build.click();
    await page.getByRole('button', { name: 'Edit module: Morning routine' }).waitFor();
    const changed = find('.course-builder-module').first();
    assert.equal(await changed.locator('.course-builder-module-head strong').innerText(), '1. Morning routine');
    assert.match(await changed.innerText(), /Set a goal before breakfast\./);
    assert.match(await changed.innerText(), /Small steps/);
    assert.deepEqual(await page.evaluate(() => fixture.state.tables.learning_lessons), beforeLessons);
    assert.equal(await page.evaluate(() => fixture.state.calls.filter(c => c.op === 'update').length), 1);
    await capture('builder-after', '.course-builder-dialog');
    assert.deepEqual(errors, []);
    await page.close();
  }
});
