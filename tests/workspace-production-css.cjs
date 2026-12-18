'use strict';

// Read only the production builder's HTML and CSS. Never run its application scripts
// or let the browser contact a real origin. Interactive checks use the isolated preview.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');

const dist = path.resolve('production-dist');
const read = file => fs.readFileSync(path.join(dist, file));
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const origin = 'https://portal.example.invalid';
const href = '/css/review-standard.css?v=338';
const routes = {
  '/portal/': 'portal/index.html',
  '/portal/?workspace=affiliate': 'portal/index.html',
  '/portal/health-hope-live': 'portal/health-hope-live.html',
};

async function run() {
  const receipt = JSON.parse(fs.readFileSync('production-dist-recovery-evidence.json'));
  const css = 'css/review-standard.css';
  const report = { commit: process.env.EXPECTED_COMMIT, files: receipt.candidate_files, routes: [] };
  for (const file of new Set([...Object.values(routes), css])) {
    assert.equal(digest(read(file)), receipt.packaged.find(row => row.path === file)?.sha256, file);
  }
  assert.deepEqual(read(css), fs.readFileSync(css));
  const browser = await chromium.launch({ executablePath: process.env.RVA_CHROMIUM_EXECUTABLE });
  try {
    const page = await browser.newPage({ javaScriptEnabled: false, serviceWorkers: 'block' });
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      const file = routes[url.pathname + url.search];
      if (file) return route.fulfill({ contentType: 'text/html', body: read(file) });
      if (/^\/(portal|css)\/[\w/-]+\.css$/.test(url.pathname) && fs.existsSync(path.join(dist, url.pathname))) {
        return route.fulfill({ contentType: 'text/css', body: read(url.pathname) });
      }
      return route.abort();
    });
    for (const [route, file] of Object.entries(routes)) {
      await page.goto(origin + route);
      const loaded = await page.evaluate(() => {
        const sheets = Array.from(document.styleSheets).filter(sheet =>
          sheet.href && new URL(sheet.href).pathname === '/css/review-standard.css');
        const host = document.querySelector('#advocate-workspace') || document.body;
        return {
          links: sheets.map(sheet => sheet.ownerNode.getAttribute('href')),
          border: getComputedStyle(host).getPropertyValue('--office-control-border').trim(),
          rules: Array.from(sheets[0].cssRules, rule => rule.cssText)
            .filter(rule => rule.includes('var(--office-control-border)')).join(' '),
        };
      });
      assert.deepEqual(loaded.links, [href], route);
      assert.equal(loaded.border, '2px solid #b29349', route);
      for (const selector of ['.hhl-workspace-actions', '.mobile-bottom-nav', '.office-setup-header']) {
        assert.ok(loaded.rules.includes(selector), route + ' ' + selector);
      }
      // Scheduling is present in the packaged HTML even before a manager signs in.
      if (file === 'portal/health-hope-live.html') {
        const action = page.locator('.hhl-workspace-actions > .button.primary');
        assert.equal(await action.evaluate(el => getComputedStyle(el).border), '2px solid rgb(178, 147, 73)');
      }
      report.routes.push({ route, file, sha256: digest(read(file)), href, border: loaded.border });
    }
    report.stylesheet = { file: css, sha256: digest(read(css)) };
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await browser.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
