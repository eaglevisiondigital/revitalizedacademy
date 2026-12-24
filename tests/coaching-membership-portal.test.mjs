import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {JSDOM} from 'jsdom';

const origin = 'https://beta.revitalizedacademy.com';
const privateToken = 'a'.repeat(43);
const asset = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');

async function waitFor(assertion) {
  for (let attempt = 0; attempt < 20; attempt++) {
    try { return assertion(); }
    catch (error) {
      if (attempt === 19) throw error;
      await new Promise(resolve => setImmediate(resolve));
    }
  }
}

test('staff coaching portal surfaces retry and replacement-card states', async t => {
  const dom = new JSDOM(asset('portal/index.html'), {url: origin + '/portal/', runScripts: 'outside-only'});
  t.after(() => dom.window.close());
  const {window} = dom;
  const section = window.document.getElementById('coaching-membership-section');
  const requestBodies = [];
  const memberships = [{
    id: 'membership-one', status: 'retry_scheduled', currency: 'CAD', amount_cents: 8900,
    provider_mode: 'sandbox', next_retry_at: '2027-01-03T12:00:00Z', failed_payment_count: 1,
  }, {
    id: 'membership-two', status: 'payment_method_required', currency: 'USD', amount_cents: 8900,
    provider_mode: 'sandbox', failed_payment_count: 2,
  }];
  window.RA_PORTAL = {
    hasPermission: () => true, formatDate: date => date,
    authClient: {auth: {getSession: async () => ({data: {session: {access_token: 'fixture-staff'}}})}},
  };
  window.confirm = () => true;
  window.fetch = async (path, request) => {
    const body = JSON.parse(request.body);
    requestBodies.push(body);
    assert.equal(request.headers.Authorization, 'Bearer fixture-staff');
    if (path.endsWith('/staff-list')) return Response.json(memberships);
    assert.equal(path, '/api/payments/coaching/staff-link');
    assert.equal(body.membership_id, 'membership-one');
    return Response.json({url: origin + '/pay/coaching/index.html#' + privateToken});
  };
  window.eval(asset('portal/portal-coaching-membership.js'));

  window.document.dispatchEvent(new window.CustomEvent('ra:contact-opened', {detail: {contact: {id: 'contact-one'}}}));
  await waitFor(() => {
    assert.match(section.textContent, /Retry scheduled/);
    assert.match(section.textContent, /Next retry 2027-01-03/);
    assert.match(section.textContent, /New card required/);
    assert.match(section.textContent, /2 failed payments/);
  });
  const replace = Array.from(section.querySelectorAll('button')).find(
    button => button.textContent === 'Create replacement link',
  );
  replace.click();
  await waitFor(() => assert.equal(
    section.querySelector('#coaching-membership-link a')?.hash, '#' + privateToken,
  ));
  assert(requestBodies.every(body => body.contact_id === 'contact-one'));
  window.document.dispatchEvent(new window.Event('ra:permissions-reset'));
  assert(section.classList.contains('hidden'));
  assert.equal(section.querySelector('#coaching-membership-link a'), null);
});

