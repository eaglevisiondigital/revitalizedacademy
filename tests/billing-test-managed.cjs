'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {handleBillingSubscriptions} = require('../netlify/functions/_shared/billing-subscriptions.mjs');
const scope = require('../config/nmi-billing-preview.json');

const payer = 'payer@example.invalid', other = 'other@example.invalid';
const user = randomUUID(), subscription = randomUUID();
const project = 'https://' + scope.projectRef + '.supabase.co';
const token = 'x'.repeat(43);
const terms = {token, payment_token:'fixture-card', recurring_consent:true, consent_cents:9900, consent_interval_months:1};

// Only the real handler runs. No session, database, gateway or mail service is contacted.
async function exercise(action, issue, expectedCode, expectedOrder) {
  const review = issue === 'wrong-preview' ? scope.review : scope.acceptance.review;
  const origin = 'https://deploy-preview-' + review + '--' + scope.host;
  const bindings = {
    CONTEXT:'deploy-preview', SITE_ID:scope.siteId, DEPLOY_PRIME_URL:origin, RVA_BILLING_PREVIEW_REVIEW_ID:scope.review,
    RVA_PAYMENTS_ORIGIN:origin, RVA_PAYMENTS_PREVIEW_ORIGIN:origin, RVA_PAYMENTS_SUPABASE_URL:project,
    RVA_PAYMENTS_MODE:'sandbox', RVA_PAYMENTS_ENABLED:'true', RVA_PAYMENT_GATEWAY:'nmi',
    RVA_PAYMENTS_SUPABASE_ANON_KEY:'anon', RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY:'service',
    RVA_PAYMENTS_SANDBOX_RECIPIENTS:payer+','+other, RVA_NMI_SANDBOX_CAD_PROCESSOR_ID:scope.acceptance.cadProcessor,
    RVA_NMI_SANDBOX_API_KEY:'private', RVA_NMI_SANDBOX_TOKENIZATION_KEY:'public', RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY:'sign',
  };
  const body = action === 'complete' ? {...terms} : {token};
  if (issue === 'stale') body.consent_cents = 5400;
  if (issue === 'consent') body.recurring_consent = false;
  if (issue === 'cadence') body.consent_interval_months = 3;
  if (issue === 'bad-card') body.payment_token = 'bad';
  const req = new Request(origin + '/api/billing-subscriptions/' + action, {
    method:'POST', headers:{origin, ...(issue !== 'anonymous' && {Authorization:'Bearer test'})}, body:JSON.stringify(body),
  });
  const events = [];
  const summary = {status:issue === 'past-due' ? 'past_due' : 'pending', amount_cents:9900, interval_count:1,
    currency:'CAD', can_pay:issue !== 'ineligible', subscription_id:subscription, vault_id:'fixture-vault', token:'protected-only'};
  const attempt = {reference:'abc', provider_mode:'sandbox', currency:'CAD', purpose:'membership_start',
    billing_subscription_id:subscription, amount_cents:issue === 'claim-mismatch' ? 8900 : 9900};
  let outcome, prepared, sale;
  async function fetcher(url, options) {
    if (url === project + '/auth/v1/user') {
      events.push('auth');
      return Response.json({email:issue === 'wrong-user' ? other : payer, id:user,
        email_confirmed_at:issue === 'unverified' ? null : '2026-12-22'});
    }
    assert.ok(url.startsWith(project + '/rest/v1/rpc/'));
    const {p_action, p_data} = JSON.parse(options.body);
    events.push(p_action);
    if (p_action === 'summary') return Response.json(summary);
    if (p_action === 'checkout') return Response.json({payer_email:payer});
    if (p_action === 'token_claim') return Response.json({attempt, payer_email:payer, description:'Synthetic', region:'ON'});
    if (p_action === 'outcome') {
      outcome = p_data;
      return Response.json({status:'succeeded'});
    }
    assert.fail(p_action);
  }
  async function prepareCheckout(input) {
    events.push('prepare');
    prepared = input;
    if (issue === 'refused') throw Error('refused');
    return {
      cardForm:() => ({gateway:'nmi', mode:'sandbox', tokenizationKey:'public', testCaptureReady:true, vault_id:'fixture-vault'}),
      async sale(details) {
        events.push('sale');
        sale = details;
        return {...attempt, status:'paid', provider_transaction_id:'12345', vault_id:'fixture-vault'};
      },
    };
  }
  const res = await handleBillingSubscriptions(req, {get:key => bindings[key]}, {fetcher, prepareCheckout});
  const reply = await res.json();
  assert.equal(events.join(' '), expectedOrder, issue);
  assert.equal(res.status, expectedCode, issue);
  assert.doesNotMatch(JSON.stringify(reply), /fixture-card|fixture-vault|protected-only|@example/);
  if (prepared) {
    assert.deepEqual(prepared.actor, {actor_id:user, actor_email:payer});
    assert.equal(prepared.context.payer_email, payer);
    assert.equal(prepared.summary.subscription_id, subscription);
    assert.deepEqual(prepared.body, body);
  }
  if (issue === 'claim-mismatch') assert.equal(outcome.status, 'review');
  if (!issue && action === 'checkout') assert.equal(reply.testCaptureReady, true);
  if (!issue && action === 'complete') {
    assert.equal(sale.paymentToken, terms.payment_token);
    assert.equal(sale.saveCard, true);
    assert.equal(outcome.vault_id, 'fixture-vault');
    assert.equal(reply.payment_outcome, 'succeeded');
  }
}

test('protected managed setup cannot invoke stored-card charging or run on a different preview', async () => {
  for (const action of ['run-due','staff-retry','staff-charge-due']) await exercise(action, 'disabled', 403, '');
  await exercise('checkout', 'wrong-preview', 403, '');
});

for (const action of ['checkout','complete']) test('protected managed ' + action + ' verifies payer and terms before a claim', async () => {
  await exercise(action, 'anonymous', 401, '');
  await exercise(action, 'unverified', 403, 'auth');
  await exercise(action, 'wrong-user', 403, 'auth summary checkout');
  for (const issue of ['past-due','ineligible']) await exercise(action, issue, 409, 'auth summary');
  await exercise(action, 'refused', 503, 'auth summary checkout prepare');
});

test('missing consent, stale terms or changed claim prevent the sale', async () => {
  for (const issue of ['consent','bad-card']) await exercise('complete', issue, 400, '');
  for (const issue of ['stale','cadence']) await exercise('complete', issue, 400, 'auth summary');
  await exercise('complete', 'claim-mismatch', 503, 'auth summary checkout prepare token_claim outcome');
});

test('one approved token reaches the provider and only the outcome RPC receives the vault ID', async () => {
  await exercise('summary', null, 200, 'summary');
  await exercise('checkout', null, 200, 'auth summary checkout prepare');
  await exercise('complete', null, 200, 'auth summary checkout prepare token_claim sale outcome summary');
});
