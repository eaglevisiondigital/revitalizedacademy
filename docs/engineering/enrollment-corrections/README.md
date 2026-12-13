# Enrollment correction and agreement acceptance

**All requested steps passed in Chromium on isolated TEST accounts.** Staff reproduced the lock and the missing agreement before the upgrade. No real client, production data, payment processor or outbound email was used.

[Staff steps, activation rules, release prerequisites and automated test results](integration.md)

## Results

| Check | Result | Evidence |
| --- | --- | --- |
| 1. Correct a saved enrollment | **PASS**. The upgraded portal starts blank and disables Save until staff choose. A deliberate Holistic Foundations save and issued contract could be corrected before signing. The same activation kept its history. | [Blank picker](Grove/01-empty.png) · [Correction and staff blocker](Franklin/03-switch-saved.png) · [Audit](Franklin/db-corrected.json) |
| 2. Present the agreement on login | **PASS**. The assigned contract opened as the first article on a fresh member login, with a signature form and the saved payment terms. | [Staff assignment](Franklin/05-intensive-agreement-saved.png) · [Login](Franklin/10-login.png) · [Readbacks](Franklin/browser.json) |
| 3. Respect external payment | **PASS**. Staff recorded CAD 3,000 against CAD 9,000. The remaining five monthly installments were CAD 1,200 each, January 1 through May 1, 2027. The member saw zero payment links. No checkout request or processor ledger entry was created. | [Automatic calculation](Franklin/06-payment-preview.png) · [Before signing](Franklin/db-before-signing.json) · [Signed terms](Franklin/12-signed.png) |
| 4. Activate and open intake | **PASS**. Acceptance matched the rendered contract hash and the authenticated member. Membership and access became active. The intake RPC returned HTTP 200 and the first page was editable. | [Database](Franklin/db-active.json) · [Intake](Franklin/13-intake.png) · [Locked staff record](Franklin/14-locked.png) |
| 5. Preserve PR #327 behavior | **PASS**. Full-name search found one result among partial matches. Plan choices loaded. The program editor persisted package copy and price. Active access alone did not trigger a completion banner. | [Search](Grove/01-people.png) · [Plans](Grove/02-first-picker.png) · [Reopened program](Catalog/03-program-reopened.png) · [Banner comparison](Banner/browser.json) |

### Before and after

On `d38ed72`, staff retained the default Holistic Foundations, picked the three-month plan and issued its contract. Switching to 6-Month Wellness Intensive [failed with HTTP 400](Baseline/06-lock.png). Member authentication succeeded, but the member [could not see the issued agreement](Baseline/07-no-agreement.png). The sent record still required an onboarding claim. See the [browser](Baseline/browser.json) and [database](Baseline/db-before.json) before migration.

The upgrade used a copy of that same TEST database. Activation `d53eca3c-508f-4a6c-bb51-be83f9d3e209` survived the correction. The activity record identifies TEST Owner, the old and new programs and plans, and the server timestamp. The obsolete agreement was detached, its pending delivery cancelled and the portal asked staff to assign the current contract. Staff set up external payments and assigned the corrected agreement in the app without sending email. The starting TEST enrollment was unpaid. The CAD 3,000 receipt was entered after correcting the program.

A separate TEST Grove run started after migration. The initial choices were blank. Staff explicitly selected the old program and issued a contract. The [first member session](Grove/08-foundations.png) kept that form open while staff corrected the selection. Submitting the old signature returned HTTP 400. Refreshing removed the stale contract. A new assignment survived a [simulated email transport failure](Grove/05-intensive-agreement-saved.png). A fresh login, signature and intake succeeded. See [Grove readbacks](Grove/browser.json). A different fixture deliberately mismatched the contact and verified email. [Staff saw why signing was blocked](Carpenter/mismatch.png) and the [member received no contract](Carpenter/browser.json).

### Assign before recording the deposit — PASS

On TEST Juniper, staff [assigned the corrected agreement](Juniper/05-intensive-agreement-saved.png) and the member [opened the signing form at login](Juniper/08-before-deposit.png). The [initial snapshot](Juniper/db-initial-assignment.json) had no payment plan. Staff then recorded CAD 3,000 and five monthly installments of CAD 1,200. The member tried to sign the old page. The [stale submission](Juniper/09-stale.png) returned HTTP 400 and [no acceptance was recorded](Juniper/db-stale-rejected.json).

**Refresh Status** opened [the revised copy](Juniper/10-login.png) with the same agreement ID, a new content hash and the exact dates and amounts. The [signature and activation](Juniper/db-active.json) succeeded. [Intake](Juniper/13-intake.png) returned HTTP 200. The [browser responses](Juniper/browser.json) show both hashes and the absence of checkout.

