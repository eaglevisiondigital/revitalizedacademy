'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {JSDOM} = require('jsdom');

const origin = 'https://deploy-preview-457--revitalizedacademy.netlify.app';
const plans = {'1':9900,'3':26700,'6':47400,'12':82800};
const email = 'member-1234567890abcdef@recovery456.invalid';
const invoice_id = 'aaaaaaab-0000-4000-8000-000000000001';
const receipt_id = 'aaaaaaab-0000-4000-8000-000000000002';
const read = file => readFileSync(join(__dirname,file),'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
function page(t, path='/q/1/') {
  const dom = new JSDOM(read(path === '/event/' ? 'event.html' : 'index.html'),
    {url:origin + path,runScripts:'outside-only'});
  t.after(()=>dom.window.close());
  const w = dom.window, q = selector => w.document.querySelector(selector);
  const click = async selector => { q(selector).click(); await tick(); };
  const plan = path.split('/')[2];
  const current = {invoice_id,plan,can_save:true,agreement_ok:true,currency:'CAD',amount_cents:plans[plan],
    state:'open',card:{last4:'0101',version:1,expiry:'2030-02'},receipt_id:null};
  const handlers = {
    login:()=>({token:'fictional-auth'}),
    summary:()=>current,
    fields:()=>({mode:'sandbox',gateway:'nmi',tokenizationKey:'test-public-fields'}),
    replace:()=>{current.card={version:2,last4:'0202'};return {ok:true};},
    logout:()=>({ok:true}),
    pay:()=>{Object.assign(current,{receipt_id,state:'paid'});return {ok:true};},
  };
  const calls = [];
  const bodies = op=>calls.filter(row=>row.op===op).map(row=>row.body);
  w.fetch = async (url,request)=>{
    assert.ok(url.startsWith('/api/event/'));
    const op = url.slice('/api/event/'.length), body = JSON.parse(request.body);
    calls.push({op,body});
    assert.equal(request.method,'POST');
    assert.equal(request.credentials,'omit');
    assert.equal(request.redirect,'error');
    assert.equal(request.headers.Authorization,op==='login'?undefined:'Bearer fictional-auth');
    const data = await handlers[op](body);
    return {ok:!data.error,status:data.error||200,json:()=>data};
  };
  const login = async (address=email)=>{
    q('#email').value=address;
    q('#password').value='synthetic-test-only';
    await click('#start');
  };
  let collect;
  w.CollectJS={configure(args){collect=args;args.fieldsAvailableCallback();},startPaymentRequest(){}};
  const mount = async ()=>{
    await click('#storage');
    const tag=q('script[data-tokenization-key]');
    assert.equal(tag.src,'https://secure.nmi.com/token/Collect.js');
    tag.dispatchEvent(new w.Event('load'));
    await tick();
    assert.deepEqual(Object.keys(collect.fields),['ccnumber','ccexp','cvv']);
    await click('.nmi-card-entry button');
    return collect.callback;
  };
  if(path !== '/event/') w.eval(read('../../../../pay/nmi-card.js'));
  w.eval(read('checkout.js'));
  return {w,q,click,login,calls,current,bodies,handlers,mount};
}

test('short links and printable QR sheet use only exact canonical plan links without a session', async t=>{
  const picker=page(t,'/q/'),sheet=page(t,'/event/');
  const copied=[];
  sheet.w.navigator.clipboard={writeText:async text=>copied.push(text)};
  for (const p of [picker,sheet]) {
    assert.deepEqual([...p.w.document.querySelectorAll('a:not([hidden])')].map(a=>a.href),
      Object.keys(plans).map(id=>origin+'/q/'+id+'/'));
    assert.equal(p.calls.length,0);
  }
  for (const [id,amount] of Object.entries(plans)) {
    const article=sheet.q('a[href$="/q/'+id+'/"]').closest('article');
    assert.ok(article.textContent.includes('CA$'+amount/100));
    assert.equal(article.querySelector('img').src,origin+'/qr/'+id+'.png');
    article.querySelector('button').click();
    assert.equal(copied.at(-1),origin+'/q/'+id+'/');
  }
});

for (const [plan,cents] of Object.entries(plans)) test('confirmed saved method once for CAD '+cents/100, async t=>{
  const {q,calls,bodies,w,click,login}=page(t,'/q/'+plan+'/');
  assert.equal(calls.length,0);
  assert.equal(q('#total').textContent,'CA$'+cents/100);
  await login();
  assert.equal(q('#pay').disabled,true);
  await click('#pay');
  assert.equal(q('[data-tokenization-key]'),null);
  assert.deepEqual(calls.map(c=>c.op),['login','summary']);
  assert.equal(q('#password').value,'');
  await click('#authorize');
  const pay=q('#pay');
  pay.click(); pay.click();
  await tick();
  assert.deepEqual(bodies('pay'),[{invoice_id,plan,version:1,confirm:true}]);
  assert.match(q('#details').textContent,/Payment confirmed/);
  assert.ok(q('#details').textContent.includes(receipt_id));
  assert.equal(w.localStorage.length+w.sessionStorage.length,0);
  await click('#logout');
  assert.equal(q('#details').textContent,'');
});

test('new or replacement card needs two separate approvals and fresh summary before pay',async t=>{
  for(const existing of [true,false]){
    const {q,click,login,bodies,mount,current,handlers}=page(t);
    if(!existing) current.card=null;
    const version=existing?1:0;
    handlers.replace=()=>{current.card={version:version+1,last4:'0202'}; return {ok:true};};
    await login();
    if(existing) await click('#replace');
    assert.deepEqual(bodies('fields'),[]);
    const callback=await mount();
    await callback({token:'synthetic-token',ccnumber:'do-not-send'});
    assert.deepEqual(bodies('replace'),[{invoice_id,plan:'1',token:'synthetic-token',version,consent:true}]);
    assert.equal(q('#pay').disabled,true);
    assert.deepEqual(bodies('pay'),[]);
    assert.match(q('#details').textContent,/0202/);
    assert.equal(q('#replace'),null);
    await click('#authorize');
    await click('#pay');
    assert.equal(bodies('pay')[0].version,version+1);
  }
});

test('bad paths, real sign-in, wrong prices, stale plans and missing agreement never authorize payment',async t=>{
  for(const path of ['/q/2/','/q/1/?amount=1','/q/1/#member']){
    const p=page(t,path);
    assert.equal(p.q('#login').hidden,true);
    assert.equal(p.calls.length,0);
  }
  const p=page(t);
  await p.login('someone@example.org');
  assert.equal(p.calls.length,0);
  for(const changes of [{plan:'12'},{agreement_ok:false},{currency:'USD'},{amount_cents:1},
    {state:'review'},{state:'paid'},{state:'declined'},{state:'processing'},{card:{version:0,last4:'1234'}}]){
    const x=page(t);
    Object.assign(x.current,changes);
    await x.login();
    assert.equal(x.q('#pay,#storage,#replace'),null);
  }
});

test('live fields refused, stale callback dropped on logout and no replay after lost payment result',async t=>{
  const x=page(t);
  x.handlers.fields=()=>({mode:'live',gateway:'nmi',tokenizationKey:'invalid'});
  await x.login();
  await x.click('#replace');
  await x.click('#storage');
  assert.equal(x.q('[data-tokenization-key]'),null);
  const y=page(t);
  await y.login();
  await y.click('#replace');
  const callback=await y.mount();
  await y.click('#logout');
  await callback({token:'late'});
  assert.deepEqual(y.bodies('replace'),[]);
  const z=page(t);
  z.handlers.pay=()=>{throw Error('connection lost');};
  await z.login();
  await z.click('#authorize');
  await z.click('#pay');
  await z.click('#refresh');
  assert.equal(z.q('#pay'),null);
  assert.equal(z.bodies('pay').length,1);
  Object.assign(z.current,{state:'paid',receipt_id});
  await z.click('#refresh');
  assert.match(z.q('#details').textContent,/Payment confirmed/);
});

test('allow only the assigned invoice, single save and original plan after summary changes',async t=>{
  const p=page(t,'/q/12/');
  p.current.can_save=false;
  await p.login();
  assert.equal(p.q('#replace'),null);
  assert.ok(p.q('#pay'));
  p.current.invoice_id=receipt_id;
  await p.click('#refresh');
  assert.equal(p.q('#pay'),null);
  assert.equal(p.bodies('pay').length,0);
  const x=page(t,'/q/6/');
  x.handlers.replace=()=>{
    Object.assign(x.current,{plan:'3',amount_cents:26700});
    return {ok:true};
  };
  await x.login();
  await x.click('#replace');
  const callback=await x.mount();
  await callback({token:'synthetic-token'});
  assert.deepEqual(x.bodies('replace'),[{invoice_id,plan:'6',token:'synthetic-token',version:1,consent:true}]);
  assert.equal(x.q('#pay'),null);
});
