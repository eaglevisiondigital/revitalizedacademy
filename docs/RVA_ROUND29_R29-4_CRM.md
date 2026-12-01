# Round 29 | R29-4 Health Advocate CRM and Office

> Round 28 closed 5 CRM checks and 1 dependent Office check blocked, with 0 run and 0 signed-in receipts. The sealed record says, "At 02:56:55 CST the unsigned Office session returned CONNECT 200 / HTTP 401, request 01M8RD4G13TW1GFXR3WJD5R30X. CRM Engineering owns permitted grant-holder sessions and approved fictional cases for all checks. Managed Environment Engineering owns ordinary Auth reachability." R28-4 says, "The task attachment and environment supplied neither a task-authorized production grant-holder through the ordinary sign-in path nor approved fictional production case references."

The quote was read before R29-4 execution from the GitHub-verified `codex/r29g-1-record` head `511aaa9c12584bba56d04eb102f99b6d65511d09`. The historical R28-4 branch independently read back at `42153c2b3c0066bdd2a58c46c8c887de1fa44677`. [R29-1 blocker statement][opening] [R28-4 production and deltas][r28]

## Round 29 production result

**NOT PROVEN.** CRM `5 required = 0 run + 5 blocked` and `0 run = 0 passed + 0 failed`. Dependent Health Advocate Office `1 required = 0 run + 1 blocked` and `0 run = 0 passed + 0 failed`. There were zero signed-in receipts.

The way to remove the blocker inside normal production usage is an ordinary Portal sign-in by a task-authorized grant holder, followed by the staged checks against approved fictional cases. CRM Engineering owns the session access and approved cases. Managed Environment Engineering owns providing an executing surface where the ordinary application Auth service is reachable. The task inputs contained the staged expectations and supplied zero authorized sessions and zero approved fictional case references. R29-2 independently reached the same signed-out session boundary.

The following signed-out GETs ran after the pushed opening statement. Times are CST on 2026-12-01.

| Surface | Time | Ordinary path | Quoted observation |
| --- | --- | --- | --- |
| Production | 03:31:36 | `/portal/` | `CONNECT 200 / HTTP 200`, request `01M8RF40KT0S2WTKQX728X8QJ0`, title `ReVitalized Academy \| Staff Portal`, `Sign in` and a password input present. |
| Production | 03:31:36 | `/portal/?workspace=affiliate` | `CONNECT 200 / HTTP 200`, request `01M8RF40PYWDBFMZ2620TAX90N`, the same sign-in form. |
| Production | 03:31:36 | `/api/affiliate-office/session` | `CONNECT 200 / HTTP 401`, request `01M8RF40TAHAQR94VFQNJPTGPA`. |
| Production | 03:31:37 | `/runtime-config.js` | `CONNECT 200 / HTTP 200`, request `01M8RF410FSAQ3896DF8ASCVPP`, `production_auth_hostname_present=true`. |

The task environment readback in the 03:31 CST window returned `restricted`, `enforced`, and `observations_current=true`. Its effective hosts included the production application and lacked the ordinary production Auth hostname `voalfpxiyznnqfcqcymd.supabase.co` and a covering wildcard. Configured secret bindings and outbound identities both counted zero. The sole ready runtime variable was the preview publishable-key binding. The application GETs above establish the authentication boundary for all six checks. Subject-bound access and permission evidence remains open.

## Staged check sheet with current dispositions

The five expected outcomes and dependent check were verified against the pushed R28-4 record and the R27-4 staged check sheet. All six observations below are on production. The signed-out result above applies to each ordinary route. [R28-4 check dispositions][r28] [R27-4 check sheet][r27]

