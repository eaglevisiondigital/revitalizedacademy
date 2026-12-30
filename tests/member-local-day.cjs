'use strict';
// Browser clock and synthetic replies only. No host, account or backend access.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { JSDOM } = require('jsdom');
const origin = 'https://member.example.invalid';
const zone = 'America/Los_Angeles';
const proof = process.env.RVA_LOCAL_DAY_PROOF;

test('Local midnight follows the calendar through DST, hidden tabs, date-line travel and page restoration', t => {
  const saved = process.env.TZ;
  t.after(() => { if (saved) process.env.TZ = saved; else delete process.env.TZ; });
  process.env.TZ = 'America/Los_Angeles';
  const { window: w } = new JSDOM('', { runScripts: 'outside-only', pretendToBeVisual: true });
  t.after(() => w.close());
  let now = Date.parse('2026-03-08T07:59:59.750Z'), visibility = 'visible', callback, delay;
  w.Date = class extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  };
  w.setTimeout = (fn, ms) => { callback = fn; delay = ms; return 1; };
  w.clearTimeout = () => { callback = undefined; };
  Object.defineProperty(w.document, 'visibilityState', { get: () => visibility });
  const days = [];
  w.addEventListener('rva:local-day', e => days.push(e.detail.date));
  w.eval(fs.readFileSync('member/navigation/local-day.js', 'utf8'));
  const resume = event => w.dispatchEvent(new w.Event(event));
  assert.equal(delay, 250);
  now += delay;
  callback();
  assert.deepEqual(days, ['2026-03-08']);
  now += 23 * 3600000 - 1;
  callback();
  assert.equal(delay, 1);
  now++;
  callback();
  resume('focus');
  assert.deepEqual(days, ['2026-03-08', '2026-03-09']);
  visibility = 'hidden';
  w.document.dispatchEvent(new w.Event('visibilitychange'));
  assert.equal(callback, undefined);
  now = Date.parse('2026-11-01T07:00:00Z');
  visibility = 'visible';
  w.document.dispatchEvent(new w.Event('visibilitychange'));
  assert.equal(days.at(-1), '2026-11-01');
  now += 24 * 3600000;
  callback();
  assert.equal(days.length, 3);
  resume('pagehide');
  now += 3600000;
  resume('pageshow');
  assert.equal(days.at(-1), '2026-11-02');
  process.env.TZ = 'Pacific/Kiritimati';
  now += 2 * 3600000;
  resume('focus');
  assert.equal(days.at(-1), '2026-11-03');
  assert.equal(w.RVALocalDay.current().zone, 'Pacific/Kiritimati');
});

function fixture() {
  window.calls = [];
  window.RVA_ENV = { supabaseUrl: location.origin, supabaseKey: 'fixture' };
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: 'fixture' } } }), onAuthStateChange() {} },
    from: () => ({
      select() { return this; }, gte() { return this; },
      eq() { return this; }, in() { return this; }, not() { return this; }, order() { return this; },
      limit() { return { data: [] }; }, maybeSingle() { return { data: { contact_id: 'fixture' } }; },
      lte() { return { data: [{ action_date: '2026-12-15', habits_assigned: 1, habits_completed: 1 }] }; },
    }),
    async rpc(name, args) {
      calls.push([name, args]);
      const today = new Intl.DateTimeFormat('sv-SE', { timeZone: args?.p_time_zone }).format(new Date());
      const first = today === '2026-12-15';
      if (name === 'member_paid_access_allowed') return { data: true };
      if (name === 'get_my_bowel_day') return { data: { items: [], count_7: 0, count_30: 0 } };
      if (name === 'get_my_client_dashboard') return { data: { first_name: 'Preview' } };
      if (name === 'get_my_habit_progress') return { data: {
        date: args.p_date, streak: 3, dashboard_level: '3',
        habits: [{ id: 'one', name: 'Morning walk', completed: first, target: 1 }],
      } };
      if (name === 'get_my_health_mission' || name === 'set_my_health_mission_habit') {
        const data = {
          today, current_day: first ? 10 : 11, state: 'active',
          milestones: [10, 20, 30, 40].map((day, index) => ({
            day, status: index === Number(!first) ? 'active' : index === 0 ? 'elapsed' : 'upcoming',
            target: first ? 'Build a steady routine' : 'Keep the routine going',
            habits: ['Drink water', 'Walk outside', 'Stretch', 'Write a reflection'].map((title, id) =>
              ({ id: 'habit-' + id, title, done_today: first, completed_days: first ? 10 : 0, target_days: 10 })),
          })),
        };
        if (name === 'set_my_health_mission_habit') {
          if (!first) return { error: { code: 'PT409' } };
          await new Promise(resolve => { window.release = resolve; });
        }
        return { data };
      }
      if (name === 'get_my_client_nutrition_contact') return { data: 'member' };
      if (name === 'get_my_meal_templates') return { data: [] };
      if (name === 'get_my_client_nutrition') return { data: {
        day: { date: args.p_log_date, totals: first ? { protein_g: 68 } : {}, targets: [], items: [] },
        sources: { foods: [], recipes: [] }, trends: [], plan: null,
      } };
      return { data: null };
    },
  };
  window.supabase = { createClient: () => client };
}

