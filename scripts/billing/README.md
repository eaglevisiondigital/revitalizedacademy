# Approved billing plans

The owner runs this catalog operation separately from schema migrations. It writes only to `public.billing_plans`. It leaves payment switches, enrollment prices, signed agreements, subscriptions and existing collection schedules unchanged.

| Plan | CAD per month | CAD charged each cycle | Cycle |
| --- | ---: | ---: | --- |
| Monthly Coaching Membership | 99 | 99 | Monthly |
| Flex | 100 | 100 | Monthly |
| 3-Month | — | 267 | 3 months |
| 6-Month | 79 | 474 | 6 months |
| Annual | 69 | 828 | 12 months |
| Established Member Annual | — | 948 | 12 months |

The managed catalog uses CAD. The 3-Month plan bills CA$267 every three months. Separately, Holistic Foundations enrollment offers CA$99 monthly or CA$267 up front for the first three months, then CA$99 monthly. The Canadian Good Faith deposit is CA$99. Each plan's commitment covers one billing cycle. Established Member Annual carries the existing Holistic Foundations scope and eligibility check. The other five are available across programs subject to the membership's financial terms. A three-month installment agreement with monthly charges remains distinct from a quarterly plan. A one-time agreement cannot be converted into a renewal through assignment.

## Disposable verification

Use the repository's loopback PostgreSQL 17 test harness from the repository root.

```sh
node scripts/test-payment-database.cjs tests/backend/approved-billing-plans.test.cjs
```

The test checks its generated `rva_gate_*` target in a read-only transaction, applies the seed twice, checks conflicting rows and permissions, renders the owner's six database rows in Manage Billing using JSDOM and saves a pending quarterly assignment on a synthetic membership. The test makes no network payment request. Hosted acceptance is a separate check.

## DT only · production owner session

First reconcile the actual migration history and release the reviewed managed billing schema with its enrollment protections. Use a trusted PostgreSQL client with the Supabase CA configured for certificate verification. Use the owner session's secure credential store or password prompt. Keep credentials out of shell arguments and logs.

**Step Zero.** Confirm the project in the Supabase dashboard is production `voalfpxiyznnqfcqcymd`. From the reviewed repository root, run only the read-only check first.

```sh
psql -X -v ON_ERROR_STOP=1 'host=db.voalfpxiyznnqfcqcymd.supabase.co port=5432 dbname=postgres user=postgres sslmode=verify-full' -c '\conninfo' -f scripts/billing/preflight.sql
```

Match the connection host to that exact project. Expect database and role `postgres`, read-only `on`, and the four access checks in order `t, t, f, f`. Review the count and every active row. Stop for a missing check, unexpected target, drift or extra active plan. Reconcile the discrepancy before applying anything. Do not replay the baseline or repair the migration ledger.

**Apply and verify.** DT runs the following command with the owner only after Step Zero passes.

```sh
psql -X -v ON_ERROR_STOP=1 'host=db.voalfpxiyznnqfcqcymd.supabase.co port=5432 dbname=postgres user=postgres sslmode=verify-full' -f scripts/billing/seed-approved-plans.sql -f scripts/billing/preflight.sql
```

From zero active plans expect `before=0, inserted=6, after=6`. An unchanged replay returns `before=6, inserted=0, after=6`. A partial set of exact matches is completed to six. The script locks the catalog against concurrent writes and aborts atomically for a conflicting name, inactive or mismatched key, or extra active plan. It never deletes or reprices a row. The final read-only result must match the six amounts and cycles above. Preserve that count and readback for review. Reopen Manage Billing with financial permission on an approved test record to check the list. No payment is needed to verify the catalog.

## December 22 correction for the isolated billing acceptance preview

Enrollment costs CA$99 per month. The separate Good Faith deposit is CA$99. The alternative is CA$267 up front for the first three months, followed by CA$99 monthly from month four. Never derive a monthly rate or deposit by dividing the prepaid price. Managed quarterly billing has a separate schedule.

On the draft billing preview, this correction supersedes older enrollment examples in the build notes and dated binding guide. Retain historical migrations and transaction evidence. The one-time US dollar fixtures and deliberate invalid price tests have separate purposes.

The manual SQL snapshots in this directory document a one-time TEST upgrade. Do not replay them on an upgraded database. The bound issuers were installed before the CAD correction, followed by the enrollment checkout migration and then the issuer column projection. The latter preserves the invoker's permissions. Check for the original agreement, membership, activation and template and verify zero reassignment, zero messages and zero payment attempts before any new signature. A quote alone never authorizes collection.
