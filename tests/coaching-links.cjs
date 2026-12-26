'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { JSDOM } = require('jsdom');

const read = file => readFileSync(file, 'utf8');

test('PR 434 pins TEST even when Netlify supplies a different shared preview key', () => {
  const { previewConfig } = require('../scripts/staging/round-a/build.cjs');
  const env = {
    NETLIFY: 'true', CONTEXT: 'deploy-preview', SITE_ID: 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',
    HEAD: 'codex/brandy-coaching-message-links', REVIEW_ID: '434', COMMIT_REF: 'a'.repeat(40),
    DEPLOY_ID: 'b'.repeat(24), DEPLOY_URL: 'https://' + 'b'.repeat(24) + '--revitalizedacademy.netlify.app',
    DEPLOY_PRIME_URL: 'https://deploy-preview-434--revitalizedacademy.netlify.app',
    RVA_R12_PREVIEW_PUBLISHABLE_KEY: 'sb_publishable_unrelated',
  };
  const config = previewConfig(env);
  assert.equal(config.supabaseUrl, 'https://nqijwrtgnivvkocwqkmh.supabase.co');
  assert.equal(config.edgeBaseUrl, config.supabaseUrl + '/functions/v1');
  assert.equal(config.paymentMode, 'synthetic');
  assert.equal(config.environment, 'staging');
  assert.notEqual(config.supabaseKey, env.RVA_R12_PREVIEW_PUBLISHABLE_KEY);
  assert.deepEqual(previewConfig({ ...env, RVA_R12_PREVIEW_PUBLISHABLE_KEY: undefined }), config);
  assert.throws(() => previewConfig({ ...env, CONTEXT: 'production' }));
  assert.throws(() => previewConfig({ ...env, HEAD: 'codex/rva-round-a-20261222' }), /branch and review/);
  assert.throws(() => previewConfig({ ...env, REVIEW_ID: '425',
    DEPLOY_PRIME_URL: env.DEPLOY_PRIME_URL.replace('434', '425') }), /branch and review/);
});

test('the previous preview receipt and assets stay out of the new coaching deploy', t => {
  const { replaceCoachingOutput } = require('../scripts/staging/round-a/build.cjs');
  const fs = require('node:fs');
  const path = require('node:path');
  const base = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'coaching-output-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const target = path.join(base, 'dist');
  const staged = path.join(base, 'staged');
  for (const dir of [target, staged]) fs.mkdirSync(dir);
  fs.writeFileSync(path.join(target, 'coaching-links.json'), JSON.stringify({ projectRef:'obsolete' }));
  fs.writeFileSync(path.join(target, 'stale.js'), 'old');
  fs.writeFileSync(path.join(staged, 'coaching-links.json'), JSON.stringify({ projectRef:'nqijwrtgnivvkocwqkmh' }));
  replaceCoachingOutput(base, staged);
  assert.deepEqual(fs.readdirSync(target), ['coaching-links.json']);
  assert.equal(JSON.parse(read(path.join(target, 'coaching-links.json'))).projectRef, 'nqijwrtgnivvkocwqkmh');
  fs.renameSync(target, staged);
  fs.symlinkSync(staged, target, 'dir');
  assert.throws(() => replaceCoachingOutput(base, staged), /Unsafe preview output/);
});

const zoom = 'https://us02web.zoom.us/j/00000000000?pwd=example&from=coach';
const session = {
  appointment_id: 'booking', scheduled_start: '2035-03-14T15:00:00Z',
  coach_user_id: 'coach', format: 'Zoom / video', location_url: zoom,
};

