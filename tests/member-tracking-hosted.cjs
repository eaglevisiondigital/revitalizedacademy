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
  const request = await open(page,'/member/nutrition/');
  const field = key => page.locator('[data-nutrition="'+key+'"]');
  const food = key => page.locator('[data-food="'+key+'"]');
  const capture = (locator, key) => locator.screenshot({path:path.join(evidence,'04-'+key+'.png')});
  await field('quick-slots').getByText('Lunch',{exact:true}).click();
  await capture(field('quick'),'lunch');
  await field('browse').click();
  const dialog = page.locator('.rvan-food-browser');
  assert.equal(await food('slot').inputValue(),'lunch');
  const filters = food('categories').getByRole('button');
  assert.equal(await filters.count(),13);
  const catalog = food('results').locator('article[data-catalog-id]');
  // Start with the member's existing diary options. Some deployments only
  // return catalog rows after a query, so try the displayed suggestions too.
  let category;
  for (const useSuggestion of [false,true]) {
    for (const filter of (await filters.all()).slice(2)) {
      await dialog.locator('[type=search]').clear();
      await filter.click();
      if (useSuggestion) {
        await food('ideas').getByRole('button').first().click();
        await dialog.getByText('Searching…',{exact:true}).waitFor({state:'hidden'});
      }
      if (await catalog.count()) {
        category = await filter.textContent();
        break;
      }
    }
    if (category) break;
  }
  assert.ok(category,'No categorized diary foods or recipes were available to this TEST member');
  const source = await catalog.first().getAttribute('data-catalog-id');
  assert.match(source,/^(?:recipe:)?[0-9a-f-]{36}$/i);
  const name = (await catalog.first().getByText('Quick add').getAttribute('aria-label')).slice('Quick add '.length);
  const search = dialog.locator('[type=search]');
  await search.fill(name.split(' · ').at(-1).slice(0,80));
  await search.press('Enter');
  const match = food('results').locator('article[data-catalog-id="'+source+'"]');
  await match.waitFor();
  await capture(dialog,'category');
  const endpoint = 'https://ferlxtisjxdvkjkgkqiy.supabase.co/rest/v1/rpc/log_my_client_nutrition_item';
  const [write] = await Promise.all([
    page.waitForResponse(res=>res.url().split('?')[0]===endpoint && res.request().method()==='POST'),
    match.getByText('Quick add').click(),
  ]);
  assert.ok(write.ok(),'Diary write failed');
  const id = await write.json();
  assert.match(id,/^[0-9a-f-]{36}$/i);
  const args = write.request().postDataJSON();
  assert.equal(args.p_source_type,source.startsWith('recipe:') ? 'recipe' : 'food');
  assert.equal(args.p_source_id,source.split(':').at(-1));
  assert.equal(args.p_meal_slot,'lunch');
  assert.equal(args.p_quantity,1);
  // Only remove this exact insertion, even if Lunch already contains the same food.
  const item = page.locator('[data-entry-id="'+id+'"]');
  const group = field('diary-list').locator('section').filter({has:item});
  await item.waitFor();
  await page.reload();
  await item.waitFor();
  await group.getByRole('heading',{name:'Lunch',exact:true}).waitFor();
  await capture(group,'reloaded');
  await item.getByText('Remove').click();
  await field('diary-status').filter({hasText:'Entry removed.'}).waitFor();
  await page.reload();
  await page.locator('[data-nutrition="browse"]:enabled').waitFor();
  assert.equal(await item.count(),0);
  return {request,category,food:name,sourceType:args.p_source_type,reloaded:true,removed:true};
}

module.exports = {detox,nutrition};
