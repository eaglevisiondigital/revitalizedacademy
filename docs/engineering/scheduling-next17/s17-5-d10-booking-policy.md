# S17-5 D10 booking policy

**MODE L: NOT PRODUCTION READY**

The PR #160 candidate reviewed for this handoff is `a51a4f00c229375c6ad8835dae93aa49a1dcdc56`, based on `bb35770b986bfd8a01601103818adabda407f8ca`. GitHub read-back returned `a51a4f00c229375c6ad8835dae93aa49a1dcdc56` for both `refs/heads/codex/rva-r12-6` and `refs/pull/160/head`. The next16 policy record was read from GitHub branch `codex/rva-sn16-5` at `c61e13e5b84333d29e5ce055818c1d1294ee72a6`. The record below carries its completed local rows, verifies source continuity on the refreshed candidate, and contains a fresh availability-copy differential. [S16-5 policy table](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c61e13e5b84333d29e5ce055818c1d1294ee72a6/docs/engineering/scheduling-next16/s16-5-d10-booking-policy.md)

## Evidence surfaces

Before verification, this handoff designated **LOCAL** for source and configuration, the existing isolated database and UI receipts, and the new copy differential. It designated **HOSTED PREVIEW** for portal behavior, approved roster, native delivery and managed expiry. The hosted rows below refer to S17-2's step numbers. All of their required hosted behavior remains reachability-blocked. The 45-minute production release configuration is read from the local forward SQL scheduled for release. Its deployed operation requires a managed receipt.

S17-2 read Netlify deploy `6b0ec55d77d6525df715d7a1`, `review_id: 160`, `state: "ready"`, `published_at: null`, `commit_ref: "93be693f7890cf553fb70293ca43dcef34361ead"`. The named preview permalink `6b0ec55d77d6525df715d7a1--revitalizedacademy.netlify.app` returned `connect=403 HTTP=000` and no build-receipt bytes. The direct preview Supabase probe returned `curl: (56) CONNECT tunnel failed, response 403` and `connect=403 HTTP=000`. David owns adding the exact current PR #160 preview host to the allowed domains and publishing the environment settings. The Managed Cloud Environment admin owns restoring the direct preview Supabase route. No D10 hosted step ran. The prior DT read-back recorded the marker `{"head":"93be693f7890cf553fb70293ca43dcef34361ead","projectRef":"ferlxtisjxdvkjkgkqiy"}`. The current route did not return that marker in this run. [S17-2 MODE L gate record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/e05d0d9445b9db06b95501593e0aa96d1d38640a/docs/engineering/scheduling-next17/s17-2-gate.md)

## Policy-completeness table