| Production check | Expected result | Round 29 observation and exact return required |
| --- | --- | --- |
| 1. CRM People source-filtered list and profiles | "The original Health Advocate remains on both list and profile after reassignment, the tracked and Office sources are distinguishable, and the organic record remains unattributed." | `BLOCKED before signed-in People`. CRM Engineering owns an authorized staff session and approved fictional tracked, Office-created, organic and reassigned cases with original attribution and before/after history. |
| 2. CRM People lead and client profiles | "Both place Contact details and Notes first, including area, and keep the applicable coaching access, enrollment, payment request, agreements, and secure files sections reachable through their normal controls." | `BLOCKED before signed-in People profiles`. CRM Engineering owns an authorized staff session, one approved fictional lead and one approved fictional client with the expected section and access matrix. |
| 3. CRM Referrals per Health Advocate breakdown | "Verify dated counts and newest-first order, then open a linked contact and its notes." | `BLOCKED before signed-in Referrals or Office`. CRM Engineering owns an authorized staff session, an approved date range and expected dated counts, two fictional Health Advocate cases, and a linked fictional contact and notes reference. The dependent Office scope check below also remains blocked. |
| 4. CRM Referrals activity leaderboard | Verify Today, This week, This month and Custom against approved fictional activity, then "competition name, dates, and tracked-link metric, including validation through an ordinary permission refresh and rank `1,1,3` for a fixture with totals `2,2,1`." | `BLOCKED before signed-in leaderboard`. CRM Engineering owns an authorized staff session, approved known-count activity for all four ranges, the competition and permission-refresh case, and the fixed `2,2,1` tie case with expected ranks. |
| 5. CRM and Office naming, staff and Founder surfaces, and CSV | "Verify user-visible Health Advocate terminology" across People, Referrals, Founder, Office, Share Center and a fictional-only CSV. Verify assignment wording from current approved delivery-blocked evidence. | `BLOCKED before signed-in surfaces and export sweep`. CRM Engineering owns authorized staff, Founder and Office sessions and an approved fictional-only export fixture. Founder Restoration owns the carried Founder asset inventory. Office Notifications owns a current approved delivery-blocked render or sanitized receipt with zero recipients contacted. |
| Dependent Health Advocate Office role scope | "Verify the workspace opens for each signed-in subject and their approved fictional contact and follow-up history appear in permitted scope. Verify the other fictional subject's rows and notes are absent from that session through the ordinary interface." | `BLOCKED before signed-in Office`, with the quoted production `HTTP 401`. CRM Engineering owns two separate authorized named grant-holder sessions and approved fictional contacts, notes and follow-up examples with own-versus-other visibility expectations for each. |

Managed Environment Engineering owns the ordinary Auth reachability return for each row. The exact path to proof is authorized sessions through the normal Portal, approved fictional fixtures keyed to the six rows, and signed-in production receipts for five passing CRM checks plus the dependent Office behavior. Office Notifications owns the delivery-blocked wording receipt in check 5. [R29-1 clarification and instrument inventory][opening]

## Function and routine evidence

Netlify control-plane readback in the 03:31 CST window returned `context=production`, `state=ready`, `locked=true` and 15 available functions on production deploy `6b08f18e7db6bef5873e5d1e`, including `affiliate-friday-office` and `affiliate-friday-referral`. The hosted #212 preview deploy `6b0e1d66e46457c328a4de4f` returned `context=deploy-preview`, `state=ready`, `commit_ref=9c3d03fe8f9fdd796bd09c109a0c197b568a7f49` and six available functions. The six-name inventory omitted both entries. [Production deploy][prod] [Hosted preview deploy][preview]

The pinned local candidate definitions were verified from GitHub. #163 at `d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557` has `affiliate-friday-office` blob `6d79c7e37d23f856bfab851fe0354a51379f1158` and `affiliate-friday-referral` blob `3843f84d3108b31f7dbf4a6ff4afa562d98093bf`. #212 and R22-4 at `2bc9603e71b86dc061dd624ad1252a369d67d2e9` share SQL plan blob `5131c6e77fcf7d52accf369efbdbbac89c2922e1`. It stages `private.advocate_lead_origins(uuid[])` at line 6, `public.staff_advocate_attribution(uuid[])` at line 111, and `public.staff_advocate_lead_page(date,date,timestamptz,uuid)` at line 119. Prior hosted preview catalog absence is quoted in R27-4. [#163 function source][functions] [#212 SQL plan][plan] [R22-4 matching plan][r22] [R27-4 hosted preview catalog][r27]

Round 29 has no subject-bound failure diagnosing a production function or routine change. A later signed-in production failure would need to identify the specific package or routine correction before David could authorize it separately. Production database and Auth endpoints received zero direct requests. The handoff made zero fixture, grant, routine, application, delivery, deployment or configuration writes. The November 29 assignment and the Round 25 per-access mapping remain inherited record gaps with the original task holders and Engineering Coordination. [R28-4 historical dispositions][r28]

[opening]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/511aaa9c12584bba56d04eb102f99b6d65511d09/docs/operations/r29g-1-record-20261201.md#crm-and-office
[r28]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/42153c2b3c0066bdd2a58c46c8c887de1fa44677/docs/RVA_ROUND28_R28-4_CRM.md
[r27]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/135e45d5477e9ebed81bd9859d28dd1201251c71/docs/RVA_ROUND27_R27-4_CRM.md
[prod]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e
[preview]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e1d66e46457c328a4de4f
[functions]: https://github.com/eaglevisiondigital/revitalizedacademy/tree/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/netlify/functions
[plan]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/9c3d03fe8f9fdd796bd09c109a0c197b568a7f49/supabase/preview-plans/r13g-4-advocate-lead-report.sql
[r22]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/2bc9603e71b86dc061dd624ad1252a369d67d2e9/supabase/preview-plans/r13g-4-advocate-lead-report.sql
