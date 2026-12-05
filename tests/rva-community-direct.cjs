const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const source = read('js/rva-community-messages.js');
const page = read('member/messages/messages.js');
const previewUrl = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
const flush = () => new Promise(resolve => setTimeout(resolve, 0));
const rpcResponse = data => ({ data, error: null });
const rpcError = message => ({ data: null, error: { message } });

function thread(id, kind = 'care', unreadCount = 0) {
  return {
    id, kind, title: `Conversation ${id}`, participant_names: ['Assigned member'],
    unread_count: unreadCount
  };
}

function message(id, body, sender = 'team') {
  return { id, body, sender_id: sender, sender_name: 'Assigned coach', created_at: '2026-11-30T16:00:00Z' };
}

function harness(t, respond, options = {}) {
  const { window } = new JSDOM('<main></main>', { url: 'https://preview.example', runScripts: 'outside-only' });
  t.after(() => window.close());
  const root = window.document.querySelector('main');
  const calls = [];
  const supabase = {
    async rpc(name, params) {
      calls.push({ name, params });
      return respond(name, params) || rpcResponse(null);
    }
  };
  window.eval(source);
  const controller = window.RVACommunityMessages.mount(root, { supabase, viewerId: 'viewer', ...options });
  function submit(selector) {
    root.querySelector(selector).dispatchEvent(new window.Event('submit', { cancelable: true }));
  }
  function draft(value) {
    const input = root.querySelector('textarea');
    input.value = value;
    input.dispatchEvent(new window.Event('input'));
  }
  return { controller, root, calls, submit, draft };
}

test('care inbox lists authorized care rows, real unread counts, and role-labelled recipients', async t => {
  const fixture = harness(t, name => {
    if (name === 'community_list_threads') return rpcResponse([
      { ...thread('team', 'care', 2), title: 'Assigned member' }, thread('family', 'household')
    ]);
    if (name === 'community_care_recipients') return rpcResponse([
      { user_id: 'coach', display_name: 'Assigned Coach', role: 'coach' },
      { user_id: 'advocate', display_name: 'Assigned Advocate', role: 'health_advocate' },
      { user_id: 'staff', display_name: 'Assigned Support', role: 'staff' }
    ]);
  });
  await flush();
  assert.equal(fixture.root.querySelector('.rva-messages-unread').textContent, '2 unread');
  assert.equal(fixture.root.querySelector('.rva-messages-list button').textContent, 'Assigned member2 unread');
  assert.doesNotMatch(fixture.root.textContent, /Conversation family/);
  assert.deepEqual([...fixture.root.querySelectorAll('select option')].slice(1).map(o => o.text), [
    'Assigned Coach · Coach', 'Assigned Advocate · Health Advocate', 'Assigned Support · Staff'
  ]);
});

test('starting care messaging calls the scoped recipient RPC and opens its returned conversation', async t => {
  let opened = false;
  const fixture = harness(t, name => {
    if (name === 'community_list_threads') return rpcResponse(opened ? [thread('new')] : []);
    if (name === 'community_care_recipients') return rpcResponse([{ user_id: 'scope', display_name: 'Client', role: 'client' }]);
    if (name === 'community_open_care') {
      opened = true;
      return rpcResponse('new');
    }
  });
  await flush();
  fixture.root.querySelector('select').value = 'scope';
  fixture.submit('.rva-messages-open');
  await flush();
  assert.equal(fixture.calls.find(row => row.name === 'community_open_care').params.p_recipient_id, 'scope');
  assert.equal(fixture.root.querySelector('button[aria-current]').textContent, 'Conversation newAssigned member');
  assert.equal(fixture.root.querySelector('.rva-messages-send').hidden, false);
});

test('reading marks only through the fetched newest message and renders markup as text', async t => {
  let unreadCount = 2;
  const fixture = harness(t, name => {
    if (name === 'community_list_threads') return rpcResponse([thread('a', 'care', unreadCount)]);
    if (name === 'community_list_messages') return rpcResponse([message('m2', '<img onerror=alert(1)>'), message('m1', 'Older')]);
    if (name === 'community_mark_read') unreadCount = 0;
  });
  await flush();
  await fixture.controller.openConversation('a');
  assert.equal(fixture.calls.find(row => row.name === 'community_mark_read').params.p_message_id, 'm2');
  assert.equal(fixture.root.querySelector('.rva-messages-unread'), null);
  assert.deepEqual([...fixture.root.querySelectorAll('.rva-message-body')].map(el => el.textContent), [
    'Older', '<img onerror=alert(1)>'
  ]);
  assert.equal(fixture.root.querySelector('.rva-message-body img'), null);
});

