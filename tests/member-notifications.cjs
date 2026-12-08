const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const source = fs.readFileSync(path.join(__dirname, '../member/member-notifications.js'), 'utf8');
const activeUser = 'current-client';
const settle = () => new Promise(resolve => setImmediate(resolve));

function notice(id, status, day, user = activeUser, type = 'new_message') {
  return { id, title: `Notice ${id}`, body: '<b>Message text</b>', status, user_id: user,
    notification_type: type, created_at: new Date(Date.UTC(2026, 11, day)).toISOString() };
}

function fixture(rows, { preferences = {}, paidAccess = false, readHold, countFails = false, persist = true } = {}) {
  const dom = new JSDOM('<main></main>', { runScripts: 'outside-only' });
  const { window } = dom;
  const root = window.document.querySelector('main');
  const calls = [];
  const counts = [];
  let storedPreferences = preferences;
  const client = {
    from(name) {
      return {
        select(fields, options) {
          if (name === 'my_notification_preferences') {
            return { maybeSingle: async () => ({ data: storedPreferences }) };
          }
          assert.equal(name, 'member_notifications');
          const filters = [];
          let limits = [0, rows.length];
          const query = {
            eq(key, value) { filters.push([key, value, true]); return query; },
            neq(key, value) { filters.push([key, value, false]); return query; },
            order() { return query; },
            range(start, end) { limits = [start, end + 1]; return query; },
            async then(resolve, reject) {
              try {
                if (readHold) await readHold;
                calls.push({ name, fields, options, filters });
                const matching = rows.filter(row => filters.every(([key, value, eq]) => (row[key] === value) === eq));
                if (options?.head) return resolve(countFails ? { error: {} } : { count: matching.length });
                const data = matching.sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(...limits);
                return resolve({ data });
              } catch (error) { return reject(error); }
            }
          };
          return query;
        }
      };
    },
    async rpc(name, args) {
      calls.push({ name, args });
      if (name === 'update_my_notification') {
        const row = rows.find(item => item.user_id === activeUser && item.id === args.p_notification_id);
        if (row) row.status = args.p_action;
        return { data: Boolean(row) };
      }
      if (name === 'mark_all_my_notifications_read') {
        const unread = rows.filter(row => row.user_id === activeUser && row.status === 'unread');
        unread.forEach(row => { row.status = 'read'; });
        return { data: unread.length };
      }
      if (name === 'member_paid_access_allowed') return { data: paidAccess };
      assert.equal(name, 'update_my_notification_preferences');
      if (persist) storedPreferences = { ...storedPreferences, ...args.p_preferences };
      return { data: storedPreferences };
    }
  };
  window.eval(source);
  const inbox = window.RVAMemberNotifications.mount({ root, client, userId: activeUser,
    onUnreadCountChange: count => counts.push(count) });
  return { window, client, inbox, calls, counts, root };
}

test('inbox requests own newest notifications and exposes unread total beyond the visible page', async () => {
  const rows = Array.from({ length: 21 }, (_, index) => notice(index, 'unread', index + 1));
  rows.push(notice('dismissed', 'dismissed', 22), notice('private', 'unread', 23, 'other-client'));
  const { window, client, inbox, calls, counts, root } = fixture(rows);
  assert.equal(await window.RVAMemberNotifications.getUnreadCount(client, activeUser), 21);
  await assert.rejects(window.RVAMemberNotifications.getUnreadCount(client), /A signed-in member is required/);
  await inbox.load();
  const displayed = [...root.querySelectorAll('li')];
  assert.equal(displayed.length, 20);
  assert.equal(displayed[0].querySelector('h3').textContent, 'Notice 20');
  assert.doesNotMatch(root.textContent, /Notice dismissed|Notice private/);
  assert.match(displayed[0].textContent, /<b>Message text<\/b>/);
  assert.equal(displayed[0].querySelector('b'), null);
  assert.deepEqual(counts, [21]);
  for (const call of calls) assert.ok(call.filters.some(([key, value]) => key === 'user_id' && value === activeUser));
  assert.ok(calls.some(call => call.options?.head && call.options.count === 'exact'));

  root.querySelector('[data-notice-next]').click();
  await settle();
  assert.deepEqual([...root.querySelectorAll('li h3')].map(row => row.textContent), ['Notice 0']);
  assert.equal(counts.at(-1), 21);
});

test('individual and bulk read update the unread count and preserve read history', async () => {
  const { window, inbox, calls, counts, root } = fixture([notice('one', 'unread', 1), notice('two', 'unread', 2)]);
  await inbox.load();
  root.querySelector('[data-notice-filter="unread"]').click();
  await settle();
  const readButton = root.querySelector('[aria-label="Mark Notice two as read"]');
  readButton.click();
  await settle();
  assert.deepEqual([...root.querySelectorAll('li h3')].map(row => row.textContent), ['Notice one']);
  const update = calls.find(call => call.name === 'update_my_notification');
  assert.equal(update.args.p_notification_id, 'two');
  assert.equal(update.args.p_action, 'read');
  root.querySelector('.rva-notification-mark-all').click();
  await settle();
  assert.ok(calls.some(call => call.name === 'mark_all_my_notifications_read'));
  assert.equal(counts.at(-1), 0);
  assert.match(root.textContent, /You have no unread notifications/);
  root.querySelector('[data-notice-filter="all"]').click();
  await settle();
  assert.deepEqual([...root.querySelectorAll('li .rva-notification-actions span')].map(row => row.textContent), ['Read', 'Read']);
  const callsBeforeClear = calls.length;
  inbox.clear();
  readButton.dispatchEvent(new window.Event('click'));
  await settle();
  assert.equal(calls.length, callsBeforeClear);
});

