# Round 21 R21-2 Advocate Office and login evidence

**PARTIAL. Notification items 1 and 3 remain NOT PROVEN.** Exception 3a is held. The pinned source, existing hosted receipts, current production inventory, and ordered execution steps are staged. Release Engineering still needs the private artifact bytes and a verified combined release. Managed Environment Engineering owns the allowlist gap. Production Observability and Mail Operations own the remaining production evidence.

## Evidence surfaces and lineage

**PRODUCTION** is required for the current deployment, Office route, roster rows 1–9, and historical reset delivery. **HOSTED PREVIEW** is required for Office and NDA acceptance and a reset transport isolated from real delivery. **LOCAL** establishes source, archived receipts, and packaging-tool behavior. Production management-plane results establish deployment, log, or account metadata only.

R21-1’s unified register identifies the six prior login handoffs at #187, #192, #201, #206, #210 and #221. Its Round 20 reconstruction uses the GitHub evidence where the task-page record is unavailable. [R21-1 reconciliation][r211]

The prior Round 20 GitHub report is [PR #221 at `34ee2c1e219039416c9c28db3442aff75ff92686`][r202]. The Office source and digest inventory are [PR #163 at `d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557`][p163], with eligible hosted evidence at `ae1da9798c26b0ba9af1c711eb638042ae881009` and the server custody checkpoint at `22b4e37537837c83d35069edd2634acc7885fa98`. Round 13 [#175][p175] and Round 14 [#181][p181] carry the earlier Office lineage. This branch is an independent record based on GitHub `main` `79debed92925b920f9052d9c522a796bbf929223`.

**INDEPENDENT** on release assembly, NDA and Office presentation, production session and authority, and reset recovery from the unshipped R15-2 [#187][p187], R16-2 [#192][p192], R17-2 [#201][p201], R18-2 [#206][p206], R19-2 [#210][p210], and R20-2 [#221][r202] changes. Historical evidence is cited at its recorded scope. This document changes no executable or deployable source and has no new draft PR. The pinned candidate and evidence PR #163 remain the review surface for the Office change.

## 1. Opening reachability and release gates

Each probe used `curl -sS --max-time 12 -o /dev/null -I -w '<label> origin_http=%{http_code} connect_http=%{http_connect}\n' "$url"`. Round 20 recorded the same CONNECT result. Cloud Runtime `environment_status` returned `allowed_hosts=[]`, an empty intersection of effective allowed hosts with the required application domains, and `network_policy.state=enforced`.

| Surface | URL | November 30 CST result |
| --- | --- | --- |
| PRODUCTION | `https://revitalizedacademy.com/` | `production-origin origin_http=000 connect_http=403` |
| HOSTED PREVIEW | `https://r12g2-recovery--revitalizedacademy.netlify.app/portal/` | `preview-origin origin_http=000 connect_http=403` |
| HOSTED PREVIEW | `https://6b0d7f3eac2b1998e8274e29--revitalizedacademy.netlify.app/portal/` | `preview-immutable origin_http=000 connect_http=403` |
| PRODUCTION | `https://revitalizedacademy.com/api/affiliate-office/session` | `production-office-route origin_http=000 connect_http=403` |
| PRODUCTION Auth | `https://voalfpxiyznnqfcqcymd.supabase.co/auth/v1/health` | `production-auth-origin origin_http=000 connect_http=403` |
| HOSTED PREVIEW Auth | `https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health` | `preview-auth-origin origin_http=000 connect_http=403` |

Each exit was 56 with `curl: (56) CONNECT tunnel failed, response 403`. The allowlist gap is diagnosed and owned by Managed Environment Engineering. Its closing action is an enforced configuration that allows the exact named origins, followed by a probe that reaches each application. The two hosted preview receipts below came from the authorized Mac session.

| Gate | Evidence and disposition |
| --- | --- |
| **1a complete candidate** | **Diagnosed-and-owned.** Netlify `get_project` returned `currentDeploy.state=current id=6b08f18e7db6bef5873e5d1e state=ready`. `get_deploy_for_site` returned `state=ready locked=true context=production commit_ref=null has_source_zip=false`, with `7 redirect rules processed` and `23 header rules processed`. Comparing `available_functions.{n,d,ro.length}` and `function_schedules.{name,cron}` with the pinned inventory gave `live_functions=15 matches=15 mismatches=[] unexpected=[] registered_routes=19 schedules=3 schedules_match=true`. Preview metadata gave `preview_functions=1 preview_schedules=0 preview_office_routes_match=true preview_office_digest_matches_production=false`. The official Netlify deploy-file endpoint probe returned `netlify-files origin_http=000 connect_http=403`. A scoped workspace scan found zero files matching the private archive size `149054638`, and zero release ZIP, tar, or release manifest files outside the repository's tracked source. The complete correct bytes and combined staged deploy are outstanding. Private Release Custody owns transfer of the exact static and 15 function ZIPs. Release Engineering owns assembly, byte verification, effective routing and bindings, and the complete staged deploy. [Production deploy][deploy] · [Pinned inventory][inventory] · [Static parity][static] · [Office preview][preview] |
| **1b two NDA checks and five-column grant** | **PASS carried on HOSTED PREVIEW for the pinned candidate.** The versioned receipt at `d4598c5` returned `office_scope_acceptance=PASS_ALL_THREE`. The unsigned case returned `auth_status=200 office_status=403 subject_matches=true nda_ui=REVIEW_AND_SIGN_VISIBLE`. The signed role-pending case returned `auth_status=200 office_status=403 subject_matches=true nda_ui=SIGNED_WORKSPACE_SEPARATE_VISIBLE`. Both cases had `office_visible=false`. The cleanup returned `rls_preserved=true exact_rollback=true all_three_banned=true no_fixture_auth_sessions=true cleanup_pass=true`. The temporary grant was removed. Repeat affected checks on the complete unpublished candidate only where its behavior differs from the receipt's scope. [NDA receipt][nda] |
| **1c eligible sign-in** | **PASS carried on HOSTED PREVIEW for the pinned candidate.** The eligible receipt returned `auth_http=200 session_http=200 exact_subject_envelope=true office_visible=true logout_http=204`. `git diff --exit-code ae1da97..d4598c5 -- portal netlify/functions netlify/lib` exited 0 with no output. The immutable preview's function bytes and bindings still require a comparison against the complete assembled package. Release Engineering owns revalidation of affected hosted cases. [Eligible receipt][signed-in] · [Office preview][preview] |

The archived static parity receipt returned `candidate_files=487 unchanged_files=486 added_files=[] removed_files=[] production_ready=false function_bundles_included=false`. The single delta is `portal/portal-staff-onboarding.js`, SHA-256 `d4eb740611e2ca00abd4f20edd811f6bdf22156e43874db8cda70d5a4d08181e` to `b2263b982edde13a7b18d9871b6bc3a2208274d090bace3647c33fbd14a4f7e2`. It presents the signed NDA and separate workspace access neutrally. Static source at `d4598c5` still contains `Your Affiliate Dashboard` and `Affiliate Back Office` in `portal/affiliate-office/pages.mjs`. Office Release Engineering owns the user-facing terminology correction and affected hosted render verification. The one-file parity receipt does not cover a later terminology change. [Static parity][static] · [Recovery][recovery] · [Current Office labels][labels]

**LOCAL supporting re-observation.** `npm run test:locked-static` in a clean detached `d4598c5` worktree exited 0 with `Ran 15 tests in 1.284s` and `OK` (15 pass / 0 fail / 0 skip). This exercises the recovery harness with its own fixtures. The private archive and combined release remain unverified here.

## 2. Production route diagnosis

**Classification (i), diagnosed-and-owned.** The authorized exception 3a release is unexecuted and the production pointer still serves the locked pre-fix deploy. Netlify `get_deploy_for_site` returned `published_at=2026-11-27T03:02:06.229Z`. Its `get_request_logs` query for exact URL `https://revitalizedacademy.com/api/affiliate-office/session`, `Branch=main`, `Method=GET`, `StatusCode=403`, and `2026-11-30T20:32:34Z` through `20:32:39Z` returned one row at `20:32:36.232163734Z`: `GET 403 has_function_invocation=true has_edge_function_invocation=false logs=[]`. `get_request_detail` returned `content_type=application/json type=function name=affiliate-friday-office metadata={}`. The record class, session pattern, and authorization decision for that GET are a named record gap with Production Observability. The deployment diagnosis establishes release state. It leaves the historical caller's eligibility unknown.

R20's ten additional management-plane `GET 200` observations were unbound to a verified account or browser render. The new query for the exact route, main, and GET from `2026-12-01T02:30:00Z` through `03:18:00Z` returned zero rows. Release Engineering owns the complete recovery deploy once the gates pass. Production Observability owns correlation of account class, timestamped Office response, and dashboard render in ordinary use. [R20 log record][r202] · [Production deploy][deploy]

## 3. Staged release and rollback procedure

**Packet state: incomplete.** The exact private archive set, reviewed combined candidate, and verified corrective package are named gaps. A reachable origin is necessary for the hosted reruns and the post-release checks. The artifact custody and assembly gaps remain independent of reachability. Preserve the review pin when custody restores the inputs.

1. Read and privately record the production site pointer and deploy details before building. Match site `revitalizedacademy`, the current locked deploy `6b08f18e7db6bef5873e5d1e`, its 15 digest and route rows, three name/cron rows, and complete effective redirect and header configuration to the release inventory. Reconcile any intervening authorized production change before assembly. The known-good corrective baseline is the complete current deploy, including all functions and the static snapshot. [Production deploy][deploy] · [Pinned inventory][inventory]
2. Obtain the 149,054,638-byte static ZIP (SHA-256 `8906345c2a2173111d69b77211eee2507053344f2bb3e08762a0d388f198c9c5`) and all 15 exact bundled function ZIPs from Private Release Custody. Place each function ZIP in the private bundle directory with its manifest function name as the filename stem. Pin a clean private worktree to `d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557`. In that worktree run the following from its root. `RVA_RELEASE_STATIC` and `RVA_RELEASE_CANDIDATE` designate fresh private output paths.

   ```bash
   set -eu
   : "${RVA_RELEASE_ARCHIVE:?}"
   : "${RVA_RELEASE_FUNCTION_ZIPS:?}"
   : "${RVA_RELEASE_STATIC:?}"
   : "${RVA_RELEASE_CANDIDATE:?}"
   test "$(git rev-parse HEAD)" = d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557
   test "$(wc -c < "$RVA_RELEASE_ARCHIVE")" -eq 149054638
   printf '%s  %s\n' 8906345c2a2173111d69b77211eee2507053344f2bb3e08762a0d388f198c9c5 "$RVA_RELEASE_ARCHIVE" | sha256sum --check --strict
   rva_function_manifest="$(mktemp)"
   trap 'rm -f "$rva_function_manifest"' EXIT
   python3 -c 'import json,sys; rows=json.load(sys.stdin)["production"]["functions"]; assert len(rows)==15; [print(row["sha256"]+"  "+row["name"]+".zip") for row in rows]' \
     < docs/deployment-evidence/2026-11-30-office-recovery/advocate-priority-continuation.json \
     > "$rva_function_manifest"
   (cd "$RVA_RELEASE_FUNCTION_ZIPS" && sha256sum --check --strict "$rva_function_manifest")
   npm ci --ignore-scripts
   npm run recover:locked-static -- --archive "$RVA_RELEASE_ARCHIVE" --output "$RVA_RELEASE_STATIC"
   npm run prepare:office-static -- --source "$RVA_RELEASE_STATIC" --output "$RVA_RELEASE_CANDIDATE"
   RVA_LOCKED_STATIC_DIR="$RVA_RELEASE_STATIC" RVA_RECOVERED_STATIC_DIR="$RVA_RELEASE_STATIC" npm run test:office-recovery
   npm run test:locked-static
   ```

   The npm sequence prepares the one-file static baseline and produces its receipt. The receipt must first show `candidate_files=487 unchanged_files=486 added_files=[] removed_files=[]` with the known NDA wording delta. Review any further explicitly approved Office change as a new exact diff and record its new candidate commit and static manifest. Check every changed UI path against the Health Advocate wording gate. Keep exception 3b referral changes in their own release decision. [Static recovery procedure][recovery] · [Static parity][static]
3. Stage the full private production candidate without publishing it. Use the designated production project's authenticated release workflow, including the staged static output and all 15 verified bundles and effective route, header, schedule, and runtime settings in one deploy. Retain the deploy ID and reviewed file/function manifests privately. Confirm the previously published pointer remains current. A source-tree build or the isolated one-function deploy is insufficient to establish parity. Record the chosen release method and its exact invocation after the deployment operator and private artifact inputs are available. [Pinned production inventory][inventory] · [Isolated preview][preview]
4. Compare the stage's 487-file baseline and approved deltas, functions, all 19 registered route entries, all three schedules, headers, redirects, and configuration against the retained baseline. Compare the staged Office function and runtime against the #163 preview receipt. If actual behavior differs, run the affected eligible, unsigned, and signed-role-pending cases as ordinary authorized fictional preview sessions. The eligible account must see the Office dashboard after subject-bound HTTP 200. The two restricted accounts must see the intended NDA message and remain outside the Office. Recheck fixture cleanup on preview if new fixtures were required. Record the outputs, candidate identity, authorization, and rollback readiness before any production pointer decision. [NDA receipt][nda] · [Eligible receipt][signed-in]
5. Once gates 1a–1c are all satisfied, classification still permits exception 3a, and Release Engineering has a verified corrective package, publish the exact reviewed complete staged candidate using the authorized release operator. Read back the new current deploy ID, branch, state, lock, published timestamp, all function digests, 19 route entries, three schedules, headers, and redirects. Run ordinary read-only application checks and inspect redacted request-class receipts. An ordinary real Health Advocate sign-in must separately meet the evidence standard below. If an earlier operator has already executed exception 3a, verify their current deployment and completion without publishing again. [Production deploy][deploy] · [R20 release order][r202]
6. If an unpublished stage fails, verify the current production pointer and lock remain at the baseline. For regression after a successful publish, prepare a private fix-forward release with the verified known-good static and function artifacts and any other authorized intervening changes. Stage the corrective package, compare the full effective manifests and checks, then follow the authorized production operator procedure to release the reviewed correction. Read back the new pointer, lock, functions, routes, schedules, and relevant normal behavior. Do not use the partial Office preview as the corrective package. The corrective candidate's staged deploy ID and operator invocation remain gated by private artifact custody and assembly.

## 4. Release and actual sign-in

**Exception 3a HELD.** No release or production write occurred. The production pointer and lock were read through the management plane. Gate 1a is diagnosed-and-owned and gates 1b–1c remain limited to the pinned hosted preview.

**Item 1 NOT PROVEN.** Roster row 2, Michelle Kostidakis, is the named eligible path based on the historical receipt. Her own normal production login on the exact released build must generate a subject-matched Office HTTP 200 plus visible dashboard, or timestamped production receipts establishing both. Release Engineering and Production Observability own correlation. No sign-in was initiated on anyone's behalf. [R20 proof and roster record][r202]

## 5. Per-person evidence

**Surface announced before execution: PRODUCTION management-plane read-only metadata for rows 1–9.** A Supabase scoped `SELECT` matched the nine supplied names to Auth and active, unrevoked `private.affiliate_memberships`, then verified the canonical membership and referral-profile binding. The query projected only per-row aggregate metadata. The common quoted output was `account_matches=1 confirmed=1 prior_sign_in=1 sign_in_after_r20_window=0 active_unrevoked_grants=1 canonical_authority_bindings=1 advocate_grant_migration_present=true`. Row 7's `contact_name_matches=0` was resolved by a separate candidate-name match with canonical authority linkage. The other eight rows returned `contact_name_matches=1`. Exact last sign-in timestamps and identifiers are omitted. The cutoff was `2026-12-01T02:30:00Z`. The account and authority reads did not exercise a sign-in or produce a rendering receipt.

| Roster row | Verdict and closing action |
| --- | --- |
| 1, Justyn | **NOT VERIFIED.** Common production account/grant result. Release Engineering owns correlation of the Founder's normal sign-in with visible Portal access. |
| 2, Michelle | **NOT VERIFIED.** Common result and prior Nov 28 sign-in as carried. Production Observability owns matching a normal sign-in to the exact current Office session and dashboard. |
| 3, Brandy | **NOT VERIFIED.** Common result. Office Release Engineering owns verified corrected NDA presentation and an ordinary-use Office session and dashboard. |
| 4, Rene | **NOT VERIFIED.** Common result and prior Nov 28 sign-in as carried. Production Observability owns matching a normal sign-in to the current Office session and dashboard. |
| 5, Eric | **NOT VERIFIED.** Common result. Office Release Engineering owns verified corrected NDA presentation and an ordinary-use Office session and dashboard. |
| 6, Vincent | **NOT VERIFIED.** Common result. Office Release Engineering owns verified corrected NDA presentation and an ordinary-use Office session and dashboard. |
| 7, Mark | **NOT VERIFIED.** `contact_name_matches=0 canonical_authority_bindings=1`. The remaining metrics are common. Office Release Engineering owns verified corrected NDA presentation and an ordinary-use Office session and dashboard. |
| 8, Elle | **NOT VERIFIED.** Common result with active grant migration `20261129005439`. Prior authorization and HTTP 303 are supporting evidence. Her own production dashboard confirmation remains open, with Release Engineering owning the receipt. |
| 9, Drew | **NOT VERIFIED.** Common result with active grant migration `20261129005439` and the prior signed NDA, authorization, and HTTP 303. His own production dashboard confirmation remains open, with Release Engineering owning the receipt. |
| 10, Anthony, reset delivery | **NOT VERIFIED**, on HOSTED PREVIEW and for PRODUCTION delivery. See the separate closing state below. |

**Row 10 HOSTED PREVIEW, diagnosed-and-owned.** The exact preview Auth endpoint returned CONNECT 403. Supabase `get_project` for the preview returned `NotFoundException: Project not found`. Production parent `list_branches` returned the preview `is_default=false status=MIGRATIONS_FAILED preview_project_status=ACTIVE_HEALTHY`. Preview Auth owns a healthy, exact preview binding and attested capture-only transport with external delivery suppressed. After those and origin reachability are established, run the ordinary forgot-password flow in that isolated harness with the approved fixture binding, assert one matched capture for the approved submitted value, assert zero captures for the wrong-address control, then consume the captured link in the fixture only and verify update and subsequent sign-in. No real inbox is a destination. R9-7's supporting fixture rehearsal was LOCAL, with one captured message, verify HTTP 303, update HTTP 200, subsequent sign-in HTTP 200, and zero control captures. [R20 reset record][r202] · [R9-7 fixture receipt][r97]

**Row 10 PRODUCTION, named delivery record gap.** R20's exact-recipient production Auth read established `/recover`, `user_recovery_requested`, `request completed`, and two representations of HTTP 200 for that request. The retained record contained no SMTP, sent, delivery, or error marker. The provider receipt and config were unavailable on the connected read-only surfaces. Production Mail Operations owns the provider acceptance or delivery record for the original Nov 29 request. If only a normal new reset can establish the path, Anthony owns that action through David. His pending NDA is outside the engineer reset task. No reset was sent or requested in this handoff. [R20 reset record][r202]

**Item 3 NOT PROVEN.** Nine current authority rows are supporting evidence. Each person's ordinary-use end-to-end rendering receipt, properly isolated preview reset result, and the historical production mail delivery record remain open.

[r211]: https://github.com/eaglevisiondigital/revitalizedacademy/tree/codex/r21g-1-reconciliation
[r202]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/34ee2c1e219039416c9c28db3442aff75ff92686/docs/RVA_ROUND20_R20-2_LOGINS.md
[r97]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/6e9a3b0/docs/R9-7-PORTAL-RECOVERY-EVIDENCE.md
[p163]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/163
[p175]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/175
[p181]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/181
[p187]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/187
[p192]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/192
[p201]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/201
[p206]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/206
[p210]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/210
[inventory]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/docs/deployment-evidence/2026-11-30-office-recovery/advocate-priority-continuation.json
[nda]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/docs/deployment-evidence/2026-11-30-office-recovery/dt-nda-final.json
[signed-in]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/ae1da9798c26b0ba9af1c711eb638042ae881009/docs/deployment-evidence/2026-11-30-office-recovery/dt-signed-in.json
[static]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/docs/deployment-evidence/2026-11-30-office-recovery/static-parity.json
[recovery]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/docs/RVA_ROUND12_G12-2_ADVOCATE_OFFICE.md
[labels]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/portal/affiliate-office/pages.mjs
[deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e
[preview]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0d7f3eac2b1998e8274e29
