# Enrollment collection and staff adjustments

Draft for DT review, 31 December 2026. Release is on hold pending hosted verification.

## Staff use

| Task | Path | Result |
|---|---|---|
| Issue a signing invoice | Contact, Program & Next Steps, Create signing invoice. Also available under Invoices, Create enrollment invoice | Review the contract currency, confirm today's CAD per USD rate and source, create a draft, then use Send invoice. Review the amount again if the Toronto date changes. |
| Record a terminal signing payment | Contact, Invoices, Record signing receipt | Enter provider, reference, collection date, CAD collected and rate. Confirm the receipt. The amount must reconcile to US$10,000. No gateway call is made. |
| Invite a signed client without a claimed account | Program & Next Steps, Send Account Invitation | Confirm the current address. The private dispatcher sends a fresh account link. It does not reissue the contract. The client verifies the address and claims the account before using the app. |
| Resolve an out-of-order event | Contact, Enrollment adjustments, Open manual override | Choose the exact enrollment. Enter the adjustment and reason, inspect the preview, then confirm. History shows actor, time, action and reason. |
| Create a manual obligation | Set payment schedule | One row is one payment. Multiple rows are dated installments. Their sum must equal the outstanding amount. External receipts reduce the oldest due rows first. These are staff-managed amounts due. This action initiates no debit, card capture, gateway subscription or email. |
| Change terms | Revise program, price or schedule | The revision records the previous effective terms. Membership reflects the amended program and amount while the original activation terms, agreement and acceptance remain available for reconciliation. |
| Apply or correct a credit | Apply or reverse credit | Use a reasoned, signed adjustment. A negative adjustment reduces recorded credit and can close access. It never requests a processor refund. |
| Record paper or POA evidence | Record signature evidence | Record the actual signer, time, capture method and source reference. Select the corresponding copy or identify an external original. This records evidence separately from a portal acceptance. |

Owner or administrator access, active staff onboarding, finance.manage and the selected contact's scope are required. The authenticated subject is authoritative. An idempotent retry preserves its nonce. A reference cannot be credited twice for one provider across the two receipt paths. The received currency, conversion basis and original amount remain visible for reconciliation. Store only the provider's transaction reference, never card data.

## Business rules

* The USD and CAD prices are each 3,000,000 cents in their own currency. The new product is `total_wellness_12_annual`, a 12-month term billed once with no automatic renewal. Existing catalog-only activations keep their original mappings. The product price describes the entire contract and cannot be used as a signing charge.
* The invoice binds the exact activation, signed R2 copy and hash. One signed replacement can coexist with a withdrawn unsigned original. The binding and current amount are checked again before collection. One USD signing payment is 1,000,000 cents. The confirmed rate uses at most six decimals and expires at midnight in Toronto. CAD contracts use par. Staff supply the day rate and its source. No live FX feed is assumed.
* The gateway invoice settles in CAD through CA_NMI. A matched NMI sale or a verified terminal receipt supplies one signing credit. Neither the sent flag nor a draft counts as a payment. The invoice can be fully settled while the enrollment remains partially paid. Refunds and voids reverse the gateway credit. With a valid signature and signing credit the membership activates. The remaining 2,000,000 cents stay due. An unclaimed account must still verify and claim its identity. Suspension, guardianship and multiple mandatory signatures retain independent checks.
* The signing-only invoice cannot bill the remaining US$20,000. Its database amount is fixed at 1,000,000 contract cents and the binding rejects a second signing collection. Staff can schedule and later apply the balance as an external receipt or authorized credit. No automated second invoice is implied.
* Every new enrollment needs a current, active, matching plan and checkout-ready price, or a validated external schedule saved atomically. A named error identifies the program and market when the save fails. The deferred database constraint checks the finished transaction. Existing signed enrollments are not rewritten by the catalog migration.
* The manual ledger is an alternative to changing a frozen legal snapshot. An amendment cannot silently replace a gateway contract. Before adjusting an enrollment with an existing provider subscription, staff must reconcile outstanding provider obligations. No gateway subscription is cancelled or modified by a manual entry.

## Verification record

Hosted TEST `ferlxtisjxdvkjkgkqiy` initially accepted a rollback transaction with fresh synthetic identities, a synthetic contract template, the migrated product and the compatibility fixture for its older plan selector. The USD signing invoice was `bf400737-eea8-426f-be1d-9cf4041fa90b` for activation `120fc5d0-75c6-4026-a6a1-aad6be0ed5b5`. The binding was `526687b4-cbbd-42ea-aeb2-08865c4510c3`. Checkout reported CA_NMI in sandbox. A simulated sale at 1.441237 collected 1,441,237 CAD cents on the test ledger, credited 1,000,000 USD cents and left 2,000,000 USD cents. The signature snapshot was unchanged and the replay generated no second credit. The transaction rolled back. This run predated the final staff override and access assertions.

The isolated TEST scheduler queued a new agreement_signed event at 17:26:06 UTC. Supabase Postgres logs showed cron job 7 completing at 17:27:00 UTC and three subsequent successful ticks. Later database connections timed out. The last Postgres log observed was at 17:37:31 UTC. Timer completion alone does not establish delivery. Mailbox verification, teardown and the remaining hosted walks require restored connectivity. The test schema can only write to its isolated simulated mailbox.

