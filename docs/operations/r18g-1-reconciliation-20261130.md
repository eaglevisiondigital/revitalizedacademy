# Round 18 general-line reconciliation

**R18-1 PARTIAL.** The published Round 17 finish, six draft PRs, prior registers, Round 12 continuity artifact, preview grant rollback, and live production pointer are established. The original Round 17 task page and protected receipts remain named record gaps. This documentation-only handoff is **INDEPENDENT** of all Round 15–17 drafts on reconciliation, Office, referrals, CRM, V4 and consolidation surfaces.

## Sources and surfaces

GitHub refs, metadata and pinned documents establish repository facts and published handoff results. Netlify production control-plane reads establish deployment and route metadata. Earlier hosted application receipts retain their stated surface. Node, DOM, disposable database and loopback checks are local.

**CARRIED, named record gap.** The bundle gives abbreviated task ID `6b0df5e4`. The attachment and shared inputs supplied no transcript or full task link and the active connectors exposed no Codex task-history read. The following probe returned `task_origin=403 connect=200 exit=0`.

```sh
curl --head --silent --show-error --max-time 12 --output /dev/null --write-out 'task_origin=%{http_code} connect=%{http_connect} exit=%{exitcode}\n' https://chatgpt.com/codex/tasks/6b0df5e4
```

The Round 17 task holder and Engineering Coordinator own the authorized transcript or exact extracts. The missing task-only records are the final reply, reporting and non-reporting agents, all approval cards, questions, BLOCKED markers and answers, any approval actor and resulting change, task-only checks and release receipts, and the task's complete David list. The six GitHub artifacts independently establish six published reports. The original Round 11–16 task transcripts and approval histories remain with their respective task holders. [R17-1 prior-record distinction][r17-1]

## Published Round 17 finish

> **NOT READY.** Hold the notification that all RVA Health Advocate logins and links are fully functional. All three notification items remain **NOT PROVEN**. Both production exceptions remained gated. The public evidence is pinned to the reporting handoffs below.

GitHub PR titles, branch and pull refs, and the R17-6 five-owner table all agree. Each R17 handoff published its own separate open, unmerged draft. PRs #197, #198 and #199 belong to this general line, mapped to R17-3, R17-5 and R17-4 respectively. R17-1, R17-2 and R17-6 published #200, #201 and #202. [R17-6 published close][r17-6]

| Handoff | Published verdict and surface | Published closing work |
| --- | --- | --- |
| R17-1 | PARTIAL. GitHub, Netlify production control plane, earlier hosted preview receipts and prior local tests. | Reconciled R16, deployment pointer, continuity and grant. Original R16 transcript, protected evidence and direct #178 checks carried. R18-1 obtained the #178 check inventory below. [Report][r17-1] |
| R17-2 | PARTIAL. Production request and roster metadata, earlier hosted preview NDA, local source comparison and reset harness receipts. | Office classification (i), 3a held, all nine paths and reset NOT VERIFIED. Private release set and historical mail receipt open. [Report][r17-2] |
| R17-3 | PARTIAL. Production and preview origin probes, preview management history, local handler, crawler and visitor checks. | Added Facebot classification, zero live link requests, 3b held. Exact hosted preview, link inventory and touch proof open. [Report][r17-3] |
| R17-4 | CARRIED. Preview catalog and fixture aggregates, blocked portal/Auth probes, local overlay and CRM tests. | Five items carried. Local wrapper wording supported existing scope. Hosted candidate and fixtures open. [Report][r17-4] |
| R17-5 | PARTIAL. Local code and fixtures, preview registry aggregate and Netlify metadata, blocked hosted probes. | Calibration held, zero generations, three exact Git asset matches. Serving integration, approved inputs and restore acceptance open. [Report][r17-5] |
| R17-6 | NOT READY. GitHub refs and owning handoff results. | Held notification, three NOT PROVEN, both production exceptions held. [Report][r17-6] |

### Scores and closing evidence

**1. Real production Office login, NOT PROVEN.** R17-2 published:

> The original Netlify production status count for `GET https://revitalizedacademy.com/api/affiliate-office/session` on `main` between 2:27 and 3:32 p.m. CST on November 30 was `items=[{"key":"403","count":1}]`. The current independent count returned the same aggregate. The fresh `get_request_logs` and `get_request_detail` reads identify the event at 2:32:36 p.m. CST with `method=GET status_code=403 content_type=application/json has_function_invocation=true has_edge_function_invocation=false logs=[]`. The operation is `type=function name=affiliate-friday-office`. The record supplies neither the session pattern nor the account class.

> **Classification (i), diagnosed-and-owned.** Exception 3a did not execute and the route still serves the pre-fix deployment. The function invocation confirms the route reached the Office adapter. Whether the returned denial was correct for that caller remains a named record gap. The Netlify request detail omits the record class and authorization decision.

