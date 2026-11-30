const assert = require('node:assert/strict');
const fs = require('node:fs');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const page = fs.readFileSync('portal/scheduling.html', 'utf8');
const script = fs.readFileSync('portal/scheduling-session.js', 'utf8');
const origin = 'https://deploy-preview-123--revitalizedacademy-staging.netlify.app';

function load(t, result = { data: { advocate: false, configure: false } }) {
  const { window } = new JSDOM(page, { url: `${origin}/portal/scheduling.html`, runScripts: 'outside-only' });
  const { document } = window;
  t.after(() => window.close());
  let listener;
  const calls = [];
  const events = [];
  const client = {
    rpc(name) { calls.push(name); return Promise.resolve(result); },
    auth: {
      onAuthStateChange(callback) { listener = callback; },
      async signOut(options) {
        assert.equal(options.scope, 'local');
        listener('SIGNED_OUT', null);
        return { error: null };
      }
    }
  };
  window.RVA_ENV = { projectRef: 'ferlxtisjxdvkjkgkqiy' };
  window.supabase = { createClient: (url, key, options) => {
    assert.equal(options.auth.storageKey, 'rva-scheduling-auth-ferlxtisjxdvkjkgkqiy');
    assert.equal(options.auth.detectSessionInUrl, false);
    return client;
  } };
  document.addEventListener('ra:scheduling-access', event => events.push(event.detail.advocate));
  window.eval(script);
  const settle = () => new Promise(resolve => window.setTimeout(resolve, 5));
  return { window, document, calls, events, settle, emit: (...args) => listener(...args) };
}

test('scheduling entry denies anonymous and signed-in users without advocate authority', async (t) => {
  const fixture = load(t, { data: { configure: true, advocate: false } });
  fixture.emit('INITIAL_SESSION', null);
  await fixture.settle();
  assert.deepEqual(fixture.calls, []);
  fixture.emit('SIGNED_IN', { user: { id: 'anonymous', is_anonymous: true } });
  await fixture.settle();
  assert.deepEqual(fixture.calls, []);
  fixture.emit('SIGNED_IN', { user: { id: 'founder' } });
  await fixture.settle();
  assert.deepEqual(fixture.calls, ['rva_scheduling_access']);
  assert(fixture.document.querySelector('#portal-view').classList.contains('hidden'));
  assert.equal(fixture.window.RA_PORTAL.currentUserId(), null);
  assert.match(fixture.document.querySelector('#scheduling-sign-in-status').textContent, /does not have Health Advocate/);
});

test('verified advocate gets a restricted workspace and sign-out clears its identity', async (t) => {
  const fixture = load(t, { data: { advocate: true, configure: false } });
  fixture.emit('SIGNED_IN', { user: { id: 'authorized-advocate' } });
  await fixture.settle();
  assert.equal(fixture.window.RA_PORTAL.currentUserId(), 'authorized-advocate');
  assert.equal(fixture.window.RA_PORTAL.hasPermission('crm.people.view'), false);
  assert(!fixture.document.querySelector('#portal-view').classList.contains('hidden'));
  assert(fixture.events.includes(true));
  fixture.document.querySelector('#scheduling-sign-out').click();
  await fixture.settle();
  assert.equal(fixture.window.RA_PORTAL.currentUserId(), null);
  assert(fixture.document.querySelector('#portal-view').classList.contains('hidden'));
  assert.equal(fixture.events.at(-1), false);
});

test('a delayed authority result cannot reopen scheduling after sign-out', async (t) => {
  let finish;
  const fixture = load(t, new Promise(resolve => { finish = resolve; }));
  fixture.emit('SIGNED_IN', { user: { id: 'authorized-advocate' } });
  await fixture.settle();
  fixture.emit('SIGNED_OUT', null);
  finish({ data: { advocate: true, configure: false } });
  await fixture.settle();
  assert.equal(fixture.window.RA_PORTAL.currentUserId(), null);
  assert(!fixture.events.includes(true));
});

test('a structurally eligible client enters the restricted scheduling workspace without advocate rights', async (t) => {
  const fixture = load(t, { data: { advocate: false, book: true, configure: false } });
  fixture.emit('SIGNED_IN', { user: { id: 'assigned-client' } });
  await fixture.settle();
  assert(!fixture.document.querySelector('#portal-view').classList.contains('hidden'));
  assert.equal(fixture.window.RA_PORTAL.currentUserId(), 'assigned-client');
  assert.equal(fixture.window.RA_PORTAL.schedulingAccess().advocate, false);
  assert.equal(fixture.window.RA_PORTAL.schedulingAccess().book, true);
  assert.equal(fixture.window.RA_PORTAL.schedulingAccess().configure, false);
});
