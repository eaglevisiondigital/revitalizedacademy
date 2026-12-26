'use strict';

const assert = require('node:assert/strict');
const {visit, observe} = require('./signed-checks.cjs');
const wait = {timeout: 30000};

// Capture the dashboard's own request. Supabase maybeSingle can return a list or a row.
async function dashboard(ctx, role, page) {
  const response = await observe(page, 'GET', 'my_coach_ping',
    () => visit(ctx, role, page, '/member/app/'), 200);
  const payload = await response.json();
  const rows = Array.isArray(payload) ? payload : payload === null ? [] : [payload];
  await page.locator('#client-workspace').waitFor(wait);
  await page.locator('.rva-dashboard-splash').waitFor({...wait, state: 'hidden'});
  await page.waitForFunction(() => document.getElementById('streak-unit')?.textContent !== 'Loading…', null, wait);
  // The photo lookup completes before the optional prompt opens in the same render.
  await page.locator('#profile-photo-add:visible, #member-avatar:visible').first().waitFor(wait);
  const dialog = page.locator('#profile-photo-dialog');
  if (role === 'b' && await dialog.isVisible()) {
    await dialog.locator('#profile-photo-skip').filter({hasText: 'Skip for now'}).click(wait);
    await dialog.waitFor({...wait, state: 'hidden'});
    ctx.note('C2', 'Member B chose Skip for now on the optional photo prompt.');
  }
  assert(await dialog.isHidden(), 'Dashboard obscured by photo prompt');
  return rows;
}

async function C2(ctx) {
  const {coach, users, run, a, b, shot, note} = ctx;
  const message = 'Remember to take your afternoon walk. (' + run + ')';
  assert(users.a.id !== users.b.id && /^[a-f0-9-]{36}$/i.test(users.a.contactId) && users.a.name);

  // Sending replaces an existing reminder. Never overwrite one in a TEST account.
  for (const [role, page] of [['a', a], ['b', b]]) {
    assert.equal((await dashboard(ctx, role, page)).length, 0, 'Expected an empty TEST reminder list');
  }
  note('C2', 'Both signed-in dashboards returned HTTP 200 with zero reminders before the coach sent the ping.');

  await visit(ctx, 'coach', coach, '/portal/?contact=' + users.a.contactId);
  await coach.waitForFunction(() => window.RA_PORTAL?.hasPermission?.('coaching.manage') &&
    window.RA_PORTAL.hasPermission('coaching.view'), null, wait);
  await coach.locator('#client-manage-coaching').click(wait);
  const recipient = coach.locator('#coach-ping-recipient');
  await recipient.waitFor(wait);
  assert((await recipient.innerText()).trim() === 'Send a reminder to ' + users.a.name, 'Wrong recipient');
  const panel = coach.locator('#coach-delivery');
  await panel.locator('#coach-ping-message').fill(message);
  await shot(panel, 'c2-coach-addressed');
  const sent = await observe(coach, 'POST', 'rpc/send_coach_ping', () =>
    panel.locator('#coach-ping-submit').click(wait));
  const args = sent.request().postDataJSON();
  assert(args.p_contact_id === users.a.contactId && args.p_message === message);
  await panel.locator('#coach-ping-status.success').filter({hasText: 'Ping sent.'}).waitFor(wait);
  await shot(panel, 'c2-coach-sent');
  note('C2', 'Coach sent the reminder to A. send_coach_ping returned HTTP ' + sent.status() +
    ' and the form confirmed delivery.');

  let pingId;
  for (const [role, page] of [['a', a], ['b', b]]) {
    const rows = await dashboard(ctx, role, page);
    const ping = page.locator('#coach-ping');
    const matches = page.locator('#client-workspace').getByText(message, {exact: true});
    if (role === 'a') {
      assert(rows.length === 1 && rows[0].id && rows[0].message === message);
      pingId = rows[0].id;
      await page.locator('main.dashboard > .greeting + #coach-ping').waitFor(wait);
      assert.equal(await matches.count(), 1);
      assert((await ping.locator('#coach-ping-body').innerText()).trim() === message);
      assert(await ping.evaluate(el => {
        const {top, bottom} = el.getBoundingClientRect();
        return scrollY === 0 && top >= 0 && bottom <= innerHeight;
      }), 'Reminder outside the first viewport');
      await shot(page, 'c2-member-a-dashboard');
      note('C2', 'A received HTTP 200 with exactly one matching reminder, visible once directly below the greeting without scrolling.');
    } else {
      assert.equal(rows.length, 0, 'B received a reminder');
      assert.equal(await matches.count(), 0);
      assert(await ping.isHidden());
      await shot(page, 'c2-member-b-dashboard');
      note('C2', 'B received HTTP 200 with zero reminders. The reminder panel stayed hidden and the message was absent.');
    }
  }

  // Reopen A's dashboard and dismiss only this run's still-current reminder.
  const current = await dashboard(ctx, 'a', a);
  assert(current.length === 1 && current[0].id === pingId && current[0].message === message);
  await a.locator('#coach-ping-body').filter({hasText: message}).waitFor(wait);
  const dismissed = await observe(a, 'POST', 'rpc/dismiss_coach_ping', () =>
    a.locator('#coach-ping-dismiss').click(wait));
  assert(dismissed.request().postDataJSON().p_id === pingId);
  await a.locator('#coach-ping').waitFor({...wait, state: 'hidden'});
  const cleared = await a.evaluate(async () => {
    const {data, error} = await window.__qa.from('my_coach_ping').select('id');
    return !error && data?.length === 0;
  });
  assert(cleared, 'A’s reminder remained after dismissal');
  note('C2', 'A dismissed the same reminder (HTTP ' + dismissed.status() +
    '). The panel closed and the member-scoped query returned zero rows.');
}

module.exports = {C2};