test('Mentions shows own unread and read mentions without leaking dismissed or other member rows', async () => {
  const rows = Array.from({ length: 21 }, (_, index) => notice(index, 'unread', index + 5));
  rows.push(
    notice('old-read-mention', 'read', 1, activeUser, 'mention'),
    notice('new-unread-mention', 'unread', 2, activeUser, 'mention'),
    notice('dismissed-mention', 'dismissed', 3, activeUser, 'mention'),
    notice('other-mention', 'unread', 4, 'other-client', 'mention')
  );
  const { inbox, calls, counts, root } = fixture(rows);
  await inbox.load();
  assert.equal(root.querySelector('[data-notice-next]').disabled, false);
  const mentions = root.querySelector('[data-notice-filter="mentions"]');
  mentions.click();
  await settle();
  assert.equal(mentions.getAttribute('aria-pressed'), 'true');
  assert.deepEqual([...root.querySelectorAll('li h3')].map(row => row.textContent), ['Notice new-unread-mention', 'Notice old-read-mention']);
  assert.equal(root.querySelector('[data-notice-next]').disabled, true);
  assert.equal(counts.at(-1), 22);
  assert.ok(calls.some(call => call.filters?.some(([key, value, eq]) => key === 'notification_type' && value === 'mention' && eq)));
  root.querySelector('[aria-label="Mark Notice new-unread-mention as read"]').click();
  await settle();
  assert.equal(root.querySelectorAll('li').length, 2);
  assert.equal(root.querySelectorAll('li.is-unread').length, 0);
  assert.equal(counts.at(-1), 21);
});

test('eligible member preferences save through the authenticated RPC and reload from their stored row', async () => {
  const { window, inbox, calls, root } = fixture([], { preferences: null, paidAccess: true });
  await inbox.load();
  const details = root.querySelector('details');
  details.open = true;
  details.dispatchEvent(new window.Event('toggle'));
  await settle();
  const form = details.querySelector('form');
  assert.equal(form.hidden, false);
  assert.equal(form.elements.email_messages.checked, false);
  assert.equal(form.elements.push_messages, undefined);
  form.elements.email_messages.click();
  form.elements.quiet_hours_enabled.click();
  form.elements.quiet_hours_start.value = '22:00';
  form.elements.quiet_hours_end.value = '07:00';
  form.elements.time_zone.value = 'America/Chicago';
  form.dispatchEvent(new window.Event('submit'));
  await settle();
  const save = calls.find(call => call.name === 'update_my_notification_preferences');
  assert.equal(save.args.p_preferences.time_zone, 'America/Chicago');
  assert.equal(save.args.p_preferences.quiet_hours_enabled, true);
  assert.equal(save.args.p_preferences.email_messages, true);
  assert.doesNotMatch(JSON.stringify(save.args), /user_id|push_/);
  assert.match(details.textContent, /Notification preferences saved/);
  inbox.clear();
  await inbox.load();
  details.open = true;
  details.dispatchEvent(new window.Event('toggle'));
  await settle();
  assert.equal(form.elements.email_messages.checked, true);
  assert.equal(form.elements.quiet_hours_enabled.checked, true);
  assert.equal(form.elements.quiet_hours_start.value, '22:00');
  assert.equal(form.elements.quiet_hours_end.value, '07:00');
  assert.equal(form.elements.time_zone.value, 'America/Chicago');
});

test('preferences never claim success without a readable saved row', async () => {
  const { window, inbox, root } = fixture([], { preferences: null, paidAccess: true, persist: false });
  await inbox.load();
  const details = root.querySelector('details');
  details.open = true;
  details.dispatchEvent(new window.Event('toggle'));
  await settle();
  details.querySelector('form').dispatchEvent(new window.Event('submit'));
  await settle();
  assert.match(details.textContent, /Preferences could not be verified/);
  assert.doesNotMatch(details.textContent, /Notification preferences saved/);
});

test('restricted preferences and failed counts remain distinct from available settings and an empty inbox', async () => {
  const { window, inbox, counts, root } = fixture([], { preferences: null, countFails: true });
  await inbox.load();
  assert.match(root.textContent, /Notifications could not be loaded/);
  assert.deepEqual(counts, [null]);
  const details = root.querySelector('details');
  details.open = true;
  details.dispatchEvent(new window.Event('toggle'));
  await settle();
  assert.equal(details.querySelector('form').hidden, true);
  assert.match(details.textContent, /Notification preferences are not yet available/);
});

test('clearing the account discards a delayed inbox response', async () => {
  let finish;
  const readHold = new Promise(resolve => { finish = resolve; });
  const { inbox, counts, root } = fixture([notice('private', 'unread', 1)], { readHold });
  const load = inbox.load();
  inbox.clear();
  finish();
  await load;
  assert.equal(root.childElementCount, 0);
  assert.deepEqual(counts, []);
});
