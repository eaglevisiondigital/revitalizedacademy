'use strict';

const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const assert = require('node:assert/strict');
const test = require('node:test');
const { JSDOM } = require('jsdom');

const read = name => readFileSync(resolve(__dirname, '../portal', name), 'utf8');
const settle = () => new Promise(done => setImmediate(done));

test('Coaching opens My Clients with one record for a dual-role assignment and clears revoked results', async t => {
  const { window } = new JSDOM(read('index.html'), {
    url: 'https://preview.example.test/portal/#my-clients', runScripts: 'outside-only',
  });
  t.after(() => window.close());
  const { document } = window;
  window.scrollTo = () => {};
  window.requestAnimationFrame = () => {};

  const actor = { assignee_id: 'fixture-staff', display_name: 'Dual Role' };
  const contact = { id: 'fixture-contact', first_name: 'Assigned', last_name: 'Client',
    email: 'coach-fixture@example.test', phone: '+1 (555) 0101', lifecycle_stage: 'client',
    advocate: actor, coach: actor };
  const requests = [];
  let sessionReady = false;
  let response = { data: { items: [contact, contact], next: null } };
  const portal = {
    authClient: { rpc: async (name, input) => {
      requests.push([name, { ...input }]);
      if (input.p_contact_id) return { data: { items: [contact], next: null } };
      return response;
    } },
    hasPermission: key => key === 'coaching.view',
    personName: row => `${row.first_name} ${row.last_name}`,
    titleCase: value => value,
    createAuthenticatedTaskGuard() {
      let version = 0;
      return { begin: () => sessionReady ? ++version : null, current: value => value === version,
        cancel: () => { version++; } };
    },
  };
  window.RA_PORTAL = portal;
  window.eval(read('portal-coaching.js'));
  window.eval(read('portal-shell.js'));
  const list = document.getElementById('my-clients-list');
  assert.equal(requests.length, 0);
  sessionReady = true;
  document.dispatchEvent(new window.CustomEvent('ra:permissions-loaded'));
  await settle();

  assert.equal(window.location.hash, '#my-clients');
  assert.deepEqual(requests, [['my_contact_assignments', { p_role: 'coach' }]]);
  assert.equal(list.children.length, 1);
  assert.match(list.textContent, /Health Advocate: Dual Role · Coach: Dual Role/);
  assert.doesNotMatch(list.textContent, /coach-fixture@example.test/);
  list.querySelector('button').click();
  await settle();
  assert.deepEqual(requests[1], ['my_contact_assignments', { p_role: 'coach', p_contact_id: contact.id }]);
  assert.match(list.textContent, /coach-fixture@example.test/);

  response = { data: { items: [], next: null } };
  document.getElementById('my-clients-refresh').click();
  await settle();
  assert.equal(list.children.length, 0);
  assert.match(document.getElementById('my-clients-status').textContent, /No clients are assigned/);

  let finish;
  response = new Promise(resolveResponse => { finish = resolveResponse; });
  document.getElementById('my-clients-refresh').click();
  document.dispatchEvent(new window.CustomEvent('ra:staff-access-reset'));
  finish({ data: { items: [contact], next: null } });
  await settle();
  assert.equal(list.children.length, 0);
  assert.ok(document.getElementById('my-clients-panel').classList.contains('hidden'));
});
