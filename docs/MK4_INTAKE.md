# MK4 member intake · Dec 12

Production release 6b1caeb7dbc033ccddb7f46e published and locked Dec 12 at 02:17:46 UTC. The Dec 11 live member and file-sharing code is ahead of the main checkout. Use the current locked release as the base. Publishing the repository root, historical public manifest, or the six files alone would lose other work.

## Source and counts

[Basecamp MK4 PDF](https://app.basecamp.com/6255808/buckets/48467554/uploads/10221142695), pages 5–11. SHA-256 `ca2727050dc2bd10a0b93e0bcafd1d829144bc5c4580cad7c7a44b8c4c4e45f6`. The chat uploads were unavailable. The question bank reconstructs Section 2 exactly after removing zero-width spaces and normalizing whitespace. The numbered subnotes at Diagnostic 104 are part of the prompt.

| Section | Numbered | Inputs |
|---|---:|---:|
| New Lead | 19 | 19 |
| Basic Info | 4 | 4 |
| Discovery Profile | 63 | 63 |
| Health Diagnostic | 133 | 144 |
| Total in MK4 | 219 | 230 |

Diagnostic 1 contains twelve separate ratings. Questions 2–133 add 132 inputs. Height and weight are absent from this copy of Section 2. They appear after Basic Info as two supplemental measurements, bringing the full path to 232. These answers do not write to the separate dashboard measurements.

## Roadmap acceptance

Read the latest completed, verified Adult self-assessment on the same contact. Never match by email, borrow a spouse or child assessment, recover a partial draft, or infer gender from a screening pathway. Historical summary-only imports cannot support field-level matching. The profile joins the live answers at read time. It never edits the source. The coach sees the full answered Roadmap alongside the intake, with direct member edits taking precedence.

The synthetic Roadmap case showed 226 inputs. Its six omissions follow.

| MK4 | Answer supplied by the Roadmap |
|---|---|
| Lead 1 | Both first and last name |
| Lead 2 | Email |
| Lead 3 | Phone |
| Lead 6 | Referral source including applicable detail |
| Diagnostic 3 | Most concerning symptoms |
| Diagnostic 93 | Bowel movement frequency with a numeric answer |

Blank values and nonspecific frequency responses stay in the form. Goals for 90 days do not cover the 6–12 month question. Medication use alone does not describe duration. The no-Roadmap case showed all 232 inputs. Nonapplicable written answers can be marked N/A.

## Production evidence

The production Supabase migration ledger assigned version 20261212015432. The original local filename used 20261212012932. The SQL is unchanged. Do not replay it. Verified RLS on the private table, no authenticated direct read, authenticated RPC access and no anonymous execute permission.

[Netlify deployment](https://app.netlify.com/projects/revitalizedacademy/deploys/6b1caa50322998e978ea7329) retained the full 704-file manifest of 6b1ca7ba3c2f5bd7e6cd7807 except for the two reviewed member entry point changes and four new assets. All 708 file digests, 21 production function IDs and digests, route configurations, five schedules and edge assets matched the candidate. All six affected production URLs returned matching bytes. The previous locked deployment is the rollback target.

Signed-out Chromium loaded [member intake](https://revitalizedacademy.com/member/intake/) and [coach review](https://revitalizedacademy.com/member/intake/?coach) with HTTP 200. The browser required an exception for the environment proxy certificate during this public check. Separate TLS-verified HTTP requests matched the release bytes. Both pages displayed “Return to your account to sign in again.” Anonymous read and clients requests returned HTTP 401, SQLSTATE 42501, “permission denied for function mk4_intake”.

### Signed-in production proof · Dec 12

Three production Auth accounts were provisioned with TEST MK4 labels, unique reserved email addresses and random passwords. The coach has assigned scope and only CRM view, coaching view/manage and private health view permissions among the default coach permissions. The synthetic coach has waived onboarding. No legal signature, payment or real client account was used. The two active members belong to an inactive TEST-only catalog entry through the existing migrated-client model. The Roadmap member has a seeded completed adult self-assessment with six overlapping answers. The full member has no assessment.

| Proof | Production result |
|---|---|
| TEST MK4 Roadmap | Passed. 226 distinct fields on 39 pages. The six skipped IDs match the table above. [Completed screen](../deployment-evidence/2026-12-12-mk4/done0.png) |
| TEST MK4 Full | Passed. All 232 distinct fields on 40 pages. [First page](../deployment-evidence/2026-12-12-mk4/full.png) and [completion](../deployment-evidence/2026-12-12-mk4/done1.png) |
| TEST MK4 Coach | Passed. The selector listed only these two records. Both had zero unanswered intake fields. The Roadmap record also showed the original answers. The coach saw “Shared in Client Files.” Only the Roadmap member saw the [PDF download](../deployment-evidence/2026-12-12-mk4/download.png) and the [Client Files listing](../deployment-evidence/2026-12-12-mk4/files.png). The downloaded bytes matched SHA-256 `68277db25cb1ac34fbe9084cd27f2ccb50d5ddae274de56941d8befd21935b01`. |
| Existing member | Passed. TEST MK4 Full reopened the completed profile, changed Lead 1 and saved. “TEST MK4 Full Updated” persisted on [reload](../deployment-evidence/2026-12-12-mk4/updated.png), fresh login and [coach review](../deployment-evidence/2026-12-12-mk4/coach-update.png). The coach selector is masked in that capture. |

The live screens ran in isolated Chromium contexts with the test environment proxy certificate exception. All three signed out successfully. No signup, billing or authentication recovery test was part of this proof.

The original intake check rejected migrated clients with HTTP 403. Migration 20261212021549 adds an intake-only path for active owner-linked, claimed, migrated memberships with both migration and coaching file eligibility and no enrollment activation. An enrollment must still pass the original checks. The first file metadata insert failed with HTTP 400, SQLSTATE 23514, client_workspace_document_path_check. [The repair](https://app.netlify.com/projects/revitalizedacademy/deploys/6b1caeb7dbc033ccddb7f46e) changed only member/intake/intake.js, preserving all function IDs, schedules and edge assets. The first update replay refreshed before the save request had finished. The successful replay waited for the edit form to close before refreshing.

## Release and hosted verification

1. Reconcile production history and check the existing habit access helpers, verified assessment drafts, snapshot decoder, and Dec 11 Client Files policies. The applied forward migration is `20261212015432_member_mk4_intake.sql`. The private table has RLS and no client grants. The RPC checks active membership or scoped private-health coaching permission. Revisions reject stale submissions.
2. Run `node scripts/prepare-member-intake.cjs LOCKED_STATIC_ROOT NEW_OVERLAY_DIR`. The script checks hashes for the serving onboarding JS and dashboard HTML and adds four new files. If hashes differ, review the current versions before updating the patch. Merge only these six files into the complete current static tree and retain deployed functions, redirects, headers and runtime bindings. Keep the previous complete release for rollback. Remove entry points first if reverting. Preserve stored answers.
3. Use synthetic accounts to verify signup, email confirmation, invitation claim, agreement and payment gates. After full access, follow **Complete your profile** from enrollment or Member Home. Save, reopen, finish, then update an answer. Repeat with the Roadmap case above.
4. Sign into the staff portal as the assigned coach. Open `/member/intake/?coach`, select the client, check the unified answers and upload a PDF up to 25 MB. Existing document policies govern sharing. The workspace requires a member-visible listing before Storage accepts a file. The listing briefly says “Uploading coaching plan” until the transfer succeeds. Only then does intake select it as the current plan. Failed transfers request archival. Check the latest plan at `/member/intake/` and all shared documents at `/member/files/`. Verify an unrelated client and unassigned coach cannot read it. The existing staff portal also supports People → client record → Manage Coaching → Files.
5. Verify both desktop and mobile using designated synthetic accounts.

## Local evidence

- `npm run test:member-intake` exercises the actual migration and DOM in PGlite and jsdom with synthetic auth, permission dependencies and a simulated Client Files service. It checks both paths, proxy exclusion, incomplete and stale saves, update, coach review, suspension, cross-contact denial, and byte-identical file download. This does not prove hosted Storage policies.
- `npm test` passed 58. Client lifecycle passed 18. Office recovery passed 104 with two skipped. Syntax checks passed 124. The isolated PostgreSQL 17 suite passed 427 in UTC. The America/Chicago run failed the unrelated CAD fourth-month date assertion at tests/backend/payments-v1.test.cjs line 544.
- Local static build and six-file overlay preparation passed. Signed-in evidence appears above.
