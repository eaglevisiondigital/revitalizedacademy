# Payment acceptance • December 15, 2026

This candidate starts from `7404378`. Its tests use disposable records and mocked payment and mail transports. It has no deployment, hosted migration, live transaction, receipt delivery or account edits.

## What the checks found

1. **Create Payment Request.** The dialog used to allow submission without a payment safety label. The new authenticated preflight checks contact access and agreement between server and database payment modes. It returns only the checkout warning category. An unavailable or mismatched result keeps the button disabled. TEST identifies isolated checkout. LIVE warns that a completed checkout can move real funds. A zero-due statement remains a separate non-collecting action. This check cannot certify a successful charge or a working payer account.
2. **Manage Billing.** An empty active plan list left only the placeholder. The form now disables save and points authorized staff to New Billing Plan. Duplicate summary IDs sent the subscription details to the wrong part of the record. The two summaries are now separate. A late read is discarded on contact or role changes, and a save is confirmed only after reading the record back.
3. **Subscription save.** An authenticated owner saving an active plan in the restored schema received SQLSTATE 42501. The old function attempted to overwrite protected enrollment terms. Forward migration `20261215131232_preserve_enrollment_during_subscription_save.sql` limits the existing invoker function to internal subscriptions and audit events. Row security and the enrollment trigger remain in effect. The function rejects mismatched enrollment terms, financial overrides and attempts to edit managed payment links. It neither starts collection nor changes access.
4. **Monthly Coaching Membership.** A missing Canadian province blocks checkout. A finance manager with CRM edit access can explicitly save a verified missing province or territory. The existing contact, country and blank state must still match. The record is reloaded before staff can request checkout separately. Québec remains unavailable for checkout. No geography is inferred.
5. **Invoice reversals.** A failed attempt previously implied a definitive decline. The portal now reports what the application ledger knows, blocks competing actions during submission, and refreshes uncertain outcomes. A completed void or refund takes precedence over any stale failed-attempt label. This change never reverses a transaction or repairs history. An unmatched external void requires a separate reconciliation by Finance.
6. **Privacy.** Receipt content and preview evidence logs omit payment references and raw gateway messages. Internal matching still uses the original references. The invoice source retains the existing public portal enrollment-invoice listener when replacing the locked asset. The listener alone does not establish backend eligibility.

## Approved plan setup and review

The enrollment catalog and membership billing plans have separate purposes. No plan is seeded here. Finance must verify the approved plan key, program, currency, amount, interval, interval count, commitment and grace terms. In an authorized TEST environment, open **Membership Subscriptions → New Billing Plan**, review every default and save an approved record. Reopen the primary member’s record and check **Manage Billing**. A linked enrollment must match the approved terms. Verify one subscription and two audit events after creating a record and changing its status. Confirm that enrollment terms and payment attempts did not change.

Automatic card collection and the complete reversal audit are a separate candidate in [PR #336](https://github.com/eaglevisiondigital/revitalizedacademy/pull/336). That branch revokes the old subscription editor and uses a separate setup workflow. Reconcile the two candidates before any future release. Preserve the stricter permissions. Never restore access to the legacy editor on top of the managed collection workflow.

## Reproducible local checks

- `npm run test:payments` covers payment handlers, the portal and the checkout safety label.
- `npm run test:payments:database` restores the audited fixture and forward migrations in a disposable loopback PostgreSQL 17 database. It covers actual role checks, empty-state correction, subscription creation, audit, and protected enrollment fields. Calendar-month assertions use UTC to match the billing trigger across daylight saving changes.
- `RVA_PAYMENT_BROWSER_ROOT=. npm run test:payments:browser` uses local Chromium fixtures. Set the existing Playwright and Chromium path overrides where needed.
- `node --test tests/release-338-assets.cjs tests/production-client-lifecycle.cjs tests/enrollment-payment-preview.cjs` covers the release overlay using a pinned fixture, preview isolation and enrollment handoff.
- `npm run check:js` checks syntax.

## Remaining acceptance

A release owner needs to provide an isolated hosted TEST build containing the reviewed code, its matching TEST database and authorized test identities. Verify the TEST warning before creating a link. Record plan assignment, payer consent, a single successful test payment, separate eligible void and refund cases, balances, actor and audit sequence. Check that unprivileged roles and out-of-scope contacts cannot perform the actions. Never include payment identifiers, credentials, private links, or customer records in evidence. A production release remains a separate decision.
