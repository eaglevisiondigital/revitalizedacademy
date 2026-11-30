# Round 14 Advocate Office login and release evidence

**Partial. Notification items 1 and 3 are NOT PROVEN.** The Office candidate remains pinned to `ae1da9798c26b0ba9af1c711eb638042ae881009` in draft PR #163. This handoff stacks on draft PR #175 at `180f081ccdfd77a578c6f78f8e42ff4f54a48a15`, which adds evidence only. The Round 14 reconciliation establishes the inherited state. [R14-1 starting register](https://github.com/eaglevisiondigital/revitalizedacademy/blob/2d7974f3eb0f91f1a3da9401fb447901a3afbaaa/docs/RVA_ROUND14_R14-1_RECONCILIATION.md) · [Office candidate](https://github.com/eaglevisiondigital/revitalizedacademy/pull/163) · [Prior handoff](https://github.com/eaglevisiondigital/revitalizedacademy/pull/175)

## Release gates

| Gate | Evidence and disposition |
| --- | --- |
| Complete package | **Diagnosed and owned.** Netlify `get_deploy` on the published deploy returned `state=ready, locked=true, context=production, functions=15, routes=19, schedules=3, has_source_zip=false`. All three schedules run at `* * * * *` and are named `payment-worker`, `health-hope-live-worker` and `health-hope-live-retention`. The prior custody receipt records `function_digests_matching=15, schedules=3`, and the pinned frontend receipt records `candidate_files=487, unchanged_files=486, changes=1, added_files=[], removed_files=[]`. The candidate onboarding file's freshly computed SHA-256 is `b2263b982edde13a7b18d9871b6bc3a2208274d090bace3647c33fbd14a4f7e2`, which matches the receipt. The checked-out build has 395 files and the recovery verifier rejects it with `{"error":"Unexpected file: BUILD70-RESTORE-NOTES.txt","status":"error"}`. The private release custodian and release engineering own staging the verified static archive and exact 15 server bundles together, then reading back the full prepublication inventory. |
| Two hosted NDA screens | **Diagnosed and owned.** Preview SQL in a read-only transaction returned `table_select=false, staff_rls=true, staff_rpc_allowed=true, staff_rpc_security_definer=false, nda_view_select=true, effective_select_columns={}`. The invoker staff lookup cannot complete in the current ACL. The historical grant and removal status remains **UNREPORTED**. The local session, via David, owns the project-bound application, two hosted screen receipts, revocation, and final ACL evidence for the approved temporary procedure. |
| Three-pattern hosted Office session | **PASS on the inherited isolated preview.** The recorded Chromium run for `6b0d7f3eac2b1998e8274e29` reports `eligible auth=200, session=200, exact_subject_envelope=true, office_visible=true`, `unsigned auth=200, session=403, office_visible=false`, and `signed_role_pending auth=200, session=403, office_visible=false`. Cleanup reported `active_test_sessions=0`. Both negative cases report `nda_screen_verified=false`. Current Netlify `get_deploy` on that ID returned `state=ready, context=deploy-preview, published_at=null, functions=1, routes=8, schedules=0`. The release package needs its own candidate-bound repeat if its composition differs. |
| Direct hosted checks | **Diagnosed and owned.** The proxy returned `CONNECT tunnel failed, response 403` and `http=000 connect=403` for the Office Portal, immutable preview Office session, preview Auth health, and original production NDA asset GET. The managed environment owner must verify enforced connectivity for the named hosts. This is the allowlist gap. |

[Static parity](deployment-evidence/2026-11-30-office-recovery/static-parity.json) · [Function custody receipt](deployment-evidence/2026-11-30-office-recovery/dt-continuation.json) · [Hosted Chromium receipt](deployment-evidence/2026-11-30-office-recovery/dt-signed-in.json)

The same read-only probe ran against each of the four endpoints.

```text
$ curl -sS --max-time 15 -o /dev/null -w 'url=%{url_effective} http=%{http_code} connect=%{http_connect}\n' "$url"
curl: (56) CONNECT tunnel failed, response 403
http=000 connect=403
```

## Release and rollback

Netlify project readback returned `currentDeploy.id=6b08f18e7db6bef5873e5d1e` and `state=ready`. The release is gated on package custody and hosted NDA observations. The candidate replaces the production archive's “Access remains restricted until Justyn approves your role and permissions” wording with copy that says “Workspace access is checked separately.” `git diff --exit-code ae1da9798c26b0ba9af1c711eb638042ae881009..HEAD -- portal netlify/functions netlify/lib scripts tests` exited `0`. The locked archive documents the wording at the recorded production pointer. The direct asset probe could not independently read the serving bytes.

The R14-4 naming sweep surfaced additional legacy copy in this separate Office candidate. A source search returned `portal/index.html:135,2984,2987` for the Office access heading, footer link and landmark, `portal/portal.js:123` for account switching, `portal/affiliate-office/app.mjs:32,45` for access-ended and dashboard landmark text, and `portal/affiliate-office/pages.mjs:3` for “Your Affiliate Dashboard.” This is **diagnosed and owned** by Office release engineering with Portal CRM. The “Health Advocate” substitutions require a reviewed static inventory and candidate-bound hosted acceptance before release. The pinned recovery receipt covers the earlier three NDA messages in one file.