test('a read-only conversation shows authorized history with posting paused', async t => {
  const fixture = harness(t, name => {
    if (name === 'community_list_threads') return rpcResponse([thread('a')]);
    if (name === 'community_list_messages') return rpcResponse([message('m', 'Existing care message')]);
  }, { readOnly: true });
  await fixture.controller.openConversation('a');
  assert.match(fixture.root.textContent, /Existing care message/);
  assert.match(fixture.root.textContent, /Community posting is paused\./);
  assert.equal(fixture.root.querySelector('.rva-messages-send'), null);
});

test('send retries reuse a request UUID, suppress duplicate submission, and display the saved message', async t => {
  let pending;
  let sent;
  const fixture = harness(t, (name, params) => {
    if (name === 'community_list_threads') return rpcResponse([thread('a')]);
    if (name === 'community_list_messages') return rpcResponse(sent ? [sent] : []);
    if (name === 'community_send') {
      if (!pending) return new Promise(resolve => { pending = resolve; });
      sent = message('saved', params.p_body, 'viewer');
      return rpcResponse(sent.id);
    }
  });
  await flush();
  await fixture.controller.openConversation('a');
  fixture.draft('First message');
  fixture.submit('.rva-messages-send');
  fixture.submit('.rva-messages-send');
  assert.equal(fixture.calls.filter(row => row.name === 'community_send').length, 1);
  pending(rpcError('Connection lost'));
  await flush();
  assert.equal(fixture.root.querySelector('textarea').value, 'First message');
  fixture.draft('First message ');
  fixture.submit('.rva-messages-send');
  await flush();
  const calls = fixture.calls.filter(row => row.name === 'community_send');
  assert.equal(calls.length, 2);
  assert.equal(calls[1].params.p_request_id, calls[0].params.p_request_id);
  assert.match(calls[0].params.p_request_id, /^[\da-f-]{36}$/);
  assert.equal(fixture.root.querySelector('.rva-message-own .rva-message-body').textContent, 'First message');
  assert.equal(fixture.root.querySelector('textarea').value, '');
});

test('safe terms and filtering errors can be shown without displaying internal RPC errors', async t => {
  let feedback = 'Accept the Community terms before posting.';
  const fixture = harness(t, name => {
    if (name === 'community_list_threads') return rpcResponse([thread('a')]);
    if (name === 'community_send') return rpcError(feedback);
  });
  await flush();
  await fixture.controller.openConversation('a');
  fixture.draft('Test');
  fixture.submit('.rva-messages-send');
  await flush();
  assert.match(fixture.root.textContent, /Accept the Community terms before posting\./);
  feedback = 'internal database constraint name';
  fixture.submit('.rva-messages-send');
  await flush();
  assert.doesNotMatch(fixture.root.textContent, /internal database constraint/);
  assert.match(fixture.root.textContent, /Message could not be sent/);
});

test('a stale thread fetch cannot replace the latest selected conversation', async t => {
  let resolveSlow;
  const fixture = harness(t, (name, params) => {
    if (name === 'community_list_threads') return rpcResponse([thread('old'), thread('live')]);
    if (name !== 'community_list_messages') return;
    if (params.p_conversation_id === 'old') return new Promise(resolve => { resolveSlow = resolve; });
    return rpcResponse([message('live-message', 'Live message')]);
  });
  await flush();
  const earlier = fixture.controller.openConversation('old');
  await fixture.controller.openConversation('live');
  resolveSlow(rpcResponse([message('old-message', 'Stale private message')]));
  await earlier;
  assert.doesNotMatch(fixture.root.textContent, /Stale private message/);
  assert.match(fixture.root.textContent, /Live message/);
  assert.equal(fixture.calls.filter(row => row.name === 'community_mark_read').length, 1);
});

test('older pages use the rendered boundary and preserve the latest read cursor', async t => {
  const fixture = harness(t, (name, params) => {
    if (name === 'community_list_threads') return rpcResponse([thread('a')]);
    if (name !== 'community_list_messages') return;
    if (params.p_before_message_id) return rpcResponse([message('0', 'Initial message')]);
    return rpcResponse(Array.from({ length: 50 }, (_, index) => message(String(50 - index), `Message ${50 - index}`)));
  });
  await flush();
  await fixture.controller.openConversation('a');
  fixture.root.querySelector('.rva-messages-thread > button').click();
  await flush();
  const history = fixture.calls.filter(row => row.name === 'community_list_messages');
  assert.equal(history.at(-1).params.p_before_message_id, '1');
  assert.equal(fixture.root.querySelector('.rva-message-body').textContent, 'Initial message');
  assert.equal(fixture.root.querySelectorAll('.rva-message-body').length, 51);
  assert.equal(fixture.calls.filter(row => row.name === 'community_mark_read').length, 1);
});