async function walk(browser, route, errors, configureZone) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 }, timezoneId: configureZone ? undefined : zone, locale: 'en-US', isMobile: true, serviceWorkers: 'block',
  });
  if (configureZone) await configureZone(page);
  page.setDefaultTimeout(5000);
  page.on('pageerror', error => errors.push(error.message));
  await page.clock.install({ time: new Date('2026-12-15T23:59:00Z') });
  await page.clock.pauseAt(new Date('2026-12-15T23:59:59Z'));
  await page.addInitScript(fixture);
  await page.route('**/*', async request => {
    const url = new URL(request.request().url());
    if (url.origin !== origin) return request.abort();
    const file = url.pathname.slice(1).replace(/\/$/, '/index.html');
    const progressAsset = route.startsWith('/member/progress/') && /\/(?:bowel-logging|progress\/(?:progress|page))\.js$/.test(file);
    if (file.endsWith('.js') && !progressAsset && !/\/(?:local-day|member-dock|roadmap-copy|health-mission|dashboard-view|client-shell|habits|diary|nutrition|client-meal-photo|personal-foods)\.js$/.test(file)) {
      return request.fulfill({ contentType: 'application/javascript', body: '' });
    }
    return fs.existsSync(file) ? request.fulfill({ path: file }) : request.abort();
  });
  await page.goto(origin + route);
  return page;
}

test('Progress bowel history advances at America/Chicago midnight and ignores UTC midnight', async t => {
  const browser = await chromium.launch({ executablePath: process.env.RVA_CHROMIUM_EXECUTABLE || '/usr/bin/chromium' });
  t.after(() => browser.close());
  const errors = [];
  const page = await walk(browser, '/member/progress/?section=program&action=bowel', errors, async tab => {
    const session = await tab.context().newCDPSession(tab);
    await session.send('Emulation.setTimezoneOverride', { timezoneId: 'America/Chicago' });
  });
  await page.locator('[data-bowel=day]').waitFor();
  assert.equal(await page.evaluate(() => RVALocalDay.current().zone), 'America/Chicago');
  const day = page.locator('[data-bowel=day]');
  const reads = () => page.evaluate(() => calls.filter(([name]) => name === 'get_my_bowel_day').map(([, args]) => args.p_date));
  await page.clock.fastForward(1000); // 00:00 UTC is still 18:00 on December 15 in Chicago.
  assert.equal(await day.inputValue(), '2026-12-15');
  await page.clock.fastForward(6 * 3600000 - 1000);
  assert.deepEqual(await reads(), ['2026-12-15']);
  await page.clock.runFor(1000);
  assert.equal(await day.inputValue(), '2026-12-16');
  assert.deepEqual(await reads(), ['2026-12-15', '2026-12-16']);
  assert.deepEqual(errors, []);
});

