import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac, randomUUID} from 'node:crypto';
import scope from '../config/gift-card-preview.json' with {type: 'json'};
import {previewEnvironment} from '../netlify/gift-card-preview-functions/_shared/environment.mts';
import {handleGiftPurchase} from '../netlify/functions/_shared/gift-purchase.mjs';
import {nmiGateway, gift403Gateway} from '../netlify/functions/_shared/nmi.mjs';
import {nmiWebhook} from '../netlify/functions/_shared/nmi-webhook.mjs';
import {hash} from '../netlify/functions/_shared/payment-domain.mjs';

const alias = 'https://deploy-preview-403--revitalizedacademy.netlify.app';
const project = 'https://' + scope.projectRef + '.supabase.co';
const order = 'gift-' + randomUUID();
const fields = 'synthetic-public-field';
const signing = 'synthetic-signature';
const key = 'fixture+query/only=';
const details = {
  amount_cents: 26700, currency: 'CAD', consent: true, purchaser_name: 'Unit', recipient_name: 'Fixture',
  purchaser_email: 'buyer@example.invalid', recipient_email: 'receiver@example.invalid',
};
const attempt = {reference: order, provider_mode: 'sandbox', currency: 'CAD', amount_cents: 26700};
const complete = {consent: true, token: 'x'.repeat(43), payment_token: 'single-use-fixture'};
const mode = '<test_mode_enabled>true</test_mode_enabled>';
const profile = '<merchant id="1376550"><company>Champion Life Giving TEST</company></merchant>' +
  '<account_details><account_status>test</account_status>' + mode + '</account_details>' +
  '<processors>' + ['ccprocessora','ccprocessorb'].map(id =>
    '<processor><id>' + id + '</id><currencies><currency>CAD</currency><currency>USD</currency></currencies></processor>'
  ).join('') + '</processors>';
const sale = '<transaction><transaction_id>1234</transaction_id><order_id>' + order + '</order_id>' +
  '<currency>CAD</currency><processor_id>ccprocessora</processor_id><condition>pendingsettlement</condition>' +
  '<action><action_type>sale</action_type><success>1</success><amount>267.00</amount><response_code>100</response_code></action></transaction>';

function setup(t, overrides = {}) {
  const old = scope.testFieldsKeySha256;
  scope.testFieldsKeySha256 = hash(fields);
  t.after(() => {scope.testFieldsKeySha256 = old;});
  const values = {
    RVA_PAYMENTS_PREVIEW_ORIGINS: alias, RVA_PAYMENTS_MODE: 'sandbox',
    RVA_PAYMENT_GATEWAY: 'nmi', RVA_PAYMENTS_ENABLED: 'true', RVA_PAYMENTS_SUPABASE_URL: project,
    RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY: 'test-only',
    RVA_NMI_SANDBOX_TOKENIZATION_KEY: fields, RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY: signing,
    RVA_NMI_SANDBOX_API_KEY: key, RVA_NMI_SANDBOX_CAD_PROCESSOR_ID: 'ccprocessora',
    RVA_NMI_SANDBOX_MERCHANT_ID: '1376550',
    RVA_PAYMENTS_SANDBOX_RECIPIENTS: details.purchaser_email + ',' + details.recipient_email,
    RESEND_API_KEY: 'mail-fixture', REVITALIZED_EMAIL_FROM: 'mail@example.invalid',
    ...overrides,
  };
  const runtime = {get: name => values[name]};
  const context = {site: {id: scope.siteId}, deploy: {id: 'a'.repeat(24), context: 'deploy-preview', published: false}};
  const env = previewEnvironment(new Request(alias), context, runtime);
  const state = {values, env, runtime, context, attempt, events: [], forms: [], outcomes: [], profile, mode, sale,
    response: 'response=1&response_code=100&type=sale&transactionid=1234', status: 'new'};
  const fetcher = async (url, init) => {
    if (url === project + '/rest/v1/rpc/gift_card_purchase_command') {
      const {p_action, p_data} = JSON.parse(init.body);
      state.events.push(p_action);
      if (p_action === 'context') return Response.json({...details, status: state.status});
      if (p_action === 'claim') return Response.json({attempt: state.attempt});
      if (p_action === 'outcome') {
        state.outcomes.push(p_data);
        state.status = p_data.status === 'paid' ? 'pending' : p_data.status;
        return Response.json({status: state.status});
      }
      if (p_action === 'begin' || p_action === 'webhook') return Response.json({});
    }
    const body = new URLSearchParams(init.body);
    assert.equal(init.method, 'POST');
    assert.equal(init.redirect, 'error');
    assert.equal(body.get('security_key'), key);
    if (url === 'https://secure.nmi.com/api/transact.php') {
      state.events.push('sale');
      state.forms.push(Object.fromEntries(body));
      return new Response(state.response);
    }
    assert.equal(url, 'https://secure.nmi.com/api/query.php');
    const type = body.get('report_type');
    state.events.push(type || 'transaction');
    if (type === 'profile') assert.equal(body.get('processor_details'), 'true');
    else if (!type) assert.equal(body.get('transaction_id'), '1234');
    else assert.equal(type, 'test_mode_status');
    const contents = type === 'profile' ? state.profile : type ? state.mode : state.sale;
    return new Response('<nm_response>' + contents + '</nm_response>');
  };
  state.fetcher = fetcher;
  state.begin = () => handleGiftPurchase('begin', details, {env, fetcher});
  state.complete = () => handleGiftPurchase('complete', complete, {env, fetcher});
  state.post = async (change = {}, secret = signing) => {
    const body = JSON.stringify({event_id: 'event1', event_type: 'transaction.sale.success', event_body: {
      transaction_id: '1234', transaction_type: 'cc', order_id: order, currency: 'CAD',
      features: {is_test_mode: true}, action: {action_type: 'sale', amount: '267.00', response_code: '100'},
      ...change,
    }});
    const signature = createHmac('sha256', secret).update('unit.' + body).digest('hex');
    const res = await nmiWebhook(env, {fetcher})(new Request(alias + '/api/payments/nmi-webhook', {
      method: 'POST', headers: {'Webhook-Signature': 't=unit,s=' + signature}, body,
    }));
    return res.status;
  };
  return state;
}

