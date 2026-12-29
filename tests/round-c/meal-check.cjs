'use strict';

// The caller pins the commit, verifies the selected TEST actor and creates a
// context restricted to this preview and the corresponding Supabase TEST API.
// shot(locator, name) records the existing dialog, without changing its DOM.
const assert = require('node:assert/strict');
async function mealCheck(page, origin, shot, type='recipes') {
  assert.match(origin, /^https:\/\/(?:deploy-preview-\d+|[a-f0-9]{24})--revitalizedacademy\.netlify\.app$/);
  assert.equal(new URL(page.url()).origin, origin);
  const options = {waitUntil:'domcontentloaded'};
  const response = await page.goto(origin + '/portal/#content-library', options) || await page.reload(options);
  assert(response?.ok() && response.headers()['x-nf-request-id'], 'Missing hosted portal response');
  assert.equal(new URL(page.url()).origin, origin);
  assert(await page.evaluate(origin => {
    const c = window.RVA_ENV;
    return c?.environment === 'staging' && c.paymentMode === 'synthetic' &&
      c.supabaseUrl === 'https://ferlxtisjxdvkjkgkqiy.supabase.co' &&
      (c.appOrigin === origin || c.fallbackOrigins?.includes(origin));
  }, origin), 'Unexpected TEST environment');
  await page.locator('#portal-view.ra-shell-ready:not(.hidden)').waitFor();
  await page.waitForFunction(() => {
    const p = window.RA_PORTAL;
    return p?.currentUserId?.() && p.staffAccessStatus?.() === 'ready' &&
      !p.staffAgreementRequired?.() && Object.keys(p.permissions?.() || {}).length;
  });
  const staff = await page.evaluate(async () => {
    const p = window.RA_PORTAL;
    const {data, error} = await p.authClient.auth.getUser();
    return {
      synthetic: !error && data.user?.id === p.currentUserId() && /@example\.invalid$/i.test(data.user?.email),
      role: p.currentStaffRole() || 'staff', learningManage: p.hasPermission('learning.manage')
    };
  });
  assert(staff.synthetic, 'Synthetic signed-in staff identity could not be confirmed');
  assert(staff.learningManage, 'This staff seat lacks learning.manage, so New Content is unavailable');
  assert(['challenges','exercises','recipes'].includes(type));
  const panel = page.locator('#program-content-panel');
  if (!(await panel.isVisible())) {
    await page.locator('.ra-sidebar button[data-workspace="content-library"]:not([data-target])').click();
  }
  await panel.locator('[data-program-content="'+type+'"]').click();
  await panel.locator('#program-content-new').click();
  const dialog = page.locator('#program-content-modal[aria-hidden="false"] .program-content-dialog');
  await dialog.waitFor();
  try {
    assert.equal(await dialog.locator('#program-content-modal-title').innerText(), 'Create new content');
    assert.equal(await dialog.locator('#program-content-type').inputValue(), type);
    const base={staff,request:response.headers()['x-nf-request-id'],url:origin+'/portal/#content-library'};
    if(type==='challenges'){
      const goal=dialog.locator('#content-goal-type');
      const choices=await goal.locator('option').allTextContents();
      await goal.selectOption('metric');
      await dialog.locator('#content-target-key').waitFor();
      await shot(dialog,'c7-challenge-editor');
      return {...base,choices,fields:await dialog.locator('#program-content-dynamic-fields label > span').allTextContents()};
    }
    if(type==='exercises'){
      const field=dialog.locator('#content-video-url[type=url]');
      await field.scrollIntoViewIfNeeded();
      await shot(dialog,'c8-exercise-editor');
      await shot(field.locator('..'),'c8-demo-field');
      return {...base,video:await field.locator('..').innerText(),videoFiles:await dialog.locator('input[type=file][accept*=video]').count()};
    }
    const meal = dialog.getByRole('combobox', {name: 'Meal type', exact: true});
    await meal.waitFor();
    assert(await meal.isEnabled(), 'Meal type is disabled');
    const list = await meal.locator('option').evaluateAll(opts =>
      opts.map(o => ({value:o.value, label:o.label, enabled:!o.disabled && !o.hidden})));
    const matched = [];
    for (const label of ['Remedy','Desserts']) {
      const value = label.toLowerCase();
      if (!list.some(o => o.label === label && o.value === value && o.enabled)) continue;
      assert.deepEqual(await meal.selectOption({label}), [value]);
      assert.equal(await meal.inputValue(), value);
      assert.equal(await meal.locator('option:checked').textContent(), label);
      await meal.scrollIntoViewIfNeeded();
      await shot(dialog, 'd4-' + value);
      matched.push(label);
    }
    if (!matched.length) await shot(dialog, 'd4-missing');
    return {status:matched.length === 2 ? 'PASS' : 'FAIL', staff, list, matched,
      request:response.headers()['x-nf-request-id'], url:origin+'/portal/#content-library'};
  } finally {
    await dialog.locator('#program-content-cancel').click();
    await dialog.waitFor({state:'hidden'});
  }
}
module.exports = mealCheck;
module.exports.mealCheck = mealCheck;
