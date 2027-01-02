// Local Office UI. The adapter checks the canonical origin, so serve that URL
// entirely from this checkout in an offline context with synthetic responses.
const assert = require('node:assert/strict');
const {test} = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require(process.env.RVA_PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..');
const origin = 'https://revitalizedacademy.com';
const evidence = process.env.RVA_OFFICE_EVIDENCE_DIR;

async function renderOffice({count,marked}) {
  const {connectLiveAffiliateOffice} = await import('/portal/affiliate-office/connected.mjs');
  const host = document.getElementById('advocate-workspace');
  document.body.replaceChildren(host);
  host.classList.remove('hidden');
  const id = 'advocate-example';
  const items = Array.from({length: count}, (_, i) => ({
    id: 'lead-' + (i + 1), first_name: 'Example', last_name: 'Contact ' + (i + 1),
    email: 'lead' + (i + 1) + '@example.invalid', follow_up_status: i % 2 ? 'contacted' : 'new',
    is_test_account: marked && (i === 0 || i === 25)
  }));
  const profile = {display_name: 'Riley Example', referral_code: 'RVA-0123456789', status: 'active'};
  const app = connectLiveAffiliateOffice({
    doc: document, win: window, host,
    getSession: async () => ({user: {id}, access_token: 'synthetic-advocate'}),
    fetchImpl: async (url, request) => {
      const reply = data => Response.json({schema_version: 1, subject_user_id: id, request_id: 'check', data});
      switch (request.method + ' ' + new URL(url).pathname) {
        case 'GET /api/affiliate-office/session':
          return reply({access: 'limited', profile, capabilities: ['contacts', 'tasks', 'personal_links']});
        case 'GET /api/affiliate-office/contacts': return reply({items, next_cursor: null});
        case 'GET /api/affiliate-office/tasks': return reply({items: [], next_cursor: null});
        default: throw new Error('Unexpected Office request');
      }
    }
  });
  await app.ready;
}

for (const width of [1366, 375]) for (const total of [16, 37, 26]) {
  test('Referrals at ' + width + 'px with ' + total + ' contacts', async t => {
    const browser = await chromium.launch({executablePath: process.env.RVA_CHROMIUM_EXECUTABLE || undefined});
    t.after(() => browser.close());
    const page = await browser.newPage({offline: true, serviceWorkers: 'block', viewport: {width, height: 820}});
    page.setDefaultTimeout(7000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === '/portal/') return route.fulfill({contentType: 'text/html',
        body: fs.readFileSync(path.join(root, 'portal/index.html'), 'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')});
      if (/^\/(portal|portal\/affiliate-office|css)\/[\w.-]+\.(css|mjs)$/.test(url.pathname)) {
        const file = path.join(root, url.pathname);
        if (fs.existsSync(file)) return route.fulfill({path: file,
          contentType: file.endsWith('.css') ? 'text/css' : 'text/javascript'});
      }
      return route.abort();
    });
    await page.goto(origin + '/portal/?workspace=affiliate#referrals');
    const marked = total === 26;
    await page.evaluate(renderOffice, {count: total, marked});
    const results = page.locator('[data-office-results="contacts"]');
    const status = results.getByRole('status');
    const list = results.locator('[data-affiliate-action="open-contact"]');
    const steps = name => results.getByRole('button', {name, exact: true});
    const filters = page.locator('[data-office-list="contacts"]');
    const search = filters.getByRole('searchbox');
    const stage = filters.getByRole('combobox');
    if (marked) {
      const badge=results.locator('.affiliate-test-badge');
      await badge.waitFor();
      assert.equal(await badge.innerText(),'Test account');
      assert.equal(await status.innerText(),'24 contacts · 2 test accounts · Page 1 of 2');
      assert.equal(await list.count(),25);
      assert.equal(await results.evaluate(el => el.scrollWidth <= el.clientWidth && document.documentElement.scrollWidth <= innerWidth),true);
      if (process.env.RVA_MARKER_PROOF_DIR) {
        await filters.locator('..').evaluate(el => el.scrollIntoView({block:'start',behavior:'instant'}));
        await page.screenshot({path:path.join(process.env.RVA_MARKER_PROOF_DIR, 'office-'+width+'.png')});
      }
      await steps('Next').click();
      assert.equal(await list.count(),1);
      assert.equal(await badge.innerText(),'Test account');
      assert.equal(await status.innerText(),'24 contacts · 2 test accounts · Page 2 of 2');
      await search.fill('lead26@example.invalid');
      assert.equal(await status.innerText(),'0 contacts · 1 test account · Page 1 of 1');
      assert.deepEqual(errors,[]);
      return;
    }
    async function verify(start, end) {
      await list.first().waitFor();
      assert.equal(await status.innerText(), start + '–' + end + ' of ' + total + ' contacts');
      assert.deepEqual(await list.evaluateAll(rows => rows.map(row => row.dataset.value)),
        Array.from({length: end - start + 1}, (_, i) => 'lead-' + (start + i)));
      assert.equal(await steps('Previous').count(), Number(start > 1));
      assert.equal(await steps('Next').count(), Number(end < total));
      assert.equal(await results.evaluate(el => el.scrollWidth <= el.clientWidth && document.documentElement.scrollWidth <= innerWidth), true);
      if (evidence) {
        fs.mkdirSync(evidence, {recursive: true});
        const file = path.join(evidence, 'contacts-' + width + '-' + total + '-' + start);
        const panel = filters.locator('..');
        if (width > 900) await panel.screenshot({path: file + '.png'});
        else {
          // Use real mobile viewports so the fixed navigation bar stays at the bottom.
          await panel.evaluate(el => el.scrollIntoView({block: 'start', behavior: 'instant'}));
          await page.screenshot({path: file + '.png'});
          await results.evaluate(el => window.scrollTo({top: el.getBoundingClientRect().bottom + scrollY - innerHeight + 80, behavior: 'instant'}));
          await page.screenshot({path: file + '-end.png'});
        }
      }
    }
    await verify(1, Math.min(total, 25));
    if (total > 25) {
      await steps('Next').click();
      await verify(26, total);
      await steps('Previous').click();
      assert.equal(await status.innerText(), '1–25 of 37 contacts');
      await steps('Next').click();
    }
    await stage.selectOption('contacted');
    assert.equal(await list.count(), Math.floor(total / 2));
    await search.fill('lead16@example.invalid');
    assert.equal(await list.count(), 1);
    assert.equal(await list.first().getAttribute('data-value'), 'lead-16');
    await stage.selectOption('new');
    assert.equal(await status.innerText(), 'No contacts to display.');
    await stage.selectOption('all');
    await search.clear();
    assert.equal(await list.count(), Math.min(total, 25));
    assert.deepEqual(errors, []);
  });
}