test('#403 fresh TEST identity before begin and claim, one token-only CAD sale, separate Query and signed dispatch', async t => {
  const app = setup(t);
  const {token,...form} = await app.begin();
  assert.equal(token.length,43);
  assert.deepEqual(form,{gateway:'nmi',mode:'sandbox',tokenizationKey:fields});
  assert.deepEqual(await app.complete(),{status:'pending'});
  assert.deepEqual(app.events,['test_mode_status','profile','begin','context','test_mode_status','profile','claim','sale','transaction','outcome']);
  assert.deepEqual(app.forms, [{type:'sale',security_key:key,payment:'creditcard',orderid:order,amount:'267.00',
    currency:'CAD',processor_id:'ccprocessora',payment_token:complete.payment_token,test_mode:'enabled'}]);
  assert.equal(app.outcomes[0].status,'paid');
  assert.deepEqual(await app.complete(),{status:'pending'});
  assert.equal(app.forms.length,1);
  assert.equal(await app.post({merchant_id:1376550,processor_id:'8548094'}),200);
  assert.deepEqual(app.events.slice(-4),['test_mode_status','profile','transaction','webhook']);
});

test('#403 never falls back to a general merchant or another API key', async t => {
  const app = setup(t);
  for (const invalid of [
    {RVA_NMI_SANDBOX_CAD_PROCESSOR_ID:'ccprocessorb'}, {RVA_NMI_SANDBOX_CAD_PROCESSOR_ID:'elavonemv'},
    {RVA_NMI_SANDBOX_MERCHANT_ID:'other'}, {RVA_NMI_SANDBOX_API_KEY:''},
    {RVA_NMI_SANDBOX_API_KEY:fields}, {RVA_NMI_SANDBOX_API_KEY:signing},
    {RVA_NMI_SANDBOX_TOKENIZATION_KEY:'unapproved'}, {RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY:''},
  ]) {
    const old = {...app.values};
    Object.assign(app.values,invalid);
    await assert.rejects(app.begin());
    Object.assign(app.values,old);
  }
  const immutable = 'https://' + app.context.deploy.id + '--' + scope.host;
  const other = previewEnvironment(new Request(immutable),app.context,app.runtime);
  await assert.rejects(gift403Gateway(other,app.fetcher,'CAD'));
  await assert.rejects(gift403Gateway({get:app.env.get},app.fetcher,'CAD'));
  await assert.rejects(gift403Gateway(app.env,app.fetcher,'USD'));
  const ordinary = nmiGateway(app.env,app.fetcher,{merchantTest:true, gift403:true});
  await assert.rejects(ordinary.sale({amountCents:26700,reference:order,currency:'CAD',paymentToken:complete.payment_token}));
  assert.deepEqual(app.events,[]);
});

