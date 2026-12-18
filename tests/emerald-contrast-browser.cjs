'use strict';
// Chromium only. The dashboard switcher fixture handles the signed-in shell,
// including its origin checks, with every request fulfilled locally or blocked.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { chromium } = require(process.env.RVA_PLAYWRIGHT_PATH || 'playwright');
const { serveFixture, setSession, choose } = require('./portal-dashboard-switcher-browser.cjs');

const base = '8eded8b01179752f5d551e80dce8168b6961e45f';
const output = process.env.RVA_CONTRAST_SCREENSHOTS;
const memberOrigin = 'http://127.0.0.1:4177';
const sheets = ['css/review-standard.css', 'member/navigation/member-dock.css'];

async function memberHome(page) {
  const user = { id: 'contrast-fixture' };
  await page.addInitScript(user => {
    localStorage.setItem('rva:profile-photo:skipped:' + user.id, '1');
    localStorage.setItem('sb-127-auth-token', JSON.stringify({
      user, access_token: 'synthetic', refresh_token: 'synthetic', expires_at: Math.floor(Date.now()/1000)+3600,
    }));
  }, user);
  await page.route(memberOrigin + '/**', async route => {
    const file = new URL(route.request().url()).pathname.slice(1);
    if (file === 'runtime-config.js') return route.fulfill({ contentType: 'text/javascript',
      body: 'window.RVA_PUBLIC_CONFIG=' + JSON.stringify({
        environment: 'local', appOrigin: memberOrigin, supabaseUrl: memberOrigin,
        supabaseKey: 'sb_publishable_fixture', paymentMode: 'synthetic',
      }) });
    if (file === 'auth/v1/user') return route.fulfill({ json: user });
    if (file.startsWith('rest/v1/rpc/')) {
      const answers = {
        member_paid_access_allowed: true, get_my_member_intake_age: null, get_my_member_profile_photo: null, get_my_health_mission: {
          state: 'active', current_day: 4,
          milestones: [10,20,30,40].map(day => ({
            day, status: day === 10 ? 'active' : 'upcoming', target: 'Build a consistent morning routine.',
            habits: ['Drink water','Walk outside','Stretch','Plan lunch'].map((title,i) => ({
              id: 'habit-' + i, title, done_today: i === 0,
            })),
          })),
        },
        my_app_dashboard_summary: {}, get_my_client_dashboard: { first_name: 'Taylor', health_score: 78 },
        member_health_questions: { items: {}, profile_complete: true, roadmap_state: 'completed' },
        get_my_habit_progress: { date: route.request().postDataJSON()?.p_date, streak: 3, dashboard_level: '3',
          habits: [{ id: 'a', name: 'Morning walk', completed: true }, { id: 'b', name: 'Water', completed: false }] },
      };
      const name = file.split('/').pop();
      assert.ok(Object.hasOwn(answers, name), name);
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(answers[name]) });
    }
    if (sheets.includes(file)) return route.fallback();
    if (/^(member\/(app|navigation|profile-photo)\/|assets\/(images|fonts)\/|css\/|js\/environment.js$)/.test(file)) {
      return route.fulfill({ path: file.replace(/\/$/, '/index.html') });
    }
    return route.abort();
  });
  await page.route('https://cdn.jsdelivr.net/**/supabase.min.js', route =>
    route.fulfill({ path: 'node_modules/@supabase/supabase-js/dist/umd/supabase.js' }));
  await page.goto(memberOrigin + '/member/app/');
  await page.locator('#score-guidance a').waitFor();
  await page.locator('.rva-dashboard-splash').waitFor({ state: 'hidden' });
}

