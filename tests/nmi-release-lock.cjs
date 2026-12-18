'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {test} = require('node:test');
const {JSDOM} = require('jsdom');
const release = require('../config/release-338-public-files.json');

const root = path.resolve(__dirname, '..');
const built = process.env.RVA_PAYMENT_BROWSER_ROOT;
const site = built ? path.resolve(built) : root;
const read = file => fs.readFileSync(path.join(site, file), 'utf8');
const forbidden = /stripe|pay[ ._-]?pal|authoriz(?:e|ation)[. _\\-]*net|auth[.]?net|net\.authorize|x-anet|_anet_|client-billing-(?:provider|customer-id|subscription-id)|override-payment-provider|providerPost|staff_create_payment_request\b|payment-update-card|webinar-start|<select\b[^>]*(?:payment[-_]?(?:provider|gateway)|billing[-_]?provider)/i;

function scan(base, files) {
  const hits = [];
  for (const file of files) {
    if (!/\.(?:html?|[cm]?[jt]s|css|json|webmanifest|toml)$/i.test(file)) continue;
    if (forbidden.test(fs.readFileSync(path.join(base, file), 'utf8'))) hits.push(file);
  }
  assert.deepEqual(hits, []);
}

test('reviewed static assets and executable payment code exclude other gateways and selection controls', () => {
  const overlay = [...release.gift_cards.overlay, ...release.review_338, ...release.program_library, ...release.nmi_only, ...release.copy_corrections, ...release.review_342, ...release.review_343];
  scan(root, overlay);
  for (const directory of ['netlify', 'supabase/functions']) {
    const base = path.join(root, directory);
    scan(base, fs.readdirSync(base, {recursive:true}));
  }
  if (built) {
    const files = fs.readdirSync(site, {recursive:true}).filter(f => fs.statSync(path.join(site,f)).isFile());
    const locked = require('../config/release-338-inventory.json').map(([file]) => file).filter(file => file !== 'netlify.toml');
    assert.equal(files.length, new Set([...locked, ...require('../scripts/prepare-release-338.cjs').reviewedPaths()]).size);
    for (const file of overlay) assert.ok(files.includes(file),file);
    scan(site,files);
  }
  for (const file of ['portal/portal-billing.js','portal/portal-client-billing.js','portal/portal-overrides.js']) {
    assert.doesNotMatch(read(file), /\.select\(["']\*["']\)|\bp_provider\b|provider_(?:subscription|customer)_id/i);
  }
  assert.doesNotMatch(read('portal/portal-payment-requests.js'), /merchant_route|\b(?:gateway|provider)\s*:/);
});

test('invoice history and Journey offer only private checkout links on the configured RVA site', async t => {
  const origin = 'https://revitalizedacademy.com';
  const checkout = '/pay/' + 'a'.repeat(43);
  const html = read('journey/index.html');
  if (built) {
    assert.match(html, /runtime-config\.js[\s\S]*environment\.js[\s\S]*journey107\.js/);
  }
  for (const payment_url of [origin + checkout, checkout, 'https://outside.invalid' + checkout, 'javascript:alert(1)']) {
    const {window} = new JSDOM(html,{url:origin+'/journey/?token='+'b'.repeat(64),runScripts:'outside-only'});
    t.after(()=>window.close());
    if (built) window.eval(read('runtime-config.js'));
    else window.RVA_PUBLIC_CONFIG = {
      environment:'production',supabaseUrl:'https://voalfpxiyznnqfcqcymd.supabase.co',
      supabaseKey:'sb_publishable_fixture',appOrigin:origin,paymentMode:'existing',
    };
    window.eval(read('js/environment.js'));
    window.fetch = async () => ({ok:true,json:async()=>({action:{type:'enrollment',payment_url}})});
    window.eval(read('journey/journey107.js'));
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(window.document.getElementById('cj-content').classList.contains('hidden'),false);
    const expected = payment_url === checkout || payment_url === origin+checkout ? [origin+checkout] : [];
    assert.deepEqual(Array.from(window.document.querySelectorAll('#cj-action-area a'), a=>a.href),expected);
    window.eval(read('member/billing.js'));
    const container = window.document.createElement('div');
    const data = {invoices:[{hosted_invoice_url:payment_url,amount_due_cents:8900,currency:'CAD',status:'open'}],payments:[]};
    await window.RvaMemberBilling.mount(container,{rpc:async()=>({data})}).load();
    assert.ok(container.querySelector('.member-billing-invoice'));
    assert.deepEqual(Array.from(container.querySelectorAll('a'), a=>a.href),expected);
  }
});
