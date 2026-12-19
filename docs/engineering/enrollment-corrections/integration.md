# Enrollment correction integration notes

[Signed-in preview evidence](README.md) · [Tested checksums](checksums.txt)

## Correcting a record

1. Open **People**, find the client by full name and check the email and account on the record. The enrollment drawer uses the existing Owner or Admin permission and contact scope. Choose **Start Enrollment / Choose Program** and explicitly select the correct program and plan. A new record has no preselected program.
2. Save and verify **Last correction**. The contact activity stores the actor, time and both sets of terms. Corrections reuse the pending activation and membership, withdraw the obsolete unsigned contract, invalidate its signature hash and signer invitations, and retire unused payment requests. Staff must assign the current agreement. An old email cannot authorize a signature on the replacement.
3. For a fixed-price program paid elsewhere, open **Set Up External Payments** before the client signs. Enter only the money already received. Choose the required deposit, number of installments, frequency and first due date for each applicable phase. Review the calculated dates and amounts, then save. Do not record the setup amount again as a receipt. An old payment label without a verified transaction is insufficient evidence of an amount. The correction preserves that label in the audit history and staff record the actual receipt.
4. Use **Prepare / Send Agreement**. The email checkbox controls delivery. Assignment also works in the member account without email for an existing, exactly linked and verified identity. Check the signing message on the client record. Resolve any blocker before asking the client to sign. If the agreement was already assigned, saving the external schedule refreshes the unsigned copy. A member with the earlier page open must refresh and read the revised copy.
5. On each later external receipt, use **Record Installment** once. Reopen the record to check progress after an interrupted session. This schedule tracks amounts due. Record each receipt separately. All portal charges, including payment plan charges, go through NMI.

## What locks and what activates

| Event | Result |
| --- | --- |
| Terms saved, assigned, emailed or viewed | The pending program and plan remain correctable. The old Action Center links to the same scoped picker. |
| External money recorded before signing | Staff can still correct the program within the same currency. An existing receipt stays on that enrollment. A price below receipts, a different currency or a missing required payment schedule blocks unsafe carryover. |
| First adult signs | The signed terms freeze, including when another signature is required. A stale hash is rejected. Actual later receipts change progress, never the signed payment schedule. |
| Deposit met before signing | Phase 1 is skipped or complete. The final required signature opens access and intake if the account is eligible. |
| Signing finishes below the threshold | The account stays in onboarding. The qualifying receipt starts Phase 2 and rechecks activation automatically. The chosen first due date stays fixed even for early receipts. |
| Existing verified processor activity, waiver or protected access | The existing financial, suspension and access protections remain in effect. Standard processor enrollments retain their own verified-payment requirement. |

An issued invitation alone does not verify identity. A member cannot claim by email match alone. Existing verified accounts must agree with the linked user, contact and membership. Legacy unclaimed sends require evidence of a valid delivered invitation to the previously linked profile or an explicit reassignment. A new member still needs the verified invitation claim. Secondary signers retain their own account and invitation requirements.

## Prices, dates and approvals

- Totals come from an approved fixed contract amount or the saved one-time program price in the client's currency. The staff preview passes the expected total to detect a stale form. It cannot set the price. If a catalog price lacks a currency, staff with **Manage Programs** can set the program currency once, then save the updated plan on the record. Monthly or weekly reference rates alone do not establish a fixed program total.
- The default deposit is one third rounded up to the next cent when necessary. Staff can set it from one cent to the total. Phase 1 covers the shortfall. The balance is the fixed total less the greater of the upfront receipt and the required deposit. A full upfront payment needs no installments.
- Each phase uses 1–520 weekly, bi-weekly or monthly payments when money remains. Duration is the number of periods independent of program length. Bi-weekly means 14 days. Monthly dates use the original day, clamped to the last day of shorter months. The earliest installments receive any leftover pennies. The first balance date must follow the last scheduled deposit date.
- Publication must be released and a published contract must match the current program, plan, market and billing terms. The approved template needs a literal `{{appendix_a_plan_structure}}` or `{{payment_schedule}}` to render the full external schedule. The migration publishes no terms and changes no live catalog or release flag. Check these prerequisites on the intended environment. The separate production program rename remains outside this change.

## Repeating the review

Use an isolated copy with the #327 schema at `d38ed72`, actual test authentication and PostgREST. Apply only the new forward migration to that copy. Use verified test contacts and the published synthetic fixtures described in the [report](README.md). For the intake check the preview also included the existing MK4 route and its migration from `b085581`. That route is outside the base checkout. The PR does not install or replace the member shell or MK4.

To reproduce the static changes, use the complete, matching #327 release as input and a fresh directory outside it.

```sh
node scripts/prepare-enrollment-corrections.cjs "$LOCKED_STATIC_ROOT" "$NEW_OVERLAY_DIR"
```

Compare the outputs with the checksums, then layer those 11 files on the complete isolated site with local test bindings. The overlay alone is incomplete. The builder verifies each input, preserves installed trial, billing, recovery and waiver behavior, and changes only the Signature Center script reference in the two member entry pages. A second build was byte-identical. A changed member entry page caused the builder to stop before writing. If another agreement or shell change lands, review the new assets and installed database definitions together before preparing another preview.

## Automated verification

| Check | Result |
| --- | --- |
| `npm run test:backend` | 464 passed on disposable PostgreSQL. Includes 55 production lifecycle tests, role and scope denials, stale hashes, a synthetic legacy paid label, sibling-plan mappings and processor regressions. Eight concurrent submissions with one receipt ID counted once. |
| `npm test` | 96 passed on the initial candidate. After the final Action Center change, all 43 cases across the six enrollment, catalog, search and public package files passed, including the new shortcut test. |
| `npm run check:js` and `node tests/enrollment82.cjs` | Both passed. |
| `test:client-lifecycle`, `test:pricing-v2`, `test:portal`, `test:payments` | 26, 7, 27 and 41 passed respectively. |
| `test:office-recovery` | 104 passed. Two optional Office and staff onboarding cases skipped because the complete historical `RVA_LOCKED_STATIC_DIR` snapshot was unavailable. |
| Deno function type check and Edge tests | The frozen commands could not fetch `https://jsr.io/@supabase/functions-js/meta.json`. Type checking and all 78 tests passed with a temporary import map resolving only the Edge runtime declaration to `supabase/functions/_shared/runtime.d.ts`. No function, Deno config or lockfile changed. |

The browser proof uses the hash-checked overlay. The automated suites use repository source and disposable schemas. None of these checks verified live billing, email delivery, legal publication, a real member record or a hosted deployment.
