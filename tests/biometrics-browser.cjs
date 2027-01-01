'use strict';
// Fresh Chromium contexts, intercepted local assets and synthetic member data only.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { existsSync, mkdirSync } = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const origin = 'https://member.example.invalid';
const proof = process.env.RVA_BIOMETRICS_PROOF;

function memberFixture() {
  const contact = 'synthetic-contact';
  const user = { id: 'synthetic-member' };
  const date = days => new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
  const at = days => date(days) + 'T14:00:00Z';
  const measurement = (metric_key, value_numeric, unit, days = 1) => ({
    contact_id: contact, metric_key, value_numeric, unit, origin: 'manual', recorded_at: at(days),
  });
  const readings = [
    measurement('energy', 6, '1-10'), measurement('cognitive_clarity', 8, '1-10'),
    measurement('stress', 3, '1-10'), measurement('sleep_hours', 7.5, 'hours'),
    measurement('mood', 7, '1-10'), measurement('body_fat', 22, '%'),
  ];
  const scores = [82, 78, 74, 71].map((score, i) => ({
    id: String(i), contact_id: contact, score_type: 'revitalized_health_score', score,
    calculated_at: at(7 * i),
  }));
  let vitals = { systolic: 120, diastolic: 80, resting_pulse: 67 };
  window.calls = [];
  window.RVA_ENV = { supabaseUrl: location.origin, supabaseKey: 'fixture' };
  window.supabase = { createClient: () => ({
    auth: { getUser: async () => ({ data: { user } }), onAuthStateChange() {} },
    from(table) {
      const filters = {};
      const rows = () => {
        if (table === 'my_notifications') return [];
        if (table === 'progress_metric_catalog') {
          if (!filters.active || !filters.member_trackable) throw Error('Missing active catalog scope');
          return [
            {metric_key:'weight',value_type:'number',minimum_value:1,maximum_value:1000,unit:'lb'},
            {metric_key:'energy',value_type:'number',minimum_value:1,maximum_value:10,unit:'1-10'}
          ];
        }
        if (filters.contact_id !== contact) throw Error('Missing contact filter on ' + table);
        if (table === 'wellness_score_snapshots') {
          if (filters.score_type !== scores[0].score_type) throw Error('Missing score type');
          return scores;
        }
        if (['my_health_metric_latest', 'my_recent_progress', 'my_health_metric_timeline'].includes(table)) {
          return readings.filter(row => !filters.metric_key || [filters.metric_key].flat().includes(row.metric_key));
        }
        return [];
      };
      return {
        select() { return this; }, order() { return this; }, not() { return this; },
        eq(key, value) { filters[key] = value; return this; },
        in(key, values) { filters[key] = values; return this; },
        maybeSingle() {
          return { data: table === 'my_member_dashboard' && filters.user_id === user.id ? { contact_id: contact } : null };
        },
        range(first, last) { return { data: rows().slice(first, last + 1) }; },
        limit(count) { return { data: rows().slice(0, count) }; },
        then(resolve) { resolve({ data: rows() }); },
      };
    },
    async rpc(name, args) {
      window.calls.push([name, args]);
      if (name === 'member_paid_access_allowed') return { data: true };
      if (name === 'get_my_client_dashboard') return { data: { first_name: 'Jordan', health_score: 82 } };
      if (name === 'member_health_questions' && args.op === 'summary') {
        return { data: { starting_score: 66, score_source: 'roadmap', roadmap_state: 'completed', items: {} } };
      }
      if (name === 'get_my_health_metric_configuration') return { error: { code: 'PGRST202' } };
      if (name === 'get_my_progress_measurement_fields') return { data: [measurement('waist', 31, 'in')] };
      if (name === 'get_my_intake_body_measurements') return { data: { height_cm: 172 } };
      if (name === 'get_my_biometrics_vitals') return {data: vitals};
      if (name === 'save_my_member_intake_vitals') {
        if (!args.p_submission_id || !args.p_systolic || !args.p_diastolic) throw Error('Invalid submission');
        vitals = { ...vitals, systolic:args.p_systolic, diastolic:args.p_diastolic };
        return { data:true };
      }
      if (name === 'get_my_client_nutrition_contact') return {data:contact};
      if (name === 'get_my_client_nutrition') return {data:{day:{date:args.p_log_date,
        items:[{meal_slot:'breakfast'},{meal_slot:'lunch'}],targets:[{nutrient_key:'water_g',unit:'g',target:2000}],totals:{water_g:800}}}};
      if (name === 'get_my_member_intake_age') return { data: 40 };
      if (name === 'get_my_client_workout_progress') return { data: 5 };
      if (name === 'get_my_weekly_progress_checkin') return { data: {
        version: 'rva-weekly-v2', status: 'submitted', period_start: date(4), period_end: date(-2),
        history: [7, 6, 8].map((value, i) => ({ period_start: date(4 + 7 * i), value })),
      } };
      if (name === 'get_my_client_progress') return { data: {
        start_date: date(args.p_days - 1), end_date: date(0),
        weight: [163, 162, 161, 161.5, 160].map((value, i) => ({ date: date(28 - 7 * i), value, unit: 'lb' }))
          .filter(row => row.date >= date(args.p_days - 1)),
        habits: [{ date: date(1), completed: 2, total: 2 }, { date: date(0), completed: 1, total: 2 }],
        nutrition: { planned: 10, completed: 8, logged_entries: 8 },
      } };
      if (name === 'record_my_progress') {
        readings.unshift(measurement(args.p_metric_key, args.p_value_numeric, '1-10', 0));
        return { data: 'synthetic-receipt' };
      }
      if (name === 'get_my_detox_markers') return { data: { date: args.p_date, items: [], counts: [] } };
      return { data: null };
    },
  }) };
}

