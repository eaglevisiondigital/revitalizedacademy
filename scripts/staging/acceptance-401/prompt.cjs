'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
module.exports = async (page, base, out) => {
  const home = base + '/member/app/';
  await page.setViewportSize({width:1080,height:1000});
  await page.goto(base + '/member/');
  await require('./login.cjs')(page, 4);
  const card = page.locator('#member-intake');
  const shot = async name => {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({path:path.join(out,'3-' + name + '.png')});
  };
  const read = async target => {
    const [summary, document] = await Promise.all([
      target.waitForResponse(r => r.url().endsWith('/rpc/member_health_questions') &&
        r.request().method() === 'POST' && r.request().postDataJSON().op === 'summary' && r.ok()),
      target.goto(home)
    ]);
    assert(document.ok() && target.url() === home);
    const data = await summary.json();
    console.log(data.items, data.roadmap_state, data.profile_complete);
    assert(data.standalone && data.items, 'Expected the standalone TEST profile');
    await target.locator('#member-intake').waitFor();
    await target.waitForFunction(() => {
      const el = window.document.querySelector('.rva-dashboard-splash');
      return !el || getComputedStyle(el).visibility === 'hidden' || Number(getComputedStyle(el).opacity) < .01;
    });
    await target.waitForLoadState('networkidle', {timeout:5000}).catch(()=>{});
    if (await target.locator('#profile-photo-skip').isVisible()) {
      if (target === page) await shot('photo');
      await target.locator('#profile-photo-skip').click();
    }
    return data.items;
  };
  const before = await read(page);
  const current = card.locator('form');
  assert(Object.values(before).includes('pending'), 'TEST member needs an unanswered measurement');
  const metric = await current.getAttribute('data-metric');
  assert.equal(before[metric], 'pending');
  const skip = card.getByRole('button', {name:'Skip for now', exact:true});
  await skip.click({trial:true});
  await shot('prompt');
  const writes = [];
  const track = req => {
    if (!['OPTIONS','GET','HEAD'].includes(req.method())) writes.push(new URL(req.url()).pathname);
  };
  page.on('request', track);
  await skip.click();
  await card.locator('#member-intake-status').filter({hasText:'skipped for now. You can add it later.'}).waitFor();
  const active = () => current.evaluateAll(forms => forms[0]?.dataset.metric ?? null);
  const next = await active();
  assert.notEqual(next, metric);
  assert.deepEqual(await page.evaluate(() => JSON.parse(sessionStorage.getItem('rva:profile:deferred:68141214-0000-4000-8000-000000000004'))),[metric]);
  await shot('dismissed');
  page.off('request', track);
  assert.deepEqual(writes, []);
  assert.deepEqual(await read(page), before);
  assert.equal(await active(),next);
  const fresh = await page.context().newPage();
  try {
    assert.deepEqual(await read(fresh),before);
    assert.equal(await fresh.locator('#member-intake-step form').getAttribute('data-metric'), metric);
  } finally { await fresh.close(); }
  console.log('Member Home',metric,'→',next,'after skip and reload. No write requests. New tab shows',metric,'again. TEST summary items unchanged.');
};