function colors() {
  const rgb = paint => paint.match(/[\d.]+/g).map(Number);
  const luma = parts => parts.slice(0,3).reduce((n,value,i) => {
    const v = value / 255;
    return n + [0.2126,0.7152,0.0722][i] * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  }, 0);
  const ratio = (a,b) => (Math.max(luma(a),luma(b)) + 0.05)/(Math.min(luma(a),luma(b)) + 0.05);
  // Check both extremes of each emerald gradient, including transparent buttons
  // over the Member Home field. The gold decorative rings are not button fills.
  function fill(el) {
    const style = getComputedStyle(el, el === document.body && document.querySelector('.member-home') ? '::before' : null);
    const gradient = style.backgroundImage.split('linear-gradient(');
    if (gradient.length > 1) return gradient.at(-1).match(/rgb\([^)]+\)/g).map(rgb);
    const bg = rgb(style.backgroundColor);
    if (bg.length === 3) return [bg];
    const under = el.parentElement ? fill(el.parentElement) : [[255,255,255]];
    return under.map(base => base.map((channel,i) => bg[i]*bg[3] + channel*(1-bg[3])));
  }
  const visible = el => el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  const buttons = Array.from(document.querySelectorAll('a,button:enabled,summary,[role="button"]'))
    .filter(el => visible(el) && el.innerText.trim() && !el.closest('.office-sidebar,.mobile-bottom-nav,.dock'));
  const labels = [];
  for (const el of buttons) {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let text; (text = walker.nextNode());) {
      const node = text.parentElement;
      if (!text.nodeValue.trim() || !visible(node) || node.closest('svg')) continue;
      const ink = rgb(getComputedStyle(node).color);
      labels.push([text.nodeValue.trim(), Math.min(...fill(node).map(bg => ratio(bg,ink)))]);
    }
  }
  const entry = document.querySelector('#portal-workspace-entries a');
  const edge = entry && visible(entry) ? Math.min(...fill(entry.parentElement).map(bg =>
    ratio(bg, rgb(getComputedStyle(entry).borderColor)))) : null;
  const menu = Array.from(document.querySelectorAll('.office-sidebar,.office-nav :is(button,a),.mobile-bottom-nav,.dock,.dock a'))
    .map(el => {
      const s = getComputedStyle(el);
      return [s.background, s.color, s.borderColor];
    });
  const boxes = [...buttons, ...document.querySelectorAll('img,header,aside,.panel,.dock')].filter(visible)
    .map(el => el.getBoundingClientRect().toJSON());
  const home = document.querySelector('.member-home');
  const field = home ? getComputedStyle(document.body, '::before') :
    getComputedStyle(document.querySelector('.affiliate-live,.portal-view:not(.hidden)'));
  return { menu, boxes, labels, edge, gradient: field.backgroundImage.split('linear-gradient(').at(-1) };
}

