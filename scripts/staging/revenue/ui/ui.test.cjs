'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {JSDOM} = require('jsdom');
const {join} = require('node:path');
const {readFileSync} = require('node:fs');
const source = name => readFileSync(join(__dirname, name), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));

function sample(audience = 'founder') {
  const r = {
    audience, period:'month', start:'2026-12-01', end:'2026-12-31', currency:'CAD',
    failed_count:8, recovered_count:3, issued_count:7, issued_cents:98100,
    paid_count:4, paid_cents:83100, outstanding_count:8, outstanding_cents:95100
  };
  return audience === 'founder' ? Object.assign(r, {
    gross_cents:113000, refund_cents:10000, void_cents:500, net_cents:102500,
    signups:9, renewal_count:8, renewal_cents:79200, recovered_cents:29700,
    plans:[1,3,6,12].map((months,i)=>({months,price_cents:[9900,26700,47400,82800][i],active:i+2}))
  }) : r;
}

function page(t, first = sample()) {
  const dom = new JSDOM(source('index.html'), {url:'https://local.invalid/portal/revenue/', runScripts:'outside-only'});
  t.after(() => dom.window.close());
  const w = dom.window;
  const el = id => w.document.getElementById(id);
  const calls = [];
  const reply = {report:first};
  w.fetch = async(url, options) => {
    const op = url.split('/').at(-1);
    assert.equal(url, '/api/revenue/' + op);
    assert.equal(options.credentials, 'omit');
    assert.equal(options.cache, 'no-store');
    assert.equal(options.redirect, 'error');
    assert.equal(options.method,'POST');
    assert.equal(options.headers.Authorization, op==='login' ? undefined : 'Bearer synthetic_session');
    calls.push({op, body:JSON.parse(options.body)});
    const body = await (op ==='login' ? {token:'synthetic_session'} : op ==='logout' ? {} : reply.report);
    return {ok:!body.error, status:body.error || 200, json:async()=>body};
  };
  w.eval(source('report.js'));
  async function login(email='example@revenue-test.invalid') {
    el('email').value = email;
    el('password').value = 'offline-fixture';
    el('credentials').dispatchEvent(new w.Event('submit',{cancelable:true}));
    await tick();
  }
  async function date(value) {
    el('date').value = value;
    el('date').dispatchEvent(new w.Event('input'));
    el('date').dispatchEvent(new w.Event('change'));
    await tick();
  }
  return {w,el,calls,reply,login,date,content:()=>el('results').textContent};
}

test('founder sees the four plans, adjustments, renewal, invoice and recovery figures', async t=>{
  const {w,el,calls,login,content} = page(t);
  assert.equal(content(),'');
  await login();
  assert.deepEqual(calls.map(c=>c.op),['login','report']);
  assert.deepEqual(calls[1].body,{period:'month',date:'2026-12-26'});
  assert.equal(el('workspace').hidden,false);
  for (const line of ['CA$1,025.00','CA$1,130.00','CA$100.00','Voids','CA$5.00','Active at close14',
    'New sign-ups9','Monthly · $99','3 months · $267','6 months · $474','12 months · $828',
    'Renewals collected8CA$792.00','Recoveries3CA$297.00','Failed attempts8','Outstanding8CA$951.00'])
    assert.ok(content().includes(line), line);
  assert.equal(w.document.querySelectorAll('meter').length,4);
  assert.equal(el('password').value,'');
  assert.equal(w.localStorage.length + w.sessionStorage.length,0);
  assert.ok(!w.document.body.textContent.includes('synthetic_session'));
  el('sign-out').click();
  assert.equal(content(),'');
  assert.equal(el('workspace').hidden,true);
  assert.equal(calls.at(-1).op,'logout');
});
test('limited staff sees invoices and incident counts only, and malformed staff responses fail closed', async t=>{
  const {el,login,reply,content} = page(t,sample('staff'));
  await login();
  assert.match(content(),/Outstanding8CA\$951.00/);
  assert.match(content(),/Failed attempts8Recoveries3/);
  assert.doesNotMatch(content(),/sign-ups|Gross|Net revenue|renewal|297|Subscriptions/i);
  reply.report = {...sample('staff'),gross_cents:77};
  el('refresh').click();
  assert.equal(content(),'');
  await tick();
  assert.equal(content(),'');
  assert.match(el('error').textContent,/unavailable/);
});
test('week starts Monday and adjacent periods cross UTC month and year boundaries', async t=>{
  const {el,login,calls,reply,date,content} = page(t);
  await login();
  reply.report = {...sample(),period:'week',start:'2026-12-21',end:'2026-12-27'};
  el('week').click();
  assert.equal(content(),'');
  await tick();
  assert.match(content(),/Gross/);
  assert.equal(el('week').getAttribute('aria-pressed'),'true');
  reply.report = {...reply.report,start:'2026-12-28',end:'2027-01-03'};
  el('next').click();
  await tick();
  assert.deepEqual(calls.at(-1).body,{period:'week',date:'2027-01-02'});
  assert.match(content(),/Gross/);
  reply.report = {...sample(),period:'day',start:'2027-01-02',end:'2027-01-02'};
  el('day').click();
  await tick();
  assert.match(content(),/Gross/);
  await date('2028-03-31');
  el('month').click();
  reply.report = {...sample(),start:'2028-02-01',end:'2028-02-29'};
  el('previous').click();
  await tick();
  assert.deepEqual(calls.at(-1).body,{period:'month',date:'2028-02-29'});
  assert.match(content(),/Gross/);
  const before=calls.length;
  await date('');
  assert.equal(content(),'');
  assert.equal(calls.length,before);
  assert.match(el('error').textContent,/Choose a date/);
});
test('denials and delayed responses cannot restore stale totals or display error details', async t=>{
  const {el,login,reply,content,w} = page(t);
  await login();
  let complete;
  reply.report = new Promise(resolve=>{complete=resolve;});
  el('refresh').click();
  await tick();
  assert.equal(content(),'');
  assert.equal(el('results').getAttribute('aria-busy'),'true');
  reply.report = {error:403,detail:'sensitive details'};
  el('refresh').click();
  await tick();
  complete(sample());
  await tick();
  assert.equal(el('workspace').hidden,true);
  assert.equal(content(),'');
  assert.ok(!w.document.body.textContent.includes('sensitive details'));
});
test('synthetic identities only, inaccessible or inconsistent data yields no report',async t=>{
  const {el,calls,login,reply,content} = page(t);
  await login('someone@example.invalid');
  assert.equal(calls.length,0);
  await login();
  for (const patch of [{currency:'USD'},{net_cents:1},{audience:'other'},{gross_cents:-1},
    {plans:[]},{extra:'private'}, {end:'2027-01-01'}, {failed_count:null}, {error:500}]) {
    reply.report = {...sample(), ...patch};
    el('refresh').click();
    await tick();
    assert.equal(content(),'');
    assert.match(el('error').textContent,/unavailable/);
  }
});
test('zero balances show a distinct empty state, and pagehide clears session information', async t=>{
  const data=sample('staff');
  for(const key of Object.keys(data)) if(typeof data[key]==='number')data[key]=0;
  const {el,login,content,w} = page(t,data);
  await login();
  assert.match(content(),/No activity/);
  w.dispatchEvent(new w.Event('pagehide'));
  assert.equal(el('workspace').hidden,true);
  assert.equal(content(),'');
});
