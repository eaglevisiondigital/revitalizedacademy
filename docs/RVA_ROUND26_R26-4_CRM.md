# Round 26 Health Advocate CRM handoff

**CARRIED.** Signed-in hosted Preview acceptance closed at 0 pass / 0 application failures / 5 gated. The exact CRM Portal and preview Auth remain outside the enforced egress policy. Netlify's ready #212 build also lacks the Office functions, and the designated preview database lacks the three CRM candidate routines and marked fictional actors. This branch records evidence from an isolated checkout of live main `1c685b61afc511e24e4e410a9ade2608c8790c0c`.

## Opening branch evidence

> **ROOT CAUSE NAMED:** The published allowlist is enforced and CONNECT succeeds for both named previews, but Netlify serves HTTP 500 for the failed out-of-scope Scheduling #160 build at `6b0dbeff3a693f25d01bec26`, while the Cloud proxy rejects `revitalizedacademy.com` before an application request because the exact production origin is absent from the enforced allowlist.

R26-1's December 1, 2026 01:28:06 CST GETs were `HTTP 200 / CONNECT 200` for #92 and `HTTP 500 / CONNECT 200` for Scheduling #160. Its 01:28:07 CST production GET was `HTTP 000 / CONNECT 403`, curl exit 56. R25 identified #92's runtime project as production and its Portal script inventory excluded `portal-advocate-leads.js` and `portal-referral-report.js`. It supplies unsigned static context. The #160 build belongs to Scheduling. [R26 register][r26] [R25 CRM][r25]

## Carried CRM record

The five items below are Justyn's November 30 call direction. The full contact record and follow-up history were his Basecamp input. The underlying November 29 **Staff Referrals Breakdown and Leaderboard State** assignment remains a named record gap with the original task holder and Engineering Coordination. R23 reported exact-title and keyword searches at `total_count=0`. #177, #182 and the merged evidence document #217 supply the available continuity. The separate itemized mapping for the R25 summary `6 of 9 accesses unusable, 2 unresolved, 1 unreachable` belongs to the original R25-4 task record. Its published branch and consolidation supply the five item outcomes and route observations. Engineering Coordination and the R25-4 task holder own the missing mapping. [#177][p177] [#182][p182] [#217][p217] [R25 CRM][r25] [R25 ledger][r25ledger]

All earlier test counts in this paragraph are LOCAL, in pass / fail / skip order. R15's focused CRM and staff-session run was `13/0/0`, and the wider run was `17/1/0` on the inherited cache assertion expecting `portal.js?v=193` and `portal-staff-onboarding.js?v=145`. R18 aligned the guards to `nda-onboarding-20261015-crm` and `146`. R20 carried R19's browser `19/0/0` and disposable database `4/0/0`. R22 fixed the leaderboard refresh race and recorded `20/0/0`. R23 recorded CRM `20/0/0` and the exact #163 Office overlay `9/0/0`. R24 credited those runs. R25 checked the source graph for the detached adapter and the isolated builder's fail-closed behavior with the preview publishable variable removed. R26 did not re-run unchanged local regression suites. [R22 CRM][r22] [R23 CRM][r23] [R24 CRM][r24] [R25 CRM][r25]

## Fresh preview preflight

**Cloud network policy and unsigned HTTPS GET.** `cloud_environment.environment_status` returned `observations_current=true`, `network_policy.state=enforced`, and the two custom hosts identified by R26-1. The membership checks against `effective_allowed_hosts` gave `false` for both `deploy-preview-212--revitalizedacademy.netlify.app` and `ferlxtisjxdvkjkgkqiy.supabase.co`. At 01:29:03 CST each exact path ran with `curl --silent --show-error --max-time 12 --output /dev/null --write-out 'CONNECT=%{http_connect} HTTP=%{http_code} %{url_effective}\n' "$target"` and no authentication, cookies or redirect following.

```text
curl: (56) CONNECT tunnel failed, response 403
CONNECT=403 HTTP=000 https://deploy-preview-212--revitalizedacademy.netlify.app/portal/
curl_exit=56
curl: (56) CONNECT tunnel failed, response 403
CONNECT=403 HTTP=000 https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health
curl_exit=56
```

