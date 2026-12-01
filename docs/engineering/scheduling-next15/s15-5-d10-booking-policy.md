# S15-5 D10 booking policy

**MODE L · NOT PRODUCTION READY**

This handoff derives from PR #160 at `93be693f7890cf553fb70293ca43dcef34361ead`. The predecessor table is recorded on `codex/rva-sn14-5` at `84386abf7977a81bd91ebc60408929e8f4afd7d7`. Its closed local rows retain their original evidence. S15-1 found a separate record gap for the direct Next14 task transcript. Its request returned `403` and `Domain forbidden`. The GitHub handoff is the available source for the predecessor table and its cited executions. [Next14 handoff](https://github.com/eaglevisiondigital/revitalizedacademy/blob/84386abf7977a81bd91ebc60408929e8f4afd7d7/docs/engineering/scheduling-next14/s14-5-d10-booking-policy.md)

## Required evidence surfaces

**LOCAL** applies to the code and release configuration reads, the carried isolated PostgreSQL and UI observations, and the new synthetic founder copy regression. **HOSTED PREVIEW** applies to actual preview behavior, appointment and notification receipts, named roster eligibility, and managed expiry job execution. No hosted proof step ran. Production policy configuration below refers to the release migration, which remains unapplied this round.

S15-2 established the gate from the Netlify deploy record for review `160`, exact commit `93be693f7890cf553fb70293ca43dcef34361ead`.

```json
{"id":"6b0e7d6e8dbb5c8f46eb8ffa","state":"error","published_at":null,"context":"deploy-preview"}
```

The `/scheduling-build.json` receipt awaits publication. The direct preview Supabase probe exited `56` and returned `curl: (56) CONNECT tunnel failed, response 403` and `HTTP 000 CONNECT 403`. David's existing item 11 is to add `RVA_R12_PREVIEW_PUBLISHABLE_KEY` under Netlify Builds > Deploy Previews and rebuild PR #160's preview. The clearing evidence is a published deploy receipt and matching `/scheduling-build.json` for the candidate. Managed Cloud Environment administration owns restoration and origin verification of the approved direct preview Supabase route. [Netlify deploy record](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa)

## Policy-completeness table

