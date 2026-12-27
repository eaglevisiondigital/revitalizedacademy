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
  if (role === 'member') {
    // The dashboard renders the mission independently from the member
    // summary. A visible mission alone does not mean the greeting is ready.
    await page.waitForFunction(() => ['streak-unit','level-status'].every(id=>{
      const el = document.getElementById(id);
      return el && (el.hidden || !el.textContent.includes('Loading'));
    }));
  }
  if (role === 'coach') {
    // Both headings are part of the initial HTML. The counters only appear
    // after the signed-in reads have rendered, including for an empty queue.
    await page.locator('#companion-summary .companion-stat').first().waitFor({state:'attached'});
    await page.locator('#work-desk-stats .work-stat').first().waitFor();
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
      // The staff dashboard starts several independent reads on timers.
      // Keep the full text and control comparison in the browser, including
      // during the first screenshot. Never put account details in the log.
      const baseline = await page.evaluateHandle(async role => {
        const snapshot = () => JSON.stringify([document.body.textContent,
          Array.from(document.querySelectorAll('button,input,select,textarea,a,img,summary')).map(el =>
            [el.id,el.getAttribute('href'),el.getAttribute('src'),el.getAttribute('aria-label'),el.disabled])]);
        const started = performance.now();
        let stableSince = started, styled = snapshot();
        const quiet = role === 'coach' || role === 'owner' ? 1000 : 300;
        while (performance.now() - stableSince < quiet) {
          await new Promise(resolve => setTimeout(resolve, 100));
          const current = snapshot();
          const pending = role === 'coach' && [...document.querySelectorAll(
            '#companion-review-list .empty-state, #work-desk-list .empty-state'
          )].some(el => /^Loading/i.test(el.textContent.trim()));
          if (pending || styled !== current) stableSince = performance.now();
          if (performance.now() - started > 9000) throw Error('Dashboard did not settle');
          styled = current;
        }
        return () => styled === snapshot();
      }, role);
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
      if (check.width !== width) {
        const overflow = await page.evaluate(() => ['.office-topbar','.dashboard-grid','.work-desk-panel',
          '.companion-panel','.journey-pipeline-panel','.ra-dashboard-quick-actions'].filter(selector =>
            [...document.querySelectorAll(selector)].some(el => el.scrollWidth > el.clientWidth + 1)));
        console.warn('Dashboard width mismatch', {role, width, actual:check.width, overflow});
      }
      assert.equal(check.width, width);
      assert.ok(check.stylesheet && check.approved);
      assert.match(check.heading,/Georgia/);
      assert.equal(check.color,'rgb(8, 61, 44)');
      assert.equal(check.phrase,'italic');
      const capture = state => page.screenshot({path:path.join(proof,'10-'+role+'-'+width+'-'+state+'.png'),animations:'disabled'});
      await capture('after');
      const restore = await page.evaluateHandle(unchanged => {
        const link = document.querySelector('link[href^="/css/platform-finish.css"]');
        const next = link.nextSibling;
        link.remove();
        return async () => {
          const same = unchanged();
          await new Promise((resolve, reject) => {
            link.onload = () => resolve();
            link.onerror = () => reject(new Error('Could not restore finish'));
            document.head.insertBefore(link, next);
          });
          return same && unchanged();
        };
      }, baseline);
      let unchanged;
      try { await capture('before'); }
      finally {
        unchanged = await restore.evaluate(run => run());
        await restore.dispose();
        await baseline.dispose();
      }
      if (!unchanged) console.warn('Dashboard changed during screenshot comparison', {role, width});
      assert.ok(unchanged, 'Page content changed while comparing, wait for the dashboard to settle');
      rows.push({...check,unchanged});
    }
  } finally { if (oldSize && !page.isClosed()) await page.setViewportSize(oldSize); }
  return {role,route,request:response.headers()['x-nf-request-id'],rows};
};
