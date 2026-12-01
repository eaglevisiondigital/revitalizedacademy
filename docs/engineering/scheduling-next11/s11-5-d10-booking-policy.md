# S11-5 D10 booking policy

**MODE L: NOT PRODUCTION READY**

Policy evidence covers the exact application and SQL tree of PR #160 at `93be693f7890cf553fb70293ca43dcef34361ead`. The S11-5 branch extends the local regression fixtures and records their results. The [S10-5 closing table](https://github.com/eaglevisiondigital/revitalizedacademy/blob/ec36193f0e04622b15a7aa415b194fa8187a3091/docs/engineering/scheduling-next10/s10-5-d10-booking-policy.md#policy-completeness-table) identified the per-window controls as fixed on this candidate and identified the native app sender and approved closer roster as open. S11-1 owns the documentary gap for the exact text of the interim next-ten-scheduling-days item.

## Required surfaces and gate

Each table row names the required surface. LOCAL covers source, installed SQL, and synthetic fixture behavior. HOSTED PREVIEW covers the actual portal, role fixture behavior, website delivery, native push receipt, and scheduled expiry in preview. The production configuration is verified from the packaged forward migration restored on disposable loopback PostgreSQL.

S11-2 directly read Netlify deploy `6b0e7d6e8dbb5c8f46eb8ffa` for PR #160 at the candidate SHA above. The record returned `"state":"error","published_at":null,"context":"deploy-preview"`. The published build receipt is unavailable at this head. S11-2 directly probed `ferlxtisjxdvkjkgkqiy.supabase.co` and recorded `curl: (56) CONNECT tunnel failed, response 403` and `HTTP 000`. The Managed Cloud Environment admin owns restoring that direct route. The preview publication action is David's recorded Netlify Deploy Previews build binding and rebuild. Hosted policy steps 3–10, 14–16 and 18–23 await these gates.

## Policy-completeness table

