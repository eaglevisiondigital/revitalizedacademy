'use strict';

// Local DOM checks for the hosted TEST RPC contract. No network or Auth sessions.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const testEnv = { environment: 'local', paymentMode: 'synthetic', projectRef: 'ferlxtisjxdvkjkgkqiy' };
const tick = () => new Promise(resolve => setTimeout(resolve, 10));
const parent = { role: 'guardian', family_hub: true };
const family = () => ({
  guardian_name: 'Synthetic Parent', family_id: 'household', children: [{ name: 'Test Child' }],
  accounts: [{
    participant_name: 'Test Child',
    billing: {
      plan: 'Foundations', payment_method_present: true, payment_method: { brand: 'TEST Visa', last4: '1111' },
      invoices: [{ description: 'Invoice', currency: 'CAD', amount_cents: 9900, status: 'pending' }],
      payments: [], payment_links: [{ description: 'Review TEST payment', currency: 'CAD',
        amount_cents: 9900, status: 'pending', path: 'https://example.invalid/checkout' }]
    }
  }],
  agreements: [
    { name: 'Family Agreement', status: 'signed', already_signed: true, content_text: 'Original text',
      client_agreement_id: 'first', content_hash: 'a'.repeat(64), template_version: 'TEST' },
    { name: 'Participant addendum', status: 'sent', already_signed: false, content_text: '<b>New participant</b>',
      client_agreement_id: 'second', content_hash: 'b'.repeat(64), template_version: 'TEST' }
  ]
});
async function open(t, { role, hub, env, route='member/onboarding/' }) {
  const { window: w } = new JSDOM(read(route+'index.html'), {
    url: 'http://127.0.0.1:4141/'+route, runScripts: 'outside-only'
  });
  t.after(() => w.close());
  const calls = [];
  const client = {
    auth: {
      getUser: async () => ({ data: { user: { id: 'synthetic', email_confirmed_at: 'now' } } }),
      onAuthStateChange() {}, signOut: async () => ({})
    },
    async rpc(name, args) {
      calls.push([name, args]);
      if (name === 'get_my_enrollment_role') return { data: role };
      if (name === 'get_my_family_hub') return { data: await hub };
      if (name === 'sign_family_document') {
        hub.agreements[1].status = 'signed';
        return { data: 'second' };
      }
      if (name === 'my_onboarding_context') return { data: { agreements: [], enrollments: [] } };
      throw Error('Unexpected request');
    }
  };
  w.RVA_ENV = env || testEnv;
  w.supabase = { createClient: () => client };
  w.navigate = destination => calls.push(['navigate', destination]);
  w.eval(read('member/onboarding/onboarding.js').replaceAll('location.replace(', 'window.navigate('));
  await tick();
  return { calls, find: selector => w.document.querySelector(selector), w };
}

test('parent reviews invoice, signs the addendum, and keeps the original read-only', async t => {
  const { calls, find, w } = await open(t, { role: parent, hub: family() });
  assert.equal(find('h1').textContent, 'Family Hub');
  assert.match(find('.family-account').textContent, /Test Child.*Foundations.*1111.*CAD 99.00/);
  find('.family-account summary').click();
  assert.equal(find('.family-account details').open, true);
  assert.equal(find('.family-account a'), null);
  assert.equal(find('#agreements article:first-child form'), null);
  assert.equal(find('.agreement-copy b'), null);
  const form = find('#agreements form'), input = form.querySelector('input');
  const submit = form.querySelector('button');
  input.value = 'Different Person';
  form.querySelector('[type=checkbox]').checked = true;
  submit.click();
  input.value = 'Synthetic Parent';
  input.dispatchEvent(new w.Event('input'));
  form.querySelector('[type=checkbox]').checked = false;
  submit.click();
  assert.equal(calls.length, 2);
  form.querySelector('[type=checkbox]').checked = true;
  submit.click();
  await tick();
  assert.deepEqual(JSON.parse(JSON.stringify(calls[2])), ['sign_family_document', {
    p_client_agreement_id: 'second', p_expected_content_hash: 'b'.repeat(64),
    p_signer_name: 'Synthetic Parent', p_accepted_terms: true
  }]);
  assert.equal(find('#agreements form'), null);
  assert.match(find('#agreements').textContent, /Family Agreement.*Original text.*Participant addendum.*Agreement Signed/);
  find('#sign-out').click();
  assert.equal(find('#agreements').textContent + find('#enrollments').textContent, '');
});

test('late parent response cannot repopulate a signed-out account', async t => {
  let finish;
  const hub = new Promise(resolve => { finish = resolve; });
  const { find } = await open(t, { role: parent, hub });
  find('#sign-out').click();
  finish(family());
  await tick();
  assert.equal(find('.family-account'), null);
  assert.equal(find('#account-panel').hidden, true);
});

test('minor reload at either entry point skips every parent and adult read', async t => {
  for (const route of ['member/', 'member/onboarding/']) {
    for (const activated of [false, true]) {
      const { find, calls } = await open(t, { route, role: { role: 'minor', activated } });
      assert.equal(find('#account-panel h2').hidden, true);
      assert.equal(find('#agreements').textContent + find('#enrollments').textContent, '');
      assert.deepEqual(calls, [['get_my_enrollment_role', undefined],
        ...(activated ? [['navigate', '/member/app/']] : [])]);
    }
  }
});

test('unavailable or ambiguous TEST role does not default to an adult', async t => {
  for (const role of [null, { role: 'guardian', family_hub: false }, { role: 'unknown' }]) {
    const { find, calls } = await open(t, { role });
    assert.equal(find('#account-panel').hidden, true);
    assert.deepEqual(calls.map(c => c[0]), ['get_my_enrollment_role']);
  }
});

test('family handling requires all three TEST conditions and leaves the ordinary adult path intact', async t => {
  for (const change of [{ environment: 'production' }, { paymentMode: 'existing' }, { projectRef: 'other' }]) {
    const { calls } = await open(t, { role: parent, env: { ...testEnv, ...change } });
    assert.deepEqual(calls.map(c => c[0]), ['my_onboarding_context']);
  }
  const { calls } = await open(t, { role: { role: 'adult' } });
  assert.deepEqual(calls.map(c => c[0]), ['get_my_enrollment_role', 'my_onboarding_context']);
});

test('dashboard withholds billing on reload, minor login, stale role and sign-out', async t => {
  const { window: w } = new JSDOM(read('member/app/index.html'), {
    url: 'http://127.0.0.1:4141/member/app/', runScripts: 'outside-only'
  });
  t.after(() => w.close());
  w.RVA_ENV = testEnv;
  w.eval(read('member/navigation/member-dock.js'));
  const billing = () => w.document.querySelector('a[href="/member/account/#billing"], #more-links a[href="/member/account/"]');
  const check = (role, current=true) => w.RVAMemberDock.checkAccount({
    rpc: async () => ({ data: { role } })
  }, () => current);
  assert.equal(billing(), null);
  await check('minor');
  assert.equal(billing(), null);
  assert.ok(w.document.querySelector('#shell-menu a[href="/member/account/#notifications"]'));
  await check('adult', false);
  assert.equal(billing(), null);
  await check('adult');
  assert.ok(billing());
  w.RVAMemberDock.resetAccount();
  assert.equal(billing(), null);
});
