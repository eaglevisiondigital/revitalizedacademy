# Round 22 General CRM handoff

**CARRIED.** The cumulative CRM candidate is pinned and the competition refresh defect is fixed and verified locally. Hosted preview acceptance remains open for all five CRM items. The requests below came from Justyn's November 30 call and Basecamp input. This branch adds a browser state fix and its regression test. Permission, migration, fixture, notification, commission and production writes performed by R22-4 total zero.

## Evidence surfaces and starting record

Hosted preview is required for acceptance of each CRM item, including fictional fixture provisioning, the signed-in Portal and Office journeys, and the delivery-blocked notification check. Local Git and DOM checks support source and runtime review. [Round 21 ordering and evidence][ordering]

The Round 21 ordering records all five items as carried. The live `codex/r21g-4-crm` ref was `79debed92925b920f9052d9c522a796bbf929223`, the same as the live main ref. That reconciles the published branch pointer with the finish summary, which lists no distinct CRM work commit or PR. The inherited commercial and CRM build work is in #212, and #217 carries the historical R20-4 record. R21 recorded `fixture_auth_users=0 fixture_referral_profiles=0`, `candidate_origin_function=false attribution_rpc=false activity_rpc=false`, and both old assignment text matches present. That aggregate historical catalog read left fictional fixture provenance and signed-in behavior open. [Round 21 ordering][ordering] [R20-4 CRM record][r20]

The opening hosted probe used `curl --head --silent --show-error --max-time 15 --output /dev/null --write-out 'CONNECT=%{http_connect} HTTP=%{http_code} %{url_effective}\n' "$target"` against the two inherited destinations:

```text
CONNECT=403 HTTP=000 https://deploy-preview-212--revitalizedacademy.netlify.app/portal/
CONNECT=403 HTTP=000 https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health
curl: (56) CONNECT tunnel failed, response 403
```

This confirms that the preview routes from this environment still hit the allowlist gap. Managed Environment Engineering owns effective preview egress. Preview Platform owns confirming the exact isolated Portal release binds to the designated preview project. CRM Engineering owns provisioning fictional acceptance data after the binding can be verified, reusing a tracked lead, an Office lead, an organic lead, lead and client profiles, and two fictional advocates with distinct recent counts and a custom-range tie. The matrix requires recorded intake and reassignment receipts and retirement of the created fixtures and sessions. The records gap is carried. [R20-4 CRM record][r20]

## Shared Portal baseline

`git merge-base refs/r22/212 origin/main` returned `79debed92925b920f9052d9c522a796bbf929223`. The verified source sequence is #177 → #182 → #188 → #195 → #199 → #203 → #212. Each step adds its own scoped delta. #212 already derives from the live main head and is the standalone CRM candidate. Whole-branch comparisons with each of #185, #191 and #198 found 40 conflicts using `git merge-tree --write-tree --name-only --no-messages`, including `portal/index.html`, `portal/portal.js`, `portal/portal-agreements.js`, `portal/portal-permissions.js`, `portal/portal-programs.js` and `portal/portal-recipe-builder.js`. These V4 drafts derive from an older common base. [Round 21 ordering][ordering]

R22-5 selected six V4 config, source and test paths from #214. R22-7 selected the current-main recipe form and its constraint migration from #211. A temporary index accepted both exact diffs over the CRM candidate tree `568f76b4ad3433559babeee2459c47558582ff9e`, yielding local review tree `a856ee1633b7a4410218f3a5f8124ddf68e4e452`. `git diff --check` exited 0 and the targeted `git diff --exit-code` for `portal/index.html`, `portal/portal.js` and `portal/portal-advocate-leads.js` exited 0 between those two trees. The combined tree and #211 report the same `portal/portal-programs.js` blob `6ff9b14c30df869841e21e02c102373fe5cf6219`. The selected CRM, V4 and recipe source paths can coexist on the pinned current Portal. The combined tree is local integration evidence and the CRM branch carries the CRM candidate only. Serving integration and hosted acceptance remain owned by CRM Engineering and Founder Roadmap Engineering. [V4 draft][v4] [Recipe draft][recipe]

