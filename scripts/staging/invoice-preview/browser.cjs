'use strict';

const {isDeepStrictEqual: equal} = require('node:util');
const create = '/api/payments/staff-invoice-create';
const list = '/api/payments/staff-invoice-list';
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const tiers = [
  ['holistic_foundations_monthly_99', 9900, 1, '99.00/month · 3-month minimum'],
  ['holistic_foundations_3_month', 26700, 3, '267.00 for 3 months paid up front'],
  ['holistic_foundations_6_month', 47400, 6, '474.00 for 6 months'],
  ['holistic_foundations_annual', 82800, 12, '828.00 for 12 months'],
];
const check = ok => { if (!ok) throw Error('Unexpected invoice evidence'); };
const normalize = text => text.replace(/\s+/gu,' ').trim();

// The browser observes the normal login, drawer and invoice flow. There are no
// route overrides, injected sessions, button retries or direct API requests.
async function exercise({browser, origin, email, password, contacts, commit, deploy, emit}) {
  check(/^[a-f0-9]{40}$/.test(commit) && /^[a-f0-9]{24}$/.test(deploy));
  check(origin === 'https://' + deploy + '--revitalizedacademy.netlify.app' ||
    origin === 'https://deploy-preview-455--revitalizedacademy.netlify.app');
  check(contacts.length === 4 && new Set(contacts.map(c=>c.id)).size === 4 &&
    new Set(contacts.map(c=>c.activation_id)).size === 4);
  contacts.forEach((c,k) => check(uuid.test(c.id) && uuid.test(c.activation_id) &&
    equal([c.plan_code,c.amount_cents,c.months],tiers[k].slice(0,3))));
  const context = await browser.newContext({locale:'en-CA', viewport:{width:1440,height:1000},
    serviceWorkers:'block', reducedMotion:'reduce'});
  let k = 0, stage = 'start', unsafe = false, signedIn = false, failed;
  const results = [];
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    const el = selector => page.locator(selector);
    const submissions = [], traffic = [];
    page.on('response', r=>{
      const u=new URL(r.url());
      if(u.origin===origin&&u.pathname.startsWith('/api/')){
        const target=u.pathname.replace('/api/455/auth/v1/token','/staff-login');
        if(/^\/[\w/-]+$/.test(target))traffic.push([target,r.status(),r.headers()['x-nf-request-id'],r.headers()['x-test-request']]);
        if(traffic.length>17)traffic.shift();
      }
    });
    // Permissions can refresh independently of the drawer. A pre-submit
    // list arriving late must never be mistaken for the post-create read.
    const listGeneration = new WeakMap();
    let issued = 0;
    context.on('request', req => {
      const url = new URL(req.url());
      if (url.origin !== origin || (url.pathname.startsWith('/api/') &&
          !url.pathname.startsWith('/api/455/') && ![create,list].includes(url.pathname))) unsafe = true;
      if (url.pathname === create) submissions.push(req);
      if (url.pathname === list) listGeneration.set(req,issued);
    });
    page.on('response', res => {
      if (res.url() === origin + create && res.status() === 200) issued++;
    });
    page.on('websocket', () => { unsafe = true; });
    const mark = async name => {
      stage = name;
      check(!unsafe);
      await emit({kind:'stage',k,stage});
    };
    const response = (path, generation) => page.waitForResponse(res => {
      const url = new URL(res.url());
      return url.origin === origin && url.pathname === path && res.request().method() === 'POST' &&
        (generation === undefined || listGeneration.get(res.request()) === generation);
    });
    const requestId = async res => {
      check(!unsafe && res.status() === 200);
      const id = await res.headerValue('x-nf-request-id');
      check(/^[A-Z0-9]{26}$/.test(id));
      return id;
    };
    const capture = async (label, locator) => {
      const bytes = await locator.screenshot({type:'png',animations:'disabled'});
      await emit({kind:'screenshot',label:label+'-'+k,png:bytes.toString('base64')});
    };
    const inspect = async (c, res, expectedId) => {
      const id = await requestId(res);
      check(equal(res.request().postDataJSON(), {contact_id:c.id}));
      const rows = await res.json();
      check(Array.isArray(rows) && rows.length <= 1);
      if (!rows.length) {
        check(!expectedId);
        await el('#invoices-status').filter({hasText:/^No invoices yet\.$/}).waitFor();
        return {id};
      }
      const row = rows[0];
      check(uuid.test(row.id) && (!expectedId || row.id === expectedId) && row.activation_id === c.activation_id &&
        row.merchant_route === 'CA_NMI' && row.provider_mode === 'sandbox' && row.status === 'draft' &&
        row.currency === 'CAD' && row.total_cents === c.amount_cents && row.paid_at === null &&
        row.sent_at === null && !row.attempt_id && !row.attempts && !row.attempt_count &&
        !row.reversal_status && !row.ledger_paid_cents && !row.reconciled_at);
      const card = el('#invoices-list article.payment-request-summary');
      await card.waitFor();
      const visible = normalize(await card.locator('p').first().innerText());
      check(visible === 'CAD ' + (c.amount_cents/100).toFixed(2) + ' · Draft');
      return {id,invoice:row.id,visible};
    };
    const open = async (c, first, expectedId) => {
      const url = origin+'/portal/?contact='+c.id;
      const navigate = async () => {
        const res = await page.goto(url,{waitUntil:'domcontentloaded'});
        check(res?.status() === 200 && !unsafe && new URL(page.url()).origin === origin);
      };
      if (first) {
        await navigate();
        const account = el('#login-email');
        await account.waitFor();
        check(!await account.isEditable() && await account.inputValue() === email);
        await el('#login-password').fill(password);
        check(!unsafe && new URL(page.url()).origin === origin);
      }
      const [listed] = await Promise.all([response(list), (async () => {
        if (!first) return navigate();
        const [login] = await Promise.all([response('/api/455/auth/v1/token'),el('#login-form [type=submit]').click()]);
        check(login.ok() && new URL(login.url()).searchParams.get('grant_type') === 'password');
        signedIn = true;
      })()]);
      await el('#portal-view:not(.hidden)').waitFor();
      await el('#portal-status.success').waitFor({state:'attached'});
      await el('#contact-content:not(.hidden) #invoices-section:not(.hidden)').waitFor();
      check(['Admin','Administrator'].includes((await el('#staff-role').textContent()).trim()));
      return inspect(c,listed,expectedId);
    };
    const dialog = el('dialog[data-enrollment]');
    try {
      for (const c of contacts) {
        await mark(k===0?'login':'contact');
        const count = submissions.length;
        const before = await open(c,k===0);
        await mark('terms');
        await el('#invoice-enrollment-create').click();
        const submit = dialog.locator('button[type=submit]:enabled');
        await submit.waitFor();
        const terms = normalize(await dialog.locator('[data-terms]').innerText());
        check(terms === 'Holistic Foundations · CAD ' + tiers[k][3]);
        await capture('dialog',dialog);
        let createRequest = null, invoice = before.invoice, afterRequest = null;
        if (invoice) {
          await dialog.locator('[data-close]').click();
        } else {
          await mark('submit');
          check(submissions.length === count);
          const [created,listed] = await Promise.all([response(create),response(list,count+1),submit.click()]);
          createRequest = await requestId(created);
          const body = created.request().postDataJSON();
          check(uuid.test(body.nonce) && equal(body,{contact_id:c.id,activation_id:c.activation_id,
            plan_code:c.plan_code,nonce:body.nonce}));
          const draft = await created.json();
          check(draft.id === body.nonce && draft.currency === 'CAD' &&
            draft.status === 'draft' && draft.total_cents === c.amount_cents);
          invoice = draft.id;
          afterRequest = (await inspect(c,listed,invoice)).id;
        }
        await mark('reload');
        const fresh = await open(c,false,invoice);
        check(!unsafe && fresh.id !== before.id && submissions.length === count + (before.invoice ? 0 : 1));
        const title = normalize(await el('#invoices-list strong').innerText());
        check(title === 'Sandbox · TEST 455 '+['monthly','three','six','annual'][k] && !title.includes('@'));
        await capture('list',el('#invoices-section'));
        const result = {kind:'result',k,commit,deploy,plan_code:c.plan_code,amount_cents:c.amount_cents,
          months:c.months,terms,visible:fresh.visible,existing:Boolean(before.invoice),invoice_id:invoice,
          initialListRequest:before.id,createRequest,afterRequest,listRequest:fresh.id};
        await emit(result);
        results.push(result);
        k++;
      }
    } catch {
      failed = stage;
      await emit({kind:'stage',stage:'failure-'+stage,k,traffic:traffic.slice(-11)}).catch(()=>{});
    }
    if (signedIn) {
      stage = 'logout';
      if (await dialog.isVisible()) await dialog.locator('[data-close]').click();
      if (await el('#contact-close').isVisible()) await el('#contact-close').click();
      const [logout] = await Promise.all([response('/api/455/auth/v1/logout'), el('#logout-button').click()]);
      check(logout.ok());
      await el('#login-card:not(.hidden)').waitFor();
      check(!unsafe);
      await emit({kind:'stage',k:Math.min(3,k),stage:'signed-out'});
    }
    if (failed) throw Error('Stopped');
    return results;
  } catch {
    throw Error('Invoice browser stopped at ' + (failed || stage));
  } finally {
    await context.close();
  }
}

module.exports = {exercise};
