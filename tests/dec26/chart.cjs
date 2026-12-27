'use strict';
const assert=require('node:assert/strict');
module.exports=async function chart({page,origin,shot}){
  const response=await page.goto(origin+'/portal/?matrix=example');
  assert(response.ok());
  const sample=page.locator('[data-example-chart]');
  await sample.waitFor();
  const expected=['Cellular Hydration','Cellular Detoxification','Cellular Nourishment','Cellular Regeneration'];
  assert(await page.evaluate(()=>window.RA_PORTAL?.currentStaffRole?.()==='owner'));
  const order=await sample.locator('[data-v4-principle]').evaluateAll(groups=>groups.map(el=>el.dataset.v4Principle));
  assert.deepEqual(order,expected);
  const colors=await sample.locator('[data-v4-principle] h4').evaluateAll(headings=>headings.map(el=>getComputedStyle(el).backgroundColor));
  assert.deepEqual(colors,['rgb(255, 245, 152)','rgb(246, 180, 184)','rgb(167, 228, 246)','rgb(217, 188, 226)']);
  assert.equal(await sample.locator('[data-v4-segment]').count(),12);
  assert.doesNotMatch(await sample.innerText(),/Wise Budgeting is a separate planning score/);
  assert.equal(await sample.locator('.v4-scale').textContent(),'Low · 050100 · High');
  for(const width of [1440,390]){
    await page.setViewportSize({width,height:width===390?2400:1250});
    assert(await sample.evaluate(root=>root.scrollWidth<=root.clientWidth+1));
    await shot('08-example-'+width,sample);
  }
  await sample.locator('[data-v4-score="wise_budgeting"]').click();
  assert.match(await sample.getByRole('status').innerText(),/Wise Budgeting · 12 out of 100/);
  await sample.getByRole('button',{name:'Close example'}).click();
  await sample.waitFor({state:'detached'});
  return {role:'owner',fixture:'fictional scores',founderCase:false,order,colors,request:response.headers()['x-nf-request-id']};
};