**Netlify control plane.** GitHub's #212 Deploy Preview comment identifies deploy `6b0e1d66e46457c328a4de4f`. Netlify `get_deploy` returned `state=ready`, `context=deploy-preview`, `review_id=212`, `branch=codex/r19g-4-crm`, `commit_ref=9c3d03fe8f9fdd796bd09c109a0c197b568a7f49`, and `database_branch_id=null`. Its six available functions are `exercise-library`, `food-database`, `payment-webhook`, `payment-worker`, `payments`, and `reusable-content-sync`. The only schedule is `payment-worker`. The Netlify provider binding field is empty. The served runtime project still needs verification from assets, and the function inventory excludes the Office backend required for the CRM acceptance. [#212][p212] [Netlify deploy][preview212]

**LOCAL source selection.** `git show 9c3d03fe8f9fdd796bd09c109a0c197b568a7f49:netlify.toml` lists `command = "node scripts/prepare-repdb.cjs && node scripts/build-production-vitality.cjs"`, `publish = "production-dist"` and `directory = "netlify/functions"`, with no context override. `git show 2bc9603e71b86dc061dd624ad1252a369d67d2e9:scripts/build-crm-preview.cjs` shows `supabaseKey: process.env.RVA_CRM_PREVIEW_PUBLISHABLE_KEY`, marker `data-rva-crm-preview`, and emitted `runtime-config.js`. The isolated builder provides the preview portal and static binding. Office Release owns the reviewed function package. The current #212 deploy inventory gives concrete evidence that the existing green build cannot perform that work. [R22 CRM][r22] [#212][p212]

**HOSTED PREVIEW DATABASE, read-only management connector.** `supabase.get_project` for `ferlxtisjxdvkjkgkqiy` returned `NotFoundException: Project not found`. `supabase.execute_sql` against that exact reference did return the following catalog and aggregate readings using `to_regprocedure`, `pg_views`, `count(*)` on conventional fixture markers and relevant CRM categories, and `regexp_count` on the assignment routine definition. The lookup and SQL used separate connector operations. The SQL supplied catalog and aggregate counts only.

```text
staff_advocate_attribution(uuid[])=false
staff_advocate_lead_page(date,date,timestamptz,uuid)=false
advocate_lead_origins(uuid[])=false
legacy_rankings={affiliate_activity_rankings,affiliate_earnings_rankings}
marked_test_accounts=0 fixture_referral_profiles=0
memberships=9 crm_contacts=16 assigned_conversions=2 office_intake_receipts=1 touches=6
legacy_subject=2 legacy_body=1 legacy_action=1
```

The R15 records gap remains open for qualified fictional evidence. Counts establish that records exist, with zero matches for the conventional fictional account and profile markers. CRM Engineering requires named fictional provenance before the hosted receipt set. Preview Platform owns the isolated deploy and exact browser and Auth binding. Office Release owns including the reviewed Office functions. Managed Environment Engineering owns approved egress for the exact #212 Portal and designated preview Auth, followed by the exact immutable hostname of the verified candidate when identified. The project administrator and Preview Platform own reconciling the direct management lookup and confirming preview identity through its registered parent and application binding. CRM Engineering owns provisioning and cleaning up fictional fixtures after those checks, then signed-in acceptance. The present handoff ran zero fixture writes, sessions, migrations, grant changes, notification sends and releases.

## Five signed-in hosted preview acceptance items

