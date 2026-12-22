const {test} = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {sendMatchedFirstReceipt, deliverFirstReceipt} =
  require('../netlify/nmi-billing-preview-functions/_shared/first-receipt.mts');
const {billingDelivery} = require('../netlify/nmi-billing-preview-functions/_shared/delivery.mts');
const payer='fixture@example.invalid', mailbox='only@example.invalid';
const bindings={key:'fixture',from:'academy@example.invalid'};
const paid={job:randomUUID(),currency:'CAD',cents:9900,cycle:1};

test('TEST receipt awaits a qualified mandate and a private capture, with one idempotency key per job', async () => {
  const originals=new Map();
  const transport=billingDelivery(payer,mailbox,[mailbox], async (url,opts) => {
    assert.equal(url,'https://api.resend.com/emails');
    const key=new Headers(opts.headers).get('idempotency-key');
    assert.equal(key,'rva-first-receipt-'+paid.job);
    const message=JSON.parse(opts.body);
    assert.deepEqual(message.to,[mailbox]);
    assert.equal(message.subject,'TEST · Membership payment receipt');
    assert.equal(message.text,'');
    assert.match(message.html,/revitalized-logo-dark-approved-v69\.png.*CA\$99\.00.*Membership payment · Cycle 1/s);
    assert.ok(!message.html.includes(paid.job));
    if(originals.has(key)) assert.deepEqual(originals.get(key),message);
    originals.set(key,message);
    return new Response('{}');
  });
  const queue=[null,paid,paid];
  for(let i=0;i<2;i++)assert.equal(await sendMatchedFirstReceipt(async()=>queue.shift(),transport,bindings,payer),true);
  assert.equal(originals.size,1);
});

test('no first-cycle delivery on a renewal, altered quote or invalid receipt job',async()=>{
  let calls=0;
  for(const invalid of [{cycle:2},{currency:'USD'},{cents:8900},{cents:94801},{cents:'26700'},{job:'invalid'},
    {cents:94800,cycle:2},{cents:94800,currency:'USD'},{cents:'94800'}]) {
    assert.equal(await sendMatchedFirstReceipt(async()=>({...paid,...invalid}),async()=>{calls++},bindings,payer),false);
  }
  assert.equal(calls,0);
});
test('each commissioned managed original uses its own branded Cycle 1 amount and job',async()=>{
  for (const cents of [10000,26700,47400,82800,94800]) {
    const receipt={...paid,cents,job:randomUUID()};
    const deliveries=[];
    const transport=billingDelivery(payer,mailbox,[mailbox],async(_,opts)=>{
      const message=JSON.parse(opts.body);
      assert.deepEqual(message.to,[mailbox]);
      assert.ok(message.html.includes('CA$'+(cents/100).toFixed(2)));
      assert.ok(message.html.includes('Cycle 1') && message.html.includes('TEST'));
      deliveries.push(new Headers(opts.headers).get('idempotency-key'));
      return new Response('{}');
    });
    assert.equal(await sendMatchedFirstReceipt(async()=>receipt,transport,bindings,payer),true);
    assert.deepEqual(deliveries,['rva-first-receipt-'+receipt.job]);
  }
});
test('annual delivery stays branded, confined to one approved inbox and idempotent by captured job',async()=>{
  const original={...paid,cents:94800,job:randomUUID()};
  const accepted=new Map();
  const transport=billingDelivery(payer,mailbox,[mailbox],async(url,options)=>{
    assert.equal(url,'https://api.resend.com/emails');
    const id=new Headers(options.headers).get('idempotency-key');
    assert.equal(id,'rva-first-receipt-'+original.job);
    const message=JSON.parse(options.body);
    assert.deepEqual(message.to,[mailbox]);
    assert.equal(message.subject,'TEST · Membership payment receipt');
    assert.equal(message.text,'');
    assert.match(message.html,/revitalized-logo-dark-approved-v69\.png.*CA\$948\.00.*Membership payment · Cycle 1/s);
    assert(!message.html.includes(original.job));
    if(accepted.has(id)) assert.deepEqual(accepted.get(id),message);
    accepted.set(id,message);
    return new Response('{}');
  });
  for(let i=0;i<2;i++) assert.equal(await sendMatchedFirstReceipt(async()=>original,transport,bindings,payer),true);
  assert.equal(accepted.size,1);
});
test('an unrelated payer cannot trigger the lookup or the mail transport',async()=>{
  const runtime={get:()=>payer};
  const env={get:()=>undefined,transport:()=>assert.fail('network')};
  assert.equal(await deliverFirstReceipt('event',env,runtime),false);
});
test('an ambiguous receipt transport never replays a payment or the message',async()=>{
  let requests=0;
  await assert.rejects(sendMatchedFirstReceipt(async()=>paid,async()=>{requests++;throw Error('timeout')},bindings,payer));
  assert.equal(requests,1);
});
