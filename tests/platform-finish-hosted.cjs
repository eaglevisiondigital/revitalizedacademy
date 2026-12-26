'use strict';

// Caller supplies a page already signed in with an approved fictional TEST role.
// Confirm the deploy revision and evidence path before calling this helper.
const assert = require('node:assert/strict');
const path = require('node:path');
const roles = {
  member: ['/member/app/', '#dashboard-greeting', '#journey-title', '#member-name'],
  owner: ['/portal/', '.portal-intro h1', '#metrics-grid .metric-card', '#metrics-title'],
  coach: ['/portal/#coaching', '.portal-intro h1', '.work-desk-panel #work-desk-title', '#work-desk-title'],
  advocate: ['/portal/?workspace=affiliate', '#advocate-workspace #page-title', '.affiliate-work-grid', '.affiliate-work-grid h2']
};

module.exports = async function finish(page, role, proof) {
  assert.ok(Object.hasOwn(roles, role));
  const [route, title, ready, accent] = roles[role];
  const {origin} = new URL(page.url());
  assert.match(origin, /^https:\/\/(?:deploy-preview-[1-9]\d*|[a-f0-9]{24})--revitalizedacademy\.netlify\.app$/);
  function testProject() {
    return window.RVA_ENV?.environment === 'staging' && window.RVA_ENV.paymentMode === 'synthetic'
      && window.RVA_ENV.supabaseUrl === 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
  }
  assert.ok(await page.evaluate(testProject), 'Only a signed-in TEST page can be used');
  const response = (await page.goto(origin + route)) ?? (await page.reload());
  assert.equal(response.status(), 200);
  await page.locator(title).first().waitFor();
  await page.locator(ready).first().waitFor();
  assert.equal(new URL(page.url()).origin, origin);
  assert.ok(await page.evaluate(testProject));
  if (role === 'coach' || role === 'owner') {
    assert.equal((await page.locator('#staff-role').textContent()).trim().toLowerCase(), role);
  }
  if (role === 'advocate') {
    await page.waitForFunction(() => [...document.styleSheets].some(s => s.href?.includes('/affiliate-office/office.css')));
  }
  await page.locator('.rva-dashboard-splash').first().waitFor({state:'hidden'});
  const rows = [];
  const oldSize = page.viewportSize();
  try {
    for (const width of [1440, 390]) {
      await page.setViewportSize({width,height:width>900?940:860});
      const check = await page.evaluate(async ([title,accent]) => {
        await document.fonts.ready;
        const links = document.querySelectorAll('link[href^="/css/platform-finish.css"]');
        const h = getComputedStyle(document.querySelector(title));
        const a = getComputedStyle(document.querySelector(accent));
        const visible = elements => Array.from(elements).filter(e=>e.getClientRects().length>0);
        const images = visible(document.images);
        await Promise.all(images.map(i=>i.decode()));
        return {stylesheet:links.length===1 && !!links[0].sheet, width:document.documentElement.scrollWidth,
          heading:h.fontFamily, color:h.color, phrase:a.fontStyle, accent:a.color,
          approved:images.some(img=>/approved/.test(img.currentSrc)&&img.naturalWidth>0)};
      },[title,accent]);
      assert.equal(check.width, width);
      assert.ok(check.stylesheet && check.approved);
      assert.match(check.heading,/Georgia/);
      assert.equal(check.color,'rgb(8, 61, 44)');
      assert.equal(check.phrase,'italic');
      const capture = state => page.screenshot({path:path.join(proof,'10-'+role+'-'+width+'-'+state+'.png'),animations:'disabled'});
      await capture('after');
      const restore = await page.evaluateHandle(() => {
        const link = document.querySelector('link[href^="/css/platform-finish.css"]');
        const next = link.nextSibling;
        const snapshot = () => JSON.stringify([document.body.textContent,
          Array.from(document.querySelectorAll('button,input,select,textarea,a,img,summary')).map(el =>
            [el.id,el.getAttribute('href'),el.getAttribute('src'),el.getAttribute('aria-label'),el.disabled])]);
        const styled = snapshot();
        link.remove();
        return async () => {
          const unchanged = styled === snapshot();
          await new Promise((resolve, reject) => {
            link.onload = () => resolve();
            link.onerror = () => reject(new Error('Could not restore finish'));
            document.head.insertBefore(link, next);
          });
          return unchanged;
        };
      });
      let unchanged;
      try { await capture('before'); }
      finally {
        unchanged = await restore.evaluate(run => run());
        await restore.dispose();
      }
      assert.ok(unchanged, 'Page content changed while comparing, wait for the dashboard to settle');
      rows.push({...check,unchanged});
    }
  } finally { if (oldSize && !page.isClosed()) await page.setViewportSize(oldSize); }
  return {role,route,request:response.headers()['x-nf-request-id'],rows};
};
