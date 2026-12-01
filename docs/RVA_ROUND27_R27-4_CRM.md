# Round 27 | R27-4 Health Advocate CRM and Office

GATE OPEN: the current enforced `allowed_hosts` readback includes `revitalizedacademy.com`, and the production probe returned `CONNECT 200` and `HTTP 200` at 02:17:39 CST on 2026-12-01.

The [R27-1 gate record][gate] was read from the GitHub-verified head `a5d6adb249d600375cfe3d62722700b1c7a73d28`. R27-4 entered production proof mode. **NOT PROVEN.** The CRM check reconciliation is `5 required = 0 run + 5 blocked`, with `0 run = 0 passed + 0 failed`. The dependent signed-in Health Advocate Office check is separately `1 required = 0 run + 1 blocked`, with `0 run = 0 passed + 0 failed`. There were zero signed-in receipts.

## Production access evidence

R27-4 made unsigned GETs, without cookies, authentication, redirects, or client data. Times are CST on 2026-12-01.

| Surface | Time | Exact path | Quoted observation |
| --- | --- | --- | --- |
| Production | 02:20:10 | `/portal/` | `CONNECT 200 HTTP 200`, curl exit 0 |
| Production | 02:20:35 | `/portal/?workspace=affiliate` | `CONNECT 200 HTTP 200`, curl exit 0 |
| Production | 02:20:35 | `/api/affiliate-office/session` | `CONNECT 200 HTTP 401`, curl exit 0 |
| Production | 02:21:08 | `/runtime-config.js` | `production_project_host_present=true`, `preview_project_host_present=false` |
| Production | 02:21:21 | Portal script named by the live `/portal/` HTML | `browser_client_reads_runtime_url=true`, `browser_auth_password_flow_present=true` |

The unsigned 401 is the access boundary for this request. The two public assets identify the ordinary production password path and its runtime destination. No key or token value was captured in evidence. The executing Cloud environment's current enforced policy had `secrets=[]`, `outbound_identities=[]`, and one ready runtime variable name, `RVA_R12_PREVIEW_PUBLISHABLE_KEY`. Its `effective_allowed_hosts` includes the production application origin and omits the production Auth hostname configured by the production runtime (`voalfpxiyznnqfcqcymd.supabase.co`). The task attachment and shared handoff inputs supplied no authorized grant-holding session or ordinary test account, and no approved fictional production record references. CRM Engineering owns providing the approved session and fixture path. Managed Environment Engineering owns confirming access for the executing computer's ordinary production Auth route. The production database and Auth endpoints received zero direct requests from this handoff.

## Production check sheet and observed results

For each check, record the production URL or route, Central time, authorized account role, quoted expected and observed result, and a redacted receipt identifier. Use the ordinary Portal and Health Advocate Office interfaces on approved fictional records only. The five checks follow the [Round 26 call record][r26]. The candidate references below document the expected behavior and leave its production deployment and behavior unproven.

| Check | Steps and expected result | Round 27 production observation |
| --- | --- | --- |
| 1. Original Health Advocate attribution in People | As authorized staff, open the Source-filtered People list and the corresponding fictional contact profiles. Check a tracked referral, an Office-created lead, an organic lead, and a record with an approved reassignment history. Compare before and after attribution evidence for the reassigned record. The original Health Advocate remains on both list and profile after reassignment, the tracked and Office sources are distinguishable, and the organic record remains unattributed. | `BLOCKED before signed-in People`. The unsigned shell returned `HTTP 200`, with no task-authorized staff session or approved attribution fixtures. |
| 2. Contact details and notes | Open one authorized fictional lead and one client profile. Both place Contact details and Notes first, including area, and keep the applicable coaching access, enrollment, payment request, agreements, and secure files sections reachable through their normal controls. | `BLOCKED before signed-in People profiles`. No task-authorized staff session or approved lead and client fixtures. |
| 3. Per-advocate breakdown and follow-up | In signed-in staff Referrals, select the approved date range and compare two fictional Health Advocates. Verify dated counts and newest-first order, then open a linked contact and its notes. Use the two authorized Office roles to verify approved own-contact fields and follow-up history in the dependent Office check below. | `BLOCKED before signed-in Referrals or Office`. No authorized role sessions or fictional case references. The unsigned Office session returned `HTTP 401`. |
| 4. Lead activity leaderboard | In signed-in Referrals, verify Today, This week, This month, and Custom range against known fictional activity. Verify competition name, dates, and tracked-link metric, including validation through an ordinary permission refresh and rank `1,1,3` for a fixture with totals `2,2,1`. | `BLOCKED before signed-in leaderboard`. No task-authorized staff session or approved known-count activity fixture. |
| 5. Founder and staff naming | Sweep People, Referrals, Founder, Health Advocate Office, Share Center, and an authorized fictional-only CSV export. Verify user-visible Health Advocate terminology. The assignment wording check requires an approved delivery-blocked render or a sanitized delivery-blocked receipt generated this round, with no recipient contacted. | `BLOCKED before signed-in surface and export sweep`. No authorized Founder, staff or Office session, approved export fixture, or current delivery-blocked notice receipt. |
| Dependent Office behavior | In ordinary separate authorized sessions for two Health Advocates, verify the workspace opens for each signed-in subject and their approved fictional contact and follow-up history appear in permitted scope. Verify the other fictional subject's rows and notes are absent from that session through the ordinary interface. Quote the role-bound session, dashboard, own-row history, and cross-role absence observations. | `BLOCKED before signed-in Office`. The unsigned portal returned `HTTP 200` and the unsigned session endpoint returned `HTTP 401`. No authorized Office sessions or fictional scope fixtures were available. |

