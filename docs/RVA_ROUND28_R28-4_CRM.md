# Round 28 | R28-4 Health Advocate CRM and Office

> Round 27 recorded 5 CRM checks required, 0 run, 0 passed, 0 failed, and 5 blocked. The dependent Office check was also blocked, with 0 run and zero signed-in receipts. The R27-4 record says, "The task attachment and shared handoff inputs supplied no authorized grant-holding session or ordinary test account, and no approved fictional production record references." Its signed-out production Office session returned HTTP 401. CRM Engineering owns the approved sessions and fictional fixture path, and Managed Environment Engineering owns confirming access for the ordinary production Auth route.

[R28-1 opening proof gap statement, GitHub-verified at `2c262c675073e500df5b293a812ce35cf754a1ac`][opening]

## Production check dispositions

**NOT PROVEN.** Production CRM: `5 required = 0 run + 5 blocked`, `0 run = 0 passed + 0 failed`. Dependent production Health Advocate Office: `1 required = 0 run + 1 blocked`, `0 run = 0 passed + 0 failed`. Signed-in receipts: `0`.

### Ordinary access on production

After reading the pushed R28-1 gap, R28-4 ran signed-out HTTPS GETs on the ordinary application routes. All times are CST on December 1, 2026. The `request_id` values below correlate signed-out requests only.

| Surface | Time | Path | Quoted result |
| --- | --- | --- | --- |
| Production | 02:56:54 | `/portal/` | `CONNECT=200 HTTP=200 request_id=01M8RD4FYER2C2GNQ5N44BMWBZ curl_exit=0`. The shell title was `ReVitalized Academy \| Staff Portal`, with `sign_in_button_present=True password_input_present=True`. |
| Production | 02:56:55 | `/portal/?workspace=affiliate` | `CONNECT=200 HTTP=200 request_id=01M8RD4FZV52KV87NWWG8BMYR4 curl_exit=0`. The same sign-in form was present. |
| Production | 02:56:55 | `/api/affiliate-office/session` | `CONNECT=200 HTTP=401 request_id=01M8RD4G13TW1GFXR3WJD5R30X curl_exit=0`. The unsigned session request stopped at the authentication boundary. |
| Production | 02:56:55 | `/runtime-config.js` | `CONNECT=200 HTTP=200 request_id=01M8RD4G73R588ZYJ6242HQE69 curl_exit=0`, `production_auth_hostname_present=True preview_auth_hostname_present=False`. |
| Production | 02:56:55 | `/portal/portal.js?v=account-mfa-affiliate-c404e21ae08af8a2` | `CONNECT=200 HTTP=200 request_id=01M8RD4GDBK4PYPKY9VQVWF6XC curl_exit=0`, `browser_password_flow_present=True`. |

Task environment, approximately 02:57:14 CST. Cloud status returned `observations_current=true`, `policy_state=enforced`, `production_application_listed=true`, `production_auth_listed=false`, `secret_binding_count=0`, `outbound_identity_count=0`, and `ready_variables=["RVA_R12_PREVIEW_PUBLISHABLE_KEY"]`. The application runtime identifies the ordinary Auth dependency as `voalfpxiyznnqfcqcymd.supabase.co`. The task attachment and environment supplied neither a task-authorized production grant-holder through the ordinary sign-in path nor approved fictional production case references. The coordinated managed browser inventory at 02:56:48 CST returned one browser with `type=cdp tabs=[]`, with no task-provisioned production session identified. Managed Environment Engineering owns confirming an executing surface where the ordinary application Auth dependency is reachable. The production application remained reachable as established by R28-1. [R28-2 production access inventory][logins]

The [Round 27 staged check sheet][r27] supplies the five expected results and dependent Office checks. Each row below is on production. Case references must identify approved fictional records and their expected scoped results. CRM Engineering owns task-authorized named grant-holder access and approved fictional cases. Managed Environment Engineering owns reachability of the ordinary production application Auth dependency from the executing environment. Office Notifications owns the delivery-blocked wording receipt.