| Element and required surface | Observed evidence and closing |
| --- | --- |
| 1a. Instant open blocks, first come first served. LOCAL DB. HOSTED PREVIEW steps 8–10. | The fixture asserts the first booking returns `scheduled` with one Calendar item and one follow-up. The second booker receives `SLOT_TAKEN`. The exact-candidate repeat `D10 accepts the first instant booking inside a host open block` re-observes S10-5's result. S11-3 owns the database constraint and preview migration receipt. Hosted behavior awaits publication and the preview route. |
| 1b. Outside-hours requests stay pending. LOCAL DB and UI. HOSTED PREVIEW step 19. | The booking RPC reports an outside-hours slot as `request`, returns `requested` and reports zero Calendar and follow-up rows. Its same-case proof now also uses the pending state to verify the exact deadline through the job. UI re-observation `request-mode selection and receipt stay distinct from a confirmed appointment`. Hosted behavior awaits publication and the preview route. |
| 2a. Host approval and booker status. LOCAL DB and UI. HOSTED PREVIEW steps 19–21. | The prior checks were re-observed as `D10 request stays separate until its host approves, then generates one calendar entry and follow-up` and `D10 manual decline returns the slot and creates no calendar entry or follow-up`. The assigned host's decision takes the booking to `scheduled`; the fixture rejects both unrelated approvers with `42501`. The fresh expiry job check independently exercises the booker's automatic-decline state and return path. Hosted behavior awaits publication and the preview route. |
| 2b. Website and native app notification. LOCAL source, DB, and UI. HOSTED PREVIEW step 20. | The local booking writes one unread website notice to the host and the existing trigger queues the same notice for the host's registered device. An unenrolled host device records `missing_push_token`; the peer sees zero website records and zero jobs. The exact receipt is below. **Native sender and delivery diagnosed-and-owned.** The app/push integration maintainer owns supplying the approved authenticated registrar, concrete provider and token protocol, then connecting the queued jobs to that sender and collecting a device-side delivery receipt on the same request as the website notice. The current Edge sender processes email and SMS, and the scheduling repository contains no native worker. The provider and registrar are prerequisites to completing that integration. Both hosted delivery channels still await preview. |
| 2c. Manual 20–30 minute follow-up. LOCAL source. | The filename-scoped search below returned exit 1 with no matches for manual contact automation. The inspected implementation inserts the host's request notice and handles approval, decline, and expiry. The booker's call or text remains a team practice. |
| 3. D10-A 45-minute auto-decline and return to open slots. LOCAL configuration, scheduled job entry point and UI. HOSTED PREVIEW step 23. | **Closed locally.** Installed `private.scheduling_booking_policy.request_auto_decline_minutes = 45`. The fixture used its unchanged deadline and the scheduled job's own `private.scheduling_expire_requests()` entry point, once immediately before the deadline and again at the boundary. The resulting auto-decline recorded the expected time, preserved the deadline, released the held slot and emitted the host-and-purpose-scoped `?open=1` link. The browser fixture re-observed that this route filters to instant slots. Preview database administration owns reading back the managed cron registration and collecting preview timing and the return-path proof after the gate clears. |
| 4. Coach oversight, host toggle, and both founders' coach access. LOCAL DB. HOSTED PREVIEW step 16. | Re-observed `D10 rejects ineligible bookers at the coach RPC, honors the coach toggle, and allows both founders`, `D10 grants a client an allowed call after verified membership and a current coach assignment`, and `explicit coach approval tightens booker scope and preserves the structural rule and founder access`. The 30- and 60-minute coaching checks add an end-to-end booking using the assigned coach as host and an overseen Health Advocate as booker. Preview role evidence awaits publication and the preview route. |
| 5. Matching-length preparation for every host. LOCAL SQL and DB. HOSTED PREVIEW step 22. | **Closed locally.** The instant path uses `greatest(purpose.duration_minutes, coalesce(w.buffer_before_minutes,purpose.buffer_before_minutes))` and requests use `greatest(purpose.duration_minutes,purpose.buffer_before_minutes)`. The 30-minute case attempts to start within the existing 30-minute meeting's prep and receives `SLOT_TAKEN`; an adjacent booking ending exactly at prep start is admitted. The 60-minute request case returns `SLOT_TAKEN` for overlap, and admits the request whose prep starts exactly when the previous meeting ends. Both persisted boundaries are quoted below. |
| 6a. Editable coaching, Meet and Greet, health consultation and private meeting. LOCAL DB and UI. HOSTED PREVIEW step 18. | **Closed locally on expanded evidence.** Host-configured and confirmed bookings were recorded at 30 and 60 minutes with the coach, 15 for Meet and Greet, 30 and 45 for health consultation, and 75 for a custom private meeting. The private purpose denied the advocate fixture and admitted the other founder. The local browser re-observed saving editable templates as inactive purposes. The existing production migration adjusts only the untouched historical Meet and Greet seed. |
| 6b. Bookable closer population and narrowing approval. LOCAL DB. HOSTED PREVIEW step 18. | Synthetic senior Health Advocate, manager and executive tiers re-observed in `configured team host rosters can narrow across synthetic closer tiers`. The separately provisioned senior Health Advocate case confirms scheduling capability without unrelated staff access. **Actual roster diagnosed-and-owned.** Scheduling ownership and the authorized staff access administrator own furnishing and configuring the signed-off actual closer role roster and per-host permissions. No identities were inferred from the running directory. |
| 6c. Monday–Saturday. LOCAL UI and configuration. HOSTED PREVIEW step 4. | Re-observed `Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date`. The setup's weekly ordering is `[1, 2, 3, 4, 5, 6, 0]`; recurring days are founder-selected. Preview behavior awaits publication and the preview route. |
| 7a. Weekly/date-specific limits, time zone and copy. LOCAL SQL, DB, and UI. HOSTED PREVIEW steps 4–5. | S10-5's implementation is present in `93be693`: time zone, maximum bookings, before/after buffer, minimum notice and horizon are stored per occurrence. Re-observed `window-specific timezone, buffers, and capacity agree in listing and booking and keep conflicts by name`, `weekly notices and horizons replace inherited limits without turning ineligible openings into requests`, and the weekly/date-specific UI and daylight-copy cases. The schema and defaults quoted below identify the deployed paths. Preview behavior awaits publication and the preview route. |
| 7b. Complete purpose fields, future-only changes, named conflicts, audit and capability with no active windows. LOCAL SQL, DB, and UI. HOSTED PREVIEW steps 3–7 and 14–16. | The candidate carries the founder editor's participants, format and link, preparation, reminders and follow-up fields, explicit conflict confirmation, and configuration audit. The window limit fixture re-observed the named conflict, unchanged scheduled booking and audit row. The empty-capability fixture returns `[]`. The targeted frontend run re-observed `named conflict warning blocks silent edits, supports cancel and requires confirmation of a new conflict`, `founder can clone, deactivate and reactivate data-backed purposes`, and `a denied RPC leaves scheduling setup hidden`. Preview behavior awaits publication and the preview route. |

