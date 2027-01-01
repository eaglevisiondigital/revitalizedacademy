# Foundations signup and agreement handoff

The old first step could send a verified customer without a staff invitation to a page asking them to reopen an invitation. A new primary adult can now choose their billing country, region and offer, review the agreement, sign, and open checkout. The first-step tier is an editable hint for the matching adult in that tab. A new tab can choose a schedule without that hint. The separate invitation path still controls already assigned agreements and secondary signers.

## Release dependencies

- Merge the full-access copy in #492 before this signup change. The enrollment page cache version matches the script with both edits. Keep #490’s Biometrics and Detox assets in the packaged overlay.

- Reconcile the approved interval catalog and the forward scripts in [Foundations markets](foundations-markets.md) and [renewals](foundations-renewals.md). Install the separate agreement terms migration `20270101144104_enrollment_agreement_financial_terms.sql` before `scripts/billing/foundations-signup.sql`.
- The signup script is unapplied. It adds no prices, email configuration, releases, accounts, approvals, or example agreements. Each market and term needs its own current approved legal mapping. A published template alone leaves the offer unavailable.
- A release operator needs documented standing company authorization for each price and exact template version and hash. The private approval records include the authorized officer, original approval date, reference, amount, currency, period and minimum. A revoked or stale approval, disabled offer, missing publication or inactive approver blocks new issuance. The signer cannot write approval records. The company approval displayed on a new agreement refers to this prior authorization. No per-client staff signature is generated.
- Signup uses ordinary verified email confirmation. Verify that hosted email signup is enabled and the return to the approved onboarding origin works. The locked release builder retains invitation handling and includes the dedicated Foundations account button only on the explicit, token-free entry route. Verify against the actual locked deployment before release.
- A verified account cannot reclaim an existing staff assignment through this function. The function uses the locked authenticated contact, refuses competing contacts, prior memberships and agreements, household or recorded proxy/minor enrollment, inactive accounts, unresolved markets and held regions. The only cleared claim belongs to the enrollment created for that account in the same transaction. A repeated request for the pending offer returns its existing activation.

Until the checkout, market checks, agreement renderer and interval-aware renewal trigger are installed together, signup refuses to create an enrollment. The market and scheduler upgrades retain the existing SQL routine names. Signup checks for the reviewed dual-currency predicate and both renewal calculations, ignoring case and whitespace. Review these checks when rewriting those expressions.

## Local evidence

On the standalone branch the test executes the actual signup SQL in an isolated transaction. It checks approval permissions and all eight browser paths through account confirmation and refusal, with no enrollment, agreement, access, charge or welcome. All 10 checks passed. Missing production scripts are named in the test output. Once all three releases are present, a missing test fixture fails the run. The complete run adds a rollback check that separately removes checkout and the renderer and restores the earlier market and renewal behavior.

The database integration check below includes the agreement migration, dual-market checkout and renewal test fixture described above. It runs against isolated PostgreSQL 17 and rolls back. The local fixture supplies the interval catalog and a synthetic agreement mapping helper absent from the historical restore. The example agreements and standing approvals contain test data only.

```text
node scripts/test-payment-database.cjs tests/backend/foundations-signup.test.cjs
tests 24   pass 24   fail 0   skipped 0

node --test tests/release-338-assets.cjs tests/foundations-handoff.test.mjs tests/agreement-sign-flow.cjs tests/production-client-lifecycle.cjs tests/member-password-recovery.cjs tests/enrollment82.cjs
tests 91    pass 91   fail 0   skipped 0
```

For each combination of CAD or USD and $99 monthly, $267 every three months, $474 every six months or $828 annually, the test exercises the local first-step listeners and confirmation page, signup button, verified session callback, server-resolved offer, rendered text, exact-hash primary signature, checkout button, first and recurring consents, Netlify payment handler, duplicate outcome, net paid amount and full member access. One activation, one acceptance, one payment ledger entry and one active membership remain. The negative cases include anonymous and unverified requests, held offers and legal releases, missing or stale approval, region and account mismatches, proxy and minor answers, and attempted replacement.

The local browser is jsdom. No form is posted to a hosted service. Auth delivery and confirmation, PostgREST transport and the card network are simulated. Payment and enrollment procedures execute on PostgreSQL. This does not prove hosted behavior, real legal text, email or receipt delivery, a real guest submission, or live payer settlement.
