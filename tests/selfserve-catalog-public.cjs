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

test('managed enrollment submits structured plan intent to isolated intake and keeps the form on a stale offer', async t => {
  const window = page(t, 'enroll.html', `?plan=${plan.plan_code}&currency=CAD`);
  window.RVA_ENV.appOrigin = window.location.origin;
  window.RVA_ENV.edgeBaseUrl = 'https://preview-db.example/functions/v1';
  await load(window, [plan], []);
  const document = window.document;
  const requests = [];
  window.fetch = async (url, options) => {
    requests.push({url, method: options.method, body: JSON.parse(options.body)});
    return {ok: false, status: 409};
  };
  window.eval(fs.readFileSync('js/revitalized-data.js', 'utf8'));
  const form = document.querySelector('#enrollment-step-one');
  form.elements.namedItem('email').value = 'applicant@example.invalid';
  form.elements.namedItem('application_contact_consent').checked = true;
  const event = new window.SubmitEvent('submit', { bubbles: true, cancelable: true });
  form.dispatchEvent(event);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(event.defaultPrevented, true);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, 'https://preview-db.example/functions/v1/catalog-enrollment-intake');
  assert.equal(requests[0].method, 'POST');
  assert.equal(requests[0].body.contact_consent, true);
  assert.equal(requests[0].body.answers.program_interest, plan.title);
  assert.equal(requests[0].body.answers.selected_plan_code, plan.plan_code);
  assert.equal(requests[0].body.answers.selected_plan_currency, 'CAD');
  assert.match(document.getElementById('form-status').textContent, /This plan changed/);
  assert.equal(document.getElementById('enrollment-submit').disabled, false);
});

test('staff enrollment selects the exact current request and prompts staff if the requested revision is gone', async t => {
  const window = page(t, 'portal/index.html');
  const document = window.document;
  const options = {
    plans: [{...plan, display_name: plan.title, billing_cadence: 'monthly', minimum_commitment_months: 3}]
  };
  window.RA_PORTAL = {
    currentStaffRole: () => 'owner', currentUserId: () => 'owner-a', hasPermission: () => true,
    authClient: {
      auth: {onAuthStateChange() {}},
      async rpc(name) {
        const results = {
          production_client_enrollment_state: {enrollment_created: false},
          production_client_plan_options: options,
          production_client_catalog_preference: {selected_plan_code: plan.plan_code, selected_plan_currency: 'CAD'}
        };
        assert.ok(Object.hasOwn(results, name));
        return {data: results[name]};
      }
    }
  };
  window.eval(fs.readFileSync('portal/portal-client-lifecycle.js', 'utf8'));
  const open = () => document.dispatchEvent(new window.CustomEvent('ra:contact-opened', {detail: {contact: {id: 'contact-a'}}}));
  open();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(document.getElementById('lifecycle-plan').value, plan.plan_code);

  options.plans = [{...options.plans[0], plan_code: 'revised_plan_a'}];
  open();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(document.getElementById('lifecycle-plan').value, '');
  assert.match(document.getElementById('lifecycle-plan-detail').textContent, /requested plan has changed/);
});
