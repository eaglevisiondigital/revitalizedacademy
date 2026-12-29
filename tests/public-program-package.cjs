const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {JSDOM} = require('jsdom');
const read = file => readFileSync(file, 'utf8');
const config = {
  environment: 'local', appOrigin: 'http://localhost:3000',
  supabaseUrl: 'http://127.0.0.1:54321', supabaseKey: 'sb_publishable_TEST', paymentMode: 'synthetic'
};
const monthly = '$99 a month with a 3-month minimum';
const prepaid = 'Or pay $267 for the first three months up front. Longer plans cost $474 for 6 months or $828 for 12 months.';
const summary = monthly + '. ' + prepaid;

test('the public manifest contains no retired membership offer in markup, scripts or content', () => {
  const files = new Set([...require('../config/public-files.json'), ...require('../scripts/prepare-release-338.cjs').reviewedPaths()]);
  for (const file of files) {
    if (!/\.(html|js|mjs|json|css|svg)$/.test(file)) continue;
    const text=read(file).replace(/^\s*\/\/.*$/gm,'').normalize('NFKC').replace(/&(?:dollar|#0*36|#x0*24);|\\u0024|\\x24|%24/gi,'$')
      .replace(/&nbsp;/gi,' ').replace(/<[^<>\n]{1,110}>/g,'');
    assert.doesNotMatch(text,/(?:\$|\bUSD|\bCAD)\s*89\b|\b89(?:\.00)?\s*(?:per|each|a|\/)\s*(?:mo|month)\b/i,file);
  }
});

function checkPricing(doc, foundations) {
  if (foundations.id === 'holistic-foundations') {
    assert.equal(foundations.querySelector('.ra85-price').textContent, monthly);
    assert.equal(foundations.querySelector('.ra85-price + p').textContent, prepaid);
    assert.equal(foundations.querySelector('.ra85-detail').textContent, 'Billing' + summary);
    const row = doc.querySelector('#compare a[href="enroll.html?plan=holistic-foundations"]').closest('.ra85-compare-row');
    assert.equal(row.querySelector('.ra85-compare-cell:last-of-type b').textContent, summary);
  } else {
    const radio = doc.querySelector('[data-plan="holistic-foundations"]');
    assert.equal(radio.closest('label').querySelector('small').textContent, summary);
    assert.equal(foundations.querySelector('.ra93-program-price').textContent, summary);
  }
}

async function render(t, page, rows) {
  const {window} = new JSDOM(read(page), {
    url: config.appOrigin + '/' + page + '?plan=holistic-foundations', runScripts: 'outside-only'
  });
  t.after(() => window.close());
  const {document} = window;
  window.RVA_PUBLIC_CONFIG = config;
  window.CSS = {escape: code => code};
  const calls = [];
  window.fetch = async (url, options) => {
    calls.push({url, options});
    if (rows instanceof Error) throw rows;
    return {ok: true, json: async () => rows};
  };
  const scripts = [...document.scripts].map(script => script.getAttribute('src')?.split('?')[0]);
  assert.ok(scripts.includes('/runtime-config.js'));
  for (const src of scripts) {
    if (src === '/js/environment.js' || src?.startsWith('js/enrollment') || src === 'js/foundations-pricing.js' || src === 'js/program-package.js') {
      window.eval(read(src.replace(/^\//, '')));
    }
  }
  await new Promise(setImmediate);
  assert.equal(calls.length, 1);
  const {url, options} = calls[0];
  assert.equal(url, config.supabaseUrl + '/rest/v1/rpc/public_program_packages');
  assert.deepEqual({...options.headers}, {apikey: config.supabaseKey});
  assert.equal(options.credentials, 'omit');
  assert.equal(options.cache, 'no-store');
  return document;
}

for (const page of ['plans.html', 'enroll.html']) {
  const card = (doc, code) => doc.querySelector(page === 'plans.html' ? '#' + code : '[data-ra93-plan="' + code + '"]');
  test(page + ' uses published copy as plain text and preserves pricing and enrollment selection', async t => {
    const description = 'TEST <img src=x> & support';
    const inclusions = ['TEST coaching', 'TEST <b>included</b>'];
    const doc = await render(t, page, [
      {program_code: 'holistic-foundations', description, inclusions},
      {program_code: 'vitality-accelerator', description: '', inclusions: []},
      {program_code: 'total-wellness-6', description: null, inclusions: null},
      {program_code: 'vitality-accelerator-cohort', description: 'TEST private', inclusions: []}
    ]);
    const foundations = card(doc, 'holistic-foundations');
    assert.ok(foundations.textContent.includes(description));
    assert.deepEqual([...foundations.querySelectorAll('li')].map(item => item.textContent), inclusions);
    assert.equal(foundations.querySelector('img, li b'), null);
    checkPricing(doc, foundations);
    const accelerator = card(doc, 'vitality-accelerator');
    assert.equal(accelerator.querySelector('.ra85-best, .ra93-program-best, .ra85-card-section-label, ul'), null);
    assert.match(accelerator.textContent, /\$2,000/);
    assert.match(card(doc, 'total-wellness-6').textContent, /higher standard of ongoing coaching/);
    assert.match(card(doc, 'total-wellness-6').textContent, /Full ReVitalized Academy app access/);
    assert.doesNotMatch(doc.body.textContent, /TEST private/);
  });

  test(page + ' retains the published defaults when the package service is unavailable', async t => {
    const doc = await render(t, page, new Error('TEST unavailable'));
    const foundations = card(doc, 'holistic-foundations');
    checkPricing(doc, foundations);
    assert.match(foundations.textContent, /Families who want the most budget-friendly way/);
    assert.match(foundations.textContent, /ReVitalized Academy platform access/);
  });

  test(page + ' never promotes an older amount embedded in a published description or benefit', async t => {
    const doc = await render(t, page, [
      {program_code:'holistic-foundations', description:'Pay CAD 89 per month.',
        inclusions:['Shared meal plans', 'US$ 89.00/month', '89 dollars', '&#36;89/mo', '89 monthly', 'USD 89', '89% participation']},
      {program_code:'vitality-accelerator',description:'Keep unrelated TEST $ 89 value'}
    ]);
    const foundations = card(doc,'holistic-foundations');
    checkPricing(doc, foundations);
    assert.match(foundations.textContent,/Families who want the most budget-friendly way/);
    assert.deepEqual([...foundations.querySelectorAll('li')].map(node=>node.textContent),['Shared meal plans','89% participation']);
    assert.match(card(doc,'vitality-accelerator').textContent,/unrelated TEST/);
  });
}

test('a Foundations link leaves the billing tier open and each choice keeps its existing plan code', async t => {
  const doc = await render(t, 'enroll.html', []);
  const tier = doc.getElementById('holistic-billing-tier');
  const field = doc.getElementById('holistic-billing-tier-field');
  const selected = doc.getElementById('selected-plan-code');
  const choices = [
    ['holistic_foundations_monthly_99', '$99 a month'],
    ['holistic_foundations_3_month', '$267 for the first 3 months'],
    ['holistic_foundations_6_month', '$474 for 6 months'],
    ['holistic_foundations_annual', '$828 for 12 months']
  ];
  assert.deepEqual([...tier.options].map(o => [o.value, o.text]), [['', 'Choose a billing tier'], ...choices]);
  assert.ok(doc.querySelector('[data-plan="holistic-foundations"]').checked);
  assert.equal(field.hidden, false);
  assert.equal(tier.disabled, false);
  assert.equal(tier.required, true);
  assert.equal(selected.value, '');
  for (const [code] of choices) {
    tier.value = code;
    tier.dispatchEvent(new doc.defaultView.Event('change', {bubbles: true}));
    assert.equal(selected.value, code);
  }

  doc.querySelector('.ra-program-help a').click();
  doc.querySelector('[data-ra93-select="vitality-accelerator"]').click();
  assert.equal(field.hidden, true);
  assert.equal(tier.disabled, true);
  assert.equal(tier.required, false);
  assert.equal(selected.value, 'vitality-accelerator');
  doc.querySelector('.ra-program-help a').click();
  doc.querySelector('[data-ra93-select="holistic-foundations"]').click();
  assert.equal(field.hidden, false);
  assert.equal(tier.disabled, false);
  assert.equal(selected.value, 'holistic_foundations_annual');
});