If a signed-in step later runs, record a quoted production observation for each completed assertion. A reachable shell or anonymous status supplies a preflight observation. The check sheet requires subject-bound evidence for permission or visibility claims, and authorized fictional rows for any assertion involving records. The [Round 26 call record][r26] owns the inherited evidence for the five item definitions and their outstanding scopes.

## Carried preview package and routine ready states

The [Round 26 CRM handoff][r26] observed hosted deploy [6b0e1d66e46457c328a4de4f][preview212] for [#212][p212] with six unrelated functions: `exercise-library`, `food-database`, `payment-webhook`, `payment-worker`, `payments`, and `reusable-content-sync`. Its hosted inventory excluded both Office release entries below. Round 27 local Git source inspection used read-back GitHub heads for [#163][p163], [#212][p212] and [R22-4][r22].

| Missing from the recorded #212 hosted preview inventory | Pinned source | Ready state and owner |
| --- | --- | --- |
| `affiliate-friday-office` | #163 `d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557`, `netlify/functions/affiliate-friday-office.mjs`, blob `6d79c7e37d23f856bfab851fe0354a51379f1158` | Source and isolated Office builder entry present. Round 26 credited one function in the separate #163 receipt deploy. Office Release and Preview Platform still own complete pinned packaging and the hosted CRM candidate binding. |
| `affiliate-friday-referral` | Same #163 head, `netlify/functions/affiliate-friday-referral.mjs`, blob `3843f84d3108b31f7dbf4a6ff4afa562d98093bf` | Source and reviewed release inventory entry present. The isolated #163 Office builder stages the Office function. The exact two-function preview and release archive evidence remain with their referral/Office release owners. |

The prior read-only hosted preview catalog at `ferlxtisjxdvkjkgkqiy` returned `false` for each signature below. For the private helper, the candidate uses the `private` schema. All three definitions are present in the same local source blob `5131c6e77fcf7d52accf369efbdbbac89c2922e1` in #212 at `9c3d03fe8f9fdd796bd09c109a0c197b568a7f49` and R22-4 at `2bc9603e71b86dc061dd624ad1252a369d67d2e9`. The supplying [SQL plan][plan] is `supabase/preview-plans/r13g-4-advocate-lead-report.sql`. CRM Engineering and Preview Platform own review and application on the correctly isolated hosted preview. The table supplies source evidence only, with zero routine applications this round.

| Signature | Local candidate plan ready state |
| --- | --- |
| `public.staff_advocate_attribution(uuid[])` | Public attribution entry definition at line 111. Staged for candidate review. |
| `public.staff_advocate_lead_page(date,date,timestamptz,uuid)` | Public dated lead report entry definition at line 119. Staged for candidate review. |
| `private.advocate_lead_origins(uuid[])` | Private origin helper definition at line 6. Staged for candidate review. |

The source deltas preserve the carried release work for [#188][p188], [#195][p195], [#199][p199], [#203][p203], and [#212][p212]. The November 29 Staff Referrals Breakdown and Leaderboard State assignment and the Round 25 per-access outcome mapping remain record gaps with the original task holders and Engineering Coordination. The Founder Restoration inventory and a delivery-blocked assignment-copy receipt remain with Founder Restoration and Office Notifications, respectively. CRM Permissions owns any additional field and row scope mapping for David's decision. [Round 26 owner and disposition record][r26]

R27-4 made zero fixture, grant, routine, application, delivery, deploy, and configuration writes. No separate R27-4 draft PR was opened. The branch carries the proof-mode evidence and staged check sheet.

[gate]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/a5d6adb249d600375cfe3d62722700b1c7a73d28/docs/operations/r27g-1-gate-20261201.md
[r26]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/16bbd6a3abf20c0adc751463a02cd60a0ea12509/docs/RVA_ROUND26_R26-4_CRM.md
[r22]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/2bc9603e71b86dc061dd624ad1252a369d67d2e9/docs/RVA_ROUND22_R22-4_CRM.md
[plan]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/9c3d03fe8f9fdd796bd09c109a0c197b568a7f49/supabase/preview-plans/r13g-4-advocate-lead-report.sql
[preview212]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e1d66e46457c328a4de4f
[p163]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/163
[p188]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/188
[p195]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/195
[p199]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/199
[p203]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/203
[p212]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/212
