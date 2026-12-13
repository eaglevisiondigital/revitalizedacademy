// Read-only review of two specific, synthetic deploy previews. No app credentials.
'use strict';
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const before = '6b1dfb63d22a714dd4b49cfe';
const after = '6b1e987aa8f616e6e6fee599';
const output = process.argv[2];
assert(output && !output.startsWith('--'), 'Pass a directory for screenshots');
const api = process.argv.includes('--api');
const main = {
  home: 'app/?state=loading', community: 'community/', learn: 'courses/',
  advisor: 'ai-coach/', profile: 'intake/',
};
const other = ['coaching', 'family', 'files', 'habits', 'help', 'messages', 'nutrition',
  'program-library', 'progress', 'refuel', 'recipes', 'roadmap', 'share-graphics',
  'workouts', 'ambassador', 'challenges', 'nutrition/summary', 'ambassador/tasks'];
const id = n => '10000000-0000-4000-8000-' + String(n).padStart(12, '0');
const all = {
  ...main, populated: 'app/', details: 'app/', photo: 'app/', more: 'app/',
  billing: 'account/#billing', notifications: 'account/#notifications',
  ...Object.fromEntries(other.map(name => [name, name + '/'])),
  lesson: 'courses/lesson/?enrollment=' + id(4) + '&lesson=' + id(51),
  recipe: 'recipes/detail/?recipe=' + id(52), coach: 'intake/?coach',
};
const card = {
  home: '.member-intake, .score, .stat, .health-mission',
  community: '.walk-body .walk-card', learn: '.rva-course-card, .rva-course-featured',
  advisor: '.ai-coach-bubble, .ai-coach-history li, .ai-coach-composer',
  profile: '#profile article, #profile form',
};

// Optional transport for workspaces that allow the Deploy Files API but not
// new CDN hostnames. Fetch the actual deploy bytes, with no local fallback.
async function deployFiles(deploy) {
  assert(process.env.NETLIFY_AUTH_TOKEN);
  const root = 'https://api.netlify.com/api/v1/deploys/' + deploy;
  async function read(suffix, raw = false) {
    const headers = { Authorization: 'Bearer ' + process.env.NETLIFY_AUTH_TOKEN };
    if (raw) headers['Content-Type'] = 'application/vnd.bitballoon.v1.raw';
    for (let attempt = 0; ; attempt++) {
      const response = await fetch(root + suffix, { headers, redirect: 'error' });
      if (response.ok) return raw ? Buffer.from(await response.arrayBuffer()) : response.json();
      await response.body?.cancel();
      if (attempt >= 2 || ![429, 502, 503, 504].includes(response.status)) {
        throw Error(suffix + ' HTTP ' + response.status);
      }
      await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)));
    }
  }
  const meta = await read('');
  assert.equal(meta.id, deploy);
  assert.equal(meta.context, 'deploy-preview');
  assert.equal(meta.published_at, null);
  assert.equal(meta.state, 'ready');
  const files = new Map((await read('/files')).map(row => [row.path, row.sha]));
  const cache = new Map();
  async function file(name) {
    assert(files.has(name), 'Missing deployed file ' + name);
    if (!cache.has(name)) {
      const data = await read('/files' + name, true);
      assert.equal(createHash('sha1').update(data).digest('hex'), files.get(name));
      cache.set(name, data);
    }
    return cache.get(name);
  }
  const headers = {};
  for (const line of (await file('/_headers')).toString().trim().split('\n').slice(1)) {
    const at = line.indexOf(':');
    headers[line.slice(0, at).trim()] = line.slice(at + 1).trim();
  }
  assert(headers['Content-Security-Policy'].includes("form-action 'none'"));
  const mime = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css',
    woff2: 'font/woff2', png: 'image/png', jpg: 'image/jpeg', svg: 'image/svg+xml', webp: 'image/webp' };
  return async (route, url) => {
    const name = url.pathname.replace(/\/$/, '/index.html');
    await route.fulfill({ body: await file(name), contentType: mime[name.split('.').pop()], headers });
  };
}