test('payer checkout sends a token, enforces province selection, and supports verified cancellation', async t => {
  const dom = new JSDOM(asset('pay/coaching/index.html'), {
    url: origin + '/pay/coaching/index.html#' + privateToken, runScripts: 'outside-only',
  });
  t.after(() => dom.window.close());
  const {window} = dom;
  const el = id => window.document.getElementById(id);
  const membership = {
    status: 'payment_method_required', country: 'CA', region: 'ON',
    currency: 'CAD', amount_cents: 8900, provider_mode: 'sandbox',
  };
  let onToken;
  const requests = [];
  window.RVA_PUBLIC_CONFIG = {supabaseUrl: 'https://example.invalid', supabaseKey: 'fixture-anon'};
  window.supabase = {
    createClient: () => ({auth: {getSession: async () => ({data: {session: {access_token: 'fixture-payer'}}})}}),
  };
  window.RVANmiCard = {
    async mount(container, config, options) {
      assert.equal(container.id, 'coaching-card');
      assert.equal(config.tokenizationKey, 'fixture-public-key');
      onToken = options.onToken;
      return () => {};
    },
  };
  window.fetch = async (path, request) => {
    const action = path.split('/').at(-1);
    const body = JSON.parse(request.body);
    assert.equal(body.token, privateToken);
    requests.push(action);
    if (action === 'status') return Response.json(membership);
    if (action === 'checkout') return Response.json({gateway: 'nmi', mode: 'sandbox', tokenizationKey: 'fixture-public-key'});
    if (action === 'charge') {
      assert.deepEqual(body, {token: privateToken, country: 'CA', region: 'ON', consent: true,
        saved_method_consent: true, payment_token: 'fixture-token'});
      return Response.json({...membership, status: 'active', next_charge_at: '2027-02-01T12:00:00Z'});
    }
    assert.equal(action, 'cancel');
    assert.equal(request.headers.Authorization, 'Bearer fixture-payer');
    return Response.json({...membership, status: 'cancelled'});
  };
  window.confirm = () => true;
  window.eval(asset('pay/coaching/membership.js'));
  await waitFor(() => assert.match(el('coaching-status').textContent, /did not go through/));
  const form = el('coaching-card-form');
  form.elements.region.value = 'QC';
  form.elements.consent.checked = true;
  form.dispatchEvent(new window.Event('submit', {cancelable: true}));
  await waitFor(() => assert.match(el('coaching-status').textContent, /unavailable in Québec/));
  assert.deepEqual(requests, ['status']);

  form.elements.region.value = 'ON';
  form.dispatchEvent(new window.Event('submit', {cancelable: true}));
  await waitFor(() => assert.match(el('coaching-status').textContent, /Confirm both/));
  assert.deepEqual(requests, ['status']);
  form.elements.saved_method_consent.checked = true;
  form.dispatchEvent(new window.Event('submit', {cancelable: true}));
  await waitFor(() => assert.equal(typeof onToken, 'function'));
  await onToken('fixture-token');
  assert.match(el('coaching-status').textContent, /active/);
  el('coaching-cancel').click();
  await waitFor(() => assert.match(el('coaching-status').textContent, /cancelled/));
  assert.deepEqual(requests, ['status', 'checkout', 'charge', 'cancel']);
});

const liveOrigin = 'https://revitalizedacademy.com';
const consent = {country: 'CA', region: 'ON', consent: true, saved_method_consent: true};
const payer = 'payer@example.invalid';
const current = {
  id: 'local-membership', status: 'pending', provider_mode: 'live',
  country: 'CA', region: 'ON', currency: 'CAD', amount_cents: 9900,
};

async function coachingFixture({user, quote, attempt, claim, bindings} = {}) {
  const {coachingMembershipApp} = await import('../netlify/functions/_shared/coaching-membership.mjs');
  const vars = {
    CONTEXT:'production', RVA_PAYMENTS_ORIGIN:liveOrigin, RVA_PAYMENTS_MODE:'live', RVA_PAYMENTS_ENABLED:'true',
    RVA_PAYMENT_GATEWAY:'nmi', RVA_PAYMENTS_SUPABASE_URL:'https://voalfpxiyznnqfcqcymd.supabase.co',
    RVA_PAYMENTS_SUPABASE_ANON_KEY:'test-public', RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY:'test-role',
    RVA_NMI_LIVE_API_KEY:'test-private', RVA_NMI_LIVE_TOKENIZATION_KEY:'test-public-token',
    RVA_NMI_LIVE_CAD_PROCESSOR_ID:'8520429', RVA_NMI_LIVE_WEBHOOK_SIGNING_KEY:'test-webhook',
    ...bindings,
  };
  const auth = [], calls = [], outbound = [];
  const app = coachingMembershipApp({get: key => vars[key]}, {
    // No network. Exercise the real formatter and intercept the dispatch boundary.
    async fetcher(url, options) {
      if (url.endsWith('/auth/v1/user')) {
        auth.push(options.headers.Authorization);
        return Response.json({id: 'local-payer', email: payer, email_confirmed_at:'2026-12-01', is_anonymous: false, ...user});
      }
      if (url.endsWith('/api/transact.php')) {
        outbound.push(Object.fromEntries(options.body));
        return new Response('response=1&response_code=100&transactionid=1001&type=sale&amount=99.00&currency=CAD&customer_vault_id=localvault');
      }
      const {p_action: action, p_data: data} = JSON.parse(options.body);
      calls.push({action, data});
      if (action === 'checkout') return Response.json({...current, payer_email:payer, ...quote});
      if (action === 'summary') return Response.json({...current,status:'active'});
      if (action === 'outcome' || action === 'review_stale') return Response.json({status:'succeeded'});
      if (action === 'token_claim' || action === 'due_claim') {
        const due = action === 'due_claim';
        return Response.json({
          payer_email:payer, country:'CA', region:'ON', tokenized:!due,
          ...(due && {vault_id:'localvault', initial_transaction_id:'1001'}),
          attempt:{
            reference:'local-reference', provider_mode:'live', amount_cents:9900, currency:'CAD',
            membership_id:current.id, status:'processing', membership_cycle:due ? 2 : 1,
            purpose:due ? 'membership_renewal' : 'membership_start', ...attempt,
          },
          ...claim,
        });
      }
      throw new Error('Unexpected local fixture request');
    },
  });
  const post = (action, overrides = {}, authenticated = true) => app.handle(new Request(
    liveOrigin + '/api/payments/coaching/' + action, {
      method:'POST', headers:{Origin:liveOrigin, ...(authenticated && {Authorization:'Bearer local-payer'})},
      body:JSON.stringify({token:privateToken, ...consent, ...(action === 'charge' && {payment_token:'local-card-token'}), ...overrides}),
    },
  ));
  return {post, worker:app.worker, auth, calls, outbound};
}

