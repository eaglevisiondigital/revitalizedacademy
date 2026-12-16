const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const root = resolve(__dirname, '..');
const html = readFileSync(resolve(root, 'portal/index.html'), 'utf8');
const script = readFileSync(resolve(root, 'portal/portal-coaching.js'), 'utf8');
const settle = () => new Promise((done) => setImmediate(done));

function fixture(t) {
  const dom = new JSDOM(html, { runScripts: 'outside-only' });
  t.after(() => dom.window.close());
  const { window } = dom;
  const { document } = window;
  const reads = [];
  const inserts = [];
  const edits = [];
  const habitRows = [
    { id: 'habit-a', contact_id: 'a', title: 'Fixture water', unit: 'cups', status: 'active', frequency: 'daily', target_per_period: 2, updated_at: '2026-12-01' },
    { id: 'habit-paused', contact_id: 'a', title: 'Fixture walk', unit: 'minutes', status: 'paused' }
  ];
  let actor = 'fixture-staff';
  const permissions = new Set(['coaching.view', 'coaching.manage', 'health.private.view']);
  const authClient = {
    from(table) {
      const filters = {};
      const query = {
        select: () => query,
        eq(key, value) { filters[key] = value; return query; },
        order: () => query,
        limit: () => query,
        maybeSingle: () => query,
        insert(row) {
          assert.equal(table, 'client_habits');
          return new Promise((done) => inserts.push({ row, resolve(error = null) {
            if (!error) habitRows.push({ ...row, id: 'created-habit' });
            done({ error });
          } }));
        },
        then(done) {
          if (table === 'client_access') return done({ data: { membership_id: `membership-${filters.contact_id}` } });
          if (table === 'client_memberships') return done({ data: { id: filters.id } });
          if (table === 'client_habits') return done({ data: habitRows.filter((row) => row.contact_id === filters.contact_id) });
          assert.notEqual(table, 'habit_checkins');
          return done({ data: [] });
        }
      };
      return query;
    },
    rpc(name, args) {
      if (name === 'edit_coaching_habit') {
        edits.push(args);
        Object.assign(habitRows[0],{frequency:args.p_frequency,target_per_period:args.p_target,title:args.p_title});
        return {data:args.p_habit_id};
      }
      assert.equal(name, 'read_coaching_habit_checkins');
      return new Promise((done) => reads.push({ contact: args.p_contact_id, resolve: done }));
    }
  };
  window.RA_PORTAL = {
    authClient,
    currentUserId: () => actor,
    hasPermission: (key) => permissions.has(key),
    titleCase: (value) => value,
    formatDate: (value) => value.slice(0, 10),
    staffDirectory: () => [],
    loadDashboard: async () => {}
  };
  window.eval(script);
  const el = (id) => document.getElementById(id);
  return {
    el, reads, inserts, edits,
    async contact(id) {
      document.dispatchEvent(new window.CustomEvent('ra:contact-opened', {
        detail: { contactId: id, contact: { id } }
      }));
      await settle();
    },
    open() { el('client-manage-coaching').click(); },
    close() { document.querySelector('button[data-coaching-close]').click(); },
    signOut() {
      actor = null;
      document.dispatchEvent(new window.CustomEvent('ra:contact-closed'));
    },
    deny(permission) { permissions.delete(permission); },
    permissionsEvent(event) { document.dispatchEvent(new window.CustomEvent(event)); },
    submit() {
      el('coaching-habit-form').dispatchEvent(new window.Event('submit', { cancelable: true }));
    }
  };
}

test('Coaching reads only the selected contact and displays dated check-ins separately from assignments', async (t) => {
  const f = fixture(t);
  await f.contact('a');
  assert.equal(f.reads.length, 0);
  f.open();
  assert.deepEqual(f.reads.map((read) => read.contact), ['a']);
  const logs = f.el('coaching-habit-checkins');
  assert.equal(logs.children.length, 0);

  f.reads[0].resolve({ data: [
    { habit_id: 'habit-a', checkin_date: '2026-12-02', value: 2, note: 'private fixture note' },
    { habit_id: 'habit-paused', checkin_date: '2026-12-01', value: 0 }
  ] });
  await settle();
  assert.deepEqual(Array.from(logs.querySelectorAll('time'), (time) => time.dateTime), ['2026-12-02', '2026-12-01']);
  assert.match(logs.textContent, /Fixture water.*2 cups.*Fixture walk.*0 minutes/);
  assert.doesNotMatch(logs.textContent, /private fixture note/);
  assert.doesNotMatch(f.el('coaching-habit-list').textContent, /Fixture walk/);
});