test('#403 refusal of wrong, incomplete, contradictory or stale reports happens before claiming', async t => {
  const app = setup(t);
  for (const bad of [
    profile.replace('1376550','other'), profile.replace(' id="1376550"',''),
    profile.replace('TEST','live'), profile.replace(mode,''), profile.replace('true','false'),
    profile.replace('<account_status>test</account_status>',''),
    profile.replace('ccprocessora','unrelated'),profile.replace('ccprocessorb','ccprocessora'),
    profile.replace('<currency>CAD</currency>',''),profile + '<error_response/>',
    profile + '<merchant_id>unrelated</merchant_id>',profile + '<test_mode_enabled>true</test_mode_enabled>',
  ]) {
    app.profile = bad;
    await assert.rejects(app.begin());
    assert.equal(await app.post(),503);
  }
  app.profile = profile;
  await app.begin();
  app.mode = mode.replace('true','false');
  await assert.rejects(app.complete());
  assert.equal(await app.post(),503);
  for (const step of ['claim','webhook','sale','outcome']) assert.ok(!app.events.includes(step));
});

test('#403 webhook requires signature and TEST event before Query and exact transaction match before credit', async t => {
  const app = setup(t);
  assert.equal(await app.post({},'invalid'),401);
  assert.equal(await app.post({features:{is_test_mode:false}}),400);
  assert.equal(await app.post({processor_id:'ccprocessorb'}),503);
  assert.equal(await app.post({merchant_id:99}),503);
  assert.equal(await app.post({processor_id:['ccprocessora']}),503);
  assert.equal(await app.post({currency:'USD'}),503);
  assert.deepEqual(app.events,[]);
  for (const bad of [
    sale.replace('1234','9999'),sale.replace(order,'different'),sale.replace('267.00','267.01'),
    sale.replace('CAD','USD'),sale.replace('ccprocessora','ccprocessorb'),
    sale.replace('pendingsettlement','refunded'),sale.replace('<success>1','<success>0'),
    sale.replace('<transaction>','<transaction><merchant_id>other</merchant_id>'),
    sale.replace('<transaction>','<transaction><test_mode>false</test_mode>'),
    sale.replace('<transaction>','<transaction><processor_id>ccprocessora</processor_id>'),
    sale+sale, sale+'<error_response/>',sale.replace('</transaction>','<action><action_type>void</action_type></action></transaction>'),
  ]) {
    app.sale = bad;
    assert.equal(await app.post(),503);
  }
  assert.ok(!app.events.includes('webhook'));
  app.sale = sale.replace('ccprocessora','8548094');
  assert.equal(await app.post(),200);
  assert.equal(app.events.filter(x=>x==='webhook').length,1);
  assert.equal(app.forms.length,0);
});

test('#403 inconsistent claimed attempts stop before outbound payment', async t => {
  const app = setup(t);
  for (const change of [{provider_mode:'live'}, {currency:'USD'}, {reference:'other'}, {amount_cents:0}]) {
    app.status = 'new';
    app.attempt = {...attempt,...change};
    await assert.rejects(app.complete());
    assert.equal(app.outcomes.at(-1).status,'review');
  }
  assert.equal(app.forms.length,0);
});

test('#403 ambiguous responses persist review and never submit a second original', async t => {
  const app = setup(t);
  app.sale = sale.replace('ccprocessora','ccprocessorb');
  await assert.rejects(app.complete(),{code:'provider_response_uncertain'});
  assert.equal(app.outcomes[0].status,'review');
  assert.deepEqual(await app.complete(),{status:'review'});
  assert.equal(app.forms.length,1);
  app.status = 'new';
  app.sale = sale;
  app.response += '&transactionid=9999';
  await assert.rejects(app.complete(),{code:'provider_response_uncertain'});
  assert.equal(app.outcomes[1].status,'review');
  assert.equal(app.forms.length,2);
});

test('#403 conflicting account details hold the original and prevent gift issuance on replay', async t => {
  const app = setup(t);
  const contradictions = [
    '<account_details><merchant_id>other</merchant_id></account_details>',
    '<merchant id="other"/>',
    '<merchant><merchant_id>other</merchant_id></merchant>',
    '<account_details><test_mode_enabled>false</test_mode_enabled></account_details>',
  ];
  app.sale = contradictions[0] + sale;
  await assert.rejects(app.complete(), {code: 'provider_response_uncertain'});
  assert.equal(app.outcomes[0].status, 'review');
  assert.deepEqual(await app.complete(), {status: 'review'});
  assert.equal(app.forms.length, 1);
  for (const fields of contradictions) {
    app.sale = fields + sale;
    assert.equal(await app.post(), 503);
  }
  assert.equal(app.events.includes('webhook'), false);
  app.sale = '<merchant id="1376550"/><account_details>' + mode + '</account_details>' + sale;
  assert.equal(await app.post(), 200);
  assert.equal(app.events.filter(x => x === 'webhook').length, 1);
  assert.equal(app.forms.length, 1);
});
