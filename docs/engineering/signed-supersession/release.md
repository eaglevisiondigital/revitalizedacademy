# Release sequence for review

This is a preparation record. The isolated proof authorizes no production change. Obtain release, catalog and individual correction authorization and the actual first payment date before execution. A verified price does not authorize a waiver or an external payment entry.

## 1. Recheck the base and prepare the candidate

Use the complete currently published deploy with its redirects, headers, edge bundles, functions and settings. The tested input was locked #332 deploy `6b1ef661709d1e2115b49331`, following #333 `6b1e9777ce1698f7d12cd564`. Compare a fresh listing with the pinned 718-entry manifest, including the six recovered original files. Stop on drift. Keep auto-publishing locked. Do not substitute a normal Git build. No change to the member home, functions bundle or payment configuration is part of the static overlay.

```bash
node scripts/prepare-signed-supersession.cjs "$LOCKED_STATIC_ROOT" "$NEW_OVERLAY_DIR"
python3 scripts/verify-supersession-manifest.py "$BASE_FILES_JSON" "$LOCKED_STATIC_ROOT" "$NEW_OVERLAY_DIR" "$NEW_MANIFEST_JSON"
```

The first command verifies the six source hashes, retains the installed Canadian payment controls, link recovery and trial routing and updates the script references. The second compares the SQL and generated assets with the actual browser inputs. It writes a local manifest with six replacements, 712 unchanged entries and the exact same paths. Neither command publishes. Check [the expected digest](manifest-check.json).

## 2. Install and verify the approved database change

* Check the #333 schema, the authoritative interval matcher and publication gate. Do not replay #329 or #333. Confirm backup availability and a short DDL lock window. Rehearse on the current schema first if it has changed.
* Apply only [20261213220820_signed_enrollment_supersession.sql](../../../supabase/migrations/20261213220820_signed_enrollment_supersession.sql) in one transaction. Its SHA-256 is `cd9f8fba2f5f0262118a4bb41fbde28a1ab1e3e12375e16a6d7f53250a0a15a7`. The migration contains no client correction or catalog setup.
* Review its schema scope. One agreement uniqueness constraint becomes three partial unique indexes to keep one original per contact/template and one successor per predecessor and activation. Four installed upsert writers acquire an original-only conflict target. A fifth writer is handled only on the older recovered schema. Two checked payment constraints are replaced to support a dedicated installment product. Existing approved prices are unchanged. The migration creates private audit and link tables, protects the signed evidence, wraps staff and onboarding reads, and adds a strictly limited one-time checkout branch to the existing service-only NMI command. Unrecognized writer and checkout definitions fail closed. No trigger on the agreement synchronization function is replaced.
* Check the migration ledger, grants and security modes. The public authenticated entry points are `preview_signed_enrollment_supersession`, `supersede_signed_enrollment`, `issue_enrollment_payment_link` and `my_enrollment_payment_link`. Keep internal tables inaccessible to clients. Recheck trial, complimentary and price functions, existing signed rows and the agreement sync definition. Its SHA-256 must remain `5e4148550deeb2f5219e62551fdf2316784316ad77fa591a09b287936adb7db5`.
* Only after database verification, stage the complete pinned artifact with the reviewed six-file overlay. Verify its manifest, authenticated screens, payment controls and unchanged member home before controlled publication. Check the published portal, login page, member home and RPC availability read-only. Do not use a live customer as a smoke test.

## 3. Approve and configure the catalog separately

Re-read the catalog and the exact approved Foundations mapping. Coordinate a short transaction that prevents concurrent edits and membership provisioning for the target while checking for backfill. Stop if the product, price, contract identity, hashing, active mappings or affected population have changed. Preserve the original catalog and requirements rows for comparison.

| Field | Required value |
| --- | --- |
| Target | `total-wellness-6`, 6-Month Intensive, existing six-month term |
| Fixed catalog amount | Existing `pricing.one_time_cents = 900000` |
| Currency | `pricing.currency = CAD` |
| Published client contract | ReVitalized Academy New Client Agreement, `MK7-6-MONTH` |
| Template key and ID | `revitalized-academy-client-contract` · `eb0dabbf-1f08-4543-9720-24df1e666a50` |
| Published content hash | `2139eba5e8706aa890deffa863be6d288b01e4ddcc89adf4b12ca9d891555ef7` |
| Source requirement | `holistic-foundations` · `holistic_foundations_6_month` · monthly choice · exact interval 6 |
| New target requirement | One active, required `program_agreement_requirements` row for target and template. Currency `CAD`, billing choice `one_time`, plan code SQL `NULL`, billing interval months SQL `NULL`. |

1. Confirm zero eligible pre-existing Intensive memberships or activations and zero existing required mappings. Check that exactly one approved template matches the source. Verify that its terms are suitable for the destination.
2. Use the authorized `staff_update_program` overload with the current `p_expected_updated_at` and `p_currency='CAD'`. Preserve all other fields, including name, monthly and weekly prices, metadata, descriptions and inclusions. Compare against the snapshot. The only business change must be currency.
3. Add the target requirement above. This is the same published contract with an exact predicate for the catalog-only one-time option. This option has no approved plan price row. A null interval must match only a null price interval. Copying the source plan code or interval would exclude the target. Do not rename a program, add a price, change an existing plan or alter the source mapping.
4. Verify `catalog:total-wellness-6:one_time` resolves to exactly CAD 9,000 and that single template, with no new client agreements, grants, requests or backfilled memberships. Roll back the transaction if any check fails. The [local fixture](../../../tests/supersession/catalog.sql) has test-only guards and must never be run in production.

## 4. Correct only the separately authorized enrollment

1. Reconfirm the member by verified email and contact ID. Compare the pending activation, original hash, acceptance, household, coach, onboarding status, assessment history, absence of a payment, provider obligation or waiver and written evidence of the external receipt. Stop on a changed state.
2. A scoped owner or administrator with finance management permission opens **Replace signed agreement** on that exact record. Select **6-Month Intensive**, confirm CAD 9,000, record CAD 3,000 already received externally, select monthly, five installments and the approved first date. Enter the specific correction reason. January 1, 2027 was only the rehearsal date.
3. Choose **Review replacement**. Check the account, full rendered contract, applicable company approval, original agreement ID, balance CAD 6,000 and five CAD 1,200 dates. The review is logged. No enrollment change occurs yet. Stop for any template, receipt, currency, identity, amount or date mismatch.
4. Attest to the outside payment and approval, then choose **Record payment and assign replacement** once. If the response is lost, refresh and verify the audit before taking any further action.
5. Verify the original signature and unchanged acceptance, superseded audit link, one fresh assigned agreement, one receipt, zero due before the first installment, no gateway request, preserved relationships and no unrelated edits. The member signs personally at next login. Do not sign for the member or mark access complete on their behalf.

If verification fails before commitment, stop and roll back the uncommitted transaction. Before any supersession exists, the new mapping and currency can be reversed separately under change control if no enrollment depends on them. Once a replacement exists, preserve all history, stop issuing new corrections, and use a reviewed forward fix. Restoring the former single-row constraint or silently reverting to a UI unaware of the replacement can break signing.
