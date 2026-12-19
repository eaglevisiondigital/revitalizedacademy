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
    assert.equal(body.membership_id, 'membership-one');
    if (path === '/api/payments/coaching/staff-cancel') {
      memberships[0].status = 'cancelled';
      return Response.json({status: 'cancelled'});
    }
    assert.equal(path, '/api/payments/coaching/staff-link');
    return Response.json({url: origin + '/pay/coaching/index.html#' + privateToken, membership: memberships[0]});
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
  assert.match(section.querySelector('#coaching-membership-link').textContent, /TEST · No live funds/);
  assert.equal(section.querySelector('#coaching-membership-create').hidden, true);
  const cancel = Array.from(section.querySelectorAll('button')).find(
    button => button.textContent === 'Cancel membership',
  );
  cancel.click();
  await waitFor(() => {
    assert.match(section.textContent, /Cancelled/);
    assert.equal(section.querySelector('#coaching-membership-link a'), null);
    assert.equal(section.querySelector('#coaching-membership-create').hidden, true);
  });
  const total = requestBodies.length;
  replace.click();
  cancel.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(requestBodies.length, total);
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
      assert.deepEqual(body, {token: privateToken, country: 'CA', region: 'ON', consent: true, payment_token: 'fixture-token'});
      return Response.json({...membership, status: 'active', next_charge_at: '2027-02-01T12:00:00Z'});
    }
    assert.equal(action, 'cancel');
    assert.equal(request.headers.Authorization, 'Bearer fixture-payer');
    return Response.json({...membership, status: 'cancelled'});
  };
  window.confirm = () => true;
  window.eval(asset('pay/coaching/membership.js'));
  await waitFor(() => assert.match(el('coaching-status').textContent, /did not go through/));
  assert.match(el('coaching-continue').textContent, /^TEST/);
  const form = el('coaching-card-form');
  form.elements.region.value = 'QC';
  form.elements.consent.checked = true;
  form.dispatchEvent(new window.Event('submit', {cancelable: true}));
  await waitFor(() => assert.match(el('coaching-status').textContent, /unavailable in Québec/));
  assert.deepEqual(requests, ['status']);

  form.elements.region.value = 'ON';
  form.dispatchEvent(new window.Event('submit', {cancelable: true}));
  await waitFor(() => assert.equal(typeof onToken, 'function'));
  await onToken('fixture-token');
  assert.match(el('coaching-status').textContent, /active/);
  el('coaching-cancel').click();
  await waitFor(() => assert.match(el('coaching-status').textContent, /cancelled/));
  assert.deepEqual(requests, ['status', 'checkout', 'charge', 'cancel']);
});

