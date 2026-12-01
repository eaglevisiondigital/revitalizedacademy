# Round 25 Health Advocate CRM handoff

**CARRIED.** Signed-in hosted acceptance remains open for all five CRM items. The exact CRM Portal and preview Auth routes failed at the Cloud proxy. The allowlisted HTTP 200 Portal serves production runtime configuration and lacks the CRM candidate's scripts. This round made no app, grant, migration, fixture, notification, deploy, or production changes.

## Opening determination and required surfaces

R25-1 reported the following determination.

> BRANCH STILL BLOCKED. The current enforced custom allowlist contains 6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app and 6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app. Fresh HTTPS GET probes at 2026-12-01 00:26:59 CST returned 6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app: HTTP 200 / CONNECT 200 (curl exit 0); 6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app: HTTP 500 / CONNECT 200 (curl exit 0); revitalizedacademy.com: HTTP 000 / CONNECT 403 (curl exit 56, ‘CONNECT tunnel failed, response 403’). Both corrected preview hosts are network-reachable. The second preview origin fails at HTTP 500 and the production origin is blocked by the Cloud proxy.

Justyn supplied the five CRM items in the November 30 call and the requested full contact record and follow-up history in his Basecamp answer. The November 29 **Staff Referrals Breakdown and Leaderboard State** task remains a named record gap in the original task holder's records. R23's exact-title and keyword searches each returned `total_count=0`. R20-4 supplies continuity for the Nov 28 Referrals scope. [R20-4][r20] [R23-4][r23]

- **HOSTED PREVIEW, signed in.** People Source filter and profile for (a) and (b), staff Referrals and two isolated Health Advocate Office accounts for (c), Referrals for (d), and Founder/staff/Office/Share Center, CSV and a delivery-blocked assignment notice for (e). All use the designated preview database `ferlxtisjxdvkjkgkqiy`.
- **HOSTED PREVIEW DATABASE, read-only management connector.** Catalog and marked fixture aggregate checks establish readiness for (a), (c), (d) and (e). Actual signed-in application behavior requires the previous surface.
- **LOCAL.** Source and package inspection. R15's focused and wide runs reported `13/0/0` and `17/1/0` in pass/fail/skip order. The failing cache assertion expected `portal.js?v=193` and `portal-staff-onboarding.js?v=145`. R18 aligned those guards to `nda-onboarding-20261015-crm` and `146`. R20 carried R19's browser `19/0/0` and disposable database `4/0/0`. R22 fixed the leaderboard refresh race and reported `20/0/0`. R23's CRM `20/0/0` and exact #163 overlay `9/0/0` were local. R24 credited them. This round credits all those receipts at their original surfaces. [R21 order][order] [R22-4][r22] [R24-4][r24]

## Fresh evidence

**HOSTED PREVIEW, unsigned reachability and static artifacts.** At 00:28:09 CST the following command ran for each URL.

```sh
curl --silent --show-error --max-time 15 --output /dev/null \
  --write-out 'CONNECT=%{http_connect} HTTP=%{http_code} %{url_effective}\n' "$target"
```

```text
CONNECT=403 HTTP=000 https://deploy-preview-212--revitalizedacademy.netlify.app/portal/
curl: (56) CONNECT tunnel failed, response 403
curl_exit=56
CONNECT=403 HTTP=000 https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health
curl: (56) CONNECT tunnel failed, response 403
curl_exit=56
CONNECT=200 HTTP=200 https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/
curl_exit=0
CONNECT=200 HTTP=500 https://6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app/portal/
curl_exit=0
```

