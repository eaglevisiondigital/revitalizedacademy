# Enrollment release compatibility review

**Release on hold.** The Git merge of #329 did not deploy the application or install the SQL. This review revises the still-pending migration in place. Never apply both versions or replay the migration on a database that recorded it. Keep the [original acceptance hashes](checksums.txt) separate from the [revised release hashes](release-checksums.txt).

## Netlify

The published artifact on December 12 was a locked manual #327 deploy, created at 21:36:48 UTC and published at 21:40:30 UTC. It has no Git build ID or commit reference. The #327 merge skipped Netlify. The #329 merge at `2bcc08a` allowed the normal Git build. Only preview settings had changed. Auto publishing and the build failure are separate controls.

The production command in `netlify.toml` still runs the recovery builder from #163. It requires a verified, unpacked directory **inside the build environment** via `RVA_LOCKED_STATIC_DIR`. The older recovery manifest pins deploy `6b12a2469d7be62c85611dff`. The recovery command verifies a private archive and its file manifest. It does not download the latest locked release or recover deployed functions. A guessed directory, a public scrape or that older snapshot would risk deleting newer functionality.

For a later authorized release, start with the complete locked #327 artifact `6b1dbe70b4c82cfb6f28643c`. Run the [existing overlay builder](../../../scripts/prepare-enrollment-corrections.cjs) with the matching input tree and a new separate output directory. Verify the 13 files against the revised list. Preserve all other file digests, 21 deployed functions and their routes, five schedules, Edge bundles and bindings, redirects, headers, runtime configuration and MK4. Neither the overlay alone nor the isolated #329 preview is a complete release. No change to the Git production builder, publishing lock or environment is part of this review.

## Staff enrollment status

The staff drawer checks enrollment workflow and access separately. A missing workflow stays missing in the People list, journey card and drawer. Staff see active access only when the account is claimed, the access gates are met, the activation and membership are active, and the linked membership has active entitlements. The completion message still requires a completed enrollment workflow. A completed journey alone cannot satisfy that condition. Assignment and deposit blockers keep their priority.

The overlay now also pins the deployed portal shell and People directory. Only the enrollment labels, workflow status passed to the drawer and related cache references change there. No workflow is inserted or repaired by reading a contact.

## Agreement synchronization

The trigger fires after an insert or a status update on `public.client_agreements`. The original #329 SQL kept the trigger binding but replaced `private.sync_client_agreement_to_activation()`. The repository's recovered baseline lacks several later behaviors present in the installed version.

| Behavior | Installed version | Risk from the original #329 replacement |
| --- | --- | --- |
| Trial events | Trial events exit before paid status processing. Only a signed, verified offer invokes the trial switch. | Unsigned events could change paid status. A valid signature would no longer invoke the switch. |
| Trial switch | Rechecks the exact accepted offer, open term and membership link. When converting, moves access and courses and revokes the previous course grant. Starts the 720-hour term at the verified signature, records that timestamp and checks full access and unchanged outgoing job, link and payment counts. | A generic status or timestamp cannot perform these actions or verify the result. |
| Complimentary grants | Ignore paid drafts. Require a valid grant and matching accepted offer. Mark signed only once. Otherwise leave state alone. | Paid drafts, declines or missing mappings could overwrite the special status, mark the wrong requirement complete or cause repeat lifecycle updates. Course-only authorization still has its own access gate. |
| Required price | Both counts use the selected plan price's billing interval, including exact null matching. | A null requirement becomes a wildcard. Other intervals rely on an enrollment snapshot that may be absent or stale. Status can disagree with the actual access gate. |
| Matching and counts | Each requirement checks independently for a satisfied, declined or issued agreement by activation and template. The access gate additionally checks contact. | A left join adds a contact filter to status and counts joined rows. It ignores a mismatched contact and can change counts if multiple rows match. Normally a contact has one agreement per template. |
| No mapping | Foundations uses a deliberately unmet requirement. Other programs fall back to linked agreements, excluding retired templates except signed or waived ones. | Foundations computes zero requirements instead, with the same blocked outcome. Other fallback behavior stays the same. |
| Ordinary results | A decline wins. Otherwise all required signatures must be satisfied, or the status reflects issued versus unissued. Existing signature time and method are retained. No activation link means no action. | Equivalent for the same set of agreements. The replacement also sets an empty search path and reissues execution revocations. |

