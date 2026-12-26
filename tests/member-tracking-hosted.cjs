'use strict';

// Call from a fresh Playwright page signed in as an authorized synthetic TEST
// member. The caller verifies the deployment receipt and supplies the page.
// No sign-in material, interception, storage injection or provider requests here.
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const path = require('node:path');

async function open(page, route) {
  const { origin } = new URL(page.url());
  assert.match(origin,/^https:\/\/(?:deploy-preview-[1-9]\d*|[a-f0-9]{24})--revitalizedacademy\.netlify\.app$/);
  const response = await page.goto(origin + route);
  assert.equal(response.status(),200);
  assert.equal(new URL(page.url()).origin,origin);
  const approved = await page.evaluate(() => {
    const env = window.RVA_ENV;
    return env?.environment === 'staging' && env.paymentMode === 'synthetic' &&
      env.supabaseUrl === 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
  });
  assert.ok(approved,'The TEST project is required');
  return response.headers()['x-nf-request-id'];
}

async function detox(page, evidence) {
  const id = 'TEST ' + randomUUID().slice(0,8);
  const request = await open(page,'/member/nutrition/detox/');
  const field = name => page.locator('[data-marker="'+name+'"]');
  const entry = field('entry');
  const row = kind => field('list').locator('article').filter({hasText:id + ' ' + kind});
  const capture = (locator, name) => locator.screenshot({path:path.join(evidence,'03-'+name+'.png')});
  for (const kind of ['bowel','urine']) {
    await field(kind).click();
    if (kind === 'bowel') {
      await entry.locator('[name=type]').selectOption('4');
      await entry.locator('[name=duration]').selectOption('1');
    } else {
      await entry.locator('[name=color]').press('Home');
      await entry.locator('[name=color]').press('ArrowRight');
      await entry.locator('[name=urineEase]').selectOption('1');
    }
    await entry.locator('textarea').fill(id + ' ' + kind);
    await capture(entry,kind);
    await entry.getByText('Save entry').click();
    await row(kind).waitFor();
  }
  await page.reload();
  await row('bowel').getByText(/Bristol type 4/).waitFor();
  await row('urine').getByText(/Pale yellow · Relaxed/).waitFor();
  await capture(field('list'),'reloaded');
  for (const period of ['Daily','Weekly','Monthly','Annual']) {
    await field('range').selectOption(period);
    await capture(field('frequency'),period);
  }
  for (const kind of ['urine','bowel']) {
    page.once('dialog',dialog=>dialog.accept());
    await row(kind).getByText('Delete').click();
    await field('status').filter({hasText:'Entry deleted.'}).waitFor();
    await row(kind).waitFor({state:'detached'});
  }
  await page.reload();
  await field('bowel').waitFor();
  assert.equal(await field('list').getByText(id,{exact:false}).count(),0);
  return { request, marker:id, reloaded:true, removed:true };
}

async function nutrition(page, evidence) {
  const name = 'TEST Apple ' + randomUUID().slice(0,8);
  const request = await open(page,'/member/nutrition/');
  const field = key => page.locator('[data-nutrition="'+key+'"]');
  const food = key => page.locator('[data-food="'+key+'"]');
  const personal = key => page.locator('[data-personal="'+key+'"]');
  const capture = (locator, key) => locator.screenshot({path:path.join(evidence,'04-'+key+'.png')});
  await personal('new-food').click();
  await personal('label-form').locator('[name=label]').fill(name);
  await personal('label-form').locator('[name=energy_kcal]').fill('50');
  await personal('label-form').getByText('Save custom food').click();
  await personal('label-form').waitFor({state:'detached'});
  await personal('new-food').waitFor();
  await field('quick-slots').getByText('Lunch',{exact:true}).click();
  await field('save-slot').click();
  const dialog = page.locator('.rvan-food-browser');
  await dialog.locator('[type=search]').fill(name);
  await food('categories').getByText('Vegetables & Fruits').click();
  const match = food('results').locator('article').filter({hasText:name});
  await match.waitFor();
  assert.equal(await food('slot').inputValue(),'lunch');
  await capture(dialog,'category');
  await match.getByText('Save meal').click();
  const saved = field('quick-items').getByText(name,{exact:false});
  await saved.waitFor();
  await capture(field('quick'),'lunch');
  await saved.click();
  const item = field('diary-list').locator('article').filter({hasText:name});
  await item.waitFor();
  await page.reload();
  await item.waitFor();
  const group = field('diary-list').locator('section').filter({hasText:name});
  await group.getByText('Lunch',{exact:true}).waitFor();
  await capture(group,'reloaded');
  await item.getByText('Remove').click();
  await field('diary-status').filter({hasText:'Entry removed.'}).waitFor();
  await field('saved-list').locator('article').filter({hasText:name}).getByText('Forget meal').click();
  await field('diary-status').filter({hasText:'Saved meal removed'}).waitFor();
  await personal('library').locator(':scope > summary').click();
  await personal('lists').getByText(/^My foods and recipes/).click();
  page.once('dialog',dialog=>dialog.accept());
  await personal('lists').locator('article').filter({hasText:name}).getByText('Remove',{exact:true}).click();
  await field('diary-status').filter({hasText:'Removed from your library'}).waitFor();
  await page.reload();
  await personal('new-food').waitFor();
  assert.equal(await page.locator('#nutrition-feature').getByText(name,{exact:false}).count(),0);
  return {request,food:name,reloaded:true,removed:true};
}

module.exports = {detox,nutrition};
