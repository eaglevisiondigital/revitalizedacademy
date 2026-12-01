# Round 23 Health Advocate CRM handoff

**CARRIED.** All five CRM items require signed-in hosted preview evidence. The portal and Auth routes stopped at the proxy. The designated preview database returned read-only catalog and aggregate inventory evidence. The working register's five CRM drafts are open and need hosted acceptance. R23-4 made zero production, deployment, migration, permission, notification and fixture changes. [R23 establishment record][establishment] [R22 working register][reg] [R22 execution ledger][ledger] [R21 ordering][ordering]

Justyn supplied items (a)–(e) on November 30. His Basecamp response asks for the full contact record and follow-up history in the context of staff assigning an existing contact to an advocate. This is Justyn's input. The original November 29 Staff Referrals Breakdown and Leaderboard State task remains a named record gap held by the task owner. Basecamp searches in the RVA project for the exact title, “Leaderboard State” and “referrals breakdown” returned `total_count=0` for each. The Round 20 record supplies the available continuity. [R20 CRM record][r20]

## Evidence surfaces and preview access

- **HOSTED PREVIEW, signed in:** People list, Source filter, lead and client records for (a) and (b); separate staff and fictional advocate sessions for (c); Referrals ranking for (d); staff, Founder, Office, Share Center, CSV and delivery-blocked copy for (e).
- **HOSTED PREVIEW DATABASE:** read-only catalog and aggregate inventory on `ferlxtisjxdvkjkgkqiy`.
- **LOCAL:** source, scoped overlays and synthetic DOM checks. These checks leave signed-in acceptance open.

Opening probe, run once per target: `curl --head --silent --show-error --max-time 15 --output /dev/null --write-out 'CONNECT=%{http_connect} HTTP=%{http_code} %{url_effective}\n' "$target"`.

```text
curl: (56) CONNECT tunnel failed, response 403
CONNECT=403 HTTP=000 https://deploy-preview-212--revitalizedacademy.netlify.app/portal/
curl_exit=56
curl: (56) CONNECT tunnel failed, response 403
CONNECT=403 HTTP=000 https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health
curl_exit=56
```

The allowlist gap still blocks the app paths in this environment. Managed Environment Engineering owns effective egress. Preview Platform owns verifying the exact isolated candidate URL and its runtime binding to the designated preview project. #212's GitHub deploy-preview status is successful at its older head and leaves this candidate's binding unverified. `supabase_get_project` returned `Project not found`. The SQL connector independently accepted the exact preview project ref. [R22 CRM report][r22]

The read-only `execute_sql` inventory used `to_regprocedure` for `public.staff_advocate_attribution(uuid[])`, `public.staff_advocate_lead_page(date,date,timestamptz,uuid)` and `private.advocate_lead_origins(uuid[])`. It also read `pg_views`, `information_schema.columns`, aggregate counts of known fixture markers and relevant row types, and two booleans for legacy wording in the assignment routine.

```text
attribution_installed=false lead_report_installed=false candidate_origin_function=false
legacy_rankings=["private.affiliate_activity_rankings","private.affiliate_earnings_rankings"]
people_attribution_columns=["first_source"]
fixture_auth_users=0 fixture_referral_profiles=0
aggregate_memberships=9 aggregate_crm_contacts=16 aggregate_assigned_conversions=2
aggregate_office_intakes=1 aggregate_touches=6 aggregate_office_notes=2
old_assignment_subject=true old_assignment_body=true
```

The same gaps are visible in the R18–R22 record. The aggregate rows lack established fictional provenance. CRM Engineering owns the isolated staff actor, two fictional advocates with distinct daily totals and a period tie, tracked and Office lead intakes, an organic lead, a client, an attributed lead reassignment and fixture and session retirement. Provisioning and all hosted journeys remain blocked until the candidate binding and supported Auth path are verified. [R20 CRM record][r20] [R22 CRM report][r22]

## CRM items

