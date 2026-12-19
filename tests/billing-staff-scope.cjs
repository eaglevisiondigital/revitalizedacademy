'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {JSDOM} = require('jsdom');
const {installBetaFixture} = require('./helpers/beta-core-fixture.cjs');

const tick = () => new Promise(resolve => setImmediate(resolve));
const read = name => readFileSync('portal/' + name, 'utf8');

for (const role of ['financial', 'support']) {
  test('TEST billing invites keep ' + role + ' restricted to assigned people', async t => {
    const {window} = new JSDOM(read('index.html'), {runScripts:'outside-only'});
    t.after(() => window.close());
    installBetaFixture(window);
    window.RVA_PUBLIC_CONFIG = {managedBillingOnly:true};
    const requests = [];
    window.RA_PORTAL.authClient.functions.invoke = async (name, {body}) => {
      requests.push({name, body});
      return {data:{ok:true, existing_auth_user:true}};
    };
    const doc = window.document;
    const input = key => doc.getElementById('staff-invite-' + key);
    window.eval(read('portal-staff-access.js'));
    doc.dispatchEvent(new window.CustomEvent('ra:permissions-loaded'));
    await tick();
    input('button').click();
    input('name').value = 'Synthetic TEST';
    input('phone').value = '555 0100';
    input('email').value = 'test@example.invalid';
    input('role').value = role;
    assert.equal(input('contact-scope').value, 'assigned');
    for (const invalid of ['all', 'none', '']) {
      input('contact-scope').value = invalid;
      input('form').requestSubmit();
      await tick();
      assert.match(input('status').textContent, /Assigned People Only/);
      assert.equal(input('form').querySelector('[type="submit"]').disabled, false);
      assert.equal(requests.length, 0);
    }
    input('contact-scope').value = 'assigned';
    input('form').requestSubmit();
    await tick();
    assert.equal(requests.length, 1);
    assert.equal(requests[0].name, 'staff-management');
    assert.equal(requests[0].body.action, 'invite');
    assert.equal(requests[0].body.role, role);
    assert.equal(requests[0].body.contact_scope, 'assigned');
  });
}
