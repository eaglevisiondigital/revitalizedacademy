'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { JSDOM } = require('jsdom');

const source = readFileSync('member/member110.js', 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));

async function composer(t) {
  const { window } = new JSDOM(`
    <div id="rm-message-modal"><h2 id="rm-message-title"></h2><div id="rm-message-thread"></div>
      <form id="rm-message-form"><textarea id="rm-message-body"></textarea>
        <input type="file" id="rm-message-file"><button type="submit">Send</button>
      </form>
      <p id="rm-message-status"></p><button data-message-close>Close</button>
    </div>`, { runScripts: 'outside-only' });
  t.after(() => window.close());
  const $ = selector => window.document.querySelector(selector);
  // Supply the unrelated dashboard controls that register listeners at startup.
  for (const [, id] of source.matchAll(/el\("([\w-]+)"\)\.addEventListener/g)) {
    if (!window.document.getElementById(id)) {
      const node = window.document.createElement('button');
      node.id = id;
      window.document.body.append(node);
    }
  }
  const inserts = [], uploads = [], reads = [];
  const api = {
    user: 'member',
    insert: () => ({}),
    existing: () => ({ data: inserts[0] }),
    upload: id => ({ data: { ok: true, attachment_id: id } }),
  };
  const client = {
    auth: { onAuthStateChange() {}, getUser: async () => ({ data: { user: { id: api.user } } }) },
    from(table) {
      const filters = {};
      return {
        select() { return this; },
        eq(key, value) { filters[key] = value; return this; },
        is(key, value) { filters[key] = value; return this; },
        order() { return { data: [] }; },
        update() { return this; },
        maybeSingle() { reads.push(filters); return api.existing(); },
        insert(row) { inserts.push({ ...row }); return api.insert(row); },
      };
    },
    functions: { invoke(name, { body }) {
      const payload = Object.fromEntries(body);
      uploads.push({ name, ...payload });
      return api.upload(payload.request_id);
    } },
  };
  window.supabase = { createClient: () => client };
  // The retired shell has no entry HTML. Replace only session bootstrap and
  // full dashboard refresh. Exercise the shipped open, submit and close code.
  window.eval(source.replace('  resolveSession();', `
    currentMember = {user_id:'member',contact_id:'client'};
    loadDashboard = async () => {};
    window.openThread = id => openConversation({conversation_id:id});
  `));
  await window.openThread('first');
  const form = $('form');
  const body = $('textarea');
  const input = $('input');
  body.value = 'A short note';
  const file = () => {
    const selected = new window.File(['%PDF-1.7'], 'note.pdf', { type: 'application/pdf' });
    Object.defineProperty(input, 'files', { value: [selected], configurable: true });
  };
  const submit = () => {
    form.dispatchEvent(new window.Event('submit', { cancelable: true }));
    return settle();
  };
  return { api, inserts, uploads, reads, submit, file, body, open: window.openThread,
    status: $('p'), button: $('form button'), close: $('[data-message-close]') };
}

test('lost confirmation reuses the message ID and verifies the complete saved identity', async t => {
  const c = await composer(t);
  c.api.insert = () => { throw Error('offline after commit'); };
  await c.submit();
  assert.equal(c.button.disabled, false);
  assert.equal(c.body.value, 'A short note');
  c.api.insert = () => ({ error: { code: '23505' } });
  await c.submit();
  assert.ok(c.inserts[0].id);
  assert.deepEqual(c.inserts[1], c.inserts[0]);
  assert.deepEqual(c.reads, [{ id: c.inserts[0].id, conversation_id: 'first', sender_user_id: 'member', deleted_at: null }]);
  assert.equal(c.status.textContent, 'Sent.');
  assert.equal(c.body.value, '');
  c.body.value = 'A short note';
  c.api.insert = () => ({});
  await c.submit();
  assert.notEqual(c.inserts[2].id, c.inserts[0].id);
});

test('conflicting duplicates never attach files or report success', async t => {
  const c = await composer(t);
  c.file();
  c.api.insert = () => ({ error: { code: '23505' } });
  for (const key of ['id', 'conversation_id', 'sender_user_id', 'sender_contact_id', 'body']) {
    c.api.existing = () => ({ data: { ...c.inserts[0], [key]: 'different' } });
    await c.submit();
    assert.match(c.status.textContent, /could not be confirmed/);
  }
  assert.equal(c.uploads.length, 0);
  assert.equal(c.body.value, 'A short note');
});

test('attachment retries leave the saved message alone and keep a file-specific request ID', async t => {
  const c = await composer(t);
  c.file();
  c.api.upload = () => ({ error: { message: 'lost reply' } });
  await c.submit();
  await c.submit();
  assert.match(c.status.textContent, /Retry the attachment/);
  const [first, second] = c.uploads;
  assert.equal(first.name, 'member-message-attachment-upload');
  assert.equal(first.conversation_id, 'first');
  assert.equal(first.message_id, c.inserts[0].id);
  assert.ok(first.request_id && first.request_id !== first.message_id);
  assert.equal(first.request_id, second.request_id);
  c.file();
  c.api.upload = id => ({ data: { ok: true, attachment_id: id } });
  await c.submit();
  assert.notEqual(c.uploads[2].request_id, first.request_id);
  assert.equal(c.inserts.length, 1);
  assert.equal(c.status.textContent, 'Sent.');
});

test('a second submit is ignored and closing during a send cannot affect a reopened conversation', async t => {
  const c = await composer(t);
  let release;
  c.file();
  c.api.insert = () => new Promise(resolve => { release = resolve; });
  await c.submit();
  assert.equal(c.button.disabled, true);
  assert.equal(c.body.disabled, true);
  await c.submit();
  assert.equal(c.inserts.length, 1);
  c.close.click();
  assert.equal(c.body.disabled, false);
  await c.open('second');
  c.body.value = 'A short note';
  release({});
  await settle();
  assert.equal(c.uploads.length, 0);
  assert.equal(c.body.value, 'A short note');
  assert.equal(c.status.textContent, '');
  c.api.insert = () => ({});
  await c.submit();
  assert.equal(c.inserts[1].conversation_id, 'second');
  assert.notEqual(c.inserts[1].id, c.inserts[0].id);
});

test('edited body starts a new request and an account change stops the send', async t => {
  const c = await composer(t);
  c.api.insert = () => ({ error: { code: 'REQUEST_FAILED' } });
  await c.submit();
  c.body.value = 'Revised';
  await c.submit();
  assert.equal(c.reads.length, 0);
  assert.notEqual(c.inserts[1].id, c.inserts[0].id);
  c.api.user = 'other';
  await c.submit();
  assert.equal(c.inserts.length, 2);
  assert.equal(c.button.disabled, false);
});
