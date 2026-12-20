'use strict';
// Local Chromium + disposable SQL. The shared harness intercepts all requests.
const assert = require('node:assert/strict');
const {mkdirSync} = require('node:fs');
const {join} = require('node:path');
const {chromium} = require('playwright');
const {open, shot} = require('./founder-class-browser.cjs');
const {prepareMeetings,team} = require('./team-meetings-db.cjs');
const {db, role, first, staff, events, register, zoom, plan} = require('./founder-recurrence-db.cjs');

const out = process.env.RVA_GROUP_SCREENSHOTS || join(__dirname, '../.staging-private/class-groups');
const title = 'Balance for kids';
const openTitle = 'Open stretch';
const meeting = 'Plan our next walk';
const draft = 'Review walking goals';
const memberRPC = (name, args) => {
  if (name === 'my_member_events') return events();
  const row = {id:args.p_class_id, starts_at:args.p_starts_at};
  if (name === 'register_my_group_class') return register(row);
  assert.equal(name, 'my_class_zoom');
  return zoom(row);
};

async function run() {
  mkdirSync(out, {recursive:true});
  await prepareMeetings();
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
      const groupType = 'Walking club';
      const groupLabel = groupName + ' · ' + groupType;
      const meetingType = width === 1440 ? 'Club check-in' : 'Goal review';
      const rpcActions = [];
      const staffRPC = async (name, args) => {
        if (name === 'hhl_team_schedule') return team(args.p_action,args.p_data);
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
      await page.evaluate(() => location.hash = 'classes');
      await page.locator('#hhl-new-meeting').waitFor();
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
      assert.equal(await modal.locator('#hhl-create-group').evaluate(f => f.checkValidity()),false);
      await modal.locator('#hhl-group-type').fill(groupType);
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
      await modal.locator('#hhl-group-use').scrollIntoViewIfNeeded();
      await capture(page,'roster');
      await modal.locator('#hhl-group-use').click();
      assert.equal(await field('title').inputValue(),title);
      const groupId = await field('group_id').inputValue();
      assert.ok(groupId);
      assert.equal(await field('group_id').locator(':checked').textContent(),groupLabel);
      await capture(page,'link','#hhl-access');
      await form.getByRole('button',{name:'Save class'}).click();
      const row = page.locator('#hhl-classes .list-row').filter({hasText:groupName});
      await row.getByRole('button',{name:'Edit class'}).click();
      assert.equal(await field('group_id').inputValue(),groupId);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),width);
      await capture(page,'saved','#hhl-classes-title');
      await field('group_id').selectOption('');
      assert.equal(await form.evaluate(f => f.checkValidity()),false);
      await row.getByRole('button',{name:'Edit class'}).click();
      assert.equal(await form.evaluate(f => f.checkValidity()),true);

      // Create the type once, then reuse it on a draft in the same group.
      for (const name of [meeting,draft]) {
        await form.locator('[type=reset]').click();
        await field('title').fill(name);
        await field('eastern_start').fill(start.slice(0,11)+(name===meeting?'17:30':'18:30'));
        await field('group_id').selectOption(groupId);
        if (name === meeting) {
          await field('status').selectOption('published');
          await field('class_type_id').selectOption('new');
          await form.locator('#hhl-type-kind').selectOption('meeting');
          await field('class_type_name').fill(meetingType);
          await form.locator('#hhl-type-view').selectOption('members');
          await form.locator('#hhl-type-join').selectOption('members');
          await capture(page,'meeting-type','#hhl-access');
        } else {
          await field('class_type_id').selectOption({label:'Meeting · ' + meetingType});
        }
        await form.getByRole('button',{name:'Save member meeting'}).click();
        const saved = page.locator('#hhl-classes .list-row').filter({hasText:name});
        await saved.getByRole('button',{name:'Edit member meeting'}).click();
        assert.equal(await field('group_id').inputValue(),groupId);
        assert.equal(await field('class_type_id').locator(':checked').textContent(),'Meeting · ' + meetingType);
      }
      for (const action of ['overview','group-create','group-add','group-roster','class-save']) assert.ok(rpcActions.includes(action));
      await page.locator('#hhl-new-meeting').click();
      assert.ok(await form.locator('#hhl-access').isHidden());
      assert.ok(await page.locator('#hhl-manage-groups').isDisabled());
      assert.ok(await form.evaluate(f => {
        const fields = new FormData(f);
        return fields.has('audience') && !fields.has('group_id') && !fields.has('class_type_id');
      }));
      await page.close();

      for (const actor of [13,2]) {
        await role(actor);
        const member = await open(browser,width,'member',memberRPC);
        member.setDefaultTimeout(7000);
        await member.locator('[data-kind=class]').click();
        await member.getByText(openTitle).first().waitFor();
        const restricted = member.locator('article').filter({hasText:title});
        const meetingCard = member.locator('article').filter({hasText:meeting});
        assert.equal(await meetingCard.count(),actor===2?1:0);
        assert.equal(await member.getByText(draft).count(),0);
        assert.doesNotMatch(await member.locator('#schedule').textContent(),/Riley Test|Jordan Test|Walking club/);
        if (actor === 13) {
          assert.equal(await restricted.count(),0);
          await capture(member,'nonmember','#schedule');
        } else {
          await meetingCard.getByText('Group meeting',{exact:true}).waitFor();
          await meetingCard.locator('summary').click();
          await meetingCard.getByRole('button',{name:'Register for this meeting'}).click();
          await meetingCard.getByText('You’re registered for this meeting.').waitFor();
          await capture(member,'member-meeting','article:has-text("' + meeting + '")');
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
      owner.setDefaultTimeout(7000);
      await owner.locator('#hhl-manage-groups').click();
      await owner.locator('#hhl-group-picker').selectOption({label:groupLabel});
      const links = owner.locator('#hhl-group-links');
      await links.getByText(title,{exact:false}).waitFor();
      await owner.getByRole('button',{name:/Remove Riley Test/}).waitFor();
      const schedule = await links.innerText();
      for (const value of [groupType,meeting,draft,meetingType,'5:30 PM','Eastern','published','draft']) {
        assert.ok(schedule.toLowerCase().includes(value.toLowerCase()),'Missing ' + value + ' in ' + schedule);
      }
      assert.equal(await owner.locator('#hhl-groups').evaluate(el => el.scrollWidth <= el.clientWidth),true);
      await capture(owner,'programming');
      owner.once('dialog',confirm => confirm.accept());
      await owner.getByRole('button',{name:/Remove Riley Test/}).click();
      await owner.getByText('Member removed.',{exact:false}).waitFor();
      await owner.getByText('No members yet.').waitFor();
      await capture(owner,'removed');
      await owner.keyboard.press('Escape');
      await owner.waitForFunction(() => !document.getElementById('hhl-group-candidates').childElementCount);
      await owner.close();
      await role(2);
      assert.equal((await events()).some(item => [title,meeting].includes(item.title)),false);
      console.log(width,'typed group, assignment, class, reusable meeting type, staff schedule, draft privacy, outsider denial, registration and revocation passed');
    }
  } finally {await browser.close();}
}
run().catch(error => {console.error(error.message,error.where,error.stack);process.exitCode=1;}).finally(() => db.close());
