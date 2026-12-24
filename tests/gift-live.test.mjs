import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID, createHmac} from 'node:crypto';
import {
  giftCodeDigest, recordGiftEvent, reserveGiftCredit, reserveGiftReversal, dispatchGiftNotice,
} from '../netlify/functions/_shared/gift-live.mjs';

const code = 'RVA-ABCD-EFGH-JKLM-NPQR';
const cardTx = '1111111111';
const processor = '8520429';
const merchant = '1373228';
const signing = 'offline-signature-fixture';
function environment(overrides = {}) {
  const values = {
    CONTEXT: 'production', RVA_PAYMENTS_ORIGIN: 'https://revitalizedacademy.com',
    RVA_PAYMENTS_SUPABASE_URL: 'https://voalfpxiyznnqfcqcymd.supabase.co',
    RVA_PAYMENT_GATEWAY: 'nmi', RVA_PAYMENTS_MODE: 'live', RVA_PAYMENTS_ENABLED: 'true',
    RVA_NMI_LIVE_MERCHANT_ID: merchant, RVA_NMI_LIVE_CAD_PROCESSOR_ID: processor,
    RVA_NMI_LIVE_WEBHOOK_SIGNING_KEY: signing, RVA_NMI_LIVE_API_KEY: 'offline-api-fixture',
    RVA_NMI_LIVE_TOKENIZATION_KEY: 'offline-public-fixture', RESEND_API_KEY: 'offline-mail-fixture',
    REVITALIZED_EMAIL_FROM: 'billing@example.invalid', ...overrides,
  };
  return {get: name => values[name]};
}

function fixture(status = 'issued') {
  const id = randomUUID();
  const order = {
    id, reference: 'gift-' + id, version: 7, status, amount_cents: 10000,
    provider_mode: 'live', currency: 'CAD', transaction_id: cardTx, hold: null, reversal: null,
    consent_at: '2026-01-04T10:23:05Z', purchaser_email: 'buyer@example.invalid',
    recipient_email: 'recipient@example.invalid', card: status === 'pending' ? null : {
      order_id: id, status: 'active', currency: 'CAD', initial_amount_cents: 10000,
      balance_cents: 10000, code_hash: giftCodeDigest(code), code_last4: 'NPQR',
    },
  };
  const proof = {
    test_mode: false, merchant_id: merchant, processor_id: processor, transaction_id: cardTx,
    order_id: order.reference, amount_cents: 10000, currency: 'CAD', operation: 'sale',
    success: true, condition: 'pendingsettlement', settled: false, checked_at_ms: Date.now(),
  };
  const calls = [];
  // A local model of the required compare-and-swap contract; no external I/O.
  const store = {async commitOnce(cmd) {
    if (cmd.expected_version !== 7 + calls.length ||
        calls.some(c => c.idempotency_key === cmd.idempotency_key)) return false;
    calls.push(cmd);
    return true;
  }};
  return {order, store, env: environment(), proof, calls, lookup: async id => {
    assert.equal(id, proof.transaction_id);
    return proof;
  }};
}

function notification(f, operation = 'sale', changes = {}) {
  const {order, proof} = f;
  const body = {
    transaction_id: proof.transaction_id, order_id: order.reference, transaction_type: 'cc',
    currency: 'CAD', merchant_id: merchant, processor_id: processor, features: {is_test_mode: false},
    action: {action_type: operation, amount: '100.00', response_code: '100'}, ...changes,
  };
  const raw = Buffer.from(JSON.stringify({
    event_type: 'transaction.' + operation + '.success', event_id: randomUUID(), event_body: body,
  }));
  const mac = createHmac('sha256', signing).update('nonce.').update(raw).digest('hex');
  return {...f, raw, signature: 't=nonce,s=' + mac};
}

test('a signed funding event and independent exact Query permit one issue and two notices', async () => {
  const f = fixture('pending');
  const event = notification(f);
  const results = await Promise.allSettled([recordGiftEvent(event), recordGiftEvent(event)]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].action, 'issue');
  assert.equal(f.calls[0].signed_amount_cents, 10000);
  assert.deepEqual(f.calls[0].notices, ['recipient', 'buyer']);
  assert.doesNotMatch(JSON.stringify(f.calls), /offline-|example.invalid/);
});

test('wrong origin, deployment, mode, processor or account fail before a funding claim', async () => {
  for (const env of [
    {CONTEXT:'deploy-preview'}, {RVA_PAYMENTS_ORIGIN:'https://example.invalid'},
    {RVA_PAYMENTS_SUPABASE_URL:'https://example.invalid'}, {RVA_PAYMENTS_MODE:'sandbox'},
    {RVA_PAYMENTS_ENABLED:'false'}, {RVA_NMI_LIVE_CAD_PROCESSOR_ID:''},
    {RVA_NMI_LIVE_MERCHANT_ID:'none'}, {RVA_NMI_LIVE_WEBHOOK_SIGNING_KEY:'offline-api-fixture'},
  ]) {
    const f = fixture('pending');
    await assert.rejects(recordGiftEvent({...notification(f), env:environment(env)}));
    assert.equal(f.calls.length, 0);
  }
});