**Revised SQL versus installed SQL.** No change to the reviewed sync trigger, function body, search path, owner, permissions or activation gate. The definition SHA-256 before and after local installation was `5e4148550deeb2f5219e62551fdf2316784316ad77fa591a09b287936adb7db5`. The separate email trigger is intentionally recreated in the transaction. It calls the existing function only for a sent agreement with a send timestamp. In-app assignments generate no invitation. Existing trial and complimentary mail exclusions stay in place.

**Revised SQL versus #329.** The migration checks trigger bindings and known definitions before installing anything. Only the reviewed older recovery definition receives the #329 sync replacement. Unknown installations abort. The deployed path keeps its own price matcher. The payment appendix reads the selected price interval. Managed offers cannot be changed into paid terms, auto-claimed or assigned a paid contract. The original recipient and exact-offer checks can authorize a pending trial before membership changes. The installed onboarding context remains responsible for eligibility. Its verified primary recipient can sign a portal-only offer whose stored state is `not_sent`. The UI requires the explicit server flag, content, hash and unsigned state. Ordinary drafts stay inert.

The two private deposit and receipt tables, staff audit, unsigned correction, assignment, visibility checks, payment and onboarding wrappers, and currency overload remain. Installation makes no direct member or catalog row changes. For paid external enrollments, both the required signatures and deposit threshold must be met before the existing activation rules allow access. The last qualifying receipt or signature rechecks those rules. An accepted first signature freezes program and plan, even with payment pending.

## Why SQL must precede the overlay

The current database lacks all five new public call signatures.

| New call | Affected action |
| --- | --- |
| `assign_enrollment_agreement` | Assignment and resend |
| `preview_external_enrollment_deposit` | Calculate a proposed schedule |
| `record_external_enrollment_deposit` | Save the two-phase terms and initial payment |
| `record_external_enrollment_receipt` | Record subsequent payments and reevaluate the threshold |
| `staff_update_program` with `p_currency` | Qualify a one-time price with a currency. The older overload still supports normal edits. |

Without the SQL, the old `production_client_enrollment_state` can hide payment controls and omit blockers, template IDs, correction history and lock status. The old `save_production_client_plan_intent` still rejects issued unsigned terms. The old `my_onboarding_context` lacks the new claim and payment logic. The original signing RPC exists. A working login alone does not establish compatibility.

## Separate catalog step

The Programs page reads the saved catalog name. The overlay changes static copy only. After separate authorization, a staff member with Manage Programs can change only the names of `total-wellness-6` to **6-Month Wellness Intensive** and `total-wellness-12` to **12-Month Total Wellness Intensive**. Leave **Vitality Accelerator** untouched. Compare all fields on reload. The existing version-checked editor records the before and after values. A second audited edit can restore the previous names without rewriting signed snapshots. New records created in between keep their saved snapshots.

Neither intensive currently has a catalog currency or an active required mapping to a published client contract. A release flag alone does not supply these. Confirm the intended currency, approved legal mapping and payment schedule field before enabling those catalog workflows. Do not infer currency from test data.

## Verification and release order

- The recovered fixture passed 467 backend tests. A second, disposable PostgreSQL installation used reviewed function definitions, synthetic grant tables and users, and simulated founder eligibility. Six focused enrollment checks passed against this version, including both orders of signature and deposit. These are local checks, not a hosted repeat of the earlier acceptance run.
- Separate synthetic transactions checked full trial offer presentation, signing, prior grant revocation, membership switch and duration, complimentary signing, course-only signing without full access, and unchanged delivery counts. Price checks covered nulls, a stale snapshot, a mismatched interval and a decline. A name change and reversal for both fixtures yielded four audit entries with unchanged prices and enrollments.
- The member suite passed 28 tests, default suite 97, preview isolation 23 and locked recovery 15. The Office suite passed 104 and skipped two dependent on the complete historical snapshot. JavaScript syntax checks passed. The initial #333 overlay changed only the member script and two matching cache references relative to the original overlay.
- After review, rehearse this exact pair of artifacts on an isolated deployment. Before any authorized production change, verify the still-published baseline, validate the schema and ledger, check the catalog prerequisites and prepare database recovery. Install the reviewed migration once, refresh and verify the RPC signatures and old-client compatibility, then verify the complete unpublished candidate before any promotion. Leave the working release locked until review. Rolling static assets back does not roll SQL or receipts back.
