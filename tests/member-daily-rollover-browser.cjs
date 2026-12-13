'use strict';
// Replay the release overlay with Chromium, the pinned Supabase JS client,
// a synthetic session and the actual PostgreSQL functions. No outbound HTTP.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { chromium } = require('playwright');
const { prepare } = require('../scripts/prepare-member-daily-rollover.cjs');
const { withFixture, login, at, id } = require('./member-daily-rollover-db.cjs');

const [source, sdk, evidence] = process.argv.slice(2);
if (!source || !sdk || !evidence) throw Error('Expected locked static directory, Supabase JS 2.57.4 UMD file and evidence directory');
const origin = 'http://127.0.0.1:3098';
const user = { id: id(1), role: 'authenticated', email: 'test@example.invalid' };
const rpc = {
  record_my_member_day: ['p_time_zone'],
  get_my_client_dashboard: ['p_date'],
  get_my_health_mission: [],
  set_my_health_mission_habit_for_day: ['p_habit_id','p_completed','p_expected_day'],
  sync_my_habit_checkin: ['p_idempotency_key','p_habit_id','p_checkin_date','p_value'],
};
const unrelated = {
  get_my_member_profile_photo: null, get_my_member_intake_age: null,
  member_intake_state: {}, my_app_dashboard_summary: {},
};
const assets = new Set(['/member/app/','/member/habits/','/js/environment.js',
  '/member/navigation/member-dock.js','/member/navigation/member-dock.css','/member/profile-photo/profile-photo.js',
  '/assets/images/revitalized-logo-dark-approved-v69.png','/assets/images/revitalized-icon-approved.png',
  '/member/habits/habits.css','/member/habits/habits.js',
  ...['client-home.css','health-mission.css','member-profile-age.css','member-intake.css','home-profile-photo.js',
    'member-intake.js','health-mission.js','dashboard-view.js','client-shell.js'].map(s => '/member/app/' + s)]);

