# S6-5 D10 booking policy and scheduling inputs

Mode B. The opening candidate was `dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c`. The S5-5 evidence branch was `9487dcbfd48c68650379927e3238252d6df6f1d6`, confirmed with `git ls-remote origin`. Its tests were run on the same opening candidate. The new code changes only the restricted scheduling sign-in adapter, its HTML cache version, and one test file. [Opening candidate](https://github.com/eaglevisiondigital/revitalizedacademy/commit/dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c) · [S5-5 closing record and exact test output](https://github.com/eaglevisiondigital/revitalizedacademy/blob/9487dcbfd48c68650379927e3238252d6df6f1d6/docs/engineering/scheduling-next5/s5-5-booking-policy.md)

## Verification against the S5-5 closing

The original closing table appears verbatim in the appendix. The database references below are to `20261130202000_d10_booking_policy.sql` unless otherwise noted. S5-5 quotes the DB cases on `dfc7290` and cites its earlier `139c746` and `553df44` records for each applicable case. Each candidate DB reference below was re-read on `dfc7290`.

| Element | S5-5 state and verification on the opening candidate |
| --- | --- |
| (a) Instant open blocks | VERIFIED FROM S4-5 stands. `private.scheduling_open_windows` and `private.scheduling_can_edit_host` in `20261130051859_round12_scheduling_rules.sql` enforce effective windows and configuration authority. `private.scheduling_slots_for_actor` labels an eligible slot `'instant'`. `private.scheduling_booking` saves `'scheduled'` and immediately invokes `private.scheduling_confirm_booking` on that path. `✔ D10 accepts instant booking inside a host open block without a configured request deadline (708.8332ms)` |
| (b) Pending outside-hours requests | VERIFIED FROM S4-5 stands. The slot function labels the configured outside-hours path `'request'`. The booking function saves `'requested'` and `private.scheduling_request_payloads`, and the calendar function filters out pending, declined, and expired requests. `✔ D10 request stays separate until its host approves, then generates one calendar entry and follow-up (463.481007ms)` |
| (c) Host decision and booker state | VERIFIED FROM S4-5 stands. `private.scheduling_decide_request` checks active host ownership and the deadline, confirms on approval, and calls `private.scheduling_decline_request` on decline. `portal/portal-scheduling-requests.js` renders `Awaiting host approval`, `Approved and booked`, `Declined`, and `Expired without approval`. `✔ D10 manual decline returns the slot and creates no calendar entry or follow-up (642.213631ms)` and `✔ booker sees approval and expiry and can return to open slots for the affected host (29.206419ms)` |
| (d) Website and native app notifications | OPEN stands. `private.scheduling_notify_request` inserts a host-addressed `scheduling_booking_request` row and applies recipient-only visibility to those notices. The inherited `push_delivery_jobs` trigger queues eligible device jobs and records blocked jobs for missing tokens. The staff UI polls the scoped request list for its website notice. `✔ D10 new request creates one private website notice and routes push only to the host’s registered device (32.101545ms)` and `✔ staff host receives a website request notice, can approve or decline, and can disable a structural booker (35.668019ms)`. These are website and queue proofs. The tracked `supabase/functions/notification-delivery/index.ts` delivers email and SMS. The pinned architecture records that “native client retry/sync and a working APNs/FCM delivery path were not demonstrated.” |
| (e) Scheduled expiry | VERIFIED FROM S4-5 at the code level stands. `private.scheduling_expire_requests` uses the stored deadline and calls the decline routine. The migration contains `cron.schedule('rva-d10-expire-booking-requests','* * * * *','select private.scheduling_expire_requests()')`, guarded by `to_regclass('cron.job')`. `✔ D10 expiry uses the configured deadline, releases the request slot, and directs the booker to open availability (312.572045ms)` invokes the expiry function against synthetic data. Managed job registration and firing still require preview evidence. |
| (f) Coach structure, host controls, and founder exception | BUILT THIS ROUND in S5-5 stands for server enforcement. `private.scheduling_coach_bookers` reads current assignments and `private.scheduling_booker_is_eligible` applies the host roster and purpose scope, with the founder exception for coach hosts. `private.scheduling_set_booker` checks host ownership and roster membership and records the audited change. `✔ D10 rejects ineligible bookers at the coach RPC, honors the coach toggle, and allows both founders (390.330203ms)`, `✔ D10 grants a client an allowed call after verified membership and a current coach assignment (388.069019ms)`, and `✔ explicit coach approval tightens booker scope and preserves the structural rule and founder access (373.577053ms)`. Reopened the UI portion for an eligible host using the restricted page. The sign-in adapter lost the server's `manage_bookers` flag before emitting `ra:scheduling-access`, so the existing host controls stayed hidden there. |
| (g) Matching-length prep | VERIFIED FROM S4-5 stands. Listing and booking compute `greatest(purpose.duration_minutes,purpose.buffer_before_minutes)` and reject an overlapping reservation across both modes. `✔ D10 matching preparation blocks a 30-minute instant slot and a 60-minute request slot (615.815443ms)` |
| (h1) Meeting types | BUILT THIS ROUND in S5-5 stands. `portal/portal-scheduling-setup.js` contains two coaching templates, 15-minute Meet and Greet, editable 30-minute consultation, and customizable private meeting. `✔ founder saves editable coaching, Meet and Greet, health consultation and private meeting templates as inactive purposes (456.53025ms)` and `✔ configured Meet and Greet and consultation lengths carry through slots and confirmed bookings (969.298535ms)` cover 15-, 30-, and 45-minute fixtures. The founder activates the desired purposes. The existing seeded 20-minute Meet and Greet remains in the prior configuration. |
| (h2) Bookable closers and tier controls | OPEN stands. `20261130211614_d10_team_scheduling_hosts.sql` contains `check (host_type <> 'team' or require_booker_approval)` and `private.scheduling_hosts_for` requires current `staff_access`. `✔ provisioned team hosts apply individual booker approval to host lists, slots and bookings (2700.749726ms)` uses Senior Health Advocate, Manager, and Executive labels on synthetic onboarded staff and proves host-specific controls. A title alone does not confer capability. Actual closer identities, tier-to-control provisioning, and a supported identity/capability route for any eligible advocate-only account remain with the scheduling owner and authorized staff access administrator. |
| (h3) Monday–Saturday recurrence | EXISTS stands. `portal/portal-scheduling-setup.js` exposes the weekday list and `private.scheduling_open_windows` evaluates weekly day, local zone, effective range, and exceptions. `✔ Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date (866.704258ms)` |
| Production expiry minutes | OPEN stands. `private.scheduling_booking_policy.request_auto_decline_minutes` uses `check (request_auto_decline_minutes in (30,45,60))`. The singleton leaves it null until David and Justyn choose. The 30- and 45-minute values in S5-5 are disposable local fixtures. |

The weekly and date-specific editor configures time zone, time and date rules. Maximum bookings, booking buffers, minimum notice and horizon are stored on a purpose in this candidate. A requirement to demonstrate those controls per window remains open in the S6-2 acceptance sequence. The manual call-or-text follow-up remains a trained team practice.

## Build and local proof

`c4cf9e2de0fdebdf7c96e09adf4dec761b48697a` forwards `manage_bookers` only when `rva_scheduling_access` returns the boolean `true`. The restricted workspace still sets `configure: false` and retains its existing sign-in gate. The existing request module invokes the same scoped RPCs. Sign-out clears the controls and previously displayed rows. [Code and test commit](https://github.com/eaglevisiondigital/revitalizedacademy/commit/c4cf9e2de0fdebdf7c96e09adf4dec761b48697a)

The new regression ran against the previous adapter before applying the fix and failed because the panel's `hidden` property remained `true`.

```text
✖ an authorized host can manage their bookers in the restricted scheduling workspace (123.082964ms)
ℹ tests 1
ℹ pass 0
ℹ fail 1
AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:
true !== false
```

`node --test tests/rva-r12-scheduling-session.cjs` on the fix passed. The eligible client test also asserts that the host controls stay hidden and the browser never calls `rva_scheduling_list_bookers` for that session.

```text
✔ scheduling entry denies anonymous and signed-in users without advocate authority (104.38217ms)
✔ verified advocate gets a restricted workspace and sign-out clears its identity (35.487061ms)
✔ a delayed authority result cannot reopen scheduling after sign-out (27.301182ms)
✔ a structurally eligible client enters the restricted scheduling workspace without advocate rights (34.78306ms)
✔ an authorized host can manage their bookers in the restricted scheduling workspace (31.603326ms)
ℹ tests 5
ℹ pass 5
ℹ fail 0
```

`npm run test:scheduling` on `c4cf9e2` passed. The additional standalone host case increases the focused suite from 119 to 120.

```text
✔ request-mode selection and receipt stay distinct from a confirmed appointment (43.171445ms)
✔ staff host receives a website request notice, can approve or decline, and can disable a structural booker (48.19681ms)
✔ booker sees approval and expiry and can return to open slots for the affected host (18.28374ms)
✔ a structurally eligible client enters the restricted scheduling workspace without advocate rights (37.844796ms)
✔ an authorized host can manage their bookers in the restricted scheduling workspace (30.029174ms)
✔ Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date (549.511245ms)
✔ founder saves editable coaching, Meet and Greet, health consultation and private meeting templates as inactive purposes (324.660185ms)
ℹ tests 120
ℹ pass 120
ℹ fail 0
ℹ skipped 0
```

S5-5 recorded `ℹ tests 277`, `ℹ pass 277`, `ℹ fail 0`, `ℹ skipped 0` for the database and `ℹ tests 13`, `ℹ pass 13`, `ℹ fail 0`, `ℹ skipped 0` for rollback. The rollback output included `✔ team scheduling rollback refuses to erase an active explicit booker policy (3.342289ms)` and `✔ rollback in a populated local database archives Round 12 records and restores legacy configuration (41.208899ms)`. `git diff --name-status dfc7290 c4cf9e2` returned just the three frontend and test files named above. `git diff --check` passed. The prior DB and rollback runs stand on their original head. [S5-5 database and rollback evidence](https://github.com/eaglevisiondigital/revitalizedacademy/blob/9487dcbfd48c68650379927e3238252d6df6f1d6/docs/engineering/scheduling-next5/s5-5-booking-policy.md#local-output-at-the-code-head)

## Hosted verification

Part 4 did not run in Mode B. The outside-hours fixture request, website delivery, native app delivery, approval with calendar entry and to-dos, and unavailable prep slot have no hosted result this round. S6-2 observed `HTTP/1.1 403 Forbidden` and `curl: (56) CONNECT tunnel failed, response 403` on both corrected Netlify hosts and the preview Supabase host. [S6-2 probe record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/d62174a29f0123813fcdb8c9254e9a9d8298424b/docs/engineering/scheduling-next6/s6-2-hosted-booking-proof.md)

## Closing policy-completeness table

| Policy element | Closing state | Evidence or clearing owner |
| --- | --- | --- |
| (a) Instant host open blocks | VERIFIED FROM S5-5 | `dfc7290`, `D10 accepts instant booking inside a host open block without a configured request deadline`. The open-window, listing and booking logic stands on re-read. |
| (b) Pending outside-hours request | VERIFIED FROM S5-5 | `dfc7290`, `D10 request stays separate until its host approves, then generates one calendar entry and follow-up`. Pending records stay separate from confirmed calendar and to-do records. |
| (c) Host decision and booker state | VERIFIED FROM S5-5 | `dfc7290`, `D10 manual decline returns the slot and creates no calendar entry or follow-up` and `booker sees approval and expiry and can return to open slots for the affected host`. |
| (d) Website and native app notice | OPEN | `dfc7290` proves recipient-private website and push queue behavior. The native app and push integration maintainer owns device enrollment, provider dispatch, and delivery evidence from the approved app path. The scheduling repo exposes `register_my_device` and the push queue but contains no native enrollment caller, queue consumer, or working APNs/FCM route. Ask for a fixture delivery receipt before expiry that pairs the host's website notice, provider acknowledgment, and receipt on the registered host device. |
| (e) Configurable scheduled expiry | VERIFIED FROM S5-5 | `dfc7290`, `D10 expiry uses the configured deadline, releases the request slot, and directs the booker to open availability`. Source includes one-minute registration. The preview database access holder owns managed `cron.job` registration and firing evidence as a hosted release item. |
| (f) Structural coach eligibility, host controls and founder exception | BUILT THIS ROUND | `dfc7290` still tests coach eligibility and both founder exceptions. `c4cf9e2` passed `an authorized host can manage their bookers in the restricted scheduling workspace` and the client denial assertion. |
| (g) Matching preparation for both modes | VERIFIED FROM S5-5 | `dfc7290`, `D10 matching preparation blocks a 30-minute instant slot and a 60-minute request slot`. |
| (h1) Customizable meeting types | VERIFIED FROM S5-5 | `553df44` frontend template save and `dfc7290` DB confirmed-booking durations, with both output lines quoted above. |
| (h2) Bookable closers and tighter controls by tier | OPEN | `dfc7290` proves individual opt-in by explicitly provisioned team hosts. The scheduling owner and authorized staff access administrator own the approved closer roster, identity mappings including advocate-only accounts, and tier controls. Verify those mappings without granting unrelated staff access. |
| (h3) Monday–Saturday pattern | VERIFIED FROM S5-5 | `553df44`, `Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date`. |
| Production expiry minutes | OPEN | David and Justyn choose 30, 45, or 60 for `private.scheduling_booking_policy.request_auto_decline_minutes`. The production value remains unset. |

Website and native app notification delivery and the complete closer population remain open. D10 policy completeness is unproven.


## Appendix. S5-5 closing evidence

The following is the verbatim closing table from the verified `9487dcb` branch.

## Closing policy table

| Policy element | Closing state | Evidence |
| --- | --- | --- |
| (a) Host-set open blocks and instant booking | VERIFIED FROM S4-5 | From `139c746`, `D10 accepts instant booking inside a host open block without a configured request deadline`. Founder self-configuration and authorized admin configuration of other hosts are as scoped above. |
| (b) Pending request outside open hours | VERIFIED FROM S4-5 | From `139c746`, `D10 request stays separate until its host approves, then generates one calendar entry and follow-up`. The pending request reserves time without generating a calendar item or follow-up. |
| (c) Host approval, decline and booker status | VERIFIED FROM S4-5 | From `139c746`, `D10 manual decline returns the slot and creates no calendar entry or follow-up` and `booker sees approval and expiry and can return to open slots for the affected host`. |
| (d) Website and native app notifications | OPEN | The website notice and private job routing are evidenced by `D10 new request creates one private website notice and routes push only to the host’s registered device` and `staff host receives a website request notice, can approve or decline, and can disable a structural booker`. The native app and push integration maintainer owns provider dispatch, enrollment and actual device delivery evidence. |
| (e) Configurable scheduled expiry | VERIFIED FROM S4-5 | From `139c746`, `D10 expiry uses the configured deadline, releases the request slot, and directs the booker to open availability`. This proves the configurable function and database code for registration. A preview scheduler receipt remains a hosted release item. |
| (f) Coach structure and host controls, with the two founders’ coach access | BUILT THIS ROUND | `dfc7290` adds the tighter optional policy and preserves the assignment and founder rules. `explicit coach approval tightens booker scope and preserves the structural rule and founder access`. The original coach-toggle and eligible client cases also pass on the changed candidate. |
| (g) Matching-length prep for both modes | VERIFIED FROM S4-5 | From `139c746`, `D10 matching preparation blocks a 30-minute instant slot and a 60-minute request slot`. |
| (h1) Customizable meeting-type set | BUILT THIS ROUND | `553df44` returned `founder saves editable coaching, Meet and Greet, health consultation and private meeting templates as inactive purposes`. `dfc7290` returned `configured Meet and Greet and consultation lengths carry through slots and confirmed bookings` for 15-, 30- and 45-minute fixtures. Activation remains a separate founder setting. |
| (h2) Bookable closers and increasing control by tier | OPEN | `dfc7290` returned `provisioned team hosts apply individual booker approval to host lists, slots and bookings` using three approved-staff fixtures labeled Senior Health Advocate, Manager, and Executive. An organization-approved closer roster, staff identity mappings, and actual rank-to-control configuration remain open with the scheduling owner and authorized staff access administrator. Advocate-only users still require an approved identity/capability mapping to be hosts. |
| (h3) Configurable Monday–Saturday availability | EXISTS | `553df44` verifies the existing editor through `Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date`. |
| Production expiry minutes | OPEN | David and Justyn own the choice of 30, 45 or 60 for `private.scheduling_booking_policy.request_auto_decline_minutes`. The migration leaves it unset. The proof uses local fixture values of 30 and 45 only. |
