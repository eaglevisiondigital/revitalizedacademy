// Browser-only regression. All assets and simulated owner responses stay local.
// Set RVA_HABIT_PROOF to capture the two layouts.
'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { existsSync, mkdirSync, readFileSync } = require('node:fs');
const { join, resolve } = require('node:path');
const { chromium } = require('playwright');
const { installBetaFixture } = require('./helpers/beta-core-fixture.cjs');

const origin = 'https://habit-plans.invalid';
const site = resolve(__dirname, '..');
const output = process.env.RVA_HABIT_PROOF;
const habits = [
  ['Drink water', 8, 'cups'], ['Eat a balanced breakfast', 1, 'meal'],
  ['Go for a walk', 20, 'minutes'], ['Keep a sleep journal', 1, 'entry'],
  ['Make time for stretching', 5, 'minutes'], ['Pack a snack', 1, 'snack'],
  ['Plan meals for the week', 1, 'plan', 'weekly'], ['Practice deep breathing', 2, 'minutes'],
  ['Prepare a glass of water before bed', 1, 'glass'], ['Read a book', 10, 'pages'],
  ['Record a reflection', 1, 'entry'], ['Set a movement reminder', 1, 'reminder'],
  ['Spend time outdoors', 15, 'minutes'], ['Take a screen break', 2, 'breaks'],
  ['Try a new recipe', 1, 'meal', 'weekly']
].map(([title, target_per_period, unit, frequency = 'daily'], i) => ({
  id: 'habit-' + i, title, frequency, target_per_period, unit, instructions: 'Log your progress in Habit Tracker.'
}));
const plans = [
  ['monthly', 'Foundations Monthly'], ['family', 'Family Wellness'], ['intensive', 'Total Wellness Intensive'],
  ['cohort', 'Vitality Accelerator Cohort'], ['whole', 'Holistic Foundations', 'program']
].map(([code, name, scope = 'plan']) => ({ scope, code, name, habit_ids: code === 'monthly' ? [] : ['habit-3', 'habit-4'] }));

async function openLibrary(page) {
  const html = readFileSync(join(site, 'portal/index.html'), 'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/portal/') return route.fulfill({ contentType: 'text/html', body: html });
    if (/^\/(portal|css|assets)\/[\w./-]+\.(css|png|svg|webp|woff2)$/.test(url.pathname) && existsSync(join(site, url.pathname))) {
      return route.fulfill({ path: join(site, url.pathname) });
    }
    return route.abort();
  });
  await page.goto(origin + '/portal/#content-library');
  await page.addScriptTag({ content: 'window.fixture = (' + installBetaFixture.toString() + ')(window)' });
  await page.evaluate(({ habits, plans }) => {
    document.querySelector('#auth-view').classList.add('hidden');
    document.querySelector('#portal-view').classList.remove('hidden');
    const { state } = window.fixture;
    const staff = { userId: 'staff-a' };
    window.RA_PORTAL.captureStaffSession = () => staff;
    window.RA_PORTAL.isStaffSessionCurrent = value => value === staff;
    for (const key of ['crm.view', 'coaching.manage', 'coaching.view', 'programs.manage']) state.rights.add(key);
    state.tables.standard_habits = habits;
    state.overrides.habit_assignment_targets = { data: [] };
    state.overrides.habit_plan_matrix = () => ({ data: structuredClone(plans) });
    state.overrides.assign_habit_templates = args => {
      plans.find(plan => plan.code === args.p_target).habit_ids = args.p_template_ids;
      return { data: 0 };
    };
    state.overrides.save_habit_plan = args => {
      plans.find(plan => plan.code === args.p_target).habit_ids = args.p_habit_ids;
      return { data: 0 };
    };
  }, { habits, plans });
  for (const file of ['portal-shell.js', 'portal-programs.js']) {
    await page.addScriptTag({ path: join(site, 'portal', file) });
  }
  await page.locator('[data-program-content="habits"]').click();
  await page.evaluate(() => document.fonts.ready);
}

