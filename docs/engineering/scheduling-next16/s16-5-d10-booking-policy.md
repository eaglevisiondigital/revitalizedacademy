# S16-5 D10 booking policy

**MODE L: NOT PRODUCTION READY**

PR #160 candidate: `93be693f7890cf553fb70293ca43dcef34361ead`. S15-5 supplies the policy table and its closing evidence. The same candidate remains under review. S16-5 carries closed checks from their original local runs and adds a new differential on the outstanding copy repair. [S15-5 policy record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/56c1990df321d0f1e1750ee55fdbfcd44e2601c0/docs/engineering/scheduling-next15/s15-5-d10-booking-policy.md)

## Evidence surfaces

**LOCAL** covers source and release settings, the carried isolated PostgreSQL and UI assertions, and the following copy differential. **HOSTED PREVIEW** is required for portal and device delivery, purpose and booking behavior, the approved roster, and managed expiry receipts. S16-2 checked Netlify deploy `6b0e7d6e8dbb5c8f46eb8ffa` for `review_id: 160` and the candidate above.

```text
"state": "error"
"published_at": null
Failed during stage 'building site': Build script returned non-zero exit code: 2
curl: (56) CONNECT tunnel failed, response 403
HTTP 000 CONNECT 403
```

The exact candidate has no published build receipt. David's existing item 11 covers the Netlify Deploy Previews binding and rebuild, with a matching `/scheduling-build.json` as the clearing receipt. Managed Cloud Environment administration owns restoration of the approved direct preview Supabase route. No hosted proof step ran. [Netlify deploy receipt](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa) · [S16-2 gate evidence](https://github.com/eaglevisiondigital/revitalizedacademy/commit/6667c6ea516cb7df0d7855b636ec05a8f25682c2)

## Policy-completeness table

Pass/fail/skip applies to the cited test runs. The hosted step references identify required acceptance evidence. They currently have the gate state above.

