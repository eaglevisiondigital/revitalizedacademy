'use strict';
// Local Chromium + disposable SQL. The shared harness intercepts all requests.
const assert = require('node:assert/strict');
const {mkdirSync} = require('node:fs');
const {join} = require('node:path');
const {chromium} = require('playwright');
const {open, shot} = require('./founder-class-browser.cjs');
const {prepareGroups} = require('./class-groups-db.cjs');
const {db, role, first, staff, events, register, zoom, plan} = require('./founder-recurrence-db.cjs');

const out = join(__dirname, '../docs/engineering/class-groups');
const title = 'Balance for kids';
const openTitle = 'Open stretch';
const memberRPC = (name, args) => {
  if (name === 'my_member_events') return events();
  const row = {id:args.p_class_id, starts_at:args.p_starts_at};
  if (name === 'register_my_group_class') return register(row);
  assert.equal(name, 'my_class_zoom');
  return zoom(row);
};

async function run() {
  mkdirSync(out, {recursive:true});
  await prepareGroups();
  const start = await first("to_char(current_date+3, 'YYYY-MM-DD') || 'T16:00'");
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium'});
  try {
    for (const width of [1440, 390]) {
      const capture = (page, name, selector) => {
        const path = join(out, name + '-' + width + '.png');
        const offset = selector === '#hhl-access' && width === 390 ? -26 : -90;
        return selector ? shot(page, selector, path, offset) : page.screenshot({path, animations:'disabled'});
      };
      const groupName = width === 1440 ? 'Junior movement' : 'Junior balance';
      const rpcActions = [];
      const staffRPC = async (name, args) => {
        if (name !== 'hhl_event_operations') return staff(name, args);
        rpcActions.push(args.p_action);
        const result = await staff(args.p_action, args.p_data);
        if (args.p_action === 'overview') {
          // The local HHL fixture only implements the class portion of overview.
          return {...result,settings:{},review_count:0,sessions:[],can_manage:true};
        }
        return result;
      };
      await db.exec('reset role; delete from private.hhl_group_classes; set role authenticated');
      await role(1);
      await staff('class-save',{title:openTitle,eastern_start:start,repeat:'weekly',status:'published',minutes:30});
      const page = await open(browser,width,'staff',staffRPC);
      page.setDefaultTimeout(7000);
      // Use the static preview RPC path as well as the normal overview route.
      // The fixture client above never accesses the hosted project.
      await page.evaluate(() => {
        window.RVA_PUBLIC_CONFIG.hhlClassGroupsPreview = true;
        window.RVA_PUBLIC_CONFIG.supabaseUrl = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
      });
      await page.locator('#hhl-staff-refresh').click();
      await page.getByText('Event history loaded.').waitFor();
      const form = page.locator('#hhl-class-form');
      const field = name => form.locator('[name="' + name + '"]');
      await field('title').fill(title);
      await field('eastern_start').fill(start);
      await field('status').selectOption('published');
      await field('zoom_url').fill(plan.zoom_url);
      await form.locator('#hhl-edit-groups').click();
      const modal = page.locator('#hhl-groups');
      await modal.getByLabel('New group name').fill(groupName);
      await modal.getByRole('button',{name:'Create group'}).click();
      await modal.getByText('No members yet.').waitFor();
      await modal.getByLabel('Find an account').fill('Ril');
      await modal.getByRole('button',{name:'Search'}).click();
      await modal.getByRole('button',{name:/Add Riley Test/}).click();
      await modal.getByText('Member added.',{exact:false}).waitFor();
      await modal.getByLabel('Find an account').fill('');
      await modal.getByRole('button',{name:'Search'}).click();
      await modal.getByRole('button',{name:/Add Jordan Test/}).waitFor();
      await modal.getByRole('button',{name:/Remove Riley Test/}).waitFor();
      assert.equal(await modal.evaluate(el => el.scrollWidth <= el.clientWidth),true);
      await capture(page,'roster');
      await modal.locator('#hhl-group-use').click();
      assert.equal(await field('title').inputValue(),title);
      assert.equal(await field('group_id').locator(':checked').textContent(),groupName);
      await capture(page,'link','#hhl-access');
      await form.getByRole('button',{name:'Save class'}).click();
      const row = page.locator('#hhl-classes .list-row').filter({hasText:groupName});
      await row.getByRole('button',{name:'Edit class'}).click();
      assert.equal(await field('group_id').locator(':checked').textContent(),groupName);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),width);
      await capture(page,'saved','#hhl-classes-title');
      await field('group_id').selectOption('');
      assert.equal(await form.evaluate(f => f.checkValidity()),false);
      await row.getByRole('button',{name:'Edit class'}).click();
      assert.equal(await form.evaluate(f => f.checkValidity()),true);
      for (const action of ['overview','group-create','group-add','group-roster','class-save']) assert.ok(rpcActions.includes(action));
      await page.close();

      for (const actor of [13,2]) {
        await role(actor);
        const member = await open(browser,width,'member',memberRPC);
        await member.locator('[data-kind=class]').click();
        await member.getByText(openTitle).first().waitFor();
        const restricted = member.locator('article').filter({hasText:title});
        if (actor === 13) {
          assert.equal(await restricted.count(),0);
          await capture(member,'nonmember','#schedule');
        } else {
          await restricted.locator('summary').click();
          await restricted.getByRole('button',{name:'Register for this class'}).click();
          await restricted.getByText('You’re registered for this class.').waitFor();
          await restricted.getByText('Join on Zoom').waitFor();
          await capture(member,'member','article:has-text("' + title + '")');
        }
        await member.close();
      }

      await role(1);
      const owner = await open(browser,width,'staff',staffRPC);
      await owner.locator('#hhl-manage-groups').click();
      await owner.locator('#hhl-group-picker').selectOption({label:groupName});
      await owner.locator('#hhl-group-links').getByText(title,{exact:false}).waitFor();
      owner.once('dialog',confirm => confirm.accept());
      await owner.getByRole('button',{name:/Remove Riley Test/}).click();
      await owner.getByText('Member removed.',{exact:false}).waitFor();
      await owner.getByText('No members yet.').waitFor();
      await capture(owner,'removed');
      await owner.keyboard.press('Escape');
      await owner.waitForFunction(() => !document.getElementById('hhl-group-candidates').childElementCount);
      await owner.close();
      await role(2);
      assert.equal((await events()).some(item => item.title === title),false);
      console.log(width,'group creation, search, assignment, class save/reopen, denied outsider, member registration and revocation passed');
    }
  } finally {await browser.close();}
}
run().catch(error => {console.error(error.message,error.where,error.stack);process.exitCode=1;}).finally(() => db.close());