| Production check / ordinary interface | Expected result from the staged check sheet | Round 28 observed boundary, owner and exact return required |
| --- | --- | --- |
| 1. CRM People source-filtered list and profiles | "The original Health Advocate remains on both list and profile after reassignment, the tracked and Office sources are distinguishable, and the organic record remains unattributed." | `BLOCKED before signed-in People`. CRM Engineering to make an authorized staff grant-holder session available through the ordinary Portal and provide approved tracked, Office-created, organic and reassigned case references with original attribution and before/after history. |
| 2. CRM People lead and client profiles | "Both place Contact details and Notes first, including area, and keep the applicable coaching access, enrollment, payment request, agreements, and secure files sections reachable through their normal controls." | `BLOCKED before signed-in People profiles`. CRM Engineering to provide an authorized staff session and one fictional lead and one fictional client with the expected section/access matrix. |
| 3. CRM Referrals per Health Advocate breakdown | "Verify dated counts and newest-first order, then open a linked contact and its notes." | `BLOCKED before signed-in Referrals or Office`. CRM Engineering to provide the staff session, approved date range and expected dated counts, two fictional Health Advocate cases, and one linked fictional contact and notes reference. The dependent Office scope check below also remains blocked. |
| 4. CRM Referrals activity leaderboard | Today, This week, This month and Custom match approved fictional activity. Verify "competition name, dates, and tracked-link metric, including validation through an ordinary permission refresh and rank `1,1,3` for a fixture with totals `2,2,1`." | `BLOCKED before signed-in leaderboard`. CRM Engineering to provide the staff session, approved fictional activity for all four ranges, the competition metadata and permission-refresh case, and the fixed `2,2,1` tie case with its expected ordering. |
| 5. CRM and Office naming, staff/Founder surfaces and CSV | "Verify user-visible Health Advocate terminology" across People, Referrals, Founder, Office, Share Center and a fictional-only CSV. Assignment wording needs a current approved delivery-blocked render or sanitized delivery-blocked receipt. | `BLOCKED before signed-in surfaces and export sweep`. CRM Engineering to provide authorized staff/Founder/Office sessions and a fictional-only export case. Founder Restoration owns the carried Founder asset inventory. Office Notifications to return an approved delivery-blocked render or a sanitized current receipt with zero recipients contacted. |
| Dependent Health Advocate Office role scope | "Verify the workspace opens for each signed-in subject and their approved fictional contact and follow-up history appear in permitted scope. Verify the other fictional subject's rows and notes are absent from that session through the ordinary interface." | `BLOCKED before signed-in Office`. CRM Engineering to provide two separate, authorized named grant-holder sessions and approved fictional contact/notes/follow-up references with the expected own-versus-other visibility for each. |

## Function and routine deltas

Netlify management readback of [production deploy 6b08f18e][production-deploy] at approximately 02:57:14 CST returned `state=ready`, `context=production`, `locked=true` and listed both `affiliate-friday-office` and `affiliate-friday-referral` in its 15-function inventory. The Office inventory includes `/api/affiliate-office/session`. The separate [#212 hosted preview deployment][preview-deploy] returned `state=ready`, `context=deploy-preview`, `commit_ref=9c3d03fe8f9fdd796bd09c109a0c197b568a7f49` and six functions, excluding both of those entries. These are control-plane observations of their respective surfaces.

Local source inspection against GitHub-verified heads re-confirmed the two pinned function source blobs on [#163][office-source]: `affiliate-friday-office` at `6d79c7e37d23f856bfab851fe0354a51379f1158` and `affiliate-friday-referral` at `3843f84d3108b31f7dbf4a6ff4afa562d98093bf`. [#212][crm-source] and [R22-4][r22] share SQL plan blob `5131c6e77fcf7d52accf369efbdbbac89c2922e1`, with the following staged signatures. The [Round 27 carryover][r27] quotes the earlier hosted preview catalog absence for each.

| Staged routine | Local SQL plan location |
| --- | --- |
| `private.advocate_lead_origins(uuid[])` | Definition line 6 |
| `public.staff_advocate_attribution(uuid[])` | Definition line 111 |
| `public.staff_advocate_lead_page(date,date,timestamptz,uuid)` | Definition line 119 |

The signed-in production diagnostic remains open at the authorization and fixture boundary. A subject-bound failure traced to a specific function or routine would establish the corresponding David-owned production change. R28-4 made zero direct requests to the production database and performed zero fixture, grant, routine, application, delivery, deployment and configuration writes.

The November 29 Staff Referrals Breakdown and Leaderboard State assignment and the Round 25 per-access mapping remain record gaps with the originating task holders and Engineering Coordination. [Round 27 CRM handoff][r27]

[opening]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/2c262c675073e500df5b293a812ce35cf754a1ac/docs/operations/r28g-1-record-20261201.md#crm-and-office
[logins]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/530fbfea61098a2cb743727461874d2f59a93185/docs/operations/r28g-2-logins-20261201.md#production-execution
[r27]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/135e45d5477e9ebed81bd9859d28dd1201251c71/docs/RVA_ROUND27_R27-4_CRM.md
[production-deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e
[preview-deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e1d66e46457c328a4de4f
[office-source]: https://github.com/eaglevisiondigital/revitalizedacademy/tree/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/netlify/functions
[crm-source]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/9c3d03fe8f9fdd796bd09c109a0c197b568a7f49/supabase/preview-plans/r13g-4-advocate-lead-report.sql
[r22]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/2bc9603e71b86dc061dd624ad1252a369d67d2e9/supabase/preview-plans/r13g-4-advocate-lead-report.sql