async function capture(page, origin, screen, route) {
  await page.goto('about:blank');
  const response = await page.goto(origin + '/member/' + route);
  assert(response.ok());
  if (route.startsWith('app/')) await page.locator('#member-avatar img').waitFor();
  if (screen === 'profile') await page.locator('#profile form').waitFor();
  if (screen === 'community') await page.locator('.community-post').first().waitFor();
  if (screen === 'learn') await page.locator('#course-workspace').waitFor();
  if (screen === 'advisor') await page.locator('#ai-coach-workspace').waitFor();
  if (screen === 'details') await page.locator('#member-intake-details summary').click();
  if (screen === 'photo') await page.locator('#member-avatar').click();
  if (screen === 'more') await page.locator('[data-panel=more]').click();
  return page.evaluate(async ({ screen, cards }) => {
    scrollTo(0, 0);
    await document.fonts.ready;
    await Promise.all([...document.images].filter(x => x.currentSrc && x.offsetHeight).map(x => x.decode()));
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const visible = selector => [...document.querySelectorAll(selector)].filter(x => x.getClientRects().length);
    const nodes = visible('body *');
    const style = (selector, pseudo) => getComputedStyle(visible(selector)[0], pseudo);
    const families = nodes.map(x => getComputedStyle(x).fontFamily);
    const metrics = nodes.map(x => {
      const c = getComputedStyle(x);
      return [x.localName, x.id, c.fontSize, c.fontStyle, c.fontWeight, c.lineHeight, c.letterSpacing];
    });
    const geometry = nodes.map(x => {
      const { x: left, y, width, height } = x.getBoundingClientRect();
      return [left, y, width, height];
    });
    const result = { geometry, metrics, families,
      webfont: [...document.fonts].some(f => f.family.replaceAll('"', '') === 'Noto Sans' && f.status === 'loaded'),
      text: document.body.innerText, width: document.documentElement.scrollWidth,
      actions: visible('a, button, input, summary, select, textarea').map(x => [x.getAttribute('href'), x.type, x.disabled]),
      fixture: window.RVA_ENV?.paymentMode, field: style('body', '::before').backgroundImage };
    if (screen === 'coach') result.colors = nodes.map(x => [getComputedStyle(x).color, getComputedStyle(x).backgroundColor]);
    if (!cards) return result;
    const band = style('header');
    result.header = [band.backgroundColor, band.borderBottomColor, band.boxShadow, style('header', '::before').boxShadow];
    result.cards = visible(cards).map(el => {
      const c = getComputedStyle(el);
      return [c.backgroundColor, c.color, c.borderRadius, c.boxShadow, c.borderTop, [c.outlineWidth, c.outlineStyle, c.outlineColor].join(' ')];
    });
    const dock = 'nav:is(.rva-unified-dock,.rva-home-dock)';
    if (visible(dock).length) {
      const active = style(dock + ' > [aria-current="page"]');
      result.nav = [style(dock).borderTop, active.backgroundColor, active.color, active.borderRadius,
        style(dock + ' > a:not([aria-current])').color, style(dock + ' > :last-child').borderLeft];
    }
    if (screen === 'home') {
      const logo = visible('.masthead img')[0];
      result.logo = [new URL(logo.src).pathname, logo.naturalWidth, logo.naturalHeight,
        logo.getBoundingClientRect().x + logo.getBoundingClientRect().width / 2];
      result.home = ['.bell', '.greeting h1', '.greeting p', '.dashboard > p', '.dashboard > p a',
        '.score h2', '.member-intake p', '.member-intake summary', '.stat-empty', '.journey h2']
        .map(selector => style(selector).color);
      result.home.push(style('.bell span').backgroundColor, style('.member-intake summary').borderTopColor,
        style('.avatar').borderColor, style('.avatar').boxShadow, style('.dashboard > p a').textDecorationLine);
      result.gauge = style('.score-ring', '::after').backgroundImage;
    }
    return result;
  }, { screen, cards: card[screen] });
}

