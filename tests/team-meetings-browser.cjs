'use strict';
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {open} = require('./founder-class-browser.cjs');
const {prepareMeetings,team} = require('./team-meetings-db.cjs');
const {db,role,staff,first} = require('./founder-recurrence-db.cjs');
async function run() {
  await prepareMeetings();
  const start = await first("to_char(current_date+1, 'YYYY-MM-DD') || 'T16:00'");
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium'});
  try {
    const rpc = async (name,args) => {
      if (name === 'hhl_team_schedule') return team(args.p_action,args.p_data);
      return staff(name,args);
    };
    for(const width of [390,1440]){
      await role(1);
      const page = await open(browser,width,'staff',rpc);
      page.setDefaultTimeout(6000);
      await page.evaluate(()=>location.hash='classes');
      await page.locator('#hhl-new-meeting').click();
      assert.ok(await page.locator('#hhl-session-form').isHidden());
      const form = page.locator('#hhl-class-form');
      const name = 'Planning '+width;
      await form.locator('[name=title]').fill(name);
      await form.locator('[name=eastern_start]').fill(start);
      await form.locator('[name=status]').selectOption('published');
      await form.locator('[name=audience]').selectOption('advocates');
      await form.getByText('Save meeting').click();
      await page.locator('#hhl-managed-meetings').getByText(name).waitFor();
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      await role(12);
      await page.getByRole('link',{name:'Team meetings',exact:true}).click();
      await page.locator('#hhl-team-list').getByText(name).waitFor();
      assert.ok(await page.locator('#hhl-class-form').isHidden());
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      await page.close();
      console.log(width+' owner scheduled a private advocate meeting and advocate opened the team schedule.');
    }
  } finally { await browser.close(); }
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>db.close());
