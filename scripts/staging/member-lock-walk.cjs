'use strict';

// Supply a private, network-scoped Chromium context with a synthetic TEST
// session. The positive walk signs it out locally. No admin key is needed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const sdk = require('../member-browser-sdk.cjs');
const ref = 'ferlxtisjxdvkjkgkqiy';
const api = 'https://' + ref + '.supabase.co';
const auth = api + '/auth/v1/user';
const gate = api + '/rest/v1/rpc/member_paid_access_allowed';
const key = 'sb-' + ref + '-auth-token';
const now = () => new Date().toISOString();

module.exports = async function memberLockWalk({context, origin, output, denied = false}) {
  assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
  fs.mkdirSync(output, {recursive:true});
  const account = await context.newPage();
  const member = await context.newPage();
  const viewport = member.viewportSize();
  assert.deepEqual(viewport, {width:390, height:844});
  const receipt = {
    start:now(), origin, project:ref, viewport, account:denied ? 'synthetic control without paid access' : 'synthetic full member',
    browser:context.browser().version(), sdk:sdk.asset, steps:[], images:{},
  };
  const lockCounts = () => member.evaluate(async name => {
    const counts = await navigator.locks.query();
    return Object.fromEntries(['held','pending'].map(group =>
      [group, counts[group].filter(l => l.name === name).length]));
  }, 'lock:' + key);
  const shot = async name => {
    const data = await member.screenshot({path:path.join(output,name), animations:'disabled',
      mask:[member.locator('#member-name, #member-avatar, input[type=email]')]});
    receipt.images[name] = createHash('sha256').update(data).digest('hex');
  };
  const step = async (label, route, selector, action, held = 1) => {
    const start = Date.now();
    // The page we are leaving can still have a background auth read in flight.
    // Accept only reads initiated by the new document, including on reload.
    const pending = new Set();
    let navigated = false;
    const document = origin + '/member/' + route + '/';
    const capture = request => {
      if (request.frame() !== member.mainFrame()) return;
      if (request.isNavigationRequest()) {
        navigated = request.url().split(/[?#]/)[0] === document;
        pending.clear();
      } else if (navigated && (request.url() === auth || request.url() === gate)) pending.add(request);
    };
    const response = (url, method) => member.waitForResponse(r =>
      r.url() === url && r.request().method() === method && pending.has(r.request()));
    member.on('request',capture);
    const [user, access] = await Promise.all([
      response(auth,'GET'), response(gate,'POST'), action(),
    ]).finally(()=>member.off('request',capture));
    assert.equal(user.status(), 200);
    const actor = await user.json();
    assert(actor.id && actor.email?.endsWith('@example.invalid'), 'Synthetic TEST account required');
    assert.equal(access.status(), 200);
    assert.equal(await access.json(), !denied);
    await member.waitForURL(url=>url.origin===origin && url.pathname==='/member/'+route+'/', {waitUntil:'domcontentloaded'});
    await member.locator(selector).waitFor();
    assert.equal(await member.locator('script[src="/'+sdk.asset+'"][integrity]').count(), 1);
    const locks = await lockCounts();
    assert.deepEqual(locks,{held, pending:0});
    receipt.steps.push({label, route, visible:selector, user:user.status(), memberAccess:!denied, locks, ms:Date.now()-start});
  };
  const tap = async (label,route,selector) => {
    const link = member.locator('nav a[href="/member/'+route+'/"]:visible').first();
    if (!await link.isVisible()) await member.locator('nav summary[aria-label="More"], .dock button[data-panel="more"]').first().tap();
    await step(label,route,selector,()=>link.tap());
  };
  const continueLookup = Promise.withResolvers();
  try {
    await account.goto(origin + '/member/');
    assert(await account.evaluate(({origin,api}) => {
      const env = window.RVA_ENV;
      return location.origin === origin && env?.appOrigin === origin && env?.supabaseUrl === api &&
        env.environment === 'local' && env.paymentMode === 'synthetic';
    },{origin,api}), 'Refuse non-TEST preview');
    if (denied) {
      await step('Open Home','app','#client-status',()=>member.goto(origin + '/member/app/'),0);
      const message = 'Your account will show the remaining steps for member access.';
      await member.getByText(message, {exact:true}).waitFor();
      assert.equal(await member.locator('#client-workspace').isVisible(),false);
      receipt.observed = message;
      await shot('03-control.png');
      receipt.end = now();
      fs.writeFileSync(path.join(output,'control.json'), JSON.stringify(receipt,null,2)+'\n');
      return receipt;
    }
    await account.locator('#refresh').waitFor();
    await step('Open Home','app','#client-workspace',()=>member.goto(origin + '/member/app/'),0);
    const skip = member.locator('#profile-photo-skip');
    if (await skip.waitFor({timeout:2500}).then(()=>true,()=>false)) await skip.tap();
    await account.bringToFront();
    // Wait at the network boundary, without changing the request or response.
    await account.route(auth, async route => {
      if (route.request().method() === 'GET') await continueLookup.promise;
      await route.fallback();
    });
    const pending = account.waitForRequest(r => r.url() === auth && r.method() === 'GET');
    await account.locator('#refresh').tap();
    await pending;
    receipt.accountRefresh = await lockCounts();
    assert.deepEqual(receipt.accountRefresh,{held:1,pending:0});
    await member.bringToFront();
    if (await skip.isVisible()) await skip.tap();
    await tap('Events','events','#schedule');
    await shot('01-events.png');
    await tap('Community','community','[data-walk-dock]');
    await tap('Events','events','#schedule');
    await tap('Learn','courses','#course-workspace');
    await tap('Program Library','program-library','#client-section-workspace');
    await tap('Home','app','#client-workspace');
    const control = await context.newCDPSession(member);
    await account.bringToFront();
    await control.send('Page.setWebLifecycleState',{state:'frozen'});
    await control.send('Page.setWebLifecycleState',{state:'active'});
    await member.bringToFront();
    await member.locator('#client-workspace').waitFor();
    receipt.afterThaw = await lockCounts();
    assert.deepEqual(receipt.afterThaw,{held:1,pending:0});
    await step('Reload after thaw','app','#client-workspace',()=>member.reload());
    await step('Browser Back','program-library','#client-section-workspace',()=>member.goBack());
    await shot('02-back.png');
    await tap('Home','app','#client-workspace');
    const lookup = account.waitForResponse(r => r.url() === auth && r.request().method() === 'GET');
    continueLookup.resolve();
    receipt.delayedLookup = (await lookup).status();
    assert.equal(receipt.delayedLookup,200);
    await account.locator('#refresh:enabled').waitFor();
    await member.waitForFunction(async name => !(await navigator.locks.query()).held.some(l=>l.name === name), 'lock:'+key);
    const logout = member.waitForResponse(r=>r.url() === api + '/auth/v1/logout?scope=local');
    await member.locator('.dock button[data-panel="more"]').tap();
    await member.locator('#client-sign-out').tap();
    receipt.logout = (await logout).status();
    assert.equal(receipt.logout,204);
    await member.waitForURL(origin+'/member/');
    await account.locator('#login-form').waitFor();
    await account.locator('#account-panel').waitFor({state:'hidden'});
    assert(await account.evaluate(key=>!localStorage.getItem(key),key));
    receipt.localLogoutClearedBoth = true;
    receipt.end = now();
    fs.writeFileSync(path.join(output,'walk.json'), JSON.stringify(receipt,null,2)+'\n');
    return receipt;
  } finally {
    continueLookup.resolve();
    await Promise.all([account.close(), member.close()]);
  }
};
