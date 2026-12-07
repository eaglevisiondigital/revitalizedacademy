const assert = require('node:assert/strict');
const fs = require('node:fs');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const catalogSource = fs.readFileSync('js/commerce-catalog.js', 'utf8');
const plan = {
  id: 'plan-a', plan_code: 'managed_plan_a', title: 'Flexible & <strong>Family</strong>',
  description: 'Choose your path. <script>unsafe</script>', currency: 'CAD', amount_cents: 7915,
  billing_type: 'monthly', minimum_term_months: 3
};
const item = {
  id: '99e77782-c6d4-4f7a-9580-b78fe8cca731', title: 'Workbook',
  description: 'A print-ready workbook.', currency: 'USD', amount_cents: 1234
};

function page(t, filename, search = '') {
  const dom = new JSDOM(fs.readFileSync(filename, 'utf8'), {
    url: `https://preview.example/${filename}${search}`, runScripts: 'outside-only'
  });
  t.after(() => dom.window.close());
  dom.window.RVA_ENV = {
    commerceCatalogEnabled: true, supabaseUrl: 'https://preview-db.example', supabaseKey: 'public-fixture'
  };
  return dom.window;
}

async function load(window, plans, items) {
  window.fetch = async (url, options) => {
    assert.equal(url, 'https://preview-db.example/rest/v1/rpc/selfserve_catalog');
    assert.equal(options.method, 'POST');
    assert.equal(options.cache, 'no-store');
    assert.equal(options.headers.apikey, 'public-fixture');
    return { ok: true, json: async () => ({ plans, items }) };
  };
  window.eval(catalogSource);
  await window.RVA_COMMERCE_CATALOG.load;
}

test('enrollment loads the selected catalog revision and currency and includes both in the submitted form', async t => {
  const window = page(t, 'enroll.html', `?plan=${plan.plan_code}&currency=USD`);
  const document = window.document;
  const bridge = fs.readFileSync('js/enrollment83-bridge.js', 'utf8');
  window.eval(bridge);
  await load(window, [plan, { ...plan, id: 'plan-b', currency: 'USD', amount_cents: 8899 }], []);
  window.eval(fs.readFileSync('js/enrollment88-family.js', 'utf8'));
  await Promise.resolve();

  const form = document.querySelector('form');
  const choices = document.querySelector('#commerce-enrollment-plans');
  assert.equal(choices.querySelectorAll('label').length, 2);
  assert.equal(choices.querySelector('input:checked').dataset.currency, 'USD');
  const formData = new window.FormData(form);
  assert.equal(formData.get('selected_plan_code'), plan.plan_code);
  assert.equal(formData.get('selected_plan_currency'), 'USD');
  assert.equal(formData.get('program_interest'), plan.title);
  assert.match(choices.textContent, /USD\s+88\.99 per month · 3 months minimum/);
  assert.match(choices.textContent, /Choose your path\. <script>unsafe<\/script>/);
  assert.equal(choices.querySelector('script'), null);
  assert.ok(document.querySelector('[data-plan="holistic-foundations"]').disabled);
  assert.ok(document.querySelector('[data-plan="vitality-accelerator"]'));
  assert.ok(document.querySelector('[data-ra93-currency="USD"]'));
  assert.equal(document.querySelector('#ra93-program-comparison script'), null);
});

test('the storefront displays active offers from each load and links items to their authoritative checkout', async t => {
  const first = page(t, 'plans.html');
  await load(first, [plan], [item]);
  const card = first.document.querySelector('#commerce-items article');
  assert.match(card.textContent, /Workbook.*USD\s+12\.34/);
  assert.equal(card.querySelector('a').getAttribute('href'), `/pay/?item=${item.id}`);
  assert.equal(first.document.querySelector('#commerce-membership-plans a').getAttribute('href'),
    `enroll.html?plan=${plan.plan_code}&currency=CAD`);

  const edited = page(t, 'plans.html');
  await load(edited, [], [{ ...item, amount_cents: 1450 }]);
  assert.match(edited.document.querySelector('#commerce-items').textContent, /USD\s+14\.50/);
  assert.equal(edited.document.querySelectorAll('#commerce-membership-plans article').length, 0);

  const inactive = page(t, 'plans.html');
  await load(inactive, [], []);
  assert.equal(inactive.document.querySelector('#commerce-items article'), null);
  assert.equal(inactive.document.querySelector('#commerce-items').previousElementSibling.textContent,
    'No items are available right now.');
});

test('enrollment preserves consultation choices when the preview catalog is unavailable', async t => {
  const window = page(t, 'enroll.html');
  window.fetch = async () => ({ ok: false });
  window.eval(catalogSource);
  await window.RVA_COMMERCE_CATALOG.load;
  const document = window.document;
  assert.match(document.querySelector('#commerce-enrollment-plans').previousElementSibling.textContent,
    /Membership plans could not load/);
  assert.equal(document.querySelector('#commerce-enrollment-plans input'), null);
  assert.equal(document.querySelector('[data-plan="not-sure"]').disabled, false);
});