test('Mobile Home, Mission, Habits and Nutrition cross midnight together, ignoring UTC midnight and a late save', async t => {
  const browser = await chromium.launch({ executablePath: process.env.RVA_CHROMIUM_EXECUTABLE || '/usr/bin/chromium' });
  t.after(() => browser.close());
  const errors = [];
  for (const [route, feature, selector, before, after] of [
    ['app', 'mission', '#health-mission', /Day 10 of 40.*4 of 4 done today/s, /Day 11 of 40.*0 of 4 done today/s],
    ['habits', 'habits', '#habit-completion-label', /1 of 1 complete/, /0 of 1 complete/],
    ['nutrition', 'diary', '[data-nutrition=date]', /2026-12-15/, /2026-12-16/],
    ['nutrition/summary', 'summary', '.rvan-summary-day', /December 15/, /December 16/],
  ]) {
    const page = await walk(browser, '/member/' + route + '/', errors);
    const item = page.locator(selector);
    const value = () => feature === 'diary' ? item.inputValue() : item.textContent();
    const capture = async state => {
      if (!proof) return;
      if (feature === 'mission') await item.evaluate(el => el.scrollIntoView({ block: 'center' }));
      await page.screenshot({ animations: 'disabled', path: path.join(proof, feature + '-' + state + '.png') });
    };
    assert.deepEqual(errors, []);
    assert.match(await value(), before);
    const reads = await page.evaluate(() => calls.length);
    await page.clock.fastForward(2000);
    assert.equal(await page.evaluate(() => calls.length), reads);
    assert.match(await value(), before);
    await page.clock.fastForward(8 * 3600000 - 2000);
    await capture('before');
    if (feature === 'mission') {
      assert.equal(await page.locator('#journey-progress').textContent(), '100% Complete');
      await page.locator('[data-mission-habit]').first().evaluate(button => button.click());
      const command = await page.evaluate(() => calls.find(([name]) => name === 'set_my_health_mission_habit')[1]);
      assert.equal(command.p_day, '2026-12-15');
      assert.equal(command.p_time_zone, zone);
    }
    await page.clock.runFor(1010);
    if (feature === 'mission') {
      await page.evaluate(() => window.release());
      assert.equal(await page.locator('#journey-progress').textContent(), '0% Complete');
    }
    assert.deepEqual(errors, []);
    assert.match(await value(), after);
    if (feature === 'habits') {
      assert.equal(await page.locator('#habit-history time[datetime="2026-12-15"] + meter').getAttribute('value'), '1');
    }
    if (feature === 'diary' || feature === 'summary') {
      assert.doesNotMatch(await page.locator('body').textContent(), /68 g/);
    }
    const calls = await page.evaluate(() => window.calls);
    const keys = { get_my_habit_progress: 'p_date', get_my_client_nutrition: 'p_log_date', get_my_health_mission: null };
    const daily = calls.filter(([name]) => name in keys);
    assert.ok(daily.length >= 2);
    for (const [name, args] of daily) assert.equal(args.p_time_zone, zone, name);
    assert.equal(daily.at(-1)[1][keys[daily.at(-1)[0]]], '2026-12-16');
    await capture('after');
    if (feature === 'mission') {
      await page.locator('[data-mission-habit]').first().evaluate(button => button.click());
      assert.match(await page.locator('#health-mission-status').textContent(), /day changed/);
      assert.match(await value(), after);
    }
    await page.close();
  }
});

