'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');

module.exports = async function switchDashboards(page, base, out) {
  const owner = '68141214-0000-4000-8000-000000000001';
  const routes = {account:'/portal/', 'health-hope-live':'/portal/health-hope-live', advocate:'/portal/?workspace=affiliate'};
  const hhl = 'health-hope-live';
  const checks = [];
  const sessionURL = base + '/api/affiliate-office/session';
  async function inspect(current, shot, denied = false) {
    await page.waitForURL(url => url.origin === base && url.pathname + url.search === routes[current]);
    const header = page.locator('header:visible .dashboard-switcher');
    const links = header.locator('a[data-dashboard]');
    const expected = ['Owner', 'Health & Hope Live'];
    if (!denied) expected.push(current === 'advocate' ? 'Advocate' : 'Advocate Office');
    if (current === 'advocate') {
      for (const kind of ["tasks","contacts"]) await page.getByText("No "+kind+" to display.",{exact:true}).first().waitFor();
      await page.locator('.affiliate-live .office-heading strong').waitFor({state:'attached'});
      await page.waitForFunction(() => Array.from(document.styleSheets).some(s => s.href?.includes('/portal/affiliate-office/office.css') && s.cssRules.length));
    }
    await links.nth(expected.length - 1).waitFor({state:'attached'});
    await page.locator('.rva-dashboard-splash:visible').first().waitFor({state:'hidden'});
    await header.locator('summary').click();
    await links.last().waitFor();
    assert.deepEqual(await links.allTextContents(), expected);
    assert.deepEqual(await links.evaluateAll(els => els.map(el => el.getAttribute('href'))), Object.values(routes).slice(0, expected.length));
    assert.equal(await header.locator('[aria-current="page"]').getAttribute('data-dashboard'), current);
    assert.equal(await page.locator('#login-card:visible,#hhl-sign-in:visible').count(), 0);
    await page.mouse.move(1, 1);
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.allSettled([...document.images].filter(i => i.offsetWidth).map(i => i.decode()));
    });
    const box = await header.locator('nav').boundingBox();
    assert(box && box.x >= 0 && box.x + box.width <= page.viewportSize().width + 1 && box.y >= 0 && box.y + box.height <= page.viewportSize().height);
    assert.deepEqual(await links.allTextContents(), expected);
    await page.screenshot({path:path.join(out, shot + '.png'), animations:'disabled'});
    checks.push({shot, current, options:expected, deniedAdvocateSession:denied});
    return header;
  }
  await page.setViewportSize({width:1440, height:940});
  await page.goto(base + '/portal/');
  await require('./login.cjs')(page, 1);
  await page.goto(base + '/portal/');
  let menu = await inspect('account', '1a-owner');
  for (const [target, shot] of [[hhl,'1b-hhl'], ['advocate','1c-advocate'], [hhl,'1d-hhl-return']]) {
    const [response] = await Promise.all([
      page.waitForResponse(r => r.url().split('?')[0] === sessionURL && r.request().method() === 'GET'),
      menu.locator('a[data-dashboard="' + target + '"]').click()
    ]);
    assert.equal(response.status(), 200);
    assert.equal((await response.json()).subject_user_id, owner);
    menu = await inspect(target, shot);
  }
  // Negative control after real navigation. Deny this browser's Office request only.
  const pattern = url => url.origin + url.pathname === sessionURL;
  const deny = route => route.fulfill({status:403, json:{error:'denied'}});
  await page.route(pattern, deny);
  try {
    await Promise.all([
      page.waitForResponse(r => r.url().split('?')[0] === sessionURL && r.status() === 403),
      page.reload()
    ]);
    await inspect(hhl, '1e-hhl-denied', true);
  } finally {
    await page.unroute(pattern, deny);
  }
  return checks;
};
