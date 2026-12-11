const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { JSDOM } = require('jsdom');
const source = readFileSync(join(__dirname, '../../portal/portal-coach-programs.js'), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));

function fixture(overrides = {}) {
  const dom = new JSDOM('<main></main>', { url: 'https://revitalizedacademy.com/portal/', runScripts: 'outside-only' });
  const { window } = dom, { document } = window;
  const { signal } = new window.AbortController();
  const panel = document.querySelector('main');
  const writes = [];
  const state = { data: { membership_id: 'membership', items: [], templates: [{ id: 'workout', title: 'Stretch' }] } };
  const rpc = async (name, args) => {
    if (name === 'get_coach_activity_programming') return state;
    writes.push({ name, args });
    return { data: args.p_assignment_id };
  };
  window.RA_PORTAL = {
    captureStaffSession: () => 'session', isStaffSessionCurrent: () => true, hasPermission: () => true,
    currentUserId: () => 'coach', authClient: { rpc, from: table => ({ insert: async row => { writes.push({ table, row }); return {}; } }) },
    ...overrides
  };
  window.eval(source);
  function open(action, anotherSignal = signal) {
    document.dispatchEvent(new window.CustomEvent('ra:coach-programming-open', {
      detail: { action, panel, contactId: 'client', signal: anotherSignal }
    }));
  }
  function submit(form) { form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); }
  return { dom, window, panel, writes, open, submit, state };
}

test('habit write targets the selected membership and authenticated coach, blocks duplicate clicks', async () => {
  const f = fixture(); f.open('habits'); await tick();
  const form = f.panel.querySelector('form');
  form.elements.title.value = 'Evening walk';
  form.elements.unit.value = 'minutes';
  form.elements.target.value = '15';
  f.submit(form); f.submit(form); await tick();
  assert.equal(f.writes.length, 1);
  const { table, row } = f.writes[0]; assert.equal(table,'client_habits');
  assert.equal(row.contact_id,'client'); assert.equal(row.membership_id,'membership');
  assert.equal(row.created_by,'coach'); assert.equal(row.target_per_period,15); assert.ok(row.id);
  assert.match(f.panel.textContent,/Habit assigned\./);
  f.dom.window.close();
});

test('workout scheduler supplies published template, date, stable operation key across an interrupted response', async () => {
  const f = fixture(); const portal = f.window.RA_PORTAL, original = portal.authClient.rpc;
  let first = true;
  portal.authClient.rpc = async (name,args) => {
    const res = await original(name,args);
    if (name === 'schedule_coach_client_workout' && first) { first = false; return { error: Error('connection lost') }; }
    return res;
  };
  f.open('workouts'); await tick(); const form = f.panel.querySelector('form');
  form.elements.date.value='2026-12-20'; form.elements.notes.value='Two sets of 8';
  f.submit(form); await tick(); f.submit(form); await tick();
  assert.equal(f.writes.length,2); assert.equal(f.writes[0].args.p_notes,'Two sets of 8'); assert.equal(f.writes[0].args.p_workout_id,'workout');
  assert.equal(f.writes[0].args.p_contact_id,'client'); assert.equal(f.writes[0].args.p_scheduled_date,'2026-12-20');
  assert.equal(f.writes[0].args.p_assignment_id,f.writes[1].args.p_assignment_id);
  assert.match(f.panel.textContent,/Workout scheduled\./);
  f.dom.window.close();
});

test('an old contact response cannot display or submit a form in the next client', async () => {
  let resolve; const pending = new Promise(r => resolve = r);
  const f = fixture({authClient: { rpc: () => pending }});
  const controller = new f.window.AbortController();
  f.open('habits',controller.signal); controller.abort();
  f.panel.textContent='Next client'; resolve(f.state); await tick();
  assert.equal(f.panel.textContent,'Next client');
  assert.equal(f.panel.querySelector('form'),null);
  f.dom.window.close();
});

test('denied coaching permission does not query or display client data', async () => {
  const f=fixture({hasPermission:()=>false,authClient:{rpc(){throw Error('unexpected request');}}});
  f.open('workouts'); await tick();
  assert.equal(f.panel.querySelector('form'),null);assert.match(f.panel.textContent,/permission/);
  f.dom.window.close();
});
