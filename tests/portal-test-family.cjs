'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {JSDOM} = require('jsdom');
const source = readFileSync(join(__dirname, '../portal/portal-family-test.js'), 'utf8');
const ref = 'ferlxtisjxdvkjkgkqiy';
const flush = () => new Promise(done => setImmediate(done));
const id = randomUUID(), other = randomUUID(), familyId = randomUUID();
const participant = 'rva-guardian-teen@example.com';

function fixture(t, config = {}) {
  const {window} = new JSDOM('<div id="contact-content"><div class="contact-actions"></div></div>',
    {runScripts: 'outside-only'});
  t.after(() => window.close());
  const {document} = window;
  window.RVA_ENV = {
    environment: 'staging', paymentMode: 'synthetic', projectRef: ref,
    supabaseUrl: 'https://' + ref + '.supabase.co', ...config
  };
  const state = {
    role: 'owner', permissions: ['finance.view', 'finance.manage'], reads: [], writes: [],
    guardian: {participant_name: 'Sam Test'}, family: {}, write: () => ({data: randomUUID()})
  };
  window.RA_PORTAL = {
    currentStaffRole: () => state.role,
    hasPermission: key => state.permissions.includes(key),
    createAuthenticatedTaskGuard() {
      let epoch = 0;
      return {begin: () => ++epoch, current: task => task === epoch, cancel: () => epoch++};
    },
    authClient: {rpc: async (name, args) => {
      if (['staff_guardian_state', 'staff_family_state'].includes(name)) {
        state.reads.push([name, args.p_contact_id]);
        return {data: structuredClone(name === 'staff_guardian_state' ? state.guardian : state.family)};
      }
      state.writes.push([name, structuredClone(args)]);
      return state.write();
    }}
  };
  window.eval(source);
  const dispatch = (name, detail) => document.dispatchEvent(new window.CustomEvent('ra:' + name, {detail}));
  return {
    state, dispatch,
    open: async (email = participant) => {
      dispatch('contact-opened', {contactId: id, contact: {id, email}});
      await flush();
    },
    button: name => [...document.querySelectorAll('button')].find(node => node.textContent === name),
    field: name => document.querySelector('#family-' + name),
    panel: () => document.querySelector('#contact-family-test')
  };
}

test('the family panel requires a synthetic TEST binding, synthetic contact and staff finance permissions', async t => {
  for (const env of [{environment: 'production'}, {paymentMode: 'existing'}, {projectRef: 'wrong'},
    {supabaseUrl: 'https://other.invalid'}]) {
    const app = fixture(t, env);
    await app.open();
    assert.equal(app.panel(), null);
    assert.deepEqual(app.state.reads, []);
  }
  const app = fixture(t);
  await app.open('rva-guardian-teen@example.com.invalid');
  app.state.role = 'coach';
  await app.open();
  app.state.role = 'admin';
  app.state.permissions = ['finance.view'];
  await app.open();
  assert.equal(app.panel(), null);
  assert.deepEqual(app.state.reads, []);
});

test('guardian capture requires a separate TEST login and reloads the automatic hub after a single submit', async t => {
  const {state, open, field, button, panel} = fixture(t, {environment: 'local'});
  await open();
  assert.deepEqual(state.reads, [['staff_guardian_state', id], ['staff_family_state', id]]);
  field('dob').value = '2009-12-01';
  field('parent-name').value = 'Alex Test';
  for (const email of [participant, 'alex@example.com']) {
    field('parent-email').value = email;
    button('Save guardian').click();
    assert.equal(state.writes.length, 0);
  }
  state.guardian.linked = true;
  state.family = {family_id: familyId, parents: [{name: 'Alex Test', verified: true}], members: [], documents: []};
  field('parent-email').value = 'RVA-guardian-parent@example.com';
  const save = button('Save guardian');
  save.click();
  save.click();
  await flush();
  assert.deepEqual(state.writes, [['staff_set_enrollment_guardian', {
    p_contact_id: id, p_date_of_birth: '2009-12-01', p_guardian_name: 'Alex Test',
    p_guardian_email: 'rva-guardian-parent@example.com'
  }]]);
  assert.match(panel().textContent, /Family Hub created.*Verified parent/);
  assert.equal(field('parent-email'), null);
});

test('a signed original permits an addendum for the uncovered participant only', async t => {
  const {state, open, button, field, panel} = fixture(t);
  const parent = {name: 'Alex Test', verified: true};
  const first = {name: 'Sam Test', contact_id: id, activation_id: randomUUID(), program_name: 'Foundations'};
  state.family = {family_id: familyId, parents: [parent], members: [first], documents: []};
  await open();
  const doc = {name: 'Family Agreement', kind: 'family', status: 'sent', signatures: 0, required: 1,
    content_text: '<img src=x> Sam Test'};
  state.family.documents.push(doc);
  button('Issue family agreement').click();
  await flush();
  assert.equal(button('Issue family agreement'), undefined);
  assert.equal(field('new-contact'), null);
  assert.match(panel().textContent, /Family Agreement · sent.*<img src=x>/);
  assert.equal(panel().querySelector('img'), null);
  first.covered = true;
  doc.status = 'signed';
  doc.signatures = 1;
  button('Refresh family').click();
  await flush();
  field('new-dob').value = '2011-01-01';
  field('new-contact').value = id;
  button('Add participant').click();
  assert.equal(state.writes.length, 1);
  state.family.members.push({contact_id: other, activation_id: randomUUID(), name: 'Pat Test'});
  field('new-contact').value = other;
  button('Add participant').click();
  await flush();
  assert.equal(button('Issue addendum for Sam Test'), undefined);
  button('Issue addendum for Pat Test').click();
  await flush();
  assert.deepEqual(state.writes, [
    ['staff_issue_family_document', {p_family_id: familyId, p_kind: 'family', p_contact_id: null, p_activation_id: null}],
    ['staff_add_family_member', {p_family_id: familyId, p_contact_id: other, p_date_of_birth: '2011-01-01'}],
    ['staff_issue_family_document', {p_family_id: familyId, p_kind: 'addition', p_contact_id: other, p_activation_id: null}]
  ]);
});

test('unverified parents and stale contacts cannot issue a document, and failures never expose the payload', async t => {
  const {state, open, button, panel, dispatch} = fixture(t);
  state.family = {family_id: familyId, parents: [{name: 'Alex Test', verified: false}],
    members: [{contact_id: id, name: 'Sam Test', activation_id: randomUUID()}], documents: []};
  await open();
  assert.equal(button('Issue family agreement'), undefined);
  state.family.parents[0].verified = true;
  await open();
  const stale = button('Issue family agreement');
  dispatch('staff-access-reset');
  stale.click();
  assert.equal(panel(), null);
  assert.deepEqual(state.writes, []);
  await open();
  state.write = () => ({error: Error('PRIVATE')});
  button('Issue family agreement').click();
  await flush();
  assert.doesNotMatch(panel().textContent, /PRIVATE/);
  assert.match(panel().textContent, /Update unconfirmed/);
  assert.ok(button('Issue family agreement').disabled);
  assert.equal(button('Refresh family').disabled, false);
  dispatch('contact-closed');
  assert.equal(panel(), null);
});
