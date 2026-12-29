'use strict';
const assert = require('node:assert/strict');
module.exports = async function pricing({page,origin,proof}) {
  assert(/^https:\/\/(?:deploy-preview-[1-9]\d*|[a-f0-9]{24})--revitalizedacademy\.netlify\.app$/.test(origin));
  await page.goto(origin+'/portal/',{waitUntil:'domcontentloaded'});
  await page.locator('#portal-view.ra-shell-ready').waitFor();
  const staff=await page.evaluate(()=>window.RVA_ENV?.projectRef==='ferlxtisjxdvkjkgkqiy'&&window.RVA_ENV?.paymentMode==='synthetic'&&window.RA_PORTAL?.currentStaffRole?.());
  assert(staff);
  const receipt={origin,staff,steps:[]};
  const catalog=page.locator('.program-catalog-card').filter({hasText:'Holistic Foundations'}).first();
  const check=async (key,loc)=>{
    const label=(await loc.innerText()).replace(/\s+/g,' ');
    assert.match(label,/\$99\s*a month/i);
    assert.match(label,/\$267 for the first three months/);
    assert.doesNotMatch(label,/\$\s*89\b|89(?:\.00)?\s*\/month/i);
    await proof('pricing-'+key,page,loc);
    receipt.steps.push(key);
  };
  if(await catalog.isVisible())await check('staff-catalog',catalog);
  for(const width of [1370,390]){
    await page.setViewportSize({width,height:950});
    const response=await page.goto(origin+'/pricing/plans/',{waitUntil:'networkidle'});
    assert(response?.ok() && new URL(page.url()).origin===origin);
    assert(await page.evaluate(()=>window.RVA_ENV?.projectRef==='ferlxtisjxdvkjkgkqiy'&&window.RVA_ENV?.paymentMode==='synthetic'));
    await check(width+'-card',page.locator('#holistic-foundations'));
    await page.locator('#holistic-foundations summary').click();
    await check(width+'-billing',page.locator('#holistic-foundations .ra85-detail').first());
    await check(width+'-compare',page.locator('#compare .ra85-compare-row').first());
    await page.locator('#holistic-foundations a').click();
    await page.waitForURL(origin+'/pricing/enroll/');
    await check(width+'-enroll',page.locator('.ra-program-choice').first());
    const selector=page.locator('#holistic-billing-tier');
    for(const [id,word] of [['monthly_99','$99 a month'],['3_month','$267 for the first 3 months']]){
      await selector.selectOption('holistic_foundations_'+id);
      assert.equal(await selector.locator('option:checked').textContent(),word);
      await proof('pricing-'+width+'-tier-'+id,page,page.locator('#holistic-billing-tier-field'));
      receipt.steps.push(width+'-tier-'+id);
    }
    await page.locator('.ra-program-help a').click();
    await check(width+'-dialog', page.locator('[data-ra93-plan="holistic-foundations"]'));
  }
  return receipt;
};
