# Round 19 Advocate Office login evidence

**PARTIAL. Notification items 1 and 3 are NOT PROVEN.** Eight additional production GET requests returned Office session HTTP 200. The records lack the subject binding, a matched normal-use sign-in, and the rendered Office. Exception 3a remained held. Production continued to serve the existing locked deploy.

## Starting position and evidence surfaces

[R19-1’s establishment record][r191] carries the prior [R18-2 report][r182], [R17-2 report][r172], and the [recovery candidate][p163] at `d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557`. The Office line retains the work in [#175][p175] and [#181][p181]. The R19-2 evidence changes are **INDEPENDENT** on release assembly, NDA and Office presentation, production session and account authority, and reset recovery of the unshipped R15-2 [#187][p187] at `411b1b2`, R16-2 [#192][p192] at `92b6bd2`, R17-2 [#201][p201] at `b3a31c3`, and R18-2 [#206][p206] at `9e1c3114`. Their reports supply historical evidence. This branch makes no changes to their code, authority, or release artifacts.

The required surfaces were **PRODUCTION** for the Office route, published deploy, login paths 1–9, and existing reset delivery records. **HOSTED PREVIEW** was required for the eligible and denial screens and the capture-only recovery case and wrong-address control. **LOCAL** verification applied to tracked candidate files and receipts, with Netlify and Supabase control-plane reads reported as such. This public record uses bundle roster numbers in place of identities and omits private sign-in times, account identifiers and recipient details.

### Opening reachability

The initial production origin probe, `curl -sS -o /dev/null -I --max-time 15 -w 'http=%{http_code}\n' https://revitalizedacademy.com/`, returned exit 56, `curl: (56) CONNECT tunnel failed, response 403`, and `http=000`.

The remainder used `curl -sS --max-time 12 -o /dev/null -w '<label>_http=%{http_code} proxy_http=%{http_connect}\n' "$url"`. Each returned exit 56 and `curl: (56) CONNECT tunnel failed, response 403`.

| Surface | URL | Quoted result |
| --- | --- | --- |
| Hosted preview Portal | `https://r12g2-recovery--revitalizedacademy.netlify.app/portal/?workspace=affiliate` | `preview_http=000 proxy_http=403` |
| Hosted preview immutable deploy | `https://6b0d7f3eac2b1998e8274e29--revitalizedacademy.netlify.app/portal/` | `immutable_preview_http=000 proxy_http=403` |
| Production Office session | `https://revitalizedacademy.com/api/affiliate-office/session` | `office_http=000 proxy_http=403` |
| Hosted preview Auth | `https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health` | `preview_auth_http=000 proxy_http=403` |
| Production Auth | `https://voalfpxiyznnqfcqcymd.supabase.co/auth/v1/health` | `production_auth_http=000 proxy_http=403` |

R18-2's Nov 30 17:07 CST application probes already showed `status=000 connect=403`. This round's opening probes establish that the **allowlist gap** still blocked those origin requests from this workspace. Managed Environment Engineering owns restoring effective egress and obtaining a successful application-origin readback. The CONNECT responses stopped at the proxy. [R18-2 opening probes][r182]

## Pre-release gates

| Gate | Verdict and evidence |
| --- | --- |
| 1a. Complete release | **Diagnosed-and-owned.** The production Netlify control plane returned `currentDeploy.state=current id=6b08f18e7db6bef5873e5d1e`; deploy details returned `state=ready locked=true context=production commit_ref=null has_source_zip=false`. Matching live Netlify function names, digests and route counts and cron schedules to the [candidate inventory receipt][inventory] returned `{"functions_matching":15,"function_count":15,"routes":19,"schedules_matching":3,"office_routes":8,"office_routes_same":true,"preview_office_digest_matches_production":false}`. The private static and exact server bytes still need to be assembled and independently verified as one unpublished candidate. A scoped search of attachments, shared files, library files and checkout found `0` ZIP/release-manifest candidates. Release Engineering and the private release custodian own assembling the exact archives, comparing their byte digests and effective deploy metadata, and supplying the verified unpublished deploy. [Production deploy][prod-deploy] |
| 1b. NDA screens and temporary grant | **PASS carried on HOSTED PREVIEW.** The committed Chromium receipt, read using `git show d4598c5:docs/deployment-evidence/2026-11-30-office-recovery/dt-nda-final.json`, records unsigned `auth_status=200 office_status=403 subject_matches=true nda_ui=REVIEW_AND_SIGN_VISIBLE` and signed role-pending `auth_status=200 office_status=403 subject_matches=true nda_ui=SIGNED_WORKSPACE_SEPARATE_VISIBLE`. It also records `rls_preserved=true exact_rollback=true all_three_banned=true no_fixture_auth_sessions=true cleanup_pass=true`. The five-column grant was removed. [NDA receipt][nda] |
| 1c. Eligible sign-in | **PASS carried on HOSTED PREVIEW for the isolated candidate.** `git show d4598c5:docs/deployment-evidence/2026-11-30-office-recovery/dt-signed-in.json` records `auth_http=200 session_http=200 exact_subject_envelope=true office_visible=true logout_http=204`. The final receipt records `office_scope_acceptance=PASS_ALL_THREE`; the fresh Netlify metadata for deploy `6b0d7f3eac2b1998e8274e29` returned `state=ready context=deploy-preview`, one function and zero schedules. [Eligible receipt][signed-in] · [Preview deploy][preview-deploy] |

The scope of the carried PASS results is the isolated preview. `git diff --exit-code ae1da97..d4598c5 -- portal netlify/functions netlify/lib` returned exit 0 with no differences. `git show d4598c5:portal/portal-staff-onboarding.js | sha256sum` returned `b2263b982edde13a7b18d9871b6bc3a2208274d090bace3647c33fbd14a4f7e2`. The recorded local static receipt reports `candidate_files=487 unchanged_files=486 added_files=[] removed_files=[] function_bundles_included=false production_ready=false`. An assembled runtime with changed Office behavior needs the affected preview cases rerun. [Static release receipt][static]

### Office authority and NDA presentation

The production catalog inspection of `public.affiliate_friday_operation` returned `references_memberships=true references_auth_sessions=true requires_subject=true references_staff_agreement_view=false`. The underlying `private.affiliate_require_subject` also returned `references_auth_sessions=true`. This inspection was a production `SELECT` of `pg_proc` with `pg_get_functiondef`; it established the deployed authority rule, without exercising anybody's session.

`git show d4598c5:portal/portal-staff-onboarding.js | rg -n 'my_staff_agreements|Workspace access is checked separately|waiting for'` returned two `my_staff_agreements` lookups and three “Workspace access is checked separately” messages at lines 222, 267 and 280. That onboarding path presents agreement state separately. The locked deploy archive records the old controller hash `d4eb740611e2ca00abd4f20edd811f6bdf22156e43874db8cda70d5a4d08181e`; provenance for the earlier misleading wording is in the recovery report. The direct production asset read is blocked by the allowlist gap. The candidate also still has legacy dashboard labels in `portal/affiliate-office/pages.mjs` at lines 3, 7 and 8, located with `git show d4598c5:portal/affiliate-office/pages.mjs | rg -n 'Affiliate Dashboard|Affiliate Back Office'`. Office Release Engineering owns applying the Health Advocate wording in a reviewed candidate with the affected hosted acceptance rerun. [Recovery report][recovery] · [Candidate Office labels][labels]

## Production Office route diagnosis

**Classification (i), diagnosed-and-owned.** R18-6's position, as established by R19-1, is “Exception 3a did not execute and the route still serves the pre-fix deployment.” Netlify's current project and deploy readbacks identify the locked production deploy `6b08f18e7db6bef5873e5d1e`, published Nov 26 21:02:06 CST. The R18-2 record quotes the Nov 30 14:32:36 CST request as `GET https://revitalizedacademy.com/api/affiliate-office/session`, `status_code=403 content_type=application/json has_function_invocation=true has_edge_function_invocation=false logs=[]`, operation `type=function name=affiliate-friday-office`. This round's narrow Netlify `get_request_logs` for exact URL, `Branch=main`, `Method=GET`, `StatusCode=403` and 14:32:34–14:32:39 CST found one row, `2026-11-30T20:32:36.232163734Z GET 403 has_function_invocation=true has_edge_function_invocation=false log_count=0`. This carries the historical response forward. The exact caller and session class for that response remain a **named record gap**. Production Observability owns a retained subject-class and authorization-decision receipt for that specific request. [R19-1][r191] · [R18 route diagnosis][r182] · [Production deploy][prod-deploy]

**New production control-plane evidence.** Netlify `get_request_logs` for the exact Office session URL, `Branch=main`, `Method=GET`, and Nov 30 17:09:27–18:58 CST yielded `8` rows, each `status_code=200 has_function_invocation=true has_edge_function_invocation=false logs=[]`. The latest detailed request, at 18:53:00 CST, returned `method=GET status_code=200 content_type=application/json` and operation `type=function name=affiliate-friday-office`. The detailed record contains neither a subject field nor a session envelope or browser result. Production Observability and Release Engineering own matching a normal eligible sign-in to its response and Office render. These observations were read through Netlify's control plane while the serving-origin probe continued to fail at CONNECT. [Production Office route][prod-office]

## Exception 3a release and recovery packet

**Held on gate 1a.** Before the handoff, the published project pointer read `6b08f18e7db6bef5873e5d1e`. No release or corrective publication ran in R19-2. The last control-plane readback is under the same published deploy. Release Engineering and the private release custodian own these steps once the exact artifacts are available.

1. Pin [#163][p163] at `d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557` and keep the reviewed preview runtime `ae1da9798c26b0ba9af1c711eb638042ae881009` as the evidence baseline. Recover the retained private static archive, `149054638` bytes, SHA-256 `8906345c2a2173111d69b77211eee2507053344f2bb3e08762a0d388f198c9c5`, and the 15 matching server archives from their separate private retention. Keep the current deploy ID, lock, and prior complete artifacts for recovery. [Candidate recovery instructions][recovery]
2. In the pinned candidate with fresh private paths, use the tracked recovery and verification commands.

   ```sh
   npm ci --ignore-scripts
   npm run recover:locked-static -- --archive "$RVA_RELEASE_ARCHIVE" --output "$RVA_RELEASE_STATIC"
   npm run prepare:office-static -- --source "$RVA_RELEASE_STATIC" --output "$RVA_RELEASE_CANDIDATE"
   RVA_LOCKED_STATIC_DIR="$RVA_RELEASE_STATIC" RVA_RECOVERED_STATIC_DIR="$RVA_RELEASE_STATIC" npm run test:office-recovery
   npm run test:locked-static
   ```
3. Stage one complete unpublished candidate against the same authenticated Netlify site. Compare the complete static inventory and intended change, all 15 function names and digests, 19 routes, three name/cron pairs, effective redirects and headers, and production bindings against the live baseline. Verify intended Office changes against the reviewed candidate and carry any visitor-facing referral change under its own exception. Reverify affected hosted cases if the candidate changes.
4. Once every gate passes and classification (i) still holds, publish the reviewed complete candidate under exception 3a. Read back the published pointer and complete inventory. Obtain a subject-bound HTTP 200 session plus visible Office for an eligible Health Advocate's ordinary production sign-in. Bundle roster row 2 is an eligible path from the record. Release Engineering owns collecting the private receipt if that normal sign-in occurs.
5. If unpublished staging fails, verify the current published pointer. If a published candidate regresses, verify and stage a complete corrective package from the previous validated artifacts, preserving intervening authorized changes, before publishing the correction. Recheck each route, function and schedule after correction. [Locked production deployment][prod-deploy]

## Per-person production path status

A scoped production Supabase `SELECT` joined the named roster against `auth.users`, `private.affiliate_memberships`, `public.contacts`, and `public.referral_profiles`. Each of rows 1–9 returned `account_matches=1 confirmed=1 prior_sign_in=1 fresh_sign_in_since_r18_window=0 active_unrevoked_grant=1 membership_status=active`. The migration ledger returned `grant_migration_present=true` for `20261129005439`. This confirms the account and grant metadata. The last recorded sign-ins precede the new observability window for every roster row, and no response was correlated to an ordinary sign-in and render. All rows retain their R18-2 verdicts. [R18-2 roster evidence][r182]

| Bundle roster row | Required surface | Current verdict and closing owner |
| --- | --- | --- |
| 1, Founder | PRODUCTION | **NOT VERIFIED.** Release Engineering owns matched normal Founder sign-in and visible Portal. |
| 2 | PRODUCTION | **NOT VERIFIED.** Release Engineering owns matched normal Advocate sign-in, Office response and render. |
| 3 | PRODUCTION | **NOT VERIFIED.** Release Engineering owns matched normal Advocate sign-in, Office response and render. |
| 4 | PRODUCTION | **NOT VERIFIED.** Release Engineering owns matched normal Advocate sign-in, Office response and render. |
| 5 | PRODUCTION | **NOT VERIFIED.** Release Engineering owns matched normal Advocate sign-in, Office response and render. |
| 6 | PRODUCTION | **NOT VERIFIED.** Release Engineering owns matched normal Advocate sign-in, Office response and render. |
| 7 | PRODUCTION | **NOT VERIFIED.** Release Engineering owns matched normal Advocate sign-in, Office response and render. |
| 8 | PRODUCTION | **NOT VERIFIED.** The grant persists. The account holder's own dashboard render remains due, with Release Engineering owning receipt collection. |
| 9 | PRODUCTION | **NOT VERIFIED.** The grant persists. The account holder's own dashboard render remains due, with Release Engineering owning receipt collection. |
| 10, reset | HOSTED PREVIEW and PRODUCTION delivery records | **NOT VERIFIED.** Preview Auth and Managed Environment Engineering own the isolated hosted capture; Production Mail Operations owns the historical receipt. |

### Row 10 reset closing evidence

**HOSTED PREVIEW, diagnosed-and-owned.** The preview Auth probe above failed before origin. The Supabase connector's direct project lookup returned `INVALID_ARGUMENT`; the parent project's branch listing associated the designated preview ref with `is_default=false status=MIGRATIONS_FAILED preview_project_status=ACTIVE_HEALTHY`. This metadata provides no evidence of an isolated capture mailbox. Preview Auth owns establishing the exact branch binding and a capture-only test transport, then verifying the intended recipient and a wrong-address control within that harness. Managed Environment Engineering owns origin reachability. The R9-7 rehearsal carried by R18-2 was LOCAL. It captured one message, with verify HTTP 303, update HTTP 200 and later sign-in HTTP 200; the wrong-address control recorded zero recovery events and captured messages. That rehearsal supplies app-side evidence on its original surface. [R18-2 reset record][r182] · [R9-7 evidence][r97]

**PRODUCTION delivery, named record gap.** The scoped roster and retained `auth.audit_log_entries` SELECT for Nov 29 CST returned `account_matches=1 confirmed=1 prior_sign_in=1 fresh_sign_in_since_r18_window=0 active_unrevoked_grant=0 membership_status=null recovery_marker_set=0 recovery_audit_events=0 update_audit_events=0`. The public Auth health request was blocked by the proxy. Production Mail Operations owns the provider acceptance/delivery receipt for the original reset request. If provider history cannot supply it and a normal reset by the account holder is the only remaining evidence, the account holder owns that action through David. The NDA is outside the engineer's recovery work. No reset or contact was initiated. [Previous recovery record][p164]

**Proof set item 1, NOT PROVEN.** Release Engineering owns complete candidate assembly and the eligible real-account production login and dashboard receipt. **Proof set item 3, NOT PROVEN.** Release Engineering owns the named normal-use login receipts. Preview Auth and Managed Environment Engineering own hosted reset acceptance, and Production Mail Operations owns the historical delivery evidence.

[r191]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/codex/r19g-1-reconciliation/docs/operations/r19g-1-reconciliation-20261130.md
[r182]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/9e1c3114c8ab285184c9e77857f365563c25e268/docs/RVA_ROUND18_R18-2_LOGINS.md
[r172]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/b3a31c312e53e83c4b70051da8661270e2ed6aac/docs/RVA_ROUND17_R17-2_LOGINS.md
[r97]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/6e9a3b0/docs/R9-7-PORTAL-RECOVERY-EVIDENCE.md
[p163]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/163
[p164]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/164
[p175]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/175
[p181]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/181
[p187]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/187
[p192]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/192
[p201]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/201
[p206]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/206
[inventory]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/docs/deployment-evidence/2026-11-30-office-recovery/advocate-priority-continuation.json
[nda]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/docs/deployment-evidence/2026-11-30-office-recovery/dt-nda-final.json
[signed-in]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/docs/deployment-evidence/2026-11-30-office-recovery/dt-signed-in.json
[static]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/docs/deployment-evidence/2026-11-30-office-recovery/static-parity.json
[recovery]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/docs/RVA_ROUND12_G12-2_ADVOCATE_OFFICE.md
[labels]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/portal/affiliate-office/pages.mjs
[prod-deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e
[preview-deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0d7f3eac2b1998e8274e29
[prod-office]: https://revitalizedacademy.com/api/affiliate-office/session
