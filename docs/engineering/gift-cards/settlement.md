# Gift card settlement in TEST

## What ran locally

Two independent CAD checkout scenarios ran through the preview gift card, payment and NMI webhook handlers against disposable PostgreSQL 17 databases with the two invoice migrations from billing PR #336. The handlers executed real SQL RPCs as `service_role`. The fixtures supplied the preview environment, synthetic identities, a signed enrollment, a Collect.js token, NMI sale and vault responses, and a local email outbox. They intercepted every network call and required `test_mode=enabled` for every NMI sale. No card was charged and no email left the test process. These checks do not establish hosted webhook delivery, merchant authorization or inbox delivery.

Each purchase started with one CAD 100 order. The simulated sale returned `pending` with no outgoing messages. The test signed a TEST sale notification with a fixture key and delivered it twice. The order became `issued` once, with one buyer message and one recipient message. The recipient code returned an `active` CAD 100 balance. Replaying the payment notifications after settlement produced no additional gift debit.

| Trace | Step | Simulated NMI sale (CAD) | Gift ledger entry | Change (cents) | Balance (cents) |
| --- | --- | ---: | --- | ---: | ---: |
| A | Purchase | 100.00 | `issue_purchase` / order | +10,000 | 10,000 |
| A | First monthly installment of CAD 89 | None | `redeem` / enrollment | −8,900 | 1,100 |
| A | Sent member invoice for CAD 30 | 19.00 | `redeem` / invoice | −1,100 | 0 |
| B | New purchase | 100.00 | `issue_purchase` / order | +10,000 | 10,000 |
| B | Three months prepaid at CAD 267 | 167.00 | `redeem` / enrollment | −10,000 | 0 |

In **A**, the enrollment returned `paid` without a card attempt or a vault. The signed member passed `public.member_paid_access_allowed()`. The payment schedule remains in force with `payment_method_required` for future billing. The staff create and send handlers produced the next invoice link in the local outbox. Its checkout returned `paid` and `paid_cents = 3000`. The gift ended `fully_redeemed`.

A separate rerun of A recorded CAD 10 externally before the invoice checkout. The payer saw CAD 10 already paid. The remaining CAD 20 split into CAD 11 gift and CAD 9 simulated NMI. The final amount paid stayed CAD 30.

In **B**, the enrollment returned `paid`, recurring billing became `active` with a simulated vault, and the signed member passed the same paid-access check. The gift ended `fully_redeemed`. A separate database test verified that the next renewal claim was for the full CAD 89.

## Settlement and reconciliation

The checkout applies the lesser of the available balance and the installment due, in the same currency. A split consumes the entire available gift balance. Only full coverage can leave a positive balance for a later checkout. Quotes reserve nothing. Completion verifies both amounts again under lock. A definitive decline releases the hold. An uncertain sale keeps the hold pending reconciliation, so a second checkout cannot spend the same funds.

On the baseline invoice workflow, staff see `payment_received` after settlement, then reconcile the ledger and mark the invoice paid. A fully covered invoice can reconcile without an NMI transaction. The #336 invoice snapshot derives `paid` from its recorded receipts. Only the card-funded portion can be reversed through NMI. The shared SQL summary includes card and gift payments. Each preview handler adds external receipts once using the authorized invoice details.

The installed enrollment scheduler supports a monthly renewal after the first term. Gift checkout declines an explicitly different recurring interval in the signed enrollment. The three-month initial prepayment still schedules the next monthly payment after three months.

Two additional #336 database checks exercised a sent CAD 100 invoice with CAD 10 recorded externally, a stale quote rejected with `invoice_amount_changed`, and a fresh claim for CAD 25 gift plus CAD 65 NMI. The staff snapshot totaled CAD 100 across three methods and blocked voids and further external receipts. Unsent and void invoices rejected checkout. A separate fully covered invoice had no provider attempt or reversible charge. The #336 custom invoice route limits these checks to CAD in sandbox. USD coverage comes from isolated fixtures on the baseline schema.

## Repeat the local checks

From the repository root with dependencies installed, use an isolated PostgreSQL 17 server on loopback with pgvector available. Set `RVA_LOCAL_PGPORT` to its port. The database runner creates and drops a unique test database. The local run passed 75 database tests on the baseline plus 57 migrations, and 39 handler tests.