1. Check out the immutable #163 candidate and stage the private release artifacts. The recovered snapshot and candidate use fresh output directories. Run the archive verification before assembly.

   ```sh
   npm ci --ignore-scripts
   npm run recover:locked-static -- --archive "$RVA_RELEASE_ARCHIVE" --output "$RVA_RELEASE_STATIC"
   node scripts/prepare-office-static.cjs --source "$RVA_RELEASE_STATIC" --output "$RVA_RELEASE_CANDIDATE"
   RVA_LOCKED_STATIC_DIR="$RVA_RELEASE_STATIC" RVA_RECOVERED_STATIC_DIR="$RVA_RELEASE_STATIC" npm run test:office-recovery
   npm run test:locked-static
   ```

2. Pair the 487-file candidate with the exact 15 retained function bundles and route and schedule configuration. Match each bundle digest, all three schedule pairs, all routes, redirects, headers and runtime contexts to the current published deploy. Retain the original full archive, original server bundles, and locked deploy ID as rollback evidence. The release custodian owns the transport receipt for the verified complete-package upload path.
3. In the approved local preview procedure, record the eligible Office dashboard and show that the unsigned NDA opens its review prompt and the signed NDA with pending role shows the signed NDA plus the distinct workspace check. Preserve the two `403` Office denials, then record revocation and zero active synthetic sessions. If the exact release assembly differs from the accepted preview, repeat the three hosted session observations on the assembled candidate in isolated preview.
4. Use the complete-package upload path to make an unpublished deploy. Read back every gate before considering publication under exception 3a. Recheck the live pointer before publishing so a parallel authorized release cannot be unintentionally reverted. After publishing, verify the active deploy and lock, function digests, routes, schedules, and normal subject-bound production Office session. For a postpublication regression, the release operator restores the exact prior reviewed production deploy and verifies the pointer, lock and complete inventory against the baseline before closing the incident.

## Current production readback and recovery

Production Supabase connector queries used `BEGIN READ ONLY` and `ROLLBACK` with scoped SELECTs over the named Auth, profile, staff, and membership records. The readback returned `10/10 confirmed Auth accounts; 9/9 active unrevoked memberships; 9/9 current authority; 9/9 Office policy; 9/9 referral authority; 2/2 active Owner rows with the co-founder exemption`. The recovery-only account returned `confirmed=true, password_present=true, membership=null, current_authority=false`. Individual account evidence stays in the private handoff record. Netlify `get_counts` for the production Office session route, branch `main`, method `GET`, November 30 12:25–13:29 CST returned `HTTP 200=1`. This count carries no subject or dashboard evidence.

**Item 1 is NOT PROVEN.** Release engineering owns the gated candidate and, after release, the receipt for an ordinary sign-in by an affected Health Advocate. The receipt records the released deploy, timestamp, account-bound session outcome and visible dashboard.

**Item 3 is NOT PROVEN.** All nine current roster grants pass read-only checks. Each account holder's ordinary Office receipt remains a **named record gap** in the private handoff record. The account holder or an operator observing the authorized normal session owns the timestamped response and render. The historic recovery evidence records an accepted request, recovery-classified HTTP `303`, successful account updates and a current password credential. The historical delivery receipt remains a **named record gap** with the mail provider. November 29 Supabase `query_logs` returned `auth recovery rows=1, auth and edge delivery-signal rows=0` for the aggregate recovery and mail-delivery keyword filter. That filter gives no provider receipt or recipient association. [Round 12 historical evidence](https://github.com/eaglevisiondigital/revitalizedacademy/pull/164)

Hosted password reset remains **diagnosed and owned**. The current `portal/portal.js` and `portal/password-reset.html` hashes match their locked static manifest entries and are byte-identical to the inputs assessed by #175. The current Office preview omits the reset page and the retained production sources bind recovery to production. R9-7's disposable GoTrue and Mailpit replay recorded `recovery events +1, captured messages +1, verification HTTP 303, password update HTTP 200, fresh sign-in HTTP 200` for the exact synthetic address. The wrong-address control recorded `recovery events +0, captured messages +0`. Preview Deployment and Auth own producing an immutable preview with its own Auth bindings, reset callback, and capture-only mail route for a reserved synthetic address. [R9-7 replay](https://github.com/eaglevisiondigital/revitalizedacademy/pull/137) · [Pinned recovery source](https://github.com/eaglevisiondigital/revitalizedacademy/pull/153)

## Local verification

```text
$ npm run test:locked-static
Ran 15 tests
OK
$ node --test tests/affiliate-friday-office.test.mjs tests/affiliate-office-client.test.mjs tests/affiliate-friday-referral.test.mjs tests/staff-onboarding-agreements.cjs tests/staff-session-runtime.cjs tests/payments-v1.test.mjs tests/office-preview-build.cjs
tests 50
pass 49
fail 0
skipped 1
```

The skip is the full recovered Portal, NDA, and Office composition test. It requires the verified private static archive.