| Item | Disposition, evidence and closing action |
| --- | --- |
| (a) Original attribution | **CARRIED, diagnosed-and-owned.** Hosted catalog reports the two candidate routines absent and the pre-change People projection limited to `first_source` for attribution-related fields. Candidate reads original assigned conversion with the accepted touch and pinned form, or the Office contact-create receipt. That origin is independent of assignment. R22's **LOCAL** People fixture printed `[["Unassigned","Synthetic Advocate A"],["Unassigned","Unassigned"]]` before reassignment and `[["Other Staff","Synthetic Advocate A"]]` after. CRM Engineering owns the hosted Source-filtered before state and list and profile receipts for tracked, Office, organic and reassigned leads. |
| (b) Contact profile order | **CARRIED, diagnosed-and-owned.** R22's **LOCAL** lead and client both started `["contact-details-section","contact-notes-section"]`. Coaching access, enrollment, payment request, agreements and secure files remained reachable in the fixture. CRM Engineering owns the signed-in preview lead and client rendering of details, area, notes and lower sections. |
| (c) Advocate lead views and follow-up | **CARRIED, diagnosed-and-owned.** The hosted preview report RPC is absent. Staff candidate queries require CRM view permission and per-contact access, plus Referrals permission for the breakdown. The **LOCAL** #195/#199 candidate on exact #163 renders the existing own-contact name, email, phone, lifecycle, follow-up stage and time, source, created/updated timestamps and paginated Office notes. R22 captured `["Synthetic Lead","Follow-up history","Edit contact"]`. The staff People profile additionally shows area, staff assignment, staff CRM notes, tasks, tags, activity and journey records, with access-controlled client operations, payments, agreements and files. Justyn's input did not specify those fields or cross-advocate rows. CRM Permissions owns taking the exact field and follow-up-history expansion, if requested, to David. CRM Engineering owns the signed-in staff and two isolated advocate sessions, per-advocate totals, newest-first order, owner profile/history read and cross-advocate row and history denial. R23-4 made zero row or field access changes. |
| (d) Leaderboard | **CARRIED, diagnosed-and-owned.** Current preview is **partial** at the database catalog. It has both legacy rankings views and lacks candidate lead activity. R22 fixed the **LOCAL** refresh race at `2bc9603`, preserving `{"reportCalls":1,"status":"Enter a competition name."}`. The local candidate offers Today, This week, This month and Custom range and a session-level named competition with start, end and tracked metric. Local scores `2,2,1` ranked `1,1,3`. CRM Engineering owns preview RPCs, signed-in ranges, competition, tie and refresh receipts. Justyn's proposed 15% / 20% / 25% tiers conflict with his own stated 10% sales-commission cap and remain held for his consult with David. The handoff made zero rate or payout changes. |
| (e) Naming sweep | **CARRIED, diagnosed-and-owned.** **LOCAL** People filter, list, drawer and CSV candidate use `Health Advocate` and `Health Advocate Office`, retaining internal stored keys. Referrals source labels, heading, empty state and report are normalized in the CRM candidate. #195 and #199 already change the recovered Office dashboard, links, workspace label, denial and accessibility text. CRM Engineering and Office Release own the isolated signed-in People, Referrals, Share Center, CSV and wrapper renders. The detached #163 package still contains the phrase `another affiliate` in the fictional HHL adapter, with zero runtime imports found by `rg -n 'hhl-adapter'` beyond its package inventory. Office Release owns checking its reachability and replacing that phrase if surfaced. The **HOSTED PREVIEW DATABASE** confirmed legacy assignment subject and body copy at the old text. Office Notifications owns the #182 preview-only copy change and delivery-blocked validation. Founder Restoration owns the missing recovered Founder render inventory and naming sweep. |

## Ordered register receipts

The candidate remains on the R22-selected cumulative review of #212, with #177 then #182 as its baseline. Live GitHub pull request metadata and branch refs agreed with the register start heads below. Each draft is open and draft at the same end head. GitHub combined statuses and PR workflow readbacks are quoted in the table. Checks lacking a new result retain their previous evidence grade.