| Element and designated surface | Quoted evidence and closing |
| --- | --- |
| 1a. Instant open blocks, first come first served. **LOCAL** isolated DB. **HOSTED PREVIEW** steps 8–10. | **Closed locally, carried.** S12-5's `D10 accepts the first instant booking inside a host open block` yielded `instant`, `scheduled`, one Calendar entry and one follow-up. The duplicate returned `SLOT_TAKEN`. S17-3 recorded the separate local contention proof and the route-blocked hosted index receipt. [S17-3 receipt](https://github.com/eaglevisiondigital/revitalizedacademy/tree/f82a5278fda6d148523f9815954e6ab6e9716378/docs/engineering/scheduling-next17) |
| 1b. Outside-hours request remains pending. **LOCAL** isolated DB and UI. **HOSTED PREVIEW** step 19. | **Closed locally, carried.** S12-2 run B recorded `"mode":"request","before":{"status":"requested","calendar":0,"todos":0}`. The UI check reported `request-mode selection and receipt stay distinct from a confirmed appointment`. |
| 2a. Host approval and booker state. **LOCAL** isolated DB and UI. **HOSTED PREVIEW** steps 19–21. | **Closed locally, carried.** Run B recorded `"after":{"status":"scheduled","calendar":1,"todos":1},"approvalReplay":"same single calendar entry and follow-up"`. S12-5 recorded `late approval=auto_declined`. Its manual decline released the slot with zero Calendar and follow-up rows. |
| 2b. Host website notification and native app push. **LOCAL** source and isolated DB. **HOSTED PREVIEW** step 20. | **Website and native queue closed locally, carried. Native delivery diagnosed-and-owned.** Run B recorded `website.status=unread`, `appPush.provider=native`, `appPush.status=queued`, and `noTokenDevice=missing_push_token`, with both channels addressed to the same host. The portal refreshes using `window.setInterval(refreshVisible, 30_000)`. The native app and push integration maintainer owns the authenticated app registrar, approved provider and token contract, queue sender, and delivered device receipt paired with that request's website notice. |
| 2c. Manual 20–30 minute follow-up. **LOCAL** source. | **Closed as team practice, carried.** The S12-5 and S15-5 source searches exited `1` with zero matches for `manual follow.?up\|20.?30.minute(s)?\|20 to 30 minute(s)?\|call or text`. The booking path calls `private.scheduling_notify_request(booking,'scheduling_booking_request')`. The system performs host decisions and scheduled expiry. |
| 3. D10-A at 45 minutes, with return to open availability. **LOCAL** forward configuration, installed-job fixture and UI. **HOSTED PREVIEW** step 23. | **Configuration and mechanism closed locally, carried.** The named setting `private.scheduling_booking_policy.request_auto_decline_minutes` and `private.scheduling_request_timeout()` both returned `45`. The installed `private.scheduling_expire_requests()` job returned `2026-12-01T12:44:59.000Z -> 0 (requested), 2026-12-01T12:45:00.000Z -> 1 (auto_declined), repeat -> 0` in run F. The notice said `Pick an available time in the host's open blocks.` The link selected that host and purpose's instant slots. Preview database administration owns a managed registration, timing and return-path receipt once its direct route is restored. |
| 4. Coach oversight, host toggle and both founders' access to any coach. **LOCAL** isolated DB and source. **HOSTED PREVIEW** step 16. | **Closed locally, carried.** S12-5 recorded `D10 rejects ineligible bookers at the coach RPC, honors the coach toggle, and allows both founders` and `D10 grants a client an allowed call after verified membership and a current coach assignment`. Ending the relationship revoked eligibility. The toggle left an audit event. |
| 5. Equal-length minimum prep buffer for every host. **LOCAL** SQL and isolated DB. **HOSTED PREVIEW** step 22. | **Closed locally, carried.** Run F and S11-5 rejected a 30-minute instant fixture at `10:15` with `SLOT_TAKEN` and accepted `10:30`. They rejected a 60-minute request fixture at `13:45` with `SLOT_TAKEN` and accepted `14:00`. The active window SQL uses `greatest(purpose.duration_minutes, coalesce(w.buffer_before_minutes,purpose.buffer_before_minutes))` for instant mode and `greatest(purpose.duration_minutes,purpose.buffer_before_minutes)` for requests. |
| 6a. Editable meeting types. **LOCAL** isolated DB and UI. **HOSTED PREVIEW** step 18. | **Closed locally, carried.** S12-2 recorded confirmed `coaching_30` at 30, `coaching_60` at 60, `meet_greet` at 15, `consult_short` at 30, `consult_long` at 45 and a founder-only custom `private_planning` at 50. `20261201075104_scheduling_meet_and_greet_default.sql` applies 15 minutes to the untouched seed and retains edited durations. |
| 6b. Bookable closers and increasing roster control up the chain. **LOCAL** synthetic isolated DB and source. **HOSTED PREVIEW** step 18. | **Synthetic capability closed locally, carried. Actual roster diagnosed-and-owned.** S12-5 recorded `configured team host rosters can narrow across synthetic closer tiers` and `an explicitly provisioned Health Advocate can host without unrelated staff access`. Scheduling ownership and the authorized staff access administrator own the actual closer roster and relationships, identity mapping, scoped permissions and approved preview read-back. |
| 6c. Typical Monday–Saturday availability. **LOCAL** UI and configuration. **HOSTED PREVIEW** step 4. | **Closed locally, carried.** S12-5 reported `Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date`. The control orders weekdays `[1, 2, 3, 4, 5, 6, 0]`. A host's saved windows determine open days. |
| 7a. Per-window time zone, maximum bookings, buffers, minimum notice, horizon and copying. **LOCAL** SQL, isolated DB and founder form. **HOSTED PREVIEW** steps 4–5. | **Persisted controls closed locally, carried. Copy diagnosed-and-fixed on the handoff and diagnosed-and-owned for the refreshed candidate.** S12-5 recorded `window-specific timezone, buffers, and capacity agree in listing and booking and keep conflicts by name`, `weekly notices and horizons replace inherited limits without turning ineligible openings into requests`, and `weekly and date-specific openings retain window limits, including zero, while closures omit them`. See the availability copy evidence below. |
| 7b. Full purpose fields, future-only changes, named conflicts, audit and capability with no windows. **LOCAL** SQL, isolated DB and UI. **HOSTED PREVIEW** steps 3–7 and 14–16. | **Closed locally, carried.** S12-5 reported `named conflict warning blocks silent edits, supports cancel and requires confirmation of a new conflict` and `founder can clone, deactivate and reactivate data-backed purposes`. The fixture surfaced `person_name`, kept the booking `scheduled`, inserted `scheduling_config_audit` and returned `[]` with no windows. The purpose fields covered duration, eligible hosts, permitted bookers, participants, location or link, preparation, reminders and follow-up to-dos. |
| Recorded task assignment scope. **LOCAL** UI. **HOSTED PREVIEW** steps 11–12 and 17. | **Closed locally, carried.** S12-5 reported `booked appointment renders in calendar list and Scheduled board for authorized staff and advocate` and `owner assigns a board task; advocate sees both sources in My Work and moves assigned tasks`. |