| Item and required surface | Round 26 disposition and closing action |
| --- | --- |
| (a) Original Health Advocate attribution in People, signed-in Source-filtered list and profile | **CARRIED, diagnosed-and-owned.** Egress excludes the exact candidate, and the preview database lacks both the attribution routine and the immutable-origin helper. Credit R25 candidate source using the accepted conversion/touch or Office contact-create receipt to preserve original attribution. CRM Engineering owns correlated fictional tracked, Office-created, organic and reassigned records and the before/after list and record receipts after Preview Platform completes binding. |
| (b) Contact details and notes ordering, signed-in People lead and client profiles | **CARRIED, diagnosed-and-owned.** Exact CRM Portal CONNECT failed. R22 LOCAL evidence put `["contact-details-section","contact-notes-section"]` first for both record kinds. CRM Engineering owns signed-in renders for both kinds with area, details and notes at the top and coaching access, enrollment, payment request, agreements and secure files still reachable. |
| (c) Per-advocate breakdown, scoped contact and follow-up, signed-in staff Referrals and two isolated fictional Office sessions | **CARRIED, diagnosed-and-owned.** The per-advocate RPC is absent and the #212 deployment has no Office function. CRM Engineering and Office Release own dated counts, newest-first ordering, founder/staff linked-profile and notes, existing assigned-contact and history views and routine ownership checks with fictional records. CRM Permissions owns mapping the exact additional field or row changes implied by Justyn's request to David for confirmation, including area, tasks, tags, staff notes and activity or journey history. Existing control boundaries remain the reference. This handoff made zero field or row expansions. |
| (d) Lead activity leaderboard, signed-in Referrals | **CARRIED, diagnosed-and-owned.** The hosted capability remains partial: legacy ranking views exist and `staff_advocate_lead_page` is absent. Prior LOCAL evidence includes R22's refresh result `{"reportCalls":1,"status":"Enter a competition name."}` and tie `2,2,1 → 1,1,3`. CRM Engineering owns Today, This week, This month and Custom range, named competition date and metric, and tie/refresh receipts on fictional records after the report RPC is reviewed and bound. The 15%, 20% and 25% tiers and 10% cap conflict remain held for Justyn and David's consult. |
| (e) Founder and staff naming, signed-in People, Referrals, Founder, Office and Share Center, CSV and delivery-blocked assignment rendering | **CARRIED, diagnosed-and-owned.** The preview catalog still reports old assignment text at 2 subject / 1 body / 1 action. Prior LOCAL candidate evidence covers People source and list/profile, CSV, Referrals headings and empty state, Office wrapper/navigation/denial and Share Center. The #163 detached demo adapter's `another affiliate` is under the preview package inventory and its hosted reachability is unresolved. CRM Engineering and Office Release own exact hosted rendering, exports and adapter verification. Office Notifications owns #182's guarded assignment-copy change and delivery-blocked preview receipt. Founder Restoration owns the recovered Founder render inventory. |

Terminology carried forward uses `affiliate_office → Health Advocate Office` and `affiliate → Health Advocate` for display and retains schema keys. In source at #212, `portal/portal-advocate-leads.js:22` reads `office: "Health Advocate Office"`. #182's candidate source replaces the legacy assignment subject `New affiliate lead assigned` with `New Health Advocate lead assigned`, `Sign in to Affiliate Office to view it.` with `Sign in to the Health Advocate Office to view it.`, and `Open your Affiliate Office:` with `Open your Health Advocate Office:`. Current preview catalog still contains the three legacy literal classes at the counts above. The missing signed-in renders and delivery-blocked notice are the remaining inventory and acceptance surfaces. [#182][p182] [R25 CRM][r25]

## Ordered draft acceptance

The [R26 register][r26] carries these as 3.1–3.5 from R21's ordering, R25's working register and the execution ledger. `git ls-remote origin refs/pull/188/head refs/pull/195/head refs/pull/199/head refs/pull/203/head refs/pull/212/head` returned the full heads shown below. GitHub `get_pr_info` returned `open`, `draft=true`, `merged=false` for all five. `get_commit_combined_status` and `fetch_commit_workflow_runs` read the existing checks on each exact commit. The before and after columns compare R25 and R26 receipts, and the current run made zero CI reruns. [R21 ordering][r21] [R25 register][r25register] [R25 ledger][r25ledger]