The local job and prep boundary proofs add execution evidence. Results identified as re-observations carry forward the status of their existing local proofs. Overall D10 policy completeness remains open on the hosted proof, the native app integration, and the approved closer roster.

## Source and stale record checks

- `supabase/migrations/20261201073914_d10a_booking_request_timeout.sql`: `alter column request_auto_decline_minutes set default 45` and `check (request_auto_decline_minutes = 45)`. The booking RPC calculates `expires_at := current_time_at + make_interval(mins => request_window)`.
- `supabase/migrations/20261130202000_d10_booking_policy.sql`: `cron.schedule('rva-d10-expire-booking-requests','* * * * *','select private.scheduling_expire_requests()')` where `cron.job` exists. The job queries `b.status = 'requested' and b.request_expires_at <= statement_timestamp()`, locks due rows and transitions them by calling `private.scheduling_decline_request(due_id,true)`.
- `supabase/migrations/20261201001949_d10_request_outcome_links.sql`: the initial event targets `booking.host_user_id`; the declined or expired event targets `booking.advocate_user_id` and returns the original purpose and host with `open=1`.
- S10-5 reviewed the historical 30/45/60 text. S9-5 at `e733854a92`, S8-5 at `cf327e19f8`, S7-5 at `2895a50fa5`, S6-5 at `f0a950ef0a`, S5-5 at `9487dcbfd4`, and S4-5 at `b1bc55e5af` retain their historical records. Their open-choice status is superseded. The older migration's `request_auto_decline_minutes in (30,45,60)` is an input to the pinned history. The forward migration narrows the current configuration to 45.
- `git grep -nEi 'manual follow.?up|20.?30.minute(s)?|20 to 30 minute(s)?|call or text' 93be693 -- portal/portal-scheduling-requests.js portal/portal-scheduling-setup.js supabase/migrations/20261130202000_d10_booking_policy.sql supabase/migrations/20261130224709_d10_advocate_team_hosts.sql supabase/migrations/20261201001949_d10_request_outcome_links.sql supabase/migrations/20261201074308_scheduling_window_booking_controls.sql` returned exit 1 and no output.
- `git grep -n 'push_delivery_jobs' 93be693 -- supabase/functions portal` returned exit 1 and no output. `supabase/functions/notification-delivery/index.ts` selects `notification_delivery_jobs` and dispatches with `result=job.channel==="email"?await sendResend(job):await sendTwilio(job);`. The pinned baseline `afed8496a80338aa81476397c75654c30f923e5a` has `public.register_my_device` and `private.queue_push_delivery`. The supported registration labels are `native`, `firebase`, `apns`, `goodbarber`, `webpush`, and `other`. The baseline trigger is `CREATE TRIGGER queue_push_delivery_trigger AFTER INSERT ON member_notifications FOR EACH ROW EXECUTE FUNCTION private.queue_push_delivery();`. The queue uses `d.user_id=new.user_id and d.revoked_at is null`.

