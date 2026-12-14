'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {JSDOM} = require('jsdom');
const overlay = require('../scripts/overlay-intake-link.cjs');
const script = readFileSync(require.resolve('../portal/portal-intake.js'), 'utf8');
const a = '00000000-0000-4000-8000-000000000001';
const b = '00000000-0000-4000-8000-000000000002';
const settle = () => new Promise(resolve => setImmediate(resolve));

function drawer(t) {
  const {window} = new JSDOM(
    '<section id="client-coaching-section"><div class="client-coaching-actions"></div></section>',
    {runScripts:'outside-only'});
  t.after(() => window.close());
  const {document} = window;
  const reads = [], permissions = new Set(['coaching.view','health.private.view']);
  window.RA_PORTAL = {
    captureStaffSession: () => 'coach',
    isStaffSessionCurrent: session => session === 'coach',
    hasPermission: key => permissions.has(key),
    authClient: {rpc: (name, args) => new Promise(resolve => reads.push({name, args, resolve}))}
  };
  window.eval(script);
  const emit = (event, detail) => document.dispatchEvent(new window.CustomEvent('ra:' + event, {detail}));
  const show = id => emit('contact-opened', {contactId:id, contact:{id}});
  return {show, emit, permissions, reads, document, el: id => document.getElementById('client-intake-' + id)};
}

test('Intake is read on request for the open contact and only status is displayed', async t => {
  const {show, reads, el, document} = drawer(t);
  show(a);
  assert.equal(reads.length, 0);
  el('check').click();
  assert.equal(reads[0].name, 'staff_intake_status');
  assert.deepEqual({...reads[0].args}, {target:a});
  reads[0].resolve({data:{completed:'2026-12-12', revision:39, answers:{lead1:'private TEST answer'}}});
  await settle();
  assert.equal(el('status').textContent, 'Intake complete');
  assert.equal(el('open').getAttribute('href'), '/member/intake/?coach#contact=' + a);
  assert.doesNotMatch(document.body.innerHTML, /private TEST answer/);
  el('check').click();
  reads[1].resolve({error:{message:'private TEST error'}});
  await settle();
  assert.equal(el('open'), null);
  assert.match(el('status').textContent, /unavailable/);
  assert.doesNotMatch(document.body.innerHTML, /private TEST/);
});

test('Changing the record, permission or session discards pending and previous results', async t => {
  const {show, reads, el, emit, permissions} = drawer(t);
  show(a);
  el('check').click();
  show(b);
  reads[0].resolve({data:{completed:'2026-12-12', revision:1}});
  await settle();
  assert.equal(el('status').textContent, '');
  assert.equal(el('open'), null);
  el('check').click();
  assert.equal(reads[1].args.target, b);
  reads[1].resolve({data:{completed:null, revision:1}});
  await settle();
  assert.equal(el('status').textContent, 'Intake in progress');
  permissions.delete('health.private.view');
  emit('permissions-loaded');
  assert.equal(el('open'), null);
  assert.equal(el('check'), null);
  permissions.add('health.private.view');
  emit('permissions-loaded');
  el('check').click();
  emit('staff-access-reset');
  reads[2].resolve({data:{completed:null, revision:0}});
  await settle();
  emit('permissions-loaded');
  assert.equal(el('status'), null);
  show('not-a-contact');
  assert.equal(el('check'), null);
});

test('Targeted coach entry cannot fall through to another record or a list', async t => {
  const path = 'member/intake/intake.js';
  const source = `async function start(){
    if(!coach) return show(root,null);
    const clients = await rpc('clients');
    return clients;
  }`;
  const patched = overlay(path, source);
  const {window} = new JSDOM('<h1></h1>', {runScripts:'outside-only', url:'https://test.invalid/'});
  t.after(() => window.close());
  window.eval(patched);
  window.root = window.document.body;
  window.coach = true;
  window.rpc = async op => op;
  window.show = async (_, target) => target;
  assert.equal(await window.start(), 'clients');
  window.location.hash = 'contact=' + a;
  assert.equal(await window.start(), a);
  window.location.hash = 'contact=invalid';
  await assert.rejects(window.start(), /Invalid intake target/);
  window.coach = false;
  assert.equal(await window.start(), null);
  assert.throws(() => overlay(path, patched));
  const original = readFileSync(require.resolve('../portal/index.html'),'utf8');
  const html = overlay('portal/index.html', original.replace('  <script defer src="/portal/portal-intake.js?v=1"></script>\n',''));
  assert.equal(html,original);
  assert.match(html, /portal-intake\.js/);
  assert.throws(() => overlay('portal/index.html', html));
});
