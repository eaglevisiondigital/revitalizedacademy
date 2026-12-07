const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const route = path.resolve(__dirname, '../member/messages');
const origin = 'https://member-fixture.invalid';

function installFixture(window, { userId = 'client-a', paid = true, hasCoach = true } = {}) {
  const sentAt = '2026-12-04T19:00:00Z';
  const linkedThread = {
    conversation_id: 'thread-a', title: 'Coaching with Elle', conversation_type: 'coach_client',
    status: 'active', last_message_at: sentAt, last_message_preview: 'How did your week go?', unread_count: 2,
  };
  const otherThread = {
    ...linkedThread, conversation_id: 'thread-b', title: 'Coaching with Justyn',
    last_message_preview: 'Ready for next week?', unread_count: 1,
  };
  const state = {
    requests: [], paid, userId, hasCoach, conversations: [
      linkedThread,
      { ...linkedThread, conversation_id: 'support-a', title: 'Account support', conversation_type: 'general_support' },
      { ...linkedThread, conversation_id: 'closed-a', title: 'Previous coach', status: 'closed' },
    ],
    otherConversations: [otherThread],
    messages: [
      { id: 'from-coach', conversation_id: 'thread-a', sender_user_id: 'coach-a',
        body: 'How did your week go?', message_type: 'text', created_at: sentAt, deleted_at: null },
      { id: 'from-client', conversation_id: 'thread-a', sender_user_id: 'client-a',
        body: '<img src=x onerror=alert(1)> It went well.', message_type: 'text', created_at: sentAt, deleted_at: null },
      { id: 'deleted', conversation_id: 'thread-a', sender_user_id: 'client-a',
        body: 'Deleted message', message_type: 'text', created_at: sentAt, deleted_at: sentAt },
      { id: 'other-coach', conversation_id: 'thread-b', sender_user_id: 'coach-b',
        body: 'Ready for next week?', message_type: 'text', created_at: sentAt, deleted_at: null },
    ],
    attachments: [],
  };
  const success = data => ({ data, error: null });
  const failure = (message, code) => ({ data: null, error: { message, code } });
  let authCallback;

  function request(query) {
    const { table, filters, operation } = query;
    state.requests.push(query);
    if (table === 'client_access') {
      const self = { user_id: state.userId, contact_id: `contact-${state.userId}`, status: 'active', needs_onboarding_claim: false };
      return success(filters.every(([key, value]) => self[key] === value) ? self : null);
    }
    if (table === 'my_client_coach_conversations' && state.failList) return failure('injected list failure');
    if (table === 'member_messages' && operation === 'insert') {
      const row = query.value;
      if (state.messages.some(message => message.id === row.id)) return failure('duplicate request', '23505');
      state.messages.push({ ...row, created_at: sentAt, deleted_at: null });
      if (state.loseSendResponse) {
        state.loseSendResponse = false;
        return failure('injected lost response');
      }
      return success(null);
    }
    if (table === 'member_messages' && state.failThread) return failure('injected thread failure');

    let rows;
    if (table === 'my_client_coach_conversations') {
      rows = !state.hasCoach ? [] : state.userId === 'client-a' ? state.conversations : state.otherConversations;
    } else if (table === 'member_messages') {
      rows = state.messages;
    } else if (table === 'my_message_attachments') {
      rows = state.attachments;
    } else {
      return failure('unexpected fixture table ' + table);
    }
    const matches = rows.filter(row => filters.every(([key, value]) => Array.isArray(value) ? value.includes(row[key]) : row[key] === value));
    const [start, end] = query.range || [0, matches.length - 1];
    const data = success(query.single ? matches[0] || null : matches.slice(start, end + 1).map(row => ({ ...row })));
    if (table === 'member_messages' && state.holdThread) return state.holdThread.promise.then(() => data);
    return data;
  }

  function from(table) {
    const query = { table, filters: [], operation: 'select', columns: null };
    const filter = (key, value) => { query.filters.push([key, value]); return builder; };
    const builder = {
      eq: filter, is: filter, in: filter,
      select(columns) { query.columns = columns; return builder; },
      order() { return builder; },
      limit() { return builder; },
      range(start, end) { query.range = [start, end]; return builder; },
      insert(value) { query.operation = 'insert'; query.value = value; return builder; },
      maybeSingle() { query.single = true; return builder; },
      single() { query.single = true; return builder; },
      then(resolve, reject) { return Promise.resolve(request(query)).then(resolve, reject); },
    };
    return builder;
  }

  const session = id => id ? { user: { id } } : null;
  state.emitAuth = (event, id) => { state.userId = id; authCallback(event, session(id)); };
  window.RVA_ENV ||= { supabaseUrl: 'https://supabase-fixture.invalid', supabaseKey: 'sb_publishable_fixture' };
  window.supabase = {
    createClient: () => ({
      auth: {
        onAuthStateChange(callback) {
          authCallback = callback;
          Promise.resolve().then(() => callback('INITIAL_SESSION', session(state.userId)));
          return { data: { subscription: { unsubscribe() {} } } };
        },
        async getUser() {
          state.requests.push({ name: 'getUser' });
          return success({ user: state.userId ? { id: state.userId } : null });
        },
        async signOut() { state.emitAuth('SIGNED_OUT', null); return success(null); },
      },
      from,
      async rpc(name, args) {
        state.requests.push({ name, args });
        if (name === 'member_paid_access_allowed') return success(state.paid);
        if (name === 'mark_my_conversation_read') {
          const row = [...state.conversations, ...state.otherConversations].find(x => x.conversation_id === args.p_conversation_id);
          if (!row) return success(false);
          state.beforeMarkConversationRead?.();
          if (args.p_message_id === null) return success(true);
          const displayed = state.messages.find(message => message.id === args.p_message_id &&
            message.conversation_id === row.conversation_id && !message.deleted_at);
          if (!displayed) return success(false);
          if (!row.last_read_at || row.last_read_at < displayed.created_at) row.last_read_at = displayed.created_at;
          row.unread_count = state.messages.filter(message => message.conversation_id === row.conversation_id &&
            message.sender_user_id !== state.userId && !message.deleted_at && message.created_at > row.last_read_at).length;
          return success(true);
        }
        return failure('unexpected fixture RPC ' + name);
      },
      storage: {
        from(bucket) {
          return {
            async createSignedUrl(path, expires) {
              state.requests.push({ bucket, path, expires });
              return success({ signedUrl: `${window.RVA_ENV.supabaseUrl}/signed/${path}` });
            },
          };
        },
      },
      functions: {
        async invoke(name, { body }) {
          const payload = Object.fromEntries(body.entries());
          state.requests.push({ name, payload });
          if (state.failUpload) return failure('injected upload failure');
          state.attachments.push({
            message_id: payload.message_id, original_filename: payload.file.name, storage_path: 'test-upload.pdf',
          });
          return success({ ok: true });
        },
      },
    }),
  };
  return state;
}

