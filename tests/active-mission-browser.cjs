'use strict';
// Local role walk in real Chromium. Both tabs use one synthetic RPC fixture.
// The database checks run separately. No identity or external service is used.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { chromium } = require('playwright');
const { JSDOM } = require('jsdom');
const origin = 'http://127.0.0.1:4181';
const proof = process.env.RVA_MISSION_PROOF_DIR;

function fixture() {
  return {
    id: 'mission', state: 'active', starts_on: '2027-01-01', today: '2027-01-12', current_day: 12,
    revision: 'before', can_manage: true, can_view_completion: true, can_edit_start: true,
    milestones: [10, 20, 30, 40].map(day => ({
      day, status: day === 10 ? 'elapsed' : day === 20 ? 'active' : 'upcoming',
      can_edit: day > 20, can_revise: day >= 20, can_edit_target: true,
      target: 'Build a daily routine', focus_areas: 'Enjoy movement', recommendations: 'Start slowly',
      habits: ['Walk for ten minutes', 'Stretch', 'Read', 'Fill a water bottle'].map((title, index) => ({
        title, id: day + '-' + index, target_days: 10,
        done_today: day === 20 && index === 0, completed_days: day === 20 && index === 0 ? 2 : 0,
      })),
    })),
  };
}

async function pageFor(browser, width, coach, rpc, errors) {
  const page = await browser.newPage({ viewport: { width, height: 970 }, timezoneId: 'UTC', reducedMotion: 'reduce' });
  page.setDefaultTimeout(7000);
  await page.clock.setFixedTime(new Date('2027-01-12T14:00:00Z'));
  const base = coach ? '/portal/' : '/member/app/';
  const doc = new JSDOM(readFileSync('.' + base + 'index.html')).window.document;
  const nodes = coach ? '#client-coaching-section, #coaching-modal' : '#health-mission';
  const body = Array.from(doc.querySelectorAll(nodes), el => el.outerHTML).join('');
  const assets = new Set(coach ?
    ['portal/portal.css', 'portal/portal-coaching.css', 'portal/portal-health-mission.css',
      'portal/portal-coaching.js', 'portal/portal-health-mission.js'] :
    ['member/app/client-home.css', 'member/app/health-mission.css', 'member/navigation/local-day.js',
      'js/roadmap-copy.js', 'member/app/health-mission.js']);
  assets.add('css/review-standard.css');
  const tags = Array.from(doc.querySelectorAll('link[href], script[src]')).filter(el =>
    assets.has(new URL(el.getAttribute('href') || el.getAttribute('src'), origin + base).pathname.slice(1)));
  assert.equal(tags.length, assets.size);
  const html = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    tags.map(tag => tag.outerHTML).join('') + '</head><body>' +
    (coach ? body : '<div class="member-home"><main class="dashboard">' + body + '</main></div>') + '</body></html>';
  doc.defaultView.close();
  assets.add('assets/fonts/noto-sans/noto-sans-latin-wght-normal.woff2');
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === base) return route.fulfill({ body: html, contentType: 'text/html' });
    const file = url.pathname.slice(1);
    return assets.has(file) ? route.fulfill({ path: file }) : route.abort();
  });
  await page.exposeFunction('missionRpc', rpc);
  await page.addInitScript(coach => {
    if (coach) {
      const tables = {
        client_access: { contact_id: 'client', membership_id: 'membership', status: 'active' },
        client_memberships: { id: 'membership', assigned_coach_id: 'coach', status: 'active' },
      };
      window.RA_PORTAL = {
        authClient: {
          rpc: (...args) => window.missionRpc(...args),
          from: table => ({
            select() { return this; }, eq() { return this; }, order() { return this; },
            limit() { return this; }, maybeSingle() { return { data: tables[table] }; }, data: [],
          }),
        },
        currentUserId: () => 'coach', titleCase: value => value, staffDirectory: () => [],
        hasPermission: key => ['coaching.view', 'coaching.manage', 'health.private.view'].includes(key),
      };
    }
    document.addEventListener('DOMContentLoaded', () => {
      if (coach) document.dispatchEvent(new CustomEvent('ra:contact-opened', {
        detail: { contactId: 'client', contact: { id: 'client' } },
      }));
      else window.RVAHealthMission.connect({ rpc: window.missionRpc }).load('member');
    });
  }, coach);
  await page.goto(origin + base);
  return page;
}

