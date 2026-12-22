const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {JSDOM} = require('jsdom');
const read = file => readFileSync(file, 'utf8');
const config = {
  environment: 'local', appOrigin: 'http://localhost:3000',
  supabaseUrl: 'http://127.0.0.1:54321', supabaseKey: 'sb_publishable_TEST', paymentMode: 'synthetic'
};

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
    if (src === '/js/environment.js' || src?.startsWith('js/enrollment') || src === 'js/program-package.js') {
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

function checkEnrollmentPrices(foundations) {
  const text = foundations.textContent;
  assert.match(text, /CA\$99\s*\/\s*month/);
  assert.match(text, /CA\$267 up front for the first three months, then CA\$99\/month/);
  assert.doesNotMatch(text, /\$89\b|\$267\s*(?:\/\s*month|per month|monthly)/i);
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
    checkEnrollmentPrices(foundations);
    const accelerator = card(doc, 'vitality-accelerator');
    assert.equal(accelerator.querySelector('.ra85-best, .ra93-program-best, .ra85-card-section-label, ul'), null);
    assert.match(accelerator.textContent, /\$2,000/);
    assert.match(card(doc, 'total-wellness-6').textContent, /higher standard of ongoing coaching/);
    assert.match(card(doc, 'total-wellness-6').textContent, /Full ReVitalized Academy app access/);
    assert.doesNotMatch(doc.body.textContent, /TEST private/);
    if (page === 'enroll.html') {
      assert.equal(doc.getElementById('selected-plan-code').value, 'holistic-foundations');
      doc.querySelector('.ra-program-help a').click();
      accelerator.querySelector('[data-ra93-select]').click();
      assert.equal(doc.getElementById('selected-plan-code').value, 'vitality-accelerator');
    }
  });

  test(page + ' retains the published defaults when the package service is unavailable', async t => {
    const doc = await render(t, page, new Error('TEST unavailable'));
    const foundations = card(doc, 'holistic-foundations');
    checkEnrollmentPrices(foundations);
    assert.match(foundations.textContent, /Families who want the most budget-friendly way/);
    assert.match(foundations.textContent, /ReVitalized Academy platform access/);
  });
}