| Element and required surface | Evidence and closing |
| --- | --- |
| 1a. Instant open blocks and first come first served. **LOCAL** database and **HOSTED PREVIEW** steps 8–10. | **Closed locally, carried.** S12-5's `D10 accepts the first instant booking inside a host open block` yielded `instant`, `scheduled`, one Calendar entry and one follow-up. The duplicate returned `SLOT_TAKEN`. The hosted collision also requires the S16-3 preview index receipt. |
| 1b. Outside-hours request is pending. **LOCAL** database and booking UI, **HOSTED PREVIEW** step 19. | **Closed locally, carried.** S12-2 run B recorded `"mode":"request","before":{"status":"requested","calendar":0,"todos":0}`. The UI test reported `request-mode selection and receipt stay distinct from a confirmed appointment`. |
| 2a. Host decision and booker state. **LOCAL** database and UI, **HOSTED PREVIEW** steps 19–21. | **Closed locally, carried.** S12-2 run B recorded `"after":{"status":"scheduled","calendar":1,"todos":1},"approvalReplay":"same single calendar entry and follow-up"`. S12-5's late approval returned `auto_declined`. Its manual decline released the slot with zero Calendar and follow-up rows. |
| 2b. Website notice and native app push. **LOCAL** source and database, **HOSTED PREVIEW** step 20. | **Website and native queue closed locally, carried. Native app integration diagnosed-and-owned.** Run B recorded `website.status=unread`, `appPush.provider=native`, `appPush.status=queued` and `noTokenDevice=missing_push_token`. Both routes addressed the same host. The portal refreshes with `window.setInterval(refreshVisible, 30_000)`. The app/push maintainer owns the authenticated app registration path, the approved provider and token contract, the sender wired to the queue, and the delivered device receipt paired with the same website notice. The exact source distinction appears below. |
| 2c. Manual 20–30 minute follow-up. **LOCAL** source. | **Closed as team practice, carried.** The S12-5 and S15-5 scoped searches for `manual follow.?up\|20.?30.minute(s)?\|20 to 30 minute(s)?\|call or text` in the scheduling UI and active booking-policy migrations exited `1` with no matches. Request submission calls `private.scheduling_notify_request(booking,'scheduling_booking_request')`. The scheduler's system actions are the host decision and scheduled expiry. |
| 3. D10-A auto-decline and return to open slots. **LOCAL** configuration, job and UI, **HOSTED PREVIEW** step 23. | **Closed locally at 45 minutes, carried.** `private.scheduling_booking_policy.request_auto_decline_minutes` and `private.scheduling_request_timeout()` returned `45` in the installed local rule. S12-2 run F called the installed job and reported `2026-12-01T12:44:59.000Z -> 0 (requested), 2026-12-01T12:45:00.000Z -> 1 (auto_declined), repeat -> 0`. The notice said `Pick an available time in the host's open blocks.` Its link selected the original host and purpose's instant slots. Preview database administration owns the managed registration, firing and return-path receipts. |
| 4. Coach oversight, host toggle and founders' access to any coach. **LOCAL** database and source, **HOSTED PREVIEW** step 16. | **Closed locally, carried.** S12-5 recorded `D10 rejects ineligible bookers at the coach RPC, honors the coach toggle, and allows both founders` and `D10 grants a client an allowed call after verified membership and a current coach assignment`. Ending the relationship revoked eligibility. The coach toggle left an audit event. |
| 5. Equal-length preparation buffer for every host. **LOCAL** SQL and database, **HOSTED PREVIEW** step 22. | **Closed locally, carried.** The instant calculation uses `greatest(purpose.duration_minutes, coalesce(w.buffer_before_minutes,purpose.buffer_before_minutes))`; request uses `greatest(purpose.duration_minutes,purpose.buffer_before_minutes)`. S11-5 and S12-2 run F rejected the 30-minute `10:15` instant fixture with `SLOT_TAKEN` and admitted `10:30`. They rejected the 60-minute `13:45` request fixture with `SLOT_TAKEN` and admitted `14:00`. |
| 6a. Editable meeting types. **LOCAL** database and UI, **HOSTED PREVIEW** step 18. | **Closed locally, carried.** S12-2 recorded `coaching_30` at 30, `coaching_60` at 60, `meet_greet` at 15, `consult_short` at 30, `consult_long` at 45 and a founder-only custom `private_planning` at 50. `20261201075104_scheduling_meet_and_greet_default.sql` applies 15 to the untouched seed and retains edited durations. |
| 6b. Bookable closer population and increasing roster control. **LOCAL** database and source, **HOSTED PREVIEW** step 18. | **Synthetic capability closed locally, actual roster diagnosed-and-owned.** S12-5 recorded `configured team host rosters can narrow across synthetic closer tiers` and `an explicitly provisioned Health Advocate can host without unrelated staff access`. Scheduling ownership and the authorized staff access administrator own the signed-off closer roles and relationships, identity matches, scoped permissions and preview readback. |
| 6c. Typical Monday–Saturday availability. **LOCAL** UI and configuration, **HOSTED PREVIEW** step 4. | **Closed locally, carried.** S12-5 reported `Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date`. The week control uses `[1, 2, 3, 4, 5, 6, 0]`. Saved windows control the actual open days. |
| 7a. Per-window time zone, capacity, buffers, notice, horizon and copying. **LOCAL** SQL, database and founder form, **HOSTED PREVIEW** steps 4–5. | **Persisted controls closed locally, carried. Copy diagnosed-and-fixed on the handoff and diagnosed-and-owned for the live candidate.** S12-5 reported `window-specific timezone, buffers, and capacity agree in listing and booking and keep conflicts by name`, `weekly notices and horizons replace inherited limits without turning ineligible openings into requests`, and `weekly and date-specific openings retain window limits, including zero, while closures omit them`. The new differential below verifies preview and save. Scheduling Release Engineering owns candidate integration and exact-head checks before hosted copy acceptance. |
| 7b. Full purpose fields, future-only changes, named conflicts, audit and capability with no windows. **LOCAL** SQL, database and UI, **HOSTED PREVIEW** steps 3–7 and 14–16. | **Closed locally, carried.** S12-5 recorded `named conflict warning blocks silent edits, supports cancel and requires confirmation of a new conflict` and `founder can clone, deactivate and reactivate data-backed purposes`. The acknowledgment surfaced `person_name`, kept the existing booking `scheduled`, inserted `scheduling_config_audit`, and returned `[]` for the empty-window test. Purpose fields comprised duration, eligible hosts, permitted bookers, participants, location or link, preparation, reminders and follow-up tasks. |
| Recorded assignment scope. **LOCAL** UI, **HOSTED PREVIEW** steps 11–12 and 17. | **Closed locally, carried.** S12-5 reported `booked appointment renders in calendar list and Scheduled board for authorized staff and advocate` and `owner assigns a board task; advocate sees both sources in My Work and moves assigned tasks`. |