## External schedules

All five additional fixtures used a six-month program priced at CAD 9,000. Staff entered the amount received, frequency, installment count and first due date. The test compared installment dates and amounts against an independent calculation in integer cents, then checked the saved schedule against the preview.

| Fixture | Result | Saved terms |
| --- | --- | --- |
| [Birch](Birch/06-payment-preview.png) | **PASS** | Half down at 4,500. Ten bi-weekly payments of 450, January 1 through May 7, 2027. [Readback](Birch/browser.json) |
| [Cedar](Cedar/06-payment-preview.png) | **PASS** | 3,000 down. Nine monthly payments, January through September 2027. Six at 666.67 and three at 666.66 sum to 6,000. [Readback](Cedar/browser.json) |
| [Linden](Linden/06-payment-preview.png) | **PASS** | Custom threshold and initial receipt of 1,000.25. Seven weekly installments, the first at 1,142.83 and the other six at 1,142.82. [Readback](Linden/browser.json) |
| [Maple](Maple/06-payment-preview.png) | **PASS** | Paid in full at 9,000 with no installments. [Readback](Maple/browser.json) |
| [Willow](Willow/06-payment-preview.png) | **PASS** | Initial 1,000. Two weekly installments of 1,000 on January 1 and 8 complete the default one-third threshold. Five monthly installments of 1,200 start February 1, 2027. [Readback](Willow/browser.json) |

### Phase 1 to Phase 2

1. The member saw [both schedules in the agreement](Willow/10-login.png) and [signed before reaching the deposit threshold](Willow/12-phase-one-signed.png). [The member access check remained false](Willow/db-phase-one-signed.json). A [direct visit to intake](Willow/12-direct-intake.png) returned [HTTP 403 with SQLSTATE 42501](Willow/browser.json).
2. Staff [recorded another 1,000](Willow/receipt-1.png). At 2,000 total, [access remained pending](Willow/db-receipt-1.json).
3. Staff [recorded the final 1,000](Willow/receipt-2.png). At 3,000 total the same operation [activated access](Willow/db-receipt-2.json) and promoted the 6,000 remainder schedule. Refreshing the [member view](Willow/12-signed.png) showed the active plan and opened [editable intake](Willow/13-intake.png). No second signature, manual activation or checkout was needed. These were synthetic early receipts. The test did not wait for calendar due dates.

### PR #327 controls

- The [public plans and comparison dialog](Public/browser.json) displayed both updated Intensive names and the existing Vitality Accelerator name. Each choice selected its corresponding [program in the inquiry form](Public/choices.png) without submitting.
- [Picker readbacks](Grove/browser.json) include Holistic Foundations monthly flex, three-month commitment and the disabled annual option, 6-Month Wellness Intensive, 12-Month Total Wellness Intensive and Vitality Accelerator.
- The Owner [edited TEST Program](Catalog/01-program-edit.png), setting CAD 149.25 and revising the description and three ordered inclusions. The [card](Catalog/02-program-card.png) and [fresh editor read](Catalog/browser.json) retained the edits. The currency control was locked on reopening.
- Separate fixture controls followed the Grove signing test. With active access, [no completed journey](Banner/missing-journey.png) and [zero active entitlements](Banner/missing-count.png), staff saw a [review prompt](Banner/missing.png). With the same access, [100% completion](Banner/complete-journey.png) and [six entitlements](Banner/complete-count.png), staff saw the [correct completion banner](Banner/complete.png). The fixture setup changed only the local TEST journey and entitlement rows for this comparison.

## Preview conditions

The staff and member browsers used separate authenticated sessions on a loopback build at `127.0.0.1:3099` (baseline on port 3098). Chromium 156 submitted passwords through the normal login forms to local Supabase Auth 2.199.0. PostgREST 16.8 enforced the application roles and RLS on PostgreSQL 17.12. The candidate used the release overlay from `scripts/prepare-enrollment-corrections.cjs`. [SHA-256 checksums](checksums.txt) identify the tested overlay and migration. The existing MK4 intake files and migration were supplied locally from `b085581` for the intake check.

Fixtures used verified `example.invalid` accounts, a TEST Owner, Canada as the market, a fixed CAD price in the program catalog, six test entitlements, local publication enabled and published synthetic contracts mapped to the test plans. These settings prove the workflows under those conditions. They do not establish any live client's account status, approved price or production legal configuration.

External browser requests were blocked. The pinned Supabase client library was served from a local cache. Where email delivery was requested, the test returned a deliberate HTTP 503 at the delivery boundary. No real delivery was attempted. The evidence covers the local signed-in flows, without a hosted deployment or a production merge.
