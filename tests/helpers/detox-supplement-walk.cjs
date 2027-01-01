'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const {backend, origin465} = require('./detox-nutrition-test.cjs');

// Use a real reference food on one disposable member. No new intake,
// prescription or measurements are created by the Detox panel itself.
module.exports = async function supplements(a,b,folder,receipt,date) {
  const {origin,members} = receipt;
  assert(origin === origin465 || origin === 'http://127.0.0.1:4197');
  const run = members[0].match(/^rva-tracking-([a-f0-9-]{36})-0@example\.invalid$/)?.[1];
  assert(run && members[1] === 'rva-tracking-' + run + '-1@example.invalid');
  const page = origin + '/member/detox/?date=' + date;
  const panel = p => p.locator('[data-marker="supplements"]');
  const response = (p,name) => p.waitForResponse(r => r.request().method()==='POST' &&
    r.url().split('?')[0] === backend+'/rest/v1/rpc/'+name);
  const shot = (locator,name) => locator.screenshot({path:path.join(folder,name+'.png'),animations:'disabled',
    style:'.rvan-masthead, #nutrition-dock { visibility:hidden !important }'});
  const report = receipt.supplement = {date};
  const gate = await a.goto(page);
  assert(gate.ok() && a.url() === page);
  report.request = gate.headers()['x-nf-request-id'];
  if (origin === origin465) assert(report.request);
  await panel(a).getByText('No supplements logged for this day.').waitFor();
  const buttons = a.locator('[data-marker="add"]');
  assert.deepEqual(await buttons.locator('b').allTextContents(),['💩 +1','🚽 +1']);
  await shot(buttons,'marker-actions');
  const [search] = await Promise.all([
    response(a,'browse_my_usda_foods'),a.locator('[data-marker="log-supplement"]').click()
  ]);
  assert(search.ok());
  assert.equal(a.url(),origin+'/member/nutrition/?date='+date+'&slot=supplement#food-search');
  const dialog = a.locator('.rvan-food-browser');
  assert.equal(await dialog.locator('[data-food=slot]').inputValue(),'supplement');
  assert.equal(await dialog.locator('[aria-pressed=true]').innerText(),'Supplements');
  assert.equal(await a.locator('[data-bowel]').count(),0);
  const row = dialog.locator('[data-fdc-id="173177"]');
  await row.waitFor();
  report.result = await row.innerText();
  assert.match(report.result,/whey protein powder isolate/i);
  const [added] = await Promise.all([
    response(a,'log_my_client_nutrition_snapshot'),row.locator('button:last-child').click()
  ]);
  assert(added.ok());
  assert.equal(added.request().postDataJSON().p_meal_slot,'supplement');
  assert.equal(added.request().postDataJSON().p_log_date,date);
  const id = await added.json();
  assert(/^[0-9a-f-]{36}$/.test(id));
  report.id = id;
  const saved = a.locator('[data-entry-id="'+id+'"]');
  await saved.waitFor();
  await a.locator('[data-nutrition=to-detox]').click();
  await panel(a).getByText(/whey protein powder isolate/i).waitFor();
  assert.equal(a.url(),page);
  report.shown = await panel(a).innerText();
  await shot(panel(a),'supplement');
  await b.goto(page);
  await panel(b).getByText('No supplements logged for this day.').waitFor();
  report.isolated = true;
  await a.locator('[data-marker=diary]').click();
  const [removed] = await Promise.all([response(a,'delete_my_client_nutrition_item'),saved.getByText('Remove').click()]);
  assert(removed.ok());
  await a.locator('[data-nutrition=browse]:enabled').waitFor();
  assert.equal(await saved.count(),0);
  await a.locator('#nutrition-dock').getByRole('link',{name:'Detox',exact:true}).click();
  await a.locator('[data-marker="start"]').waitFor();
  assert.equal(a.url(),origin+'/member/detox/');
  const guides = a.getByRole('link',{name:'Assigned guides'});
  assert.equal(await guides.getAttribute('href'),'/member/courses/?view=detox');
  await a.getByRole('link',{name:'Drainage Markers Assessment'}).click();
  assert.equal(a.url(),origin+'/member/detox/#check-in');
  report.dock = a.url();
  await a.goto(page);
  await panel(a).getByText('No supplements logged for this day.').waitFor();
  report.removedAfterReload = true;
};