test('live coaching checks a confirmed payer and distinct affirmative choices at both steps', async () => {
  for (const action of ['checkout','charge']) {
    for (const [options, body, signed, status] of [
      [{}, {}, false, 401],
      [{user:{email_confirmed_at:null}}, {}, true, 403],
      [{user:{is_anonymous:true}}, {}, true, 403],
      [{user:{email:'other@example.invalid'}}, {}, true, 403],
      [{}, {consent:false}, true, 400],
      [{}, {saved_method_consent:'true'}, true, 400],
      [{}, {saved_method_consent:undefined}, true, 400],
      [{}, {actor_email:payer}, true, 400],
      [{}, {amount_cents:1}, true, 400],
      [{}, {region:'AB'}, true, 400],
      [{quote:{amount_cents:8900}}, {}, true, 409],
      [{quote:{provider_mode:'sandbox'}}, {}, true, 409],
      [{quote:{currency:'USD'}}, {}, true, 409],
      [{bindings:{RVA_NMI_LIVE_WEBHOOK_SIGNING_KEY:''}}, {}, true, 503],
    ]) {
      const fixture = await coachingFixture(options);
      assert.equal((await fixture.post(action, body, signed)).status, status);
      assert.ok(!fixture.calls.some(c => c.action === 'token_claim'));
      assert.deepEqual(fixture.outbound, []);
    }
  }
});

test('live coaching checks amount, scope and claim ownership before card or worker dispatch', async () => {
  for (const options of [
    {attempt:{amount_cents:8900}}, {attempt:{amount_cents:9901}}, {attempt:{amount_cents:'9900'}},
    {attempt:{provider_mode:'sandbox'}}, {attempt:{currency:'USD'}}, {attempt:{purpose:'sale'}},
    {attempt:{status:'succeeded'}}, {attempt:{membership_id:null}}, {attempt:{membership_cycle:null}},
    {attempt:{original_attempt_id:'other'}}, {attempt:{payment_request_id:'other'}},
    {claim:{region:'QC'}}, {claim:{country:'US'}}, {claim:{tokenized:null}},
  ]) {
    const fixture = await coachingFixture(options);
    assert.equal((await fixture.post('charge')).status,409);
    await assert.rejects(fixture.worker(),/payment_processing/);
    assert.deepEqual(fixture.outbound,[]);
  }
  for (const extra of [{attempt:{membership_id:'different'}}, {claim:{payer_email:'other@example.invalid'}},
    {claim:{region:'BC'}}, {claim:{tokenized:false}}]) {
    const fixture = await coachingFixture(extra);
    assert.equal((await fixture.post('charge')).status,409);
    assert.deepEqual(fixture.outbound,[]);
  }
  for (const extra of [{attempt:{membership_cycle:1,purpose:'membership_start'}},
    {claim:{vault_id:null}}, {claim:{initial_transaction_id:null}}, {claim:{tokenized:true}}]) {
    const fixture = await coachingFixture(extra);
    await assert.rejects(fixture.worker(),/payment_processing/);
    assert.deepEqual(fixture.outbound,[]);
  }
});