## Local execution evidence

The additional test evidence is at source commit `7a5df8b9ff4ab9aa30a8bf4530e3e9449ab767ca`. The timed verification used an isolated PostgreSQL 17.12 instance bound to `127.0.0.1:25415`. Only that process tree preloaded `libfaketime.so.1` with a per-process timestamp file, `FAKETIME_DONT_FAKE_MONOTONIC=1`, `FAKETIME_NO_CACHE=1`, `FAKETIME_DISABLE_SHM=1`, and `TZ=UTC`. The file began at `2026-12-01 12:00:00` under the UTC process setting and supplied wall time at both tested boundaries. The test read the database clock before running the actual job entry point, issued the request through the authenticated booking RPC, verified the unchanged stored deadline and generated notice, and rolled back the local fixture. The managed timer's preview operation requires its own hosted evidence.

```sh
PATH=/workspace/work/s11-db/runtime/usr/lib/postgresql/17/bin:$PATH \
  RVA_TEST_PGPORT=25415 RVA_TEST_FAKE_CLOCK_FILE=/workspace/work/sn11-5-runtime/clock \
  RVA_TEST_FILE=d10-scheduling-policy.test.cjs npm run test:backend
```

```text
Restored live baseline + forward migrations into an empty local database.
✔ D10 accepts the first instant booking inside a host open block (2670.119072ms)
✔ D10 request stays separate until its host approves, then generates one calendar entry and follow-up (1212.242161ms)
✔ D10 manual decline returns the slot and creates no calendar entry or follow-up (2020.813007ms)
✔ D10-A uses the installed 45-minute deadline, releases the request slot, and directs the booker to open availability (1192.139404ms)
ℹ private.scheduling_booking_policy.request_auto_decline_minutes = 45
ℹ request=e0f6956a-ecea-4eec-ac5c-aeef959f348c submitted=2026-12-01T12:00:00.000Z deadline=2026-12-01T12:45:00.000Z
ℹ private.scheduling_expire_requests(): 2026-12-01T12:44:59.000Z -> 0 (requested), 2026-12-01T12:45:00.000Z -> 1 (auto_declined), repeat -> 0
ℹ booker notice={"body":"Pick an available time in the host's open blocks.","link_url":"/portal/scheduling.html?open=1&purpose=f2adbb86-9a47-4fd1-851f-6e2e27039f76&host=bc46dc96-87d5-4da3-8f06-34a398734d4f"} reopened instant=2026-12-07T09:30:00Z, former requested slot released=2026-12-07T14:00:00Z
✔ window-specific timezone, buffers, and capacity agree in listing and booking and keep conflicts by name (6660.225734ms)
✔ weekly notices and horizons replace inherited limits without turning ineligible openings into requests (2897.657103ms)
✔ D10 rejects ineligible bookers at the coach RPC, honors the coach toggle, and allows both founders (1685.29953ms)
✔ D10 grants a client an allowed call after verified membership and a current coach assignment (1237.948946ms)
✔ D10 matching preparation refuses overlap and books at the boundary in both modes (4196.415405ms)
ℹ first=cf9f537f-ec19-40d0-b72a-1bc7ad320665 2026-12-09T03:30:00-06:00 scheduled, next=63211519-a00f-4021-90b4-bd72f3564908 2026-12-09T04:30:00-06:00 scheduled, prep=30 minutes from 2026-12-09T10:00:00.000Z, refused=2026-12-09T10:15:00Z SLOT_TAKEN
ℹ first=b5641ba3-f9be-4847-9a77-a48a6504123f 2026-12-10T06:30:00-06:00 scheduled, next=f8902631-1d54-497d-a62b-2f7f01491257 2026-12-10T08:00:00-06:00 requested, prep=60 minutes from 2026-12-10T13:00:00.000Z, refused=2026-12-10T13:45:00Z SLOT_TAKEN
✔ D10 new request creates one private website notice and routes push only to the host’s registered device (442.517664ms)
ℹ {"requestId":"2223dc88-113f-4de6-927c-ba2369ab8f6f","websiteNotice":{"id":"32d35bb9-cea4-48e3-b8c0-bee3435115ed","user_id":"bc46dc96-87d5-4da3-8f06-34a398734d4f","status":"unread"},"deviceDeliveryJobs":[{"device_id":"ffe8e7fa-c669-43b3-8dab-d2977f64f763","user_id":"bc46dc96-87d5-4da3-8f06-34a398734d4f","provider":"native","status":"queued","block_reason":null,"attempt_count":0,"sent_at":null},{"device_id":"3413168d-33fc-4937-9b89-4c1b027ad25e","user_id":"bc46dc96-87d5-4da3-8f06-34a398734d4f","provider":"native","status":"blocked","block_reason":"missing_push_token","attempt_count":0,"sent_at":null}]}
✔ provisioned team hosts apply individual booker approval to host lists, slots and bookings (6913.058605ms)
✔ configured team host rosters can narrow across synthetic closer tiers (8624.469739ms)
✔ an explicitly provisioned Health Advocate can host without unrelated staff access (2138.461094ms)
✔ scheduling-only host assignments follow current managed advocate authority and preserve staff cascade (46.571329ms)
✔ configured coaching, Meet and Greet, consultation and private lengths carry through confirmed bookings (7328.374978ms)
ℹ Meet and Greet: 15 minutes, purpose=55966fdf-1322-4f68-9387-a0269d12a477, booking=a5f51aff-78db-40b1-882a-e641de7af8d0, status=scheduled
ℹ Health Consultation: 30 minutes, purpose=89dd298b-ff34-4e58-91fd-121757845d50, booking=94bfb823-fb65-4326-8290-1c0af3e2e6d4, status=scheduled
ℹ Health Consultation: 45 minutes, purpose=3ce70cb8-ef43-45f0-8601-97326357857c, booking=c7f19af8-d768-4ae6-813b-57209cae5488, status=scheduled
ℹ Coaching: 30 minutes, purpose=436fd104-f74a-441c-8c5b-fd1537dccb5d, booking=1eb43871-87ef-462b-950e-11f93302cdac, status=scheduled
ℹ Coaching: 60 minutes, purpose=f2ecf867-215e-4254-8d71-af74514ad6af, booking=e52e25ea-172a-4a7d-9103-9e1c722c1c98, status=scheduled
ℹ Custom private meeting: 75 minutes, purpose=1cdebbba-a858-41e8-843b-a4f767c2888e, booking=215b48e6-518c-4807-9510-f3f005aa0448, status=scheduled
✔ explicit coach approval tightens booker scope and preserves the structural rule and founder access (1626.894694ms)
ℹ tests 16
ℹ suites 0
ℹ pass 16
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 50976.879161
```

`RVA_TEST_PGPORT=25413 RVA_TEST_FILE=d10-scheduling-policy.test.cjs npm run test:backend` also checks the default test invocation. The ordinary job state-transition case makes a disposable request due and contributes no timing proof.

```text
Restored live baseline + forward migrations into an empty local database.
ℹ tests 16
ℹ pass 16
ℹ fail 0
ℹ skipped 0
```

`node --test tests/staff-scheduling-setup.cjs tests/advocate-booking.cjs`

```text
✔ expiry notification link opens the fresh booking page filtered to instant slots
✔ request outcome links select the original purpose and host and show only instant slots
✔ Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date
✔ founder saves editable coaching, Meet and Greet, health consultation and private meeting templates as inactive purposes
✔ Elle fixture opens her first limited window and cannot edit another founder’s window
✔ weekly and date-specific openings retain window limits, including zero, while closures omit them
✔ named conflict warning blocks silent edits, supports cancel and requires confirmation of a new conflict
ℹ tests 24
ℹ pass 24
ℹ fail 0
ℹ skipped 0
```
