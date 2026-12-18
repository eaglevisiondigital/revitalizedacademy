'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');

const root = path.resolve(process.env.RVA_PAYMENT_BROWSER_ROOT || path.join(__dirname, '..'));
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const origin = 'https://deploy-preview-321--revitalizedacademy.netlify.app';
const config = {gateway:'nmi', mode:'sandbox', tokenizationKey:'fixture', token:'A'.repeat(43)};
const tick = () => new Promise(resolve => setImmediate(resolve));

function page(t, route = 'gift-cards.html', {host = origin, enabled = true, responses = {}} = {}) {
  const {window} = new JSDOM(read(route), {url:host + '/' + route, runScripts:'outside-only'});
  t.after(() => window.close());
  const calls = [];
  const mounted = [];
  window.RVA_ENV = {giftCheckoutPreview:enabled};
  window.fetch = async (url, options) => {
    const action = url.split('/').pop();
    calls.push({url, options, body:JSON.parse(options.body)});
    const reply = responses[action];
    if (!reply || reply instanceof Error) throw new Error('offline');
    return {ok:!reply.error, json:async () => reply};
  };
  window.RVANmiCard = {mount:async (container, settings, callbacks) => {
    const entry = {container, settings, callbacks, closed:false};
    mounted.push(entry);
    return () => { entry.closed = true; };
  }};
  window.eval(read('js/gift-cards.js'));
  const el = id => window.document.getElementById(id);
  const fill = (field, value) => {
    field.value = value;
    field.dispatchEvent(new window.Event('input', {bubbles:true}));
  };
  return {window, calls, mounted, el, fill, responses};
}

function contactDetails({el, fill}) {
  const fields = el('gift').elements;
  fill(fields.purchaser_name, 'Riley');
  fill(fields.purchaser_email, 'sender@example.invalid');
  fill(fields.recipient_name, 'Jordan');
  fill(fields.recipient_email, 'recipient@example.invalid');
  fill(fields.recipient_message, '<img src=x>');
  el('consent').click();
}

test('gift card checkout, lookup and program links stay closed outside the isolated preview', t => {
  for (const options of [{host:'https://revitalizedacademy.com'}, {host:origin+'.invalid'}, {enabled:false}]) {
    assert.equal(page(t, 'gift-cards.html', options).el('gift').hidden, true);
    assert.equal(page(t, 'gift-card-balance.html', options).el('balance').hidden, true);
    assert.equal(page(t, 'plans.html', options).window.document.querySelector('a[href="/gift-cards.html"]'), null);
  }
  assert.ok(page(t, 'plans.html').window.document.querySelector('a[href="/gift-cards.html"]'));
});

test('same-figure presets, custom cents, transaction consent and limits in both currencies', t => {
  const view = page(t);
  const {el, fill, calls} = view;
  const form = el('gift');
  contactDetails(view);
  assert.equal(form.elements.currency.value, 'CAD');
  assert.deepEqual(Array.from(form.elements.amount, item => item.value), ['25','50','100','267','custom']);
  for (const currency of form.elements.currency) {
    currency.click();
    for (const amount of form.elements.amount) {
      amount.click();
      if (amount.value !== 'custom') {
        assert.equal(el('total').textContent, '$' + amount.value + ' ' + currency.value);
        assert.equal(el('custom').disabled, true);
      } else {
        assert.equal(el('custom').disabled, false);
        for (const invalid of ['', '9.99','1000.01','2e2','80.125']) {
          fill(el('custom'), invalid);
          assert.equal(el('custom').validity.valid, false);
        }
        for (const valid of ['10', '1000', '100.70']) {
          fill(el('custom'), valid);
          assert.equal(el('custom').validity.valid, true);
        }
        assert.equal(el('total').textContent, '$100.70 ' + currency.value);
      }
    }
  }
  assert.equal(el('consent').checked, false);
  form.requestSubmit();
  assert.deepEqual(calls, []);
});

test('USD TEST availability is clear and checkout honors the server decision without switching currencies', async t => {
  const view = page(t, undefined, {responses:{begin:{error:'provider_not_configured'}}});
  const {el, calls, mounted} = view;
  el('gift').elements.currency[1].click();
  assert.match(el('currency-rule').textContent, /supports CAD purchases only/);
  contactDetails(view);
  el('gift').requestSubmit();
  await tick();
  assert.equal(calls[0].body.currency, 'USD');
  assert.equal(calls.length, 1);
  assert.equal(mounted.length, 0);
  assert.match(el('form-status').textContent, /USD checkout is unavailable/);
  assert.equal(el('gift').elements.currency.value, 'USD');
});