test('bad signatures, spoofed payment data and failed events never reach lookup', async () => {
  const f = fixture('pending');
  let reads = 0;
  f.lookup = async () => { reads++; return f.proof; };
  for (const message of [
    {...notification(f), signature:'invalid'},
    notification(f, 'sale', {features:{is_test_mode:true}}),
    notification(f, 'sale', {currency:'USD'}),
    notification(f, 'sale', {order_id:'gift-' + randomUUID()}),
    notification(f, 'sale', {merchant_id:'999'}),
    notification(f, 'sale', {transaction_id:'222222'}),
    notification(f, 'sale', {action:{action_type:'sale', amount:'100', response_code:'201'}}),
    notification(f, 'sale', {action:{action_type:'sale', amount:'99'}}),
    notification(f, 'void'),
  ]) await assert.rejects(recordGiftEvent(message));
  assert.equal(reads, 0);
  assert.equal(f.calls.length, 0);
});

test('a signature alone cannot fund a gift when the independent Query diverges', async () => {
  for (const delta of [
    {test_mode:true}, {merchant_id:'999'}, {processor_id:'999'}, {currency:'USD'},
    {amount_cents:1}, {transaction_id:'333'}, {original_transaction_id:'444'}, {order_id:'other'},
    {operation:'refund'}, {success:false}, {condition:'pending'}, {condition:'complete',settled:false},
    {checked_at_ms: Date.now()-60_000}, {checked_at_ms: undefined},
  ]) {
    const f = fixture('pending');
    await assert.rejects(recordGiftEvent({...notification(f),lookup: async () => ({...f.proof,...delta})}));
    assert.equal(f.calls.length, 0);
  }
});

test('only an unused, unheld card can be frozen for its original full funding amount', async () => {
  for (const operation of ['refund','void']) {
    const f = fixture();
    if (operation === 'refund') Object.assign(f.proof, {condition:'complete',settled:true});
    await assert.rejects(reserveGiftReversal({...f,operation:operation === 'refund' ? 'void' : 'refund'}));
    f.order.card.balance_cents--;
    await assert.rejects(reserveGiftReversal({...f,operation}));
    f.order.card.balance_cents++;
    f.order.hold = 'held';
    await assert.rejects(reserveGiftReversal({...f,operation}));
    f.order.hold = null;
    await reserveGiftReversal({...f,operation});
    await assert.rejects(reserveGiftReversal({...f,operation}));
    assert.equal(f.calls.length, 1);
    assert.equal(f.calls[0].action, 'freeze');
    assert.equal(f.calls[0].amount_cents, f.order.amount_cents);
    assert.equal(f.calls[0].original_id, cardTx);
    assert.equal(f.calls[0].notices, undefined);
  }
});

test('reversals require an original-card binding, prior freeze, signed event and Query', async () => {
  for (const operation of ['refund','void']) {
    const f = fixture('reversing');
    const id = operation === 'void' ? cardTx : '2222222';
    Object.assign(f.proof, {operation,transaction_id:id,original_transaction_id:'333333'});
    f.order.reversal = {operation,original_id:cardTx,transaction_id:id};
    const message = notification(f, operation);
    await assert.rejects(recordGiftEvent(message));
    f.order.card.status = 'frozen';
    await assert.rejects(recordGiftEvent(message));
    f.proof.original_transaction_id = cardTx;
    await recordGiftEvent(message);
    await assert.rejects(recordGiftEvent(message));
    assert.equal(f.calls.length, 1);
    assert.equal(f.calls[0].signed_amount_cents, -10000);
    assert.deepEqual(f.calls[0].notices, [operation]);
  }
});

function redemption(f, due_cents = 9900) {
  const checkout = {type:'invoice',id:randomUUID(),currency:'CAD',provider_mode:'live',status:'due',due_cents};
  return {...f,code,checkout,acceptedCents:Math.min(due_cents,10000),consent:true};
}

test('two checkout sessions cannot redeem the same version', async () => {
  const f = fixture();
  const results = await Promise.allSettled([reserveGiftCredit(redemption(f)), reserveGiftCredit(redemption(f))]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].action, 'redeem');
  assert.equal(f.calls[0].credit_cents, 9900);
  assert.equal(f.calls[0].remainder_cents, 0);
  assert.equal(JSON.stringify(f.calls).includes(code), false);
});

test('a new enrollment with a positive remainder reserves credit without spending it', async () => {
  const r = redemption(fixture(), 26700);
  r.checkout.type = 'enrollment';
  assert.deepEqual(await reserveGiftCredit(r), {credit_cents:10000,remainder_cents:16700});
  assert.equal(r.calls[0].action, 'hold');
});

