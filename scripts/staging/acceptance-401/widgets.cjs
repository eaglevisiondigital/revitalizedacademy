'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const login = require('./login.cjs');

module.exports = async function widgets(page, base, out) {
  const subject = '68141214-0000-4000-8000-000000000005';
  const contactName = 'Jamie Testgarden';
  const taskName = 'Follow up after Health & Hope Live';
  const rows = kind => page.locator('[data-office-results="' + kind + '"] li strong');
  const read = async kind => {
    const r = await page.waitForResponse(r => r.request().method() === 'GET' &&
      r.url().split('?')[0] === base + '/api/affiliate-office/' + kind);
    assert.equal(r.status(), 200);
    const result = await r.json();
    assert.equal(result.subject_user_id, subject);
    assert(result.data.items.length > 0);
    return result.data.items;
  };
  async function shot(name) {
    await page.locator('.rva-dashboard-splash:visible').first().waitFor({state:'hidden'});
    await page.waitForFunction(() => [...document.querySelectorAll('.affiliate-live img')]
      .filter(i=>i.getClientRects().length).every(i=>i.complete && i.naturalWidth > 0));
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.locator('[data-affiliate-status]').innerText(), '');
    assert.equal(new URL(page.url()).origin,base);
    await page.screenshot({path:path.join(out, name+'.png'),animations:'disabled',fullPage:true});
  }
  await page.setViewportSize({width:1500,height:1120});
  await page.goto(base + '/portal/',{waitUntil:'load'});
  await login(page,5);
  const [contacts,tasks] = await Promise.all([
    read('contacts'), read('tasks'),
    page.goto(base + '/portal/?workspace=affiliate#dashboard',{waitUntil:'domcontentloaded'})
  ]);
  const contact = contacts.find(c => c.first_name+' '+c.last_name === contactName);
  assert(contact && tasks.some(t=> t.contact_id === contact.id && t.title === taskName));
  await page.locator('.topbar-name').filter({hasText:'Jamie TEST Advocate'}).waitFor();
  await rows('contacts').filter({hasText:contactName}).first().waitFor();
  await rows('tasks').filter({hasText:taskName}).first().waitFor();
  await shot('2a-advocate-dashboard');
  const [referrals] = await Promise.all([
    read('contacts'), page.locator('.office-nav a[data-page="referrals"]').click()
  ]);
  assert(referrals.some(r=>r.id === contact.id));
  await page.waitForURL(url=>url.hash==='#referrals');
  await page.locator('.affiliate-contact-sections [data-office-results="contacts"] li strong')
    .filter({hasText:contactName}).first().waitFor();
  await page.locator('[data-affiliate-status]:empty').waitFor({state:'attached'});
  await page.mouse.move(0,0);
  await shot('2b-advocate-referrals');
  return {contacts:contacts.length,tasks:tasks.length,referralContacts:referrals.length};
};
