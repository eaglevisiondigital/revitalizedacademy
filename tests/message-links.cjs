'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { JSDOM } = require('jsdom');
const read = path => readFileSync(path, 'utf8');
const zoom = 'https://us02web.zoom.us/j/00000000000?pwd=TEST%2Bonly&lang=en';

function page(t) {
  const { window } = new JSDOM(read('member/messages/index.html'), {
    url: 'https://example.invalid/member/messages/', runScripts: 'outside-only',
  });
  t.after(() => window.close());
  window.eval(read('member/messages/links.js'));
  return window;
}

test('Message links preserve text, query strings, balanced brackets and adjacent punctuation', t => {
  const { RVAMessageText } = page(t);
  const body = 'Join (' + zoom + ').\nThen HTTP://example.invalid/guide_(1), or https://[::1]/path!';
  const fragment = RVAMessageText(body);
  assert.equal(fragment.textContent, body);
  const links = [...fragment.querySelectorAll('a')];
  assert.deepEqual(links.map(link => link.href), [zoom, 'http://example.invalid/guide_(1)', 'https://[::1]/path']);
  for (const link of links) {
    assert.equal(link.target, '_blank');
    assert.ok(link.relList.contains('noopener') && link.relList.contains('noreferrer'));
  }
});

test('Markup, invalid URLs, other schemes and credentialed links stay plain text', t => {
  const { RVAMessageText } = page(t);
  const body = '<img src="https://example.invalid/x" onerror="alert(1)"> <script>alert(1)</script>\n' +
    'ftp://example.invalid javascript:alert(1) data:text/html,bad //example.invalid ' +
    'https://user@example.invalid https://[bad https:///path https://bad\\host ' + zoom;
  const fragment = RVAMessageText(body);
  assert.equal(fragment.textContent, body);
  assert.equal(fragment.childElementCount, 1);
  assert.equal(fragment.querySelector('a').href, zoom);
  assert.equal(fragment.querySelector('[onerror], img, script'), null);
});

test('A clipped URL stays plain until its complete destination is known', t => {
  const { RVAMessageText, RVAMessageExcerpt } = page(t);
  const body = zoom + 'a'.repeat(300);
  for (const limit of [180, 220]) {
    const preview = body.slice(0, limit);
    const fragment = RVAMessageText(preview, { preview: true });
    assert.equal(fragment.textContent, preview);
    assert.equal(fragment.querySelector('a'), null);
  }
  assert.equal(RVAMessageText(body).querySelector('a').href, body);
  const excerpt = RVAMessageExcerpt(body);
  assert.equal(excerpt.querySelector('a').href, body);
  assert.equal(excerpt.textContent, body.slice(0, 180) + '…');
});

test('A member can follow links independently from opening a thread and sees both sides safely', async t => {
  const window = page(t);
  const $ = selector => window.document.querySelector(selector);
  const session = { user: { id: 'member' } };
  const incoming = '<b>Join</b> ' + zoom;
  const rows = {
    client_access: { contact_id: 'contact', membership_id: 'membership' },
    my_client_coach_conversations: [{ conversation_id: 'thread', last_message_preview: incoming }],
    member_messages: [
      { id: 'first', sender_user_id: 'coach', body: incoming },
      { id: 'second', sender_user_id: 'member', body: 'See http://example.invalid/plan.' },
    ],
    my_message_attachments: [],
  };
  let onSession;
  const client = {
    auth: {
      onAuthStateChange(callback) { onSession = callback; },
      async getUser() { return { data: session }; },
    },
    async rpc(name) {
      return { data: ['member_paid_access_allowed', 'mark_my_conversation_read'].includes(name) ? true : [] };
    },
    from(table) {
      return {
        select() { return this; }, eq() { return this; }, order() { return this; }, is() { return this; },
        in() { return this; }, maybeSingle() { return this; }, range() { return this; },
        then(resolve) { resolve({ data: rows[table] }); },
      };
    },
  };
  window.RVA_ENV = {};
  window.supabase = { createClient: () => client };
  window.eval(read('member/messages/controls.js'));
  window.eval(read('member/messages/messages.js'));
  onSession('INITIAL_SESSION', session);
  await new Promise(resolve => window.setTimeout(resolve, 0));

  const preview = $('.message-preview a');
  assert.equal(preview.href, zoom);
  assert.equal(preview.closest('button'), null);
  assert.equal($('.message-preview b'), null);
  preview.addEventListener('click', event => event.preventDefault());
  preview.click();
  assert.equal($('#messages-thread').hidden, true);
  $('#messages-list button').click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal($('.message-row:not(.is-mine) p a').href, zoom);
  assert.equal($('.message-row.is-mine p a').href, 'http://example.invalid/plan');
  assert.equal($('.message-bubble p').textContent, incoming);
  assert.equal($('.message-bubble b'), null);
});

test('Preview resolves the exact authorized message without revealing text after the cutoff', async t => {
  const w = page(t);
  const target = w.document.createElement('span');
  w.document.body.append(target);
  const url = zoom + 'a'.repeat(270);
  const visible = ('Call ' + url).slice(0, 180);
  const row = { last_message_preview: visible, conversation_id: 'thread', last_message_at: 'stamp' };
  const filters = {};
  const db = {
    from(name) {
      assert.equal(name, 'member_messages');
      return {
        select() { return this; }, eq(k, v) { filters[k] = v; return this; },
        is(k, v) { filters[k] = v; return this; },
        maybeSingle() { return { data: { body: 'Call ' + url + ' hidden text' } }; },
      };
    },
  };
  await w.RVAMessagePreview(target, row, db);
  assert.deepEqual(filters, { conversation_id:'thread', created_at:'stamp', deleted_at:null });
  assert.equal(target.textContent, visible);
  assert.equal(target.querySelector('a').href, url);
  target.replaceChildren();
  await w.RVAMessagePreview(target, row, { from() { throw Error('offline'); } });
  assert.equal(target.textContent, visible);
  assert.equal(target.querySelector('a'), null);
});