Production remained `6b08f18e7db6bef5873e5d1e`. R17-2 found `function_digests_matching=15 function_route_counts_matching=15 live_function_routes=19 cron_schedules_matching=3`. The local static receipt showed `candidate_files=487 unchanged_files=486 function_bundles_included=false production_ready=false`, and the scoped hosted preview had `functions=1 schedules=0`. **CARRIED, diagnosed-and-owned.** Release Engineering and the private release custodian own complete static/server assembly and unpublished rehearsal. Release Engineering owns the eligible subject-bound production HTTP 200 and visible Office receipt from normal account-holder use. The originating observation holder owns the historical caller class and decision gap. [R17-2 route diagnosis][r17-2] · [R17-6 scoring][r17-6]

**2. Every real anonymous referral link, NOT PROVEN.** R17-3 recorded the exact production and hosted preview probes:

```sh
curl --head --silent --show-error --max-time 20 --output /dev/null --write-out 'CONNECT %{http_connect}; origin %{http_code}\n' https://revitalizedacademy.com/
curl --head --silent --show-error --max-time 20 --output /dev/null --write-out 'CONNECT %{http_connect}; origin %{http_code}\n' https://deploy-preview-194--revitalizedacademy.netlify.app/
curl --head --silent --show-error --max-time 20 --output /dev/null --write-out 'CONNECT %{http_connect}; origin %{http_code}\n' https://6b0d7f3eac2b1998e8274e29--revitalizedacademy.netlify.app/
curl --head --silent --show-error --max-time 20 --output /dev/null --write-out 'CONNECT %{http_connect}; origin %{http_code}\n' https://ferlxtisjxdvkjkgkqiy.supabase.co/
```

Each exited `56` with `curl: (56) CONNECT tunnel failed, response 403` and `CONNECT 403; origin 000`. R17-3 states “R17-3 made zero production deployments, test touches, test writes or grant changes.” Its local evidence was 68 Node passes, 26 visitor passes and 162 crawler passes. The 54 new Facebot cases compare `touches:1,cardHasAutoContinue:true` with `touches:0,cardHasAutoContinue:false`. R15-3's 67 Node tests, 24 synthetic loopback visitor cases and 102 crawler checks were local. **CARRIED, diagnosed-and-owned.** Managed Environment Engineering owns egress. Netlify Release and Preview Policy own pinned isolated hosting and eligible fictional fixtures. Referral and Share Center Engineering own visitor fallback, recorded touches, approved card/offer mapping and the actual issuance inventory. The R17 public record and supplied R18 inputs lack the exact failing bio URL, held in the private incident workflow by Justyn through David. Arrival in the original task remains unverified. [R17-3 primary evidence][r17-3] · [R17-6 scoring][r17-6]

**3. Named login paths and reset delivery, NOT PROVEN.** R17-2 reports all nine roster positions **NOT VERIFIED**. Its SELECT-only production check found nine unique confirmed accounts with `recorded_sign_in=true active_membership=true granted_at_authority=true`, with zero current subject-bound Office or Founder renders. The two staff-grant rows record `migration_matches=1`. Release Engineering owns the nine protected ordinary-use render receipts. Row 10 remains **NOT VERIFIED**. R17 compared reset runtime paths locally and found no diff. The distinctly **LOCAL** R9-7 GoTrue/Mailpit receipt recorded one captured synthetic reset message, verification `HTTP 303`, password update and fresh sign-in `HTTP 200`, and wrong-address `recovery events +0, captured messages +0`. R17's bounded production Auth read returned no retained matching event or current marker. Hosted preview management returned `NotFoundException: Project not found` and the Auth probe returned `origin=000 connect=403`. R17 triggered no mail. **CARRIED, named record gaps.** Production Mail Operations holds any November 29 provider acceptance or delivery receipt. Preview Auth and Managed Environment Engineering own the hosted capture-only reset and control. If historical delivery cannot be retrieved, the account holder's ordinary reset action through David remains the source. [R17-2 roster and reset][r17-2] · [R17-6 scoring][r17-6]

### R17 allowlist state

R17-2 reported `mode=restricted state=enforced allowed_hosts=[]`. The production Office session, preview Portal, preview Office and designated Auth health endpoints returned `origin=000 connect=403` with exit `56`. R17-3's probes are quoted above. R17-4's #188 and #195 Portal origins and designated Auth endpoint returned `CONNECT=403 HTTP=000`. R17-5's #162 Portal, immutable Knowledge Base preview and designated Auth returned `origin=000 connect=403 exit=56`. The current R18 hosted handoffs own their opening probes. The bundle records that Publish steps were relayed at 16:24 Central. Managed Environment Engineering owns current verified egress, and the 14:16 Mac session establishes its own route. [R17-2][r17-2] · [R17-3][r17-3] · [R17-4][r17-4] · [R17-5][r17-5]

## GitHub and deployment

**CLOSED.** GitHub `get_pr_info` metadata and `git ls-remote --refs origin refs/heads/main 'refs/heads/codex/r1[2-7]g-*' 'refs/pull/[12][0-9][0-9]/head'` agree: `74/74 PR heads, 18/18 Round 15–17 branch heads, 26/26 pinned #129–#154 heads, mismatches=[]`. Main returned `79debed92925b920f9052d9c522a796bbf929223 refs/heads/main`, matching R15–R17. Netlify `get_project` showed `currentDeploy={state:"current",currentDeploy:{id:"6b08f18e7db6bef5873e5d1e",state:"ready"}}`. Netlify `get_deploy` showed `context=production state=ready locked=true branch=main commit_ref=null has_source_zip=false functions=15 routes=19 schedules=3 published_at=2026-11-27T03:02:06.229Z`. R13 through R17 record the same pointer and report holding the two production exceptions. The R17-6 Netlify check separately concerns `id=6b0df9496a9a8fb277dabb39 context=deploy-preview review_id=202 published_at=null`. [Production deploy][prod] · [R13][r13-6] · [R14][r14-6] · [R15][r15-6] · [R16][r16-6] · [R17][r17-6]