async function coaching(t, sessions, requests = []) {
  const { window: w } = new JSDOM(read('member/coaching/index.html'), {
    runScripts: 'outside-only', url: 'https://test.invalid/member/coaching/',
  });
  t.after(() => w.close());
  const data = {
    my_member_dashboard: { assigned_coach_id: 'coach', membership_id: 'mine' },
    my_client_coach_conversations: { conversation_id: 'conversation' },
    my_coaching_sessions: sessions, my_coaching_requests: requests,
    member_messages: [{ body: '<b>Hello</b> ' + zoom, sender_user_id: 'coach' }],
  };
  const filters = {};
  const user = { id: 'member' };
  const db = {
    auth: {
      onAuthStateChange(fn) { fn('INITIAL_SESSION', { user }); },
      async getUser() { return { data: { user } }; },
    },
    async rpc(name) { return { data: name === 'member_paid_access_allowed' ? true : [] }; },
    from(table) {
      const args = filters[table] = {};
      return {
        data: data[table],
        eq(key, value) { args[key] = value; return this; },
        or(value) { args.or = value; return this; },
        select(value) { args.select = value; return this; },
        order() { return this; }, limit() { return this; }, is() { return this; }, maybeSingle() { return this; },
      };
    },
  };
  w.RVA_ENV = {};
  w.supabase = { createClient: () => db };
  for (const tag of w.document.querySelectorAll('script[src]')) {
    const file = new URL(tag.src).pathname.slice(1);
    if (['member/messages/links.js', 'member/coaching/coaching.js'].includes(file)) w.eval(read(file));
  }
  await new Promise(resolve => w.setTimeout(resolve, 0));
  assert.equal(w.document.querySelector('#workspace').hidden, false);
  assert.equal(filters.my_coaching_sessions.membership_id, 'mine');
  for (const table of ['my_coaching_sessions', 'my_coaching_requests']) {
    assert.equal(filters[table].status, 'scheduled');
    assert.match(filters[table].select, /\blocation_url\b/);
    assert.match(filters[table].or, /^scheduled_start\.gte\.(.+),scheduled_end\.gte\.\1$/);
  }
  return w;
}

function appointments(w) {
  w.location.hash = '#appointments';
  w.dispatchEvent(new w.Event('hashchange'));
  return [...w.document.querySelectorAll('.appointments li')];
}

test('Calendar Zoom sessions can be joined from Next Appointment and Appointments', async t => {
  const w = await coaching(t, [session]);
  const recent = w.document.querySelector('.coaching-message-copy p');
  assert.equal(recent.querySelector('a').href, zoom);
  assert.equal(recent.textContent, '<b>Hello</b> ' + zoom);
  assert.equal(recent.querySelector('b'), null);
  const next = w.document.querySelector('#workspace a.primary');
  const [row] = appointments(w);
  for (const join of [next, row.querySelector('a')]) {
    assert.equal(join.textContent, 'Join Zoom meeting');
    assert.equal(join.href, zoom);
    assert.equal(join.target, '_blank');
    assert.equal(join.rel, 'noopener noreferrer');
  }
});

test('Missing, unsafe and credential-bearing locations leave the appointment without a join action', async t => {
  const rows = [null, '', 'javascript:alert(1)', 'not a URL', 'https://user@example.org/', 'http://example.org']
    .map(location_url => ({ ...session, location_url }));
  const w = await coaching(t, rows);
  assert.equal(w.document.querySelector('#workspace a.primary'), null);
  const list = appointments(w);
  assert.equal(list.length, rows.length);
  for (const row of list) {
    assert.ok(row.querySelector('time'));
    assert.equal(row.querySelector('a'), null);
  }
});

test('A matching request can supply the link without doubling a session or overriding its own URL', async t => {
  const other = { ...session, appointment_id: 'other', format: null, location_url: 'https://meet.example.org/session' };
  const w = await coaching(t, [{ ...session, location_url: null }, other],
    [session, { ...other, location_url: zoom }, { ...session, appointment_id: 'third', format: 'video' }]);
  const rows = appointments(w);
  assert.deepEqual(rows.map(row => row.querySelector('a').href), [zoom, other.location_url, zoom]);
  assert.equal(rows[1].querySelector('a').textContent, 'Join meeting');
});
