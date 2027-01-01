'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { JSDOM } = require('jsdom');
const read = name => readFileSync(name, 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));
const row = n => ({
  post_id: 'post-' + n, post_type: n % 2 ? 'win' : 'testimonial', body: 'Shared entry ' + n,
  created_at: '2026-12-21T06:34:15.123456+00:00', space_name: 'Walking club',
});

function page(t, path = 'app') {
  const { window } = new JSDOM(read('member/' + path + '/index.html'), {
    url: 'https://member.invalid/member/' + path + '/', runScripts: 'outside-only'
  });
  t.after(() => window.close());
  const document = window.document;
  window.eval(read('js/personal-wins.js'));
  const calls = [];
  const client = {
    rpc(name, args) {
      const { promise, resolve } = Promise.withResolvers();
      calls.push({ name, args: { ...args }, resolve });
      return promise;
    }
  };
  const root = document.getElementById('dashboard-wins');
  const mount = options => window.RVAPersonalWins.mount(root, { client, isCurrent: () => true, ...options });
  return { window, document, root, mount, calls, client };
}

test('Personal wins use a stable cursor, no feed scan, no client-supplied identity and no duplicate requests', async t => {
  const { root, mount, calls, document } = page(t);
  mount();
  assert.equal(calls[0].name, 'get_my_win_history');
  assert.deepEqual(calls[0].args, { p_before_at: null, p_before_id: null, p_limit: 6 });
  const posts = [10, 9, 8, 7, 6, 5].map(row);
  calls[0].resolve({ data: posts });
  await settle();
  const entries = () => [...root.querySelectorAll('li .wins-copy')].map(item => item.textContent);
  assert.deepEqual(entries(), posts.slice(0, 5).map(item => item.body));
  const more = root.querySelector('button');
  more.focus();
  more.click();
  more.click();
  assert.equal(calls.length, 2);
  const cursor = { p_before_at: posts[4].created_at, p_before_id: posts[4].post_id, p_limit: 6 };
  assert.deepEqual(calls[1].args, cursor);
  calls[1].resolve({ error: { message: 'private diagnostic' } });
  await settle();
  assert.equal(entries().length, 5);
  assert.doesNotMatch(root.textContent, /private diagnostic/);
  assert.equal(more.textContent, 'Try again');
  more.click();
  assert.deepEqual(calls[2].args, cursor);
  calls[2].resolve({ data: [row(5), row(4)] });
  await settle();
  assert.deepEqual(entries(), [...posts, row(4)].map(item => item.body));
  assert.equal(more.hidden, true);
  assert.match(document.activeElement.textContent, /Shared entry 5/);
});

test('Existing win and testimonial text stays inert and longer entries expand in place', async t => {
  const { root, mount, calls } = page(t);
  mount();
  const text = '<img src=x> ' + 'A longer story. '.repeat(32) + 'Last line.';
  calls[0].resolve({ data: [{ ...row(4), body: text, title: '<a>My goal</a>', imported_date_label: 'Dec 2026' }] });
  await settle();
  assert.equal(root.querySelector('img, li a'), null);
  assert.match(root.textContent, /Testimonial.*Dec 2026.*Walking club.*<a>My goal/);
  const toggle = root.querySelector('li button');
  assert.doesNotMatch(root.textContent, /Last line/);
  toggle.click();
  assert.equal(root.querySelector('.wins-copy').textContent, text);
  assert.equal(toggle.getAttribute('aria-expanded'), 'true');
  toggle.click();
  assert.doesNotMatch(root.textContent, /Last line/);
  assert.equal(root.querySelector('a').getAttribute('href'), '/member/community/?tab=wins');
});

test('Empty and unavailable are distinct, malformed history never appears, a denied next page clears prior rows', async t => {
  const { root, mount, calls } = page(t);
  mount();
  calls[0].resolve({ error: { code: 'PGRST202' } });
  await settle();
  assert.match(root.textContent, /couldn’t be loaded/);
  root.querySelector('button').click();
  calls[1].resolve({ data: [] });
  await settle();
  assert.match(root.textContent, /will appear here/);
  mount();
  calls[2].resolve({ data: [row(1), { ...row(2), post_type: 'discussion' }] });
  await settle();
  assert.doesNotMatch(root.textContent, /Shared entry/);
  assert.match(root.textContent, /couldn’t be loaded/);
  mount({ contactId: 'contact' });
  calls[3].resolve({ data: [6, 5, 4, 3, 2, 1].map(row) });
  await settle();
  assert.equal(root.querySelector('a'), null);
  root.querySelector('button').click();
  assert.equal(calls[4].args.p_contact_id, 'contact');
  calls[4].resolve({ error: { code: '42501' } });
  await settle();
  assert.equal(root.textContent, '');
  assert.ok(root.hidden);
  mount({ contactId: null });
  assert.equal(calls.length, 5);
});

test('Dashboard waits for member access and drops a pending history when the account changes', async t => {
  const { window, root, calls, client } = page(t);
  let notify;
  let user = { id: 'member-a' };
  const rpc = client.rpc;
  client.auth = {
    getUser: async () => ({ data: { user } }),
    onAuthStateChange(fn) { notify = fn; }
  };
  const access = Promise.withResolvers();
  client.rpc = (name, args) => name === 'member_paid_access_allowed' ? access.promise :
    name === 'get_my_win_history' ? rpc(name, args) : Promise.resolve({ data: null });
  window.supabase = { createClient: () => client };
  window.RVA_ENV = {};
  window.eval(read('member/app/dashboard-view.js'));
  window.eval(read('member/app/client-shell.js'));
  await settle();
  assert.equal(calls.length, 0);
  access.resolve({ data: true });
  await settle();
  assert.deepEqual(calls[0].args, { p_before_at: null, p_before_id: null, p_limit: 1 });
  user = { id: 'member-b' };
  notify('SIGNED_IN', { user });
  await new Promise(resolve => window.setTimeout(resolve, 10));
  calls[1].resolve({ data: [row(2)] });
  calls[0].resolve({ data: [row(1)] });
  await settle();
  assert.match(root.textContent, /Shared entry 2/);
  assert.doesNotMatch(root.textContent, /Shared entry 1/);
  assert.equal(root.querySelector('a').getAttribute('href'), '/member/coaching/#wins');
  notify('SIGNED_OUT', null);
  assert.ok(root.hidden);
  assert.equal(root.textContent, '');
});
