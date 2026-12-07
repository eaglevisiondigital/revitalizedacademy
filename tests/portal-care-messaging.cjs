const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const portal = path.join(__dirname, '..', 'portal');
const html = readFileSync(path.join(portal, 'index.html'), 'utf8');
const script = readFileSync(path.join(portal, 'portal-member-messaging.js'), 'utf8');
const clients = [
  { conversation_id: 'one', contact_id: 'a', staff_user_id: 'coach', title: 'Client One' },
  { conversation_id: 'two', contact_id: 'b', staff_user_id: 'coach', title: 'Client Two' },
];

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

async function until(predicate) {
  for (let attempt = 0; attempt < 50; attempt++) {
    if (predicate()) return;
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  assert.ok(predicate(), 'Expected the inbox update to complete');
}

function fixture(t) {
  const dom = new JSDOM(html, { runScripts: 'outside-only', url: 'https://fixture.invalid/portal/' });
  t.after(() => dom.window.close());
  const { document, Event } = dom.window;
  const state = { epoch: 1, inserts: [], reads: [], uploads: [], attachmentRows: [] };
  const ok = data => ({ data, error: null });
  const client = {
    from(table) {
      const filters = {};
      let write;
      const query = {
        select: () => query,
        order: () => query,
        is: () => query,
        in: () => query,
        single: () => query,
        eq(name, value) { filters[name] = value; return query; },
        insert(row) { write = row; return query; },
        update(row) { write = row; return query; },
        then(resolve, reject) {
          let result = ok([]);
          if (table === 'admin_staff_inbox') result = state.inboxWait?.promise || ok(clients);
          if (table === 'member_messages' && write) {
            state.inserts.push(write);
            result = state.sendWait?.promise || ok({ id: 'sent-id' });
          }
          if (table === 'member_messages' && !write) {
            result = filters.conversation_id === 'one' && state.firstThreadWait
              ? state.firstThreadWait.promise : ok([{
                id: filters.conversation_id, body: `Message for ${filters.conversation_id}`,
                sender_user_id: 'client', created_at: '2026-12-07T15:00:00Z',
              }]);
          }
          if (table === 'member_conversation_participants') state.reads.push(filters.conversation_id);
          if (table === 'member_message_attachments' && write) state.attachmentRows.push(write);
          return Promise.resolve(result).then(resolve, reject);
        },
      };
      return query;
    },
    storage: { from: () => ({
      upload: async (name, file) => { state.uploads.push({ name, file }); return ok(null); },
    }) },
  };
  dom.window.RA_PORTAL = {
    authClient: client,
    currentUserId: () => 'coach',
    titleCase: value => value,
    formatDate: () => 'Today',
    captureStaffSession: () => ({ epoch: state.epoch, userId: 'coach' }),
    isStaffSessionCurrent: token => token?.epoch === state.epoch,
  };
  dom.window.eval(script);
  const el = id => document.getElementById(id);
  return {
    state, ok, el,
    loadInbox: () => document.dispatchEvent(new Event('ra:dashboard-loaded')),
    reset: () => { state.epoch++; document.dispatchEvent(new Event('ra:staff-access-reset')); },
    open: index => el('staff-inbox-list').querySelectorAll('button')[index].click(),
    draft(body, name) {
      el('staff-message-body').value = body;
      Object.defineProperty(el('staff-message-file'), 'files', {
        configurable: true,
        get: () => [{ name, size: 20, type: 'application/pdf' }],
      });
    },
    send: () => el('staff-message-form').dispatchEvent(new Event('submit', { cancelable: true })),
  };
}

test('a late transcript cannot replace the newly selected client or mark the old thread read', async t => {
  const ui = fixture(t);
  ui.state.firstThreadWait = deferred();
  ui.loadInbox();
  await until(() => ui.el('staff-inbox-list').querySelectorAll('button').length === 2);
  ui.open(0);
  ui.open(1);
  await until(() => ui.el('staff-message-thread').textContent.includes('Message for two'));
  ui.state.firstThreadWait.resolve(ui.ok([{ id: 'late', body: 'Older client transcript' }]));
  await new Promise(resolve => setImmediate(resolve));
  assert.match(ui.el('staff-message-thread').textContent, /Message for two/);
  assert.doesNotMatch(ui.el('staff-message-thread').textContent, /Older client transcript/);
  assert.deepEqual(ui.state.reads, ['two']);
});

test('a pending response keeps its original client and attachment when the coach opens another thread', async t => {
  const ui = fixture(t);
  ui.state.sendWait = deferred();
  ui.loadInbox();
  await until(() => ui.el('staff-inbox-list').querySelectorAll('button').length === 2);
  ui.open(0);
  await until(() => ui.el('staff-message-thread').textContent.includes('Message for one'));
  ui.draft('First client reply', 'first.pdf');
  ui.send();
  ui.send();
  await until(() => ui.state.inserts.length > 0);
  ui.open(1);
  ui.draft('Second client draft', 'second.pdf');
  ui.state.sendWait.resolve(ui.ok({ id: 'sent-id' }));
  await until(() => ui.state.attachmentRows.length > 0);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(ui.state.inserts.length, 1);
  assert.equal(ui.state.inserts[0].conversation_id, 'one');
  assert.equal(ui.state.uploads[0].name, 'one/sent-id/first.pdf');
  assert.equal(ui.el('staff-message-body').value, 'Second client draft');
  assert.equal(ui.el('staff-message-title').textContent, 'Client Two');
});

test('staff session reset clears the visible inbox and ignores its in-flight load', async t => {
  const ui = fixture(t);
  ui.loadInbox();
  await until(() => ui.el('staff-inbox-list').textContent.includes('Client One'));
  ui.open(0);
  await until(() => ui.el('staff-message-thread').textContent.includes('Message for one'));
  ui.state.inboxWait = deferred();
  ui.loadInbox();
  await new Promise(resolve => setImmediate(resolve));
  ui.reset();
  ui.state.inboxWait.resolve(ui.ok(clients));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(ui.el('staff-inbox-list').textContent, '');
  assert.equal(ui.el('staff-message-thread').textContent, '');
  assert.equal(ui.el('staff-message-modal').getAttribute('aria-hidden'), 'true');
});