[Exact local execution commands and output for S12-5](https://github.com/eaglevisiondigital/revitalizedacademy/blob/65651ca605bfc2c8376bf756be7c315c04864f39/docs/engineering/scheduling-next12/s12-5-d10-booking-policy.md) · [S12-2 runs B and F](https://github.com/eaglevisiondigital/revitalizedacademy/blob/bf2a9e0243da91758f25eb1b49df58c75b726c2b/docs/engineering/scheduling-next12/s12-2-local-remainder.md)

## LOCAL copy differential

The original repair is `3ec357d48edcb0f90d5074f399c8816af6a7a2c9` on `codex/rva-sn13-5` at `288ce706bb398985c12c9d6d2ebaafbf515d8d38`. S14-5 documented the repeated-hour candidate failure. S15-5 at `56c1990df321d0f1e1750ee55fdbfcd44e2601c0` verified the repair and a mixed-zone destination boundary. `git ls-remote origin` read back both handoff refs. `git merge-base --is-ancestor 3ec357d48edcb0f90d5074f399c8816af6a7a2c9 93be693` exited `1`. [Original repair](https://github.com/eaglevisiondigital/revitalizedacademy/commit/3ec357d48edcb0f90d5074f399c8816af6a7a2c9) · [S15-5 differential](https://github.com/eaglevisiondigital/revitalizedacademy/blob/56c1990df321d0f1e1750ee55fdbfcd44e2601c0/docs/engineering/scheduling-next15/s15-5-d10-booking-policy.md#local-availability-copy-defect)

The fresh founder form fixture copies a recurring Berlin opening from March 21 to March 28, 2027. The host is in Chicago, whose offset stays the same across those dates. Berlin changes from UTC+1 to UTC+2. Preview must preserve the Berlin wall clock and 14-day booking horizon without writing the fixture. The save RPC must receive the same opening while preserving the original weekly rule. On `93be693` JavaScript with the new test, the run exited `1`.

```text
NODE_PATH=/workspace/revitalizedacademy/node_modules node --test --test-name-pattern='copy preview and save preserve wall time across the opening zone clock change' tests/staff-scheduling-setup.cjs
ℹ tests 1
ℹ pass 0
ℹ fail 1
ℹ skipped 0
actual:   [ '2027-03-28T09:00:00.000Z', '2027-03-28T10:30:00.000Z', 'America/Chicago', 14 ]
expected: [ '2027-03-28T08:00:00.000Z', '2027-03-28T09:30:00.000Z', 'Europe/Berlin', 14 ]
```

The candidate used the host's zone for both endpoints and the copied record. The handoff code commit `fb9e9722347862352cf5f214cb360a9abf802827` ports the existing repair that selects `row.time_zone || zone`, shifts from the source wall clock, and clips the resulting interval to the destination day. `git diff --exit-code 3ec357d48edcb0f90d5074f399c8816af6a7a2c9 -- portal/portal-scheduling-setup.js` and `git diff --exit-code 93be693 -- supabase` both exited `0` with no output.

```text
NODE_PATH=/workspace/revitalizedacademy/node_modules node --test tests/staff-scheduling-setup.cjs
✔ copy day and week preserve each opening time zone across different daylight transitions
✔ copying an opening into a repeated local hour keeps both endpoints and booking controls
✔ copy preview and save preserve wall time across the opening zone clock change
✔ mixed-zone copying preserves the existing window past the destination day boundary
ℹ tests 13
ℹ pass 13
ℹ fail 0
ℹ skipped 0
```

The standing frontend suite also exited `0` on S16-5's repaired executable tree.

```text
NODE_PATH=/workspace/revitalizedacademy/node_modules npm run test:scheduling
ℹ tests 128
ℹ pass 128
ℹ fail 0
ℹ skipped 0
```

## Configuration and owned gaps

- **45-minute release configuration.** The effective forward file `supabase/migrations/20261201073914_d10a_booking_request_timeout.sql` contains `request_auto_decline_minutes = 45`, `alter column request_auto_decline_minutes set default 45`, and `check (request_auto_decline_minutes = 45)`. `20261201074308_scheduling_window_booking_controls.sql:377` contains `expires_at := current_time_at + make_interval(mins => request_window);`. `20261130202000_d10_booking_policy.sql:719` contains `perform cron.schedule('rva-d10-expire-booking-requests','* * * * *','select private.scheduling_expire_requests()');`. The carried local clock run establishes exact deadline eligibility through the installed job entry point. The minute scheduler cadence and managed preview firing remain separate evidence. This round leaves the production package unapplied. [D10-A forward migration](https://github.com/eaglevisiondigital/revitalizedacademy/blob/93be693f7890cf553fb70293ca43dcef34361ead/supabase/migrations/20261201073914_d10a_booking_request_timeout.sql)
- **Notification source.** `20261201001949_d10_request_outcome_links.sql` inserts a website notification addressed by `case when p_event = 'scheduling_booking_request' then booking.host_user_id else booking.advocate_user_id end`. The suite's pinned fixture uses `afed8496a80338aa81476397c75654c30f923e5a`. Its baseline contains `public.register_my_device`, the grant to `authenticated`, and the notification insert trigger that queues device deliveries for the recipient. The synthetic fixture calls the registration RPC. The exact candidate search `git grep -nE 'register_my_device|push_delivery_jobs|FirebaseMessaging|PushManager' 93be693 -- portal supabase/functions` returned no output and exit `1`. The candidate's delivery handler at `supabase/functions/notification-delivery/index.ts:154` reports `result=job.channel==="email"?await sendResend(job):await sendTwilio(job);`. The native app and push integration maintainer owns the app-side registration and provider sender and must capture the delivered device receipt. [Pinned registration RPC](https://github.com/eaglevisiondigital/revitalizedacademy/blob/afed8496a80338aa81476397c75654c30f923e5a/supabase/baselines/2026-09-26/schema.sql#L12602)
- **Stale expiry choices.** PR #160 historical round 8, 7 and 6 sections say `30, 45, or 60 minutes`; round 5 says `the production expiry value remain open`; round 4 says `30-, 45- or 60-minute production configuration value`. Historical S9-5 `e733854a92`, S8-5 `cf327e19f8`, S7-5 `2895a50fa5`, S6-5 `f0a950ef0a`, S5-5 `9487dcbfd4` and S4-5 `b1bc55e5af` carry the old choices. The older `20261130202000_d10_booking_policy.sql:20` contains `request_auto_decline_minutes in (30,45,60)`. D10-A and the later effective forward migration supersede each item at 45. [Historical PR entries](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160)
- **Named record gap.** The exact stand-alone wording about ten scheduling days replacing 90 remains with the historical task submitter and DT in the previous scheduling task record. The installed 45-minute policy and job have independent local receipts. [Prior policy record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/288ce706bb398985c12c9d6d2ebaafbf515d8d38/docs/engineering/scheduling-next13/s13-5-d10-booking-policy.md)

The D10 decision is closed. Policy acceptance still requires the native app delivery, approved closer roster, copy repair in an approved candidate, and the hosted proofs for that published candidate.
