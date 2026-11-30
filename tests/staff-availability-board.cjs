const assert = require('node:assert/strict');
const fs = require('node:fs');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const html = fs.readFileSync('portal/index.html', 'utf8');
const read = file => fs.readFileSync('portal/' + file, 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));

function fixture(t, lookup) {
  const dom = new JSDOM(html, { runScripts: 'outside-only' });
  t.after(() => dom.window.close());
  const { window } = dom;
  const { document } = window;
  const queries = [];
  const writes = [];
  const coach = { user_id: 'staff-a', display_name: 'Test Coach', role: 'coach' };
  window.RA_PORTAL = {
    authClient: {
      rpc: async () => ({ data: [], error: null }),
      from(table) {
        const filters = [];
        const result = () => ({ data: lookup(table, filters) ?? [], error: null });
        const query = {
          then(resolve, reject) { return Promise.resolve(result()).then(resolve, reject); },
          maybeSingle() { return Promise.resolve(result()); },
          insert(payload) { writes.push({ table, payload }); return Promise.resolve({ error: null }); }
        };
        for (const method of ['select', 'eq', 'order', 'gt', 'lt', 'gte', 'or', 'limit']) {
          query[method] = (...args) => { filters.push([method, ...args]); return query; };
        }
        queries.push({ table, filters });
        return query;
      }
    },
    currentUserId: () => coach.user_id,
    staffDirectory: () => [coach],
    hasPermission: () => true,
    titleCase: value => value.replaceAll('_', ' '),
    formatDate: value => String(value),
    loadDashboard: async () => {},
    openContact: () => {}
  };
  return { window, document, el: id => document.getElementById(id), queries, writes };
}

test('booking rejects a blocked time and saves an available booking through the existing workflow', async t => {
  let unavailable = true;
  const { window, document, el, writes } = fixture(t, table => ({
    client_access: { membership_id: 'membership-a' },
    client_memberships: { id: 'membership-a', assigned_coach_id: 'staff-a' },
    staff_availability_rules: [
      { day_of_week: 1, start_time: '08:00:00', end_time: '12:00:00', time_zone: 'America/Chicago' }
    ],
    staff_availability_exceptions: unavailable ? [{ exception_type: 'unavailable' }] : []
  })[table]);
  window.eval(read('portal-coaching.js'));
  document.dispatchEvent(new window.CustomEvent('ra:contact-opened', {
    detail: { contactId: 'contact-a', contact: { id: 'contact-a' } }
  }));
  await tick();
  const inputDate = iso => {
    const date = new Date(iso);
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  };
  el('coaching-session-start').value = inputDate('2026-11-30T15:00:00Z');
  el('coaching-session-end').value = inputDate('2026-11-30T16:00:00Z');
  const submit = () => el('coaching-session-form').dispatchEvent(new window.Event('submit', {
    bubbles: true, cancelable: true
  }));
  submit();
  await tick();
  assert.match(el('coaching-session-status').textContent, /coach is unavailable/);
  assert.equal(writes.length, 0);

  unavailable = false;
  submit();
  await tick();
  assert.equal(writes.length, 1);
  assert.equal(writes[0].table, 'coaching_sessions');
  assert.equal(writes[0].payload.coach_user_id, 'staff-a');
  assert.equal(writes[0].payload.scheduled_start, '2026-11-30T15:00:00.000Z');
  assert.match(el('coaching-session-status').textContent, /session scheduled/);
});

test('staff can switch between calendar list and status board, including unscheduled requests', async t => {
  const available = { item_id: 'one', status: 'scheduled', person_name: 'Booked client' };
  const request = { item_id: 'two', status: 'requested', person_name: 'Request client' };
  const { window, document, el, queries } = fixture(t, (table, filters) =>
    table === 'admin_team_calendar' ? (filters.some(([key]) => key === 'or') ? [available, request] : [available]) : []
  );
  window.eval(read('portal-team-calendar.js'));
  document.dispatchEvent(new window.Event('ra:permissions-loaded'));
  await tick();
  assert.equal(el('team-calendar-list').querySelectorAll('.team-calendar-item').length, 1);
  const toggle = el('calendar-board-toggle');
  toggle.click();
  await tick();
  assert.equal(toggle.getAttribute('aria-pressed'), 'true');
  assert.match(el('team-calendar-column-requested').parentElement.textContent, /Request client/);
  assert.match(el('team-calendar-column-scheduled').parentElement.textContent, /Booked client/);
  assert.match(queries.at(-3).filters.find(([key]) => key === 'or')[1], /status.eq.requested,scheduled_start.is.null/);
  toggle.click();
  await tick();
  assert.equal(toggle.getAttribute('aria-pressed'), 'false');
  assert.equal(el('team-calendar-list').querySelectorAll('.team-calendar-item').length, 1);
});