On a disposable local pg_cron installation the synthetic event queued at 18:06:30 UTC, reached the simulated mailbox at 18:07:00 UTC, and still showed one receipt, one attempt and zero open leases or tickets after the 18:10 tick. Its test timer and schemas were removed. The Edge worker was separately exercised against a loopback mail transport. No external email, card authorization or charge forms part of this evidence.

The local PostgreSQL 17 suite runs the migration chain, both Intensive currencies, legacy double-copy upgrades, FX checks, terminal receipts, gated access, reversals, atomic schedules and staff overrides. The Foundations restore exercises both the historical CAD 89 sandbox price and a separate synthetic CAD 99 plan with three monthly payments under the December terms. It checks recurring consent, checkout, one posted credit, the next installment and member access. It also rejects an altered amount and an old link submitted after a credit changed the balance. Tests authenticate synthetic identities at the RPC boundary. They do not establish end-to-end hosted browser login, inbox receipt or real processor availability.

### Foundations compatibility

The recovered December gateway rejected the current monthly product with `payments_unavailable`. Its NMI product check and `payment_requests_market_route` constraint allowed the older 8,900-cent monthly contract only. The older summary also omitted the billing interval required by the portal. The final migration recognizes the exact historical gateway body and preserves its checks while adding the Canadian 9,900-cent monthly product with a 29,700-cent minimum and a one-month billing interval. It changes no catalog prices, gateway settings or historical payment requests. It leaves an identifiable newer monthly implementation in place and refuses an unrecognized gateway. This finding comes from the database restore. Confirm the target implementation before release.

### Reproduction

Use a disposable PostgreSQL 17 with pgvector for the payment suite and Node 24 for portal checks.

```sh
npm run test:payments
npm run test:payments:database
npm run check:js
node --test tests/program-enrollment-choices.cjs tests/production-client-lifecycle.cjs tests/release-338-assets.cjs tests/notification-dispatch.test.mjs tests/signed-account-invitation.test.mjs
```

Once TEST is reachable, run the SQL printed by `node scripts/backend/notification-proof.cjs verify`, then `node scripts/backend/notification-proof.cjs cleanup` on that exact TEST branch. Check the job command and isolated schema names before cleanup. Do not run setup again while the original test timer exists.

Run `node scripts/backend/enrollment-hosted-proof.cjs MODE` separately for each of `guard`, `legacy`, `intensive`, `terminal`, `foundations`, `monthly`, `invitation` and `adjustments`. Each command prints one rollback transaction for the older TEST schema. Execute them serially on that sandbox only. The TEST compatibility overlay supplies missing December functions in the guard walk. The monthly walk seeds a temporary current plan only when missing and preserves any existing plan. The foundations walk exercises the historical fixture. Do not deploy fixtures, test schemas, synthetic identities or compatibility overlays.

## Release checklist for DT

1. Restore TEST connectivity and verify cleanup first. Complete all hosted walks against the final candidate. Use synthetic mail and processor transports. Confirm verified sign-in, signed and unsigned access, the two member checkouts, claimed-account delivery, one scheduled message and no historical releases. Re-run with the current Foundations terms before accepting parity.
2. Review the differences between the target schema and the repository. Confirm the existing invoice, checkout, payment balance, enrollment reader and lifecycle RPC signatures and grants, the payment status constraint, the standard payment-hold trigger and live signature/guardian controls. Check for a pre-existing product, the exact active CAD and USD R2 mappings, one market route per currency and the enabled backfill trigger. Resolve any conflict before applying migrations.
3. Use an approved release window, database backup and a reversible app build. Compare the installed gateway, monthly route constraint and checkout summary with the compatibility migration first. Apply only the eight new migrations in timestamp order from `20261231151508` through `20261231183640`. The catalog migration needs the mapping lock. It disables only the backfill trigger while adding the two plan mappings and restores it within the same transaction. Confirm the original mapping rows and client agreement counts and hashes remain unchanged. Verify both prices are live_ready on a live configuration and each selector resolves one distinct template.
4. Deploy the three matching Supabase Edge functions `client-lifecycle-delivery`, `member-enrollment-signup` and `notification-delivery`. Verify the onboarding origin, permitted app host, Resend sender and service configuration. Keep the scheduled dispatcher disabled at first.
5. Release the reviewed portal shell, permissions, lifecycle, enrollment adjustments and invoice assets together with the Netlify payments service and its shared modules. Verify the origin, Supabase binding, RVA_PAYMENTS_MODE, RVA_PAYMENTS_ENABLED, RVA_PAYMENT_GATEWAY, live CAD NMI processor, API, tokenization and webhook configuration. Confirm the processor and webhook reconciliation against the approved configuration. Never put private configuration into browser assets. Verify the served asset digests and test both contact entry paths.
6. Follow the [notification operations guide](notification-dispatch.md) for pg_cron, pg_net, the Edge flag and a future, non-retroactive cutover. The historical queue requires a separate decision. On a failed check leave automatic delivery off, stop issuing new requests and reconcile outstanding transactions before reverting any code. Preserve signed evidence and financial journals.
