'use strict';

// Offline visual regression. Playwright serves the existing read-only fixtures
// directly from disk. No account, cookies, network or external service required.
// Set RVA_FINISH_PROOF to save the paired viewport screenshots.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { chromium } = require('playwright-core');
const { buildPreview, PREVIEW_SUPABASE_URL } = require('../scripts/build-office-preview.cjs');

const root = path.join(__dirname, '..');
const origin = 'https://finish.example.invalid';
const proof = process.env.RVA_FINISH_PROOF;
const stylesheet = 'link[href="/css/platform-finish.css?v=1"]';
const views = {
  member: ['/member/app/', '#dashboard-greeting', '#member-name'],
  owner: ['/portal/?shell-preview=1', '#portal-view .portal-intro h1', '#metrics-title'],
  coach: ['/portal/?shell-preview=1#coaching', '#portal-view .portal-intro h1', '#work-desk-title'],
  advocate: ['/portal/?shell-preview=1&workspace=affiliate', '#page-title', '.affiliate-work-grid h2'],
};

function serve(dir, role) {
  return route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin || request.method() !== 'GET') return route.abort();
    const file = url.pathname.replace(/\/$/, '/index.html');
    const source = role === 'member' || file === '/portal/portal-work-desk.js' ? root : dir;
    const target = path.join(source, file);
    if (!target.startsWith(source + path.sep) || !fs.existsSync(target)) return route.abort();
    const read = () => fs.readFileSync(target, 'utf8');
    if (file === '/member/app/index.html') {
      const body = read().replace('/runtime-config.js', '/scripts/staging/navigation-shell/sample-member.js')
        .replace(/<script [^>]*src="(?:\/js\/environment\.js|https:\/\/cdn\.jsdelivr\.net\/[^"]+)"[^>]*><\/script>/g, '');
      return route.fulfill({ contentType: 'text/html', body });
    }
    if (file.endsWith('/sample-member.js')) {
      const body = read().replace("first_name: 'Alex'", "first_name: 'Alex', health_score: 86");
      return route.fulfill({ contentType: 'text/javascript', body });
    }
    if (file === '/workspace-preview-fixture.js' && role === 'coach') {
      const body = read().replace("'limit', 'single'", "'limit', 'range', 'single'")
        .replace("role: 'owner'", "role: 'coach'").replace('Sample Owner', 'Sample Coach')
        .replace("['referrals.manage', 'crm.view', 'crm.manage']", "['coaching.view', 'crm.view']");
      return route.fulfill({ contentType: 'text/javascript', body });
    }
    return route.fulfill({ path: target });
  };
}

function inspect([title, accent]) {
  const visible = selector => Array.from(document.querySelectorAll(selector)).filter(el =>
    el.getClientRects().length && getComputedStyle(el).visibility === 'visible');
  const h1 = getComputedStyle(document.querySelector(title));
  const phrase = getComputedStyle(document.querySelector(accent));
  const controls = visible('a, button, input, select, textarea, summary');
  const images = visible('img').map(img => [img.currentSrc, img.alt, img.naturalWidth]);
  const clipped = visible('h1, h2, a, button, label, .panel, .office-heading').filter(el =>
    el.clientWidth && el.scrollWidth > el.clientWidth + 3).map(el => el.id || el.className);
  return {
    width: document.documentElement.scrollWidth, clipped, font: h1.fontFamily,
    color: h1.color, style: phrase.fontStyle, accent: phrase.color,
    content: {
      text: document.body.textContent, images,
      dock: visible('.shell-dock :is(.shell-caption, button)').map(el => getComputedStyle(el).color),
      controls: controls.map(el => [el.tagName, el.id, el.getAttribute('href'), el.getAttribute('aria-label'),
        el.getAttribute('aria-current'), el.disabled, el.textContent]),
    },
  };
}