test('the local live-mode adapter sends exactly CAD 99.00 for a valid initial and due claim', async () => {
  const fixture = await coachingFixture();
  const form = await fixture.post('checkout');
  assert.equal(form.status,200);
  assert.deepEqual((await form.json()).membership,current);
  assert.equal(fixture.outbound.length,0);
  assert.equal((await fixture.post('charge')).status,200);
  assert.deepEqual(fixture.auth,['Bearer local-payer','Bearer local-payer']);
  for (const {data} of fixture.calls.filter(c => ['checkout','token_claim'].includes(c.action))) {
    assert.equal(data.actor_id,'local-payer');
    assert.equal(data.actor_email,payer);
    assert.equal(data.consent,true);
    assert.equal(data.saved_method_consent,true);
    assert.equal(data.provider_mode,'live');
    assert.ok(!Object.hasOwn(data,'payment_token'));
  }
  assert.equal(fixture.outbound.length,1);
  assert.equal(fixture.outbound[0].payment_token,'local-card-token');
  assert.equal(fixture.outbound[0].customer_vault,'add_customer');
  assert.equal((await fixture.worker()).processed,1);
  assert.equal(fixture.outbound.length,2);
  assert.equal(fixture.outbound[1].customer_vault_id,'localvault');
  assert.equal(fixture.outbound[1].initial_transaction_id,'1001');
  assert.equal(fixture.outbound[1].payment_token,undefined);
  for (const sale of fixture.outbound) {
    assert.equal(sale.currency,'CAD');
    assert.equal(sale.amount,'99.00');
  }
});

test('live payer UI requires two decisions, invalidates stale card callbacks and signs both requests', async t => {
  const {window} = new JSDOM(asset('pay/coaching/index.html'), {
    url:liveOrigin+'/pay/coaching/index.html#'+privateToken,runScripts:'outside-only',
  });
  t.after(() => window.close());
  const form = window.document.getElementById('coaching-card-form');
  const requests = [], callbacks = [];
  window.RVA_PUBLIC_CONFIG = {supabaseUrl:'https://example.invalid',supabaseKey:'test'};
  window.supabase = {createClient:() => ({auth:{getSession:async () => ({data:{session:{access_token:'payer'}}})}})};
  window.RVANmiCard = {mount:async (_container,_config,options) => {
    callbacks.push(options.onToken);
    return () => {};
  }};
  window.fetch = async (url,options) => {
    const action = url.split('/').at(-1);
    if (action === 'status') return Response.json(current);
    requests.push({action,header:options.headers.Authorization,body:JSON.parse(options.body)});
    return action === 'checkout' ? Response.json({mode:'live',membership:current}) : Response.json({...current,status:'active'});
  };
  window.eval(asset('pay/coaching/membership.js'));
  await waitFor(() => assert.equal(form.hidden,false));
  const submit = () => form.dispatchEvent(new window.Event('submit',{cancelable:true}));
  assert.equal(form.elements.consent.checked,false);
  assert.equal(form.elements.saved_method_consent.checked,false);
  form.elements.consent.checked = true;
  submit();
  await waitFor(() => assert.match(window.document.getElementById('coaching-status').textContent,/Confirm both/));
  assert.equal(requests.length,0);
  form.elements.saved_method_consent.click();
  submit();
  await waitFor(() => assert.equal(callbacks.length,1));
  form.elements.saved_method_consent.click();
  await callbacks[0]('old-token');
  assert.equal(requests.length,1);
  form.elements.saved_method_consent.click();
  submit();
  await waitFor(() => assert.equal(callbacks.length,2));
  await callbacks[1]('valid-token');
  await callbacks[1]('duplicate-token');
  assert.deepEqual(requests.map(r => r.action),['checkout','checkout','charge']);
  for (const req of requests) {
    assert.equal(req.header,'Bearer payer');
    assert.equal(req.body.consent,true);
    assert.equal(req.body.saved_method_consent,true);
  }
  assert.equal(requests[2].body.payment_token,'valid-token');
  assert.equal(form.hidden,true);
});