test('only sandbox NMI can mount, with no automatic sale, unsafe HTML or duplicate checkout', async t => {
  for (const begin of [{...config, gateway:'other'}, {...config, mode:'live'}, {...config, token:''}, {error:'sandbox_recipient_not_allowed'}]) {
    const view = page(t, undefined, {responses:{begin}});
    contactDetails(view);
    view.el('gift').requestSubmit();
    await tick();
    assert.equal(view.mounted.length, 0);
    assert.equal(view.calls.length, 1);
    assert.equal(view.el('details').disabled, false);
    assert.ok(view.el('form-status').textContent);
  }
  const view = page(t, undefined, {responses:{begin:config, complete:{status:'pending'}, status:{status:'issued'}}});
  const {el, calls, mounted} = view;
  contactDetails(view);
  el('gift').requestSubmit();
  el('gift').requestSubmit();
  await tick();
  assert.equal(mounted.length, 1);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/api/gift-cards/begin');
  assert.deepEqual(calls[0].body, {
    currency:'CAD', amount_cents:10000, consent:true,
    purchaser_name:'Riley', purchaser_email:'sender@example.invalid',
    recipient_name:'Jordan', recipient_email:'recipient@example.invalid', recipient_message:'<img src=x>',
  });
  assert.equal(el('note').textContent, '<img src=x>');
  assert.equal(el('note').querySelector('img'), null);
  await Promise.all([mounted[0].callbacks.onToken('single-use'), mounted[0].callbacks.onToken('duplicate')]);
  assert.equal(mounted[0].closed, true);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1].body, {token:config.token, payment_token:'single-use', consent:true});
  assert.equal(el('checkout-title').textContent, 'Awaiting confirmation');
  assert.equal(el('edit').hidden, true);
  el('refresh').click();
  await tick();
  assert.deepEqual(calls.map(call => call.url), ['/api/gift-cards/begin','/api/gift-cards/complete','/api/gift-cards/status']);
  assert.deepEqual(calls[2].body, {token:config.token});
  assert.equal(el('checkout-title').textContent, 'Gift card issued');
  assert.equal(el('refresh').hidden, true);
  assert.ok(!view.window.document.body.textContent.includes(config.token));
});

test('an interrupted charge can only be checked, a confirmed failure allows fresh consent', async t => {
  const view = page(t, undefined, {responses:{begin:config, complete:new Error('timeout'), status:{status:'review'}}});
  const {el, calls, mounted, responses} = view;
  contactDetails(view);
  el('gift').requestSubmit();
  await tick();
  await mounted[0].callbacks.onToken('fixture');
  assert.equal(el('checkout-title').textContent, 'Payment under review');
  assert.equal(el('edit').hidden, true);
  responses.status = {status:'failed'};
  el('refresh').click();
  await tick();
  assert.equal(el('checkout-title').textContent, 'Payment failed');
  el('edit').click();
  assert.equal(el('gift').hidden, false);
  assert.equal(el('consent').checked, false);
  assert.equal(calls.filter(call => call.url.endsWith('/complete')).length, 1);
});

test('balance uses a private POST and only shows the amount, currency and status', async t => {
  const view = page(t, 'gift-card-balance.html');
  const {el, fill, calls, responses, window} = view;
  const lookup = async () => {
    el('balance').requestSubmit();
    await tick();
  };
  fill(el('code'), 'bad code');
  await lookup();
  assert.deepEqual(calls, []);
  for (const [status, label] of [['active','Active'],['fully_redeemed','Fully redeemed'],['voided','Voided']]) {
    responses.balance = {balance_cents:status === 'active' ? 5012 : 0, currency:'USD', status,
      purchaser_name:'Hidden name', recipient_email:'private@example.invalid'};
    fill(el('code'), 'rva-AAaa bbbb-CCCC DDDD');
    assert.equal(el('result').hidden, true);
    await lookup();
    const {url, body, options} = calls.at(-1);
    assert.equal(url, '/api/gift-cards/balance');
    assert.equal(options.method, 'POST');
    assert.equal(options.cache, 'no-store');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.referrerPolicy, 'no-referrer');
    assert.equal(body.code, 'RVAAAAABBBBCCCCDDDD');
    assert.equal(el('code').value, '');
    assert.equal(el('result').hidden, false);
    assert.equal(el('status').textContent, label);
    assert.equal(el('face-currency').textContent, 'USD');
    assert.equal(el('face-value').textContent, status === 'active' ? '$50.12' : '$0');
    assert.doesNotMatch(window.document.body.textContent, /Hidden name|private@|CCCC/);
    assert.equal(window.sessionStorage.length + window.localStorage.length, 0);
  }
  responses.balance = {error:'gift_card_invalid'};
  fill(el('code'), 'rva-AAAA-BBBB-CCCC-DDDD');
  await lookup();
  assert.equal(el('result').hidden, true);
  assert.match(el('form-status').textContent, /find that code/);
  assert.equal(el('code').hasAttribute('name'), false);
  assert.equal(el('balance').getAttribute('autocomplete'), 'off');
  assert.equal(el('code').getAttribute('autocomplete'), 'off');
  window.dispatchEvent(new window.Event('pagehide'));
  assert.equal(el('code').value, '');
});