async function localAssets(route) {
  const url = new URL(route.request().url());
  if (url.origin !== origin) return route.abort();
  const file = url.pathname.slice(1).replace(/\/$/, '/index.html');
  if (file.endsWith('.js') && !/^member\/(navigation|progress|detox)\//.test(file) &&
      !['member/app/client-shell.js', 'member/app/dashboard-view.js', 'member/app/member-intake.js', 'member/nutrition/nutrition.js', 'member/nutrition/bowel-logging.js'].includes(file)) {
    return route.fulfill({ contentType: 'application/javascript', body: '' });
  }
  return existsSync(file) ? route.fulfill({ path: file }) : route.abort();
}

for (const [screen, width, height] of [['mobile', 390, 844], ['desktop', 1366, 900]]) {
  test(screen + ' opens Biometrics from Today, refreshes a measurement and keeps My Program focused on adherence', async t => {
    const browser = await chromium.launch({ executablePath: process.env.RVA_CHROMIUM_EXECUTABLE || '/usr/bin/chromium' });
    t.after(() => browser.close());
    const page = await browser.newPage({
      viewport: { width, height }, isMobile: screen === 'mobile', timezoneId: 'America/Chicago',
      locale: 'en-US', serviceWorkers: 'block',
    });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(6000);
    await page.clock.setFixedTime(new Date('2027-01-01T19:00:00Z'));
    await page.addInitScript(memberFixture);
    await page.route('**/*', localAssets);
    async function capture(state) {
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), state + ' fits viewport');
      if (!proof) return;
      mkdirSync(proof, { recursive: true });
      await page.screenshot({ animations: 'disabled', path: path.join(proof, screen + '-' + state + '.png') });
    }

    await page.goto(origin + '/member/app/');
    const link = page.locator('.shell-dock').getByRole('link', { name: 'Biometrics', exact: true });
    await link.waitFor();
    assert.equal(await link.getAttribute('href'), '/member/progress/');
    await capture('dashboard');
    await link.click();
    await page.locator('.rva-bio-score').waitFor();
    assert.equal(await page.locator('h1').innerText(), 'Biometrics');
    assert.deepEqual(await page.getByRole('tab').allTextContents(), ['Overview', 'Metrics', 'Photos', 'Bowel log']);
    const score = await page.locator('.rva-bio-score').innerText();
    assert.match(score, /\b82\b/);
    assert.match(score, /\b66\b/);
    assert.ok(await page.locator('.rva-progress-weight .rva-progress-chart svg').isVisible());
    assert.equal(await page.locator('.rva-progress-habits, .rva-program-week').count(), 0);
    const energy = page.locator('.rva-progress-metric').filter({ hasText: 'Energy' }).locator('.rva-progress-metric-value');
    assert.equal(await energy.innerText(), '6/10');
    await capture('biometrics');

    await page.getByText('Health Score history', { exact: true }).click();
    const history = page.locator('.rva-bio-score .bio-series');
    await history.locator('svg').waitFor();
    assert.equal(await history.locator('tbody tr').count(), 4);
    await history.scrollIntoViewIfNeeded();
    await capture('score-history');
    await page.getByText('Health Score history', { exact: true }).click();
    const editor = page.locator('.rva-progress-measurement').filter({ hasText: 'Record a measurement' });
    await page.getByRole('button', {name:'Update Energy', exact:true}).click();
    assert.equal(await editor.locator('select').inputValue(), 'energy');
    await editor.locator('input[type=number]').fill('9');
    await editor.getByRole('button', { name: 'Save measurement' }).click();
    await page.getByText('Measurement saved.', { exact: true }).waitFor();
    assert.deepEqual(await page.evaluate(() => window.calls.filter(([name]) => name === 'record_my_progress')),
      [['record_my_progress', { p_metric_key: 'energy', p_value_numeric: 9 }]]);
    assert.equal(await energy.innerText(), '9/10');
    await energy.evaluate(el => el.scrollIntoView({ block: 'center' }));
    await capture('saved');
    await page.getByRole('tab', { name: 'Metrics' }).click();
    assert.equal(await energy.innerText(), '9/10');
    await page.getByLabel('Choose a measurement to chart').selectOption('energy');
    const trend = page.locator('.bio-trends');
    await trend.locator('svg').waitFor();
    assert.deepEqual(await trend.locator('tbody tr td:last-child').allTextContents(), ['9/10', '6/10']);
    await trend.scrollIntoViewIfNeeded();
    await capture('metrics');
    const pressure = page.locator('.bio-reading').filter({hasText:'Blood pressure'});
    assert.equal(await pressure.locator('strong').innerText(), '120/80 mmHg');
    await pressure.locator('summary').click();
    await pressure.locator('[name="systolic"]').fill('118');
    await pressure.locator('[name="diastolic"]').fill('78');
    await pressure.getByRole('button', {name:'Save blood pressure'}).click();
    await pressure.getByText('Blood pressure saved.').waitFor();
    assert.equal(await pressure.locator('strong').innerText(), '118/78 mmHg');
    await pressure.evaluate(el => el.scrollIntoView({block:'center'}));
    await capture('vitals');
    await page.getByRole('link', {name:'Bowel movement',exact:true}).click();
    await page.locator('[data-marker="bowel"]').waitFor();
    assert.equal(page.url(), origin + '/member/detox/');
    assert.equal(await page.evaluate(() => window.calls.some(([name]) =>
      /intake|profile|health_questions|^save_|^record_|^submit_/.test(name))), false);
    const detoxDock = page.locator('#nutrition-dock');
    assert.equal(await detoxDock.getByRole('link', {name:'Progress', exact:true}).count(), 0);
    await detoxDock.getByRole('link', {name:'Biometrics', exact:true}).click();
    assert.equal(page.url(), origin + '/member/progress/');
    await page.locator('.rva-bio-score').waitFor();

    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await page.getByRole('link', { name: 'My Program', exact: true }).click();
    await page.locator('.rva-program-week').waitFor();
    assert.equal(page.url(), origin + '/member/progress/?section=program');
    assert.equal(await page.locator('h1').innerText(), 'Progress');
    assert.equal(await page.locator('.rva-quick-track a[href="/member/nutrition/?action=meal"]').innerText(), 'Meal');
    assert.ok(await page.locator('.rva-program-week a[href="/member/habits/"]').isVisible());
    assert.equal(await page.locator('.rva-program-week .rva-progress-habits strong').innerText(), '75%');
    assert.equal(await page.locator('.rva-program-week .rva-progress-nutrition strong').innerText(), '80%');
    assert.equal(await page.locator('.rva-bio-score, .bio-content, .rva-progress-weight').count(), 0);
    await capture('progress');
    await page.getByRole('link', {name:'Bowel movement',exact:true}).click();
    await page.locator('[data-marker="bowel"]').waitFor();
    assert.equal(page.url(), origin + '/member/detox/');
    assert.equal(await page.locator('[data-marker="intake"], .rva-bowel-log').count(), 0);
    assert.equal(await page.getByText('Drainage Markers Assessment', {exact:true}).count() >= 1, true);
    await page.getByText('2 meals logged', {exact:true}).waitFor();
    await capture('detox');
    await page.locator('[data-marker="bowel"]').click();
    await page.locator('[data-marker="entry"]').waitFor();
    assert.equal(await page.evaluate(() => window.calls.some(([name]) =>
      /intake|profile|health_questions|^save_|^record_|^submit_/.test(name))), false);
    await capture('detox-entry');
    assert.deepEqual(errors, []);
  });
}
