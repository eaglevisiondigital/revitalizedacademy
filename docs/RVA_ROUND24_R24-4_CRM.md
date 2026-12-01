# Round 24 Health Advocate CRM handoff

**CARRIED.** All five CRM items still require signed-in hosted preview acceptance. Both opening probes stopped at the managed proxy. Read-only catalog and aggregate queries reached the designated preview database. The live GitHub record retained the five inherited draft heads and their prior check results. The checked-in build for #212 invokes the production builder, so its successful deploy-preview status leaves the isolated CRM build and runtime binding unverified. R24-4 performed zero database, fixture, grant, notification, deployment or production writes. [Round 24 register][r24-register] [Round 23 CRM record][r23] [Round 23 execution ledger][r23-ledger]

## Prior results and required surfaces

The CRM requests are Justyn's direction from the November 30 call and his Basecamp response. The original November 29 **Staff Referrals Breakdown and Leaderboard State** assignment remains a named record gap held by the original task owner. R23-4 recorded exact-title and keyword searches returning `total_count=0`. R20-4's record supplies the available continuity. [Round 20 CRM record][r20] [Round 23 CRM record][r23]

- **HOSTED PREVIEW, signed in:** People Source-filtered list and profile for attribution and layout, staff Referrals and two separate Health Advocate Office sessions for own-contact and history, Referrals leaderboard, Founder and staff wording, CSV export and a delivery-blocked notice. All acceptance fixtures must bind to preview project `ferlxtisjxdvkjkgkqiy`.
- **HOSTED PREVIEW DATABASE, read only:** catalog and aggregate counts of the application routines and marked fixture records. The management connector's access supplies database observations only.
- **LOCAL:** the R15-focused run stood at `13/0/0` and the wider run stood at `17/1/0` in pass/fail/skip order. The inherited cache assertion expected `portal.js?v=193` and `portal-staff-onboarding.js?v=145`. R18 aligned it to `nda-onboarding-20261015-crm` and `146`. R20 carried R19's `19/0/0` browser suite and `4/0/0` disposable database fixture. R21 recorded absent CRM routines, zero marked fixtures and no new implementation. R22 diagnosed the competition refresh race and fixed it, moving its focused local case from `0/1/0` to `20/0/0` in the broader CRM suite. R23 re-observed the suite for attribution, contact order, staff reporting, ranking, packaging, session and cache/logout guards at `20/0/0`. The R23 own-contact and wrapper composition on exact #163 `d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557` carried `9/0/0` for the contact and client overlay. R24 credits these local results without repeating them. [Round 21 ordering][ordering] [Round 22 CRM record][r22] [Round 23 CRM record][r23]

## Opening probes and deployment binding

**HOSTED PREVIEW.** Opening probe, run once per target: `curl --head --silent --show-error --max-time 15 --output /dev/null --write-out 'CONNECT=%{http_connect} HTTP=%{http_code} %{url_effective}\n' "$target"`.

```text
curl: (56) CONNECT tunnel failed, response 403
CONNECT=403 HTTP=000 https://deploy-preview-212--revitalizedacademy.netlify.app/portal/
curl_exit=56
curl: (56) CONNECT tunnel failed, response 403
CONNECT=403 HTTP=000 https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health
curl_exit=56
```

The observations match the R23 opening probes. The allowlist gap is the managed egress gate. Managed Environment Engineering owns restoring and verifying egress to the eventual isolated preview Portal and its Auth origin. [Round 23 CRM record][r23]

**GITHUB and LOCAL source review.** GitHub `get_commit_combined_status` for #212 at `9c3d03fe8f9fdd796bd09c109a0c197b568a7f49` returned `netlify/revitalizedacademy/deploy-preview=success` with target `https://deploy-preview-212--revitalizedacademy.netlify.app`. The exact tree's `git show 9c3d03f:netlify.toml` showed:

```toml
[build]
  command = "node scripts/prepare-repdb.cjs && node scripts/build-production-vitality.cjs"
  publish = "production-dist"
```