function grade(s, width, a, b) {
  assert.equal(b.fixture, 'synthetic');
  for (const key of ['text', 'metrics', 'actions', 'width', 'colors']) {
    assert.deepEqual(b[key], a[key], s + ' changed ' + key + ' at ' + width);
  }
  assert(b.width <= width, s + ' overflow');
  if (s === 'coach') {
    assert.deepEqual(b.families, a.families);
    assert.deepEqual(b.geometry, a.geometry);
    return assert.equal(b.field, a.field);
  }
  assert(b.webfont, s + ' did not load the Noto Sans webfont');
  for (const [i, original] of a.families.entries()) {
    if (original.startsWith('Georgia')) assert.equal(b.families[i], original);
    else assert.equal(b.families[i].split(',')[0].replaceAll('"', ''), 'Noto Sans', s + ' ' + b.metrics[i]);
  }
  for (const value of ['rgb(11, 81, 54)', 'rgb(7, 61, 39)', ...['34','2','28','22'].map(n => 'rgba(201, 162, 75, 0.' + n + ')')]) {
    assert(b.field.includes(value), s + ' field missing ' + value);
  }
  if (!card[s]) return;
  assert.equal(b.header[0], 'rgb(247, 243, 233)');
  assert(b.header.slice(1).some(value => value.includes('rgba(18, 59, 38, 0.2)')), s + ' header rule');
  assert(b.cards.length);
  for (const c of b.cards) {
    assert.deepEqual(c.slice(0, 4), ['rgb(252, 251, 245)', 'rgb(22, 40, 29)', '18px',
      'rgba(0, 0, 0, 0.18) 0px 2px 4px 0px, rgba(0, 0, 0, 0.22) 0px 12px 26px 0px']);
    assert(c.slice(4).includes('1px solid rgba(255, 255, 255, 0.25)'), s + ' card edge ' + c);
  }
  if (s === 'profile') assert.equal(b.nav, undefined);
  else assert.deepEqual(b.nav, ['1px solid rgba(255, 255, 255, 0.16)', 'rgba(255, 255, 255, 0.14)',
    'rgb(255, 255, 255)', '14px', 'rgb(169, 201, 180)', '1px solid rgba(255, 255, 255, 0.2)']);
  if (s === 'home') {
    assert.deepEqual(b.logo, ['/assets/images/revitalized-logo-dark-approved-v69.png', 945, 285, width / 2]);
    assert.deepEqual(b.home, ['rgb(11, 90, 55)', 'rgb(255, 255, 255)', 'rgb(215, 237, 221)',
      'rgb(228, 241, 231)', 'rgb(169, 232, 195)', 'rgb(18, 59, 38)', 'rgb(110, 117, 104)',
      'rgb(11, 90, 55)', 'rgb(119, 128, 111)', 'rgb(255, 255, 255)', 'rgb(11, 90, 55)',
      'rgb(231, 225, 210)', 'rgba(255, 255, 255, 0.65)', 'rgba(0, 0, 0, 0.3) 0px 2px 10px 0px', 'underline']);
    assert(b.gauge.includes('rgb(191, 230, 204)'));
  }
}

// Chromium can resolve system-ui to an installed Noto Sans. Require real
// downloaded glyphs on the member pages, even on machines with that font.
async function renderedNoto(page) {
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    const { root } = await cdp.send('DOM.getDocument');
    const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: 'body *' });
    const indices = await page.evaluate(() => [...document.querySelectorAll('body *')].flatMap((el, i) => {
      if (!el.getClientRects().length || getComputedStyle(el).fontFamily.startsWith('Georgia')) return [];
      return [...el.childNodes].some(n => n.nodeType === 3 && /[a-z0-9]/i.test(n.data)) ? [i] : [];
    }));
    const rendered = await Promise.all(indices.map(async index => {
      const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId: nodeIds[index] });
      if (!fonts.length) return 0;
      assert(fonts.some(f => f.isCustomFont && f.familyName === 'Noto Sans'), JSON.stringify(fonts));
      return 1;
    }));
    const count = rendered.reduce((a, b) => a + b, 0);
    assert(count > 0, 'No rendered Noto Sans text');
    return count;
  } finally { await cdp.detach(); }
}

// After saving the real screenshots, isolate font metrics by removing only
// the new family declarations in this browser tab. The next case navigates away.
async function verifyLayout(page, original, actual) {
  const fixed = await page.evaluate(() => {
    function clearFamily(rules) {
      for (const rule of rules) {
        if (rule.style?.fontFamily === 'var(--rva-font)') rule.style.removeProperty('font-family');
        if (rule.cssRules) clearFamily(rule.cssRules);
      }
    }
    for (const sheet of document.styleSheets) {
      if (sheet.href && /\/(member-dock|intake)\.css$/.test(new URL(sheet.href).pathname)) clearFamily(sheet.cssRules);
    }
    return [...document.querySelectorAll('body *')].filter(x => x.getClientRects().length).map(x => {
      const r = x.getBoundingClientRect();
      return [r.x, r.y, r.width, r.height];
    });
  });
  assert.deepEqual(fixed, original.geometry, 'Non-font layout change at ' + page.url());
  return actual.geometry.filter((rect, i) => rect.some((v, j) => v !== fixed[i][j])).length;
}

