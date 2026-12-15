'use strict';
const assert = require('node:assert/strict');

module.exports = async ({login, shot, base}) => {
  const page = await login('owner');
  await page.goto(base+'/portal/#dashboard', {waitUntil:'domcontentloaded'});
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('#portal-view:not(.hidden) #staff-role').waitFor();
  await page.locator('#metrics-grid .metric-card').first().waitFor();
  await page.evaluate(() => document.fonts.ready.then(() => window.scrollTo({top:0,behavior:'instant'})));

  const quick = page.locator('.ra-dashboard-quick-actions');
  const labels = await quick.locator('.ra-quick-action:visible').allTextContents();
  assert.deepEqual(labels, ['Add Person','People Directory','Journey Pipeline','Team Calendar','Messages','Billing & Agreements']);
  const quickBox = await quick.boundingBox();
  const positions = {quickActionsBottom:quickBox.y + quickBox.height};
  for (const id of ['followup-title','tasks-title']) {
    const widget = page.locator('.dashboard-grid section[aria-labelledby="'+id+'"]');
    const box = await widget.boundingBox();
    assert(box.y >= positions.quickActionsBottom, 'Quick Actions must be above '+id);
    positions[id] = box.y;
  }
  // Include the staff header, shortcuts and both widget headings, excluding contact rows.
  const viewport = page.viewportSize();
  const bottom = await page.locator('.dashboard-grid .panel-heading').evaluateAll(headings =>
    Math.max(...headings.map(h => h.getBoundingClientRect().bottom)));
  try {
    await page.setViewportSize({width:viewport.width,height:Math.ceil(bottom)+6});
    await shot(page,'03-dashboard','Alex Testgarden → Operations Dashboard. All six Quick Actions appear above Follow-Up and Tasks.');
  } finally {
    await page.setViewportSize(viewport);
  }
  return {labels,positions};
};