**CLOSED, #163 and hosted preview grant.** The live GitHub head is `d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557`. `git log --format='%h %s' ae1da97..d4598c5` returned `d4598c5 [skip netlify] Verify hosted NDA presentation and restore preview ACL` and `4abbd27 [skip netlify] Repair recovered referral query and public error handling`. `git diff --exit-code ae1da97..d4598c5 -- portal netlify/functions netlify/lib` exited `0` with empty output. These commits add a hosted receipt and a separate guarded overlay. The supplied 14:16 local relay and R17-1, R17-2 and R17-6 agree that the preview-only grant was used and fully removed, original ACL/RLS restored, and all three fictional accounts retired. The supplied record says the approximately 14:10 reapproval was exercised and the 09:21 approval never applied. The receipt records `office_scope_acceptance=PASS_ALL_THREE rls_preserved=true exact_rollback=true no_fixture_auth_sessions=true cleanup_pass=true`. Eligible `session_http=200 exact_subject_envelope=true office_visible=true`. Unsigned `office_status=403 subject_matches=true nda_ui=REVIEW_AND_SIGN_VISIBLE`. Pending-role `office_status=403 subject_matches=true nda_ui=SIGNED_WORKSPACE_SEPARATE_VISIBLE`. [#163][p163] · [NDA receipt][nda] · [Signed-in receipt][signed] · [R17-1][r17-1] · [R17-2][r17-2]

**CLOSED, #162 source pin.** `git log -2 --format='%h %s' 2c559d1` returned `2c559d1 [skip netlify] Preserve all twelve V4 priorities and four coaching reviews` and `d8ed713 [skip netlify] Prepare V4 review projection in Founder recovery lane`. Live PR #162 is `2c559d1e4efdf3b5365da35a6e6eef787189c3bc`. The advancing commit changed the preparation document, the projection and its tests, preserving all twelve driver choices and four milestone reviews. [#162][p162] · [R17-5][r17-5]

**CLOSED, Round 12 continuity artifact.** GitHub returns `20becbead150979984f9f57cba14a55106fb7edf` for both `refs/pull/166/head` and `refs/heads/codex/r12g-6-consolidation`. R17-1 and R17-6 report it located. The pinned document reads “**ROUND OPEN. Notification held.**” The original task and approval history remain with the Round 12 task holder. [R12 close][r12-6] · [R17-1][r17-1]

**CLOSED, #178 check inventory.** `git show --format='%H %s' --name-only dbfa579` identified one file at `dbfa5795972e7cb765a50e5238ed79b6ed6d7d90`, `docs/RVA_ROUND13_R13-6_CONSOLIDATION.md`. Its verdict is NOT READY and all three proof items are NOT PROVEN. GitHub combined status and PR workflows returned `{"statuses":[]}` and `{"workflow_runs":[]}`. The direct GitHub connector fetch of the commit check-runs endpoint returned `{"total_count":0,"check_runs":[]}`. This closes R17-1's direct check-run gap. [R13 close][r13-6] · [GitHub check inventory][checks178]

**CLOSED, sibling boundary metadata.** #157 and #158 remain closed unmerged. #159 and #160 remain open Scheduling drafts, as do #155 and #156. #160 moved to `8755969591c92029a16731f534ec76ed5a2ab50b` from R17-1's `c4cf9e2de0fdebdf7c96e09adf4dec761b48697a`. Scheduling owns this head history, D10 and appointment evidence. #167–#172 remain open unmerged Community drafts at the prior pins. The supplied sibling record reports both migrations previously applied and hosted acceptance open with Community. This handoff read only sibling metadata. [R17-1 boundary register][r17-1]

## CRM starting states

R17-4 carried every item as **diagnosed-and-owned** on the required signed-in hosted preview. Its preview SQL connector found `example_test_auth_users: 0; synthetic_label_profiles: 0`, and neither `staff_advocate_attribution(uuid[])` nor `staff_advocate_lead_page(date,date,timestamptz,uuid)` installed. Existing aggregates had no verified fictional provenance. Managed Environment Engineering owns the origin gap. CRM Engineering owns the correctly bound build, isolated fictional identities and tracked, Office and organic lead, client and tie fixtures, their hosted acceptance and cleanup. [R17-4 primary record][r17-4]

