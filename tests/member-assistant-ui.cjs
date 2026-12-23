'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const page = fs.readFileSync('member/ai-coach/index.html', 'utf8');
const script = fs.readFileSync('member/ai-coach/member-assistant.js', 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
const source = { id: 'KB-001', title: 'Sample <em>source</em>', locator: 'Page 5' };
const reply = { status: 'answered', answer: 'First <b>answer</b>', sources: [source] };
const available = { available: true };

async function open(t, { token = 'member', action = '', responses = [available], environment = 'staging' } = {}) {
  const { window } = new JSDOM(page, {
    url: 'https://preview.invalid/member/ai-coach/' + action, runScripts: 'outside-only',
  });
  t.after(() => window.close());
  window.HTMLElement.prototype.scrollIntoView = () => {};
  const el = name => window.document.getElementById('ai-coach-' + name);
  const calls = [];
  const credentials = [];
  let authChanged;
  window.RVA_ENV = { environment };
  window.supabase = { createClient: () => ({
    auth: {
      onAuthStateChange(callback) {
        authChanged = value => callback(value ? 'SIGNED_IN' : 'SIGNED_OUT', value && { access_token: value });
        callback('INITIAL_SESSION', token && { access_token: token });
      },
      async signInWithPassword(login) {
        credentials.push({ ...login });
        return { data: { session: { access_token: 'fresh' } } };
      },
      async signOut() { authChanged(null); return {}; },
    },
  }) };
  window.fetch = async (url, init) => {
    const next = responses[calls.length];
    calls.push({ url, ...init, body: JSON.parse(init.body) });
    if (next instanceof Error) throw next;
    if (typeof next === 'number') return new Response(null, { status: next });
    return Response.json(await next);
  };
  window.eval(script);
  const ask = text => {
    el('question').value = text;
    el('question').dispatchEvent(new window.Event('input'));
    el('send').click();
    return tick();
  };
  await tick();
  return { el, calls, credentials, authChanged, ask, window };
}

test('signed-out and denied accounts cannot open either view or submit questions', async t => {
  const { el, calls, credentials, ask } = await open(t, {
    token: null, action: '?action=history', responses: [403],
  });
  assert.equal(el('sign-in').hidden, false);
  await ask('Private question');
  assert.deepEqual(calls, []);
  el('email').value = 'test@example.invalid';
  el('password').value = 'fixture';
  el('sign-in').querySelector('button').click();
  await tick();
  assert.deepEqual(credentials, [{ email: 'test@example.invalid', password: 'fixture' }]);
  assert.equal(el('password').value, '');
  assert.deepEqual(calls.map(call => call.body), [{ action: 'access' }]);
  assert.equal(calls[0].headers.Authorization, 'Bearer fresh');
  assert.match(el('gate-status').textContent, /does not have access/);
  assert.equal(el('workspace').hidden, true);
  assert.equal(el('dock').hidden, true);
  const prod = await open(t, { environment: 'production' });
  assert.equal(prod.el('sign-in').hidden, true);
  assert.deepEqual(prod.calls, []);
});

test('asks only the current question and presents text-only citations and plain refusals', async t => {
  const { el, calls, ask, window } = await open(t, { responses: [
    available, reply, { status: 'refused', answer: 'Untrusted text', sources: [] },
  ] });
  await ask('  ');
  await ask('x'.repeat(501));
  const example = el('examples').querySelector('button');
  example.click();
  assert.equal(el('question').value, example.textContent);
  assert.equal(calls.length, 1);
  await ask('   What is <i>BTT</i>? ');
  assert.equal(el('history').querySelector('i,b,em'), null);
  assert.equal(el('history').querySelector('.advisor-answer').textContent, reply.answer);
  assert.match(el('history').querySelector('.sources').textContent, /Sample <em>source<\/em>KB-001 · Page 5/);
  await ask('Who discovered Pluto?');
  const last = el('history').lastElementChild;
  assert.equal(last.querySelector('.advisor-answer').textContent, 'I can’t answer that from the RVA knowledge base.');
  assert.equal(last.querySelector('.sources'), null);
  assert.deepEqual(calls.map(call => call.body), [
    { action: 'access' }, { question: 'What is <i>BTT</i>?' }, { question: 'Who discovered Pluto?' },
  ]);
  for (const call of calls) {
    assert.equal(call.url, '/.netlify/functions/member-assistant');
    assert.equal(call.method, 'POST');
    assert.equal(call.headers.Authorization, 'Bearer member');
    assert.equal(call.cache, 'no-store');
    assert.equal(call.redirect, 'error');
  }
  el('dock').querySelector('a:last-child').click();
  assert.equal(window.location.search, '?action=history');
  assert.equal(el('ask').hidden, true);
  assert.equal(el('history').children.length, 2);
  assert.equal(window.localStorage.length + window.sessionStorage.length, 0);
  el('clear').click();
  assert.equal(el('history').textContent, '');
  assert.equal(el('empty').hidden, false);
  assert.equal(calls.length, 3);
});

test('unavailable access, missing provenance and failed reads keep private details out of replies', async t => {
  const { el, ask } = await open(t, { responses: [
    { available: 'true' }, available, { ...reply, sources: [] }, { ...reply, sources: [{ title: 'Incomplete' }] },
    { ...reply, sources: [{ ...source, id: 'Wins' }] }, new Error('private failure'), 503, reply, 401,
  ] });
  assert.equal(el('workspace').hidden, true);
  el('retry').click();
  await tick();
  for (let i = 0; i < 5; i++) {
    await ask('Try this question');
    assert.equal(el('history').textContent, '');
    assert.equal(el('question').value, 'Try this question');
    assert.match(el('status').textContent, /try again/);
    assert.doesNotMatch(el('workspace').textContent, /private failure/);
  }
  await ask('Question');
  assert.equal(el('history').childElementCount, 1);
  await ask('Revoked');
  assert.equal(el('workspace').hidden, true);
  assert.equal(el('question').value, '');
  assert.equal(el('history').textContent, '');
  assert.equal(el('sign-in').hidden, false);
});

test('a late response cannot restore a cleared or signed-out conversation', async t => {
  for (const transition of ['clear', 'sign-out', 'switch', 'pagehide']) {
    let finish;
    const delayed = new Promise(resolve => { finish = resolve; });
    const { el, ask, calls, authChanged, window } = await open(t, { responses: [available, reply, delayed, available] });
    await ask('First question');
    await ask('Pending question');
    assert.equal(el('send').disabled, true);
    assert.equal(calls.length, 3);
    if (transition === 'switch') authChanged('another-member');
    else if (transition === 'pagehide') window.dispatchEvent(new window.Event('pagehide'));
    else el(transition).click();
    assert.equal(calls[2].signal.aborted, true);
    finish(reply);
    await tick();
    assert.equal(el('history').textContent, '');
    assert.equal(el('question').value, '');
    if (transition === 'switch') assert.equal(calls[3].headers.Authorization, 'Bearer another-member');
    if (transition === 'sign-out' || transition === 'pagehide') assert.equal(el('workspace').hidden, true);
  }
});
