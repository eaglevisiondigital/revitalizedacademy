# Round 15 Health Advocate Office login evidence

**Partial. Notification items 1 and 3 are NOT PROVEN.** The isolated hosted Office and NDA screens have prior candidate-bound proof. Release engineering still needs the complete production assembly and its equivalent hosted acceptance. The published pointer is `6b08f18e7db6bef5873e5d1e`. The Round 15 branch extends the evidence from #181, which stacks on #175 and the Office runtime in #163. [R15-1 starting record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/b7e7fe1067ec576b40709f4e9b28c184e40687df/docs/RVA_ROUND15_R15-1_RECONCILIATION.md) · [R14-2](https://github.com/eaglevisiondigital/revitalizedacademy/pull/181) · [R13-2](https://github.com/eaglevisiondigital/revitalizedacademy/pull/175) · [Office recovery](https://github.com/eaglevisiondigital/revitalizedacademy/pull/163)

## Release gates

| Gate | Disposition and evidence |
| --- | --- |
| 1a. Complete release assembly | **Diagnosed-and-owned.** Netlify `get_project` returns `currentDeploy.id=6b08f18e7db6bef5873e5d1e, state=ready`. `get_deploy` returns `state=ready, locked=true, context=production, functions=15, routes=19, schedules=3, has_source_zip=false`. The pinned custody receipt records `function_digests_matching=15, schedules=3` and the static parity receipt records 487 files, 486 identical, one changed, zero added and zero removed. `sha256sum portal/portal-staff-onboarding.js` returns `b2263b982edde13a7b18d9871b6bc3a2208274d090bace3647c33fbd14a4f7e2`, matching that receipt. The retained static ZIP and exact server bundle bytes are unavailable in the round workspace. `python3 scripts/recover-locked-deploy.py --verify-dir /workspace/revitalizedacademy/production-dist` returns `{"error":"Unexpected file: BUILD70-RESTORE-NOTES.txt","status":"error"}`. The private release custodian and release engineering own staging the exact retained bytes together and obtaining prepublication inventory parity. |
| 1b. Two hosted NDA screens | **PASS on immutable Office preview, from the post-R14 #163 receipt.** Chromium at `6b0d7f3eac2b1998e8274e29` reports unsigned `auth_status=200, office_status=403, subject_matches=true, nda_ui=REVIEW_AND_SIGN_VISIBLE` and role-pending `auth_status=200, office_status=403, subject_matches=true, nda_ui=SIGNED_WORKSPACE_SEPARATE_VISIBLE`. Both rows record `office_visible=false`. The five-column grant was applied on preview and its precise rollback is recorded as `rls_preserved=true, exact_rollback=true`, with `no_fixture_auth_sessions=true`. Fresh preview connector `BEGIN READ ONLY` catalog SQL returned `staff_table_select=false, staff_rls=true, nda_view_select=true, effective_select_columns={}`. |
| 1c. Three hosted session patterns | **PASS on immutable Office preview, from pinned receipts.** Chromium records eligible `auth=200, session=200, exact_subject_envelope=true, office_visible=true`, unsigned `auth=200, session=403, office_visible=false`, and signed role-pending `auth=200, session=403, office_visible=false`. The final receipt records `office_scope_acceptance=PASS_ALL_THREE`. Current Netlify `get_deploy` for that preview returns `state=ready, context=deploy-preview, published_at=null, functions=1, routes=8, schedules=0`. The exact production assembly needs its own isolated hosted repeat before publication. |
| Hosted spot verification | **Diagnosed-and-owned.** `curl -sS --max-time 12 -o /dev/null -w 'http=%{http_code} connect=%{http_connect}\n' "$url"` returned `curl: (56) CONNECT tunnel failed, response 403` and `http=000 connect=403` for the immutable preview Portal, immutable preview session, preview Auth health, production session, and production NDA script. The managed environment owner owns verifying proxy enforcement for those origins. This is the allowlist gap. |

