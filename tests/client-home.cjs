const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { JSDOM } = require('jsdom');

const html = readFileSync('member/app/index.html', 'utf8');
const script = readFileSync('member/app/client-home.js', 'utf8');
const flush = () => new Promise(resolve => setImmediate(resolve));

function fixture(access, hash = '') {
  const dom = new JSDOM(html, {
    runScripts: 'outside-only',
    url: 'https://preview.example.invalid/member/app/' + hash,
  });
  const { window } = dom;
  const changes = [];
  const requests = [];
  let member = { id: 'client-a' };
  let authEvent;
  window.RVA_ENV = { supabaseUrl: 'https://auth.example.invalid', supabaseKey: 'fixture' };
  window.supabase = {
    createClient: () => ({
      auth: {
        getUser: async () => ({ data: { user: member } }),
        onAuthStateChange: callback => { authEvent = callback; },
      },
      rpc: async (name, args) => {
        requests.push({ name, args });
        if (name === 'get_my_client_migration_access') return access(member);
        if (name === 'get_my_client_migration_habits') return { data: [] };
        throw Error('Unexpected RPC ' + name);
      },
    }),
  };
  window.RvaClientCourses = {
    mount({ root, isCurrent, userId }) {
      const mount = { userId, isCurrent, disposed: false };
      changes.push(mount);
      root.textContent = 'Private course content';
      return () => { mount.disposed = true; };
    },
  };
  window.eval(script);
  return {
    dom, window, changes, requests,
    switchAccount(user) {
      member = user;
      authEvent('SIGNED_IN', { user });
    },
  };
}

test('a deep link mounts only after a verified client grant and unmounts on navigation', async () => {
  let authorize;
  const access = new Promise(resolve => { authorize = resolve; });
  const { dom, window, changes } = fixture(() => access, '#courses');
  try {
    const workspace = window.document.getElementById('client-workspace');
    await flush();
    assert.equal(workspace.hidden, true);
    assert.equal(changes.length, 0);
    authorize({ data: { contact_id: 'contact-a', first_name: 'Preview' } });
    await flush();
    assert.equal(workspace.hidden, false);
    assert.equal(changes.length, 1);
    assert.equal(changes[0].userId, 'client-a');
    assert.equal(changes[0].isCurrent(), true);
    window.location.hash = 'home';
    window.dispatchEvent(new window.HashChangeEvent('hashchange'));
    assert.equal(changes[0].isCurrent(), false);
    assert.equal(changes[0].disposed, true);
    assert.equal(window.document.getElementById('client-feature').textContent, '');
  } finally {
    dom.window.close();
  }
});

test('a session switch clears the previous client while its replacement is reauthorized', async () => {
  const { dom, window, changes, switchAccount } = fixture(member => member.id === 'client-a'
    ? { data: { contact_id: 'contact-a' } }
    : new Promise(() => {}), '#courses');
  try {
    await flush();
    assert.equal(changes[0].isCurrent(), true);
    switchAccount({ id: 'client-b' });
    assert.equal(window.document.getElementById('client-workspace').hidden, true);
    assert.equal(window.document.getElementById('client-feature').textContent, '');
    assert.equal(changes[0].isCurrent(), false);
    assert.equal(changes[0].disposed, true);
  } finally {
    dom.window.close();
  }
});
