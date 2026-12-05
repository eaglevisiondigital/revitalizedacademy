const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { JSDOM } = require('jsdom');

const route = join(__dirname, '../member/nutrition');
const html = readFileSync(join(route, 'index.html'), 'utf8');
const bootstrap = readFileSync(join(route, 'nutrition.js'), 'utf8');
const tick = () => new Promise(resolve => setTimeout(resolve, 20));

function open(t, options = {}) {
  const dom = new JSDOM(html, { runScripts: 'outside-only', url: 'https://preview.example.invalid/member/nutrition/' });
  t.after(() => dom.window.close());
  const w = dom.window;
  const d = w.document;
  const el = id => d.getElementById(id);
  const calls = [];
  const events = [];
  let callback;
  let currentUser = options.user === undefined ? 'member-a' : options.user;
  const client = {
    auth: {
      async getUser() { calls.push('getUser'); return { data: { user: currentUser ? { id: currentUser } : null } }; },
      onAuthStateChange(handler) { callback = handler; },
      async signOut() {
        calls.push('signOut');
        if (options.signOutError) return { error: new Error('Fixture sign-out failure') };
        currentUser = null;
        callback('SIGNED_OUT', null);
        return { error: null };
      }
    },
    async rpc(name) { calls.push(name); return { data: options.paid !== false }; },
    from(view) {
      return {
        select(columns) {
          calls.push([view, columns]);
          return {
            maybeSingle: options.getAccess || (async () => ({ data: { access: { nutrition_enabled: options.enabled !== false } } }))
          };
        }
      };
    }
  };
  const event = (name, id) => {
    currentUser = id;
    callback(name, id ? { user: { id } } : null);
  };
  w.RVA_ENV = { environment: options.environment || 'staging', supabaseUrl: 'https://preview.example.invalid', supabaseKey: 'synthetic' };
  w.supabase = { createClient: () => { calls.push('createClient'); return client; } };
  d.addEventListener('ra:member-dashboard-loaded', e => events.push(e.detail.nutritionEnabled));
  d.addEventListener('ra:member-access-reset', () => events.push('reset'));
  w.eval(bootstrap);
  return { w, el, client, calls, events, event };
}

test('Nutrition preview fails closed on production before creating a Supabase client', t => {
  const f = open(t, { environment: 'production' });
  assert.deepEqual(f.calls, []);
  assert.match(f.el('nutrition-access-status').textContent, /unavailable/);
  assert(f.el('rm-nutrition-diary-card').classList.contains('hidden'));
});

test('Nutrition preview requires sign-in before making paid or entitlement reads', async t => {
  const f = open(t, { user: null });
  await tick();
  assert.deepEqual(f.calls, ['createClient', 'getUser']);
  assert.equal(f.el('nutrition-sign-in').hidden, false);
  assert.equal(f.el('nutrition-sign-out').hidden, true);
  assert(f.el('rm-nutrition-diary-card').classList.contains('hidden'));
});

test('Nutrition preview does not request entitlement if paid access is absent', async t => {
  const f = open(t, { paid: false });
  await tick();
  assert.deepEqual(f.calls, ['createClient', 'getUser', 'member_paid_access_allowed']);
  assert.match(f.el('nutrition-access-status').textContent, /active membership/);
  assert.equal(f.w.RA_MEMBER_NUTRITION_ENABLED, false);
  assert(!f.events.includes(true));
});

test('Nutrition preview preserves entitlement and gates access to the shared diary', async t => {
  const denied = open(t, { enabled: false });
  const allowed = open(t);
  await tick();
  assert.deepEqual(allowed.calls, ['createClient', 'getUser', 'member_paid_access_allowed', ['my_app_bootstrap_v2', 'access']]);
  assert.equal(allowed.w.RA_MEMBER_CLIENT, allowed.client);
  assert.equal(allowed.w.RA_MEMBER_NUTRITION_ENABLED, true);
  assert.equal(allowed.el('nutrition-access').hidden, true);
  assert.deepEqual(allowed.events, ['reset', true]);
  assert.equal(denied.w.RA_MEMBER_NUTRITION_ENABLED, false);
  assert.match(denied.el('nutrition-access-status').textContent, /unavailable for your membership/);
  assert(!denied.events.includes(true));

  allowed.el('nutrition-sign-out').click();
  await tick();
  assert.equal(allowed.calls.at(-1), 'signOut');
  assert.equal(allowed.w.RA_MEMBER_NUTRITION_ENABLED, false);
  assert.equal(allowed.el('nutrition-sign-in').hidden, false);
  assert.equal(allowed.events.at(-1), 'reset');
});

test('Nutrition preview discards a prior account’s late entitlement response', async t => {
  let finishFirst;
  let requests = 0;
  const f = open(t, {
    getAccess() {
      if (++requests === 1) return new Promise(resolve => { finishFirst = resolve; });
      return Promise.resolve({ data: { access: { nutrition_enabled: false } } });
    }
  });
  await tick();
  f.event('SIGNED_IN', 'member-b');
  await tick();
  finishFirst({ data: { access: { nutrition_enabled: true } } });
  await tick();
  assert.equal(requests, 2);
  assert.equal(f.w.RA_MEMBER_NUTRITION_ENABLED, false);
  assert(f.el('rm-nutrition-diary-card').classList.contains('hidden'));
  assert.match(f.el('nutrition-access-status').textContent, /unavailable for your membership/);
  assert(!f.events.includes(true));
});

test('Nutrition preview clears access before a failed sign-out and allows retry', async t => {
  const f = open(t, { signOutError: true });
  await tick();
  assert.equal(f.w.RA_MEMBER_NUTRITION_ENABLED, true);

  f.el('nutrition-sign-out').click();
  await tick();
  assert.equal(f.w.RA_MEMBER_NUTRITION_ENABLED, false);
  assert(f.el('rm-nutrition-diary-card').classList.contains('hidden'));
  assert.equal(f.el('nutrition-sign-out').hidden, false);
  assert.match(f.el('nutrition-access-status').textContent, /could not be completed/);
});