test('owner selects four habits for an empty plan, edits defaults and rechecks the saved column', async t => {
  const browser = await chromium.launch({ executablePath: process.env.RVA_CHROMIUM_EXECUTABLE });
  t.after(() => browser.close());
  if (output) mkdirSync(output, { recursive: true });
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : 1000 } });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const capture = async (state, selector) => {
      const fits = await page.locator(selector).evaluate(element =>
        document.documentElement.scrollWidth <= innerWidth + 1 && element.scrollWidth <= element.clientWidth + 1);
      assert.ok(fits, state + ' must fit at ' + width);
      if (output) await page.screenshot({ path: join(output, state + '-' + width + '.png'), animations: 'disabled' });
    };
    const calls = name => page.evaluate(name => window.fixture.state.calls.filter(c => c.name === name).map(c => c.args), name);
    await openLibrary(page);
    const boxes = page.locator('.program-content-row .habit-select');
    assert.equal(await boxes.count(), habits.length);
    assert.equal(await page.getByRole('checkbox', { name: /Drink water/ }).count(), 1);
    const assign = page.locator('#habit-select-assign');
    assert.ok(await assign.isDisabled());
    await boxes.first().press('Space');
    for (let i = 1; i < 4; i++) await boxes.nth(i).check();
    const batch = habits.slice(0, 4).map(row => row.id);
    await boxes.first().evaluate(input => window.scrollBy(0, input.getBoundingClientRect().top - 260));
    await capture('selected', '#program-content-list');
    await assign.click();
    await page.locator('#habit-assign-scope').selectOption('plan');
    await page.locator('#habit-assign-target').selectOption('monthly');
    await capture('assign', '#habit-assign');
    await page.locator('#habit-assign-submit').click();
    await page.locator('#habit-assign-status').filter({ hasText: /saved|assigned|added/i }).waitFor();
    assert.deepEqual(await calls('assign_habit_templates'), [
      { p_scope: 'plan', p_target: 'monthly', p_expected: [], p_template_ids: batch, p_defaults: true }
    ]);
    await capture('assigned', '#habit-assign');
    await page.keyboard.press('Escape');
    await page.locator('#habit-assign').waitFor({ state: 'hidden' });

    const open = page.locator('#habit-matrix-open');
    const matrix = page.locator('#habit-matrix');
    const sync = matrix.locator('button.habit-sync[data-plan="monthly"]');
    const cell = matrix.locator('[data-plan="monthly"][data-habit="habit-4"]');
    await open.click();
    await cell.waitFor();
    assert.equal(await matrix.locator('input[data-habit]').count(), habits.length * plans.length);
    assert.equal(await matrix.locator('input[data-plan="monthly"]:checked').count(), 4);
    assert.equal(await matrix.locator('input[data-plan="program:whole"]:checked').count(), 2);
    assert.equal(await matrix.getByRole('checkbox', { name: /(?=.*Foundations Monthly)(?=.*Make time for stretching)/ }).count(), 1);
    await cell.press('Space');
    assert.ok(await cell.isChecked());
    await capture('edited', '#habit-matrix');
    await sync.click();
    const next = [...batch, 'habit-4'];
    const save = { p_scope: 'plan', p_target: 'monthly', p_expected: batch, p_habit_ids: next };
    assert.deepEqual(await calls('save_habit_plan'), [save]);
    await page.locator('#habit-matrix-status').filter({ hasText: /saved/i }).waitFor();
    await capture('saved', '#habit-matrix');
    await sync.click();
    assert.deepEqual(await calls('save_habit_plan'), [save, { ...save, p_expected: next }]);
    await page.keyboard.press('Escape');
    await matrix.waitFor({ state: 'hidden' });
    assert.ok(await open.evaluate(button => document.activeElement === button), 'focus returns to opener');
    await open.press('Enter');
    await cell.waitFor();
    assert.ok(await cell.isChecked());
    // A sticky first column must still leave the final column reachable on narrow screens.
    const last = matrix.locator('[data-plan="program:whole"][data-habit="habit-14"]');
    await last.check();
    await last.uncheck();
    assert.equal((await calls('save_habit_plan')).length, 2, 'unsaved toggles do not change defaults');
    await page.locator('#habit-matrix-close').click();
    await matrix.waitFor({ state: 'hidden' });
    if (width === 390) {
      // A tall sticky header must not hide the entire checkbox grid.
      await page.setViewportSize({ width: 320, height: 600 });
      await page.evaluate(() => {
        const overrides = window.fixture.state.overrides;
        const snapshot = overrides.habit_plan_matrix();
        snapshot.data[2].name = 'Total Wellness Family 12-Month Intensive with Family Support, Coaching and Weekly Small Group Classes Dedicated to Fitness, Nutrition, Sleep, and Recovery';
        overrides.habit_plan_matrix = snapshot;
      });
      await open.click();
      await cell.uncheck();
      await cell.check();
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
});