test('safety changes refresh visibility and remove a blocked thread and its composer', async t => {
  let blocked = false;
  const fixture = harness(t, name => {
    if (name === 'community_list_threads') return rpcResponse(blocked ? [] : [thread('a')]);
    if (name === 'community_list_messages') return rpcResponse([message('m', 'Message before block')]);
  }, {
    safety: {
      renderMessageActions({ onChanged }) {
        const button = fixture.root.ownerDocument.createElement('button');
        button.textContent = 'Block user';
        button.addEventListener('click', () => {
          blocked = true;
          onChanged();
        });
        return button;
      }
    }
  });
  await flush();
  await fixture.controller.openConversation('a');
  fixture.root.querySelector('.rva-message button').click();
  await flush();
  assert.equal(fixture.root.querySelector('.rva-messages-send').hidden, true);
  assert.doesNotMatch(fixture.root.textContent, /Message before block/);
  assert.match(fixture.root.textContent, /no longer available/);
});

test('an embedded group chat cannot present or open another listed conversation', async t => {
  const fixture = harness(t, name => {
    if (name === 'community_list_threads') return rpcResponse([thread('a', 'group_chat'), thread('b', 'group_chat')]);
  }, { conversationKinds: ['group_chat'], conversationId: 'a', fixedConversation: true });
  await flush();
  await fixture.controller.openConversation('b');
  assert.doesNotMatch(fixture.root.textContent, /Conversation b/);
  assert.equal(fixture.root.querySelector('select'), null);
  assert.deepEqual(fixture.calls.filter(row => row.name === 'community_list_messages').map(row => row.params.p_conversation_id), ['a']);
});

function accountHarness(t, environment, initialUser, role) {
  const html = read('member/messages/index.html');
  const { window } = new JSDOM(html, { url: 'https://preview.example/member/messages/', runScripts: 'outside-only' });
  t.after(() => window.close());
  let userId = initialUser;
  let listener;
  let connections = 0;
  const document = window.document;
  const ready = [];
  let resets = 0;
  document.addEventListener('rva:community-session-ready', event => ready.push(event.detail.viewerId));
  document.addEventListener('rva:community-session-reset', () => { resets++; });
  window.RVA_ENV = environment;
  window.supabase = {
    createClient() {
      connections++;
      return {
        rpc: async name => rpcResponse(name === 'community_viewer_role' ? role : []),
        auth: {
          getUser: async () => ({ data: { user: userId && { id: userId } } }),
          onAuthStateChange(callback) { listener = callback; },
          signOut: async () => rpcResponse(null)
        }
      };
    }
  };
  window.eval(source);
  window.eval(page);
  return {
    document, ready, resets: () => resets, connections: () => connections,
    switchAccount(id) {
      userId = id;
      listener('SIGNED_IN', { user: { id } });
    }
  };
}

const approvedEnvironment = { environment: 'staging', projectRef: 'ferlxtisjxdvkjkgkqiy', supabaseUrl: previewUrl };

test('the member page denies production and mismatched hosted projects before creating an auth client', async t => {
  for (const environment of [
    { environment: 'production', projectRef: 'voalfpxiyznnqfcqcymd', supabaseUrl: 'https://voalfpxiyznnqfcqcymd.supabase.co' },
    { ...approvedEnvironment, supabaseUrl: 'https://wrong.example' }
  ]) {
    const fixture = accountHarness(t, environment, 'viewer', 'client');
    assert.equal(fixture.connections(), 0);
    assert.equal(fixture.document.getElementById('rva-community-sign-in').hidden, true);
    assert.equal(fixture.document.getElementById('rva-community-member').hidden, true);
  }
  const productionFiles = JSON.parse(read('config/production-public-files.json'));
  assert(!productionFiles.some(file => file.startsWith('member/messages/') || file.includes('rva-community-messages')));
});

test('authenticated staff and unentitled accounts cannot mount the client space', async t => {
  for (const role of ['staff', null]) {
    const fixture = accountHarness(t, approvedEnvironment, 'viewer', role);
    await flush();
    assert.equal(fixture.connections(), 1);
    assert.equal(fixture.document.getElementById('rva-community-member').hidden, true);
    assert.deepEqual(fixture.ready, []);
  }
});

test('account turns clear private mounts synchronously and announce only eligible verified identities', async t => {
  const fixture = accountHarness(t, approvedEnvironment, 'client-a', 'client');
  await flush();
  const extras = fixture.document.getElementById('rva-community-member-extras');
  extras.textContent = 'Private data for the first account';
  fixture.switchAccount('client-b');
  assert.equal(extras.textContent, '');
  assert.equal(fixture.document.getElementById('rva-community-member').hidden, true);
  await flush();
  assert.deepEqual(fixture.ready, ['client-a', 'client-b']);
  assert.equal(fixture.resets(), 1);
  assert.equal(fixture.document.getElementById('rva-community-member').hidden, false);
  fixture.document.getElementById('rva-community-sign-out').click();
  await flush();
  assert.equal(fixture.document.getElementById('rva-community-member').hidden, true);
  assert.equal(fixture.resets(), 2);
});
