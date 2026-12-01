# S12-5 D10 booking policy

**MODE L: NOT PRODUCTION READY**

Candidate under review `93be693f7890cf553fb70293ca43dcef34361ead`. The S12-5 branch adds a synthetic local regression for the unchanged application and SQL at that candidate. The [S11-5 policy report](https://github.com/eaglevisiondigital/revitalizedacademy/blob/20fa4d6256319bebc143cd83620a22e41aef21ea/docs/engineering/scheduling-next11/s11-5-d10-booking-policy.md) supplies the starting table and previously closed local evidence.

## Required surfaces

LOCAL covers source inspection, SQL configuration installed in a disposable loopback PostgreSQL database, and local synthetic database or frontend fixtures. HOSTED PREVIEW is required for actual portal and device delivery, approval, founder and advocate fixture behavior, and managed scheduler execution. The release migration was restored in loopback to read the production configuration in its shipped form.

S12-2 recorded PR #160 deploy `6b0e7d6e8dbb5c8f46eb8ffa` for this exact head with `"state":"error","published_at":null,"context":"deploy-preview"`. The build receipt therefore remains unavailable at this head. The direct preview Supabase probe returned `curl: (56) CONNECT tunnel failed, response 403`, `http_code=000`, and `http_connect=403`. Managed Cloud Environment administration owns restoring the direct route. The preview publication depends on existing David action-board item 11, the Netlify Builds > Deploy Previews variable binding and PR #160 preview rebuild. Hosted policy steps remain gate-blocked. [Netlify deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa)

## Policy-completeness table

| Element and required surface | Observed evidence and closing |
| --- | --- |
| 1a. Instant open blocks, first come first served. LOCAL DB. HOSTED PREVIEW 8–10. | **Closed locally on the carried finding.** The current fixture reported `D10 accepts the first instant booking inside a host open block`. It asserts mode `instant`, first booking `scheduled`, one Calendar item and one follow-up, and a second booking refused `SLOT_TAKEN`. S12-3 carries the migration and index finding. Hosted steps await the published candidate and preview DB route. |
| 1b. Outside-hours requests land pending. LOCAL DB and UI. HOSTED PREVIEW 19. | **Closed locally.** `D10 request stays separate until its host approves, then generates one calendar entry and follow-up` asserts a free 14:00 outside-hours slot is `request`, starts `requested` and creates zero Calendar or follow-up records. The new timing test retains separately approved, due, late-approval and later-requested fixtures and verifies they stay separate until the assigned host or job resolves each. `request-mode selection and receipt stay distinct from a confirmed appointment` is the carried local UI behavior. Hosted slot and request proof remains gate-blocked. |
| 2a. Host decision and booker status. LOCAL DB and UI. HOSTED PREVIEW 19–21. | **Closed locally with new idempotency and deadline controls.** The assigned host approved the control twice, leaving one Calendar item and one follow-up, and an approval at the deadline produced `auto_declined` with neither. The carried tests preserve `D10 manual decline returns the slot and creates no calendar entry or follow-up` and the host decision screen. Hosted approval and generated artifacts remain gate-blocked. |
| 2b. Website and app native notification. LOCAL source and DB. HOSTED PREVIEW 20. | **Website notice and native queue closed locally, native sender and delivery diagnosed-and-owned.** The local test `D10 new request creates one private website notice and routes push only to the host’s registered device` checks recipient and queue routing. The committed S11-5 fixture report records an unread host notice, a host device job at `queued` with `attempt_count:0` and `sent_at:null`, and a second device job at `blocked` with `missing_push_token`. The exact source checks below locate the website poll, registration RPC and queue. The portal renders a host notice for a pending request and checks again every 30 seconds while the workspace is active. The native application registrar and delivery worker remain named gaps. The app/push integration maintainer owns supplying the authenticated app registrar, the approved provider and token protocol, linking the native sender to the queue, and recording the device receipt for the same request as the website notice. Both hosted delivery receipts remain gate-blocked. |
| 2c. Manual 20–30-minute follow-up. LOCAL source. | **Closed as team practice.** The scoped source search below exits 1 with no matching lines. The request insert calls `private.scheduling_notify_request(booking,'scheduling_booking_request')`. Status outcomes use the host decision and scheduled expiry mechanisms. No scheduler rule initiates the booker's manual call or text. |
| 3. D10-A 45-minute auto-decline and return to open slots. LOCAL installed configuration, job and return-path UI. HOSTED PREVIEW 23. | **Closed locally at the ruled value.** Installed `private.scheduling_booking_policy.request_auto_decline_minutes = 45` and accessor `private.scheduling_request_timeout() = 45`. The new controlled-clock test calls the installed `private.scheduling_expire_requests()` against independently created deadlines. It distinguishes requested, approved and expired records, checks the unchanged stored deadline and DB-clock decline timestamp, and verifies the same-host and purpose return link plus an instant slot. `expiry notification link opens the fresh booking page filtered to instant slots` and `request outcome links select the original purpose and host and show only instant slots` corroborate the local return path. Preview database administration owns confirming the managed cron registration and hosted firing and return path once the gate clears. |
| 4. Coach oversight, host toggle and both founders' coach access. LOCAL DB and source. HOSTED PREVIEW 16. | **Closed locally on the carried finding.** The current local test reported `D10 rejects ineligible bookers at the coach RPC, honors the coach toggle, and allows both founders` and `D10 grants a client an allowed call after verified membership and a current coach assignment`. `private.scheduling_coach_bookers` selects only active coach assignments and active contacts/referral records. The active-assignment local fixture removes eligibility when ending the assignment. Coach RPC checks disable and re-enable scope and record the toggle in the audit, while both founder fixtures book the coach. Hosted access remains gate-blocked. |
| 5. Equal-length prep default for every host. LOCAL SQL and DB. HOSTED PREVIEW 22. | **Closed locally on the S11-5 boundary proof.** The candidate's instant path uses `greatest(purpose.duration_minutes, coalesce(w.buffer_before_minutes,purpose.buffer_before_minutes))`; request uses `greatest(purpose.duration_minutes,purpose.buffer_before_minutes)`. S11-5's 30-minute instant fixture rejected the 10:15 overlap with `SLOT_TAKEN` and admitted 10:30 at the edge. Its 60-minute request fixture rejected 13:45 with `SLOT_TAKEN` and admitted 14:00 at the edge. The current exact app and SQL source match the prior exercised candidate and the local regression `D10 matching preparation blocks a 30-minute instant slot and a 60-minute request slot` completes the matching source check. Hosted boundary proof is gate-blocked. |
| 6a. Editable meeting types. LOCAL DB and UI. HOSTED PREVIEW 18. | **Closed locally on the carried finding.** S11-5 ran scheduled bookings at coaching 30 and 60, Meet and Greet 15, consultation 30 and 45, and a founder-private custom 75 minutes. The local frontend re-observed `founder saves editable coaching, Meet and Greet, health consultation and private meeting templates as inactive purposes`. Forward migration `20261201075104_scheduling_meet_and_greet_default.sql` updates the untouched 20-minute historic seed to 15 and preserves staff-edited durations through the audit predicate. Hosted per-type receipts remain gate-blocked. |
| 6b. Bookable closer population and narrowing control. LOCAL DB and source. HOSTED PREVIEW 18. | **Synthetic ability closed locally, actual roster diagnosed-and-owned.** `configured team host rosters can narrow across synthetic closer tiers` and `an explicitly provisioned Health Advocate can host without unrelated staff access` exercise synthetic senior advocate, manager and executive tiers with narrowing explicit grants. The per-host controls stay tied to authorization. Scheduling ownership and the authorized staff access administrator own supplying and configuring the signed-off actual closer role and permission roster, then recording preview behavior against it. |
| 6c. Monday–Saturday typical week. LOCAL UI and configuration. HOSTED PREVIEW 4. | **Closed locally on the carried finding.** Current UI: `Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date`. Weekly configuration orders day choices `[1, 2, 3, 4, 5, 6, 0]`; founder-selected windows drive actual days. Hosted weekly view remains gate-blocked. |
| 7a. Weekly/date-specific time zone, max bookings, prep/after buffers, minimum notice, horizon and copy. LOCAL SQL, DB and UI. HOSTED PREVIEW 4–5. | **Closed locally at the candidate.** `93be693` carries the S10-5 controls in `20261201074308_scheduling_window_booking_controls.sql`, which persists limit fields on both rule and exception, resolves priority windows, and uses `private.scheduling_window_under_capacity` in slot listing and booking. Current output includes `window-specific timezone, buffers, and capacity agree in listing and booking and keep conflicts by name`, `weekly notices and horizons replace inherited limits without turning ineligible openings into requests` and `weekly and date-specific openings retain window limits, including zero, while closures omit them`. The exact interim statement about the next ten scheduling days has the named record gap below. Hosted per-window exercises remain gate-blocked. |
| 7b. Full purpose fields, future-only changes, named conflicts, audit, and capability without active windows. LOCAL SQL, DB and UI. HOSTED PREVIEW 3–7 and 14–16. | **Closed locally on the carried design.** The founder form carries duration, eligible hosts and bookers, participants, format and link, preparation, reminders and follow-up fields. The window fixture asserts the affected booking's `person_name`, explicit acknowledgment, unchanged `scheduled` status, and `scheduling_config_audit` update. The empty-capability synthetic host lists `[]`. Current local UI: `named conflict warning blocks silent edits, supports cancel and requires confirmation of a new conflict` and `founder can clone, deactivate and reactivate data-backed purposes`. Hosted config, named conflict and audit proof remain gate-blocked. |

The recorded appointment board, task Kanban and combined My Work scope is **closed locally**. The focused LOCAL frontend run reported `booked appointment renders in calendar list and Scheduled board for authorized staff and advocate` and `owner assigns a board task; advocate sees both sources in My Work and moves assigned tasks`. S12-2 tracks the HOSTED PREVIEW evidence for steps 11, 12 and 17.

Policy completeness remains open on hosted behavior, native app delivery, and actual closer roster and permission configuration.

## Exact source and record reads

- D10-A release SQL `supabase/migrations/20261201073914_d10a_booking_request_timeout.sql` sets `request_auto_decline_minutes = 45`, `alter column request_auto_decline_minutes set default 45`, and `check (request_auto_decline_minutes = 45)`. In `20261201074308_scheduling_window_booking_controls.sql`, booking computes `expires_at := current_time_at + make_interval(mins => request_window)`. `20261130202000_d10_booking_policy.sql` installs `cron.schedule('rva-d10-expire-booking-requests','* * * * *','select private.scheduling_expire_requests()')` where `cron.job` exists. The job filters `b.status = 'requested' and b.request_expires_at <= statement_timestamp()`. The one-minute registration is separate from the exact deadline eligibility. The production migration remains unapplied in this round.
- Website notice routing in `supabase/migrations/20261201001949_d10_request_outcome_links.sql` selects `case when p_event = 'scheduling_booking_request' then booking.host_user_id else booking.advocate_user_id end`. The [pinned baseline](https://github.com/eaglevisiondigital/revitalizedacademy/blob/afed8496a80338aa81476397c75654c30f923e5a/supabase/baselines/2026-09-26/schema.sql#L12602) has `public.register_my_device`, supported provider labels `native`, `firebase`, `apns`, `goodbarber`, `webpush` and `other`, and `private.queue_push_delivery()`. The `queue_push_delivery_trigger` is `AFTER INSERT ON member_notifications`. The device join uses `d.user_id=new.user_id and d.revoked_at is null`. `git grep -nE 'register_my_device|push_delivery_jobs|FirebaseMessaging|serviceWorker|PushManager' 93be693 -- portal supabase/functions` returned no output, exit 1. `supabase/functions/notification-delivery/index.ts:154` dispatches `result=job.channel==="email"?await sendResend(job):await sendTwilio(job);`. The in-tab portal uses `rpc("list_requests")`, filters to the current host and pending actionable requests, constructs the request-count notice, and runs `window.setInterval(refreshVisible, 30_000)` in `portal/portal-scheduling-requests.js`. This evidence establishes local website behavior and queueing with a named gap before native app delivery.
- The source check `git grep -nEi 'manual follow.?up|20.?30.minute(s)?|20 to 30 minute(s)?|call or text' 93be693 -- portal/portal-scheduling-requests.js portal/portal-scheduling-setup.js supabase/migrations/20261130202000_d10_booking_policy.sql supabase/migrations/20261130224709_d10_advocate_team_hosts.sql supabase/migrations/20261201001949_d10_request_outcome_links.sql supabase/migrations/20261201074308_scheduling_window_booking_controls.sql` returned no output, exit 1.
- Superseded open-choice wording remains in the historical S9-5 (`e733854a92`), S8-5 (`cf327e19f8`), S7-5 (`2895a50fa5`), S6-5 (`f0a950ef0a`), S5-5 (`9487dcbfd4`) and S4-5 (`b1bc55e5af`) records carried by S11-5. The older pinned forward migration contains `request_auto_decline_minutes in (30,45,60)` as history. The current, installed constraint narrows that history to 45. The current candidate source search in the scheduling policy docs, portal and migration scope for `next (10|ten) scheduling days|90.days|30/45/60` returned no output, exit 1.
- **Named record gap.** The exact stand-alone statement that the ruled value was windowed to the next ten scheduling days, replacing the prior 90, remains with the historical task submitter and DT in the scheduling task record per [S11-1's establishment](https://github.com/eaglevisiondigital/revitalizedacademy/blob/6338445de5ea5adf1058d9b30e8c57641bbf5e89/docs/engineering/scheduling-next11/s11-1-establishment.md). The attachment establishes the stated distinction. The executable 45-minute setting has no inferred scheduling-day scope.

## Local execution evidence

The branch regression calls the installed job against the same executable code and migration tree as PR #160, using PostgreSQL 17.10 on isolated loopback port 25445. The test manipulates only the PostgreSQL process clock through a fixture file and an isolated container-local `libfaketime` preload. The branch test verifies the database clock before each transition. It leaves the request expiry values written by the real booking RPC unchanged. The existing regression's direct due-date state-transition fixture contributes no clock-boundary evidence.

The fixture run initially fell back to wall time because the atomic clock-file replacement inherited the shell's private file permissions. The branch test now preserves the clock file's mode across replacements. The isolated container could then read each fixture timestamp. Synthetic IDs in this run refer only to generated loopback records.

```sh
runtime=/workspace/work/rva-sn12-5-evidence
PATH="$runtime/bin:$PATH" TMPDIR="$runtime/tmp" RVA_TEST_PGPORT=25445 \
  RVA_TEST_FAKE_CLOCK_FILE="$runtime/clock" RVA_TEST_FILE=d10-scheduling-policy.test.cjs npm run test:backend
```

This command uses a loopback-only Docker PostgreSQL instance initialized without the clock preload, then restarted with UTC, `FAKETIME_ONLY_CMDS=postgres`, `FAKETIME_NO_CACHE=1` and `FAKETIME_DONT_FAKE_MONOTONIC=1`. The temporary `psql` wrapper runs the container's PostgreSQL client against its loopback service, with the runner's staging directory mounted read-only.

```text
Restored live baseline + forward migrations into an empty local database.
✔ D10 accepts the first instant booking inside a host open block (2707.171345ms)
✔ D10 request stays separate until its host approves, then generates one calendar entry and follow-up (1347.459328ms)
✔ D10 manual decline returns the slot and creates no calendar entry or follow-up (2071.026682ms)
✔ D10-A uses the installed 45-minute deadline, releases the request slot, and directs the booker to open availability (1285.925363ms)
ℹ private.scheduling_booking_policy.request_auto_decline_minutes = 45
✔ D10-A job distinguishes approved, due, and later requests at the 45-minute boundary (2917.146363ms)
ℹ config=45; submitted=2026-12-01T09:48:43.000Z; deadline=2026-12-01T10:33:43.000Z; job before=0; at deadline=1; at second deadline=1
ℹ job target=153e8bd8-11d8-4f9e-b212-30ce215957ff; late approval=auto_declined; approved control=scheduled (one Calendar item, one follow-up); later control=requested until 2026-12-01T10:33:44.000Z; return=/portal/scheduling.html?open=1&purpose=70bae8a4-1d71-405e-96f2-5da3c984d980&host=10520bd0-9715-4880-9888-503365fd30c1
✔ window-specific timezone, buffers, and capacity agree in listing and booking and keep conflicts by name (7588.720692ms)
✔ weekly notices and horizons replace inherited limits without turning ineligible openings into requests (3140.351006ms)
✔ D10 rejects ineligible bookers at the coach RPC, honors the coach toggle, and allows both founders (1735.67912ms)
✔ D10 grants a client an allowed call after verified membership and a current coach assignment (1262.964725ms)
✔ D10 matching preparation blocks a 30-minute instant slot and a 60-minute request slot (3422.665715ms)
✔ D10 new request creates one private website notice and routes push only to the host’s registered device (512.054359ms)
✔ provisioned team hosts apply individual booker approval to host lists, slots and bookings (7333.933962ms)
✔ configured team host rosters can narrow across synthetic closer tiers (9265.588369ms)
✔ an explicitly provisioned Health Advocate can host without unrelated staff access (2236.773011ms)
✔ scheduling-only host assignments follow current managed advocate authority and preserve staff cascade (80.227587ms)
✔ configured Meet and Greet and consultation lengths carry through slots and confirmed bookings (4082.538289ms)
✔ explicit coach approval tightens booker scope and preserves the structural rule and founder access (1838.242153ms)
ℹ tests 17
ℹ suites 0
ℹ pass 17
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 52943.089865
```

`node --test tests/staff-scheduling-setup.cjs tests/advocate-booking.cjs`

```text
✔ request-mode selection and receipt stay distinct from a confirmed appointment (97.327608ms)
✔ expiry notification link opens the fresh booking page filtered to instant slots (49.455013ms)
✔ request outcome links select the original purpose and host and show only instant slots (160.497947ms)
✔ request outcome links for unlisted purposes or hosts wait for a new selection (122.376587ms)
✔ Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date (1542.9077ms)
✔ founder saves editable coaching, Meet and Greet, health consultation and private meeting templates as inactive purposes (517.777814ms)
✔ weekly and date-specific openings retain window limits, including zero, while closures omit them (414.280891ms)
✔ named conflict warning blocks silent edits, supports cancel and requires confirmation of a new conflict (408.493592ms)
✔ founder can clone, deactivate and reactivate data-backed purposes (603.822949ms)
ℹ tests 24
ℹ pass 24
ℹ fail 0
ℹ skipped 0
```

`node --test tests/round12-calendar-and-project-tasks.cjs tests/staff-availability-board.cjs`

```text
✔ booked appointment renders in calendar list and Scheduled board for authorized staff and advocate (603.975381ms)
✔ owner assigns a board task; advocate sees both sources in My Work and moves assigned tasks (298.485842ms)
✔ booking rejects a blocked time and saves an available booking through the existing workflow (416.458909ms)
✔ staff can switch between calendar list and status board, including unscheduled requests (237.717223ms)
ℹ tests 4
ℹ suites 0
ℹ pass 4
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 1252.841223
```