## Handoff items

| Item | Closing disposition and evidence |
| --- | --- |
| (a) Attribution in People | **CARRIED, diagnosed-and-owned.** Local candidate output was `[["Unassigned","Synthetic Advocate A"],["Unassigned","Unassigned"]]` before reassignment and `[["Other Staff","Synthetic Advocate A"]]` after. The preview SQL plan derives the earliest original advocate from the tracked conversion/touch chain or the Office create receipt and joins the result into both People and reporting independently of current staff assignment. CRM Engineering owns the missing hosted tracked, Office, organic and reassigned results in both list and record. |
| (b) Contact layout | **CARRIED, diagnosed-and-owned.** Local lead and client render receipts each begin `["contact-details-section","contact-notes-section"]`. The fixture verifies lead and client location, and access to the existing client-operation sections. CRM Engineering owns confirming both hosted profiles and their secondary controls. |
| (c) Advocate lead views and history | **CARRIED, diagnosed-and-owned.** Local Referrals output produced distinct recent counts and selected the same People profile and notes. The combined #195 and #199 overlays applied to detached #163 `d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557`. The owned-contact fixture emitted sections `["Synthetic Lead","Follow-up history","Edit contact"]`, source `Health Advocate Office`, history `["Latest follow-up","Earlier follow-up"]`. It used the existing approved own-contact response and two pages of mocked follow-up history. The verified field set in that response includes name, email, phone, lifecycle, follow-up stage and time, source and timestamps. CRM Engineering and CRM Permissions own hosted own-lead and staff receipts. CRM Permissions owns mapping the exact additional fields requested under Justyn's full-contact proposal for David's decision. Existing permission scope remains in effect. |
| (d) Leaderboard | **CARRIED, diagnosed-and-owned.** R21 catalog state was **partial** with legacy activity and earnings and the candidate activity RPC absent. Local candidate scores `2, 2, 1` ranked `1, 1, 3`. The candidate offers Today, This week, This month, and Custom range. The named test competition selects dates and tracked-link activity. A permissions refresh could restart the initial report and clear an invalid competition message. R22 reserves the first authorized request before handling validation or awaiting data, keeps the existing reset and retry paths, and advances the leaderboard asset cache key to `3`. CRM Engineering owns hosting the candidate and proving activity RPCs, ranges, ties, competition and normal reset behavior. Justyn's conflicting payout proposal remains held for his consult with David. |
| (e) Founder and staff copy | **CARRIED, diagnosed-and-owned.** The local People CSV emitted `Health Advocate Office` and `Health Advocate` and reimported the stored schema keys. The Referrals and People source uses Health Advocate terminology. The recovered Office overlay locally changed the unavailable heading, workspace link and landmark from `Affiliate Office` wording to `Health Advocate Office`. CRM Engineering owns signed-in render receipts for People, Referrals, Share Center and CSV. Office Release owns the isolated wrapper render. Office Notifications owns a delivery-blocked acceptance of the #182 assignment-notice copy plan. Founder Restoration owns missing recovered Founder inventory and its hosted recheck. |

## Register execution evidence

Each original draft was read from its live GitHub ref. All five remain **STILL NEEDS WORK** for their hosted gates. The candidate stands together on `codex/r22g-4-crm` because #224 permits a cumulative review and directs the sequence by dependency. The earlier branches stay at their existing GitHub heads. [Round 21 ordering entries 3.1–3.5][ordering]