test('late or denied reads cannot repopulate a different contact or a closed Coaching panel', async (t) => {
  const f = fixture(t);
  await f.contact('a');
  f.open();
  await f.contact('b');
  f.open();
  f.reads[1].resolve({ error: { message: 'Denied synthetic contact' } });
  await settle();
  f.reads[0].resolve({ data: [{ habit_id: 'habit-a', checkin_date: '2026-12-02', value: 2 }] });
  await settle();
  assert.equal(f.el('coaching-habit-checkins').textContent, '');
  assert.equal(f.el('coaching-habit-checkin-status').textContent, 'Habit check-ins could not be loaded.');
  assert.equal(f.el('coaching-modal').getAttribute('aria-hidden'), 'false');

  f.close();
  f.open();
  f.signOut();
  f.reads[2].resolve({ data: [{ habit_id: 'habit-a', checkin_date: '2026-12-02', value: 2 }] });
  await settle();
  assert.equal(f.el('coaching-habit-checkins').textContent, '');
  assert.equal(f.el('coaching-habit-checkin-status').textContent, '');
  assert.equal(f.el('coaching-modal').getAttribute('aria-hidden'), 'true');
});

test('assignment submit retains selected membership and resets the form after insertion', async (t) => {
  const f = fixture(t);
  await f.contact('a');
  f.open();
  f.reads[0].resolve({ data: [] });
  await settle();
  assert.equal(f.el('coaching-habit-checkin-status').textContent, 'No habit check-ins yet.');

  f.el('coaching-habit-title').value = ' Fixture stretch ';
  f.el('coaching-habit-frequency').value = 'weekly';
  f.el('coaching-habit-target').value = '3';
  f.submit();
  f.submit();
  assert.equal(f.inserts.length, 1);
  assert.equal(f.el('coaching-add-habit').disabled, true);
  assert.equal(f.inserts[0].row.contact_id, 'a');
  assert.equal(f.inserts[0].row.membership_id, 'membership-a');
  assert.equal(f.inserts[0].row.created_by, 'fixture-staff');
  assert.equal(f.inserts[0].row.title, 'Fixture stretch');
  f.inserts[0].resolve();
  await settle();

  assert.equal(f.el('coaching-habit-title').value, '');
  assert.equal(f.el('coaching-habit-frequency').value, 'daily');
  assert.equal(f.el('coaching-habit-target').value, '1');
  assert.equal(f.el('coaching-add-habit').disabled, false);
  assert.match(f.el('coaching-habit-status').textContent, /Habit added/);
  assert.match(f.el('coaching-habit-list').textContent, /Fixture stretch/);
});

test('a stale assignment reply cannot change a new contact form, and hidden Coaching never requests check-ins', async (t) => {
  const f = fixture(t);
  await f.contact('a');
  f.open();
  f.reads[0].resolve({ data: [] });
  f.el('coaching-habit-title').value = 'Fixture A habit';
  f.submit();
  await f.contact('b');
  f.deny('coaching.view');
  f.open();
  assert.equal(f.reads.length, 1);
  f.el('coaching-habit-title').value = 'Fixture B draft';
  f.inserts[0].resolve();
  await settle();
  assert.equal(f.el('coaching-habit-title').value, 'Fixture B draft');
  assert.equal(f.el('coaching-habit-status').textContent, '');
});

test('private read and assignment controls require their respective existing permissions', async (t) => {
  const f = fixture(t);
  await f.contact('a');
  f.open();
  f.permissionsEvent('ra:permissions-refresh');
  f.deny('health.private.view');
  f.deny('coaching.manage');
  f.permissionsEvent('ra:permissions-loaded');
  f.reads[0].resolve({ data: [{ habit_id: 'habit-a', checkin_date: '2026-12-02', value: 2 }] });
  f.el('coaching-habit-title').value = 'Unauthorized fixture habit';
  f.submit();
  await settle();

  assert.equal(f.reads.length, 1);
  assert.equal(f.inserts.length, 0);
  assert.equal(f.el('coaching-habit-checkins').textContent, '');
  assert.ok(f.el('coaching-habit-checkin-section').classList.contains('hidden'));
  assert.ok(f.el('coaching-habit-form').classList.contains('hidden'));
  assert.equal(f.el('coaching-modal').getAttribute('aria-hidden'), 'false');
});

test('Edit habit preloads the assigned row, cancels cleanly and submits a versioned edit without reinserting', async t => {
  const f = fixture(t);
  await f.contact('a');
  f.open();
  const edit = f.el('coaching-habit-list').querySelector('button');
  edit.click();
  assert.equal(f.el('coaching-habit-title').value,'Fixture water');
  assert.equal(f.el('coaching-habit-target').value,'2');
  f.el('coaching-cancel-habit').click();
  assert.equal(f.el('coaching-habit-title').value,'');
  edit.click();
  f.el('coaching-habit-frequency').value='weekly';
  f.el('coaching-habit-target').value='3';
  f.submit();
  f.submit();
  await settle();
  assert.equal(f.inserts.length,0);
  assert.equal(f.edits.length,1);
  assert.equal(f.edits[0].p_contact_id,'a');
  assert.equal(f.edits[0].p_habit_id,'habit-a');
  assert.equal(f.edits[0].p_updated_at,'2026-12-01');
  assert.equal(f.edits[0].p_frequency,'weekly');
  assert.equal(f.edits[0].p_target,3);
  assert.match(f.el('coaching-habit-list').textContent,/weekly.*Target 3/);
});
