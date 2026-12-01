# S18-5 D10 booking policy

**MODE A: NOT PRODUCTION READY**

GitHub returned `a51a4f00c229375c6ad8835dae93aa49a1dcdc56` for `refs/pull/160/head` and `b1a693d0cb46c35830b2fe503182330df3c3b60d` for `refs/heads/codex/rva-sn17-5` from `git ls-remote origin refs/heads/codex/rva-sn17-5 refs/pull/160/head`. The S17-5 policy table carries the completed local evidence below. New S18-5 execution is identified by command and candidate or repair commit. [S17-5 source](https://github.com/eaglevisiondigital/revitalizedacademy/blob/b1a693d0cb46c35830b2fe503182330df3c3b60d/docs/engineering/scheduling-next17/s17-5-d10-booking-policy.md)

## Required evidence surfaces

S18-5 designated **LOCAL** for candidate source, migration configuration, isolated fixtures and the copy differential. It designated **HOSTED PREVIEW** for the candidate portal behavior, the approved closer roster, managed native push and managed expiry. The Netlify exact-head marker returned `connect=200 HTTP=200` on `6b0ed26456a14862ba9b02d2--revitalizedacademy.netlify.app`. The direct backend probe to `https://ferlxtisjxdvkjkgkqiy.supabase.co/rest/v1/` returned `curl: (56) CONNECT tunnel failed, response 403` and `connect=403 HTTP=000`. The Managed Cloud Environment admin owns restoring the direct backend route and confirming an origin response. Each hosted policy row requires the S18-2 step listed in the table. [S18-2 probe record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/codex/rva-sn18-2/docs/engineering/scheduling-next18/s18-2-gate.md)

## Policy-completeness table

| D10 element | Designated surface | Evidence and closing |
| --- | --- | --- |
| 1a. Instant open blocks, first come first served | LOCAL isolated DB. HOSTED PREVIEW steps 8–10. | **Local carried.** S17-5 quotes `D10 accepts the first instant booking inside a host open block`, with `instant`, `scheduled`, a single calendar entry and a follow-up. The conflicting booking returned `SLOT_TAKEN`. **Hosted diagnosed-and-owned.** The direct preview DB route and preview provider migration receipt are required for the index-backed hosted result. The Managed Cloud Environment admin owns direct access. S18-3 owns the receipt verification. |
| 1b. Outside-hours pending request | LOCAL isolated DB and UI. HOSTED PREVIEW step 19. | **Local carried.** Run B recorded `"mode":"request","before":{"status":"requested","calendar":0,"todos":0}`. The candidate UI contract distinguishes a request from a confirmed appointment. **Hosted diagnosed-and-owned.** S18-2 owns live evidence when direct access is restored. |
| 2a. Host approval | LOCAL isolated DB and UI. HOSTED PREVIEW steps 19–21. | **Local carried.** Run B recorded `"after":{"status":"scheduled","calendar":1,"todos":1},"approvalReplay":"same single calendar entry and follow-up"`. S12-5 recorded `late approval=auto_declined` and a manual decline with zero calendar and follow-up rows. **Hosted diagnosed-and-owned.** S18-2 owns approval, Team Calendar and My Work evidence when direct access is restored. |
| 2b. Website and native app push | LOCAL routing code and isolated DB. HOSTED PREVIEW step 20. | **Website and native queue locally evidenced.** Run B recorded `website.status=unread`, `appPush.provider=native`, `appPush.status=queued` and `noTokenDevice=missing_push_token`, with the same host on both routes. Candidate SQL routes `scheduling_booking_request` to `booking.host_user_id`, and the website refreshes with `window.setInterval(refreshVisible, 30_000)`. **Native delivery diagnosed-and-owned.** The existing generic sender dispatches email and Twilio, and the candidate portal/Edge scope exposes no native registrar caller, sender, or provider implementation. The native app and push integration maintainer owns the authenticated registrar, approved provider and device-token contract, delivery sender and receipt on an enrolled preview fixture. S18-2 owns the matching hosted website receipt after route restoration. |
| 2c. Manual call or text follow-up | LOCAL source. | **Team practice, carried.** The scoped candidate search below exited `1`, zero matches. The implemented request action calls `private.scheduling_notify_request(booking,'scheduling_booking_request')`. The system handles host decisions and scheduled expiry. |
| 3. D10-A, expiry at 45 minutes with return to open availability | LOCAL release SQL, prior installed-job fixture and UI. HOSTED PREVIEW step 23. | **Local configuration and mechanism carried.** The release migration sets `private.scheduling_booking_policy.request_auto_decline_minutes` to `45`, including a column default and check. `private.scheduling_request_timeout()` returned `45`. The installed scheduler fixture recorded `2026-12-01T12:44:59.000Z -> 0 (requested), 2026-12-01T12:45:00.000Z -> 1 (auto_declined), repeat -> 0`. The notice said `Pick an available time in the host's open blocks.` The link filtered to the same host and purpose's instant slots. **Hosted diagnosed-and-owned.** Preview database administration owns the managed registration, firing timing and return-path receipts. Direct route restoration is prerequisite. |
| 4. Oversight, coach toggle and founder access | LOCAL isolated DB and source. HOSTED PREVIEW step 16. | **Local carried.** S12-5 recorded `D10 rejects ineligible bookers at the coach RPC, honors the coach toggle, and allows both founders` and `D10 grants a client an allowed call after verified membership and a current coach assignment`. Ending the relationship revoked eligibility and the toggle generated an audit event. **Hosted diagnosed-and-owned.** S18-2 owns scoped fixture proof once direct access is restored. |
| 5. Equal-length prep buffer | LOCAL SQL and isolated DB. HOSTED PREVIEW step 22. | **Local carried.** The 30-minute instant fixture returned `SLOT_TAKEN` at `10:15` and accepted `10:30`. The 60-minute request fixture returned `SLOT_TAKEN` at `13:45` and accepted `14:00`. Instant mode uses `greatest(purpose.duration_minutes, coalesce(w.buffer_before_minutes,purpose.buffer_before_minutes))` and request mode uses `greatest(purpose.duration_minutes,purpose.buffer_before_minutes)`. **Hosted diagnosed-and-owned.** S18-2 owns the live boundary proof once direct access is restored. |
| 6a. Editable meeting types | LOCAL isolated DB and UI. HOSTED PREVIEW step 18. | **Local carried.** S12-2 recorded confirmed `coaching_30` at 30, `coaching_60` at 60, `meet_greet` at 15, `consult_short` at 30, `consult_long` at 45 and founder-only `private_planning` at 50. `20261201075104_scheduling_meet_and_greet_default.sql` sets 15 minutes for the untouched seed and preserves edited durations. **Hosted diagnosed-and-owned.** S18-2 owns the booking evidence once direct access is restored. |
| 6b. Bookable closers and roster control up the chain | LOCAL synthetic isolated DB and source. HOSTED PREVIEW step 18. | **Synthetic capability carried. Actual roster diagnosed-and-owned.** S12-5 recorded `configured team host rosters can narrow across synthetic closer tiers` and `an explicitly provisioned Health Advocate can host without unrelated staff access`. Scheduling ownership and the authorized staff access administrator own the approved roster, relationship and identity mapping, scoped permissions and preview read-back after direct access is restored. |
| 6c. Typical Monday–Saturday week | LOCAL UI and saved configuration. HOSTED PREVIEW step 4. | **Local carried.** S12-5 recorded `Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date`. The control orders weekdays `[1, 2, 3, 4, 5, 6, 0]`. Each host's saved windows determine open availability. **Hosted diagnosed-and-owned.** S18-2 owns the saved-window evidence once direct access is restored. |
| 7a. Per-window controls and availability copying | LOCAL SQL, isolated DB and UI. HOSTED PREVIEW steps 4–5. | **Controls locally carried. Copy fixed on S18-5 and diagnosed-and-owned on PR #160.** Prior checks include `window-specific timezone, buffers, and capacity agree in listing and booking and keep conflicts by name`, `weekly notices and horizons replace inherited limits without turning ineligible openings into requests` and `weekly and date-specific openings retain window limits, including zero, while closures omit them`. The live PR head failed the half-hour transition test. The handoff repair passed it. Scheduling Release Engineering owns approved integration and exact-head verification, followed by the hosted copy proof once direct access is restored. |
| 7b. Purpose fields, future-only changes, named conflicts, audit and capability with no windows | LOCAL SQL, isolated DB and UI. HOSTED PREVIEW steps 3–7, 14–16. | **Local carried.** Prior tests reported `named conflict warning blocks silent edits, supports cancel and requires confirmation of a new conflict` and `founder can clone, deactivate and reactivate data-backed purposes`. The fixture surfaced `person_name`, preserved `scheduled`, inserted `scheduling_config_audit` and returned `[]` with no windows. Tested purpose fields included duration, eligible hosts, permitted bookers, required participants, location or link, preparation, reminders and follow-up to-dos. **Hosted diagnosed-and-owned.** S18-2 owns corresponding fixture proof after route restoration. |
| Recorded appointment board, Kanban and My Work | LOCAL UI. HOSTED PREVIEW steps 11, 12 and 17. | **Local carried.** S12-5 reported `booked appointment renders in calendar list and Scheduled board for authorized staff and advocate` and `owner assigns a board task; advocate sees both sources in My Work and moves assigned tasks`. **Hosted diagnosed-and-owned.** S18-2 owns the placement and assignee proof once direct access is restored. |

The earlier installed-job and prep-buffer fixtures remain the local verification receipts. The North American and Lord Howe copy differential below is independently executed in S18-5. [S12-5 original checks](https://github.com/eaglevisiondigital/revitalizedacademy/blob/65651ca605bfc2c8376bf756be7c315c04864f39/docs/engineering/scheduling-next12/s12-5-d10-booking-policy.md) · [S12-2 original receipts and run F carry-forward](https://github.com/eaglevisiondigital/revitalizedacademy/blob/bf2a9e0243da91758f25eb1b49df58c75b726c2b/docs/engineering/scheduling-next12/s12-2-local-remainder.md)

## Candidate configuration and wiring

The scoped `git grep` for `manual follow.?up|20.?30.minute(s)?|20 to 30 minute(s)?|call or text` on `a51a4f0` across `portal/portal-scheduling-*.js`, `portal/scheduling.html` and the request/notification/window SQL exited `1`, zero matches. The separately scoped `git grep -nE 'register_my_device|push_delivery_jobs|FirebaseMessaging|PushManager|expo-notifications|OneSignal' a51a4f0 -- portal supabase/functions` also exited `1`, zero matches. The pinned isolated DB schema includes `public.register_my_device` and a member notification trigger that creates a native queue row. The exact candidate's `notification-delivery/index.ts:154` reads `result=job.channel==="email"?await sendResend(job):await sendTwilio(job);`. The native queue receipt proves routing to the host. Its own delivered device receipt is outstanding. [Fixture registrar](https://github.com/eaglevisiondigital/revitalizedacademy/blob/afed8496a80338aa81476397c75654c30f923e5a/supabase/baselines/2026-09-26/schema.sql#L12602)

The exact candidate read for D10-A and website refresh returned these lines. Both the initial expiry migration and the later booking-controls override calculate the deadline through the policy lookup. The managed job ticks every minute. Verified hosted timing requires the job and request timestamps on the preview project.

```text
git grep -nE 'request_auto_decline_minutes[[:space:]]*= 45|request_auto_decline_minutes set default 45|expires_at := current_time_at|rva-d10-expire-booking-requests|Pick an available time in the host|window.setInterval\(refreshVisible' a51a4f0 -- supabase/migrations/20261201073914_d10a_booking_request_timeout.sql supabase/migrations/20261201074308_scheduling_window_booking_controls.sql supabase/migrations/20261130202000_d10_booking_policy.sql supabase/migrations/20261201001949_d10_request_outcome_links.sql portal/portal-scheduling-requests.js
a51a4f0:portal/portal-scheduling-requests.js:237:    next.timer = window.setInterval(refreshVisible, 30_000);
a51a4f0:supabase/migrations/20261130202000_d10_booking_policy.sql:391:      else 'Pick an available time in the host''s open blocks.' end,
a51a4f0:supabase/migrations/20261130202000_d10_booking_policy.sql:488:    expires_at := current_time_at + make_interval(mins => request_window);
a51a4f0:supabase/migrations/20261130202000_d10_booking_policy.sql:719:    perform cron.schedule('rva-d10-expire-booking-requests','* * * * *','select private.scheduling_expire_requests()');
a51a4f0:supabase/migrations/20261201001949_d10_request_outcome_links.sql:16:      else 'Pick an available time in the host''s open blocks.' end,
a51a4f0:supabase/migrations/20261201073914_d10a_booking_request_timeout.sql:8:    request_auto_decline_minutes = 45
a51a4f0:supabase/migrations/20261201073914_d10a_booking_request_timeout.sql:16:  alter column request_auto_decline_minutes set default 45,
a51a4f0:supabase/migrations/20261201073914_d10a_booking_request_timeout.sql:19:    check (request_auto_decline_minutes = 45);
a51a4f0:supabase/migrations/20261201074308_scheduling_window_booking_controls.sql:377:    expires_at := current_time_at + make_interval(mins => request_window);
```

**Obsolete expiry choices.** The initial SQL `20261130202000_d10_booking_policy.sql:20` contains `request_auto_decline_minutes in (30,45,60)`. The forward rule `20261201073914_d10a_booking_request_timeout.sql` narrows it to 45. S17-5 identified the old choices in historical PR #160 entries for rounds 4–8 and the historical S4-5, S5-5, S6-5, S7-5, S8-5 and S9-5 records. Those entries are stale as policy direction. The exact original wording of the separate ten-scheduling-days item remains a named prior-task record gap, held by the submitter and DT. The effective per-window horizon control and D10-A are evidenced independently. [S17-5 historical locations](https://github.com/eaglevisiondigital/revitalizedacademy/blob/b1a693d0cb46c35830b2fe503182330df3c3b60d/docs/engineering/scheduling-next17/s17-5-d10-booking-policy.md) · [S13-5 horizon record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/288ce706bb398985c12c9d6d2ebaafbf515d8d38/docs/engineering/scheduling-next13/s13-5-d10-booking-policy.md)

## Availability-copy differential

S17-5 closed copy as **diagnosed-and-fixed on the handoff and diagnosed-and-owned for the refreshed candidate**. Its source port was `d4b82d8bb00321b90414a25496168979a2352c1b` (from S16-5 repair `fb9e9722347862352cf5f214cb360a9abf802827`), with half-hour fixture `c820ed5aaa07a0ae6c195727502e3ca57ee946ba`. This handoff independently checked the exact candidate using that fixture and then carried both changes onto `codex/rva-sn18-5` as `0f117b722cf28fe8e984e02b9ee305abe497f575` and `1b8827fe66a725824dc7eaa68650913a137ad6ed`.

The original application source applied the Chicago host time zone to both endpoints when copying a Lord Howe window through its 30-minute clock change. The repair uses `row.time_zone || zone` for the wall-time shift and clips the result to the destination day. The fixture covers keeping the original window, maximum bookings `2` and explicit minimum notice `0`.

```text
# From the clean a51a4f0 worktree before applying the repair.
git show c820ed5:tests/staff-scheduling-setup.cjs > /workspace/work/sn18-5-evidence/copy-fixtures.cjs
NODE_PATH=/workspace/revitalizedacademy/node_modules node --test --test-name-pattern='half-hour repeated window boundary' /workspace/work/sn18-5-evidence/copy-fixtures.cjs
exit 1
✖ availability copy keeps the host-day selection and a half-hour repeated window boundary
ℹ tests 1
ℹ pass 0
ℹ fail 1
ℹ skipped 0
actual:   ['2027-04-03T14:35:00.000Z','2027-04-03T14:45:00.000Z','America/Chicago',2,0]
expected: ['2027-04-03T14:35:00.000Z','2027-04-03T15:15:00.000Z','Australia/Lord_Howe',2,0]

# From local repair head 1b8827f.
NODE_PATH=/workspace/revitalizedacademy/node_modules node --test tests/staff-scheduling-setup.cjs
exit 0
✔ copy day and week preserve each opening time zone across different daylight transitions
✔ copying an opening into a repeated local hour keeps both endpoints and booking controls
✔ copy preview and save preserve wall time across the opening zone clock change
✔ mixed-zone copying preserves the existing window past the destination day boundary
✔ availability copy keeps the host-day selection and a half-hour repeated window boundary
ℹ tests 14
ℹ pass 14
ℹ fail 0
ℹ skipped 0

git diff --exit-code b1a693d 1b8827f -- portal/portal-scheduling-setup.js tests/staff-scheduling-setup.cjs
exit 0, empty stdout
git diff --exit-code a51a4f0 1b8827f -- supabase
exit 0, empty stdout
```

**Diagnosed-and-fixed on S18-5.** Release Engineering owns integration of the two ported commits on the scheduling candidate after approval, followed by a fresh exact-head preview and the hosted checks. The independently verified code package lives on S18-5. [Prior repair and fixture](https://github.com/eaglevisiondigital/revitalizedacademy/blob/b1a693d0cb46c35830b2fe503182330df3c3b60d/docs/engineering/scheduling-next17/s17-5-d10-booking-policy.md#availability-copy)

## Policy-facing application regression

The following run used the S18-5 repair head `1b8827f` and local UI fixtures. It covered the interaction of the changed founder setup with booking, availability, approval, expiry links, calendar and task views. The broad application command was stopped in favor of this policy-facing test list while S18-4 ran the exact-candidate suites.

```text
NODE_PATH=/workspace/revitalizedacademy/node_modules node --test tests/advocate-booking.cjs tests/round12-calendar-and-project-tasks.cjs tests/rva-r12-scheduling-session.cjs tests/staff-availability-board.cjs tests/staff-scheduling-setup.cjs tests/staff-session-runtime.cjs tests/post-logout-module-guards.cjs
exit 0
✔ request-mode selection and receipt stay distinct from a confirmed appointment
✔ staff host receives a website request notice, can approve or decline, and can disable a structural booker
✔ expiry notification link opens the fresh booking page filtered to instant slots
✔ owner assigns a board task; advocate sees both sources in My Work and moves assigned tasks
✔ staff can switch between calendar list and status board, including unscheduled requests
✔ availability copy keeps the host-day selection and a half-hour repeated window boundary
ℹ tests 51
ℹ pass 51
ℹ fail 0
ℹ skipped 0
```