| Entry | PR and exact GitHub head before → after | Check state before → after | Work credited and outstanding acceptance |
| --- | --- | --- | --- |
| 3.1 | #188 `3041e9864e0c000b330168b19be45bc2a3474412` → same | `statuses=[]`, Assessment `46505537664 completed/success` → same | **STILL NEEDS WORK.** Credit R22's scoped shared Portal and V4/recipe composition. Exact preview egress and deployment identity confirmed as gates. Preview Platform owns isolated binding. CRM Engineering owns People attribution case receipts. |
| 3.2 | #195 `29ceaa7700ca5ce2438eb4177061d6004fe1088b` → same | `statuses=[] workflow_runs=[]` → same | **STILL NEEDS WORK.** Credit the #163 own-contact and history overlay and nine LOCAL R23 checks. The #212 functions inventory demonstrates the Office package gap. CRM Engineering and Office Release own hosted sessions and contact/history. CRM Permissions owns field-scope disposition. |
| 3.3 | #199 `0c40ebe38ef00da4346a11c462a6d12a362e034b` → same | `statuses=[] workflow_runs=[]` → same | **STILL NEEDS WORK.** Credit the previous LOCAL wrapper copy and R25 detached adapter inventory. Office Release and CRM Engineering own actual hosted entry graph, wrapper and shared Portal rendering, and correction of reachable residual copy. |
| 3.4 | #203 `40c7362065d9485401ddb5299f2b447ab68e562b` → same | `statuses=[]`, Assessment `46534638832 completed/success` → same | **STILL NEEDS WORK.** Credit cache and logout assertion correction. #212 still uses the production-default source build command and its Portal egress is blocked. CRM Engineering owns exact served startup/cache assets and logout receipt on the isolated build. |
| 3.5 | #212 `9c3d03fe8f9fdd796bd09c109a0c197b568a7f49` → same | `netlify/revitalizedacademy/deploy-preview=success`, Assessment `46550556105 completed/success` → same | **STILL NEEDS WORK.** Credit R22's selected candidate and refresh correction. Fresh deploy metadata shows exactly six unrelated functions, and preview catalog shows zero marked actors and absent report routines. Preview Platform and Office Release own complete pinned packaging and binding. CRM Engineering owns hosted attribution and leaderboard receipts. CRM Permissions owns any additional scope disposition. |

## Scope and release disposition

The evidence report is **INDEPENDENT** of the application candidates. The existing People, Referrals, leaderboard, CSV, startup and cache candidates remain **STACKS-UNVERIFIED** in order #188 → #195 → #199 → #203 → #212, with #177 and #182 baseline and R22's reviewed composition. The #195/#199 Office contact and presentation overlays are **STACKS-UNVERIFIED** on #163. The reachable #92 Office preview uses a separate origin/runtime, and Scheduling #160 stays outside this line. Main's document-only advance leaves the Portal, Netlify, scripts, Supabase and Netlify configuration paths unchanged, verified by `git diff --exit-code 79debed..HEAD -- portal/ netlify/ scripts/ supabase/ netlify.toml`, exit 0 with empty output before this record was created.

Draft PR **NONE** because #212 remains the cumulative review candidate and this branch records evidence. Production switch-over for accepted CRM changes is a separate future release step owned by CRM Release Engineering, following complete preview acceptance, reviewed production equivalence and David's named production authorization. This handoff has zero production actions.

[r26]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/codex/r26g-1-reconciliation/docs/operations/r26g-1-reconciliation-20261201.md
[r25]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/d5f8d35d792a1c669fbbf04bfec0099ebb60a8ce/docs/RVA_ROUND25_R25-4_CRM.md
[r24]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/e71e3c1ee1dbfb3efaaa328ba3d94a0a77d4aaa7/docs/RVA_ROUND24_R24-4_CRM.md
[r23]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/99fdb2c4e3aabcfcbc34a0b8c7b8b989ff46f7e6/docs/RVA_ROUND23_R23-4_CRM.md
[r22]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/2bc9603e71b86dc061dd624ad1252a369d67d2e9/docs/RVA_ROUND22_R22-4_CRM.md
[r21]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/224
[r25register]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/233
[r25ledger]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/234
[p177]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/177
[p182]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/182
[p212]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/212
[p217]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/217
[preview212]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e1d66e46457c328a4de4f
