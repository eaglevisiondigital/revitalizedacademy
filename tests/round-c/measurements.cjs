'use strict';
const assert = require('node:assert/strict');
const { mkdir } = require('node:fs/promises');
const { join } = require('node:path');

// Visual regression only. The deployed member app runs as served. Its Supabase
// dependency receives an in-memory account, meals and a synthetic main score.
// These captures do not prove sign-in, database values or row-level security.
function simulateClient() {
  const user = { id: 'fixture-user' };
  const contact = 'fixture-contact';
  const diary = [
    ['2026-12-21', 3], ['2026-12-20', 2], ['2026-12-20', 4], ['2026-12-18', null]
  ].map(([log_date, bristol_type]) => ({ contact_id: contact, created_by: user.id, log_date, bristol_type }));
  window.supabase = { createClient(url) {
    if (url !== 'https://ferlxtisjxdvkjkgkqiy.supabase.co' || window.RVA_ENV.environment !== 'staging') {
      throw Error('Expected isolated TEST preview');
    }
    return {
      auth: { getUser: async () => ({ data: { user } }), onAuthStateChange() {} },
      from(table) {
        const filters = {};
        return {
          select() { return this; }, in() { return this; }, not() { return this; }, order() { return this; },
          eq(key, value) { filters[key] = value; return this; },
          gte(key, value) { filters.start = value; return this; },
          lte(key, value) { filters.end = value; return this; },
          limit() { return { data: [] }; },
          maybeSingle() {
            if (table === 'my_member_dashboard' && filters.user_id === user.id) return { data: { contact_id: contact } };
            throw Error('Unexpected member lookup');
          },
          range(first, last) {
            if (table !== 'bowel_entries' || filters.contact_id !== contact || filters.created_by !== user.id ||
                filters.start !== '2026-12-15' || filters.end !== '2026-12-21') throw Error('Unexpected diary query');
            return { data: diary.slice(first, last + 1), count: diary.length };
          }
        };
      },
      async rpc(name, args) {
        switch (name) {
          case 'member_paid_access_allowed': return { data: true };
          case 'get_my_client_dashboard': return { data: { health_score: 78 } };
          case 'member_health_questions': return { data: { items: {} } };
          case 'get_my_client_progress': return { data: {
            start_date: args.p_days === 7 ? '2026-12-15' : '2026-11-22', end_date: '2026-12-21',
            weight: [{date:'2026-12-19', value:161, unit:'lb'}, {date:'2026-12-21', value:160, unit:'lb'}],
            habits: [{date:'2026-12-20',completed:2,total:2}, {date:'2026-12-21',completed:1,total:2}],
            nutrition: { planned: 10, completed: 8, days_with_plan: 5, days_with_completion: 4, logged_entries: 8 }
          }};
          case 'get_my_client_workout_progress': return { data: 1 };
          case 'get_my_progress_measurement_fields': return { data: [] };
          case 'get_my_weekly_progress_checkin': return { data: null };
          default: throw Error('Unexpected operation ' + name);
        }
      }
    };
  }};
}

module.exports = async function measurements({browser, origin, out}) {
  assert.match(origin, /^https:\/\/(?:deploy-preview-\d+|[a-f0-9]{24})--revitalizedacademy\.netlify\.app$/);
  await mkdir(out, {recursive: true});
  const context = await browser.newContext({viewport: {width: 390, height: 844}, locale: 'en-US', serviceWorkers: 'block'});
  try {
    const errors = [];
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    page.on('pageerror', error => errors.push(error.message));
    await context.route('**/*', route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== origin || request.method() !== 'GET') {
        errors.push('Unexpected request outside the preview files');
        return route.abort();
      }
      if (url.pathname === '/js/supabase.min.js') return route.fulfill({
        contentType: 'application/javascript', body: '(' + simulateClient.toString() + ')();'
      });
      return route.continue();
    });
    async function open(suffix) {
      const url = origin + '/member/progress/' + suffix;
      const response = await page.goto(url, { waitUntil: 'load' });
      assert.equal(response.status(), 200);
      assert.equal(page.url(), url);
      await page.evaluate(() => document.fonts.ready.then(() => true));
    }
    await open('');
    const chart = page.locator('.rva-progress-panel > .rva-progress-drivers:first-child');
    await chart.locator('.rva-driver-ring strong').waitFor();
    assert.equal(await page.locator('.progress-page-header h1').textContent(), 'Biometrics');
    assert.equal(await chart.locator('.rva-driver-ring strong').textContent(), '78');
    assert.equal(await chart.locator('circle[data-driver]').count(), 12);
    assert.equal(await chart.locator('.rva-driver-scored, svg text, dd').count(), 0);
    await page.screenshot({path: join(out, 'simulated-c3-biometrics.png')});

    await page.setViewportSize({width: 1024, height: 1120});
    await open('?section=program');
    const pair = page.locator('.rva-program-week .rva-progress-diary');
    const history = pair.locator('.rva-progress-nutrition + .rva-progress-detox');
    await history.locator('strong').waitFor();
    assert.equal(await pair.locator('.rva-progress-nutrition strong').textContent(), '80%');
    assert.equal(await history.locator('strong').textContent(), '4');
    assert.deepEqual(await history.locator('dt').allTextContents(), ['Dec 21', 'Dec 20', 'Dec 18']);
    assert.match(await history.innerText(), /Bristol types 2, 4/);
    assert.deepEqual(errors, []);
    await page.screenshot({path: join(out, 'simulated-c1-detox.png')});
  } finally {
    await context.close();
  }
};