The installed-job and prep-buffer boundary receipts were closed at their designated local surfaces in next16. The suite was carried at that state. [S12-5 original executions](https://github.com/eaglevisiondigital/revitalizedacademy/blob/65651ca605bfc2c8376bf756be7c315c04864f39/docs/engineering/scheduling-next12/s12-5-d10-booking-policy.md) · [S12-2 original receipts and run F carry-forward](https://github.com/eaglevisiondigital/revitalizedacademy/blob/bf2a9e0243da91758f25eb1b49df58c75b726c2b/docs/engineering/scheduling-next12/s12-2-local-remainder.md)

## Configuration, notifications and record gaps

- **45-minute release setting.** The effective forward file `20261201073914_d10a_booking_request_timeout.sql` contains `request_auto_decline_minutes = 45`, `alter column request_auto_decline_minutes set default 45` and `check (request_auto_decline_minutes = 45)`. `20261201074308_scheduling_window_booking_controls.sql` derives each request's expiry through `expires_at := current_time_at + make_interval(mins => request_window);`. `20261130202000_d10_booking_policy.sql` registers `cron.schedule('rva-d10-expire-booking-requests','* * * * *','select private.scheduling_expire_requests()')`. The managed run still needs an observed firing and return path. The production migration package is unapplied.
- **Notification paths.** The request-notification SQL selects `booking.host_user_id` as the request recipient. The pinned isolated fixture schema at `afed8496a80338aa81476397c75654c30f923e5a` supplies the authenticated `public.register_my_device` RPC and notification-insert queue trigger. The candidate's generic delivery handler chooses `job.channel==="email"?await sendResend(job):await sendTwilio(job)`. The native queue and device delivery remain separate on the evidence. The scoped source check is quoted below. [Fixture registrar](https://github.com/eaglevisiondigital/revitalizedacademy/blob/afed8496a80338aa81476397c75654c30f923e5a/supabase/baselines/2026-09-26/schema.sql#L12602)
- **Superseded expiry choices.** The initial `20261130202000_d10_booking_policy.sql:20` reads `request_auto_decline_minutes in (30,45,60)`. It is superseded by the effective forward migration above. Historical PR #160 rounds 8 and 6 said `30, 45, or 60 minutes` at lines 465 and 482. Round 7 said `30, 45 or 60 minutes` at line 474. Round 5 said `the production expiry value remain open` at line 490. Round 4 said `30-, 45- or 60-minute production configuration value` at line 498. Those line positions are from the opening PR body. The same old choice appears in S9-5 `e733854a92`, S8-5 `cf327e19f8`, S7-5 `2895a50fa5`, S6-5 `f0a950ef0a`, S5-5 `9487dcbfd4` and S4-5 `b1bc55e5af`. Each historical choice is stale under D10-A's ruled 45 minutes. [PR #160 history](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160)
- **Ten scheduling days record gap.** The exact standalone wording about ten scheduling days replacing 90 remains in the prior scheduling task record held by its submitter and DT, as carried in S16-5. The effective window horizon control and 45-minute requirement have independent local receipts. [S13-5 policy record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/288ce706bb398985c12c9d6d2ebaafbf515d8d38/docs/engineering/scheduling-next13/s13-5-d10-booking-policy.md)

## Availability copy

The next16 branch `codex/rva-sn16-5` at `c61e13e5b84333d29e5ce055818c1d1294ee72a6` carried repair commit `fb9e9722347862352cf5f214cb360a9abf802827`. It recorded **copy diagnosed-and-fixed on the handoff and diagnosed-and-owned for the live candidate**, with 13/0/0 focused and 128/0/0 scheduling tests. This section verifies against the refreshed candidate with a separate fixture.

The synthetic Chicago host selects March 27, 2027, containing a Lord Howe window at 01:35–01:45 on March 28 in its own zone. Copying to the Chicago April 3 selection places the window in Lord Howe's subsequent 30-minute repeated hour. The expected UTC interval is 14:35Z–15:15Z on April 3. The copy must retain `Australia/Lord_Howe`, maximum bookings `2`, minimum notice `0`, and the original source row. This exercises the date boundary, repeated fractional-hour offset and explicit zero setting together.

S17-4 replaced the initial refresh `6e185a3c215ca2a8b8c21e662fe76e2a1efb3c85` with its final exact local revision. The intervening diff was `M tests/post-logout-module-guards.cjs`. The fixture below was executed against each revision. At refreshed candidate `a51a4f00c229375c6ad8835dae93aa49a1dcdc56`, the original scheduling setup blob `cb58480b7faac76f9cc3539f9678ffb55340cdef` still handles both endpoints in the host's zone. From that candidate's worktree, this handoff ran the new fixture with the setup harness and its unchanged source path.

```text
NODE_PATH=/workspace/revitalizedacademy/node_modules node --test --test-name-pattern='half-hour repeated window boundary' /workspace/work/s17-5-evidence/lord-howe-test.cjs
exit 1
✖ availability copy keeps the host-day selection and a half-hour repeated window boundary
ℹ tests 1
ℹ pass 0
ℹ fail 1
ℹ skipped 0
actual:   ['2027-04-03T14:35:00.000Z','2027-04-03T14:45:00.000Z','America/Chicago',2,0]
expected: ['2027-04-03T14:35:00.000Z','2027-04-03T15:15:00.000Z','Australia/Lord_Howe',2,0]
```

The source repair uses the opening's `row.time_zone || zone`, shifts within that wall clock, and clips the shifted interval to the destination day. Its exact port is `d4b82d8bb00321b90414a25496168979a2352c1b` on `codex/rva-sn17-5`. The new case is committed in `c820ed5aaa07a0ae6c195727502e3ca57ee946ba`. The fixture is the test whose name includes `half-hour repeated window boundary` in `tests/staff-scheduling-setup.cjs` at that commit.

```text
git diff --exit-code fb9e972 -- portal/portal-scheduling-setup.js
exit 0, empty stdout
git diff --exit-code a51a4f0 -- supabase
exit 0, empty stdout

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
```

The following application-facing policy regression was run on `c820ed5aaa07a0ae6c195727502e3ca57ee946ba`, including the new fixture. S17-4 owns the standing full-suite result on the exact PR candidate.

```text
NODE_PATH=/workspace/revitalizedacademy/node_modules node --test tests/advocate-booking.cjs tests/round12-calendar-and-project-tasks.cjs tests/rva-r12-scheduling-session.cjs tests/staff-availability-board.cjs tests/staff-scheduling-setup.cjs tests/staff-session-runtime.cjs tests/post-logout-module-guards.cjs
exit 0
✔ availability copy keeps the host-day selection and a half-hour repeated window boundary
ℹ tests 51
ℹ pass 51
ℹ fail 0
ℹ skipped 0
```

**Refreshed candidate remainder.** Scheduling Release Engineering owns approved integration of the repair into PR #160, followed by the exact-head checks and hosted copy acceptance. The repair closed on this handoff's local surface.

## Source continuity checks

These checks were executed on the refreshed candidate for the local rows. Each search's scope is listed with its output.

```text
git diff --exit-code 93be693 a51a4f0 -- supabase/migrations supabase/rollbacks
exit 0, empty stdout

git diff --exit-code 93be693 a51a4f0 -- portal/portal-scheduling-setup.js portal/portal-scheduling-requests.js portal/portal-advocate-booking.js portal/scheduling.html supabase/functions/notification-delivery/index.ts tests/backend/d10-scheduling-policy.test.cjs tests/staff-scheduling-setup.cjs
exit 0, empty stdout

git grep -nE 'register_my_device|push_delivery_jobs|FirebaseMessaging|PushManager|expo-notifications|OneSignal' a51a4f0 -- portal supabase/functions
exit 1, zero matches

git grep -nE 'manual follow.?up|20.?30.minute(s)?|20 to 30 minute(s)?|call or text' a51a4f0 -- portal/portal-scheduling-*.js portal/scheduling.html supabase/migrations/20261130202000_d10_booking_policy.sql supabase/migrations/20261201001949_d10_request_outcome_links.sql supabase/migrations/20261201074308_scheduling_window_booking_controls.sql
exit 1, zero matches

git grep -nF 'request_auto_decline_minutes = 45' a51a4f0 -- supabase/migrations/20261201073914_d10a_booking_request_timeout.sql
a51a4f0:supabase/migrations/20261201073914_d10a_booking_request_timeout.sql:8:    request_auto_decline_minutes = 45
a51a4f0:supabase/migrations/20261201073914_d10a_booking_request_timeout.sql:19:    check (request_auto_decline_minutes = 45);
```

Policy acceptance still requires the native device delivery, the approved closer roster, the candidate copy repair and hosted proof. The mode and hosted reachability evidence apply to each row above.
