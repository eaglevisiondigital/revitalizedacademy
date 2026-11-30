# S7-5 D10 booking policy

**MODE B.** S7-2's first probe returned `curl: (56) CONNECT tunnel failed, response 403` for both corrected preview hosts and the preview Supabase host. Hosted Part 4 did not run.

The opening candidate was `c4cf9e2de0fdebdf7c96e09adf4dec761b48697a`. The prior S6-5 branch was verified on GitHub at `f0a950ef0af8472b977a80b90645d9de960885ab`. Its original closing is the starting record for every row below. [Opening candidate](https://github.com/eaglevisiondigital/revitalizedacademy/commit/c4cf9e2de0fdebdf7c96e09adf4dec761b48697a) · [S6-5 closing table and quoted output](https://github.com/eaglevisiondigital/revitalizedacademy/blob/f0a950ef0af8472b977a80b90645d9de960885ab/docs/engineering/scheduling-next6/s6-5-d10-booking-policy.md#closing-policy-completeness-table)

## Part 1. Verification before build

The database references in this table refer to `20261130202000_d10_booking_policy.sql` unless specified. S6-5's browser and database test lines are quoted as recorded. Its DB proof was established at `dfc7290` and its standalone permissions regression at `c4cf9e2`. [S6-5 prior-build verification](https://github.com/eaglevisiondigital/revitalizedacademy/blob/f0a950ef0af8472b977a80b90645d9de960885ab/docs/engineering/scheduling-next6/s6-5-d10-booking-policy.md#verification-against-the-s5-5-closing)

| Policy element | S6-5 closing and re-read on the opening candidate |
| --- | --- |
| (a) Instant host open blocks | S6-5 closed **VERIFIED FROM S5-5**. In the Round 12 rules migration, `scheduling_open_windows` evaluates a host's effective open blocks and `scheduling_can_edit_host` permits an authorized admin or a founder editing their own availability. D10 `scheduling_slots_for_actor` offers eligible `instant` slots. `scheduling_booking` writes `scheduled` and invokes `scheduling_confirm_booking`. Prior proof `✔ D10 accepts instant booking inside a host open block without a configured request deadline (708.8332ms)`. |
| (b) Pending outside-hours requests | S6-5 closed **VERIFIED FROM S5-5**. A free eligible slot outside an open block is offered as `request` when expiry is configured and the host offers open availability. The booking RPC stores `requested` and a private pending payload. `scheduling_calendar` excludes pending requests, and `scheduling_confirm_booking` generates the calendar projection and assigned follow-up after approval. Prior proof `✔ D10 request stays separate until its host approves, then generates one calendar entry and follow-up (463.481007ms)`. |
| (c) Host decision and booker state | S6-5 closed **VERIFIED FROM S5-5**. `scheduling_decide_request` checks the active host's identity, that host's request and the deadline. The request UI shows distinct pending, approved, declined and expired states. Prior proof `✔ D10 manual decline returns the slot and creates no calendar entry or follow-up (642.213631ms)` and `✔ booker sees approval and expiry and can return to open slots for the affected host (29.206419ms)`. Re-opened the hosted entry code for active hosts with `manage_bookers` as their only permission. The standalone auth adapter and request UI both rejected this permission combination. |
| (d) Website and native app notice | S6-5 closed **OPEN**. `scheduling_notify_request` creates the recipient-private request notification. The website polls the host's scoped request list, and the database trigger queues a delivery for registered devices. Prior proof `✔ D10 new request creates one private website notice and routes push only to the host’s registered device (32.101545ms)` and `✔ staff host receives a website request notice, can approve or decline, and can disable a structural booker (35.668019ms)`. The inherited architecture states “native client retry/sync and a working APNs/FCM delivery path were not demonstrated.” The repo's `notification-delivery` Edge function handles email and SMS. The native app enrollment caller, approved provider dispatch, and device delivery receipt remain unavailable. |
| (e) Configurable scheduled expiry | S6-5 closed **VERIFIED FROM S5-5** at the code level. `scheduling_expire_requests` handles the stored deadline and uses the decline routine. The migration calls `cron.schedule('rva-d10-expire-booking-requests','* * * * *','select private.scheduling_expire_requests()')` if the managed `cron.job` relation exists. Prior proof `✔ D10 expiry uses the configured deadline, releases the request slot, and directs the booker to open availability (312.572045ms)`. That test invokes the expiration function against a synthetic deadline. |
| (f) Structural coach eligibility, host controls, founder exception | S6-5 closed **BUILT THIS ROUND**. `scheduling_coach_bookers` uses active assignments. `scheduling_booker_is_eligible` and `scheduling_set_booker` enforce roster scope and the coach-specific founder exception server-side. Prior proof `✔ D10 rejects ineligible bookers at the coach RPC, honors the coach toggle, and allows both founders (390.330203ms)`, `✔ D10 grants a client an allowed call after verified membership and a current coach assignment (388.069019ms)`, and `✔ explicit coach approval tightens booker scope and preserves the structural rule and founder access (373.577053ms)`. `c4cf9e2` passed `✔ an authorized host can manage their bookers in the restricted scheduling workspace (31.603326ms)` with a fixture that could also book. Re-opened the host-only entry gap in row (c). |
| (g) Matching-length prep | S6-5 closed **VERIFIED FROM S5-5**. Slot listing and booking reserve `greatest(purpose.duration_minutes,purpose.buffer_before_minutes)` before the appointment in both modes. Prior proof `✔ D10 matching preparation blocks a 30-minute instant slot and a 60-minute request slot (615.815443ms)`. |
| (h1) Customizable meeting types | S6-5 closed **VERIFIED FROM S5-5**. `portal-scheduling-setup.js` includes editable coaching templates at 30 and 60 minutes, a 15-minute Meet and Greet, an editable 30-minute consultation, and a custom private meeting. Prior proof `✔ founder saves editable coaching, Meet and Greet, health consultation and private meeting templates as inactive purposes (456.53025ms)` and `✔ configured Meet and Greet and consultation lengths carry through slots and confirmed bookings (969.298535ms)` for 15-, 30- and 45-minute fixtures. Founders activate the purposes they want. An existing 20-minute legacy seeded purpose retains its configuration. |
| (h2) Bookable closers and tighter controls by tier | S6-5 closed **OPEN**. `20261130211614_d10_team_scheduling_hosts.sql` provides individual opt-in approval for explicitly provisioned staff `team` hosts. The opening `scheduling_hosts` FK requires `staff_access`. Prior proof `✔ provisioned team hosts apply individual booker approval to host lists, slots and bookings (2700.749726ms)` uses Senior Health Advocate, Manager, and Executive labels on synthetic staff. A verified advocate without staff access lacked a scheduling-only host identity route. Real approved roster, identity correspondences and organization tier settings still require the owners. |
| (h3) Monday–Saturday pattern | S6-5 closed **VERIFIED FROM S5-5**. The availability editor exposes all weekdays, and `scheduling_open_windows` checks weekday, local time zone, effective date range and exceptions. Prior proof `✔ Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date (866.704258ms)`. |
| Production expiry minutes | S6-5 closed **OPEN**. `private.scheduling_booking_policy.request_auto_decline_minutes` permits 30, 45 or 60 and remains unset by default. David and Justyn own the production value. Local fixtures use 30 and 45 and reject 35. |

## Parts 2 and 3. Build and local proof

- `4589e5c2a1c37dd36e4e8d1abe371dd50ab76def` admits an active host with the server's Boolean `manage_bookers` permission to the restricted portal. The request list, host actions and booker switches load. A host-only session cannot open booking, Calendar or My Work, or submit a project task through that workspace. A fixture approves a pending request and receives the website notice. The regression confirms that sign-out clears both data and controls. Before the fix the fixture failed on the entry authorization assertion. The first partial fix exposed Calendar via shared events, which the final version guards even on manual refresh and approval. [Restricted host workspace commit](https://github.com/eaglevisiondigital/revitalizedacademy/commit/4589e5c2a1c37dd36e4e8d1abe371dd50ab76def)
- `8755969591c92029a16731f534ec76ed5a2ab50b` adds an explicit scheduling-only `team` assignment for a current Health Advocate. It uses the managed advocate directory wherever it is present and the standalone registry for fixture/standalone operation. The managed directory takes precedence. Staff host rows retain the existing staff-account cascade. Advocate-host revocation immediately prevents slot offering, new booker decisions and approval via the database, including an already pending request. The scoped owner uses the same booking and request RPCs. The new path preserves the staff calendar link and routes supported non-staff hosts' request notices, confirmations and reminders to `/portal/scheduling.html`. The main website notice for this host is the scoped pending request UI. Existing member-inbox RLS still applies. [Scheduling-only host commit](https://github.com/eaglevisiondigital/revitalizedacademy/commit/8755969591c92029a16731f534ec76ed5a2ab50b)
- Only the approved database access holder can assign the scheduling host identity. For a verified user approved by the scheduling owner, the existing `public.scheduling_hosts` record uses `host_type='team'`, `identity_kind='advocate'`, a valid `time_zone`, and `require_booker_approval=true`. The authorized admin can configure that host's open windows through the existing scheduling configuration RPC. Authorized provisioning supplies each approved booker in `private.scheduling_booker_preferences`. A row may start disabled for the host to approve through the existing controls. The fixture proves a disabled booker sees no slot until approval, a different booker remains denied, and the host's own appointment appears on approval. Changes to purposes and availability keep the founder/admin configuration gate. The existing calendar status-management permission remains scoped to staff, while the new identity can read its own confirmed booking.
- The tracked Supabase schema fixture was restored into a disposable loopback PostgreSQL 17.10 database using the same `pgvector/pgvector:0.8.2-pg17` image as CI. The managed-directory test uses a local synthetic implementation of its checked interface. Those runs verify the application path and clearing in local fixtures.
- The new migration `20261130224709_d10_advocate_team_hosts.sql` follows both earlier D10 migrations. Forward SHA-256 `adacb846916903f54e8bedb9b57656f461e90b69b797b0e0bbf62e29ab655406`. Rollback SHA-256 `21abbb82151ffebe93f68107692169a6fa811b293a68d530d274ed7f2a07dd56`. The rollback refuses to erase a configured scheduling-only host identity. When no such identities remain, apply this rollback before the existing D10 rollbacks. Neither SQL file ran on a hosted project. [Migration](https://github.com/eaglevisiondigital/revitalizedacademy/blob/8755969591c92029a16731f534ec76ed5a2ab50b/supabase/migrations/20261130224709_d10_advocate_team_hosts.sql) · [Rollback](https://github.com/eaglevisiondigital/revitalizedacademy/blob/8755969591c92029a16731f534ec76ed5a2ab50b/supabase/rollbacks/20261130224709_d10_advocate_team_hosts.sql)

The 20–30 minute call-or-text follow-up remains a trained team practice. This change adds no workflow for it. The local cases use synthetic identities and locally configured 30- and 45-minute expiry values.

### Local output on the changed code head

`npm run test:backend`. Two targeted eligibility cases account for the increase from 277 to 279.

```text
Restored live baseline + forward migrations into an empty local database.
✔ D10 accepts instant booking inside a host open block without a configured request deadline (727.769703ms)
✔ D10 request stays separate until its host approves, then generates one calendar entry and follow-up (310.081506ms)
✔ D10 manual decline returns the slot and creates no calendar entry or follow-up (609.570715ms)
✔ D10 expiry uses the configured deadline, releases the request slot, and directs the booker to open availability (291.228088ms)
✔ D10 rejects ineligible bookers at the coach RPC, honors the coach toggle, and allows both founders (304.70096ms)
✔ D10 grants a client an allowed call after verified membership and a current coach assignment (415.782571ms)
✔ D10 matching preparation blocks a 30-minute instant slot and a 60-minute request slot (559.690123ms)
✔ D10 new request creates one private website notice and routes push only to the host’s registered device (30.488494ms)
✔ provisioned team hosts apply individual booker approval to host lists, slots and bookings (2744.741526ms)
✔ an explicitly provisioned Health Advocate can host without unrelated staff access (1145.660995ms)
✔ scheduling-only host assignments follow current managed advocate authority and preserve staff cascade (89.906969ms)
✔ configured Meet and Greet and consultation lengths carry through slots and confirmed bookings (947.060762ms)
✔ explicit coach approval tightens booker scope and preserves the structural rule and founder access (318.492182ms)
ℹ tests 279
ℹ pass 279
ℹ fail 0
ℹ skipped 0
```

`RVA_TEST_SCHEDULING_ROLLBACK=1 RVA_TEST_FILE=round12-scheduling-rules.test.cjs npm run test:backend`. The added safeguard accounts for 13 → 14.

```text
✔ advocate host rollback preserves existing scheduling-only host assignments (43.788466ms)
✔ team scheduling rollback refuses to erase an active explicit booker policy (5.136937ms)
✔ rollback in a populated local database archives Round 12 records and restores legacy configuration (48.484653ms)
ℹ tests 14
ℹ pass 14
ℹ fail 0
ℹ skipped 0
```

`npm run test:scheduling`. The newly covered host-only permission combination accounts for 120 → 121.

```text
✔ request-mode selection and receipt stay distinct from a confirmed appointment (43.435332ms)
✔ staff host receives a website request notice, can approve or decline, and can disable a structural booker (35.325379ms)
✔ booker sees approval and expiry and can return to open slots for the affected host (29.987324ms)
✔ a structurally eligible client enters the restricted scheduling workspace without advocate rights (46.480189ms)
✔ an authorized host can manage their bookers in the restricted scheduling workspace (56.453585ms)
✔ a host without booker access can approve requests and manage bookers in the restricted workspace (76.569559ms)
✔ Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date (810.134733ms)
✔ founder saves editable coaching, Meet and Greet, health consultation and private meeting templates as inactive purposes (299.006498ms)
ℹ tests 121
ℹ pass 121
ℹ fail 0
ℹ skipped 0
```

## Part 4. Hosted proof

MODE B. No hosted policy steps ran. The founder fixture's outside-hours request, website notification, host approval, calendar entry, follow-up and occupied prep slot remain unverified on preview. The native app maintainer owns the native enrollment, provider dispatch and registered-device receipt.

## Closing policy-completeness table

| Policy element | Closing state | Evidence or clearing owner |
| --- | --- | --- |
| (a) Instant host open blocks | VERIFIED FROM S6-5 | The original `D10 accepts instant booking inside a host open block without a configured request deadline` case stood on re-read. The changed code head passed the same case at `727.769703ms`. Founders set their own windows and authorized admins can set a host's windows. The new closer route does not grant shared scheduling configuration. |
| (b) Pending outside-hours requests | VERIFIED FROM S6-5 | The original `D10 request stays separate until its host approves, then generates one calendar entry and follow-up` case stood on re-read. The changed code head verified the pending calendar/to-do counts and their creation on approval at `310.081506ms`. |
| (c) Host decision and booker state | BUILT THIS ROUND | `4589e5c` passed `a host without booker access can approve requests and manage bookers in the restricted workspace`. The changed head also passed `D10 manual decline returns the slot and creates no calendar entry or follow-up` and `booker sees approval and expiry and can return to open slots for the affected host`. |
| (d) Website and native app notice | OPEN | The website and queue-routing proofs stand, including the registered test device queue and the host's notice in the restricted workspace. The native app and push integration maintainer owns the approved app's enrollment caller and provider dispatch. Return a fixture result correlating the same host notice, provider acknowledgment and observed device receipt ahead of expiry. This repository and provider record do not establish a delivery implementation or an approved app/provider integration to extend in this round. |
| (e) Configurable scheduled expiry | VERIFIED FROM S6-5 | The source still registers the per-minute implementation when managed pg_cron is present. `D10 expiry uses the configured deadline, releases the request slot, and directs the booker to open availability` passed in `291.228088ms` on the changed head. The preview database access holder owns managed registration/firing evidence. |
| (f) Coach structure, host controls, and founder exception | BUILT THIS ROUND | `4589e5c` fixes the host-only control path. The changed DB test enforces denied and permitted structural bookers, the host's toggle, audited switch, verified-client scope and both founders' coach access. Quoted DB and browser proof appears above. |
| (g) Matching-length prep for both modes | VERIFIED FROM S6-5 | `D10 matching preparation blocks a 30-minute instant slot and a 60-minute request slot` passed in `559.690123ms`. Slot listing suppresses the conflicts and both direct submissions return `SLOT_TAKEN`. |
| (h1) Customizable meeting types | VERIFIED FROM S6-5 | The editable template case and the 15-, 30- and 45-minute confirmation cases passed at `299.006498ms` and `947.060762ms`. The original S6-5 record links both sources. |
| (h2) Bookable closers and tighter controls by tier | OPEN | `8755969` closes the software gap for a verified advocate without a staff account, with independent opt-in roster and immediate managed authority revocation. Local positive and negative proof appears above. The scheduling owner and authorized staff access administrator own the approved closer roster, current managed identity matches and person-by-person tier/roster settings. They must supply those mappings and demonstrate the configured ranks and scopes. Titles on synthetic staff are not real roster evidence. The preview receipt for the additive migration also remains open. |
| (h3) Monday–Saturday pattern | VERIFIED FROM S6-5 | `Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date` passed in `810.134733ms`. |
| Production expiry minutes | OPEN | David and Justyn own the production selection of 30, 45, or 60 minutes for `private.scheduling_booking_policy.request_auto_decline_minutes`. It remains unset. |

Policy completeness remains open on native app delivery and the actual closer roster and tier settings. Hosted policy verification did not run, and the configuration remains under the unchanged founder/admin boundary.