| Item | R17 evidence and closing action |
| --- | --- |
| (a) Attribution | Preview catalog `people_has_source: true; people_has_advocate: false`. Local fixtures preserved original attribution on reassignment and displayed organic `Unassigned`. CRM Engineering owns the hosted tracked/Office before and after, reassignment, and organic control. |
| (b) Profile layout | Local lead and client DOM puts `contact-details-section` and `contact-notes-section` first, with client operations below. CRM Engineering owns both signed-in renders. |
| (c) Advocate views | Preview report RPC absent. Local owned-contact overlay reads the currently scoped contact response and paginated history. The response omits location, staff CRM notes, billing, agreements, client access and files. Row scope held. Justyn's full contact/history request is his input. CRM Engineering and CRM Permissions own the hosted staff and two-actor boundaries, and the decision before expansion. |
| (d) Leaderboard | Preview catalog `legacy_activity_rankings: true; legacy_earnings_rankings: true` with candidate report absent, so partial. Local scores `2, 2, 1` yielded ranks `1, 1, 3`. CRM Engineering owns hosted ranges and competition proof. Payout terms held. |
| (e) Naming | Local recovered overlay changes the footer, landmark, account switch and `Affiliate Office access is unavailable.` to `Health Advocate Office access is unavailable.`. Preview catalog `old_subjects: 2; old_body_phrases: 2`. Office Notifications owns delivery-blocked wording acceptance. CRM Engineering owns signed-in and export checks, and Office Release and Founder Restoration own their separate assets. |

R17-4 local `node --test tests/staff-advocate-crm.cjs tests/staff-session-runtime.cjs tests/post-logout-module-guards.cjs` returned `17 pass / 1 fail / 0 skip` on the inherited `portal.js?v=193` cache assertion with `portal.js?v=nda-onboarding-20261015-crm` in the source. Portal Runtime owns reconciliation. The local applied-overlay command `node --test tests/advocate-own-contact-readout.cjs tests/affiliate-office-client.test.mjs tests/staff-session-runtime.cjs` returned `16 pass / 0 fail / 0 skip`. The original November 29 Staff Referrals Breakdown and Leaderboard State assignment remains a named record gap with its task holder. [R17-4 fixtures and scope][r17-4]

## Caroline, V4 and Founder restoration

- **CARRIED, the private revision chain.** R17-5 records the approved export results absent. The missing records are original and latest complete revision identities, saved count, first and latest timestamps, per-revision authorship and the 95-field plus 13-score-slot comparison. The R18 attached input contains the approval and no result. The Cloud Run runtime qualification expired at noon Central on November 30, and the local 14:11–14:16 readback reported no visible successor. The authorized local session on David's Mac owns the protected export receipt or qualified successor path. David approved November 30 at 14:20 Central after the 06:26 sequential recovery approvals: “Absolutely, I agree and I approve. Let's get it done.” [R17-1][r17-1] · [R17-5][r17-5]
- **CLOSED, source lineage.** #162 prepares questionnaire-grounded Strengths, prioritized Drivers, a separate internal plan and the reusable-versus-individual correction method. #173 at `0e54fc0` adds two configured stages and early scoring preparation. #179 at `f215b81` adds two evidence files. R15-5 #185 records 22 local passes and pending serving acceptance. R16-5 #191 records 22 local passes as a re-observation, absent hosted bindings and zero generations. R17-5 #198 adds one evidence document on #179. [#162][p162] · [#173](https://github.com/eaglevisiondigital/revitalizedacademy/pull/173) · [#179](https://github.com/eaglevisiondigital/revitalizedacademy/pull/179) · [R17-5][r17-5]
- **CARRIED, lock and generations.** R17-5 says “The accessible records lack both the case correction chain and the signed-off calibration source inventory” and “Zero Roadmaps were generated in R17-5.” Release, Methodology, Intake and Knowledge Base custodians own the approved V3 cutoff, versions, adopted intake and post-V3 source inventory. Founder Roadmap Engineering owns the versioned lock, rule counts and both run identities and output inventories. Founders own final pre-send edits. Client delivery remains disabled. [R17-5][r17-5]
- **CLOSED, local mechanism. CARRIED, serving stage order.** R17-5 verified `matchHealthStage(observations ?? {})` before `await computeTotalHealthScore(scoringInput, healthStage)` for Justyn's two documented patterns. Its local `NODE_PATH=/workspace/revitalizedacademy/node_modules node --test --test-reporter=spec tests/v4-scoring-preparation.cjs tests/v4-review-projection.cjs tests/portal-content-library.cjs tests/privacy-export-download.cjs` returned `22 pass / 0 fail / 0 skip` as a re-observation. Pinned source grep found definitions and exports only, while the historical processor used `score:null,stage:null`. Founder Roadmap Engineering owns the approved scorer, questionnaire mapping and serving call order proof. Justyn owns the remaining stage patterns through David and the team questionnaire. [R17-5][r17-5]
- **CARRIED, audience separation.** The local lead fixture reads `authorize, presentation, authorize`; the scoped coach separately reads `plan`. Founder Roadmap Engineering owns the exact generated version's persisted internal draft and lead API, hidden text, embedded payload, print, download and export proof. Preview Platform owns exact bindings and Managed Environment Engineering owns egress. [R17-5][r17-5]
- **CLOSED, archive delivery and partial exact source provenance. CARRIED, Founder restoration acceptance.** David completed the private archive step for `6b08f18e`. The receipt identifies the exact Portal document, ten editor assets, historical renderer and 115 resolved references. R17-5 matched three exact Git sources: `d4598c5:portal/index.html` and `05f2131:js/vitality-roadmap-b4-coverage.js` and `05f2131:js/vitality-roadmap-b4-source-map.js`. Its closing gap was nine of twelve static asset hashes and the matched Gateway. Private Release Custody holds the exact archives. #162 documents an encrypted, append-only restore-as-new-draft using the selected and expected head version/hash, preserving original and prior revisions. Founder Roadmap Engineering owns the isolated fictional restore receipt, with Preview Platform and Managed Environment Engineering holding bindings and access. Justyn's separate November 30 Roadmap access extension remains his request awaiting David. [Extraction receipt][static] · [#162][p162] · [R17-5][r17-5]

