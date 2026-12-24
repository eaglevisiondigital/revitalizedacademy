import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {JSDOM} from 'jsdom';
import scope from '../config/gift-card-preview.json' with {type: 'json'};
import {newGiftCode} from '../netlify/functions/_shared/gift-common.mjs';
import {isTestBillingMail} from '../netlify/functions/_shared/gift-billing-mail.mjs';
import {sendGiftMail} from '../netlify/functions/_shared/gift-mail.mjs';

const origin = 'https://deploy-preview-' + scope.review + '--' + scope.host;
const buyer = 'buyer@example.invalid';
const recipient = 'recipient@example.invalid';
const logo = 'https://revitalizedacademy.com/assets/images/revitalized-logo-dark-approved-v69.png';

function fixture() {
  const config = {
    CONTEXT: 'deploy-preview', RVA_PAYMENT_GATEWAY: 'nmi', RVA_PAYMENTS_MODE: 'sandbox',
    RVA_PAYMENTS_ENABLED: 'true', SITE_ID: scope.siteId, DEPLOY_PRIME_URL: origin,
    RVA_PAYMENTS_ORIGIN: origin, RVA_PAYMENTS_PREVIEW_ORIGIN: origin,
    RVA_PAYMENTS_SUPABASE_URL: 'https://' + scope.projectRef + '.supabase.co',
    RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY: 'fixture', RVA_PAYMENTS_SANDBOX_RECIPIENTS: buyer + ',' + recipient,
    REVITALIZED_EMAIL_FROM: 'billing@example.invalid', RESEND_API_KEY: 'fixture',
  };
  const {code, code_last4} = newGiftCode();
  const card = {
    id: randomUUID(), code_last4, status: 'active', currency: 'CAD', initial_amount_cents: 26700, balance_cents: 10000,
    purchaser_email: buyer, purchaser_name: 'Buyer & "Team"', recipient_email: recipient,
    recipient_name: '<img src=x onerror=alert(1)>', recipient_message: "Enjoy <a href='x'>today</a>!\r\n& tomorrow.",
    note: 'internal-only', code_hash: 'private-hash', processor_id: 'provider-only',
  };
  const mails = [];
  const state = {card, code, config, mails, response: () => Response.json({id: 'mock-delivery'})};
  const fetcher = async (url, options) => {
    const message = JSON.parse(options.body);
    mails.push({url, method: options.method, redirect: options.redirect, key: options.headers['Idempotency-Key'], message});
    return state.response(message.to[0]);
  };
  state.run = (overrides = {}) => sendGiftMail({
    card, code, receipt: true, env: {get: key => config[key]}, fetcher, ...overrides,
  });
  return state;
}

