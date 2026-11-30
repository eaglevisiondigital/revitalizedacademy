# Round 17 Advocate Office logins

**PARTIAL. Notification items 1 and 3 are NOT PROVEN.** Netlify still publishes locked deploy `6b08f18e7db6bef5873e5d1e`. Release engineering owns assembling and verifying the complete Office candidate. Production sign-in and historical reset delivery still lack their required receipts.

## Starting record and candidate

The [R17-1 reconciliation register](https://github.com/eaglevisiondigital/revitalizedacademy/blob/codex/r17g-1-reconciliation/docs/operations/r17g-1-reconciliation-20261130.md) establishes the inherited heads and scope. The Office preview candidate is [#163](https://github.com/eaglevisiondigital/revitalizedacademy/pull/163) at `d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557`, with runtime `ae1da9798c26b0ba9af1c711eb638042ae881009`. The account and recovery history follows [#175](https://github.com/eaglevisiondigital/revitalizedacademy/pull/175) at `180f081ccdfd77a578c6f78f8e42ff4f54a48a15` and [#181](https://github.com/eaglevisiondigital/revitalizedacademy/pull/181) at `9aafafc02307c8d4de013e5a0c114657fa401c0e`.

**INDEPENDENT** of R15-2 [#187](https://github.com/eaglevisiondigital/revitalizedacademy/pull/187) at `411b1b2fafdc182735d4f3870c735c0a664de0f9` and R16-2 [#192](https://github.com/eaglevisiondigital/revitalizedacademy/pull/192) at `92b6bd2c6a4e11c750b0087922739ae1b022ff92` on Office release assembly, NDA presentation, account authority, and recovery. This branch starts on `main` at `79debed92925b920f9052d9c522a796bbf929223` and cites the draft evidence without importing draft changes. No release, grant, recovery email, or production data change occurred in R17-2.

## Candidate gates and required surfaces

| Gate | Required surface | Result and actual surface |
| --- | --- | --- |
| 1a. Complete Office release | Local private-artifact assembly and production Netlify control plane | **Diagnosed-and-owned.** Netlify `get_projects` selected exact site `revitalizedacademy` with `currentDeploy.id=6b08f18e7db6bef5873e5d1e` and `state=ready`. Netlify `get_deploy` returned `context=production locked=true has_source_zip=false published_at=2026-11-27T03:02:06.229Z`. Comparing `available_functions` and `function_schedules` to the pinned #163 receipt returned `function_digests_matching=15 function_route_counts_matching=15 live_function_routes=19 cron_schedules_matching=3`. The deploy reports `7 redirect rules processed` and `23 header rules processed`. The local static receipt says `candidate_files=487 unchanged_files=486 function_bundles_included=false production_ready=false`. Release Engineering and the private release custodian own joining the exact retained static and server artifacts and verifying an unpublished complete candidate against that inventory. The authorized source directories exposed to this handoff contain the Round 17 bundle and repository receipts. The exact release archives are a private custody input. [Pinned receipts](https://github.com/eaglevisiondigital/revitalizedacademy/tree/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/docs/deployment-evidence/2026-11-30-office-recovery) |
| 1b. NDA rendering and five-column preview grant | Hosted preview | **PASS, carried.** Chromium on the pinned preview reported `auth_status=200 office_status=403 subject_matches=true nda_ui=REVIEW_AND_SIGN_VISIBLE` for the unsigned case and `auth_status=200 office_status=403 subject_matches=true nda_ui=SIGNED_WORKSPACE_SEPARATE_VISIBLE` for the pending-role case. It also recorded `rls_preserved=true exact_rollback=true no_fixture_auth_sessions=true cleanup_pass=true`. The preview grant was removed, the original ACL and RLS were restored, and the test accounts were retired. [NDA receipt](https://github.com/eaglevisiondigital/revitalizedacademy/blob/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/docs/deployment-evidence/2026-11-30-office-recovery/dt-nda-final.json) |
| 1c. Office render for eligible test account | Hosted preview | **PASS, carried for the isolated preview.** Chromium recorded `auth_http=200 session_http=200 exact_subject_envelope=true office_visible=true` and the final receipt says `office_scope_acceptance=PASS_ALL_THREE`. Netlify `get_deploy` independently returned `id=6b0d7f3eac2b1998e8274e29 state=ready context=deploy-preview published_at=null functions=1 schedules=0`. The unchanged candidate runtime keeps the existing scoped proof attached. The complete production inventory is governed by gate 1a. [Eligible receipt](https://github.com/eaglevisiondigital/revitalizedacademy/blob/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/docs/deployment-evidence/2026-11-30-office-recovery/dt-signed-in.json) |

Local source comparison `git diff --exit-code ae1da97..d4598c5 -- portal netlify/functions netlify/lib` exited `0` with empty output. It compares candidate runtime to the receipt head. The candidate module `portal/portal-staff-onboarding.js` includes “Workspace access is checked separately.” The recovered Office title at `portal/affiliate-office/pages.mjs:3` retains the older wording. Office Release and CRM own the terminology disposition before a changed candidate goes through preview retest. The serving production asset remains unobserved here. [Candidate source](https://github.com/eaglevisiondigital/revitalizedacademy/tree/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/portal)

## Production 403 diagnosis and release decision

**Production control plane.** R16-2 says “Exception 3a was held.” The original Netlify production status count for `GET https://revitalizedacademy.com/api/affiliate-office/session` on `main` between 2:27 and 3:32 p.m. CST on November 30 was `items=[{"key":"403","count":1}]`. The current independent count returned the same aggregate. The fresh `get_request_logs` and `get_request_detail` reads identify the event at 2:32:36 p.m. CST with `method=GET status_code=403 content_type=application/json has_function_invocation=true has_edge_function_invocation=false logs=[]`. The operation is `type=function name=affiliate-friday-office`. The record supplies neither the session pattern nor the account class. The currently published deploy was published November 26 at 9:02 p.m. CST, before the Round 16 window. [Round 16 record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/92b6bd2c6a4e11c750b0087922739ae1b022ff92/docs/RVA_ROUND16_R16-2_LOGINS.md)

**Classification (i), diagnosed-and-owned.** Exception 3a did not execute and the route still serves the pre-fix deployment. The function invocation confirms the route reached the Office adapter. Whether the returned denial was correct for that caller remains a named record gap. The Netlify request detail omits the record class and authorization decision. Release Engineering owns collecting a subject-bound session receipt and render from ordinary production account-holder use after a verified release.

**Hosted application surfaces.** Anonymous `GET` connectivity probes used `curl -sS --max-time 12 -o /dev/null -w 'origin=%{http_code} connect=%{http_connect}\n' "$url"`. Each row returned `origin=000 connect=403`, `curl: (56) CONNECT tunnel failed, response 403`, and exit `56`.

| Required surface | Probed URL |
| --- | --- |
| Production Office application | `https://revitalizedacademy.com/api/affiliate-office/session` |
| Hosted preview Portal | `https://6b0d7f3eac2b1998e8274e29--revitalizedacademy.netlify.app/portal/?workspace=affiliate` |
| Hosted preview Office application | `https://6b0d7f3eac2b1998e8274e29--revitalizedacademy.netlify.app/api/affiliate-office/session` |
| Hosted preview Auth | `https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health` |

The environment reports `mode=restricted state=enforced allowed_hosts=[]`. The application probes were reachability re-observations. Managed Environment Engineering owns the allowlist gap for those application origins. The proxy's 403 reflects a separate boundary from the production function's logged 403.

**Exception 3a held at gate 1a.** The before and after published ID in this handoff is `6b08f18e7db6bef5873e5d1e`. Release Engineering owns the following staging and recovery sequence with the existing private release custodian.

1. Pin #163 and the exact locked deploy receipt above. Start with the retained 487-file static archive and all 15 digest-verified server archives. Preserve the currently published production pointer and the previous artifact identifiers. Reconcile the baseline if the published pointer has moved.
2. In fresh private directories, use the candidate source's existing recovery commands. `$RVA_RELEASE_ARCHIVE` is the retained static ZIP. `$RVA_RELEASE_STATIC` and `$RVA_RELEASE_CANDIDATE` are new directories. Run from the pinned candidate checkout.

   ```sh
   npm ci --ignore-scripts
   npm run recover:locked-static -- --archive "$RVA_RELEASE_ARCHIVE" --output "$RVA_RELEASE_STATIC"
   npm run prepare:office-static -- --source "$RVA_RELEASE_STATIC" --output "$RVA_RELEASE_CANDIDATE"
   RVA_LOCKED_STATIC_DIR="$RVA_RELEASE_STATIC" RVA_RECOVERED_STATIC_DIR="$RVA_RELEASE_STATIC" npm run test:office-recovery
   npm run test:locked-static
   ```

3. Stage the same reviewed static candidate with all 15 retained server bundles on an unpublished deploy. Require 487 static files with only the reviewed delta, 15 matching function digests, 19 route entries, three schedules, all effective redirects and headers, and verified production runtime bindings. Capture the unpublished deploy ID. Any changed candidate must re-pass the affected hosted preview cases. Any missing artifact or binding stops promotion.
4. When gate 1a and authorization are satisfied, the authorized release operator can publish that verified complete candidate. Re-read the published pointer, lock status, and exact inventory. Obtain the real-account acceptance receipt described below.
5. If unpublished staging fails, verify that the prior published pointer still serves. For a regression on a published candidate, prepare a fix-forward package from the previously verified static and server bytes, preserving any intervening authorized changes. Verify and stage the complete package before any corrective publication.

## Account-path and reset scoring

The required surface for roster positions 1–9 is production. Supabase production returned `ACTIVE_HEALTHY`. A scoped, SELECT-only roster query returned nine unique confirmed accounts with `recorded_sign_in=true active_membership=true granted_at_authority=true` using `private.affiliate_referral_authority(user_id) IS TRUE`. Direct contact and referral-profile name matching covered eight positions. The ninth name matched the Auth profile. Its linked records independently corroborated the match with `membership_links=1 contact_links=1 matching_contact_email_links=1 same_active_referral_links=1 authority_granted=true`. No subject-bound production Office or Founder render was available during this handoff. The private account activity remains outside the public report.

| Bundle roster position | Required surface | Verdict and owner |
| --- | --- | --- |
| 1, Founder | Production | **NOT VERIFIED.** Release Engineering owns obtaining the normal Founder sign-in and portal-render receipt. |
| 2 | Production | **NOT VERIFIED.** Release Engineering owns collecting a subject-bound Office `200` and visible dashboard from normal account-holder use. |
| 3 | Production | **NOT VERIFIED.** Release Engineering owns the same Office session and render receipt. |
| 4 | Production | **NOT VERIFIED.** Release Engineering owns the same Office session and render receipt. |
| 5 | Production | **NOT VERIFIED.** Release Engineering owns the same Office session and render receipt. |
| 6 | Production | **NOT VERIFIED.** Release Engineering owns the same Office session and render receipt. |
| 7 | Production | **NOT VERIFIED.** Release Engineering owns the subject-bound session and render receipt. |
| 8 | Production | **NOT VERIFIED.** Production migration `20261129005439` returned `migration_matches=1`. Release Engineering owns capturing this account holder's normal signed-in dashboard view when available. |
| 9 | Production | **NOT VERIFIED.** Production migration `20261129005439` returned `migration_matches=1`. Release Engineering owns capturing this account holder's normal signed-in dashboard view when available. |
| 10, recovery | Hosted preview capture and production delivery history | **NOT VERIFIED.** Preview Auth and Managed Environment Engineering own the isolated capture runner and origin access. Production Mail Operations holds any historical delivery event. |

**Recovery evidence and named gaps.** R16-2 called the replay “capture-only preview.” The original [R9-7 receipt](https://github.com/eaglevisiondigital/revitalizedacademy/blob/6e9a3b0/docs/R9-7-PORTAL-RECOVERY-EVIDENCE.md) labels the actual GoTrue and Mailpit services `LOCAL` and reports exact synthetic inbox `captured exactly 1 reset message`, verification `HTTP 303`, update `HTTP 200`, fresh sign-in `HTTP 200`, and wrong address `recovery events +0, captured messages +0`. [G12-5](https://github.com/eaglevisiondigital/revitalizedacademy/pull/164) also describes a disposable, internal-network replay. Local `git diff --exit-code 180f081..d4598c5 -- portal/portal.js portal/password-reset.html` exited `0` with empty output. The unchanged replay is carried as **LOCAL** evidence. The designated preview `get_project` returned `NotFoundException: Project not found`, and the preview Auth health probe could not reach origin. Preview Auth owns confirming the isolated callback and a capture-only delivery path, then running both controls there.

Production read-only Auth inspection found no retained audit record in the bounded November 29 account window and no current recovery marker. Neither observation establishes the mail outcome. G12-5 reports historical recovery and account-update events. The missing record is the historical mail-provider acceptance or delivery event for the original recovery message, held by Production Mail Operations. If delivery cannot be recovered and only the account holder's own reset can produce the missing evidence, that action belongs to the account holder through David. This handoff triggered no mail. Office access for the recovery account remains pending behind the NDA.

**Item 1 NOT PROVEN.** A real eligible Health Advocate's ordinary production sign-in must return a subject-bound Office `200` and render the dashboard on the verified release. Release Engineering owns collecting the receipt from normal use.

**Item 3 NOT PROVEN.** Release Engineering owns the nine current account-path receipts, Preview Auth owns the gated hosted reset exercise, and Production Mail Operations owns the November 29 delivery record. The production metadata and local recovery evidence cannot satisfy these remaining observations.