test('Habit dates and all seven weekday labels follow travel across the date line', async t => {
  const browser = await chromium.launch({ executablePath: process.env.RVA_CHROMIUM_EXECUTABLE || '/usr/bin/chromium' });
  t.after(() => browser.close());
  const errors = [];
  let session;
  const page = await walk(browser, '/member/habits/', errors, async tab => {
    session = await tab.context().newCDPSession(tab);
    await session.send('Emulation.setTimezoneOverride', { timezoneId: 'Pacific/Honolulu' });
  });
  const read = async (zone, date, label, weekdays) => {
    await page.locator('#habit-date[datetime="' + date + '"]').waitFor();
    const headings = await page.locator('#habit-history time').evaluateAll(items =>
      items.map(item => [item.dateTime, item.innerText, item.getAttribute('aria-label')]));
    assert.equal(await page.locator('#habit-date').innerText(), label);
    assert.deepEqual(headings.map(row => row[1]), weekdays);
    assert.equal(headings.at(-1)[0], date);
    for (const [day, , description] of headings) {
      assert.equal(description, new Date(day).toLocaleDateString('en-US', {
        weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC',
      }));
    }
    const call = await page.evaluate(() => calls.filter(([name]) => name === 'get_my_habit_progress').at(-1)[1]);
    assert.deepEqual(call, { p_date: date, p_time_zone: zone });
  };
  const west = () => read('Pacific/Honolulu', '2026-12-15', 'Tuesday, December 15',
    ['Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Mon', 'Tue']);
  await west();
  const travel = async timezoneId => {
    await session.send('Emulation.setTimezoneOverride', { timezoneId });
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  };
  await travel('Pacific/Kiritimati');
  await read('Pacific/Kiritimati', '2026-12-16', 'Wednesday, December 16',
    ['Thu', 'Fri', 'Sat', 'Sun', 'Mon', 'Tue', 'Wed']);
  await travel('Pacific/Honolulu');
  await west();
  assert.deepEqual(errors, []);
});

test('A meal draft and explicitly selected history stay on their original date', async t => {
  const browser = await chromium.launch({ executablePath: process.env.RVA_CHROMIUM_EXECUTABLE || '/usr/bin/chromium' });
  t.after(() => browser.close());
  const errors = [];
  const page = await walk(browser, '/member/nutrition/', errors);
  await page.locator('[data-nutrition=search]').evaluate(input => {
    input.value = 'Almonds';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.clock.fastForward(9 * 3600000);
  assert.equal(await page.locator('[data-nutrition=date]').inputValue(), '2026-12-15');
  assert.equal(await page.locator('[data-nutrition=search]').inputValue(), 'Almonds');
  assert.match(await page.locator('[data-nutrition=diary-status]').textContent(), /Choose Today/);
  await page.locator('[data-nutrition=today]').evaluate(button => button.click());
  assert.equal(await page.locator('[data-nutrition=date]').inputValue(), '2026-12-16');
  await page.close();
  const history = await walk(browser, '/member/nutrition/summary/?date=2026-12-01', errors);
  await history.clock.fastForward(9 * 3600000);
  assert.equal(await history.locator('.rvan-summary-day time').getAttribute('datetime'), '2026-12-01');
  assert.equal(await history.evaluate(() => calls.filter(([name]) => name === 'get_my_client_nutrition').length), 1);
  assert.deepEqual(errors, []);
});

test('Progress refreshes the rolling window, retains the selected tab and stops after access ends', async t => {
  const { window: w } = new JSDOM('<main></main>', { runScripts: 'outside-only' });
  t.after(() => w.close());
  const root = w.document.querySelector('main');
  const days = [];
  let authorized = true;
  let now = new Date(2026, 11, 15, 23, 59);
  w.Date = class extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
  };
  const client = {
    async rpc(name, args) {
      if (name === 'get_my_client_progress' || name === 'get_my_client_workout_progress') {
        days.push([name, args.p_end_date, args.p_time_zone]);
      }
      return { data: null };
    },
    from() {
      return {
        select() { return this; }, eq() { return this; }, in() { return this; },
        not() { return this; }, order() { return this; }, limit() { return { data: [] }; },
      };
    },
  };
  w.eval(fs.readFileSync('member/progress/progress.js', 'utf8'));
  w.RVAClientProgress.mount({ root, client, contactId: 'preview', isCurrent: () => authorized });
  await new Promise(resolve => setImmediate(resolve));
  root.querySelectorAll('[role=tab]')[1].click();
  now = new Date(2026, 11, 16);
  w.dispatchEvent(new w.CustomEvent('rva:local-day'));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(root.querySelector('[role=tab][aria-selected=true]').textContent, 'Metrics');
  authorized = false;
  w.dispatchEvent(new w.CustomEvent('rva:local-day'));
  assert.deepEqual(days, ['2026-12-15', '2026-12-16'].flatMap(day =>
    ['get_my_client_progress', 'get_my_client_workout_progress'].map(name =>
      [name, day, w.Intl.DateTimeFormat().resolvedOptions().timeZone])));
});
