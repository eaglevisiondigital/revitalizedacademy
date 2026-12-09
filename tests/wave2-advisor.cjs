'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const html = readFileSync('member/ai-coach/index.html', 'utf8');
const script = readFileSync('member/ai-coach/ai-coach.js', 'utf8');
const pause = () => new Promise(resolve => setTimeout(resolve, 20));

function app(t, { environment = 'staging', snapshot, user = 'synthetic-a' } = {}) {
  const dom = new JSDOM(html, { url: 'https://preview.example.invalid/member/ai-coach/', runScripts: 'outside-only' });
  t.after(() => dom.window.close());
  const { window } = dom;
  const { document } = window;
  let auth;
  const requested = [];
  const history = [];
  const journals = [];
  let personalization = { enabled: false };
  window.RVA_ENV = { environment, supabaseUrl: 'https://preview.example.invalid', supabaseKey: 'synthetic' };
  window.supabase = { createClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: user ? { id: user } : null } }),
      onAuthStateChange(handler) { auth = handler; },
    },
    async rpc(name, args) {
      requested.push({ name, args, user });
      if (name === 'get_my_wave2_advisor') {
        return snapshot ? snapshot(user) : { data: { history, journals, personalization,
          categories: [{ key: 'general', label: 'General' }],
          coach_changes: [{ event: 'assigned', coach_name: 'Fixture coach' }] } };
      }
      if (name === 'save_my_wave2_advisor_preferences') {
        personalization = { enabled: args.p_enabled, journals: args.p_journals, scores: args.p_scores };
        return {};
      }
      if (name === 'save_my_wave2_advisor_journal') {
        journals.push({ entry: args.p_entry });
        return { data: args.p_entry_id };
      }
      if (name === 'submit_my_wave2_advisor_question') {
        const id = args.p_client_request_id;
        history.push({ id, question: args.p_question, status: 'queued', wave2: true, follow_up_to: args.p_follow_up_to });
        return { data: id };
      }
      if (name === 'get_my_wave2_advisor_context') {
        return { data: { roadmap: { report: {} }, scores: [{}], journals: [{}], coach_changes: [{}], conversation: [{}] } };
      }
      throw new Error(`Unexpected request ${name}`);
    },
    functions: { invoke: async () => ({ error: new Error('No API key in this environment') }) },
  }) };
  window.eval(script);
  auth?.('INITIAL_SESSION', user ? { user: { id: user } } : null);
  return {
    requested,
    get: key => document.getElementById(`ai-coach-${key}`),
    click(label) {
      [...document.querySelectorAll('button')].find(button => button.textContent === label)?.click();
    },
    submit(key) {
      this.get(key).dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    },
    switchAccount(id) {
      user = id;
      auth('SIGNED_IN', { user: { id } });
    },
  };
}

test('member saves opt-in preferences, private journal and a question with follow-up on staging', async t => {
  const page = app(t);
  await pause();
  assert.equal(page.get('workspace').hidden, false);

  page.get('personalization').click();
  page.get('journals').checked = true;
  page.get('scores').checked = true;
  page.submit('preferences');
  await pause();
  assert.match(page.get('preferences-status').textContent, /saved/i);

  const original = '<img src=x onerror=alert(1)>';
  page.get('journal').value = original;
  page.submit('journal-form');
  await pause();
  assert.match(page.get('journal-history').textContent, /<img src=x/);
  assert.equal(page.get('journal-history').querySelector('img'), null);
  assert.match(page.get('coach-changes').textContent, /Fixture coach/);

  page.get('question').value = 'How is my routine progressing?';
  page.submit('question-form');
  await pause();
  page.click('Follow up');
  assert.match(page.get('follow-up-label').textContent, /How is my routine/);
  page.get('question').value = 'How do I follow up after the change?';
  page.submit('question-form');
  await pause();
  const requests = page.requested.filter(item => item.name === 'submit_my_wave2_advisor_question');
  assert.equal(requests[1].args.p_follow_up_to, requests[0].args.p_client_request_id);
  assert.match(page.get('history').textContent, /Follow-up question/);
  page.click('View context');
  await pause();
  assert.match(page.get('history').textContent, /issued Vitality Roadmap, 1 current wellness scores, 1 recent journals, 1 coach changes, 1 earlier questions/);
  page.click('Prepare AI draft');
  await pause();
  assert.match(page.get('history').textContent, /AI drafts are unavailable. Your question is saved./);
});

test('the old member response cannot populate the next account', async t => {
  let resolveFirst;
  const oldQuery = new Promise(resolve => { resolveFirst = resolve; });
  const empty = { categories: [], coach_changes: [], journals: [] };
  const page = app(t, { snapshot: id => id === 'synthetic-a' ? oldQuery :
    { data: { ...empty, history: [{ question: 'Current account question' }] } } });
  await pause();
  page.switchAccount('synthetic-b');
  await pause();
  resolveFirst({ data: { ...empty, history: [{ question: 'Previous account question' }] } });
  await pause();
  assert.match(page.get('history').textContent, /Current account question/);
  assert.doesNotMatch(page.get('history').textContent, /Previous account question/);
});

test('the staging-only surface stays closed in the production environment', async t => {
  const page = app(t, { environment: 'production' });
  assert.equal(page.get('workspace').hidden, true);
  assert.match(page.get('gate-status').textContent, /unavailable/i);
  assert.deepEqual(page.requested, []);
});
