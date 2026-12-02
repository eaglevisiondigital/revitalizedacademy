# Round 18 Advocate Office logins

**PARTIAL. Notification items 1 and 3 are NOT PROVEN.** Two later production Office requests reached the function and returned HTTP 200 on the locked pre-fix deploy. The available records supply neither a matched account nor a dashboard render. Exception 3a remained gated on the complete release package.

## Starting record and evidence surfaces

The Round 18 reconciliation identifies the Office lineage as [#163][p163] at `d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557`, [#175][p175] at `180f081ccdfd77a578c6f78f8e42ff4f54a48a15`, [#181][p181] at `9aafafc02307c8d4de013e5a0c114657fa401c0e`, and the evidence records [#187][p187], [#192][p192] and [#201][p201]. This branch holds release and evidence documentation. Release assembly, NDA presentation, account and Office authority, and recovery here are **INDEPENDENT** of unshipped R15-2 #187 `411b1b2`, R16-2 #192 `92b6bd2` and R17-2 #201 `b3a31c3`. The historical reports are cited as evidence. The draft changes were neither imported nor released. [R18-1 reconciliation][r181] · [R17-2 closing report][r172]

The required application surfaces are **PRODUCTION** for the Office route and ordinary-use login paths 1–9, **HOSTED PREVIEW** for all three eligible and denial cases and both recovery controls, and production delivery records for roster row 10. Assembly uses **LOCAL** archive verification and the **PRODUCTION** Netlify deploy inventory. The production Netlify and Supabase connectors provide control-plane evidence.

### Opening reachability

At 17:07 Central on November 30, `curl -sS -I --max-time 15 -w '\nstatus=%{http_code} connect=%{http_connect}\n' "$url"` returned exit 56, `HTTP/1.1 403 Forbidden`, `curl: (56) CONNECT tunnel failed, response 403`, and `status=000 connect=403` for every URL below.

| Surface | URL |
| --- | --- |
| Production Portal | `https://revitalizedacademy.com/portal/` |
| PR #163 preview origin | `https://deploy-preview-163--revitalizedacademy.netlify.app/portal/` |
| Hosted preview Auth | `https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health` |
| Production Auth | `https://voalfpxiyznnqfcqcymd.supabase.co/auth/v1/health` |

`curl -sS --max-time 12 -o /dev/null -w 'status=%{http_code} connect=%{http_connect}\n' "$url"` also returned exit 56 and the same `CONNECT` and status output for the production Office route and the immutable preview Portal and Office route. The **allowlist gap** blocks direct application inspection. Managed Environment Engineering owns effective egress for those origins and an origin-response readback. This is a reachability re-observation for the overlapping paths in R17 and a current read of the effective state. The proxy stopped these requests before origin. [Production session route][prod-office] · [Immutable preview][preview-portal]

## Pre-release gates

| Gate | Verdict, actual surface and quoted evidence |
| --- | --- |
| 1a. Complete Office release | **Diagnosed-and-owned.** Production Netlify `get_project` returned `currentDeploy.id=6b08f18e7db6bef5873e5d1e`, `state=ready`. `get_deploy_for_site` returned `context=production locked=true has_source_zip=false commit_ref=null`, published November 26 at 21:02:06 Central, with `7 redirect rules processed` and `23 header rules processed`. Comparing the normalized `available_functions` name, digest and route count plus `function_schedules` against the #163 `advocate-priority-continuation.json` receipt returned `functions=15/15 production_routes=19 cron_schedules_matching=3/3`. Comparing sorted route paths for the Office function across production, the isolated deploy and `preview-build.json` returned `office_route_count=8 office_routes_match_exactly=true`. The release ZIPs themselves are absent from the task inputs. Release Engineering and the release custodian own providing and joining the retained archives, then verifying the exact unpublished package before promotion. [Receipts][receipts] · [Production deploy][prod-deploy] |
| 1b. Two NDA screens and five-column grant | **PASS, carried on HOSTED PREVIEW.** The `dt-nda-final.json` Chromium receipt for the pinned deploy records unsigned `auth_status=200 office_status=403 subject_matches=true nda_ui=REVIEW_AND_SIGN_VISIBLE`, and signed pending `auth_status=200 office_status=403 subject_matches=true nda_ui=SIGNED_WORKSPACE_SEPARATE_VISIBLE`. The receipt records `rls_preserved=true exact_rollback=true no_fixture_auth_sessions=true cleanup_pass=true`. The grant was removed and the accounts and sessions retired. [NDA receipt][nda] |
| 1c. Signed-in Office | **PASS, carried on HOSTED PREVIEW for the isolated candidate.** `dt-signed-in.json` Chromium reports `auth_http=200 session_http=200 exact_subject_envelope=true office_visible=true`. `dt-nda-final.json` says `office_scope_acceptance=PASS_ALL_THREE`. Netlify `get_deploy_for_site` for `6b0d7f3eac2b1998e8274e29` returned `state=ready context=deploy-preview functions=1 schedules=0 published_at=null`. Comparing the isolated Office digest to locked production returned `preview_office_digest_matches_production=false`. Both expose the eight matched route paths, while the isolated deploy inventory is one function deep. [Signed-in receipt][office-auth] · [Preview deploy][preview-deploy] |

`git show d4598c5:portal/portal-staff-onboarding.js | sha256sum` returned `b2263b982edde13a7b18d9871b6bc3a2208274d090bace3647c33fbd14a4f7e2`, matching the one changed file in the pinned local static receipt. `git diff --exit-code ae1da97..d4598c5 -- portal netlify/functions netlify/lib` exited `0` with no output. The local static receipt returns `candidate_files=487 unchanged_files=486 added_files=[] removed_files=[] function_bundles_included=false production_ready=false`. The inherited scoped preview checks apply to that matched runtime revision. A changed candidate needs the affected preview cases and assembly parity independently verified. [Static receipt][static]

### NDA presentation and authority

The locked archived static receipt pins the old NDA controller to `d4eb740611e2ca00abd4f20edd811f6bdf22156e43874db8cda70d5a4d08181e`. The operating record says that version could say Justyn's approval was required after seeing a signed NDA and no staff row. The direct production asset read was blocked by the same proxy. `git show d4598c5:portal/portal-staff-onboarding.js | rg -n 'my_staff_agreements|Workspace access is checked separately|waiting for'` returned `my_staff_agreements` reads at lines 85 and 237 and the corrected “Workspace access is checked separately” presentation at lines 222, 267 and 280. Production Supabase `pg_proc` inspection of the real Office RPC returned `actor uuid:=private.affiliate_require_subject();`, `select 1 from auth.users u join auth.sessions s on s.user_id=u.id`, `where u.id=actor and s.id=session_id` and `select rp.referral_code into referral_code from private.affiliate_memberships m`. The staff-agreement screen's text does not establish Office authority. [Recovery report][office-recovery] · [Candidate controller][controller]

`git show d4598c5:portal/affiliate-office/pages.mjs` shows the candidate still includes “Your Affiliate Dashboard” and “Affiliate Back Office.” Office Release and CRM own the remaining Health Advocate presentation fixes, establishing the exact changed file hashes and rerunning affected hosted cases against the resulting candidate before any promotion. [Candidate Office labels][labels]

## Production route and classification

**Classification (i), diagnosed-and-owned.** The production Office release did not run in Round 17. R17-2 reports “Exception 3a did not execute and the route still serves the pre-fix deployment.” Its production control-plane record at 14:32:36 Central on November 30 is `GET https://revitalizedacademy.com/api/affiliate-office/session`, `status_code=403 content_type=application/json has_function_invocation=true has_edge_function_invocation=false logs=[]`, operation `type=function name=affiliate-friday-office`. The currently published deploy is still locked `6b08f18e7db6bef5873e5d1e` from before that request. The original caller's record class and session pattern are a **named record gap**. Production Observability and Release Engineering own the corresponding subject-class and authority-decision receipt. It was absent from the retained request detail. [R17-2 diagnosis][r172] · [Production deploy][prod-deploy]

**New PRODUCTION control-plane evidence.** Netlify `get_counts` with `Branch=main`, `Method=GET` and the exact Office session URL, 16:32:36–17:09:27 Central on November 30, returned `items=[{"key":"200","count":2}]`. The corresponding `get_request_logs` rows at 16:57:03 and 16:57:05 both returned `has_function_invocation=true logs=[]`. Each `get_request_detail` says `method=GET status_code=200 content_type=application/json` and has the operation `type=function name=affiliate-friday-office`. These requests document a later response from the adapter on the still-locked production pointer. Their metadata cannot correlate a named account, fresh sign-in, session response envelope or visible dashboard. [Production session route][prod-office]

## Exception 3a assembly and recovery packet

**Held.** Production before and after the handoff is `6b08f18e7db6bef5873e5d1e`. The missing exact archive bytes and the absence of a staged, complete candidate keep gate 1a open. Release Engineering and the private release custodian own these steps.

1. Start from #163 at `d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557` and the reviewed runtime `ae1da9798c26b0ba9af1c711eb638042ae881009`. Preserve the baseline's published pointer, lock status and private artifact IDs for recovery. Obtain the owner-retained `Archive 3.zip`, `149054638` bytes, SHA-256 `8906345c2a2173111d69b77211eee2507053344f2bb3e08762a0d388f198c9c5`, and the exact 15 retained server bundles separately. The static ZIP has 487 files and does not contain the server release archives. [Archive and deployment receipts][receipts]
2. From the pinned candidate source, prepare the private static package in fresh directories using its existing recovery commands. `$RVA_RELEASE_ARCHIVE` points to the retained ZIP. `$RVA_RELEASE_STATIC` and `$RVA_RELEASE_CANDIDATE` are fresh directories. Review the intended delta and handle the wording scope above on a pinned, reverified candidate.

   ```sh
   npm ci --ignore-scripts
   npm run recover:locked-static -- --archive "$RVA_RELEASE_ARCHIVE" --output "$RVA_RELEASE_STATIC"
   npm run prepare:office-static -- --source "$RVA_RELEASE_STATIC" --output "$RVA_RELEASE_CANDIDATE"
   RVA_LOCKED_STATIC_DIR="$RVA_RELEASE_STATIC" RVA_RECOVERED_STATIC_DIR="$RVA_RELEASE_STATIC" npm run test:office-recovery
   npm run test:locked-static
   ```

3. Stage the reviewed static and exact server artifacts as one unpublished deploy against the authenticated Netlify site. Read back the complete static manifest, 15 names and digests, 19 routes, three schedule name/cron pairs, effective headers and redirects, and required production bindings. Compare against the locked deploy and reconcile any intervening authorized publication. Rerun affected hosted preview acceptance on any changed runtime. Record the unpublished candidate ID and keep the release gated until these checks close. [Baseline deploy][prod-deploy] · [Prior assembly record][r172]
4. Once all gates close and classification (i) still holds, publish the exact reviewed complete candidate under exception 3a. Re-read production ID, full inventory and serving routes. Release Engineering owns collecting the redacted receipt for an eligible Health Advocate's real normal sign-in that returns a subject-bound Office HTTP 200 and shows the dashboard. Roster row 2 supplies a specific eligible path from the inherited record. An available normal-use receipt on the verified release can satisfy the observation.
5. If unpublished staging fails, confirm the published pointer still serves. If a published candidate regresses, stage and verify a complete corrective package from the prior verified artifacts with intervening authorized changes preserved before corrective publication.

## Login paths and reset

In a scoped SELECT-only roster match with `auth.users`, `private.affiliate_memberships`, `public.contacts`, and `public.referral_profiles`, the production Supabase connector returned one confirmed Auth account with a recorded last sign-in and one active unrevoked membership for each of rows 1–9. Across those nine, `fresh_sign_in_recorded_after_R17_close=0`. The existing sign-in timestamps are private. The successful Netlify observations have no subject association. Production release receipts and normal-use renders are still open. The production migration ledger query `SELECT count(*) FROM supabase_migrations.schema_migrations WHERE version='20261129005439'` returned `migration_matches=1`.

| Bundle roster row | Required surface | Verdict and closing owner |
| --- | --- | --- |
| 1, Founder | Production | **NOT VERIFIED.** Release Engineering owns normal-use Founder sign-in and Portal render receipt. |
| 2 | Production | **NOT VERIFIED.** Release Engineering owns the matched Office HTTP 200 and normal-use dashboard render. |
| 3 | Production | **NOT VERIFIED.** Release Engineering owns the matched Office HTTP 200 and normal-use dashboard render. |
| 4 | Production | **NOT VERIFIED.** Release Engineering owns the matched Office HTTP 200 and normal-use dashboard render. |
| 5 | Production | **NOT VERIFIED.** Release Engineering owns the matched Office HTTP 200 and normal-use dashboard render. |
| 6 | Production | **NOT VERIFIED.** Release Engineering owns the matched Office HTTP 200 and normal-use dashboard render. |
| 7 | Production | **NOT VERIFIED.** Release Engineering owns the matched Office HTTP 200 and normal-use dashboard render. |
| 8 | Production | **NOT VERIFIED.** The grant migration is present. The account holder's normal signed-in dashboard is the missing evidence. Release Engineering owns capturing that receipt if it becomes available. |
| 9 | Production | **NOT VERIFIED.** The grant migration is present. The account holder's normal signed-in dashboard is the missing evidence. Release Engineering owns capturing that receipt if it becomes available. |
| 10, reset | Hosted preview capture and production delivery history | **NOT VERIFIED.** Preview Auth and Managed Environment Engineering own the blocked hosted capture. Production Mail Operations owns the historical acceptance or delivery record. |

**Hosted preview reset, diagnosed-and-owned.** R17 establishes the primary R9-7 GoTrue/Mailpit rehearsal used **LOCAL** services. It returned `captured exactly 1 reset message`, verification `HTTP 303`, password update `HTTP 200`, subsequent sign-in `HTTP 200`, and wrong address `recovery events +0, captured messages +0`. The current Supabase `get_project` on the designated preview returned `NotFoundException: Project not found`. Parent `list_branches` identifies the exact nondefault branch and reports `status=MIGRATIONS_FAILED preview_project_status=ACTIVE_HEALTHY`. The HTTPS health probe stopped at the proxy. Managed Environment Engineering owns reachability. Preview Auth owns recovery of the preview binding and a capture-only mailbox with verified suppression of external mail, then the intended recipient and wrong-address controls in that harness. The unchanged local rehearsal was carried on its actual surface. [R9-7 evidence][r97] · [R17-2 recovery diagnosis][r172]

**Production reset, named record gap.** The SELECT-only production audit for the matched row 10 account on November 29 Central returned `recovery_audit_count=0 update_audit_count=0 subject_audit_count=0` for retained actor/user records. The current account had `recovery_marker_set=0`. These bounded reads cannot establish provider acceptance or inbox delivery. Production Mail Operations owns the exact recovery mail provider receipt for the original November 29 attempt. If ordinary account-holder action is the remaining source after the provider history is checked, the account holder owns that reset through David. No reset was triggered by this handoff. The account holder's NDA is outside the engineering recovery work. [Earlier recovery record][p164]

**Item 1 NOT PROVEN.** Release Engineering owns full assembly and the eligible real-account production session and render receipt. **Item 3 NOT PROVEN.** Release Engineering owns the nine account-path receipts, Preview Auth and Managed Environment Engineering own isolated hosted recovery, and Production Mail Operations owns the historical provider delivery record.

[r181]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/codex/r18g-1-reconciliation/docs/operations/r18g-1-reconciliation-20261130.md
[p163]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/163
[p164]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/164
[p175]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/175
[p181]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/181
[p187]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/187
[p192]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/192
[p201]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/201
[r172]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/b3a31c312e53e83c4b70051da8661270e2ed6aac/docs/RVA_ROUND17_R17-2_LOGINS.md
[r97]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/6e9a3b0/docs/R9-7-PORTAL-RECOVERY-EVIDENCE.md
[receipts]: https://github.com/eaglevisiondigital/revitalizedacademy/tree/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/docs/deployment-evidence/2026-11-30-office-recovery
[nda]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/docs/deployment-evidence/2026-11-30-office-recovery/dt-nda-final.json
[office-auth]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/docs/deployment-evidence/2026-11-30-office-recovery/dt-signed-in.json
[static]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/docs/deployment-evidence/2026-11-30-office-recovery/static-parity.json
[controller]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/portal/portal-staff-onboarding.js
[labels]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/portal/affiliate-office/pages.mjs
[office-recovery]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/docs/RVA_ROUND12_G12-2_ADVOCATE_OFFICE.md
[prod-deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e
[preview-deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0d7f3eac2b1998e8274e29
[preview-portal]: https://6b0d7f3eac2b1998e8274e29--revitalizedacademy.netlify.app/portal/
[prod-office]: https://revitalizedacademy.com/api/affiliate-office/session