## R17-6 published David list

The original task-level list remains a record gap with the task holder. The committed consolidation reports: “The owning handoffs identify zero new David actions for this part. Managed Environment Engineering owns allowlist enforcement and the authorized local session owns execution and delivery of the private export result.”

### Part A. David's own items

- “November 28–29. Office production fix authorized, subject to release and proof gates.”
- “November 29. Referral production fix authorized, subject to its gates. Founder restoration commissioned under delegation. David reported adding the preview host at 20:59 Central.”
- “November 30. Owner recovery steps approved at 06:26 Central and private revision-chain export approved at 14:20 Central. Round 12 network-access prompt approved under delegation at 11:44 Central. The temporary five-column preview grant was approved under delegation and closed with full removal, reported at 14:16 Central. David relayed the D10 booking policy around 14:02 Central to the separate Scheduling line.”
- “Pricing already decided. $89 USD or $89 CAD, no conversion, excluding Quebec. The published record supplies no decision date.”

### Part B. Justyn's inputs awaiting David

- “**Payout consultation.** Reconcile Justyn's proposed 15%, 20% and 25% client-count tiers with his stated 10% sales-commission cap. Terms remain held for his consult with David.”
- “**Membership offer.** Give Justyn David's view on his proposed three-month commitment, first two weeks free and first month 50% off.”
- “**Roadmap access.** Decide Justyn's request to extend his Roadmap access.”
- “**CRM visibility.** Confirm or reverse Justyn's proposed full contact record and follow-up history access where expansion would go beyond current own-contact fields or row scope. R17-4 preserved current scope, so the decision remains open for future widening.”
- “**Failing bio URL, outstanding Justyn input.** Justyn holds the original link for private relay through David. Referral Engineering owns authorized replay after receipt.”

[R17-6 published list][r17-6]

## Unshipped Round 15, 16 and 17 registers

All eighteen entries are unshipped, unmerged, unreleased and unaccepted. GitHub `get_pr_info` returned `state=open draft=true merged=false` at each exact head. Round 15 and 16 check observations are carried from R17-1. Round 17 head checks come from current combined statuses, PR-triggered workflows and direct check-runs metadata. Check status alone establishes no application acceptance. [R17-1 Round 15/16 register][r17-1]

