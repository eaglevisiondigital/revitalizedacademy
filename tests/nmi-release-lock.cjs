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
  const overlay = [...release.review_338, ...release.program_library, ...release.nmi_only, ...release.copy_corrections, ...release.review_342, ...release.review_343];
  scan(root, overlay);
  for (const directory of ['netlify', 'supabase/functions']) {
    const base = path.join(root, directory);
    scan(base, fs.readdirSync(base, {recursive:true}));
  }
  if (built) {
    const files = fs.readdirSync(site, {recursive:true}).filter(f => fs.statSync(path.join(site,f)).isFile());
    assert.equal(files.length,728);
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
    window.eval(read('js/roadmap-copy.js'));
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

test('Account current plan uses the full Foundations charge and leaves other programs alone', async t => {
  const {window} = new JSDOM('<div id="billing"></div>', {runScripts:'outside-only'});
  t.after(()=>window.close());
  window.eval(read('js/foundations-pricing.js'));
  window.eval(read('member/billing.js'));
  const root = window.document.getElementById('billing');
  const plan = {name:'Holistic Foundations · $89/month',amount_cents:26700,currency:'CAD',billing_interval:'monthly',interval_count:1};
  const account = window.RvaMemberBilling.mount(root,{rpc:async name=>{
    if(name==='my_enrollment_balance')return {data:null};
    assert.equal(name,'get_my_member_billing');
    return {data:{plan,payments:[],invoices:[]}};
  }});
  await account.load();
  assert.equal(root.querySelector('.member-billing-plan-price').textContent,'CAD 267.00 for 3 months paid up front');
  assert.doesNotMatch(root.textContent,/89|\/month|per month/);
  Object.assign(plan,{amount_cents:9900,commitment_months:1});
  await account.load();
  assert.match(root.textContent,/99\.00\/month · 3-month minimum advertised.*saved minimum is 1 month/);
  Object.assign(plan,{name:'Another plan',amount_cents:26700});
  await account.load();
  assert.match(root.textContent,/267\.00 per month/);
  assert.doesNotMatch(root.textContent,/Holistic Foundations/);
});

test('Account uses the enrollment ledger for Square and signing payments even when legacy history is unavailable',async t=>{
  const {window}=new JSDOM('<div id="billing"></div>',{runScripts:'outside-only'});
  t.after(()=>window.close());
  window.eval(read('member/billing.js'));
  const root=window.document.getElementById('billing');
  let history={data:{payments:[],invoices:[]}};
  let error=null;
  let data={currency:'USD',credited_cents:1000000,balance_cents:2000000,square_cents:1000000,staff_managed:true,
    schedule:[{due_on:'2027-03-15',amount_cents:2000000}]};
  const account=window.RvaMemberBilling.mount(root,{rpc:async name=>name==='get_my_member_billing'?history:{data,error}});
  await account.load();
  assert.match(root.textContent,/Paid via Square · USD\s*10,000\.00/);
  assert.match(root.textContent,/USD\s*20,000\.00 remaining/);
  assert.match(root.textContent,/2027-03-15/);
  assert.doesNotMatch(root.textContent,/No payments have been recorded/);
  history={error:{message:'TEST billing history unavailable'}};
  data={...data,square_cents:0,staff_managed:false};
  await account.load();
  assert.doesNotMatch(root.textContent,/Square|older invoice/);
  assert.match(root.textContent,/USD\s*10,000\.00 credited/);
  assert.match(root.textContent,/Try again/);
  history={data:{payments:[],invoices:[]}};
  data=null;
  await account.load();
  assert.doesNotMatch(root.textContent,/credited|Square|remaining/);
  assert.match(root.textContent,/No payments have been recorded/);
  error={message:'TEST unavailable'};
  await account.load();
  assert.match(root.textContent,/Enrollment balance unavailable/);
  assert.doesNotMatch(root.textContent,/No payments have been recorded/);
});

test('Account reset discards a late balance response',async t=>{
  const {window}=new JSDOM('<div id="billing"></div>',{runScripts:'outside-only'});
  t.after(()=>window.close());
  window.eval(read('member/billing.js'));
  const root=window.document.getElementById('billing');
  let resolve;
  const account=window.RvaMemberBilling.mount(root,{rpc:async name=>name==='get_my_member_billing'?
    {data:{payments:[]}}:new Promise(done=>{resolve=done;})});
  const loading=account.load();
  account.reset();
  resolve({data:{currency:'USD',credited_cents:1000000,balance_cents:2000000,square_cents:1000000}});
  await loading;
  assert.equal(root.textContent,'');
});