for (const width of [1366, 375]) test('started mission keeps logged progress across coach and member reloads at ' + width + 'px', async t => {
  const browser = await chromium.launch({ executablePath: process.env.RVA_CHROMIUM_EXECUTABLE || '/usr/bin/chromium' });
  t.after(() => browser.close());
  const data = fixture();
  const past = structuredClone(data.milestones[0]);
  const errors = [];
  let saves = 0;
  const coach = await pageFor(browser, width, true, (name, args) => {
    assert.equal(args.p_contact_id, 'client');
    if (name === 'read_coaching_habit_checkins') return { data: [] };
    if (name === 'get_client_health_mission') return { data };
    assert.equal(name, 'set_client_health_mission');
    assert.equal(args.p_starts_on, data.starts_on);
    assert.equal(args.p_milestones.length, 4);
    for (const [index, change] of args.p_milestones.entries()) {
      const row = data.milestones[index];
      assert.equal(change.revision, data.revision);
      assert.equal(change.day, row.day);
      for (const key of ['target', 'focus_areas', 'recommendations']) row[key] = change[key];
      row.habits.forEach((habit, i) => { habit.title = change.habits[i]; });
    }
    data.revision = 'after';
    saves++;
    return { data };
  }, errors);
  const member = await pageFor(browser, width, false, (name, args) => {
    assert.equal(name, 'get_my_health_mission');
    assert.equal(args.p_time_zone, 'UTC');
    const snapshot = structuredClone(data);
    snapshot.revision = null;
    snapshot.can_manage = snapshot.can_edit_start = false;
    snapshot.milestones.forEach(m => { m.can_edit = m.can_revise = m.can_edit_target = false; });
    return { data: snapshot };
  }, errors);
  const checked = member.locator('[data-mission-habit="20-0"]');
  assert.equal(await checked.getAttribute('aria-pressed'), 'true');
  assert.match(await checked.textContent(), /Walk for ten minutes.*2 of 10 days/);
  const card = member.locator('#health-mission');
  if (proof) await card.screenshot({ path: join(proof, 'member-before-' + width + '.png') });
  const panel = coach.locator('#client-health-mission');
  const current = panel.getByRole('group', { name: 'Day 20 · Current' });
  const future = panel.getByRole('group', { name: 'Day 30 · Upcoming' });
  const open = async () => {
    await coach.getByRole('button', { name: 'Manage Coaching' }).click();
    await panel.getByText('Edit 40 Day Health Mission').click();
    await current.waitFor();
    assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth));
  };
  await open();
  const elapsed = panel.getByRole('group', { name: 'Day 10 · Past' });
  assert.equal(await elapsed.locator('textarea:disabled').count(), 6);
  assert.equal(await current.locator('textarea:enabled').count(), 7);
  assert.equal(await future.locator('textarea:enabled').count(), 7);
  await current.getByLabel('Non-negotiable habit 1').fill('Walk after lunch');
  await current.getByLabel('Target').fill('Walk every afternoon');
  await current.getByLabel('Focus areas').fill('Choose a shaded route');
  await current.getByLabel('Recommendations').fill('Bring water');
  await future.getByLabel('Non-negotiable habit 1').fill('Walk after dinner');
  await future.getByLabel('Recommendations').fill('Invite a friend');
  await panel.getByRole('button', { name: 'Save Health Mission' }).click();
  await panel.getByText('Health Mission saved.').waitFor();
  assert.equal(saves, 1);
  assert.deepEqual(data.milestones[0], past);
  await coach.reload();
  await open();
  assert.equal(await current.getByLabel('Non-negotiable habit 1').inputValue(), 'Walk after lunch');
  assert.match(await current.textContent(), /2 of 10 days completed/);
  assert.equal(await future.getByLabel('Recommendations').inputValue(), 'Invite a friend');
  if (proof) await current.screenshot({ path: join(proof, 'coach-' + width + '.png') });
  await member.reload();
  assert.equal(await checked.getAttribute('aria-pressed'), 'true');
  assert.match(await checked.textContent(), /Walk after lunch.*2 of 10 days/);
  assert.match(await card.textContent(), /Walk every afternoon.*Choose a shaded route.*Bring water/);
  assert.equal(await card.locator('input,textarea,[contenteditable]').count(), 0);
  assert.ok(await card.evaluate(el => el.scrollWidth <= el.clientWidth));
  if (proof) await card.screenshot({ path: join(proof, 'member-' + width + '.png') });
  await card.locator('[data-mission-day="30"]').click();
  assert.match(await card.textContent(), /Invite a friend.*Walk after dinner/);
  assert.deepEqual(errors, []);
});