| Seq. and draft | Original head and check record | Work and remaining owner |
| --- | --- | --- |
| 3.1 #188 | `3041e9864e0c000b330168b19be45bc2a3474412`, `assessment=success`, `Assessment regression checks=success` in #224 | Isolated current-main ancestry and proved narrowed V4 and recipe source compatibility in the local tree. R15 local focused checks recorded `13/0/0`; its wider suite recorded `17/1/0` due to the cache assertion. R22 candidate wider result `20/0/0`. Preview Platform and Managed Environment Engineering own binding and egress. CRM Engineering owns hosted tracked and organic People evidence. |
| 3.2 #195 | `29ceaa7700ca5ce2438eb4177061d6004fe1088b`, `statuses=[] check_runs=[] workflow_runs=[]` in #224 | Preserved owned contact and paginated history with the current-main CRM base and applied the Office overlay alongside #199 on exact #163. The combined local suite reported `9/0/0`. CRM Engineering and CRM Permissions own hosted own-lead and history receipts and mapping any additional-field proposal. |
| 3.3 #199 | `0c40ebe38ef00da4346a11c462a6d12a362e034b`, `statuses=[] check_runs=[] workflow_runs=[]` in #224 | Reviewed composed #195 and #199 overlays together on pinned #163. Local before/after DOM caught the heading, workspace link and landmark terminology. Combined local Office receipts `9/0/0`. Office Release and CRM Engineering own the hosted wrapper and Portal render. |
| 3.4 #203 | `40c7362065d9485401ddb5299f2b447ab68e562b`, `assessment=success`, `Assessment regression checks=success` in #224 | Isolated the incremental test delta. It aligns the previously failing guard with `portal.js?v=nda-onboarding-20261015-crm` and `portal-staff-onboarding.js?v=146`, preserving the four runtime guards. `cache versions publish the guarded core and all five repaired modules` and the runtime checks passed locally in `20/0/0`. CRM Engineering owns the exact hosted startup, cache and logout receipts. |
| 3.5 #212 | `9c3d03fe8f9fdd796bd09c109a0c197b568a7f49`, deploy preview, redirect rules, header rules, assessment and assessment regressions success, pages changed neutral in #224 | Reviewed the seven incremental CRM commits versus main and checked disjoint current Portal integration across lanes. Reproduced the competition refresh defect on the pinned source and fixed it on this candidate. Wider local baseline `19/0/0`, new focused regression before fix `0/1/0`, final wider run `20/0/0`. CRM Engineering owns signed-in acceptance, RPC, fixtures and leaderboard proof. CRM Permissions owns the exact scope mapping for any further permissions decision. |

### Local verification commands

- `node --test --test-name-pattern 'preserves competition validation through a permissions refresh' tests/staff-advocate-crm.cjs` before the fix. `tests 1`, `pass 0`, `fail 1`, `skipped 0`. Actual `{ reportCalls: 2, status: '2026-11-01 to 2026-11-30 · Central time' }` replaced the validation feedback during the refresh.
- `node --test tests/staff-advocate-crm.cjs tests/staff-session-runtime.cjs tests/post-logout-module-guards.cjs` on the candidate. `tests 20`, `pass 20`, `fail 0`, `skipped 0`. New receipt `Referrals permissions refresh: {"reportCalls":1,"status":"Enter a competition name."}`.
- `git apply --check` for both existing Office overlay patches together on the detached #163 head exited 0. The resulting local `node --test tests/advocate-own-contact-readout.cjs tests/affiliate-office-client.test.mjs` reported `tests 9`, `pass 9`, `fail 0`, `skipped 0`.

## Relationships

- People, Referrals, leaderboard, CSV, Portal cache and startup are **STACKS-UNVERIFIED** on #188 → #195 → #199 → #203 → #212, with #177 and #182 as inherited prerequisites. The local fixture and integration checks leave hosted risk open.
- Office contact, follow-up and wrapper evidence **STACKS-UNVERIFIED** on #195, #199 and the separately recovered #163 candidate. The reviewed overlays stayed in an isolated local checkout for shared release review.
- The narrowed V4 and recipe selections are **INDEPENDENT** of CRM. The original stale V4 branches remain held and the verified current-main review composes the narrowed V4 and recipe surfaces.
- #217 and the R21 evidence are historical inputs. The new browser change is **INDEPENDENT** of their runtime because they add no CRM implementation. The DO NOT SHIP hold applies throughout.

[ordering]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/224
[r20]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/217
[v4]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/214
[recipe]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/211