async function preview(db, overlay, browser) {
  const errors = [];
  const log = [];
  let delay = false;
  const waiting = Promise.withResolvers();
  const resume = Promise.withResolvers();
  const delivered = Promise.withResolvers();
  const context = await browser.newContext({
    viewport: { width: 390, height: 1100 }, timezoneId: 'America/Chicago', locale: 'en-US', serviceWorkers: 'block',
  });
  await context.addInitScript(user => {
    localStorage.setItem('rva:profile-photo:skipped:' + user.id, '1');
    localStorage.setItem('sb-127-auth-token', JSON.stringify({
      access_token: 'synthetic-test-only', refresh_token: 'unused', expires_at: 2147483647, user,
    }));
  }, user);
  await context.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const key = url.pathname.split('/').pop();
    const json = value => route.fulfill({ contentType: 'application/json', body: JSON.stringify(value) });
    try {
      if (url.href === 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4/dist/umd/supabase.min.js') {
        return route.fulfill({ path: sdk, contentType: 'application/javascript' });
      }
      assert.equal(url.origin, origin);
      if (url.pathname === '/runtime-config.js') {
        const config = { environment: 'local', appOrigin: origin, paymentMode: 'synthetic',
          supabaseUrl: origin, supabaseKey: 'sb_publishable_fixture' };
        return route.fulfill({ contentType: 'application/javascript', body: 'window.RVA_PUBLIC_CONFIG=' + JSON.stringify(config) });
      }
      if (assets.has(url.pathname)) {
        const name = url.pathname + (url.pathname.endsWith('/') ? 'index.html' : '');
        const file = path.join(overlay, name);
        return route.fulfill({ path: fs.existsSync(file) ? file : path.join(source, name) });
      }
      assert.equal(request.headers().authorization, 'Bearer synthetic-test-only');
      if (url.pathname === '/auth/v1/user') return json(user);
      if (url.pathname === '/rest/v1/my_daily_plan_history_30d') {
        const history = await db.query(`SELECT checkin_date::text action_date, 1 habits_assigned,
          count(*)::int habits_completed FROM public.habit_checkins WHERE value >= 1 GROUP BY checkin_date`);
        return json(history.rows);
      }
      assert.equal(url.pathname, '/rest/v1/rpc/' + key);
      if (Object.hasOwn(unrelated,key)) return json(unrelated[key]);
      if (key === 'member_paid_access_allowed') {
        return json((await db.query('SELECT private.client_surface_contact() IS NOT NULL AS paid')).rows[0].paid);
      }
      assert(Object.hasOwn(rpc,key), key);
      const args = request.postDataJSON();
      const values = rpc[key].map(name => args[name]);
      const placeholders = values.map((_, i) => '$' + (i + 1)).join(',');
      const result = await db.query('SELECT to_jsonb(public.' + key + '(' + placeholders + ')) AS data', values);
      const data = result.rows[0].data;
      log.push([key, data?.date || data?.today || data?.checkin_date || data, data?.streak ?? null]);
      if (delay && key === 'get_my_health_mission') {
        delay = false;
        waiting.resolve();
        await resume.promise;
        await json(data);
        delivered.resolve();
        return;
      }
      return json(data);
    } catch (error) {
      errors.push(String(error) + ' at ' + url.pathname);
      await route.abort();
    }
  });
  async function pageFor(route) {
    const page = await context.newPage();
    page.setDefaultTimeout(7000);
    page.on('pageerror', error => errors.push(error.message));
    await page.clock.install({ time: new Date('2026-12-10T05:59:50Z') });
    await page.clock.pauseAt(new Date('2026-12-10T05:59:55Z'));
    await page.goto(origin + route);
    return page;
  }
  await db.query("UPDATE private.health_missions SET starts_on='2026-12-09'; UPDATE public.client_habits SET starts_on='2026-12-09'");
  await login(db);
  await at(db, '2026-12-10T05:59:55Z');
  const home = await pageFor('/member/app/');
  const pages = [home];
  const snapshots = [];
  const capture = async (name, day, streak, checks, days) => {
    await home.locator('.health-mission-position strong').getByText('Day ' + day + ' of 40', {exact:true}).waitFor();
    await home.locator('#streak-value').getByText(String(streak), {exact:true}).waitFor();
    const row = home.locator('[data-mission-habit]').first();
    const pressed = await home.locator('[data-mission-habit][aria-pressed=true]').count();
    assert.equal(pressed, checks);
    assert.match(await row.innerText(), new RegExp(days + ' of 10 days'));
    snapshots.push({ name, streak: await home.locator('#streak-value').textContent(),
      mission: await home.locator('.health-mission-position strong').innerText(), checked: pressed,
      firstHabit: await row.innerText(), journey: await home.locator('#journey-progress').innerText() });
    await home.screenshot({ path: path.join(evidence, name + '.png'), fullPage: true });
  };
  try {
    await home.locator('[data-mission-habit]').first().click();
    await home.locator('[data-mission-habit][aria-pressed=true]').waitFor();
    const habits = await pageFor('/member/habits/');
    pages.push(habits);
    await habits.getByRole('button', { name: 'Check in for TEST Daily walk' }).click();
    await habits.locator('#habit-list .habit-done').waitFor();
    await home.reload();
    await capture('01-evening', 1, 1, 1, 1);
    assert.equal(snapshots.at(-1).journey, '100% Complete');
    // Hold a checked snapshot until after the new day's empty one arrives.
    delay = true;
    await home.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await Promise.race([waiting.promise, new Promise((_, fail) => {
      setTimeout(() => fail(Error('Expected a new mission read')), 7000).unref();
    })]);
    await at(db, '2026-12-10T06:00:01Z');
    for (const page of pages) await page.clock.fastForward(6000);
    await capture('02-midnight', 2, 0, 0, 1);
    resume.resolve();
    await delivered.promise;
    await home.clock.runFor(50);
    assert.equal(await home.locator('[data-mission-habit][aria-pressed=true]').count(), 0);
    assert.equal(await home.locator('.health-mission-position strong').innerText(), 'Day 2 of 40');
    assert.equal(snapshots.at(-1).journey, '0% Complete');
    await habits.locator('#habit-date[datetime="2026-12-10"]').waitFor();
    await habits.getByRole('button', { name: 'Check in for TEST Daily walk' }).waitFor();
    assert.equal(await habits.locator('#habit-history li').filter({has:habits.locator('[datetime="2026-12-09"]')})
      .locator('.habit-count').innerText(), '1/1');
    await habits.screenshot({ path: path.join(evidence, 'habits.png'), fullPage: true });
    // A real keyboard action on the open page, before any new completion.
    await home.keyboard.press('Tab');
    await capture('03-next-use', 2, 2, 0, 1);
    await home.reload();
    await capture('04-reload', 2, 2, 0, 1);
    await at(db, '2026-12-11T06:00:01Z');
    await home.clock.fastForward(86400000);
    await capture('05-missed', 3, 0, 0, 1);
    await at(db, '2026-12-12T06:00:01Z');
    await home.clock.fastForward(86400000);
    await home.reload();
    await capture('06-return', 4, 1, 0, 1);
    await context.close();
    await db.query('RESET ROLE');
    const days = (await db.query('SELECT local_day::text FROM private.member_usage_days ORDER BY 1')).rows.map(r => r.local_day);
    assert.deepEqual(days, ['2026-12-09','2026-12-10','2026-12-12']);
    const mission = (await db.query('SELECT checkin_date::text, completed FROM private.health_mission_checkins')).rows;
    const habitsSaved = (await db.query('SELECT checkin_date::text, value::int FROM public.habit_checkins')).rows;
    assert.deepEqual(mission, [{ checkin_date: days[0], completed: true }]);
    assert.deepEqual(habitsSaved, [{ checkin_date: days[0], value: 1 }]);
    assert.deepEqual(errors, []);
    return { snapshots, days, mission, habitsSaved, delayedSnapshotIgnored: true, log, errors };
  } catch (error) {
    console.error(errors, log, snapshots);
    for (const p of pages) if (!p.isClosed()) console.error(await p.locator('body').innerText());
    throw error;
  }
}

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'rva-preview-'));
  const overlay = path.join(dir,'overlay');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium' });
  try {
    fs.mkdirSync(evidence, { recursive: true });
    const hashes = prepare(source, overlay);
    const results = await withFixture(db => preview(db, overlay, browser));
    const report = JSON.stringify({ browser: browser.version(), hashes, ...results }, null, 2);
    fs.writeFileSync(path.join(evidence,'readbacks.json'), report + '\n');
    console.log(report);
  } finally {
    await browser.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