```bash
export PGOPTIONS='-c timezone=UTC' TZ=UTC
node scripts/test-payment-database.cjs \
  tests/backend/payments-v1.test.cjs tests/backend/gift-card-ledger.test.cjs \
  tests/backend/gift-card-purchase.test.cjs tests/backend/nmi-sandbox.test.mjs \
  tests/backend/coaching-membership.test.cjs
node --test tests/gift-card-redemption.test.mjs tests/payments-v1.test.mjs
```

For a focused #336 compatibility check, run the following in Bash with the same environment and the pinned billing commit already available locally. This uses the existing checkout fixtures and streams only the two invoice migrations into a temporary copy of the test runner. It exercises enrollment and invoice settlement directly in SQL. The webhook and mail traces above were separate handler simulations.

```bash
(
  set -euo pipefail
  export GIT_NO_LAZY_FETCH=1
  billing=3f6cc92222c5c22e00d9b1d374e680c0706c0a00
  tmp=$(mktemp -d)
  trap 'rm -rf -- "$tmp"' EXIT
  mkdir -p "$tmp"/{scripts,supabase/migrations,tests/backend}
  cp scripts/test-payment-database.cjs "$tmp/scripts/"
  cp supabase/migrations/*.sql "$tmp/supabase/migrations/"
  for name in 20261214122803_nmi_invoice_reversal_audit.sql 20261214122841_rva_billing_invoices.sql; do
    git show "$billing:supabase/migrations/$name" > "$tmp/supabase/migrations/$name"
  done
  export NODE_PATH="$PWD/node_modules" RVA_PAYMENT_TEST_FIXTURES="$tmp"
  cp tests/backend/platform.sql supabase/baselines/2026-09-26/schema.sql "$tmp/"
  suite="$tmp/tests/backend/payments-v1.test.cjs"
  # The billing overlay requires a staff reason for the simulated reversal.
  sed "s/'reversal_claim', {/'reversal_claim', {reason: 'Test reversal',/" \
    tests/backend/payments-v1.test.cjs > "$suite"
  cat >> "$suite" <<'JS'
test('billing overlay combines three payment methods once', async () => {
  const gift = await checkoutGift(2500);
  const {id} = await invoiceDraft({
    line_items: [{description: 'TEST', amount_cents: 10000}], due_date: '2026-12-31',
  });
  const {token_hash} = await sendInvoice(id);
  const input = {token_hash, provider_mode: 'sandbox', consent_version: 'payments-v1',
    gift_code_hash: gift.gift_code_hash, gift_applied_cents: 2500,
    invoice_amount_cents: 10000, gift_due_cents: 7500};
  assert.equal((await nmiCheckout('gift-quote', input)).gift_card.due_cents, 7500);
  await invoice('external', {invoice_id: id, nonce: randomUUID(),
    amount_cents: 1000, received_date: '2026-12-01', method_note: 'Fixture'});
  async function checkSummary(expected) {
    const summary = await service('summary', {token_hash});
    assert.equal(summary.product, 'custom');
    assert.equal(summary.gift_card_invoice_details, true);
    assert.equal(summary.paid_cents, expected);
    const details = await invoice('public_details', {token_hash});
    assert.equal(details.external_paid_cents, 1000);
  }
  await checkSummary(0);
  await assert.rejects(nmiCheckout('claim', input), /invoice_amount_changed/);
  const {attempt} = await nmiCheckout('claim', {
    ...input, invoice_amount_cents: 9000, gift_due_cents: 6500,
  });
  assert.equal(attempt.amount_cents, 6500);
  await nmiLedgerCommand('outcome', nmiOutcome(attempt, 'paid', '86001'));
  await checkSummary(9000);
  const [paid] = await invoice('list', {contact_id: contact});
  assert.equal(paid.status, 'paid');
  assert.equal(paid.ledger_paid_cents, 10000);
  assert.deepEqual(paid.payments.map(p => p.method).sort(), ['card', 'external', 'gift_card']);
  assert.equal(paid.can_void || paid.can_external, false);
});
JS
  node "$tmp/scripts/test-payment-database.cjs" \
    --test-name-pattern='gift card CAD prepayment|fully covered CAD prepayment|billing overlay' tests/backend/payments-v1.test.cjs
)
```