async function inspect(browser, width, phase, previous) {
  const context = await browser.newContext({
    viewport: { width, height: width < 600 ? 844 : 960 }, reducedMotion: 'reduce', serviceWorkers: 'block',
  });
  try {
    await serveFixture(context, { affiliateReferralsEnabled: true });
    for (const file of sheets) {
      const body = phase === 'before' && execFileSync('git', ['show', base + ':' + file]);
      await context.route(url => url.pathname === '/' + file, route =>
        route.fulfill({ contentType: 'text/css', ...(body ? { body } : { path: file }) }));
    }
    const page = await context.newPage();
    const errors = [], stats = {};
    page.setDefaultTimeout(10000);
    page.on('pageerror', error => errors.push(error.message));
    const inspectScreen = async (id, capture = true) => {
      await page.mouse.move(0,0);
      await page.evaluate(async () => {
        await document.fonts.ready;
        for (const motion of document.getAnimations()) {
          if (Number.isFinite(motion.effect.getComputedTiming().endTime)) motion.finish();
        }
      });
      const result = await page.evaluate(colors);
      assert.ok(result.labels.length && result.menu.length, id);
      if (phase === 'after') {
        assert.deepEqual(result.menu, previous[id].menu, id + ' navigation paint');
        assert.deepEqual(result.boxes, previous[id].boxes, id + ' layout');
        assert.match(result.gradient, /rgb\(4, 39, 27\)/);
        assert.match(result.gradient, /rgb\(7, 61, 39\)/);
        for (const [label, ratio] of result.labels) if (ratio < 4.5) errors.push([id, label, ratio]);
        if (id === 'staff') assert.ok(result.edge >= 3, 'workspace shortcut border');
      }
      if (output && capture) {
        const shot = name => page.screenshot({
          path: path.join(output, name + '-' + phase + '-' + width + '.png'), animations: 'disabled',
        });
        await shot(id);
        if (width === 390 && id === 'advocate') {
          await page.locator('[data-affiliate-form="create-task"] button').evaluate(el =>
            el.scrollIntoView({ block: 'center', behavior: 'instant' }));
          await shot('add-task');
          await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
        }
      }
      stats[id] = result;
    };
    // The reusable shell fixture has no contacts. Add one to exercise the
    // actual follow-up form and the active and secondary button styles.
    await page.route(/\/api\/affiliate-office\/contacts\?/, route => route.fulfill({ json: {
      schema_version: 1, subject_user_id: 'owner', request_id: 'contrast', data: { next_cursor: null,
        items: [{ id: 'contact', first_name: 'Sam', last_name: 'Sample', follow_up_status: 'new' }] },
    } }));
    await page.route(/\/api\/affiliate-office\/(links|referral-profile)$/, route => {
      const request = route.request();
      const origin = new URL(request.url()).origin;
      const code = 'RVA-0123456789';
      const keys = { '/': 'website', '/health-hope-live': 'health-hope-live', '/consult.html': 'vitality-roadmap' };
      const destination = request.postDataJSON()?.destination_path;
      const data = destination ? { destination_path: destination, referral_code: code,
        url: origin + '/r/' + code + '?to=' + keys[destination] } : { status: 'active', referral_code: code };
      return route.fulfill({ json: { schema_version: 1, subject_user_id: 'owner', request_id: 'contrast', data } });
    });
    await setSession(page, 'owner');
    await page.locator('#portal-workspace-entries a[data-dashboard="advocate"]').waitFor();
    await inspectScreen('staff');
    for (const id of ['people', 'journey', 'coaching', 'calendar', 'messages', 'programs', 'content-library', 'community', 'team', 'reports']) {
      await page.locator('.ra-nav-item[data-workspace="' + id + '"]:not([data-target])').evaluate(el => el.click());
      await inspectScreen('staff-' + id, false);
    }
    await choose(page, 'advocate');
    await page.locator('[data-affiliate-form="create-task"]').waitFor();
    await inspectScreen('advocate');
    const pages = await page.locator('.affiliate-live .office-nav a').evaluateAll(links => links.map(el => el.dataset.page));
    assert.equal(pages.length, 10);
    for (const id of pages.filter(name => name !== 'dashboard')) {
      if (width < 900) await page.locator('.affiliate-live .menu-toggle').click();
      await page.locator('.office-nav a[data-page="' + id + '"]').click();
      if (id === 'referrals') await page.locator('[data-affiliate-action="open-contact"]').waitFor();
      if (['share-center','health-hope-live','qr-link-tools'].includes(id)) {
        await page.locator('[data-affiliate-action="copy-link"]').first().waitFor();
      }
      await inspectScreen(id, id === 'referrals');
    }
    await memberHome(page);
    await inspectScreen('member');
    await page.locator('#profile-photo-add').click();
    await inspectScreen('profile', false);
    await page.locator('#profile-photo-skip').click();
    await page.locator('.rva-home-dock button').click();
    await inspectScreen('more', false);
    assert.deepEqual(errors, []);
    return stats;
  } finally { await context.close(); }
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.RVA_CHROMIUM_EXECUTABLE });
  try {
    for (const width of [390,1440]) {
      const before = await inspect(browser, width, 'before');
      const after = await inspect(browser, width, 'after', before);
      for (const phase of [before,after]) {
        const rows = Object.values(phase).flatMap(screen => screen.labels);
        console.log({ width, phase: phase === before ? 'before' : 'after',
          screens: Object.keys(phase).length, labels: rows.length, min: Math.min(...rows.map(row => row[1])),
          edge: phase.staff.edge });
      }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
