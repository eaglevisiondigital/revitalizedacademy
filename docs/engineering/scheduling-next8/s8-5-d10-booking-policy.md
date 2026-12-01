# S8-5 D10 booking policy

**MODE B.** S8-2's corrected-host probe returned `curl: (56) CONNECT tunnel failed, response 403`. Hosted Part 4 did not run. This handoff's execution evidence comes from synthetic local fixtures. [S8-2 branch](https://github.com/eaglevisiondigital/revitalizedacademy/tree/codex/rva-sn8-2)

## Part 1. Verification before build

The opening PR #160 head was `8755969591c92029a16731f534ec76ed5a2ab50b`. S7-5's record was recovered at GitHub head `2895a50fa5bcc72443a42bba2e70fe5bef4b4def`. The table quotes its status and the cited opening-candidate proofs. Database function references without another filename refer to `supabase/migrations/20261130202000_d10_booking_policy.sql`. [Opening candidate](https://github.com/eaglevisiondigital/revitalizedacademy/commit/8755969591c92029a16731f534ec76ed5a2ab50b) · [Verbatim S7-5 closing table](https://github.com/eaglevisiondigital/revitalizedacademy/blob/2895a50fa5bcc72443a42bba2e70fe5bef4b4def/docs/engineering/scheduling-next7/s7-5-d10-booking-policy.md#closing-policy-completeness-table) · [Opening migration](https://github.com/eaglevisiondigital/revitalizedacademy/blob/8755969591c92029a16731f534ec76ed5a2ab50b/supabase/migrations/20261130202000_d10_booking_policy.sql)

| Element | S7-5 status and opening evidence |
| --- | --- |
| (a) Instant host open blocks | **VERIFIED FROM S6-5**. `scheduling_open_windows` and `scheduling_can_edit_host` preserve host-specific configuration, including the founder's own windows and authorized admin controls. `scheduling_slots_for_actor` offers `instant`, and `scheduling_booking` writes `scheduled` and invokes `scheduling_confirm_booking`. S7-5 quoted `✔ D10 accepts instant booking inside a host open block without a configured request deadline (727.769703ms)`. |
| (b) Pending outside-hours requests | **VERIFIED FROM S6-5**. `scheduling_slots_for_actor` considers eligible free times outside a host's open blocks when the deadline is configured. `scheduling_booking` writes `requested` and the private pending payload. `scheduling_calendar` excludes pending rows and `scheduling_confirm_booking` generates calendar and follow-up effects upon approval. S7-5 quoted `✔ D10 request stays separate until its host approves, then generates one calendar entry and follow-up (310.081506ms)`. |
| (c) Host decision and booker state | **BUILT THIS ROUND** in S7-5. `4589e5c` admitted the host-only `manage_bookers` permission into the restricted workspace. `scheduling_list_requests` scopes the parties and `scheduling_decide_request` verifies the host, status and deadline. In `portal/portal-scheduling-requests.js`, the request list distinguishes pending, approved, declined and expired, and the recovery button already carries original host and purpose. S7-5 quoted `✔ a host without booker access can approve requests and manage bookers in the restricted workspace (76.569559ms)`, `✔ D10 manual decline returns the slot and creates no calendar entry or follow-up (609.570715ms)` and `✔ booker sees approval and expiry and can return to open slots for the affected host (29.987324ms)`. The outcome notice link in `scheduling_notify_request` had only `?open=1`, and the entry in `portal/portal-advocate-booking.js` asked the booker to choose a purpose. Re-opened recovery from the notification. [Host workspace fix](https://github.com/eaglevisiondigital/revitalizedacademy/commit/4589e5c2a1c37dd36e4e8d1abe371dd50ab76def) |
| (d) Website and native app notice | **OPEN**. `scheduling_notify_request` inserts the recipient's website notification and the baseline trigger queues device work. The website request pane polls its scoped list at 30 seconds while visible. S7-5 quoted `✔ D10 new request creates one private website notice and routes push only to the host’s registered device (30.488494ms)` and `✔ staff host receives a website request notice, can approve or decline, and can disable a structural booker (35.668019ms)`. The pinned fixture's `register_my_device` accepts six provider labels, and the available `notification-delivery` Edge function dispatches only email and SMS. The approved native client's caller and chosen dispatch provider remain unestablished in this repository. [Dispatcher](https://github.com/eaglevisiondigital/revitalizedacademy/blob/8755969591c92029a16731f534ec76ed5a2ab50b/supabase/functions/notification-delivery/index.ts) |
| (e) Configurable scheduled expiry | **VERIFIED FROM S6-5**. The migration declares `request_auto_decline_minutes integer check (request_auto_decline_minutes in (30,45,60))`. The schedule is `cron.schedule('rva-d10-expire-booking-requests','* * * * *','select private.scheduling_expire_requests()')` behind the `cron.job` presence check. S7-5 quoted `✔ D10 expiry uses the configured deadline, releases the request slot, and directs the booker to open availability (291.228088ms)`. The local fixture invokes the expiry routine against a synthetic deadline. The generic notification destination also affected this route, so recovery was re-opened. |
| (f) Coach structure, host controls and founder exception | **BUILT THIS ROUND** in S7-5. `scheduling_coach_bookers` follows active assignments. `scheduling_booker_is_eligible` and `scheduling_set_booker` enforce membership, individual host controls and the coach-specific founder exception. S7-5 quoted `✔ D10 rejects ineligible bookers at the coach RPC, honors the coach toggle, and allows both founders (304.70096ms)`, `✔ D10 grants a client an allowed call after verified membership and a current coach assignment (415.782571ms)` and `✔ explicit coach approval tightens booker scope and preserves the structural rule and founder access (318.492182ms)`. |
| (g) Matching-length prep for both modes | **VERIFIED FROM S6-5**. Listing and submission check the occupied interval from `greatest(purpose.duration_minutes,purpose.buffer_before_minutes)` before the appointment. S7-5 quoted `✔ D10 matching preparation blocks a 30-minute instant slot and a 60-minute request slot (559.690123ms)`. |
| (h1) Customizable meeting types | **VERIFIED FROM S6-5**. `portal-scheduling-setup.js` exposes editable 30- and 60-minute coaching, 15-minute Meet and Greet, editable 30- to 45-minute consultation and private meeting templates. S7-5 quoted `✔ founder saves editable coaching, Meet and Greet, health consultation and private meeting templates as inactive purposes (299.006498ms)` and `✔ configured Meet and Greet and consultation lengths carry through slots and confirmed bookings (947.060762ms)`. [Templates](https://github.com/eaglevisiondigital/revitalizedacademy/blob/8755969591c92029a16731f534ec76ed5a2ab50b/portal/portal-scheduling-setup.js#L13) |
| (h2) Bookable closers and tighter controls by tier | **OPEN**. `20261130211614_d10_team_scheduling_hosts.sql` requires individual approval for a provisioned team host and `20261130224709_d10_advocate_team_hosts.sql` adds scheduling-only provisioning through current Health Advocate authority. S7-5 quoted `✔ provisioned team hosts apply individual booker approval to host lists, slots and bookings (2744.741526ms)` and `✔ an explicitly provisioned Health Advocate can host without unrelated staff access (1145.660995ms)`. The fixture assigned all three hosts the same initial allowed booker then tightened only the executive's access. The approved closer roster, real identity matches and tier settings remained open. |
| (h3) Monday–Saturday pattern | **VERIFIED FROM S6-5**. The editor exposes all weekdays and the rules evaluate effective dates and host-local weekdays. S7-5 quoted `✔ Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date (810.134733ms)`. |
| Production expiry minutes | **OPEN**. `private.scheduling_booking_policy.request_auto_decline_minutes` defaults to unset. The field permits 30, 45 or 60. S7-5 used synthetic 30 and 45 and verified rejection of 35. David and Justyn own the production value. |

## Parts 2 and 3. Build and local proof

Commit `629210135fc51db2b51797ad941467c0ddf90326` makes manual decline and expiry notices open instant availability for the original host and call purpose. `scheduling_notify_request` supplies both IDs for the staff and restricted-workspace links. The booking page preselects the pair only when both occur together in the signed-in booker's existing catalog. A legacy generic link or an unavailable pair prompts for a new selection. The rejection cases verify zero slot API calls for unlisted targets. The approval and decline tests verify the existing calendar and follow-up side effects. The local synthetic tier test configures progressively narrower lists across a senior Health Advocate, manager, and executive, then checks both slot visibility and booking-time acceptance or refusal for each booker. The 20–30 minute manual call or text remains a trained team practice. [Code and tests](https://github.com/eaglevisiondigital/revitalizedacademy/commit/629210135fc51db2b51797ad941467c0ddf90326)

The supplemental migration and rollback are both named `20261201001949_d10_request_outcome_links.sql`. The forward SHA-256 is `538a7c92166a68bc6cbab51bd49f1461db14b9ef22e97e58ac28886db0ef5ce6`. The rollback SHA-256 is `8ba1cf9dc45aa4491ae3be0e3798caffcf31552e563d7b81a78cc36b6abf39e2`. Rollback restores the prior URL function and precedes the prior D10 rollbacks. The two pinned R12 pairs and three earlier D10 pairs retain their bytes. [Forward SQL](https://github.com/eaglevisiondigital/revitalizedacademy/blob/629210135fc51db2b51797ad941467c0ddf90326/supabase/migrations/20261201001949_d10_request_outcome_links.sql) · [Rollback SQL](https://github.com/eaglevisiondigital/revitalizedacademy/blob/629210135fc51db2b51797ad941467c0ddf90326/supabase/rollbacks/20261201001949_d10_request_outcome_links.sql)

`RVA_TEST_FILE=d10-scheduling-policy.test.cjs npm run test:backend`. This used the CI `pgvector/pgvector:0.8.2-pg17` image and the disposable loopback database fixture. The initial restore for this suite collided with concurrent rollback setup on the cluster-global `authenticated` role with `duplicate key value violates unique constraint "pg_authid_rolname_index"`. The completed rollback restore initialized the role, and the D10 suite below ran after that setup.

```text
Restored live baseline + forward migrations into an empty local database.
✔ D10 accepts instant booking inside a host open block without a configured request deadline (643.379704ms)
✔ D10 request stays separate until its host approves, then generates one calendar entry and follow-up (282.786919ms)
✔ D10 manual decline returns the slot and creates no calendar entry or follow-up (518.771092ms)
✔ D10 expiry uses the configured deadline, releases the request slot, and directs the booker to open availability (288.455935ms)
✔ D10 rejects ineligible bookers at the coach RPC, honors the coach toggle, and allows both founders (290.338272ms)
✔ D10 grants a client an allowed call after verified membership and a current coach assignment (355.099761ms)
✔ D10 matching preparation blocks a 30-minute instant slot and a 60-minute request slot (564.921977ms)
✔ D10 new request creates one private website notice and routes push only to the host’s registered device (32.396954ms)
✔ provisioned team hosts apply individual booker approval to host lists, slots and bookings (2363.839773ms)
✔ configured team host rosters can narrow across synthetic closer tiers (2515.585459ms)
✔ an explicitly provisioned Health Advocate can host without unrelated staff access (918.585406ms)
✔ scheduling-only host assignments follow current managed advocate authority and preserve staff cascade (75.290543ms)
✔ configured Meet and Greet and consultation lengths carry through slots and confirmed bookings (849.99171ms)
✔ explicit coach approval tightens booker scope and preserves the structural rule and founder access (287.867578ms)
ℹ tests 14
ℹ pass 14
ℹ fail 0
ℹ skipped 0
```

`TZ=America/Chicago node --test tests/advocate-booking.cjs`.

```text
✔ request-mode selection and receipt stay distinct from a confirmed appointment (36.899183ms)
✔ staff host receives a website request notice, can approve or decline, and can disable a structural booker (25.5005ms)
✔ booker sees approval and expiry and can return to open slots for the affected host (22.71998ms)
✔ expiry notification link opens the fresh booking page filtered to instant slots (21.879712ms)
✔ request outcome links select the original purpose and host and show only instant slots (45.425931ms)
✔ request outcome links for unlisted purposes or hosts wait for a new selection (42.549937ms)
ℹ tests 15
ℹ pass 15
ℹ fail 0
ℹ skipped 0
```

`RVA_TEST_SCHEDULING_ROLLBACK=1 RVA_TEST_FILE=round12-scheduling-rules.test.cjs npm run test:backend`. The populated-database case now restores the earlier URLs first, checks the restored function and proceeds through all previous rollbacks and archive guards.

```text
Restored live baseline + forward migrations into an empty local database.
✔ advocate host rollback preserves existing scheduling-only host assignments (32.213681ms)
✔ team scheduling rollback refuses to erase an active explicit booker policy (5.801733ms)
✔ rollback in a populated local database archives Round 12 records and restores legacy configuration (43.190613ms)
ℹ tests 14
ℹ pass 14
ℹ fail 0
ℹ skipped 0
```

## Part 4. Hosted proof

MODE B. The outside-hours request, website notification, host approval with resulting calendar entry and follow-up to-dos, and occupied prep-window check did not run on preview. Native device delivery and managed expiry registration and firing remain unverified.

## Closing policy-completeness table

| Element | Closing state | Evidence or clearing owner |
| --- | --- | --- |
| (a) Instant host open blocks | VERIFIED FROM S7-5 | `scheduling_slots_for_actor` and `scheduling_booking` stood on re-read. The changed code's local instant case passed in `643.379704ms`, with one calendar record and one follow-up. |
| (b) Pending outside-hours requests | VERIFIED FROM S7-5 | The local pending-to-confirmed case passed in `282.786919ms`. Pending produced zero calendar and to-do rows and approval produced one calendar entry and one booker follow-up. |
| (c) Host decision and booker state | BUILT THIS ROUND | `6292101` adds recovery selection from the notice to the existing request controls. DB manual decline passed in `518.771092ms`. Browser verified state changes and recovery to the selected host in `22.71998ms`, deep link routing in `45.425931ms`, and unavailable pair handling in `42.549937ms`. |
| (d) Website and native app notice | OPEN | Website notice and host-scoped queued push job passed locally in `32.396954ms`. The native app and push integration maintainer owns the approved app caller, provider dispatch, acknowledgment and actual host device receipt for the same preview request. The push queue contains delivery intent and supplies no native delivery receipt. |
| (e) Configurable scheduled expiry | BUILT THIS ROUND | `6292101` targets the expired request's original host and purpose. Local expiry proof passed in `288.455935ms` with a synthetic 45-minute deadline, an idempotent second expiry call, no booking effects and the exact scoped link. The managed job is registered by the existing per-minute migration path when pg_cron is available. The preview database access holder owns managed registration and firing evidence. |
| (f) Coach structure, host controls and founder exception | VERIFIED FROM S7-5 | Booking-time allow/deny, the host's toggle, verified client assignment, both founders' exception and tightened coach approval passed in `290.338272ms`, `355.099761ms` and `287.867578ms`. The opening host-only UI proof remains in S7-5. |
| (g) Matching-length prep for both modes | VERIFIED FROM S7-5 | The changed code's local 30-minute instant and 60-minute request case passed in `564.921977ms`. Both listing and submission blocked an occupied prep window. |
| (h1) Customizable meeting types | VERIFIED FROM S7-5 | The opening template editor case remains in S7-5. The changed code's 15-, 30- and 45-minute confirmation case passed in `849.99171ms`. |
| (h2) Bookable closers and tighter controls by tier | OPEN | The existing explicit site roster model demonstrated progressively narrower settings in local synthetic fixtures `2515.585459ms`, explicit advocate-host provisioning `918.585406ms` and current managed authority scoping `75.290543ms`. The scheduling owner and authorized staff access administrator own approval of the real roster, managed identity matches and person-by-person tier settings. The preview database access holder owns the applicable SQL receipts. |
| (h3) Monday–Saturday pattern | VERIFIED FROM S7-5 | The founder setup and relevant test source stood at the opening head. The S7-5 proof `✔ Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date (810.134733ms)` remains the record for the unchanged setup. |
| Production expiry minutes | OPEN | David and Justyn own choosing 30, 45 or 60 for `private.scheduling_booking_policy.request_auto_decline_minutes`. Local fixture values of 30 and 45 supplied test data. |

D10 remains open on native device delivery and the actual closer roster, identities and tier settings. Preview scheduled expiry evidence and the hosted policy run remain open. The authorization boundaries for booking, configuration and editing availability stand.
