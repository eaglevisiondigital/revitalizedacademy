// Run only against the isolated billing build. All routes are local test doubles.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {test} = require('node:test');
const {chromium} = require(process.env.RVA_PLAYWRIGHT_PATH || 'playwright');

const root = path.resolve(process.env.RVA_PAYMENT_BROWSER_ROOT || 'dist');
const origin = 'https://billing.example.invalid';
const assets = new Set(['/pay/subscription/index.html', '/pay/subscription/checkout.js', '/pay/nmi-card.js', '/pay/payment.css']);
const plan = {
  billing_plan_name: 'Monthly Coaching Membership', amount_cents: 9900, currency: 'CAD',
  interval_count: 1, status: 'pending', can_pay: true,
};

test('TEST checkout keeps the mode visible at submit and consumes a single callback per consent', async t => {
  const browser = await chromium.launch({headless: true,
    ...(process.env.RVA_CHROMIUM_EXECUTABLE && {executablePath: process.env.RVA_CHROMIUM_EXECUTABLE})});
  t.after(() => browser.close());
  for (const width of [1440, 768, 390]) {
    const page = await browser.newPage({viewport: {width, height: 844}, serviceWorkers: 'block'});
    const requests = [], errors = [];
    page.setDefaultTimeout(5000);
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.href === 'https://sandbox.nmi.com/token/Collect.js') {
        return route.fulfill({contentType: 'application/javascript', body: `
          window.starts = 0;
          window.CollectJS = {
            configure(config) {
              this.complete = config.callback;
              config.fieldsAvailableCallback();
            },
            startPaymentRequest() {
              window.starts++;
              this.complete({token: 'synthetic-first'});
              this.complete({token: 'synthetic-duplicate'});
            }
          };
        `});
      }
      if (url.origin !== origin) return route.abort();
      if (assets.has(url.pathname)) return route.fulfill({path: path.join(root, url.pathname)});
      if (url.pathname === '/runtime-config.js') {
        return route.fulfill({contentType: 'application/javascript',
          body: 'window.RVA_PUBLIC_CONFIG={paymentMode:"synthetic",managedBillingOnly:true};'});
      }
      if (url.pathname === '/js/environment.js') {
        return route.fulfill({contentType: 'application/javascript', body: 'window.RVA_ENV=window.RVA_PUBLIC_CONFIG;'});
      }
      if (!url.pathname.startsWith('/api/billing-subscriptions/')) return route.abort();
      const action = url.pathname.split('/').pop();
      const body = route.request().postDataJSON();
      requests.push({action, body});
      if (action === 'summary') return route.fulfill({json: plan});
      if (action === 'checkout') return route.fulfill({json: {mode: 'sandbox', gateway: 'nmi', tokenizationKey: 'test-only'}});
      if (action === 'complete') return route.fulfill({json: {...plan, failure_category: 'payment_declined'}});
      return route.abort();
    });
    await page.goto(origin + '/pay/subscription/index.html#' + 'm'.repeat(43));
    const start = page.getByRole('button', {name: /^TEST .*Continue/});
    await page.getByText('Monthly Coaching Membership').waitFor();
    assert.equal(new URL(page.url()).hash, '');
    assert.equal(await start.isEnabled(), false);
    const consent = page.getByRole('checkbox');
    await consent.check();
    await start.click();
    const pay = page.getByRole('button', {name: /^TEST .*Pay .*99\.00 CAD/});
    await pay.scrollIntoViewIfNeeded();
    assert(await pay.isEnabled());
    const box = await pay.boundingBox();
    assert(box && box.x >= 0 && box.x + box.width <= width && box.y >= 0 && box.y + box.height <= 844);
    await pay.click();
    await page.getByText(/payment was declined.*another card/i).waitFor();
    assert.equal(await page.evaluate(() => window.starts), 1);
    assert.deepEqual(requests.map(r => r.action), ['summary', 'checkout', 'complete']);
    assert.deepEqual(requests[2].body, {
      token: 'm'.repeat(43), payment_token: 'synthetic-first', recurring_consent: true,
      consent_cents: 9900, consent_interval_months: 1,
    });
    assert.equal(await consent.isChecked(), false);
    assert.equal(await start.isEnabled(), false);
    assert.equal(await pay.count(), 0);
    assert.deepEqual(errors, []);
    await page.close();
  }
});
