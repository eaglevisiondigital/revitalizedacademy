'use strict';

// Exercise the actual coaching dialog and styles with local assets and synthetic identities only.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { existsSync, mkdirSync } = require('node:fs');
const { join } = require('node:path');
const { chromium } = require('playwright');
const origin = 'https://portal.example.invalid';
const output = process.env.RVA_WINS_PROOF;

function syntheticStaff() {
  window.clients = ['31415926-0000-4000-8000-000000000002', '31415926-0000-4000-8000-000000000003'];
  const coach = '31415926-0000-4000-8000-000000000001';
  const entries = [
    ['Lunch break walks', 'This week I walked outside for 20 minutes after lunch every day. My partner joined me on Friday.'],
    ['Steady progress', 'My coach helped me turn a long list of goals into a morning habit I can stick with.'],
    ['A small change', 'I put my water bottle next to my keys and took it to work every day.'],
    ['First steps', 'My first 5K with the local walking club.'],
    ['Back on track', 'I started keeping a journal again this week.'],
    ['The beginning', 'First group class completed.']
  ].map(([title, body], index) => ({
    post_id: '31415926-0000-4000-8000-00000000001' + index, post_type: index === 1 ? 'testimonial' : 'win',
    title, body, space_name: 'Walking Club', created_at: '2026-12-' + (31 - index * 3) + 'T13:00:00.000Z',
    imported_date_label: null
  }));
  window.requests = [];
  window.RA_PORTAL = {
    authClient: {
      from(table) {
        const filters = {};
        return {
          select() { return this; }, order() { return this; }, limit() { return this; }, maybeSingle() { return this; },
          eq(key, value) { filters[key] = value; return this; },
          then(done) {
            if (table === 'client_access') return done({ data: {
              contact_id: filters.contact_id, membership_id: 'm-' + filters.contact_id, status: 'active'
            } });
            if (table === 'client_memberships') return done({ data: {
              id: filters.id, status: 'active', assigned_coach_id: coach
            } });
            return done({ data: [] });
          }
        };
      },
      async rpc(name, args) {
        if (name === 'read_coaching_habit_checkins') return { data: [] };
        window.requests.push({ name, args });
        if (name !== 'get_client_win_history') throw Error('Unexpected RPC');
        if (args.p_contact_id !== window.clients[0]) return { data: [], error: { code: '42501' } };
        return { data: args.p_before_id ? entries.slice(5) : entries };
      }
    },
    hasPermission: key => ['crm.view', 'health.private.view', 'coaching.view'].includes(key), titleCase: value => value,
    currentUserId: () => coach, staffDirectory: () => [{ user_id: coach, role: 'coach', display_name: 'Morgan (test coach)' }],
    captureStaffSession: () => ({ userId: coach }), isStaffSessionCurrent: token => token?.userId === coach
  };
}

function localAssets(route) {
  const url = new URL(route.request().url());
  if (url.origin !== origin) return route.abort();
  const path = url.pathname.slice(1).replace(/\/$/, '/index.html');
  if (path.endsWith('.js') && !['js/personal-wins.js', 'portal/portal-coaching.js'].includes(path)) {
    return route.fulfill({ body: '', contentType: 'application/javascript' });
  }
  return existsSync(path) ? route.fulfill({ path }) : route.abort();
}

for (const [screen, width, height] of [['mobile', 390, 844], ['desktop', 1366, 900]]) {
  test(screen + ' coaching view shows five wins, loads an older win and hides the history on access denial', async t => {
    const browser = await chromium.launch({ executablePath: process.env.RVA_CHROMIUM_EXECUTABLE || '/usr/bin/chromium' });
    t.after(() => browser.close());
    const page = await browser.newPage({
      viewport: { width, height }, serviceWorkers: 'block', isMobile: screen === 'mobile',
      timezoneId: 'America/Chicago', locale: 'en-US'
    });
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(syntheticStaff);
    await page.route('**/*', localAssets);
    await page.goto(origin + '/portal/');
    await page.evaluate(() => {
      const get = id => document.getElementById(id);
      const view = get('portal-view');
      view.replaceChildren(get('client-coaching-section'), get('coaching-modal'));
      document.body.replaceChildren(view);
      view.classList.remove('hidden');
      window.selectContact = id => document.dispatchEvent(new CustomEvent('ra:contact-opened', {
        detail: { contactId: id, contact: { id } }
      }));
      window.selectContact(window.clients[0]);
    });
    await page.locator('#client-manage-coaching').click();
    const panel = page.locator('#coaching-wins');
    await panel.getByText('Lunch break walks').waitFor();
    assert.equal(await panel.locator('li').count(), 5);
    assert.equal(await panel.getByText('Testimonial').count(), 1);
    assert.ok(await panel.evaluate(root => {
      const dialog = root.closest('.coaching-dialog');
      const rect = root.getBoundingClientRect();
      return dialog.clientWidth >= dialog.scrollWidth && rect.left >= 0 && rect.right <= innerWidth;
    }));
    if (output) {
      mkdirSync(output, { recursive: true });
      await page.screenshot({ path: join(output, 'staff-' + screen + '.png'), animations: 'disabled' });
    }
    await panel.getByRole('button', { name: 'Show earlier wins' }).click();
    await panel.getByText('The beginning').waitFor();
    assert.equal(await panel.locator('li').count(), 6);
    await page.evaluate(() => window.selectContact(window.clients[1]));
    await page.locator('#client-manage-coaching').click();
    await panel.waitFor({ state: 'hidden' });
    assert.equal(await panel.textContent(), '');
    const requests = await page.evaluate(() => window.requests);
    assert.equal(requests.length, 3);
    assert.equal(requests[1].args.p_before_id, '31415926-0000-4000-8000-000000000014');
    assert.equal(requests[2].args.p_contact_id, '31415926-0000-4000-8000-000000000003');
    assert.deepEqual(errors, []);
  });
}