| Order | Draft and live start/end head | Current check evidence | Prior work and open acceptance |
| --- | --- | --- | --- |
| 3.1 | #188 `3041e9864e0c000b330168b19be45bc2a3474412` | `statuses=[]`; `Assessment regression checks=success` | **STILL NEEDS WORK.** R22 credited isolated current-main Portal code and the narrowed V4/recipe composition. Preview Platform and Managed Environment Engineering own binding/egress. CRM Engineering owns signed-in tracked and organic People receipts. |
| 3.2 | #195 `29ceaa7700ca5ce2438eb4177061d6004fe1088b` | `statuses=[] workflow_runs=[]` | **STILL NEEDS WORK.** R22 credited current-main CRM composition and the own-contact/history overlay. CRM Engineering and CRM Permissions own hosted contacts and history, separately authenticated actors, and exact field disposition. |
| 3.3 | #199 `0c40ebe38ef00da4346a11c462a6d12a362e034b` | `statuses=[] workflow_runs=[]` | **STILL NEEDS WORK.** R22 credited wrapper source composition and local wording evidence. Office Release and CRM Engineering own the hosted wrapper and shared Portal render. |
| 3.4 | #203 `40c7362065d9485401ddb5299f2b447ab68e562b` | `statuses=[]`; `Assessment regression checks=success` | **STILL NEEDS WORK.** R22 credited isolating the cache and post-logout delta. CRM Engineering owns hosted startup, exact asset and logout receipts. |
| 3.5 | #212 `9c3d03fe8f9fdd796bd09c109a0c197b568a7f49` | `netlify/revitalizedacademy/deploy-preview=success`; `Assessment regression checks=success` | **STILL NEEDS WORK.** R22 credited cumulative selection and the refresh fix. CRM Engineering owns the hosted RPC/fixture and signed-in leaderboard acceptance. CRM Permissions owns any additional field mapping. |

R15's focused local run recorded `13/0/0` pass/fail/skip; its broader run recorded `17/1/0`. The inherited cache guard expected `portal.js?v=193` and `portal-staff-onboarding.js?v=145`. R18 aligned it with `nda-onboarding-20261015-crm` and `146`. R20 was evidence-only and cited R19's `19/0/0` local transition coverage and `4/0/0` disposable database fixture for attribution, scope and pagination. R21 recorded the missing preview RPCs and fixture markers and reported no new CRM implementation. R22 recorded a new local failure before its fix, `0/1/0`, and a final `20/0/0`. Office overlay checks on exact #163 reported `9/0/0`. [R20 CRM record][r20] [R22 CRM report][r22]

R23 ran these commands as local re-observations on the prior candidate:

- `NODE_PATH=/workspace/revitalizedacademy/node_modules node --test tests/staff-advocate-crm.cjs tests/staff-session-runtime.cjs tests/post-logout-module-guards.cjs`: `tests 20, pass 20, fail 0, skipped 0`. The fictional build bound one client to `ferlxtisjxdvkjkgkqiy` and reported zero invalid bindings.
- `git apply --check` for the existing #195 and #199 overlays on live #163 `d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557`: exit `0`. After applying them only in an isolated checkout, `NODE_PATH=/workspace/revitalizedacademy/node_modules node --test tests/advocate-own-contact-readout.cjs tests/affiliate-office-client.test.mjs`: `tests 9, pass 9, fail 0, skipped 0`.

## Relationships

- People, Referrals, leaderboard, CSV, Portal cache and startup are **STACKS-UNVERIFIED** on #188 → #195 → #199 → #203 → #212 and R22-4 at `2bc9603`. The isolated source selection and the R22 refresh fix remain candidate work.
- Office own-contact and wrapper source are **STACKS-UNVERIFIED** on the #195/#199 overlays applied to exact #163 in the local review checkout. Hosted role and render evidence remains open.
- Assignment-copy catalog inspection is **INDEPENDENT** of the candidate patches. #182's existing preview plan is the outstanding validation input.
- V4 and recipe source selections are **INDEPENDENT** of R23-4. Portal crossover with the wholesale older #185/#191/#198 drafts stays unresolved. The narrower source composition was already reviewed locally in R22.
- New draft PR: **NONE**. #212 is the standing cumulative review. This handoff adds a scoped evidence record and does not claim a hosted acceptance or a replacement code candidate.

[establishment]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/b2425aaea79f1f2d3cde0dee15f5c813d1775c00/docs/operations/r23g-1-reconciliation-20261130.md
[reg]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/225
[ledger]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/226
[ordering]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/224
[r20]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/217
[r22]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/2bc9603e71b86dc061dd624ad1252a369d67d2e9/docs/RVA_ROUND22_R22-4_CRM.md
