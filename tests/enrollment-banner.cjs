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
  await open('TEST direct', 'not_started', {enrollment: {
    agreement_status: 'signed', external_payment: {currency: 'CAD', total_cents: 26700, paid_cents: 26700,
      threshold_cents: 8900, threshold_met: true}
  }});
  assert.match(text(), /Agreement signed.*No completed enrollment form/);
  assert.notEqual(text(), activeBanner);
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