No preview-context override appears in that file. `git grep -n 'build-crm-preview\|RVA_CRM_PREVIEW_PUBLISHABLE_KEY' 9c3d03f -- ':!docs'` returned the dedicated builder and its local test only. `git show 9c3d03f:scripts/build-production-vitality.cjs` showed it reads `config/production.json` and requires the production environment, project and origin. `git diff --name-status 9c3d03f..99fdb2c` returned two evidence docs and modifications to `portal/index.html`, `portal/portal-advocate-leads.js` and `tests/staff-advocate-crm.cjs` from the prior rounds. Site-level overrides and the actual deployed runtime binding remain unverified. Preview Platform owns provisioning and verifying an isolated build from the R22-reviewed candidate, with the selected Office package and the supported preview-only publishable configuration. It owns recording the exact deploy identity, source head, runtime project, supported Auth, and Office function inventory before CRM Engineering signs in or writes fictional fixtures. [#212 cumulative source][draft212] [Round 22 CRM record][r22]

## Preview records and catalog

**HOSTED PREVIEW DATABASE, read only.** `supabase.execute_sql` targeted only `ferlxtisjxdvkjkgkqiy`. It looked up the three candidate signatures using `to_regprocedure`, legacy ranking views through `pg_views`, and source/attribution fields through `information_schema.columns`. It counted only marker matches and aggregate row types. A separate `regexp_count` check compared the three legacy assignment-copy fragments in the routine definition. No record contents, account credentials or personally identifying fields were collected.

```text
public.staff_advocate_attribution(uuid[])=absent
public.staff_advocate_lead_page(date,date,timestamptz,uuid)=absent
private.advocate_lead_origins(uuid[])=absent
legacy_rankings=[private.affiliate_activity_rankings,private.affiliate_earnings_rankings]
admin_people_directory source/attribution columns=[first_source,last_source]
admin_contact_overview source/attribution columns=[first_source,last_source]
fixture_example_test_auth_users=0 fixture_synthetic_label_profiles=0
aggregate_memberships=9 aggregate_crm_contacts=16 aggregate_assigned_conversions=2
aggregate_office_intakes=1 aggregate_touches=6 aggregate_office_notes=2
old_assignment_subject_count=2 old_assignment_body_count=1 old_assignment_action_count=1
```

The two projections above count columns matching either `%source%` or `%attribut%`. R23's published summary listed `first_source`. This round counted both source columns on each named projection. Neither projection above includes an original-advocate field. The existing rows lack established fictional provenance. No hosted fixture was created. CRM Engineering owns provisioning and retiring a separate fictional staff account, two fictional Health Advocate accounts minimum, tracked and Office test leads, an organic control, a client, a reassignment and ranking inputs once Preview Platform confirms the candidate and both hosted routes work. [Round 23 CRM record][r23]

## Five hosted acceptance items

| Item | Status, evidence surface and closing action |
| --- | --- |
| (a) Original advocate attribution in People | **CARRIED, diagnosed-and-owned.** The **HOSTED PREVIEW DATABASE** lacks the candidate attribution routine, and the signed-in **HOSTED PREVIEW** routes remain gated. The selected candidate's source of truth is the original assigned conversion joined to the accepted touch and pinned form, or the Office contact-create receipt. R22's **LOCAL** fixture showed original attribution surviving reassignment and an organic lead showing unassigned. CRM Engineering owns capturing the scoped pre-fix lead state and then the tracked, Office, organic and reassigned cases in both the preview Source-filtered list and profile. |
| (b) Contact profile order | **CARRIED, diagnosed-and-owned.** The signed-in **HOSTED PREVIEW** route is blocked. R22's **LOCAL** lead and client both began with `["contact-details-section","contact-notes-section"]`, retaining coaching access, enrollment, payment request, agreements and files below. CRM Engineering owns proving readable contact details and area first, notes next and the existing lower sections reachable on both hosted records. |
| (c) Per-advocate lead views and follow-up | **CARRIED, diagnosed-and-owned.** The **HOSTED PREVIEW DATABASE** lacks the report RPC. The **LOCAL** selected staff candidate pairs staff CRM and Referrals permissions with existing per-contact access. The own-contact overlay renders name, email, phone, lifecycle, follow-up stage and timing, source, created and updated timestamps, and paginated Office notes for the authorized record. CRM Engineering owns signed-in counts for today, yesterday and the period, newest first, staff profile reuse, own-contact and own-history evidence for two isolated advocates, and the cross-advocate separation result. CRM Permissions owns mapping additional assigned-lead fields and follow-up scope so David can confirm or reverse Justyn's request. The staff profile adds area, staff assignment and CRM notes, tasks, tags, activity and journey records. Client operations, payments, agreements and files have additional controls. The record does not establish those categories as part of Justyn's request or establish cross-advocate disclosure. R24-4 made zero permission changes. |
| (d) Lead activity leaderboard | **CARRIED, diagnosed-and-owned.** The **HOSTED PREVIEW DATABASE** is **partial**, with the two legacy ranking views present and the candidate activity routine absent. R22's **LOCAL** fix preserved `{"reportCalls":1,"status":"Enter a competition name."}`. Carried local scores `2,2,1` ranked `1,1,3`. CRM Engineering owns the preview RPC and signed-in Today, This week, This month, Custom range, named competition with start/end/metric, tie and refresh receipts. Justyn's proposed 15% / 20% / 25% tiers conflict with his stated 10% sales commission cap. Payout terms remain held for his consult with David. No payout or rate work ran. |
| (e) Founder and staff naming | **CARRIED, diagnosed-and-owned.** Carried **LOCAL** People and CSV source keys `affiliate_office` and `affiliate` display `Health Advocate Office` and `Health Advocate`. Referrals uses Health Advocate headings and empty-state copy. #195/#199 changed Office navigation, dashboard, links, workspace, denial copy and accessibility labels from `Affiliate`/ `Affiliate Office` wording to `Health Advocate`/ `Health Advocate Office`. On exact #163, `git grep -niE 'another affiliate|hhl-adapter' d4598c5e -- portal netlify config` found the legacy phrase in the detached adapter and the adapter listed in the locked deploy inventory. Office Release owns the runtime reachability check and correction if surfaced. CRM Engineering and Office Release own signed-in People, Referrals, Share Center, wrapper and CSV renders. The **HOSTED PREVIEW DATABASE** still has both old assignment subject occurrences and both old body/action fragments. Office Notifications owns the #182 copy plan and delivery-blocked acceptance. Founder Restoration owns the missing recovered Founder render inventory and naming pass. |

## Ordered register receipts

The live command `git ls-remote origin refs/heads/codex/r{15,16,17,18,19}g-4-crm refs/pull/{188,195,199,203,212}/head` read both matching refs for every draft. GitHub `get_commit_combined_status` and `fetch_commit_workflow_runs` returned the same check outcomes as the R23 ledger. No draft's named hosted acceptance test could run, so there are zero new acceptance passes. Existing branches retain their exact start and end heads. [Round 24 register, entries 3.1–3.5][r24-register] [Round 21 ordering, entries 3.1–3.5][ordering] [Round 23 ledger, entries 3.1–3.5][r23-ledger]

| Entry | Draft and GitHub head, start and end | GitHub checks, R23 → R24 | Disposition and owner |
| --- | --- | --- | --- |
| 3.1 | #188 `3041e9864e0c000b330168b19be45bc2a3474412` | `statuses=[]`, Assessment regression checks `completed/success` (46505537664) | **STILL NEEDS WORK.** Credit R22's current-main Portal selection and narrowed V4/recipe composition. R24 identified the distinction between the default build and the isolated builder. Preview Platform and Managed Environment Engineering own verified binding and egress. CRM Engineering owns the hosted tracked, Office and organic People receipts. |
| 3.2 | #195 `29ceaa7700ca5ce2438eb4177061d6004fe1088b` | `statuses=[] workflow_runs=[]` | **STILL NEEDS WORK.** Credit R22's scope-reviewed own-contact/history overlay and R23's exact #163 local check. R24 confirms the current #163 pin and records the field boundary. CRM Engineering, Office Release and CRM Permissions own the hosted dual-session contact/history and disposition of any requested additional fields. |
| 3.3 | #199 `0c40ebe38ef00da4346a11c462a6d12a362e034b` | `statuses=[] workflow_runs=[]` | **STILL NEEDS WORK.** Credit the local wrapper source composition. R24 locates the residual detached adapter copy and its package inventory. Office Release and CRM Engineering own the hosted wrapper render, shared Portal render and adapter reachability. |
| 3.4 | #203 `40c7362065d9485401ddb5299f2b447ab68e562b` | `statuses=[]`, Assessment regression checks `completed/success` (46534638832) | **STILL NEEDS WORK.** Credit the incremental cache and logout assertion correction and R23 local suite. CRM Engineering owns hosted startup, serving the exact asset hashes and logout receipts on the isolated build. |
| 3.5 | #212 `9c3d03fe8f9fdd796bd09c109a0c197b568a7f49` | `netlify/revitalizedacademy/deploy-preview=success`, Assessment regression checks `completed/success` (46550556105) | **STILL NEEDS WORK.** Credit R22's cumulative selection and refresh fix. R24 confirms the GitHub status URL, repository build selection, missing preview RPCs and missing marked fixtures. Preview Platform owns an isolated hosted build. CRM Engineering owns its signed-in attribution and leaderboard checks, and CRM Permissions owns the scope confirmation. |

## Next hosted pass

1. Managed Environment Engineering verifies the isolated Portal and Auth routes. Preview Platform records the exact deploy identity and both Portal and Office source pins, verifies the runtime project on the served output and confirms the preview function set. CRM Engineering and Office Release review the shared Portal scope together.
2. CRM Engineering verifies fixture provenance, then uses fictional identities on the designated preview only. Capture one test staff context and separately signed-in Health Advocate contexts. Use distinct daily totals, a period tie, tracked and Office origin cases, an organic control, a client and a reassignment. Record only synthetic aliases, counts and response or rendering summaries. Verify current pre-change role boundaries and the relevant candidate routines before testing each corresponding behavior.
3. Capture the five hosted receipts in the order above. Office Notifications verifies the proposed terminology only in a delivery-blocked environment. CRM Engineering retires the fictional records and sessions and records the fixture cleanup. CRM Permissions submits the exact proposed fields and history scope to David with Justyn's input labeled.

## Relationships and draft decision

- People, Referrals, leaderboard, CSV, Portal cache and startup are **STACKS-UNVERIFIED** on #188 → #195 → #199 → #203 → #212 and R22-4 at `2bc9603e71b86dc061dd624ad1252a369d67d2e9`, using #177 and #182 as the earlier CRM baseline. R23-4 supplied the evidence starting state. The selected source still lacks isolated hosted acceptance.
- Office own-contact and wrapper copy are **STACKS-UNVERIFIED** on the #195/#199 overlays applied to exact #163. Hosted role and render acceptance remains open.
- Assignment-copy catalog inspection and gate probing are **INDEPENDENT** of all R15–R23 draft code. The earlier #182 copy plan remains the outstanding validation input.
- V4 and recipe selections are **INDEPENDENT** of this CRM evidence change. R22's narrow source composition stands as local evidence.
- New draft PR **NONE**. #212 stands as the cumulative review draft. This handoff adds evidence only, leaving the inherited draft refs, source, grants and deploys at their starting states.

[r24-register]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/d3d9177d0a298ebd7640bf1f7a3f5aac181124de/docs/operations/r24g-1-reconciliation.md
[r23]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/99fdb2c4e3aabcfcbc34a0b8c7b8b989ff46f7e6/docs/RVA_ROUND23_R23-4_CRM.md
[r23-ledger]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/229
[r22]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/2bc9603e71b86dc061dd624ad1252a369d67d2e9/docs/RVA_ROUND22_R22-4_CRM.md
[r20]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/217
[ordering]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/224
[draft212]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/212
