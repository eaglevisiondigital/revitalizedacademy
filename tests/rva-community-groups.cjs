const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM } = require('jsdom');

const version = '2026-11-30';
const rootPath = path.resolve(__dirname, '..');
const scripts = ['js/rva-community-safety.js', 'js/rva-community-groups.js']
  .map((name) => fs.readFileSync(path.join(rootPath, name), 'utf8'));
const readTerms = (accepted = true) => [{ version, body: 'Zero tolerance for objectionable content.', accepted }];

function fixture(t, routes) {
  const dom = new JSDOM('<main></main>', { runScripts: 'outside-only' });
  t.after(() => dom.window.close());
  const calls = [];
  const supabase = {
    async rpc(name, params) {
      calls.push({ name, params });
      if (!routes[name]) return { error: { message: `Unexpected RPC ${name}` } };
      return { data: await routes[name](params), error: null };
    }
  };
  scripts.forEach((source) => dom.window.eval(source));
  return {
    window: dom.window,
    root: dom.window.document.querySelector('main'),
    safety: dom.window.RVACommunitySafety,
    groups: dom.window.RVACommunityGroups,
    supabase,
    calls
  };
}

const getButton = (root, text) => Array.from(root.querySelectorAll('button')).find((node) => node.textContent === text);

async function waitFor(predicate, message = 'Expected UI state did not appear') {
  for (let attempt = 0; attempt < 30; attempt++) {
    const result = predicate();
    if (result) return result;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.fail(message);
}

function submit(window, submitter) {
  submitter.form.dispatchEvent(new window.SubmitEvent('submit', { bubbles: true, cancelable: true, submitter }));
}

test('terms requires affirmative acceptance and submits the exact displayed version', async (t) => {
  let accepted = false;
  let callbackCount = 0;
  const { root, window, safety, supabase, calls } = fixture(t, {
    community_get_terms: () => readTerms(accepted),
    community_accept_terms: () => { accepted = true; }
  });
  const view = safety.mountTerms(root, { supabase, onAccepted: () => { callbackCount++; } });
  const accept = await waitFor(() => getButton(root, 'Accept terms'));
  assert.equal(accept.disabled, true);
  const check = root.querySelector('input');
  check.checked = true;
  check.dispatchEvent(new window.Event('change'));
  accept.click();
  await waitFor(() => callbackCount === 1);
  assert.equal(calls.find((call) => call.name === 'community_accept_terms').params.p_version, version);
  assert.equal(getButton(root, 'Accept terms'), undefined);
  assert.equal(root.querySelector('a').getAttribute('href'), 'mailto:contact@revitalizedacademy.com');
  view.destroy();
  assert.equal(root.childElementCount, 0);
});

test('content actions report the visible item and refresh after an effective block', async (t) => {
  let refreshed = false;
  const { window, root, safety, supabase, calls } = fixture(t, {
    community_report_content: () => 'report-1',
    community_block_user: () => null
  });
  let changeEvents = 0;
  window.document.addEventListener('rva:community-blocks-changed', () => { changeEvents++; });
  const message = { id: 'message-1', sender_id: 'other-user', sender_name: '<em>Other</em>' };
  const actions = safety.renderMessageActions({ message, viewerId: 'viewer', supabase,
    onChanged: () => { refreshed = true; } });
  root.append(actions);
  assert.equal(root.querySelector('em'), null);
  assert.equal(safety.renderMessageActions({ message, viewerId: 'other-user', supabase }), null);
  root.querySelector('textarea').value = 'A concern about this content';
  submit(window, getButton(root, 'Send report'));
  await waitFor(() => root.textContent.includes('Report sent'));
  const report = calls[0].params;
  assert.deepEqual({ ...report }, { p_content_type: 'message', p_message_id: 'message-1', p_reason: 'A concern about this content' });
  getButton(root, 'Confirm block').click();
  await waitFor(() => refreshed);
  assert.equal(calls[1].params.p_user_id, 'other-user');
  assert.equal(changeEvents, 1);
  const previousMember = safety.renderPostActions({ message: { id: 'post-1', sender_id: null }, viewerId: 'viewer', supabase });
  assert.match(previousMember.textContent, /Report post/);
  assert.equal(getButton(previousMember, 'Confirm block'), undefined);
});

test('blocked members remain reachable through an independent unblock panel', async (t) => {
  let records = [{ user_id: 'blocked-1', display_name: 'Blocked person' }];
  let refreshed = false;
  const { root, safety, supabase, calls } = fixture(t, {
    community_list_blocks: () => records,
    community_unblock_user: () => { records = []; }
  });
  safety.mountBlocks(root, { supabase, onChanged: () => { refreshed = true; } });
  root.querySelector('details').open = true;
  const unblock = await waitFor(() => getButton(root, 'Unblock'));
  assert.equal(unblock.getAttribute('aria-label'), 'Unblock Blocked person');
  unblock.click();
  await waitFor(() => refreshed);
  assert.equal(calls.find((call) => call.name === 'community_unblock_user').params.p_user_id, 'blocked-1');
  assert.match(root.textContent, /You have no blocked members/);
});

test('moderation works from reported content, saves a decision and can restore it', async (t) => {
  let reportStatus = 'open';
  const { window, root, safety, supabase, calls } = fixture(t, {
    community_list_moderation({ p_status }) {
      if ((p_status === 'open') !== (reportStatus === 'open')) return [];
      return [{ id: 'report-1', content_type: 'post', status: reportStatus,
        created_at: '2026-11-30T00:00:00Z', reason: 'Report reason.', body: '<img src=x onerror=alert(1)>',
        can_restore: reportStatus === 'removed' }];
    },
    community_review_report({ p_action }) { reportStatus = p_action === 'hide' ? 'removed' : 'restored'; }
  });
  safety.mountModeration(root, { supabase });
  const hide = await waitFor(() => getButton(root, 'Hide content'));
  assert.equal(root.querySelector('img'), null);
  assert.match(root.querySelector('blockquote').textContent, /<img/);
  root.querySelector('textarea').value = 'Reviewed the reported text';
  submit(window, hide);
  await waitFor(() => root.textContent.includes('Moderation decision saved.'));
  const filter = root.querySelector('select');
  filter.value = 'resolved';
  filter.dispatchEvent(new window.Event('change'));
  const restore = await waitFor(() => getButton(root, 'Restore content'));
  root.querySelector('textarea').value = 'The content can return';
  submit(window, restore);
  await waitFor(() => reportStatus === 'restored' && !getButton(root, 'Restore content'));
  const decisions = calls.filter((call) => call.name === 'community_review_report').map((call) => ({ ...call.params }));
  assert.deepEqual(decisions, [
    { p_report_id: 'report-1', p_action: 'hide', p_note: 'Reviewed the reported text' },
    { p_report_id: 'report-1', p_action: 'restore', p_note: 'The content can return' }
  ]);
});

test('private invitation opens the shared group chat only after joining', async (t) => {
  let membership = 'pending';
  let chatMount = null;
  const { root, groups, supabase, calls } = fixture(t, {
    community_get_terms: () => readTerms(),
    community_list_groups: () => [{ id: 'group-1', conversation_id: 'chat-1', title: 'Group test',
      kind: 'group_chat', membership_status: membership }],
    community_update_group_membership: () => { membership = 'active'; }
  });
  const view = groups.mount(root, { supabase, viewerId: 'viewer', messages: {
    mount(target, options) {
      chatMount = { target, options };
      return { destroy: () => { chatMount = null; } };
    }
  } });
  const join = await waitFor(() => getButton(root, 'Accept invitation'));
  assert.equal(chatMount, null);
  join.click();
  await waitFor(() => chatMount);
  assert.equal(calls.find((call) => call.name === 'community_update_group_membership').params.p_action, 'accept');
  assert.equal(chatMount.options.conversationId, 'chat-1');
  assert.equal(chatMount.options.conversationKinds.join(), 'group_chat');
  assert.equal(chatMount.options.fixedConversation, true);
  view.destroy();
  assert.equal(chatMount, null);
});

test('discussion feed submits top-level posts and replies in their own scopes', async (t) => {
  function record(id, body, parentId) {
    return { id, body, parent_id: parentId, sender_id: 'other', sender_name: 'Another member', created_at: '2026-11-30T00:00:00Z' };
  }
  const posts = [record('post-1', 'A private group discussion.', null)];
  const replies = [];
  const { root, window, groups, supabase, calls } = fixture(t, {
    community_get_terms: () => readTerms(),
    community_list_groups: () => [{ id: 'group-2', conversation_id: 'discussion-1', title: 'Group discussion',
      kind: 'discussion', membership_status: 'active' }],
    community_list_discussion: ({ p_parent_id }) => p_parent_id ? replies : posts,
    community_send({ p_parent_id, p_body }) {
      const items = p_parent_id ? replies : posts;
      const id = `test-${items.length + 1}`;
      items.unshift(record(id, p_body, p_parent_id));
      return id;
    }
  });
  groups.mount(root, { supabase, viewerId: 'viewer', showTerms: false });
  await waitFor(() => root.textContent.includes('A private group discussion.'));
  assert.equal(root.querySelector('.rva-community-terms'), null);
  const original = root.querySelector('article');
  const thread = original.querySelector('.rva-community-replies');
  thread.open = true;
  await waitFor(() => calls.some((call) => call.name === 'community_list_discussion' && call.params.p_parent_id === 'post-1'));
  const replyButton = getButton(thread, 'Post reply');
  replyButton.form.querySelector('textarea').value = 'A reply around the topic.';
  submit(window, replyButton);
  await waitFor(() => root.textContent.includes('A reply around the topic.'));
  const postButton = getButton(root, 'Publish post');
  postButton.form.querySelector('textarea').value = 'A new discussion post.';
  submit(window, postButton);
  await waitFor(() => root.textContent.includes('A new discussion post.'));
  const writes = calls.filter((call) => call.name === 'community_send');
  assert.equal(writes[0].params.p_parent_id, 'post-1');
  assert.equal(writes[1].params.p_parent_id, null);
  assert.match(writes[0].params.p_request_id, /^[0-9a-f-]{36}$/);
});

test('read-only discussion keeps history and reporting with both composers paused', async (t) => {
  const { root, groups, supabase } = fixture(t, {
    community_get_terms: () => readTerms(),
    community_list_groups: () => [{ id: 'group-2', conversation_id: 'discussion-1', title: 'Group discussion',
      kind: 'discussion', membership_status: 'active' }],
    community_list_discussion: () => [{ id: 'post-1', body: 'An existing post.', sender_id: 'other',
      sender_name: 'Another member', created_at: '2026-11-30T00:00:00Z' }]
  });
  groups.mount(root, { supabase, viewerId: 'viewer', showTerms: false, readOnly: true });
  await waitFor(() => root.textContent.includes('An existing post.'));
  assert.match(root.textContent, /Community posting is paused\./);
  assert.match(root.textContent, /Report post/);
  assert.equal(getButton(root, 'Publish post'), undefined);
  assert.equal(getButton(root, 'Post reply'), undefined);
});

test('moderation filter editor lists, adds and removes phrases with staff RPCs', async (t) => {
  const phrases = new Set(['original phrase']);
  const { window, root, safety, supabase, calls } = fixture(t, {
    community_list_moderation: () => [],
    community_list_filter_phrases: () => Array.from(phrases, (phrase) => ({ phrase })),
    community_set_filter_phrase({ p_phrase, p_enabled }) {
      if (p_enabled) phrases.add(p_phrase);
      else phrases.delete(p_phrase);
    }
  });
  safety.mountModeration(root, { supabase });
  const filter = root.querySelector('details');
  filter.open = true;
  const original = await waitFor(() => filter.querySelector('button[aria-label="Remove phrase original phrase"]'));
  original.click();
  await waitFor(() => !filter.querySelector('button[aria-label="Remove phrase original phrase"]'));
  filter.querySelector('input').value = 'replacement phrase';
  submit(window, getButton(filter, 'Add phrase'));
  await waitFor(() => filter.querySelector('button[aria-label="Remove phrase replacement phrase"]'));
  assert.deepEqual(calls.filter((call) => call.name === 'community_set_filter_phrase').map((call) => ({ ...call.params })), [
    { p_phrase: 'original phrase', p_enabled: false }, { p_phrase: 'replacement phrase', p_enabled: true }
  ]);
});