async function compare(page, role, width, title, accent) {
  await page.setViewportSize({ width, height: width > 900 ? 940 : 860 });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(Array.from(document.images).filter(img => img.getClientRects().length).map(img => img.decode()));
  });
  if (role === 'owner') {
    const panel = page.locator('.ra-dashboard-quick-actions');
    assert.equal(await panel.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(8, 61, 44)');
    assert.equal(await panel.locator('h2').evaluate(el => getComputedStyle(el).color), 'rgb(255, 255, 255)');
  }
  if (role === 'advocate') {
    const label = page.locator('.affiliate-live .office-heading small');
    if (await label.isVisible()) {
      assert.equal(await label.evaluate(el => getComputedStyle(el).color), 'rgb(53, 78, 67)');
    }
  }
  const capture = mode => proof && page.screenshot({
    path: path.join(proof, role + '-' + width + '-' + mode + '.png'), animations: 'disabled',
  });
  const finish = await page.evaluate(inspect, [title, accent]);
  assert.equal(finish.width, width, role + ' page width ' + width);
  assert.deepEqual(finish.clipped, [], role + ' clipping at ' + width);
  assert.match(finish.font, /Georgia/);
  assert.equal(finish.color, 'rgb(8, 61, 44)');
  assert.equal(finish.style, 'italic');
  assert.equal(finish.accent, 'rgb(139, 97, 28)');
  assert.ok(finish.content.images.some(([src,, pixels]) => /approved/.test(src) && pixels > 0));
  await capture('after');

  // Retain the insertion point before the on-demand Office stylesheet.
  const restore = await page.locator(stylesheet).evaluateHandle(link => {
    const next = link.nextSibling;
    link.remove();
    return () => new Promise((resolve, reject) => {
      link.onload = () => resolve();
      link.onerror = () => reject(new Error('Stylesheet did not reload'));
      document.head.insertBefore(link, next);
    });
  });
  const before = await page.evaluate(inspect, [title, accent]);
  assert.notEqual(before.color, finish.color);
  assert.deepEqual(before.content, finish.content, role + ' text, labels, controls, links, approved images');
  await capture('before');
  await restore.evaluate(reinsert => reinsert());
  await restore.dispose();
  return { role, width, beforeWidth: before.width, afterWidth: finish.width,
    controls: finish.content.controls.length, images: finish.content.images.length };
}

test('the four dashboard finishes preserve controls, images, links and copy', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rva-finish-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const outputDir = path.join(dir, 'office');
  buildPreview({ outputDir, repositorySource: true, workspaceFixture: true, allowFixtureOrigin: true,
    previewOrigin: origin, previewSupabaseUrl: PREVIEW_SUPABASE_URL,
    previewPublicKey: 'sb_publishable_synthetic_preview_no_network' });
  const browser = await chromium.launch({ executablePath: process.env.RVA_CHROMIUM_EXECUTABLE || '/usr/bin/chromium' });
  t.after(() => browser.close());
  const results = [];
  for (const [role, [url, title, accent]] of Object.entries(views)) {
    await t.test(role, async t => {
      const page = await browser.newPage({ reducedMotion: 'reduce', serviceWorkers: 'block' });
      t.after(() => page.close());
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('requestfailed', request => errors.push(request.url()));
      page.setDefaultTimeout(5000);
      await page.route('**/*', serve(path.join(outputDir, 'public'), role));
      await page.goto(origin + url);
      await page.locator(title).waitFor();
      if (role === 'coach') {
        await page.addScriptTag({ url: '/portal/portal-work-desk.js' });
        await page.evaluate(() => document.dispatchEvent(new Event('ra:permissions-loaded')));
        await page.locator('.work-stat').first().waitFor();
        assert.equal(await page.locator('#staff-role').textContent(), 'Coach');
      }
      if (role === 'advocate') {
        await page.waitForFunction(() => Array.from(document.styleSheets).some(s => s.href?.includes('/office.css')));
        await page.getByText('No tasks to display.', { exact: true }).waitFor();
      }
      if (role === 'owner') await page.locator('#metrics-grid .metric-card').first().waitFor();
      if (role === 'member') await page.locator('#health-score').waitFor();
      await page.locator('.rva-dashboard-splash').first().waitFor({ state: 'hidden' });
      for (const width of [1440, 1024, 768, 390, 320]) {
        results.push(await compare(page, role, width, title, accent));
      }
      assert.deepEqual(errors, []);
    });
  }
  if (proof) fs.writeFileSync(path.join(proof, 'results.json'), JSON.stringify({ synthetic: true, results }, null, 2) + '\n');
});