| Element and required surface | Observed evidence and closing |
| --- | --- |
| 1a. Instant open blocks and first come first served. **LOCAL** database and **HOSTED PREVIEW** steps 8–10. | **Closed locally, carried.** S12-5 ran `D10 accepts the first instant booking inside a host open block`. The `instant` booking became `scheduled` with one Calendar entry and one follow-up. The duplicate returned `SLOT_TAKEN`. Hosted overlap proof awaits publication, the direct route, and the S15-3 index receipt. |
| 1b. Outside-hours request is pending. **LOCAL** database and booking UI, **HOSTED PREVIEW** step 19. | **Closed locally, carried.** S12-2 run B returned `"mode":"request","before":{"status":"requested","calendar":0,"todos":0}`. The local UI test reported `request-mode selection and receipt stay distinct from a confirmed appointment`. Hosted proof awaits the gate. |
| 2a. Host decision and booker state. **LOCAL** database and UI, **HOSTED PREVIEW** steps 19–21. | **Closed locally, carried.** S12-2 run B returned `"after":{"status":"scheduled","calendar":1,"todos":1},"approvalReplay":"same single calendar entry and follow-up"`. S12-5's approval at the deadline returned `auto_declined`. Manual decline released the slot and created zero Calendar or follow-up rows. Hosted proof awaits the gate. |
| 2b. Website notification and native app push. **LOCAL** source and database, **HOSTED PREVIEW** step 20. | **Website and native queue closed locally, carried. Native registration, sender and delivery are diagnosed-and-owned.** S12-2 run B recorded `website.status=unread`, `appPush.provider=native`, `appPush.status=queued` and `noTokenDevice=missing_push_token`. The portal refreshes with `window.setInterval(refreshVisible, 30_000)`. On the exact candidate, the search `git grep -nE 'register_my_device\|push_delivery_jobs\|FirebaseMessaging\|serviceWorker\|PushManager' 93be693 -- portal supabase/functions` returned exit `1` with no matches. The candidate dispatcher at `supabase/functions/notification-delivery/index.ts:154` has `result=job.channel==="email"?await sendResend(job):await sendTwilio(job);`. The native app and push integration maintainer owns the approved authenticated device registrar, provider and token contract, sender attachment to the queue, and delivery receipt matched to the same website notification. Hosted dual-delivery needs that integration and the gate cleared. |
| 2c. Manual 20–30 minute follow-up. **LOCAL** source. | **Closed as team practice, carried.** S12-5 ran `git grep -nEi 'manual follow.?up\|20.?30.minute(s)?\|20 to 30 minute(s)?\|call or text'` across scheduling portal files and four effective policy migrations and received exit `1` and no matches. S15 separately checked the exact candidate's `portal/portal-scheduling-requests.js`, `portal/portal-scheduling-setup.js`, `portal/scheduling.html`, and the D10, team hosts, D10-A and window controls migrations with the same expression and result. Request submission calls `private.scheduling_notify_request(booking,'scheduling_booking_request')`. The call or text is a team practice. |
| 3. D10-A auto-decline and return to open slots. **LOCAL** installed rule, job and UI, **HOSTED PREVIEW** step 23. | **Closed locally at 45 minutes, carried.** Installed `private.scheduling_booking_policy.request_auto_decline_minutes` and `private.scheduling_request_timeout()` both returned `45`. S12-2 run F exercised the job's own entry point and reported `2026-12-01T12:44:59.000Z -> 0 (requested), 2026-12-01T12:45:00.000Z -> 1 (auto_declined), repeat -> 0`. S12-5 independently reported `config=45; submitted=2026-12-01T09:48:43.000Z; deadline=2026-12-01T10:33:43.000Z; job before=0; at deadline=1; at second deadline=1` and `approved control=scheduled (one Calendar item, one follow-up)`. The notice said `Pick an available time in the host's open blocks.` Its link returned to original host and purpose instant slots. Preview database administration owns managed job registration and firing evidence, and the managed return-path receipt after the gate clears. |
| 4. Coach oversight, access toggle and founders' access to any coach. **LOCAL** database and source, **HOSTED PREVIEW** step 16. | **Closed locally, carried.** S12-5 reported `D10 rejects ineligible bookers at the coach RPC, honors the coach toggle, and allows both founders` and `D10 grants a client an allowed call after verified membership and a current coach assignment`. Ending the relationship revoked structural eligibility. The toggle recorded an audit event. Hosted proof awaits the gate. |
| 5. Equal-length default preparation buffer for every host. **LOCAL** SQL and database, **HOSTED PREVIEW** step 22. | **Closed locally, carried.** Instant bookings use `greatest(purpose.duration_minutes, coalesce(w.buffer_before_minutes,purpose.buffer_before_minutes))`. Requests use `greatest(purpose.duration_minutes,purpose.buffer_before_minutes)`. S11-5 rejected a 30-minute `10:15` instant fixture with `SLOT_TAKEN` and accepted `10:30`. It rejected a 60-minute `13:45` request fixture with `SLOT_TAKEN` and accepted `14:00`. S12-2 run F carries both boundaries. Hosted proof awaits the gate. |
| 6a. Editable meeting types. **LOCAL** database and UI, **HOSTED PREVIEW** step 18. | **Closed locally, carried.** S12-2 reported `coaching_30` 30, `coaching_60` 60, `meet_greet` 15, `consult_short` 30, `consult_long` 45 and founder-only `private_planning` 50. The ordinary founder controls edit those purposes. `20261201075104_scheduling_meet_and_greet_default.sql` updates the unedited seed to 15 and preserves staff changes. Hosted per-type receipts await the gate. |
| 6b. Bookable closer population and increasing roster control. **LOCAL** database and source, **HOSTED PREVIEW** step 18. | **Synthetic capability closed locally, carried. Actual roster diagnosed-and-owned.** S12-5 reported `configured team host rosters can narrow across synthetic closer tiers` and `an explicitly provisioned Health Advocate can host without unrelated staff access`. Scheduling ownership and the authorized staff access administrator own the approved closer roster, identity matches, scoped booking permissions, and preview readback. |
| 6c. Typical Monday–Saturday availability. **LOCAL** UI and configuration, **HOSTED PREVIEW** step 4. | **Closed locally, carried.** The prior fixture reported `Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date`. Week display uses `[1, 2, 3, 4, 5, 6, 0]`. Saved windows determine the actual open days. Hosted proof awaits the gate. |
| 7a. Per-window timezone, capacity, buffers, notice, horizon and copying. **LOCAL** SQL, database and founder form, **HOSTED PREVIEW** steps 4–5. | **Persisted controls closed locally, carried. Copy diagnosed-and-fixed on this handoff and diagnosed-and-owned for the live candidate.** S12-5 reported `window-specific timezone, buffers, and capacity agree in listing and booking and keep conflicts by name`, `weekly notices and horizons replace inherited limits without turning ineligible openings into requests` and `weekly and date-specific openings retain window limits, including zero, while closures omit them`. The independent regression and handoff fix below cover an existing destination window that extends beyond the copied day. Scheduling Release Engineering owns approved integration and exact-head checks before hosted copy proof. |
| 7b. Full purpose fields, future-only changes, named conflicts, audit, and capability with no windows. **LOCAL** SQL, database and UI, **HOSTED PREVIEW** steps 3–7 and 14–16. | **Closed locally, carried.** S12-5 reported `named conflict warning blocks silent edits, supports cancel and requires confirmation of a new conflict` and `founder can clone, deactivate and reactivate data-backed purposes`. Acknowledgment preserved the existing `scheduled` booking, surfaced `person_name`, inserted the audit record and returned `[]` for the no-active-windows fixture. Verified purpose fields include duration, eligible hosts, permitted bookers, required participants, location and link, preparation, reminders and follow-up tasks. Hosted proof awaits the gate. |

The carried assignment scope is closed locally. S12-5 reported `booked appointment renders in calendar list and Scheduled board for authorized staff and advocate` and `owner assigns a board task; advocate sees both sources in My Work and moves assigned tasks`. Hosted steps 11, 12 and 17 await the gate. [Next12 commands and results](https://github.com/eaglevisiondigital/revitalizedacademy/blob/65651ca605bfc2c8376bf756be7c315c04864f39/docs/engineering/scheduling-next12/s12-5-d10-booking-policy.md) · [Next14 carried table](https://github.com/eaglevisiondigital/revitalizedacademy/blob/84386abf7977a81bd91ebc60408929e8f4afd7d7/docs/engineering/scheduling-next14/s14-5-d10-booking-policy.md)

## LOCAL availability-copy defect

**Predecessor.** Next13 fixed the loss of an opening's time zone in `3ec357d48edcb0f90d5074f399c8816af6a7a2c9`, included in `codex/rva-sn13-5` at `288ce706bb398985c12c9d6d2ebaafbf515d8d38`. Next14 recorded **diagnosed-and-fixed on its handoff lineage** and **diagnosed-and-owned at the candidate**. Its repeated-hour fixture expected `2027-11-07T08:15:00.000Z`, `2027-11-07T09:45:00.000Z`, `America/Los_Angeles` while the candidate started at `09:15:00.000Z` and rewrote the zone as `America/Chicago`. [Original fix](https://github.com/eaglevisiondigital/revitalizedacademy/commit/3ec357d48edcb0f90d5074f399c8816af6a7a2c9) · [Next14 differential](https://github.com/eaglevisiondigital/revitalizedacademy/blob/84386abf7977a81bd91ebc60408929e8f4afd7d7/docs/engineering/scheduling-next14/s14-5-d10-booking-policy.md#new-local-mixed-zone-copy-evidence)

**S15-5 new reproduction.** The synthetic founder form copies a Phoenix override across the Chicago host's daylight change into a day containing a preexisting Toronto availability exception. The form sends the ordinary `rva_scheduling_save_config` payload through its local fixture. It verifies the source remains intact and the portion of the destination exception beyond midnight keeps its zone and 60-minute notice. The opening itself must keep its Phoenix wall time and two-booking capacity. On candidate source with the new test, the run exited `1`.

```text
NODE_PATH=/workspace/revitalizedacademy/node_modules node --test --test-name-pattern='preserves the existing window past the destination day boundary' tests/staff-scheduling-setup.cjs
tests 1
pass 0
fail 1
skipped 0
actual: [ '2027-03-16T02:45:00.000Z', '2027-03-16T04:00:00.000Z', 'America/Chicago', 2 ]
expected: [ '2027-03-16T03:45:00.000Z', '2027-03-16T05:00:00.000Z', 'America/Phoenix', 2 ]
```

**Fix and verification.** The candidate converted source endpoints using the host zone. This branch ports the predecessor's isolated code fix to use `row.time_zone || zone`, shift the source-local day and time through `localInstant`, then clip the result to the destination interval. `git diff --exit-code 3ec357d48edcb0f90d5074f399c8816af6a7a2c9 -- portal/portal-scheduling-setup.js` and `git diff --exit-code 93be693f7890cf553fb70293ca43dcef34361ead -- supabase` both exited `0` with no output.

```text
NODE_PATH=/workspace/revitalizedacademy/node_modules node --test tests/staff-scheduling-setup.cjs
✔ copy day and week preserve each opening time zone across different daylight transitions
✔ copying an opening into a repeated local hour keeps both endpoints and booking controls
✔ mixed-zone copying preserves the existing window past the destination day boundary
tests 12
pass 12
fail 0
skipped 0
```

The standing frontend command exited `0` on this branch's executable tree.

```text
NODE_PATH=/workspace/revitalizedacademy/node_modules npm run test:scheduling
ℹ tests 127
ℹ pass 127
ℹ fail 0
ℹ skipped 0
```

The copy repair is verified on `codex/rva-sn15-5`. PR #160 remains on `93be693`, so it retains the defect and Scheduling Release Engineering owns integrating the repair into an approved candidate and collecting exact-head and hosted evidence for that candidate.

## Configuration and record gaps

- The effective D10-A release migration is `20261201073914_d10a_booking_request_timeout.sql`. The exact candidate read returned `request_auto_decline_minutes = 45`, `alter column request_auto_decline_minutes set default 45`, and `check (request_auto_decline_minutes = 45)`. `20261201074308_scheduling_window_booking_controls.sql:377` returned `expires_at := current_time_at + make_interval(mins => request_window);`. `20261130202000_d10_booking_policy.sql:719` returned `perform cron.schedule('rva-d10-expire-booking-requests','* * * * *','select private.scheduling_expire_requests()');`. The installed job evidence above comes from local rehearsal. The packaged production rule is 45 minutes. [D10-A migration](https://github.com/eaglevisiondigital/revitalizedacademy/blob/93be693f7890cf553fb70293ca43dcef34361ead/supabase/migrations/20261201073914_d10a_booking_request_timeout.sql)
- Superseded choices remain in the historical PR #160 round 8, 7 and 6 sections (`30, 45, or 60 minutes`), round 5 (`the production expiry value remain open`), and round 4 (`30-, 45- or 60-minute production configuration value`). Historical S9-5 `e733854a92`, S8-5 `cf327e19f8`, S7-5 `2895a50fa5`, S6-5 `f0a950ef0a`, S5-5 `9487dcbfd4`, S4-5 `b1bc55e5af`, and the predecessor migration `20261130202000_d10_booking_policy.sql:20` preserve earlier wording or the old three-value constraint. The current forward D10-A migration and the `D10-A ruled` PR section supersede it. [PR #160](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160)
- The exact standalone wording of the historical statement about ten scheduling days replacing 90 remains a named record gap with the task submitter and DT, where it should appear in the prior scheduling task record. The ruled 45-minute configuration and its local job timing have independent receipts. [Next13 policy record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/288ce706bb398985c12c9d6d2ebaafbf515d8d38/docs/engineering/scheduling-next13/s13-5-d10-booking-policy.md)

The D10 policy decision is closed. Policy implementation and acceptance still require native app delivery, the approved closer roster, integration of the copy repair into a release candidate, and the blocked hosted evidence.
