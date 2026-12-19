'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {test} = require('node:test');
const {JSDOM} = require('jsdom');
const {reviewedPaths} = require('../scripts/prepare-release-338.cjs');
const inventory = require('../config/release-338-inventory.json');

const root = path.resolve(__dirname, '..');
const built = process.env.RVA_PAYMENT_BROWSER_ROOT;
const site = built ? path.resolve(built) : root;
const read = file => fs.readFileSync(path.join(site, file), 'utf8');
const processor = /stripe|pay[ ._-]?pal|\binterac\b|interac_|authoriz(?:e|ation)[. _\\-]*net|auth[.]?net|net\.authorize|x-anet|_anet_|squareup|square(?:[. _-]?(?:connect|payments?|checkout|account|gateway|sdk|webhook|api|token|access|app(?:lication)?[ _-]?id)|\.com)/i;
const keyPattern = /\bsq0(?:idp|atp)-|\b(?:sk|pk|rk)_(?:live|test)_[a-z\d]{12,}/i;
const forbidden = /client-billing-(?:provider|customer-id|subscription-id)|override-payment-provider|providerPost|staff_create_payment_request\b|payment-update-card|webinar-start|<select\b[^>]*(?:payment[-_]?(?:provider|gateway)|billing[-_]?provider)/i;

function scan(base, files) {
  const hits = [];
  for (const file of files) {
    if (processor.test(file)) hits.push(file);
    if (!/(?:\.(?:html?|[cm]?[jt]sx?|css|json|webmanifest|toml|ya?ml)|(?:^|\/)(?:_redirects|_headers|\.env(?:\..*)?))$/i.test(file)) continue;
    const content = fs.readFileSync(path.join(base, file), 'utf8');
    // Include options on shared pages. "Square" also occurs in image names
    // and exercise instructions, so only match standalone labels there.
    const paymentFile = /pay|billing|invoice|enroll|checkout|subscription|override|gateway/i.test(file);
    const square = paymentFile ? /\bsquare\b/i : /["'`>]\s*square\s*["'`<]|(?:via|with|use)\s+square\b/i;
    if (processor.test(content) || keyPattern.test(content) || forbidden.test(content) || square.test(content)) {
      hits.push(file);
    }
  }
  assert.deepEqual(hits, []);
}

test('reviewed static assets and executable payment code exclude other gateways and selection controls', () => {
  const overlay = reviewedPaths();
  const sources = new Set([...overlay, ...fs.readdirSync(root, {withFileTypes: true})
    .filter(file => file.isFile()).map(file => file.name)]);
  for (const directory of ['portal', 'member', 'pay', 'journey', 'js', 'netlify', 'supabase/functions', 'config']) {
    for (const file of fs.readdirSync(path.join(root, directory), {recursive:true, withFileTypes:true})) {
      if (file.isFile()) sources.add(path.relative(root, path.join(file.parentPath, file.name)));
    }
  }
  scan(root, sources);
  if (built) {
    const files = fs.readdirSync(site, {recursive:true}).filter(f => fs.statSync(path.join(site,f)).isFile());
    // The full snapshot includes Netlify's generated config. The public builder omits it.
    const expected = new Set([...inventory.map(([name]) => name), ...overlay]);
    if (!files.includes('netlify.toml')) expected.delete('netlify.toml');
    assert.deepEqual(files.sort(), [...expected].sort());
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
