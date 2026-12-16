'use strict';
// Signed-in identities and class data are isolated fixtures. No purchase is attempted.
const {chromium} = require('playwright');
const path = require('node:path');
const assert = require('node:assert/strict');
const {open} = require('./founder-class-browser.cjs');
const {db,staff,role,plan,events,register} = require('./founder-recurrence-db.cjs');
const {setup,authorizeFixture,fixture} = require('./class-entitlements-db.cjs');
const title = 'Member movement';
async function capture(page,name){
  if(process.env.CLASS_PROOF_DIR) await page.screenshot({
    path:path.join(process.env.CLASS_PROOF_DIR,name+'-'+page.viewportSize().width+'.png'),
    mask:[page.locator('[name=zoom_url]')],maskColor:'#073D27'
  });
}
async function memberRPC(name,args){
  if (name==='my_member_events') return events();
  assert.equal(name,'register_my_group_class');
  return register({id:args.p_class_id,starts_at:args.p_starts_at});
}
async function run(){
  await setup();
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
  try {
    await staff('class-save',{...plan,title,description:'Protected session details'});
    const manager=await open(browser,390,'staff',staff);
    const edit=()=>manager.locator('.list-row').filter({hasText:title}).getByRole('button',{name:'Edit class'}).click();
    await edit();
    const form=manager.locator('#hhl-class-form');
    await form.locator('[name=class_type_id]').selectOption('new');
    await form.locator('[name=class_type_name]').fill('Movement');
    await form.locator('#hhl-type-view').selectOption('members');
    await form.locator('#hhl-type-join').selectOption('members');
    await form.locator('#hhl-purchase-required').check();
    assert.match(await form.locator('#hhl-purchase-hint').innerText(),/unavailable/);
    await form.locator('[type=submit]').click();
    await manager.locator('.list-row').filter({hasText:'Separate purchase'}).waitFor();
    await manager.reload();
    await edit();
    assert.equal(await form.locator('#hhl-purchase-required').isChecked(),true);
    assert.equal(await form.locator('#hhl-purchase-required').isDisabled(),true);
    await form.locator('#hhl-access').scrollIntoViewIfNeeded();
    await capture(manager,'staff');
    await manager.close();
    const [type]=(await staff('overview')).class_types;
    await authorizeFixture(type.id);
    for(const width of [390,1440]){
      await role(13);
      const member=await open(browser,width,'member',memberRPC);
      const card=member.locator('article').filter({hasText:title}).nth(1);
      await card.locator('summary').click();
      assert.equal(await card.locator('button').count(),0);
      assert.doesNotMatch(await card.textContent(),/Protected session details/);
      await card.getByRole('link',{name:'View class sales page'}).click();
      const buy=member.getByRole('link',{name:'Buy this class'});
      await buy.waitFor();
      assert.equal(await buy.getAttribute('href'),fixture);
      assert.match(await member.locator('#events').innerText(),/Fixture class details/);
      assert.equal(await member.evaluate(()=>document.documentElement.scrollWidth),width);
      await capture(member,'sales');
      const offer=member.url();
      const changed=new URL(offer);
      changed.searchParams.set('starts','2000-01-01');
      await member.goto(changed.href);
      await member.getByText('This class is unavailable.').waitFor();
      assert.equal(await buy.count(),0);
      await member.close();
      await role(12);
      const buyer=await open(browser,width,'member',memberRPC);
      await buyer.goto(offer);
      const registerButton=buyer.getByRole('button',{name:'Register for this class'});
      const joinButton=buyer.getByRole('button',{name:'Join on Zoom'});
      await buyer.locator('#events article').waitFor();
      assert.match(await buyer.locator('#events').innerText(),/Protected session details/);
      assert.equal(await buyer.getByRole('link',{name:'Buy this class'}).count(),0);
      if(width===390) await registerButton.click();
      await joinButton.waitFor();
      await buyer.reload();
      await joinButton.waitFor();
      await capture(buyer,'entitled');
      await buyer.close();
      console.log(width,'px: class sales page for nonbuyer and registration after verified access passed.');
    }
  } finally {await browser.close()}
}
run().catch(e=>{console.error(e.message,e.stack);process.exitCode=1}).finally(()=>db.close());
