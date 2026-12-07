const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {test} = require('node:test');
const {JSDOM} = require('jsdom');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const html = read('portal/index.html');
const shell = read('portal/portal-shell.js');
const admin = read('portal/portal-commerce-catalog.js');
const settle = () => new Promise(resolve => setImmediate(resolve));

function harness(t, {role = 'owner', enabled = true, beforeRpc} = {}) {
  const {window} = new JSDOM(html, {
    url: 'https://deploy-preview.example.invalid/portal/#plans-items', runScripts: 'outside-only'
  });
  t.after(() => window.close());
  window.scrollTo = () => {};
  window.RVA_PUBLIC_CONFIG = {commerceCatalogEnabled: enabled};
  const session = {userId: 'staff-fixture'};
  let authorized = true;
  let sequence = 0;
  const records = {plans: [], items: []};
  const calls = [];
  window.RA_PORTAL = {
    captureStaffSession: () => authorized ? session : null,
    isStaffSessionCurrent: candidate => authorized && candidate === session,
    currentStaffRole: () => role,
    authClient: {
      async rpc(name, params) {
        calls.push({name, params: params && structuredClone(params)});
        const response = await beforeRpc?.(name, params, records);
        if (response) return response;
        if (name === 'selfserve_catalog_admin') return {data: structuredClone(records)};
        const kind = name.split('_').at(-1);
        const list = records[`${kind}s`];
        const old = list.find(record => record.id === params.p_id);
        assert.equal(params.p_revision, old?.revision ?? null);
        const data = Object.fromEntries(Object.entries(params).map(([key, value]) => [key.slice(2), value]));
        Object.assign(data, {id: old?.id ?? `${kind}-${++sequence}`, revision: (old?.revision ?? 0) + 1});
        if (old) Object.assign(old, data);
        else list.push(data);
        return {data: structuredClone(data)};
      }
    }
  };
  window.eval(shell);
  window.eval(admin);
  const by = id => window.document.getElementById(`commerce-catalog-${id}`);
  const button = action => window.document.querySelector(`button[aria-label="${action}"]`);
  return {
    window, by, button, calls, records,
    create(kind) {window.document.querySelector(`[data-commerce-create="${kind}"]`).click();},
    submit() {by('editor').dispatchEvent(new window.Event('submit', {cancelable: true}));},
    signOut() {
      authorized = false;
      window.document.dispatchEvent(new window.Event('ra:staff-access-reset'));
    }
  };
}

test('founder and staff admin forms create, edit and deactivate catalog plans and items with cents and revisions', async t => {
  for (const [role, kind] of [['owner', 'plan'], ['admin', 'item']]) {
    const app = harness(t, {role});
    await settle();
    assert.equal(app.by('panel').hidden, false);
    app.create(kind);
    const title = `Hosted fixture ${kind}`;
    app.by('title').value = ` ${title} `;
    app.by('description').value = 'Synthetic catalog description';
    app.by('price').value = '42.35';
    assert.equal(app.window.document.getElementById(app.by('currency').getAttribute('aria-labelledby')).textContent, 'Currency');
    app.by('currency').value = 'USD';
    if (kind === 'plan') {
      assert.equal(app.window.document.getElementById(app.by('billing').getAttribute('aria-labelledby')).textContent, 'Billing type');
      app.by('billing').value = 'prepaid';
      app.by('term').value = '4';
    }
    app.submit();
    await settle();
    const created = app.calls.at(-1).params;
    assert.equal(created.p_amount_cents, 4235);
    assert.equal(created.p_id, null);
    assert.equal(created.p_title, title);
    assert.equal(created.p_currency, 'USD');
    assert.equal(created.p_billing_type, kind === 'plan' ? 'prepaid' : undefined);
    assert.equal(created.p_minimum_term_months, kind === 'plan' ? 4 : undefined);
    assert.match(app.by(`${kind}s`).textContent, /42\.35/);
    assert.equal(app.by('status').textContent, `Saved ${title}.`);

    app.button(`Edit ${title}`).click();
    assert.equal(app.by('price').value, '42.35');
    app.by('price').value = '50.09';
    app.submit();
    await settle();
    assert.equal(app.calls.at(-1).params.p_revision, 1);
    assert.match(app.by(`${kind}s`).textContent, /50\.09/);

    app.button(`Deactivate ${title}`).click();
    await settle();
    assert.equal(app.calls.at(-1).params.p_revision, 2);
    assert.equal(app.calls.at(-1).params.p_active, false);
    assert.match(app.by(`${kind}s`).textContent, /Inactive/);
    assert.equal(app.by('status').textContent, `Deactivated ${title}.`);
  }
});

test('unauthorized roles and builds without the preview feature cannot open catalog controls', async t => {
  for (const options of [
    {role: 'coach'}, {role: 'financial'}, {role: 'support'}, {role: 'advocate'}, {role: 'member'}, {enabled: false}
  ]) {
    const app = harness(t, options);
    await settle();
    assert.equal(app.by('panel').hidden, true);
    assert.equal(app.window.document.body.dataset.raWorkspace, 'dashboard');
    assert.equal(app.calls.length, 0);
  }
});

test('catalog clears private render state on sign-out and drops a delayed response', async t => {
  let finish;
  const app = harness(t, {beforeRpc: () => new Promise(resolve => {finish = resolve;})});
  app.signOut();
  finish({data: {plans: [{id: 'private', title: 'Prior account record'}], items: []}});
  await settle();
  assert.equal(app.by('panel').hidden, true);
  assert.equal(app.by('plans').textContent, '');
  assert.equal(app.by('editor').hidden, true);
});

test('a conflicting write reloads the latest catalog values without resubmitting', async t => {
  const app = harness(t, {
    beforeRpc(name, params, records) {
      if (name === 'save_selfserve_catalog_item' && params.p_revision === 1) {
        Object.assign(records.items[0], {amount_cents: 2500, revision: 2});
        return {error: {code: '40001'}};
      }
    }
  });
  await settle();
  app.create('item');
  app.by('title').value = 'Fixture item';
  app.by('description').value = 'Synthetic catalog description';
  app.by('price').value = '12.00';
  app.submit();
  await settle();
  app.button('Edit Fixture item').click();
  app.by('price').value = '40.00';
  app.submit();
  await settle();

  assert.equal(app.calls.at(-1).name, 'selfserve_catalog_admin');
  assert.equal(app.calls.filter(call => call.name === 'save_selfserve_catalog_item').length, 2);
  assert.match(app.by('items').textContent, /25\.00/);
  assert.match(app.by('status').textContent, /Review the latest values/);
});

test('a lost create response reloads the catalog before another create can be attempted', async t => {
  const app = harness(t, {
    beforeRpc(name, params, records) {
      if (name !== 'save_selfserve_catalog_item') return;
      records.items.push({id: 'committed', title: params.p_title, description: params.p_description,
        amount_cents: params.p_amount_cents, currency: params.p_currency, revision: 1, active: true});
      return {error: {message: 'Connection interrupted'}};
    }
  });
  await settle();
  app.create('item');
  app.by('title').value = 'Committed item';
  app.by('description').value = 'Synthetic catalog description';
  app.by('price').value = '12.00';
  app.submit();
  await settle();

  assert.equal(app.calls.at(-1).name, 'selfserve_catalog_admin');
  assert.equal(app.calls.filter(call => call.name === 'save_selfserve_catalog_item').length, 1);
  assert.match(app.by('items').textContent, /Committed item/);
  assert.match(app.by('status').textContent, /save result is unconfirmed/);
});