| Handoff | Draft | Branch | Exact head | PR change surfaces | Check record |
| --- | --- | --- | --- | --- | --- |
| R15-1 | [#186](https://github.com/eaglevisiondigital/revitalizedacademy/pull/186) | `codex/r15g-1-reconciliation` | `b7e7fe1067ec576b40709f4e9b28c184e40687df` | Reconciliation evidence only. | Preview status success |
| R15-2 | [#187](https://github.com/eaglevisiondigital/revitalizedacademy/pull/187) | `codex/r15g-2-logins` | `411b1b2fafdc182735d4f3870c735c0a664de0f9` | Office release, login and reset evidence only. | No entries |
| R15-3 | [#189](https://github.com/eaglevisiondigital/revitalizedacademy/pull/189) | `codex/r15g-3-referral-links` | `b465de7140fadc0ccc7b35fe9b9b96c6d57b2c13` | Referral query handling and tests, evidence. | Assessment workflow success |
| R15-4 | [#188](https://github.com/eaglevisiondigital/revitalizedacademy/pull/188) | `codex/r15g-4-crm` | `3041e9864e0c000b330168b19be45bc2a3474412` | CRM preview binding and build script, local tests, evidence. | Assessment workflow success |
| R15-5 | [#185](https://github.com/eaglevisiondigital/revitalizedacademy/pull/185) | `codex/r15g-5-v4` | `254b44b911a1560673bb6de061ecac59a60dcf30` | Build-state and V4 calibration evidence. | Backend/public workflow success |
| R15-6 | [#190](https://github.com/eaglevisiondigital/revitalizedacademy/pull/190) | `codex/r15g-6-consolidation` | `72f20b1c914010e7de9d501bda5bd6e9e65fd768` | Consolidation report only. | Preview status success |
| R16-1 | [#193](https://github.com/eaglevisiondigital/revitalizedacademy/pull/193) | `codex/r16g-1-reconciliation` | `d6726cd1c58657a2dbc6318a4c4560baccdd5432` | Reconciliation evidence only. | No entries |
| R16-2 | [#192](https://github.com/eaglevisiondigital/revitalizedacademy/pull/192) | `codex/r16g-2-logins` | `92b6bd2c6a4e11c750b0087922739ae1b022ff92` | Office release, login and reset evidence only. | No entries |
| R16-3 | [#194](https://github.com/eaglevisiondigital/revitalizedacademy/pull/194) | `codex/r16g-3-referral-links` | `94e531ae4eeb610c3848c5748e0a10023eb6bb67` | Referral and social handlers, tracking, visitor and crawler scripts/tests, evidence. | Assessment workflow success |
| R16-4 | [#195](https://github.com/eaglevisiondigital/revitalizedacademy/pull/195) | `codex/r16g-4-crm` | `29ceaa7700ca5ce2438eb4177061d6004fe1088b` | Owned-contact presentation and history overlay for #163, evidence. | No entries |
| R16-5 | [#191](https://github.com/eaglevisiondigital/revitalizedacademy/pull/191) | `codex/r16g-5-v4` | `fa9a0631a3fb6af4e018cb52da88556b4143d665` | V4 and Founder recovery evidence only. | Backend/public workflow success |
| R16-6 | [#196](https://github.com/eaglevisiondigital/revitalizedacademy/pull/196) | `codex/r16g-6-consolidation` | `aa35dcebdb588ad7be884363eacdc5f8ecdc6d0f` | Consolidation report only. | No entries |
| R17-1 | [#200](https://github.com/eaglevisiondigital/revitalizedacademy/pull/200) | `codex/r17g-1-reconciliation` | `1a9022e70585241789dc30007defa8839029d6b3` | Reconciliation evidence only. | 0 direct checks, no statuses or workflows |
| R17-2 | [#201](https://github.com/eaglevisiondigital/revitalizedacademy/pull/201) | `codex/r17g-2-logins` | `b3a31c312e53e83c4b70051da8661270e2ed6aac` | Office candidate, release, login and recovery evidence only. | 0 direct checks, no statuses or workflows |
| R17-3 | [#197](https://github.com/eaglevisiondigital/revitalizedacademy/pull/197) | `codex/r17g-3-referral-links` | `825af8ffc3d740286ecc5e6b11da929284033f5f` | Facebot classification in social-share library, crawler verifier and tests, evidence. | 1 direct check (success) |
| R17-4 | [#199](https://github.com/eaglevisiondigital/revitalizedacademy/pull/199) | `codex/r17g-4-crm` | `0c40ebe38ef00da4346a11c462a6d12a362e034b` | Recovered Portal wrapper terminology overlay and CRM evidence. | 0 direct checks, no statuses or workflows |
| R17-5 | [#198](https://github.com/eaglevisiondigital/revitalizedacademy/pull/198) | `codex/r17g-5-v4` | `400875555f066fb1cc099535a1e9df3a49429cfe` | V4, stage and recovered Founder provenance evidence only. | 2 direct checks (success, success) |
| R17-6 | [#202](https://github.com/eaglevisiondigital/revitalizedacademy/pull/202) | `codex/r17g-6-consolidation` | `977dbba3944d789cb81a6175fc7d28a812243722` | Consolidation report only. | 3 direct checks (success, success, neutral); preview status success |

## Historical GitHub ref readback

Each row matched the `refs/pull/<number>/head` read against GitHub metadata. Each state below is unmerged. The pinned #129–#154 record matched 26/26. Round 13 and Round 14 recorded heads match the live rows. Scheduling and Community reads were metadata only.

| Draft PR | Exact head | State |
| --- | --- | --- |
| [#129](https://github.com/eaglevisiondigital/revitalizedacademy/pull/129) | `5060f1901f3398a94e1c7ada8c00dc1a9df435aa` | Open draft |
| [#130](https://github.com/eaglevisiondigital/revitalizedacademy/pull/130) | `2d6aed838ed49d7d9ffdd7c8418029738319c984` | Open draft |
| [#131](https://github.com/eaglevisiondigital/revitalizedacademy/pull/131) | `a1cfab8d0afcacf5270ee70d078bcdc62e78c643` | Open draft |
| [#132](https://github.com/eaglevisiondigital/revitalizedacademy/pull/132) | `f35575ace543343bca22c869c1fb42719b3be2de` | Open draft |
| [#133](https://github.com/eaglevisiondigital/revitalizedacademy/pull/133) | `1e744e5946998b56327b48d064551c2d2e83558e` | Open draft |
| [#134](https://github.com/eaglevisiondigital/revitalizedacademy/pull/134) | `0c7d8f89cff8621202975b23599f94ec99b58619` | Open draft |
| [#135](https://github.com/eaglevisiondigital/revitalizedacademy/pull/135) | `dfbb83f06401362bbbf0457143622f307f540f28` | Open draft |
| [#136](https://github.com/eaglevisiondigital/revitalizedacademy/pull/136) | `5b0ecdd8890f705d13afdcaf2ea6b530e7be9c35` | Open draft |
| [#137](https://github.com/eaglevisiondigital/revitalizedacademy/pull/137) | `6e9a3b0dad8c83ad4d59d12de6f6172cb4b2fc35` | Open draft |
| [#138](https://github.com/eaglevisiondigital/revitalizedacademy/pull/138) | `c9fa02112070b38b4cade245a14815a2bca990d6` | Open draft |
| [#139](https://github.com/eaglevisiondigital/revitalizedacademy/pull/139) | `9918de75bdb0f6d00aff3e18a0c33d86953a664d` | Open draft |
| [#140](https://github.com/eaglevisiondigital/revitalizedacademy/pull/140) | `ac9f17d16f44825211547bce44a2658c06c275b3` | Open draft |
| [#141](https://github.com/eaglevisiondigital/revitalizedacademy/pull/141) | `ce2c40e9cb822ae8d9b3cd19d5e9754394054bf7` | Open draft |
| [#142](https://github.com/eaglevisiondigital/revitalizedacademy/pull/142) | `7d6ab3d2cc7992b14a67a51aca4d960c484e8936` | Open draft |
| [#143](https://github.com/eaglevisiondigital/revitalizedacademy/pull/143) | `a2e282e0df181e9f207d69049810eced88c2c7c3` | Open draft |
| [#144](https://github.com/eaglevisiondigital/revitalizedacademy/pull/144) | `20e27ed1a10ec47efefe48f9a7e1c52cd0717f61` | Open draft |
| [#145](https://github.com/eaglevisiondigital/revitalizedacademy/pull/145) | `2a0af8b62621f6d545376ae88bfd72742e4baac7` | Open draft |
| [#146](https://github.com/eaglevisiondigital/revitalizedacademy/pull/146) | `8e5e498056621ba0508f29a9d5ff4444aac9b12e` | Open draft |
| [#147](https://github.com/eaglevisiondigital/revitalizedacademy/pull/147) | `89e2ebdd7402132b6b62faf84f950f391e7a1eec` | Open draft |
| [#148](https://github.com/eaglevisiondigital/revitalizedacademy/pull/148) | `30b2c2050b164a5d11137068d534240862fc0cc3` | Open draft |
| [#149](https://github.com/eaglevisiondigital/revitalizedacademy/pull/149) | `6f09bef082b9e311f3ce7c862b319842e78b6c11` | Open draft |
| [#150](https://github.com/eaglevisiondigital/revitalizedacademy/pull/150) | `fcaaf84a214768d543b74a805cac57ad6a8160c3` | Open draft |
| [#151](https://github.com/eaglevisiondigital/revitalizedacademy/pull/151) | `dc4696c11b09464846106fa6bae8650d81d84fa1` | Open draft |
| [#152](https://github.com/eaglevisiondigital/revitalizedacademy/pull/152) | `b4cbb85c066e2973eb2ea9fcd8fefbaca1b366f5` | Open draft |
| [#153](https://github.com/eaglevisiondigital/revitalizedacademy/pull/153) | `e756ddfdece1c353fd24e27d78556a1773b830e1` | Open draft |
| [#154](https://github.com/eaglevisiondigital/revitalizedacademy/pull/154) | `beb032ebc478f662fab16e8214b924a8c8b4a51d` | Open draft |
| [#155](https://github.com/eaglevisiondigital/revitalizedacademy/pull/155) | `93917f09f1c1753ae5f9cba08e1cd2e247349e61` | Open draft |
| [#156](https://github.com/eaglevisiondigital/revitalizedacademy/pull/156) | `3434b1df58b1847cef0cacca7f8709383ed00b69` | Open draft |
| [#157](https://github.com/eaglevisiondigital/revitalizedacademy/pull/157) | `01463bf04a134fd002166818e78051e5698f56ca` | Closed draft |
| [#158](https://github.com/eaglevisiondigital/revitalizedacademy/pull/158) | `587eb30c69e5c8189d77ccf33a1cca61ba704f8e` | Closed draft |
| [#159](https://github.com/eaglevisiondigital/revitalizedacademy/pull/159) | `c1c145e86c85a0009953d14ab35e5499dd7f8426` | Open draft |
| [#160](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160) | `8755969591c92029a16731f534ec76ed5a2ab50b` | Open draft |
| [#161](https://github.com/eaglevisiondigital/revitalizedacademy/pull/161) | `7dafd5a46e47e09e55fc78c43ec97b8d6cad7636` | Open draft |
| [#162](https://github.com/eaglevisiondigital/revitalizedacademy/pull/162) | `2c559d1e4efdf3b5365da35a6e6eef787189c3bc` | Open draft |
| [#163](https://github.com/eaglevisiondigital/revitalizedacademy/pull/163) | `d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557` | Open draft |
| [#164](https://github.com/eaglevisiondigital/revitalizedacademy/pull/164) | `9c721333f84d444ca1fe305d48660e501298aa1f` | Open draft |
| [#165](https://github.com/eaglevisiondigital/revitalizedacademy/pull/165) | `c9634295b1a90ad2fe32ff6447bc9f3c4e66bd4c` | Open draft |
| [#166](https://github.com/eaglevisiondigital/revitalizedacademy/pull/166) | `20becbead150979984f9f57cba14a55106fb7edf` | Open draft |
| [#167](https://github.com/eaglevisiondigital/revitalizedacademy/pull/167) | `b59254bece57031594bd6fa40005b8f9c05755c8` | Open draft |
| [#168](https://github.com/eaglevisiondigital/revitalizedacademy/pull/168) | `63e5aef9a84700055f8a7a6c8ea3cbc82f58831e` | Open draft |
| [#169](https://github.com/eaglevisiondigital/revitalizedacademy/pull/169) | `19424553fafdbd818c86c25c70936c9474a33865` | Open draft |
| [#170](https://github.com/eaglevisiondigital/revitalizedacademy/pull/170) | `e8a1b071ea9c70209ca81961da37a0025ff2ba77` | Open draft |
| [#171](https://github.com/eaglevisiondigital/revitalizedacademy/pull/171) | `d917f8dcdef94d2d632022839f8c4e112ea4aa9c` | Open draft |
| [#172](https://github.com/eaglevisiondigital/revitalizedacademy/pull/172) | `7a348e52f7609ad458ef9757227909d360566913` | Open draft |
| [#173](https://github.com/eaglevisiondigital/revitalizedacademy/pull/173) | `0e54fc0c07c774191c6386a73300293e4a7a4260` | Open draft |
| [#174](https://github.com/eaglevisiondigital/revitalizedacademy/pull/174) | `47488e3927b77c3d4c3a4c5624f749a2d4f111d3` | Open draft |
| [#175](https://github.com/eaglevisiondigital/revitalizedacademy/pull/175) | `180f081ccdfd77a578c6f78f8e42ff4f54a48a15` | Open draft |
| [#176](https://github.com/eaglevisiondigital/revitalizedacademy/pull/176) | `2b8cec1d69761d73e05efaf80a23f96ea7456d0c` | Open draft |
| [#177](https://github.com/eaglevisiondigital/revitalizedacademy/pull/177) | `80f38cbd8e99314fd7938255025132f38de122df` | Open draft |
| [#178](https://github.com/eaglevisiondigital/revitalizedacademy/pull/178) | `dbfa5795972e7cb765a50e5238ed79b6ed6d7d90` | Open draft |
| [#179](https://github.com/eaglevisiondigital/revitalizedacademy/pull/179) | `f215b815dab5fc9499e1929fef8c7062c5c908a7` | Open draft |
| [#180](https://github.com/eaglevisiondigital/revitalizedacademy/pull/180) | `2d7974f3eb0f91f1a3da9401fb447901a3afbaaa` | Open draft |
| [#181](https://github.com/eaglevisiondigital/revitalizedacademy/pull/181) | `9aafafc02307c8d4de013e5a0c114657fa401c0e` | Open draft |
| [#182](https://github.com/eaglevisiondigital/revitalizedacademy/pull/182) | `f7a5b6f502052ad6e7b033bb579af7dbb6066598` | Open draft |
| [#183](https://github.com/eaglevisiondigital/revitalizedacademy/pull/183) | `ecc63d9ec4167f0d39b918bbbb83a8e10471a6de` | Open draft |
| [#184](https://github.com/eaglevisiondigital/revitalizedacademy/pull/184) | `ac85f05031edcd3c9af201f56a9271718e645a8e` | Open draft |

[r12-6]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/20becbead150979984f9f57cba14a55106fb7edf/docs/RVA_ROUND12_G12-6_CONSOLIDATION.md
[r13-6]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/dbfa5795972e7cb765a50e5238ed79b6ed6d7d90/docs/RVA_ROUND13_R13-6_CONSOLIDATION.md
[r14-6]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/ac85f05031edcd3c9af201f56a9271718e645a8e/docs/RVA_ROUND14_R14-6_CONSOLIDATION.md
[r15-6]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/72f20b1c914010e7de9d501bda5bd6e9e65fd768/docs/RVA_ROUND15_R15-6_CONSOLIDATION.md
[r16-6]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/aa35dcebdb588ad7be884363eacdc5f8ecdc6d0f/docs/RVA_ROUND16_R16-6_CONSOLIDATION.md
[r17-1]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/1a9022e70585241789dc30007defa8839029d6b3/docs/operations/r17g-1-reconciliation-20261130.md
[r17-2]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/b3a31c312e53e83c4b70051da8661270e2ed6aac/docs/RVA_ROUND17_R17-2_LOGINS.md
[r17-3]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/825af8ffc3d740286ecc5e6b11da929284033f5f/docs/RVA_ROUND17_R17-3_REFERRAL_LINKS.md
[r17-4]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/0c40ebe38ef00da4346a11c462a6d12a362e034b/docs/RVA_ROUND17_R17-4_CRM.md
[r17-5]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/400875555f066fb1cc099535a1e9df3a49429cfe/docs/health-hope-live/R17G-5-V4-EVIDENCE.md
[r17-6]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/977dbba3944d789cb81a6175fc7d28a812243722/docs/RVA_ROUND17_R17-6_CONSOLIDATION.md
[nda]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/docs/deployment-evidence/2026-11-30-office-recovery/dt-nda-final.json
[signed]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/docs/deployment-evidence/2026-11-30-office-recovery/dt-signed-in.json
[static]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/ae1da9798c26b0ba9af1c711eb638042ae881009/docs/health-hope-live/R12G-3-UPLOADED-STATIC-RECOVERY.md
[p162]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/162
[p163]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/163
[prod]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e
[checks178]: https://api.github.com/repos/eaglevisiondigital/revitalizedacademy/commits/dbfa5795972e7cb765a50e5238ed79b6ed6d7d90/check-runs
