const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { JSDOM } = require('jsdom');

const activeBanner = 'Enrollment is complete and member access is active.';
const tick = () => new Promise(setImmediate);

function drawer(t) {
  const { window } = new JSDOM(readFileSync('portal/index.html', 'utf8'), { runScripts: 'outside-only' });
  t.after(() => window.close());
  const { document } = window;
  const views = new Map();
  const client = {
    auth: { onAuthStateChange() {} },
    async rpc(name, { p_contact_id: id }) {
      if (name !== 'production_client_enrollment_state') return { data: { plans: [] } };
      const record = views.get(id);
      if (record.failed) return { error: Error('TEST read failed') };
      return { data: {
        enrollment_created: true, activation_id: id, activation_status: 'active',
        agreement_publication_status: 'released', agreement_mapping_ready: true,
        member_access: 'active', membership_status: 'active', account_claimed: true, ready_for_access: true,
        ...record.enrollment
      } };
    },
    from(table) {
      const filters = {};
      return {
        select() { return this; }, order() { return this; }, in() { return this; }, limit() { return this; },
        maybeSingle() { return this; },
        eq(column, value) { filters[column] = value; return this; },
        async then(resolve) {
          const id = filters.contact_id || filters.membership_id || filters.id || filters.journey_id;
          const record = views.get(id);
          if (table === 'membership_entitlements' || table === 'contact_journey_steps') await record.delay;
          const data = {
            admin_contact_journey_summary: { journey_id: id, journey_name: id, journey_status: 'active' },
            client_access: { membership_id: id, status: 'active' },
            client_memberships: { activation_id: record.activation || id, status: 'active' },
            membership_entitlements: record.empty ? [] : [{ label: id, status: 'active' }]
          };
          resolve({ data: data[table] || [] });
        }
      };
    }
  };
  window.RA_PORTAL = {
    authClient: client, currentUserId: () => 'TEST Owner', currentStaffRole: () => 'owner',
    hasPermission: () => true, titleCase: text => text
  };
  for (const file of ['journey', 'client-foundation', 'client-lifecycle']) {
    window.eval(readFileSync('portal/portal-' + file + '.js', 'utf8'));
  }
  const open = async (id, enrollmentStatus, record = {}) => {
    views.set(id, record);
    document.dispatchEvent(new window.CustomEvent('ra:contact-opened', {
      detail: { contactId: id, contact: { id }, enrollmentStatus }
    }));
    await tick();
  };
  return { open, text: (id = 'lifecycle-next') => document.getElementById(id).textContent };
}

test('Active banner depends on the same enrollment workflow and linked entitlements shown in the drawer', async t => {
  const { open, text } = drawer(t);
  await open('TEST active', 'completed');
  assert.equal(text(), activeBanner);
  await open('TEST mismatch', 'not_started', { empty: true });
  assert.match(text(), /Enrollment not started/);
  assert.equal(text('client-entitlement-count'), '0 included features');
  await open('TEST incomplete', 'in_progress');
  assert.notEqual(text(), activeBanner);
  for (const record of [
    { empty: true }, { activation: 'another activation' }, { enrollment: { ready_for_access: false } },
    { enrollment: { member_access: 'suspended' } }, { enrollment: { account_claimed: false } }
  ]) {
    await open('TEST refresh', 'completed', record);
    assert.notEqual(text(), activeBanner);
  }
});

test('Late journey and benefit responses and failed reads cannot restore the previous contact banner', async t => {
  const { open, text } = drawer(t);
  let finish;
  await open('TEST late', 'completed', { delay: new Promise(resolve => { finish = resolve; }) });
  assert.notEqual(text(), activeBanner);
  await open('TEST current', 'completed');
  assert.equal(text(), activeBanner);
  finish();
  await tick();
  assert.equal(text('journey-route'), 'TEST current');
  assert.equal(text('client-entitlements-preview'), 'TEST current');
  await open('TEST unavailable', 'not_started', { failed: true });
  assert.notEqual(text(), activeBanner);
  assert.match(text('lifecycle-status'), /TEST read failed/);
});

const accessOnly = 'Member access is active. The enrollment workflow record is missing. Review the enrollment history.';

test('Verified access without a workflow is distinct from completion or a saved not-started workflow', async t => {
  const { open, text } = drawer(t);
  await open('TEST missing', null);
  assert.equal(text(), accessOnly);
  await open('TEST explicit', 'not_started');
  assert.equal(text(), 'Member access is active. The enrollment workflow has not started. Review the enrollment history.');
  await open('TEST completed', 'completed');
  assert.equal(text(), activeBanner);
  await open('TEST omitted', undefined);
  assert.doesNotMatch(text(), /is active|is complete|record is missing/);
});

test('Missing workflow never implies active access when any linked membership check fails', async t => {
  const { open, text } = drawer(t);
  for (const record of [
    { empty: true }, { activation: 'old' }, { enrollment: { ready_for_access: false } },
    { enrollment: { activation_id: null } }, { enrollment: { activation_status: 'pending' } },
    { enrollment: { account_claimed: false } }, { enrollment: { member_access: 'suspended' } },
    { enrollment: { membership_status: 'inactive' } }
  ]) {
    await open('TEST missing', null, record);
    assert.doesNotMatch(text(), /is active|is complete|Enrollment not started/);
  }
  await open('TEST blocked', null, { enrollment: { signing_blocker: 'Assignment is missing.' } });
  assert.equal(text(), 'Assignment is missing.');
  await open('TEST deposit', null, { enrollment: { external_payment: { currency: "USD", total_cents: 900000, paid_cents: 0, threshold_cents: 300000, threshold_met: false } } });
  assert.match(text(), /deposit threshold/);
  await open('TEST new', null, { enrollment: { enrollment_created: false } });
  assert.match(text(), /Enrollment not started. Choose a program and plan/);
});

test('Missing workflow waits for linked benefits and ignores late results for a different contact', async t => {
  const { open, text } = drawer(t);
  let finish;
  await open('TEST slow', null, { delay: new Promise(resolve => { finish = resolve; }) });
  assert.match(text(), /No enrollment workflow record/);
  assert.doesNotMatch(text(), /is active|is complete|Enrollment not started/);
  await open('TEST other', null, { empty: true });
  finish();
  await tick();
  assert.match(text(), /No enrollment workflow record/);
  assert.doesNotMatch(text(), /is active|is complete|Enrollment not started/);
});