// Compare the saved, unmodified capture to a temporary control with only
// the decorative layers switched off. Keep the sizing of the gradient layer.
async function goldPixels(page, screen, capture) {
  const sharp = require('sharp');
  const rgb = png => sharp(png).removeAlpha().raw().toBuffer();
  const { surfaces, band } = await page.evaluate(selector => {
    const surfaces = [...document.querySelectorAll(selector)].map(x => x.getBoundingClientRect().toJSON());
    const header = [...document.querySelectorAll('header')].find(el => el.offsetHeight);
    const band = header.getBoundingClientRect().bottom + (location.pathname.includes('intake') ? 16 : 0);
    return { surfaces, band };
  }, card[screen]);
  const override = await page.addStyleTag({ content: `
    body::before { background-image: none, none, none, linear-gradient(180deg, #0B5136, #073D27) !important; }
    nav:is(.rva-unified-dock,.rva-home-dock) { background-image: none !important; }
  ` });
  const control = await rgb(await page.screenshot({ animations: 'disabled' }));
  await override.evaluate(el => el.remove());
  const pixels = await rgb(capture);
  assert.equal(pixels.length, 813 * 1763 * 3);
  const rings = [[356, 150, 86], [356, 150, 72], [14, 706, 56], [416, 873, 120]];
  const hits = [0, 0, 0, 0];
  for (let i = 0; i < pixels.length; i += 3) {
    if (pixels[i] === control[i] && pixels[i+1] === control[i+1] && pixels[i+2] === control[i+2]) continue;
    const x = (i / 3 % 813 + 0.5) / 2.084, y = (Math.floor(i / 3 / 813) + 0.5) / 2.084;
    assert(y >= band - 1, screen + ' gold on header');
    // Exclude antialiased edges and the exterior of the 18px rounded corners.
    for (const r of surfaces) {
      const dx = Math.max(r.left + 18 - x, x - r.right + 18, 0);
      const dy = Math.max(r.top + 18 - y, y - r.bottom + 18, 0);
      assert(Math.hypot(dx, dy) >= 16, screen + ' gold on card');
    }
    const index = rings.findIndex(([cx, cy, r]) => Math.abs(Math.hypot(x-cx, y-cy) - r) < 2);
    assert(index >= 0, screen + ' stray decoration');
    hits[index]++;
  }
  if (screen === 'home') assert(hits.every(n => n > 0));
  return hits;
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.RVA_CHROMIUM_EXECUTABLE });
  try {
    const serve = api ? await Promise.all([before, after].map(deployFiles)) : [];
    const errors = [];
    const totals = {}, gold = {}, fonts = {};
    for (const width of [390, 320, 430, 768]) {
      const pair = [];
      for (const [index, deploy] of [before, after].entries()) {
        const origin = 'https://' + deploy + '--revitalizedacademy.netlify.app';
        const page = await browser.newPage({ viewport: { width, height: 846 }, deviceScaleFactor: width === 390 ? 2.084 : 1,
          hasTouch: true, isMobile: true, locale: 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce', serviceWorkers: 'block' });
        page.setDefaultTimeout(api ? 180000 : 30000);
        page.on('pageerror', e => errors.push(e.message));
        page.on('response', res => { if (!res.ok() && res.status() >= 400) errors.push(res.status() + ' ' + res.url()); });
        await page.route('**/*', async route => {
          const request = route.request(), url = new URL(request.url());
          try {
            assert(url.origin === origin && ['GET', 'HEAD'].includes(request.method()), 'Unexpected request ' + url.pathname);
            if (api) await serve[index](route, url);
            else await route.continue();
          } catch (e) {
            errors.push(e.message);
            console.error(e.message);
            await route.abort();
          }
        });
        pair.push({ page, origin });
      }
      const counts = totals[width] = {};
      fonts[width] = {};
      for (const [s, route] of Object.entries(width === 390 ? all : main)) {
        const states = await Promise.all(pair.map(({ page, origin }) => capture(page, origin, s, route)));
        grade(s, width, ...states);
        counts[s] = states[1].geometry.length;
        const rendered = s === 'coach' ? 0 : await renderedNoto(pair[1].page);
        if (width === 390 && (card[s] || ['populated', 'photo', 'details'].includes(s))) {
          for (const [i, { page }] of pair.entries()) {
            const shot = await page.screenshot({ path: path.join(output, i ? 'after' : 'before', s + '.png'), animations: 'disabled' });
            if (i && card[s]) gold[s] = await goldPixels(page, s, shot);
          }
        }
        const changed = await verifyLayout(pair[1].page, ...states);
        fonts[width][s] = { rendered, fontOnlyRectChanges: changed };
      }
      for (const { page } of pair) await page.close();
      console.log(width, Object.keys(counts).length, 'states,', Object.values(counts).reduce((a,b) => a+b), 'rectangles');
    }
    assert.deepEqual(errors, []);
    const report = { before, after, chromium: browser.version(), transport: api ? 'Deploy Files API' : 'CDN', counts: totals, fonts, gold, errors };
    fs.writeFileSync(path.join(output, 'checks.json'), JSON.stringify(report, null, 2) + '\n');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