`git diff --exit-code ae1da9798c26b0ba9af1c711eb638042ae881009..d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557 -- portal netlify/functions netlify/lib` exits zero with no output. The follow-up at `d4598c5` adds presentation evidence. The earlier R14 state of the grant was unreported. [Static parity receipt](deployment-evidence/2026-11-30-office-recovery/static-parity.json) · [Server custody receipt](deployment-evidence/2026-11-30-office-recovery/dt-continuation.json) · [Signed-in receipt](deployment-evidence/2026-11-30-office-recovery/dt-signed-in.json) · [Post-R14 NDA and ACL receipt](https://github.com/eaglevisiondigital/revitalizedacademy/blob/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/docs/deployment-evidence/2026-11-30-office-recovery/dt-nda-final.json)

## Production release and recovery

Exception 3a did not run in Round 15. The previous round's consolidation reports no Office production release. Latest Netlify project metadata points to the same locked deploy. The archived production script still carries the wording “Access remains restricted until Justyn approves your role and permissions.” The candidate’s three message corrections say “Workspace access is checked separately.” The serving production asset could not be fetched through the proxy. Source `git grep` still finds separate legacy labels in the candidate at `portal/index.html:135,2984,2987`, `portal/portal.js:123`, and `portal/affiliate-office/pages.mjs:3`, including “Your Affiliate Dashboard.” Office release engineering owns those copy changes with CRM and the candidate-bound static parity and hosted recheck. [R14 consolidation](https://github.com/eaglevisiondigital/revitalizedacademy/pull/184) · [Locked production deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e)

The release operator has the following candidate and recovery procedure.

1. Pin the Office runtime in #163 at `ae1da9798c26b0ba9af1c711eb638042ae881009`, with the later hosted acceptance receipt at `d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557`. Receive the exact archive and all 15 server bundles in private release custody. Run the verified recovery and candidate builder into fresh directories, then run both archive-backed suites before staging.

   ```sh
   npm ci --ignore-scripts
   npm run recover:locked-static -- --archive "$RVA_RELEASE_ARCHIVE" --output "$RVA_RELEASE_STATIC"
   node scripts/prepare-office-static.cjs --source "$RVA_RELEASE_STATIC" --output "$RVA_RELEASE_CANDIDATE"
   RVA_LOCKED_STATIC_DIR="$RVA_RELEASE_STATIC" RVA_RECOVERED_STATIC_DIR="$RVA_RELEASE_STATIC" npm run test:office-recovery
   npm run test:locked-static
   ```

2. Preserve the complete live inventory and current public routing. Compare each of the 15 digests, all 19 function route entries, the three schedules, effective redirects and headers, and production runtime scopes against the live pointer. Netlify reads the schedules as `payment-worker`, `health-hope-live-worker`, and `health-hope-live-retention`, each `* * * * *`. Keep the verified original static snapshot and server artifacts available for recovery. If the referral handoff publishes first, reconcile the new authorized baseline and retain its changes before packaging.
3. Run isolated hosted acceptance on the assembled candidate with scoped preview bindings. Capture normal eligible sign-in, subject-bound HTTP 200 and Office render, both expected subject-bound 403 outcomes, both NDA presentations, and fixture cleanup. The existing one-function preview cannot verify the complete package inventory. Obtain the complete-package upload receipt from the custodian, stage an unpublished deploy, and read back its full inventory and the still-current production pointer before publishing under exception 3a.
4. Use the exact reviewed assembly for publication. Verify the new production pointer, lock, full inventory and subject-bound Office authorization. An unpublished failure leaves the existing pointer serving. For a postpublication regression, release engineering owns a fix-forward package from the prior verified static and server bytes with any independently released changes reconciled, then verifies the recovered behavior and complete deployed inventory against the pinned baseline.

## Notification evidence

**Item 1 is NOT PROVEN.** The owning closure is a normal production sign-in by a real affected Health Advocate on the reviewed released build. Release engineering owns a private receipt that binds the build, timestamp, authenticated subject, HTTP 200 session and rendered dashboard. The signed-in receipt is a **named record gap**. The prior `HTTP 200=1` is an aggregate. The new Netlify `get_counts` for branch `main`, method `GET`, production Office session, 1:29–2:15 p.m. CST returned `items=[]`.

**Item 3 is NOT PROVEN.** Production connector reads used `BEGIN READ ONLY` and `ROLLBACK`. The scoped checks read account confirmation and prior sign-in presence, active/unrevoked `private.affiliate_memberships`, policy field presence, the stable `private.affiliate_referral_authority` predicate, and active Owner state where applicable. The nine roster records have prior Auth activity and active membership authority. An Auth sign-in timestamp and referral authority each measure a separate part of the path. Neither proves the Office session and render together. The following rows follow the bundle's roster order. The individual evidence with identifiers and dates belongs in the private handoff.

| Roster row | Redacted production evidence | Verdict and owner |
| --- | --- | --- |
| 1 | `matches=1 confirmed=true prior_auth_sign_in=true active_unrevoked=true policy_fields_present=true current_referral_authority=true active_owner=true owner_nda_exemption=true` | **NOT VERIFIED.** Named record gap. Owner and release engineering own the ordinary founder sign-in, session and Portal receipt. |
| 2 | `matches=1 confirmed=true prior_auth_sign_in=true active_unrevoked=true policy_fields_present=true current_referral_authority=true` | **NOT VERIFIED.** Named record gap. Account holder and release engineering own the current released Office receipt. |
| 3 | `matches=1 confirmed=true prior_auth_sign_in=true active_unrevoked=true policy_fields_present=true current_referral_authority=true` | **NOT VERIFIED.** Named record gap. Account holder and release engineering own the current released Office receipt. |
| 4 | `matches=1 confirmed=true prior_auth_sign_in=true active_unrevoked=true policy_fields_present=true current_referral_authority=true` | **NOT VERIFIED.** Named record gap. Account holder and release engineering own the current released Office receipt. |
| 5 | `matches=1 confirmed=true prior_auth_sign_in=true active_unrevoked=true policy_fields_present=true current_referral_authority=true` | **NOT VERIFIED.** Named record gap. Account holder and release engineering own the current released Office receipt. |
| 6 | `matches=1 confirmed=true prior_auth_sign_in=true active_unrevoked=true policy_fields_present=true current_referral_authority=true` | **NOT VERIFIED.** Named record gap. Account holder and release engineering own the current released Office receipt. |
| 7 | `matches=1 confirmed=true prior_auth_sign_in=true active_unrevoked=true policy_fields_present=true current_referral_authority=true`. The matching name was in Auth user metadata. The independent membership predicate supplied authority. | **NOT VERIFIED.** Named record gap. Account holder and release engineering own the current released Office receipt. |
| 8 | `matches=1 confirmed=true prior_auth_sign_in=true active_unrevoked=true policy_fields_present=true current_referral_authority=true active_owner=true owner_nda_exemption=true` | **NOT VERIFIED.** Named record gap. Account holder and release engineering own the subject-bound personally rendered Office result. |
| 9 | `matches=1 confirmed=true prior_auth_sign_in=true active_unrevoked=true policy_fields_present=true current_referral_authority=true` | **NOT VERIFIED.** Named record gap. Account holder and release engineering own the subject-bound personally rendered Office result. |
| 10, reset | `matches=1 confirmed=true prior_auth_sign_in=true active_unrevoked=false current_referral_authority=false reset_password_present=true` | **Delivery unverified.** Named record gap. The provider receipt for the Nov 29 recovery event belongs with the mail operator. |

The Round 14 recovery history records an accepted request, recovery-classified HTTP 303, successful account updates, a password credential, and `auth recovery rows=1, auth and edge delivery-signal rows=0` under its aggregate filter. The R9-7 capture-only disposable service test used a synthetic address. Its preserved transcript reports `captured messages +1, verification HTTP 303, password update HTTP 200, fresh sign-in HTTP 200`. Its wrong-address control reports `captured messages +0`. `git diff --exit-code 180f081..HEAD -- portal/portal.js portal/password-reset.html` exits zero, and both current file hashes match the locked manifest. A new live reset run would lack a preview-bound reset callback and capture-only mail route. Preview Deployment and Auth own assembling those bindings if a changed implementation needs replay. [Historical production recovery](https://github.com/eaglevisiondigital/revitalizedacademy/pull/164) · [R9-7 replay](https://github.com/eaglevisiondigital/revitalizedacademy/pull/137)

## Local verification

```text
$ npm run test:locked-static
Ran 15 tests
OK

$ node --test tests/affiliate-friday-office.test.mjs tests/affiliate-office-client.test.mjs tests/staff-onboarding-agreements.cjs tests/staff-session-runtime.cjs tests/payments-v1.test.mjs tests/office-preview-build.cjs
tests 46
pass 45
fail 0
skipped 1
```

The full `npm run test:office-recovery` reported `tests 51, pass 49, fail 1, skipped 1`. The one failure was `Recover the locked deploy first, or set RVA_RECOVERED_STATIC_DIR to its extracted static directory.` The skipped composition check requires `RVA_LOCKED_STATIC_DIR`. Both are **diagnosed-and-owned** by release engineering and the private release custodian, who can run the archive-backed command once the exact retained source is staged.
