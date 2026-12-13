const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM } = require('jsdom');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'portal/index.html'), 'utf8');
const moduleSource = fs.readFileSync(path.join(root, 'portal/portal-people.js'), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
const response = data => ({ data, error: null });
const candidate = (assignee_id, display_name) => ({ assignee_id, display_name });
const advocate = candidate('advocate', 'Fixture Advocate');
const coach = candidate('coach', 'Fixture Coach');
const dual = candidate('dual', 'Fixture Dual-role');

function harness(t, options = {}) {
  const dom = new JSDOM(html, { runScripts: 'outside-only', url: 'http://localhost/portal/' });
  const { window } = dom;
  const { document } = window;
  const calls = [];
  const noticeCalls = [];
  const state = {
    can_manage: true, advocate: null, coach: null,
    advocate_options: [advocate, dual], coach_options: [coach, dual]
  };
  const el = id => document.getElementById(id);
  const event = (name, detail) => document.dispatchEvent(new window.CustomEvent(name, { detail }));
  let epoch = 1;
  const rpc = async (name, args) => {
    calls.push({ name, args });
    if (name === 'staff_contact_assignments') return options.read ? options.read(state) : response(state);
    assert.equal(name, 'staff_set_contact_assignment');
    if (options.write) return options.write(state, args);
    assert.equal(args.p_expected_assignee_id, state[args.p_role]?.assignee_id || null);
    state[args.p_role] = state[`${args.p_role}_options`].find(person => person.assignee_id === args.p_assignee_id) || null;
    return response(state);
  };
  window.RA_PORTAL = {
    authClient: { rpc, functions: { invoke: async (name, request) => {
      noticeCalls.push({ name, body: request.body });
      return options.send ? options.send() : response({ status: 'sent' });
    } } },
    captureStaffSession: () => epoch,
    isStaffSessionCurrent: session => session === epoch,
    formatDate: value => value,
    showStatus: (target, message) => { target.textContent = message; }
  };
  window.eval(moduleSource);
  t.after(() => window.close());
  return {
    calls, noticeCalls, document, el, event, state,
    open(contactId = 'fixture-contact') {
      el('contact-content').classList.remove('hidden');
      event('ra:contact-opened', { contactId });
    },
    panel: () => el('contact-care-team'),
    select(role, value) {
      const field = el(`contact-assigned-${role}`);
      field.value = value;
      field.dispatchEvent(new window.Event('change'));
    },
    signOut() { epoch++; el('contact-content').classList.add('hidden'); event('ra:staff-access-reset'); }
  };
}

test('contact drawer assigns, changes and clears the two role pickers independently', async t => {
  const h = harness(t);
  h.open();
  await tick();
  assert.deepEqual([...h.el('contact-assigned-advocate').options].map(option => option.value), ['', 'advocate', 'dual']);
  assert.deepEqual([...h.el('contact-assigned-coach').options].map(option => option.value), ['', 'coach', 'dual']);
  const click = label => h.panel().querySelector(`[aria-label="${label} assignment"]`).click();

  h.select('advocate', 'advocate');
  h.select('coach', 'coach');
  click('Save Health Advocate');
  await tick();
  assert.equal(h.el('contact-assigned-coach').value, 'coach');
  click('Save Coach');
  await tick();
  assert.deepEqual([...h.panel().querySelectorAll('strong')].map(node => node.textContent), ['Fixture Advocate', 'Fixture Coach']);

  h.select('advocate', 'dual');
  click('Save Health Advocate');
  await tick();
  h.select('coach', 'dual');
  click('Save Coach');
  await tick();
  assert.deepEqual([...h.panel().querySelectorAll('strong')].map(node => node.textContent), ['Fixture Dual-role', 'Fixture Dual-role']);

  click('Clear Health Advocate');
  await tick();
  assert.deepEqual([...h.panel().querySelectorAll('strong')].map(node => node.textContent), ['Unassigned', 'Fixture Dual-role']);
  assert.deepEqual(h.calls.slice(1).map(({ args }) => [args.p_role, args.p_assignee_id, args.p_expected_assignee_id]), [
    ['advocate', 'advocate', null], ['coach', 'coach', null], ['advocate', 'dual', 'advocate'],
    ['coach', 'dual', 'coach'], ['advocate', null, 'dual']
  ]);
});

test('read-only contact assignment details expose no picker or write control', async t => {
  const h = harness(t);
  Object.assign(h.state, { can_manage: false, advocate: advocate, coach: coach });
  h.open();
  await tick();
  assert.deepEqual([...h.panel().querySelectorAll('strong')].map(node => node.textContent), ['Fixture Advocate', 'Fixture Coach']);
  assert.equal(h.panel().querySelector('form, select, button'), null);
  assert.equal(h.calls.length, 1);
});

test('the contact drawer retries only the committed assignment email', async t => {
  const h = harness(t, {
    write(state) {
      state.advocate = advocate;
      return response({ ...state, notice_assignment_id: 'event-receipt' });
    },
    send() {
      return response({ status: h.noticeCalls.length === 1 ? 'failed' : 'sent' });
    },
  });
  h.open();
  await tick();
  h.select('advocate', 'advocate');
  h.panel().querySelector('[aria-label="Save Health Advocate assignment"]').click();
  await tick();
  const retry = h.panel().querySelector('[aria-label="Retry Health Advocate assignment email"]');
  assert.equal(retry.hidden, false);
  assert.match(h.panel().textContent, /Assignment saved\. Email could not be sent/);
  assert.equal(h.noticeCalls[0].name, 'notification-delivery');
  assert.equal(h.noticeCalls[0].body.assignment_id, 'event-receipt');
  assert.equal(h.noticeCalls[0].body.action, 'process_contact_assignment');
  retry.click();
  await tick();
  assert.equal(retry.hidden, true);
  assert.match(h.panel().textContent, /Assignment saved\. Email sent/);
  assert.equal(h.noticeCalls[1].body.assignment_id, 'event-receipt');
  assert.equal(h.calls.length, 2);
});

test('stale assignment writes refresh the current readback before another change', async t => {
  const h = harness(t, {
    write(state) {
      state.advocate = dual;
      return { error: { code: '40001' } };
    }
  });
  h.open();
  await tick();
  h.select('advocate', 'advocate');
  h.panel().querySelector('[aria-label="Save Health Advocate assignment"]').click();
  await tick();
  assert.equal(h.el('contact-assigned-advocate').value, 'dual');
  assert.match(h.panel().textContent, /Review this contact/);
  assert.deepEqual(h.calls.map(call => call.name), [
    'staff_contact_assignments', 'staff_set_contact_assignment', 'staff_contact_assignments'
  ]);
});

test('the next contact and a signed-out drawer discard earlier assignment responses', async t => {
  const deferred = [];
  const h = harness(t, { read: () => new Promise(resolve => deferred.push(resolve)) });
  h.open('contact-a');
  h.el('contact-content').classList.add('hidden');
  await tick();
  assert.equal(h.panel(), null);

  h.open('contact-b');
  deferred[0](response({ ...h.state, advocate }));
  await tick();
  assert.doesNotMatch(h.panel().textContent, /Fixture Advocate/);
  assert.match(h.panel().textContent, /Loading assignments/);

  h.signOut();
  deferred[1](response({ ...h.state, coach }));
  await tick();
  assert.equal(h.panel(), null);
  assert.doesNotMatch(h.document.body.textContent, /Fixture Coach/);
});
