const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { JSDOM, VirtualConsole } = require('jsdom');
const { resolve } = require('../js/environment.js');

const root = path.resolve(__dirname, '..');
const read = filename => fs.readFileSync(path.join(root, filename), 'utf8');
const authOrigin = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
const portalOrigin = 'https://rva-reset-preview.example.invalid';
const exactEmail = 'rva-r9-7-passwordless@example.invalid';
const wrongEmail = 'rva-r9-7-passwordless-control@example.invalid';
const acknowledgement = 'If that email is on file, a reset link will be sent. Open the link to choose a new password.';
const environment = resolve({
  environment: 'staging', supabaseUrl: authOrigin, supabaseKey: 'sb_publishable_local_fixture',
  appOrigin: portalOrigin, paymentMode: 'synthetic',
});

function page(t, file, url, client, config) {
  const source = read(file);
  const inline = [...source.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(match => match[1]);
  const html = source.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
  const console = new VirtualConsole();
  const browser = new JSDOM(html, { url, runScripts: 'outside-only', virtualConsole: console });
  t.after(() => browser.window.close());
  const { window } = browser;
  const clients = [];
  window.RVA_ENV = config;
  window.supabase = { createClient(url, key) { clients.push({ url, key }); return client; } };
  if (file === 'portal/index.html') window.eval(read('portal/portal.js'));
  else for (const script of inline) window.eval(script);
  return { window, clients, element: id => window.document.getElementById(id) };
}

function provider() {
  const user = { id: 'synthetic-user', confirmation: 'magiclink', password: null };
  const requests = [];
  const recoveryEvents = [];
  const capturedMessages = [];
  const session = { user: { id: user.id, user_metadata: {} }, access_token: 'synthetic-local-session' };
  const client = {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      onAuthStateChange: callback => {
        queueMicrotask(() => callback('INITIAL_SESSION', null));
        return { data: { subscription: { unsubscribe() {} } } };
      },
      async resetPasswordForEmail(email, { redirectTo }) {
        requests.push({ email, redirectTo });
        if (email === exactEmail) {
          recoveryEvents.push({ type: 'recovery', userId: user.id });
          capturedMessages.push(redirectTo + '#type=recovery');
        }
        return { data: {}, error: null };
      },
      async signInWithPassword({ email, password }) {
        if (email === exactEmail && user.password !== null && password === user.password) {
          return { data: { session }, error: null };
        }
        return { data: { session: null }, error: { code: 'invalid_credentials' } };
      },
    },
    rpc: async () => ({ data: null, error: null }),
  };
  return { user, requests, recoveryEvents, capturedMessages, session, client };
}

const eventually = async (condition) => {
  for (let attempt = 0; attempt < 50; attempt++) {
    if (condition()) return;
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  assert.fail('Timed out waiting for app state');
};

function submit(harness, id) {
  harness.element(id).dispatchEvent(new harness.window.Event('submit', { bubbles: true, cancelable: true }));
}

test('portal forms use isolated Auth for the exact-email reset and fresh password sign-in', async t => {
  const mock = provider();
  assert.equal(mock.user.confirmation, 'magiclink');
  assert.equal(mock.user.password, null);
  const login = page(t, 'portal/index.html', portalOrigin + '/portal/', mock.client, environment);
  login.element('login-email').value = exactEmail.toUpperCase();
  login.element('forgot-password').click();
  await eventually(() => login.element('login-status').textContent === acknowledgement);
  assert.deepEqual(mock.requests, [{ email: exactEmail, redirectTo: portalOrigin + '/portal/password-reset.html' }]);
  assert.deepEqual(mock.recoveryEvents, [{ type: 'recovery', userId: mock.user.id }]);
  assert.equal(mock.capturedMessages.length, 1);

  const deliveredToMock = mock.capturedMessages[0];
  const resetClient = {
    rpc: mock.client.rpc,
    auth: {
      ...mock.client.auth,
      getSession: async () => ({ data: { session: mock.session }, error: null }),
      getUser: async () => ({ data: { user: mock.session.user }, error: null }),
      async updateUser(update) {
        assert.deepEqual(Object.keys(update), ['password']);
        mock.user.password = update.password;
        return { error: null };
      },
    },
  };
  const reset = page(t, 'portal/password-reset.html', deliveredToMock, resetClient, environment);
  await eventually(() => !reset.element('password-panel').classList.contains('hidden'));
  assert.equal(reset.window.location.hash, '');
  const password = 'synthetic only: local contract';
  reset.element('new-password').value = password;
  reset.element('confirm-password').value = password;
  submit(reset, 'reset-form');
  await eventually(() => /Password changed successfully/.test(reset.element('reset-status').textContent));
  assert.equal(mock.user.password, password);

  const signIns = [];
  const signIn = mock.client.auth.signInWithPassword;
  mock.client.auth.signInWithPassword = async credentials => {
    const result = await signIn(credentials);
    signIns.push({ email: credentials.email, sessionUserId: result.data.session?.user.id });
    return result;
  };
  const fresh = page(t, 'portal/index.html', portalOrigin + '/portal/', mock.client, environment);
  fresh.element('login-email').value = exactEmail;
  fresh.element('login-password').value = password;
  submit(fresh, 'login-form');
  await eventually(() => signIns.length === 1);
  assert.deepEqual(signIns, [{ email: exactEmail, sessionUserId: mock.user.id }]);
  for (const harness of [login, reset, fresh]) {
    assert.deepEqual(harness.clients, [{ url: authOrigin, key: environment.supabaseKey }]);
  }
  t.diagnostic('Local mock transport: request 1, recovery event 1, captured message 1, password update 1, fresh signed-in identity 1.');
});

test('wrong-email success response shows the same acknowledgement with no mocked recovery', async t => {
  const mock = provider();
  const login = page(t, 'portal/index.html', portalOrigin + '/portal/', mock.client, environment);
  login.element('login-email').value = wrongEmail;
  login.element('forgot-password').click();
  await eventually(() => login.element('login-status').textContent === acknowledgement);
  assert.deepEqual(mock.requests.map(request => request.email), [wrongEmail]);
  assert.equal(mock.recoveryEvents.length, 0);
  assert.equal(mock.capturedMessages.length, 0);
  t.diagnostic('Wrong email: approved generic acknowledgement, mock recovery events 0, captured messages 0.');
});

test('portal sign-in and reset pages initialize no Auth service without runtime config', t => {
  const login = page(t, 'portal/index.html', portalOrigin + '/portal/', {}, undefined);
  const reset = page(t, 'portal/password-reset.html', portalOrigin + '/portal/password-reset.html', {}, undefined);
  login.element('forgot-password').click();
  assert.deepEqual(login.clients, []);
  assert.deepEqual(reset.clients, []);
  assert.match(reset.element('loading-status').textContent, /Account configuration is unavailable/);
});

test('the supported production configuration resolves the same reset destination', async t => {
  const mock = provider();
  const production = resolve(require('../config/production.json'));
  const login = page(t, 'portal/index.html', production.staffRedirect, mock.client, production);
  login.element('login-email').value = exactEmail;
  login.element('forgot-password').click();
  await eventually(() => login.element('login-status').textContent === acknowledgement);
  assert.equal(mock.requests[0].redirectTo, production.appOrigin + '/portal/password-reset.html');
});
