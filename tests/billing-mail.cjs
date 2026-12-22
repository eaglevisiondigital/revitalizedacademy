const {test} = require('node:test');
const assert = require('node:assert/strict');
const {JSDOM} = require('jsdom');
const {billingMail, sendBillingEmail, isTestBillingMail} = require('../netlify/functions/_shared/billing-mail.mjs');

const paid = {kind:'receipt', mode:'sandbox', currency:'CAD', cents:300, description:'Trial & coaching'};
const checkout = 'https://deploy-preview-350--revitalizedacademy.netlify.app/pay/' + 'x'.repeat(43);
const invoice = {...paid, kind:'invoice', checkout, lines:[{description:paid.description, amount_cents:300}], due:'2027-01-01'};
const check = {kind:'check', mode:'sandbox', reference:'test1234'};

for (const [data, title] of [
  [paid, 'Payment receipt'], [{...paid,copy:true}, 'Payment receipt'], [invoice,'Invoice'],
  [check,'Receipt delivery check'],
  [{...paid,kind:'membership',cycle:1},'Membership payment receipt'],
  [{...paid,kind:'membership',cycle:2},'Membership renewal receipt'],
  [{...paid,kind:'enrollment'},'Payment receipt'], [{...paid,kind:'webinar'},'Payment receipt'],
]) {
  test('branded billing envelope • ' + data.kind + ' • ' + (data.copy ? 'copy' : title), async () => {
    const calls = [];
    const mock = async (url, init) => {
      assert.equal(url,'https://api.resend.com/emails');
      assert.equal(init.headers['Idempotency-Key'],'stable');
      assert.equal(init.redirect,'error');
      calls.push(JSON.parse(init.body));
      return new Response('{}');
    };
    await sendBillingEmail(mock, {from:'academy@example.invalid',key:'test'}, 'stable','only@example.invalid',data);
    assert.equal(calls.length,1);
    const [mail] = calls;
    assert.deepEqual(mail.to,['only@example.invalid']);
    assert.equal(mail.text,'');
    assert.ok(isTestBillingMail(mail));
    assert.match(mail.subject,/^TEST · /);
    assert.doesNotMatch(mail.html,/processor|gateway|NMI|provider_|vault|transaction_id/i);
    for (const color of ['#154734','#FCF5EE','#B18845','#182920']) assert.ok(mail.html.includes(color));
    const {window} = new JSDOM(mail.html);
    const doc = window.document;
    assert.equal(doc.documentElement.lang,'en');
    assert.equal(doc.querySelector('h1').textContent,title);
    assert.equal(doc.querySelectorAll('img').length,1);
    assert.equal(doc.querySelector('img').alt,'ReVitalized Academy');
    assert.equal(doc.querySelector('table:not([role="presentation"])'),null);
    assert.equal(doc.querySelectorAll('a').length,data===invoice?1:0);
    if (data===invoice) assert.equal(doc.querySelector('a').href,checkout);
    if (data===check) assert.match(doc.body.textContent,/No payment was made/);
    else assert.match(doc.body.textContent,/CA\$3\.00/);
    if(data.copy) assert.match(doc.body.textContent,/No additional payment/);
    if(data.kind==='membership') assert.ok(mail.html.includes('Cycle '+data.cycle));
    window.close();
  });
}

test('notes and descriptions cannot add links, styles or markup', () => {
  const hostile = '<img src=x><a href="https://invalid.example">Bad</a><style>body{display:none}</style>';
  const {html} = billingMail({...invoice,note:hostile,lines:[{description:hostile,amount_cents:300}]});
  const {window} = new JSDOM(html);
  const doc = window.document;
  assert.equal(doc.querySelectorAll('img').length,1);
  assert.equal(doc.querySelectorAll('a').length,1);
  assert.equal(doc.querySelector('style'),null);
  assert.ok(doc.body.textContent.includes(hostile));
  window.close();
});

test('no default or unbranded transport and no delivery check on the live route', async () => {
  const bad = [undefined,'Old subject',{...check,reference:undefined},{...check,mode:'live'},
    {...paid,copy:true,mode:'live'}, {...paid,mode:undefined}, {...paid,kind:'other'},
    {...invoice,checkout:'https://outside.invalid/pay/'+'x'.repeat(43)}];
  let calls = 0;
  for (const data of bad) await assert.rejects(() => sendBillingEmail(async () => { calls++; },{},'id','test@example.invalid',data));
  assert.equal(calls,0);
  const {html,subject} = billingMail({...paid,mode:'live',currency:'USD'});
  assert.doesNotMatch(subject+html,/TEST/);
  assert.match(html,/US\$3\.00/);
  assert.match(html,/revitalized-logo-dark-approved-v69.png/);
});