test('stale quote, wrong currency, missing consent, invalid code and reversal all block redemption', async () => {
  const r = redemption(fixture());
  for (const delta of [
    {acceptedCents:100}, {consent:false}, {code:'RVA-ABCD-EFGH-JKLM-NPQS'},
    {checkout:{...r.checkout,currency:'USD'}}, {checkout:{...r.checkout,status:'paid'}},
    {order:{...r.order,status:'reversing'}}, {order:{...r.order,hold:'held'}},
  ]) await assert.rejects(reserveGiftCredit({...r,...delta}));
  assert.equal(r.calls.length, 0);
});

function outbox() {
  const f = fixture();
  f.order.notices = {buyer:'queued',recipient:'queued'};
  f.order.purchaser_email = f.order.recipient_email;
  f.accepted = [];
  f.store.markAccepted = async key => { f.accepted.push(key); return true; };
  f.mails = [];
  f.fetcher = async (url, options) => {
    assert.equal(url, 'https://api.resend.com/emails');
    assert.equal(options.redirect, 'error');
    f.mails.push({key:options.headers['Idempotency-Key'], ...JSON.parse(options.body)});
    return Response.json({id:'offline-accepted'});
  };
  return f;
}

test('independent buyer and recipient notices use the shared brand and only one private code', async () => {
  const f = outbox();
  await dispatchGiftNotice({...f,kind:'buyer',code});
  f.order.version++;
  await dispatchGiftNotice({...f,kind:'recipient',code});
  f.order.version++;
  await assert.rejects(dispatchGiftNotice({...f,kind:'recipient',code}));
  assert.equal(f.mails.length, 2);
  assert.notEqual(f.accepted[0], f.accepted[1]);
  for (const mail of f.mails) {
    assert.ok(f.accepted.includes(mail.key));
    assert.deepEqual(mail.to, ['recipient@example.invalid']);
    assert.equal(mail.text, '');
    assert.ok(mail.html.includes('https://revitalizedacademy.com/assets/images/revitalized-logo-dark-approved-v69.png'));
    assert.match(mail.html, /CA\$100\.00/);
    assert.doesNotMatch(mail.html, /TEST|offline-|1111111111|href=|[Pp]rocessor|[Mm]erchant/);
    assert.doesNotMatch(mail.subject, /RVA-|TEST/);
  }
  assert.equal(f.mails[0].html.includes(code), false);
  assert.equal(f.mails[1].html.includes(code), true);
  assert.equal(JSON.stringify(f.calls).includes(code), false);
});

test('uncertain mail keeps its reservation and a replay cannot dispatch or mark acceptance', async () => {
  const f = outbox();
  let sends = 0;
  f.fetcher = async () => { sends++; throw Error('transport timeout'); };
  await assert.rejects(dispatchGiftNotice({...f,kind:'recipient',code}));
  f.order.version++;
  await assert.rejects(dispatchGiftNotice({...f,kind:'recipient',code}));
  assert.equal(sends, 1);
  assert.deepEqual(f.accepted, []);
});

test('invalid code, stale mail, duplicate recipients, and unconfirmed reversal suppress dispatch', async () => {
  const f = outbox();
  await assert.rejects(dispatchGiftNotice({...f,kind:'recipient',code:'RVA-ABCD-EFGH-JKLM-NPQS'}));
  f.order.notices.recipient = 'accepted';
  await assert.rejects(dispatchGiftNotice({...f,kind:'recipient',code}));
  f.order.notices.void = 'queued';
  await assert.rejects(dispatchGiftNotice({...f,kind:'void'}));
  f.order.purchaser_email += ',other@example.invalid';
  await assert.rejects(dispatchGiftNotice({...f,kind:'buyer'}));
  assert.equal(f.calls.length, 0);
  assert.equal(f.mails.length, 0);
});

test('only a reconciled reversal with cancelled credit permits the matching buyer receipt', async () => {
  for (const kind of ['refund','void']) {
    const f = outbox();
    f.order.purchaser_email = 'buyer@example.invalid';
    f.order.notices[kind] = 'queued';
    f.order.status = kind === 'void' ? 'voided' : 'refunded';
    f.order.reversal = {operation:kind,transaction_id:'2222222',original_id:cardTx,signed_amount_cents:-10000};
    await assert.rejects(dispatchGiftNotice({...f,kind}));
    Object.assign(f.order.card, {balance_cents:0,status:'voided'});
    await dispatchGiftNotice({...f,kind});
    assert.equal(f.mails.length, 1);
    assert.deepEqual(f.mails[0].to, ['buyer@example.invalid']);
    assert.match(f.mails[0].subject, kind === 'void' ? /Void confirmation/ : /Refund receipt/);
    assert.equal(f.mails[0].html.includes(code), false);
  }
});
