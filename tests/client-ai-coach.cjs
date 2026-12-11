'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'member/ai-coach/index.html'), 'utf8');
const script = fs.readFileSync(path.join(root, 'member/ai-coach/ai-coach.js'), 'utf8');
const memberId = 'synthetic-member-a';
const unavailable = /AI Advisor isn’t available yet/i;

function chat(status, history = []) {
  return { data: { available: false, status, history }, error: null };
}

function question(text) {
  return { id: 'question-id', question: text, created_at: '2026-12-05T06:00:00Z' };
}

function setup(t, { initialUser = memberId, read, configured = true } = {}) {
  const dom = new JSDOM(html, { url: 'https://fixture.invalid/member/ai-coach/', runScripts: 'outside-only' });
  t.after(() => dom.window.close());
  const { window } = dom;
  const element = (id) => window.document.getElementById(`ai-coach-${id}`);
  const calls = [];
  let callback;
  let userId = initialUser;
  const session = () => userId ? { user: { id: userId } } : null;
  const events = {
    change(event, nextUser) {
      userId = nextUser;
      callback(event, session());
    },
  };

  if (configured) {
    window.RVA_ENV = { supabaseUrl: 'https://fixture.invalid', supabaseKey: 'synthetic' };
    window.supabase = { createClient: () => ({
      auth: {
        getUser: async () => ({ data: { user: session()?.user ?? null }, error: null }),
        onAuthStateChange(listener) {
          callback = listener;
          queueMicrotask(() => listener('INITIAL_SESSION', session()));
          return { data: { subscription: { unsubscribe() {} } } };
        },
        async signOut() {
          events.change('SIGNED_OUT', null);
          return { error: null };
        },
      },
      async rpc(name, args) {
        calls.push({ name, args, userId });
        return read ? read(userId) : chat('knowledge_unavailable');
      },
    }) };
  }

  window.eval(script);
  return { element, calls, events, window };
}

async function eventually(predicate) {
  for (let attempt = 0; attempt < 80; attempt++) {
    if (predicate()) return;
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  assert.ok(predicate(), 'The expected AI Advisor state never appeared');
}

test('signed-out members see the sign-in link before any chat read', async t => {
  const { element, calls } = setup(t, { initialUser: null });
  await eventually(() => !element('sign-in').hidden);
  assert.equal(element('workspace').hidden, true);
  assert.match(element('sign-in').getAttribute('href'), /^\/member\//);
  assert.deepEqual(calls, []);
});

test('the empty knowledge state offers no way to send a question', async t => {
  const { element, calls } = setup(t);
  await eventually(() => !element('workspace').hidden);
  assert.match(element('status').textContent, unavailable);
  assert.match(element('status-detail').textContent, /material isn’t available here yet/i);
  assert.ok(element('question').disabled);
  assert.ok(element('send').disabled);
  element('send').click();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, 'get_my_ai_coach_chat');
  assert.ok(!calls[0].args || Object.keys(calls[0].args).length === 0);
});

test('history is rendered as plain text and generation stays disabled', async t => {
  const memberQuestion = 'My saved <strong>question</strong>';
  const { element } = setup(t, { read: () => chat('generation_unavailable', [
    { ...question(memberQuestion), final_answer: 'Unverified historical reply' },
  ]) });
  await eventually(() => !element('workspace').hidden);
  assert.match(element('status').textContent, unavailable);
  assert.match(element('status-detail').textContent, /AI replies aren’t enabled yet/i);
  assert.ok(element('history').textContent.includes(memberQuestion));
  assert.ok(!element('history').textContent.includes('Unverified historical reply'));
  assert.equal(element('history').querySelector('strong'), null);
  assert.ok(element('question').disabled);
  assert.ok(element('send').disabled);
});

test('a read error keeps history private and allows a member to retry', async t => {
  let attempts = 0;
  const { element, calls } = setup(t, { read: () => ++attempts === 1
    ? { data: null, error: { code: '08006', message: 'Internal connection details' } }
    : chat('knowledge_unavailable') });
  await eventually(() => !element('retry').hidden);
  assert.ok(element('workspace').hidden);
  assert.doesNotMatch(element('gate-status').textContent, /Internal connection details/);
  element('retry').click();
  await eventually(() => !element('workspace').hidden);
  assert.equal(calls.length, 2);
});

test('members denied by the backend never enter the workspace', async t => {
  const { element, calls } = setup(t, { read: () => ({
    data: null, error: { code: '42501', message: 'AI Advisor access is required.' },
  }) });
  await eventually(() => /membership doesn’t currently include access/i.test(element('gate-status').textContent));
  assert.ok(element('workspace').hidden);
  assert.doesNotMatch(element('history').textContent, /AI Advisor access is required/);
  assert.equal(calls.length, 1);
});

test('an old account response cannot repopulate history after switching accounts', async t => {
  let finishFirst;
  const oldRead = new Promise(resolve => { finishFirst = resolve; });
  const { element, events, calls } = setup(t, { read: id => id === memberId ? oldRead
    : chat('generation_unavailable', [question('Member B question')]) });
  await eventually(() => calls.length === 1);
  events.change('SIGNED_IN', 'synthetic-member-b');
  await eventually(() => element('history').textContent.includes('Member B question'));
  finishFirst(chat('generation_unavailable', [question('Member A question')]));
  await oldRead;
  await new Promise(resolve => setImmediate(resolve));
  assert.match(element('history').textContent, /Member B question/);
  assert.doesNotMatch(element('history').textContent, /Member A question/);
  assert.deepEqual(calls.map(call => call.userId), [memberId, 'synthetic-member-b']);
});

test('signing out clears the displayed transcript immediately', async t => {
  const { element } = setup(t, { read: () => chat('generation_unavailable', [question('Private history')]) });
  await eventually(() => element('history').textContent.includes('Private history'));
  element('sign-out').click();
  assert.ok(element('workspace').hidden);
  assert.doesNotMatch(element('history').textContent, /Private history/);
  await eventually(() => !element('sign-in').hidden);
});

test('private history is cleared before a back-forward cache snapshot', async t => {
  const { element, window } = setup(t, { read: () => chat('generation_unavailable', [question('Private history')]) });
  await eventually(() => element('history').textContent.includes('Private history'));
  window.dispatchEvent(new window.PageTransitionEvent('pagehide', { persisted: true }));
  assert.ok(element('workspace').hidden);
  assert.doesNotMatch(element('history').textContent, /Private history/);
});

test('missing runtime configuration leaves the private workspace closed', t => {
  const { element, calls } = setup(t, { configured: false });
  assert.ok(element('workspace').hidden);
  assert.match(element('gate-status').textContent, /unavailable/i);
  assert.deepEqual(calls, []);
});