function fixture(t, options) {
  const html = readFileSync(path.join(route, 'index.html'), 'utf8');
  const code = readFileSync(path.join(route, 'messages.js'), 'utf8');
  const dom = new JSDOM(html, { url: origin + '/member/messages/', runScripts: 'outside-only' });
  t.after(() => dom.window.close());
  const state = installFixture(dom.window, options);
  dom.window.eval(code);
  return { window: dom.window, state, el: id => dom.window.document.getElementById('messages-' + id) };
}

function turn() { return new Promise(resolve => setTimeout(resolve, 5)); }

async function until(condition, label) {
  for (let attempt = 0; attempt < 120; attempt++) {
    if (condition()) return;
    await turn();
  }
  assert.fail(`Timed out waiting for ${label}`);
}

function listButton({ el }) { return el('list').querySelector('button'); }

async function openThread(ui) {
  await until(() => listButton(ui), 'a conversation button');
  listButton(ui).click();
  await until(() => !ui.el('form').hidden && ui.el('transcript').textContent.includes('How did your week go?'), 'the thread and composer');
}

function submit({ el, window }, text) {
  el('body').value = text;
  el('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
}

function writes({ state }) {
  return state.requests.filter(r => r.table === 'member_messages' && r.operation === 'insert');
}

test('signed-out visitors can reach enrollment sign-in and no private request is made', async t => {
  const ui = fixture(t, { userId: null });
  await until(() => !ui.el('sign-in').hidden, 'the sign-in link');
  assert.equal(ui.el('sign-in').getAttribute('href'), '/member/');
  assert.equal(ui.el('workspace').hidden, true);
  assert.equal(ui.state.requests.some(r => r.table || r.name === 'member_paid_access_allowed'), false);
});

test('members without paid access cannot reach private threads', async t => {
  const ui = fixture(t, { paid: false });
  await until(() => ui.state.requests.some(r => r.name === 'member_paid_access_allowed'), 'the member access check');
  await turn();
  assert.equal(ui.el('workspace').hidden, true);
  assert.equal(ui.state.requests.some(r => r.table === 'my_client_coach_conversations'), false);
});

test('only existing active coaching threads appear with their stored unread count', async t => {
  const ui = fixture(t);
  await until(() => listButton(ui), 'a conversation button');
  assert.equal(ui.el('workspace').hidden, false);
  const query = ui.state.requests.find(r => r.table === 'my_client_coach_conversations');
  assert.deepEqual(query.filters, [['conversation_type', 'coach_client'], ['status', 'active']]);
  assert.equal(ui.el('list').querySelectorAll('button').length, 1);
  assert.match(listButton(ui).textContent, /Coaching with Elle/);
  assert.match(listButton(ui).textContent, /How did your week go\?/);
  assert.match(ui.el('count').textContent, /\b2\b/);
  assert.equal(ui.el('thread').hidden, true);
  assert.equal(ui.state.requests.some(r => r.name === 'mark_my_conversation_read'), false);
});

test('an unlinked member sees an empty state with no conversation or composer created', async t => {
  const ui = fixture(t, { hasCoach: false });
  await until(() => ui.state.requests.some(r => r.table === 'my_client_coach_conversations'), 'the conversation list');
  await turn();
  assert.match(ui.el('list-status').textContent, /coach|conversation/i);
  assert.equal(listButton(ui), null);
  assert.equal(ui.el('form').hidden, true);
  assert.equal(writes(ui).length, 0);
});

test('a failed conversation list can be retried through the access gate', async t => {
  const ui = fixture(t);
  ui.state.failList = true;
  await until(() => !ui.el('retry').hidden, 'the retry button');
  assert.equal(ui.el('workspace').hidden, true);
  ui.state.failList = false;
  ui.el('retry').click();
  await until(() => listButton(ui), 'the retried conversation list');
  assert.equal(ui.el('workspace').hidden, false);
});

test('opening a thread reads only that conversation, renders text safely, and updates existing unread state', async t => {
  const ui = fixture(t);
  await openThread(ui);
  const query = ui.state.requests.find(r => r.table === 'member_messages');
  assert.deepEqual(query.filters, [['conversation_id', 'thread-a'], ['deleted_at', null]]);
  const transcript = ui.el('transcript');
  assert.match(transcript.textContent, /How did your week go\?/);
  assert.match(transcript.textContent, /<img src=x onerror=alert\(1\)> It went well\./);
  assert.equal(transcript.querySelector('img'), null);
  assert.doesNotMatch(transcript.textContent, /Deleted message|Ready for next week/);
  await until(() => ui.state.requests.some(r => r.name === 'mark_my_conversation_read'), 'the read-state update');
  assert.deepEqual({ ...ui.state.requests.find(r => r.name === 'mark_my_conversation_read').args }, {
    p_conversation_id: 'thread-a', p_message_id: 'from-client',
  });
  await until(() => !/\b2\b/.test(ui.el('count').textContent), 'the refreshed unread count');
});

test('a coach reply arriving after the transcript is loaded stays unread until displayed', async t => {
  const ui = fixture(t);
  ui.state.beforeMarkConversationRead = () => {
    const text = 'One more thing before next week.';
    const time = '2026-12-04T19:05:00Z';
    ui.state.messages.push({ id: 'late-coach-reply', conversation_id: 'thread-a', sender_user_id: 'coach-a',
      body: text, created_at: time, deleted_at: null });
    Object.assign(ui.state.conversations[0], {
      last_message_at: time, last_message_preview: text, unread_count: 3,
    });
    ui.state.beforeMarkConversationRead = null;
  };

  await openThread(ui);
  assert.doesNotMatch(ui.el('transcript').textContent, /One more thing/);
  assert.equal(ui.el('count').textContent, '1 unread');

  ui.el('close').click();
  await openThread(ui);
  assert.match(ui.el('transcript').textContent, /One more thing/);
  assert.equal(ui.el('count').hidden, true);
});

test('an empty thread checks access without marking any message as read', async t => {
  const ui = fixture(t);
  ui.state.messages = ui.state.messages.filter(message => message.conversation_id !== 'thread-a');
  ui.state.conversations[0].unread_count = 0;
  await until(() => listButton(ui), 'an empty conversation button');
  listButton(ui).click();
  await until(() => !ui.el('form').hidden, 'the composer for an empty conversation');
  const read = ui.state.requests.find(r => r.name === 'mark_my_conversation_read');
  assert.deepEqual({ ...read.args }, { p_conversation_id: 'thread-a', p_message_id: null });
  assert.match(ui.el('thread-status').textContent, /No messages yet/);
  assert.equal(ui.state.conversations[0].last_read_at, undefined);
});

test('opening a longer conversation includes earlier and later pages of history', async t => {
  const ui = fixture(t);
  ui.state.messages.push(...Array.from({ length: 104 }, (_, index) => ({
    id: `history-${index}`, conversation_id: 'thread-a', sender_user_id: 'coach-a',
    body: `Coaching history ${index + 1}`, message_type: 'text', created_at: '2026-12-04T19:00:00Z', deleted_at: null,
  })));
  await openThread(ui);
  const queries = ui.state.requests.filter(r => r.table === 'member_messages' && r.operation === 'select');
  assert.equal(queries.length, 2);
  assert.equal(queries[0].range[0], 0);
  assert.equal(queries[1].range[0], queries[0].range[1] + 1);
  const texts = [...ui.el('transcript').querySelectorAll('p')].map(node => node.textContent);
  assert.ok(texts.includes('Coaching history 1'));
  assert.ok(texts.includes('Coaching history 104'));
});

test('a failed thread read exposes an error without opening the composer or marking the thread read', async t => {
  const ui = fixture(t);
  ui.state.failThread = true;
  await until(() => listButton(ui), 'a conversation button');
  listButton(ui).click();
  await until(() => /unable|could not|try again/i.test(ui.el('thread-status').textContent), 'the thread load error');
  assert.equal(ui.el('form').hidden, true);
  assert.equal(ui.state.requests.some(r => r.name === 'mark_my_conversation_read'), false);
  assert.match(ui.el('count').textContent, /\b2\b/);
});

test('the composer ignores whitespace and sends the trimmed reply as the verified member', async t => {
  const ui = fixture(t);
  await openThread(ui);
  submit(ui, '   ');
  await turn();
  assert.equal(writes(ui).length, 0);
  const unsupported = new ui.window.File(['fixture'], 'unsupported.txt', { type: 'text/plain' });
  Object.defineProperty(ui.el('file'), 'files', { value: [unsupported], configurable: true });
  submit(ui, 'This file cannot be sent.');
  assert.match(ui.el('send-status').textContent, /supported file/i);
  assert.equal(writes(ui).length, 0);
  delete ui.el('file').files;
  submit(ui, '  My coach reply.  ');
  await until(() => ui.el('transcript').textContent.includes('My coach reply.'), 'the sent reply');
  const [write] = writes(ui);
  assert.match(write.value.id, /^[\da-f]{8}-[\da-f-]{27}$/i);
  assert.equal(write.value.conversation_id, 'thread-a');
  assert.equal(write.value.sender_user_id, 'client-a');
  assert.equal(write.value.sender_contact_id, 'contact-client-a');
  assert.equal(write.value.body, 'My coach reply.');
  assert.equal(write.value.message_type, 'text');
  assert.equal(ui.el('body').value, '');
});

test('a lost send response keeps the draft and retries the same request without duplicating text', async t => {
  const ui = fixture(t);
  ui.state.loseSendResponse = true;
  await openThread(ui);
  submit(ui, 'Please confirm this once.');
  await until(() => /unable|could not|try again/i.test(ui.el('send-status').textContent), 'the send error');
  assert.equal(ui.el('body').value, 'Please confirm this once.');
  submit(ui, 'Please confirm this once.');
  await until(() => ui.el('transcript').textContent.includes('Please confirm this once.'), 'the replayed reply');
  const [first, retry] = writes(ui);
  assert.equal(retry.value.id, first.value.id);
  assert.equal(ui.state.messages.filter(row => row.body === 'Please confirm this once.').length, 1);
});

test('existing attachments receive signed read links and new uploads retry using the hardened endpoint', async t => {
  const ui = fixture(t);
  ui.state.attachments.push({ message_id: 'from-coach', original_filename: 'Coach notes.pdf', storage_path: 'coach-notes.pdf' });
  await openThread(ui);
  await until(() => ui.el('transcript').querySelector('a'), 'the existing attachment link');
  const link = ui.el('transcript').querySelector('a');
  assert.equal(link.textContent, 'Coach notes.pdf');
  assert.equal(link.href, ui.window.RVA_ENV.supabaseUrl + '/signed/coach-notes.pdf');
  assert.match(link.rel, /noopener/);

  const upload = new ui.window.File(['%PDF-fixture'], 'Client notes.pdf', { type: 'application/pdf' });
  Object.defineProperty(ui.el('file'), 'files', { value: [upload], configurable: true });
  ui.state.failUpload = true;
  submit(ui, 'Here are my notes.');
  await until(() => /attachment/i.test(ui.el('send-status').textContent) && !ui.el('send').disabled, 'the failed attachment');
  ui.state.failUpload = false;
  submit(ui, 'Here are my notes.');
  await until(() => ui.el('transcript').textContent.includes('Client notes.pdf'), 'the retried attachment');
  const uploads = ui.state.requests.filter(r => r.name === 'member-message-attachment-upload');
  assert.equal(uploads.length, 2);
  assert.equal(uploads[0].payload.request_id, uploads[1].payload.request_id);
  assert.equal(uploads[0].payload.message_id, uploads[1].payload.message_id);
  assert.equal(uploads[0].payload.conversation_id, 'thread-a');
  assert.equal(uploads[0].payload.file.name, 'Client notes.pdf');
  assert.equal(ui.state.messages.filter(row => row.body === 'Here are my notes.').length, 1);
});

test('changing accounts clears private text and ignores an earlier account’s in-flight thread read', async t => {
  const ui = fixture(t);
  await until(() => listButton(ui), 'Client A’s conversation');
  const previousButton = listButton(ui);
  let release;
  ui.state.holdThread = { promise: new Promise(resolve => { release = resolve; }) };
  previousButton.click();
  await until(() => ui.state.requests.some(r => r.table === 'member_messages'), 'Client A’s in-flight read');
  ui.state.emitAuth('SIGNED_IN', 'client-b');
  assert.equal(ui.el('workspace').hidden, true);
  assert.equal(ui.el('transcript').textContent, '');
  delete ui.state.holdThread;
  release();
  await until(() => ui.el('list').textContent.includes('Coaching with Justyn'), 'Client B’s conversation');
  previousButton.click();
  await turn();
  assert.equal(ui.el('thread').hidden, true);
  assert.doesNotMatch(ui.el('list').textContent, /Coaching with Elle/);
  assert.equal(ui.state.requests.some(r => r.name === 'mark_my_conversation_read' && r.args.p_conversation_id === 'thread-a'), false);
});

test('signing out clears the open thread and any unsent draft', async t => {
  const ui = fixture(t);
  await openThread(ui);
  ui.el('body').value = 'This draft is private.';
  ui.el('sign-out').click();
  await until(() => !ui.el('sign-in').hidden, 'the signed-out message');
  assert.equal(ui.el('workspace').hidden, true);
  assert.equal(ui.el('transcript').textContent, '');
  assert.equal(ui.el('body').value, '');
});

test('back and forward restore rechecks the current account before showing any private messages', async t => {
  const ui = fixture(t);
  await openThread(ui);
  ui.el('body').value = 'This draft is private.';
  ui.window.dispatchEvent(new ui.window.PageTransitionEvent('pagehide', { persisted: true }));
  assert.equal(ui.el('workspace').hidden, true);
  assert.equal(ui.el('list').textContent, '');
  assert.equal(ui.el('transcript').textContent, '');
  assert.equal(ui.el('body').value, '');

  ui.state.userId = 'client-b';
  ui.window.dispatchEvent(new ui.window.PageTransitionEvent('pageshow', { persisted: true }));
  assert.equal(ui.el('workspace').hidden, true);
  await until(() => ui.el('list').textContent.includes('Coaching with Justyn'), 'Client B’s conversation');
  assert.equal(ui.el('workspace').hidden, false);
  assert.equal(ui.state.requests.filter(request => request.name === 'getUser').length, 2);
  assert.doesNotMatch(ui.el('list').textContent, /Coaching with Elle/);
  assert.equal(ui.el('transcript').textContent, '');
});
