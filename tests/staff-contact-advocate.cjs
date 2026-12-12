'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const read = name => fs.readFileSync(path.join(__dirname, '../portal', name), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));
const profile = {office_status:'active', referral_status:'active', referral_code:'RVA-0000000001'};

function fixture(t) {
  const { window } = new JSDOM(read('index.html'), {runScripts:'outside-only'});
  const doc = window.document;
  t.after(() => window.close());
  const h = {
    allowed: true, advocates: [], pages: [], calls: [], opened: [],
    el: id => doc.getElementById(id),
    fire: (name, detail) => doc.dispatchEvent(new window.CustomEvent('ra:' + name, {detail})),
    open: contactId => h.fire('contact-opened', {contactId}),
    marker: () => h.el('contact-advocate-badge')?.textContent,
    list: () => [...h.el('referral-admin-advocates').querySelectorAll('strong')].map(n => n.textContent),
    count: () => h.el('referral-admin-metrics').children[2]?.querySelector('strong').textContent,
    lookup: async () => ({data: profile}),
  };
  window.RA_PORTAL = {
    createAuthenticatedTaskGuard() {
      let epoch = 0;
      return {begin: () => ++epoch, current: task => epoch === task, cancel: () => epoch++};
    },
    titleCase: text => text.replaceAll('_', ' ').replace(/\b\w/g, letter => letter.toUpperCase()),
    openContact: id => h.opened.push(id),
    hasPermission: key => h.allowed && ['crm.view', 'referrals.manage'].includes(key),
    authClient: {
      rpc(name, args) {
        h.calls.push([name, {...args}]);
        return h.lookup(args.p_contact_id);
      },
      from(table) {
        let start = '', size;
        return {
          select() {return this;}, order() {return this;}, maybeSingle() {return this;},
          limit(n) {size = n;return this;},
          gt(key, id) {assert.equal(key, 'contact_id');start = id;return this;},
          then(done) {
            if (table === 'staff_active_advocates') {
              h.pages.push(start);
              if (h.failure) return done({error:h.failure});
              return done({data:h.advocates.filter(a => a.contact_id > start).slice(0, size)});
            }
            done({data:table === 'admin_referral_metrics' ? {active_ambassadors:999} : []});
          },
        };
      },
    },
  };
  window.eval(read('portal-referrals.js'));
  return h;
}

test('zero-referral roster loads every page, sorts names safely and opens the exact CRM record', async t => {
  const h = fixture(t);
  h.advocates = Array.from({length:251}, (_, i) => ({
    contact_id: String(i + 1).padStart(3, '0'),
    name: i === 250 ? 'TEST Alpha <img src=x>' : 'TEST Beta ' + i,
    referral_code: 'RVA-' + i,
  }));
  h.fire('permissions-loaded');
  await settle();
  assert.deepEqual(h.pages, ['', '250']);
  assert.equal(h.count(), '251');
  assert.equal(h.list().length, 251);
  assert.equal(h.list()[0], 'TEST Alpha <img src=x>');
  const list = h.el('referral-admin-advocates');
  assert.equal(list.querySelector('img'), null);
  list.querySelector('button').click();
  assert.deepEqual(h.opened, ['251']);
  assert.match(h.el('referral-admin-list').textContent, /No structured referrals/);
});

test('Office marker is independent of tags, shows distinct linked codes and clears on close', async t => {
  const h = fixture(t);
  h.lookup = async () => ({data:{...profile, office_referral_code:'RVA-0000000002'}});
  h.open('test-client');
  await settle();
  assert.deepEqual(h.calls, [['staff_contact_advocate',{p_contact_id:'test-client'}]]);
  assert.match(h.marker(), /Advocate Office · Active · Referral code RVA-0000000002 · Client referral code RVA-0000000001/);
  assert.equal(h.el('contact-tags-list').children.length, 0);
  h.lookup = async () => ({data:{...profile, office_status:'not_granted', referral_status:'paused'}});
  h.open('test-profile');
  await settle();
  assert.match(h.marker(), /Not Granted · Referral code RVA-0000000001 \(Paused\)/);
  h.fire('contact-closed');
  assert.equal(h.marker(), undefined);
});

test('late replies cannot repaint another contact or a signed-out staff session', async t => {
  const h = fixture(t);
  let finish;
  h.lookup = id => id === 'test-first' ? new Promise(resolve => {finish=resolve;}) : {data:null};
  h.open('test-first');
  h.open('test-second');
  finish({data:profile});
  await settle();
  assert.equal(h.marker(), undefined);
  h.advocates = [{contact_id:'001', name:'TEST Private', referral_code:profile.referral_code}];
  h.fire('permissions-loaded');
  h.open('test-first');
  h.fire('staff-access-reset');
  finish({data:profile});
  await settle();
  assert.equal(h.marker(), undefined);
  assert.deepEqual(h.list(), []);
  assert.equal(h.count(), undefined);
});

test('permission loss clears data, and an unsuccessful read never reports a false zero', async t => {
  const h = fixture(t);
  h.fire('permissions-loaded');
  await settle();
  assert.equal(h.count(), '0');
  h.failure = new Error('TEST private error');
  h.fire('permissions-loaded');
  h.open('test-client');
  await settle();
  assert.equal(h.count(), '—');
  assert.match(h.el('referral-admin-advocates').textContent, /could not be loaded/);
  assert.match(h.marker(), /Active/);
  h.allowed = false;
  h.fire('permissions-loaded');
  h.open('test-other');
  await settle();
  assert.equal(h.calls.length, 1);
  assert.equal(h.pages.length, 2);
  assert.equal(h.marker(), undefined);
  assert.deepEqual(h.list(), []);
  assert.equal(h.count(), undefined);
});