test('both envelopes require branded TEST HTML, with the private code only inside recipient copy', async () => {
  const {card, code, mails, run} = fixture();
  const result = await run();
  assert.deepEqual(result, {delivered: true, receipted: true});
  assert.equal(mails.length, 2);
  assert.doesNotMatch(JSON.stringify(mails), /internal-only|private-hash|provider-only/);
  for (const {url, method, redirect, key, message} of mails) {
    assert.equal(url, 'https://api.resend.com/emails');
    assert.equal(method, 'POST');
    assert.equal(redirect, 'error');
    assert.deepEqual(Object.keys(message).sort(), ['from','html','subject','text','to']);
    assert.equal(message.to.length, 1);
    assert.equal(message.text, '');
    assert.ok(isTestBillingMail(message));
    for (const invalid of [{html: ''}, {text: 'fallback'}, {subject: 'Gift'}, {html: message.html.replace(logo, '')}]) {
      assert.equal(isTestBillingMail({...message, ...invalid}), false);
    }
    const {document} = new JSDOM(message.html).window;
    assert.equal(document.querySelectorAll('img').length, 1);
    assert.equal(document.querySelector('img').src, logo);
    assert.equal(document.querySelector('img').alt, 'ReVitalized Academy');
    assert.match(message.html, /#154734/);
    assert.match(message.html, /#B18845/);
    assert.match(message.html, /#FCF5EE/);
    assert.ok(!key.includes(code) && !message.subject.includes(code));
    assert.ok(!document.querySelector('script, [onerror], [onclick], form'));
    assert.equal(document.querySelectorAll('h1').length, 1);
    if (message.to[0] === recipient) {
      assert.match(key, /^rva-gift-delivery-[a-f0-9]{64}$/);
      assert.equal(document.querySelector('h1').textContent, 'Virtual gift card');
      assert.equal(document.querySelectorAll('a').length, 1);
      assert.equal(document.querySelector('a').href, origin + '/gift-card-balance.html');
      assert.equal(message.html.split(code).length, 2);
      assert.ok(document.body.textContent.includes(code));
      assert.ok(document.body.textContent.includes(card.recipient_name));
      assert.ok(document.body.textContent.includes(card.purchaser_name));
      assert.match(message.html, /&lt;a href=&#39;x&#39;&gt;today&lt;\/a&gt;!<br>&amp; tomorrow\./);
      assert.match(message.html, /CA\$100\.00/);
      assert.match(message.html, /267\.00 CAD/);
      assert.ok(!message.html.includes(buyer));
    } else {
      assert.deepEqual(message.to, [buyer]);
      assert.equal(key, 'rva-gift-receipt-' + card.id);
      assert.equal(document.querySelector('h1').textContent, 'Gift card receipt');
      assert.match(message.html, /CA\$267\.00/);
      assert.ok(message.html.includes(card.id));
      assert.ok(!JSON.stringify(message).includes(code));
      assert.equal(document.querySelectorAll('a').length, 0);
      assert.doesNotMatch(message.html, /today|onerror|Buyer|CA\$100|recipient@example/);
    }
  }
  assert.deepEqual(mails.map(m => m.message.to[0]).sort(), [buyer, recipient]);
});

test('receipt excludes even a pasted code and has no recipient fields or delivery link', async () => {
  const {card, code, mails, run} = fixture();
  card.purchaser_name = card.recipient_name = card.recipient_message = code;
  const result = await run({deliveryDone: true});
  assert.deepEqual(result, {delivered: true, receipted: true});
  assert.equal(mails.length, 1);
  assert.deepEqual(mails[0].message.to, [buyer]);
  assert.ok(!JSON.stringify(mails).includes(code));
});

test('partial delivery retries only the missing half, with the same idempotency key', async () => {
  for (const failed of [recipient, buyer]) {
    const app = fixture();
    app.response = email => email === failed ? Response.json({}, {status: 503}) : Response.json({id: 'accepted'});
    const first = await app.run();
    assert.deepEqual(first, {delivered: failed !== recipient, receipted: failed !== buyer});
    app.response = () => Response.json({id: 'accepted'});
    const second = await app.run({deliveryDone: first.delivered, receiptDone: first.receipted});
    assert.deepEqual(second, {delivered: true, receipted: true});
    assert.equal(app.mails.length, 3);
    assert.deepEqual(app.mails[2], app.mails.find(m => m.message.to[0] === failed));
    await app.run({deliveryDone: true, receiptDone: true});
    assert.equal(app.mails.length, 3);
  }
});

test('invalid gift credentials, inactive cards and unsafe origins never reach recipient mail', async () => {
  for (const changes of [{code: 'invalid'}, {code: ''}, {code: null}, {status: 'voided'},
    {code_last4: '0000'}, {balance_cents: 0}, {balance_cents: 27000}, {currency: 'GBP'}]) {
    const {card, run, mails} = fixture();
    const result = await run({receipt: false, ...('code' in changes ? changes : {card: {...card, ...changes}})});
    assert.deepEqual(result, {delivered: false, receipted: false});
    assert.equal(mails.length, 0);
  }
  for (const changes of [{CONTEXT: 'production'}, {RVA_PAYMENTS_MODE: 'live'}, {RVA_PAYMENT_GATEWAY: 'other'},
    {RVA_PAYMENTS_ENABLED: 'false'}, {RVA_PAYMENTS_SANDBOX_RECIPIENTS: '*'},
    {DEPLOY_PRIME_URL: origin + '/?code'}, {RVA_PAYMENTS_PREVIEW_ORIGIN: 'https://example.invalid'},
    {RESEND_API_KEY: ''}]) {
    const app = fixture();
    Object.assign(app.config, changes);
    assert.deepEqual(await app.run(), {delivered: false, receipted: false});
    assert.equal(app.mails.length, 0);
  }
});

test('allowlist checks each address separately and rejects arrays or extra recipients', async () => {
  for (const value of ['unapproved@example.invalid', [recipient], buyer + ',' + recipient]) {
    const {card, run, mails} = fixture();
    card.recipient_email = value;
    assert.deepEqual(await run(), {delivered: false, receipted: true});
    assert.equal(mails.length, 1);
    assert.deepEqual(mails[0].message.to, [buyer]);
  }
});

test('unacknowledged replies remain retryable without sending a plain-text fallback', async () => {
  for (const response of [() => Response.json({}), () => Response.json({id: ' '}),
    () => new Response('invalid-json'), () => {throw Error('unreachable');}]) {
    const app = fixture();
    app.response = response;
    assert.deepEqual(await app.run(), {delivered: false, receipted: false});
    assert.equal(app.mails.length, 2);
    assert.ok(app.mails.every(m => isTestBillingMail(m.message)));
  }
});

test('one TEST inbox gets independently keyed buyer and recipient messages without exposing the code to the buyer copy', async () => {
  const {card, config, mails, code, run} = fixture();
  config.RVA_PAYMENTS_SANDBOX_RECIPIENTS = buyer;
  card.recipient_email = buyer;
  const result = await run();
  assert.deepEqual(result, {delivered: true, receipted: true});
  await run({deliveryDone: result.delivered, receiptDone: result.receipted});
  assert.equal(mails.length, 2);
  assert.equal(new Set(mails.map(mail => mail.key)).size, 2);
  const delivery = mails.find(mail => mail.key.startsWith('rva-gift-delivery-'));
  const receipt = mails.find(mail => mail.key.startsWith('rva-gift-receipt-'));
  for (const {message} of [delivery, receipt]) {
    assert.deepEqual(message.to, [buyer]);
    assert.ok(isTestBillingMail(message));
  }
  assert.ok(delivery.message.html.includes(code));
  assert.ok(!JSON.stringify(receipt).includes(code));
});