test('missing province explains checkout hold, saves only the verified state and requires a separate managed plan selection', async t => {
  const {window} = new JSDOM(asset('portal/index.html'), {url:origin+'/portal/',runScripts:'outside-only'});
  t.after(()=>window.close());
  const {document}=window;
  const section=document.getElementById('coaching-membership-section');
  const create=document.getElementById('coaching-membership-create');
  const contact={id:'canadian',country:'Canada',state:null};
  const writes=[];
  let canEdit=false;
  const open=()=>document.dispatchEvent(new window.CustomEvent('ra:contact-opened',{detail:{contact}}));
  window.RA_PORTAL={
    currentUserId:()=> 'editor',hasPermission:key=>key!=='crm.manage'||canEdit,
    openContact:async id=>{assert.equal(id,contact.id);contact.state='ON';open();},
    authClient:{
      auth:{getSession:async()=>({data:{session:{access_token:'fixture'}}})},
      from:table=>{
        assert.equal(table,'contacts');
        return {
          update(values){writes.push(structuredClone(values));return this;},
          eq(key,value){assert.equal(value,contact[key]);return this;},
          is(key,value){assert.equal(key,'state');assert.equal(value,null);return this;},
          select(fields){assert.equal(fields,'id,state');return this;},
          maybeSingle:async()=>({data:{id:contact.id,state:'ON'}}),
        };
      },
    },
  };
  window.fetch=async url=>{
    if(url.endsWith('/staff-list'))return Response.json([]);
    writes.push(url);
    throw Error('Unexpected payment request');
  };
  window.eval(asset('portal/portal-coaching-membership.js'));
  open();
  await waitFor(()=>assert.match(section.textContent,/Ask a staff member/));
  assert.equal(create.disabled,true);
  assert.equal(section.querySelector('select'),null);
  canEdit=true;
  open();
  await waitFor(()=>assert.ok(section.querySelector('select')));
  const select=section.querySelector('select');
  const save=[...section.querySelectorAll('button')].find(b=>b.textContent==='Save province');
  assert.equal(select.value,'');
  assert.equal(save.disabled,true);
  select.value='QC';
  select.dispatchEvent(new window.Event('change'));
  assert.match(section.textContent,/unavailable in Québec/);
  assert.equal(create.disabled,true);
  select.value='ON';
  select.dispatchEvent(new window.Event('change'));
  save.click();
  await waitFor(()=>assert.equal(create.disabled,false));
  assert.deepEqual(writes,[{state:'ON'}]);
  assert.equal(section.querySelector('select'),null);
  create.click();
  assert.match(section.textContent, /Verify the primary membership/);
  let opens = 0;
  document.getElementById('client-billing-section').classList.remove('hidden');
  document.getElementById('client-billing-manage').onclick = () => {
    opens++;
    document.getElementById('client-billing-modal').setAttribute('aria-hidden', 'false');
  };
  create.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(opens, 1);
  assert.match(document.getElementById('client-billing-form-status').textContent, /Monthly Coaching Membership at CAD \$99/);
  assert.deepEqual(writes,[{state:'ON'}]);
  contact.state='Québec';
  open();
  await waitFor(()=>assert.match(section.textContent,/unavailable in Québec/));
  assert.equal(create.disabled,true);
  assert.equal(section.querySelector('select'),null);
});

test('only the isolated managed preview omits legacy listing and never opens a separate checkout', async t => {
  for (const [verified, environment, hostMatches] of [
    [true, 'staging', true], [false, 'staging', true], [true, 'staging', false], [true, 'production', true],
  ]) {
    const {window} = new JSDOM(asset('portal/index.html'), {url: origin + '/portal/', runScripts: 'outside-only'});
    t.after(() => window.close());
    const {document} = window;
    const el = id => document.getElementById(id);
    const requests = [];
    let opened = 0;
    window.RVA_PUBLIC_CONFIG = {managedBillingOnly: verified};
    window.RVA_ENV = {environment, paymentMode: 'synthetic', allowedOrigins: hostMatches ? [origin] : []};
    window.RA_PORTAL = {
      hasPermission: () => true,
      authClient: {auth: {getSession: async () => ({data: {session: {access_token: 'fixture'}}})}},
    };
    window.fetch = async url => {
      requests.push(url);
      return Response.json({error: 'payments_unavailable'}, {status: 503});
    };
    el('client-billing-section').classList.remove('hidden');
    el('client-billing-manage').onclick = () => { opened++; };
    window.eval(asset('portal/portal-coaching-membership.js'));
    document.dispatchEvent(new window.CustomEvent('ra:contact-opened', {
      detail: {contact: {id: 'synthetic', country: 'CA', state: 'AB'}},
    }));
    await new Promise(resolve => setImmediate(resolve));
    const create = el('coaching-membership-create');
    create.click();
    if (verified && environment === 'staging' && hostMatches) {
      assert.equal(opened, 1);
      assert.deepEqual(requests, []);
      assert.match(el('coaching-membership-status').textContent, /Monthly Coaching Membership at CAD \$99/);
      window.RA_PORTAL.hasPermission = key => key !== 'finance.view';
      create.click();
      assert.equal(opened, 1);
    } else {
      assert.equal(create.disabled, true);
      assert.equal(opened, 0);
      assert.deepEqual(requests, ['/api/payments/coaching/staff-list']);
    }
  }
});
