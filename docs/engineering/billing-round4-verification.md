# Round 4 billing review · TEST only

The isolated enrollment database and the billing preview use different projects. Only the enrollment TEST branch received the [environment migration](../../supabase/environment-migrations/enrollment-test/20261222030018_enrollment_test_price_route.sql). Its installed version is 20261222030018. Do not reapply it or include it in global migrations.

## Enrollment rerun

Use the [rollback test](../../tests/preview/enrollment-test/price-route.sql) only after independently verifying the enrollment TEST branch and its sandbox configuration. It requires an unused empty recipient, creates no external destination and discards all synthetic records. It exercises the actual database request writer and checkout commands without a network transport.

Before the change, a missing catalog route and an activation carrying the payment label both returned `plan_not_available`. A valid catalog input succeeded. On the final Dec 22 UTC rerun, all three inputs produced one activation and one request per case. Each activation retained its price’s catalog route even after a later write tried to copy the payment label. The request retained the independent payment route. All three duplicate attempts and all three wrong-market updates were rejected.

Each input exercised both initial payment choices. Six synthetic declines required verified sign-in for retry. Separate success simulations produced the expected next monthly amount at the one- and three-month boundaries. Six incomplete agreements put six schedules on hold. No second attempt was released. The 17 historical request snapshots on 14 activations matched before and after the run.

Two old paid fixtures reference other membership programs. Both have waived agreements. Neither contains an acceptance or an active mandate. A general lifecycle pass cannot establish consent to charge. Do not rewrite those histories or use them as renewal proof.

## Receiver preflight

Compare the draft head, the unpublished deploy receipt and the serving preview before any authorized TEST operation. GET on the webhook should reject the method with 405. On #350 the revised handler supplies the public deployment identifier for comparison. Stop on a mismatch.

At application commit `8459618`, the offline receiver regression rejected a changed body and forwarded only the correctly signed TEST authorization to the hold command. The hosted hold status check without a session returned 401. A verified actor, isolated TEST credential and matching signed provider event are still required. A self-generated event or a successful HTTP response alone cannot establish delivery.

Local runs passed 372 repository tests, 63 payment checks, 179 browser assertions, 216 syntax checks and 24 focused preview tests. Some suites overlap. No provider transaction, external delivery, pricing or agreement change was part of this proof.

## Follow-up checks

The hosted enrollment database returned zero candidate agreement mappings for both paid fixtures using the installed contract-preparation and backfill predicates. The programs differ from the catalog program. Keep the waived agreements and the one-time payment intact. All six fresh rollback cases reached hold on an unsigned enrollment. Both existing vaulted requests belong to the same unsigned enrollment.

A disposable PostgreSQL 17 run exercised Owner preparation, synthetic signer acceptance, monthly vault reuse and prepayment recovery. Both CAD cases passed with the ordinary payment record guard enabled. These simulations do not establish hosted collection.

The #350 hold verifier now requires a single matching processor in authorization and release evidence. Unknown, conflicting or missing processor data stops a release before any void is submitted. The 28 focused tests used mocks. Confirm the served build receipt and the receiver deployment before attributing hosted results to a commit.
