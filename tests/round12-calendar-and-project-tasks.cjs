const assert = require('node:assert/strict');
const fs = require('node:fs');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const html = fs.readFileSync('portal/index.html', 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
const people = [
  { user_id: 'owner', display_name: 'Preview Owner' },
  { user_id: 'advocate-a', display_name: 'Preview Health Advocate A' }
];
const booking = {
  item_type: 'scheduling_booking', item_id: 'appointment-1', appointment_type: 'purpose-1',
  purpose_title: 'Three-way call', status: 'scheduled', person_name: 'Preview Client',
  staff_user_id: 'owner', staff_name: 'Preview Owner', location_url: 'https://meet.example.invalid/fixture',
  scheduled_start: new Date().toISOString(), can_manage: true
};

function fixture(t, userId, store, staff = false) {
  const dom = new JSDOM(html, { runScripts: 'outside-only' });
  t.after(() => dom.window.close());
  const { window } = dom;
  const { document } = window;
  const el = id => document.getElementById(id);
  if (!el('project-task-board')) {
    const mount = document.createElement('div');
    mount.id = 'project-task-board';
    el('work-desk-list').after(mount);
  }
  const queries = [];
  const rpcCalls = [];
  window.RA_PORTAL = {
    schedulingWorkspace: staff ? 'staff' : 'advocate',
    schedulingAccess: () => ({ advocate: !staff, book: !staff }),
    currentUserId: () => userId,
    hasPermission: () => staff,
    staffDirectory: () => [],
    titleCase: text => String(text || '').replaceAll('_', ' '),
    formatDate: value => String(value),
    loadDashboard: async () => {},
    openContact: () => {},
    authClient: {
      from(table) {
        queries.push(table);
        const operations = [];
        const query = {
          then(resolve, reject) {
            let rows = {
              project_tasks: staff ? store.tasks : store.tasks.filter(row => row.assigned_to === userId),
              scheduling_booking_tasks: store.followUps.filter(row => staff || row.assigned_to === userId)
            }[table] || [];
            for (const [key, value] of operations) rows = rows.filter(row => row[key] === value);
            return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
          },
          eq(key, value) { operations.push([key, value]); return query; }
        };
        for (const method of ['select', 'order', 'or', 'gte', 'lt', 'limit', 'range']) query[method] = () => query;
        return query;
      },
      async rpc(name, args) {
        rpcCalls.push({ name, args });
        if (name === 'rva_scheduling_calendar') return { data: (store.calendar || []).map(row => ({ ...row, can_manage: staff })) };
        if (name === 'rva_project_task_access') return {
          data: people.filter(person => staff || person.user_id === userId).map(person => ({ ...person, is_self: person.user_id === userId }))
        };
        if (name === 'rva_project_task_create') {
          store.tasks.push({
            id: 'project-1', title: args.p_title, assigned_to: args.p_assigned_to,
            assigned_name: people.find(person => person.user_id === args.p_assigned_to).display_name,
            status: 'todo', due_date: args.p_due_date
          });
          return { data: 'project-1' };
        }
        if (name === 'rva_project_task_move') {
          const row = store.tasks.find(row => row.id === args.p_task_id);
          assert.equal(row.status, args.p_expected_status);
          row.status = args.p_status;
          return { data: row.id };
        }
        if (name === 'rva_scheduling_complete_follow_up') {
          store.followUps.find(row => row.id === args.p_task_id).status = 'completed';
          return { data: args.p_task_id };
        }
        return { data: [] };
      }
    }
  };
  const load = filename => window.eval(fs.readFileSync('portal/' + filename, 'utf8'));
  const refresh = () => document.dispatchEvent(new window.Event('ra:permissions-loaded'));
  return { window, document, el, load, refresh, queries, rpcCalls };
}

test('booked appointment renders in calendar list and Scheduled board for authorized staff and advocate', async t => {
  const store = { calendar: [booking], tasks: [], followUps: [] };
  for (const staff of [true, false]) {
    const { el, load, refresh, queries, rpcCalls } = fixture(t, staff ? 'owner' : 'advocate-a', store, staff);
    load('portal-team-calendar.js');
    refresh();
    await tick();
    const row = el('team-calendar-list').querySelector('[data-item-id="appointment-1"]');
    assert.match(row.textContent, /Preview Client.*Three-way call/);
    assert.equal(row.querySelector('a').textContent, 'Open Meeting');
    assert.equal(row.querySelectorAll('button').length, staff ? 3 : 0);
    el('calendar-board-toggle').click();
    await tick();
    const scheduled = el('team-calendar-column-scheduled');
    const matchingCards = scheduled.parentElement.querySelectorAll('[data-item-id="appointment-1"]');
    assert.match(scheduled.parentElement.textContent, /Preview Client.*Three-way call/);
    assert.equal(matchingCards.length, 1);
    assert.equal(el('team-calendar-list').querySelectorAll('[data-item-id="appointment-1"]').length, 1);
    assert.equal(el('calendar-board-toggle').getAttribute('aria-pressed'), 'true');
    t.diagnostic(`${staff ? 'staff' : 'Health Advocate'} board: ${scheduled.textContent}, one appointment-1 card`);
    assert(rpcCalls.every(call => call.name === 'rva_scheduling_calendar'));
    assert.equal(queries.includes('admin_team_calendar'), staff);
    assert.equal(queries.includes('admin_schedule_conflicts'), staff);
  }
});

test('owner assigns a board task; advocate sees both sources in My Work and moves assigned tasks', async t => {
  const store = { tasks: [], followUps: [{
    id: 'follow-up-1', booking_id: 'appointment-1', title: 'Prepare three-way call',
    assigned_to: 'advocate-a', due_at: new Date().toISOString(), status: 'open'
  }] };
  const owner = fixture(t, 'owner', store, true);
  owner.load('portal-work-desk.js');
  owner.refresh();
  await tick();
  owner.el('project-task-title').value = 'Review project plan';
  owner.el('project-task-assignee').value = 'advocate-a';
  owner.el('project-task-due').value = '2027-01-08';
  owner.el('project-task-form').dispatchEvent(new owner.window.Event('submit', { bubbles: true, cancelable: true }));
  await tick();
  assert.match(owner.el('project-task-column-todo').textContent, /Review project plan.*Preview Health Advocate A/);
  assert.equal(owner.el('project-task-column-todo').querySelector('time').dateTime, '2027-01-08');
  assert.match(owner.el('project-task-status').textContent, /created/);
  assert.doesNotMatch(owner.el('work-desk-list').textContent, /Review project plan/);

  const advocate = fixture(t, 'advocate-a', store);
  advocate.load('portal-work-desk.js');
  advocate.refresh();
  await tick();
  assert(advocate.el('work-tab-team').hidden);
  assert(!advocate.queries.includes('admin_work_queue'));
  const work = advocate.el('work-desk-list');
  const projectRows = work.querySelectorAll('[data-work-source="project"]');
  const bookingRows = work.querySelectorAll('[data-work-source="booking"]');
  assert.equal(projectRows.length, 1);
  assert.equal(bookingRows.length, 1);
  assert.match(projectRows[0].textContent, /Project task.*Review project plan/);
  assert.match(bookingRows[0].textContent, /Booking follow-up.*Prepare three-way call/);
  t.diagnostic('Health Advocate My Work: 1 Project task (Review project plan), 1 Booking follow-up (Prepare three-way call)');
  advocate.el('project-task-column-todo').querySelector('button').click();
  await tick();
  assert.match(advocate.el('project-task-column-in_progress').textContent, /Review project plan/);
  work.querySelector('[data-work-source="project"] button').click();
  await tick();
  assert.match(advocate.el('project-task-column-done').textContent, /Review project plan/);
  assert(!work.querySelector('[data-work-source="project"]'));
  work.querySelector('[data-work-source="booking"] button').click();
  await tick();
  assert(!work.querySelector('[data-work-source="booking"]'));

  advocate.document.dispatchEvent(new advocate.window.Event('ra:staff-access-reset'));
  assert.equal(advocate.el('work-desk-list').childElementCount, 0);
  assert(advocate.el('project-task-board').hidden);
});