Netlify `get_deploy` for `6b0c1f0ebd18819b88c1e767` returned `state=ready`, `review_id=92`, branch `codex/rva-h13-advocate-office-recovery`, head `af1070f8b969960141b0183fce98e1b403f8b9b2`. A GET and SHA-256 digest of its public `/portal/` returned `179221` bytes, digest `565e244306b2b6395c2e8b3a59cfa92a4e72812bf32eb2bd830d8d2cf4288486`, `portal-advocate-leads.js=false` and `portal-referral-report.js=false`. Its `/runtime-config.js` GET, parsed to emit project and environment only, returned `project_refs ['voalfpxiyznnqfcqcymd']` and `environment_labels ['production']`. The rendered Portal and runtime configuration belong to a different deployment than the CRM candidate. An HTTP 200 permits an unsigned static read only for this handoff. [#92][pr92]

Netlify `get_deploy` for `6b0dbeff3a693f25d01bec26` returned `state=error`, `review_id=160`, head `b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1`, `Failed during stage 'building site': Build script returned non-zero exit code: 2`. That identity establishes the scheduling collision. This handoff stopped at the readback. [#160][pr160]

**GITHUB and LOCAL package selection.** #212 at `9c3d03fe8f9fdd796bd09c109a0c197b568a7f49` returned `netlify/revitalizedacademy/deploy-preview=success`. `git show 9c3d03f:netlify.toml` returned `command = "node scripts/prepare-repdb.cjs && node scripts/build-production-vitality.cjs"`, `publish = "production-dist"`, and no `[context...]` override. Site-level overrides for #212 remain unverified. The separate isolated CRM builder binds the exact preview database with `RVA_CRM_PREVIEW_PUBLISHABLE_KEY`, adds `data-rva-crm-preview` and emits static Portal/runtime assets. `env -u RVA_CRM_PREVIEW_PUBLISHABLE_KEY node scripts/build-crm-preview.cjs <fresh-directory> https://r25g-4-isolated--revitalizedacademy.netlify.app` returned `Error: Missing RVA configuration: supabaseKey`, `builder_exit=1`, `output_present=false`. This controlled LOCAL check shows fail-closed handling when the variable is unset. The static build needs the separately selected function package for signed-in Office acceptance. [#212][pr212] [R22-4][r22]

**HOSTED PREVIEW DATABASE.** Two `supabase.execute_sql` reads targeted `ferlxtisjxdvkjkgkqiy`. The first used `to_regprocedure` for the three candidate signatures and inspected `pg_views`, `information_schema.columns` and the `@example.test` account count. The second counted only marked referral profiles and aggregate fixture categories, and used `regexp_count` on `pg_get_functiondef(to_regprocedure('public.staff_assign_existing_affiliate_contact(uuid,uuid)'))`. It returned the following scoped aggregate evidence.

```text
public.staff_advocate_attribution(uuid[])=false
public.staff_advocate_lead_page(date,date,timestamptz,uuid)=false
private.advocate_lead_origins(uuid[])=false
legacy_rankings={affiliate_activity_rankings,affiliate_earnings_rankings}
admin_contact_overview=[first_source,last_source]
admin_people_directory=[first_source,last_source]
marked_test_accounts=0 marked_synthetic_profiles=0
aggregate_memberships=9 aggregate_crm_contacts=16 aggregate_assigned_conversions=2
aggregate_office_intakes=1 aggregate_touches=6 aggregate_office_notes=2
legacy_assignment_subject=2 legacy_assignment_body=1 legacy_assignment_action=1
```

These catalog and aggregate results match R24. Record contents and fictional provenance remain unavailable. This handoff created zero fixtures and observed zero signed-in acceptances. CRM Engineering owns creating and retiring synthetic staff and two synthetic Health Advocate identities, tracked/Office/organic leads, lead and client records, a reassignment, and a ranking tie only after Preview Platform verifies the exact isolated browser and function runtime and Managed Environment Engineering verifies the Portal and Auth routes. [R24-4][r24]

## Five hosted acceptance items

| Required item | Closing form, surface and next action |
| --- | --- |
| (a) Original Health Advocate attribution in People | **CARRIED, diagnosed-and-owned.** The hosted preview database lacks the attribution routine and the signed-in Portal is unreachable. The reviewed SQL source uses the attributed conversion, accepted form pin and touch, or Office contact-create receipt. It picks the earliest immutable origin and keeps the original advocate after reassignment. CRM Engineering owns scoped pre-fix and candidate receipts for tracked, Office, reassigned and organic cases in both the Source-filtered list and profile. Prior local coverage is credited as local. |
| (b) Contact details and notes order | **CARRIED, diagnosed-and-owned.** The isolated signed-in lead and client routes are unreachable. In R22's LOCAL evidence both started with `["contact-details-section","contact-notes-section"]`, preserving the coaching access, client enrollment, payment request, agreements and secure files sections below. CRM Engineering owns hosted lead and client renders, with readable area and contact details plus notes and reachable lower sections. |
| (c) Per-advocate breakdown, scoped contact and follow-up | **CARRIED, diagnosed-and-owned.** The hosted preview database lacks the per-advocate report RPC and the two role sessions are unavailable. At the selected source, staff report scope checks `referrals.manage`, `crm.view` and per-contact access. The LOCAL own-contact overlay reads name, email, phone, lifecycle, follow-up stage and timing, source and timestamps, plus paginated Office notes. It has no reviewed widening of row access. CRM Engineering and Office Release own the two preview sessions, distinct today/yesterday/period counts, most-recent-first ordering, full staff profile and notes, owned contact/history and the cross-advocate denial receipt. CRM Permissions owns mapping the additional assigned-contact fields Justyn requested, such as area, tasks, tags, staff notes, activity or journey history, and giving David the exact proposed scope to confirm or reverse. Payments, agreements, secure files and client operations retain separate controls. This round implemented and relied on zero expansion of row or field access. |
| (d) Lead activity leaderboard | **CARRIED, diagnosed-and-owned.** The hosted preview leaderboard capability is partial in the catalog. Legacy activity and earnings ranking views are present and the proposed CRM reporting RPC is absent. Credit R22's LOCAL refresh fix `{"reportCalls":1,"status":"Enter a competition name."}` and tie `2,2,1 → 1,1,3`. CRM Engineering owns candidate RPC and signed-in Today, This week, This month, Custom range, named competition date/metric and tie/refresh receipts using scoped synthetic records. Justyn's 15% / 20% / 25% figures and his stated 10% sales cap remain unreconciled for his consult with David. This round made zero rate or payout changes. |
| (e) Founder and staff naming | **CARRIED, diagnosed-and-owned.** Credit prior LOCAL People filter/list/profile and CSV conversions `affiliate_office → Health Advocate Office`, `affiliate → Health Advocate`, Referrals headings and empty-state copy, and #195/#199 Office wrapper/nav/denial/Share Center wording. New LOCAL source reference check at #163 `d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557`: `git grep -n -F 'hhl-adapter.mjs' <pin> -- portal netlify scripts` returned only `scripts/build-office-preview.cjs:22` in its package inventory. The detached demo module still contains the literal `another affiliate`. The picked Portal entry imports `connected.mjs`, which exports the live module. Office Release owns confirming the actual hosted entry graph and correcting the copy if reachable there. CRM Engineering and Office Release own the hosted People, Referrals, Share Center, wrapper and CSV sweep. The preview catalog still reports legacy assignment subject/body/action `2/1/1`. Office Notifications owns the guarded #182 wording change and delivery-blocked acceptance, and Founder Restoration owns the recovered Founder rendered inventory. |

No changed close or test-only proof is claimed for these items. Managed Environment Engineering owns egress with exact failing hosts `deploy-preview-212--revitalizedacademy.netlify.app` and `ferlxtisjxdvkjkgkqiy.supabase.co`. Preview Platform owns recording a CRM-specific deploy permalink, source head, isolated runtime project, Auth route, and the reviewed Office function inventory before handing the fixture pass to CRM Engineering.

## Ordered draft evidence

R24's ledger and R25-1 assign entries 3.1–3.5 in this sequence. `git ls-remote origin 'refs/heads/codex/r1[5-9]g-4-crm' refs/pull/188/head refs/pull/195/head refs/pull/199/head refs/pull/203/head refs/pull/212/head` read matching pull and branch refs. GitHub `get_commit_combined_status` and `fetch_commit_workflow_runs` returned the following checks. Before → after is R24's recorded evidence compared with the live R25 read. The ordering's new-hosted checks remain pending, so the row heads are unchanged. [R21 order][order] [R24 register][register] [R24 ledger][ledger]

| Entry | PR and exact GitHub head at both reads | GitHub checks, before → after | Work credited, finding and remaining acceptance |
| --- | --- | --- | --- |
| 3.1 | #188 `3041e9864e0c000b330168b19be45bc2a3474412` | `statuses=[]`, `Assessment regression checks completed/success` `46505537664` → same | **STILL NEEDS WORK.** Credit R22's current-main Portal and scoped shared V4/recipe composition. Preview Platform owns the isolated Portal/runtime. Today the reachable substitute has production config and absent CRM assets. CRM Engineering owns hosted tracked/Office/organic and reassignment receipts. |
| 3.2 | #195 `29ceaa7700ca5ce2438eb4177061d6004fe1088b` | `statuses=[] workflow_runs=[]` → same | **STILL NEEDS WORK.** Credit R22's #163 scoped contact and history overlay and R23's local receipt. CRM Engineering and Office Release own hosted contact/history using separate validated sessions. CRM Permissions owns the additional field-scope decision mapping. |
| 3.3 | #199 `0c40ebe38ef00da4346a11c462a6d12a362e034b` | `statuses=[] workflow_runs=[]` → same | **STILL NEEDS WORK.** Credit earlier local wrapper copy. R25 source graph tied the residual detached adapter to preview packaging only at #163. Office Release and CRM Engineering own hosted wrapper/Portal rendering and resolving confirmed reachable copy. |
| 3.4 | #203 `40c7362065d9485401ddb5299f2b447ab68e562b` | `statuses=[]`, `Assessment regression checks completed/success` `46534638832` → same | **STILL NEEDS WORK.** Credit the prior local cache and logout assertion correction. CRM Engineering owns startup, exact served asset hashes and logout receipts against the isolated CRM build. The reachable /portal/ came from #92. |
| 3.5 | #212 `9c3d03fe8f9fdd796bd09c109a0c197b568a7f49` | `netlify/revitalizedacademy/deploy-preview=success`, `Assessment regression checks completed/success` `46550556105` → same | **STILL NEEDS WORK.** Credit the R22-reviewed candidate and competition refresh fix. R25 rechecked the absent preview RPCs and marked fixtures and confirmed the exact deploy alias is still egress-gated. Preview Platform owns supported publishable configuration and isolated deployment. CRM Engineering owns signed-in attribution and leaderboard receipts; CRM Permissions owns any additional field disposition. |

## Relationships and draft decision

- **STACKS-UNVERIFIED** for the reviewed People, Referrals, leaderboard, CSV, startup and cache lineage #188 → #195 → #199 → #203 → #212 and R22-4 at `2bc9603e71b86dc061dd624ad1252a369d67d2e9`. #177 and #182 are the earlier attribution and assignment-copy baseline. R23-4 and R24-4 provide the carried evidence. Isolated hosted acceptance remains the risk.
- **STACKS-UNVERIFIED** for the #195/#199 own-contact and Office wrapper overlays at #163. Field and hosted role acceptance remain open.
- **INDEPENDENT** for direct GitHub and Netlify identity reads, public static route checks, preview database catalog and aggregates, and the V4 and meal-type source selections. The stock #92 preview and the failed scheduling #160 deployment received zero changes.
- Draft PR **NONE**. The standing #212 cumulative candidate already represents the source under review. R25 adds a record on `codex/r25g-4-crm` and leaves the five inherited candidate refs undisturbed.

[r20]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/217
[r22]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/2bc9603e71b86dc061dd624ad1252a369d67d2e9/docs/RVA_ROUND22_R22-4_CRM.md
[r23]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/99fdb2c4e3aabcfcbc34a0b8c7b8b989ff46f7e6/docs/RVA_ROUND23_R23-4_CRM.md
[r24]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/e71e3c1ee1dbfb3efaaa328ba3d94a0a77d4aaa7/docs/RVA_ROUND24_R24-4_CRM.md
[order]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/224
[register]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/231
[ledger]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/232
[pr92]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/92
[pr160]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[pr212]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/212
