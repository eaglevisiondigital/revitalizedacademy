# S14-5 D10 booking policy

**MODE L: NOT PRODUCTION READY**

The exact PR #160 candidate remains `93be693f7890cf553fb70293ca43dcef34361ead`. The Next13 policy table stands at `288ce706bb398985c12c9d6d2ebaafbf515d8d38`. LOCAL `git diff --exit-code 93be693f7890cf553fb70293ca43dcef34361ead 65651ca605bfc2c8376bf756be7c315c04864f39 -- portal supabase` returned exit `0` with no output. The Next12 policy execution exercised the same executable portal and database tree as the current candidate. The table carries the closed evidence from Next13 and the executions it cites. This handoff adds an independent mixed-zone copy boundary on the candidate and the handoff fix. [Next13 policy table](https://github.com/eaglevisiondigital/revitalizedacademy/blob/288ce706bb398985c12c9d6d2ebaafbf515d8d38/docs/engineering/scheduling-next13/s13-5-d10-booking-policy.md) · [Next12 commands and receipts](https://github.com/eaglevisiondigital/revitalizedacademy/blob/65651ca605bfc2c8376bf756be7c315c04864f39/docs/engineering/scheduling-next12/s12-5-d10-booking-policy.md)

## Required surfaces and gate

- **LOCAL** was the declared surface for source and release configuration, isolated PostgreSQL evidence, and the synthetic founder UI fixture. The new fixture runs the ordinary founder copy form, save handler and RPC payload. Previously closed local DB and application rows retain their original evidence.
- **HOSTED PREVIEW** is required for managed fixture behavior, each notification delivery receipt, named roster authorization, the managed expiry job and its booker return flow. All hosted rows were unrun. The exact-candidate publication gate and direct preview database route govern those rows.

S14-2 quoted the following Netlify provider fields for the live candidate.

```json
{"id":"6b0e7d6e8dbb5c8f46eb8ffa","state":"error","commit_ref":"93be693f7890cf553fb70293ca43dcef34361ead","review_id":160,"branch":"codex/rva-r12-6","published_at":null,"context":"deploy-preview","error_message":"Failed during stage 'building site': Build script returned non-zero exit code: 2"}
```

The build marker read awaits publication. The direct preview Supabase probe exited `56`.

```text
curl: (56) CONNECT tunnel failed, response 403
HTTP 000
```

David's existing action-board item 11 holds the Netlify build binding and PR #160 preview rebuild. Managed Cloud Environment administration owns restoring the approved direct preview Supabase route and verifying its origin response. [Gate evidence](https://github.com/eaglevisiondigital/revitalizedacademy/blob/6a24cb23e48450ffc5272ba4f975b7767acf6989/docs/engineering/scheduling-next14/s14-2-gate.md) · [Netlify deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa)

## Policy-completeness table

| Element and required surface | Evidence and closing |
| --- | --- |
| 1a. Instant open blocks, first come first served. LOCAL DB and HOSTED PREVIEW 8–10. | **Closed locally, carried.** S12-5 ran `D10 accepts the first instant booking inside a host open block`. The `instant` booking became `scheduled` with one Calendar entry and one follow-up, and the duplicate returned `SLOT_TAKEN`. Hosted proof awaits publication and S14-3's provider receipt for the index-backed portion. |
| 1b. Outside-hours requests land pending. LOCAL DB/UI and HOSTED PREVIEW 19. | **Closed locally, carried.** S12-2 Run B returned `"mode":"request","before":{"status":"requested","calendar":0,"todos":0}`. The local UI test reported `request-mode selection and receipt stay distinct from a confirmed appointment`. Hosted proof awaits the gate. |
| 2a. Host decision and booker status. LOCAL DB/UI and HOSTED PREVIEW 19–21. | **Closed locally, carried.** S12-2 Run B returned `"after":{"status":"scheduled","calendar":1,"todos":1},"approvalReplay":"same single calendar entry and follow-up"`. S12-5 observed an approval at the deadline as `auto_declined`; its manual-decline fixture returned the slot and generated zero Calendar or follow-up rows. Hosted proof awaits the gate. |
| 2b. Website notice and native app push. LOCAL source/DB and HOSTED PREVIEW 20. | **Website and native queue closed locally, carried. Native sender and delivery diagnosed-and-owned.** S12-2 Run B recorded `website.status=unread`, `appPush.provider=native`, `appPush.status=queued`, and `noTokenDevice=missing_push_token` for host recipient routing. Portal readback is `window.setInterval(refreshVisible, 30_000)`. The native app and push integration maintainer owns supplying the approved authenticated registrar, provider and token contract, linking the sender to the queue, and recording a device delivery receipt matched to the website notice for the same request. The actual dual-delivery demonstration awaits the gate and that integration. |
| 2c. Manual 20–30 minute follow-up. LOCAL source. | **Closed as team practice, carried.** The S12-5 scoped `git grep -nEi 'manual follow.?up\|20.?30.minute(s)?\|20 to 30 minute(s)?\|call or text'` on the scheduling portal files and four effective policy migrations returned no matching lines and exit `1`. Request submission calls `private.scheduling_notify_request(booking,'scheduling_booking_request')`, while host decision and expiry paths handle the system outcomes. The booker's call or text is a team practice. |
| 3. D10-A 45-minute auto-decline and return to open slots. LOCAL installed configuration/job/UI and HOSTED PREVIEW 23. | **Closed locally at the ruled value, carried.** Installed `private.scheduling_booking_policy.request_auto_decline_minutes = 45` and `private.scheduling_request_timeout() = 45`. S12-2 Run F quoted `private.scheduling_expire_requests(): 2026-12-01T12:44:59.000Z -> 0 (requested), 2026-12-01T12:45:00.000Z -> 1 (auto_declined), repeat -> 0`. S12-5 independently reported `config=45; submitted=2026-12-01T09:48:43.000Z; deadline=2026-12-01T10:33:43.000Z; job before=0; at deadline=1; at second deadline=1` and `approved control=scheduled (one Calendar item, one follow-up)`. The job exercised the stored deadline through its own entry point. The notice said `Pick an available time in the host's open blocks.` Its return link filtered to instant slots for the original host and purpose. Preview database administration owns the managed job registration, firing and return receipts after the gate clears. |
| 4. Coach oversight, access toggle, and both founders' access to coaches. LOCAL DB/source and HOSTED PREVIEW 16. | **Closed locally, carried.** S12-5 reported `D10 rejects ineligible bookers at the coach RPC, honors the coach toggle, and allows both founders` and `D10 grants a client an allowed call after verified membership and a current coach assignment`. Ending the oversight assignment removed structural eligibility. The coach toggle changed scope and recorded an audit event. Hosted proof awaits the gate. |
| 5. Equal-length preparation default for every host. LOCAL SQL/DB and HOSTED PREVIEW 22. | **Closed locally, carried.** Instant bookings calculate `greatest(purpose.duration_minutes, coalesce(w.buffer_before_minutes,purpose.buffer_before_minutes))`. Requests calculate `greatest(purpose.duration_minutes,purpose.buffer_before_minutes)`. S11-5 rejected `10:15` with `SLOT_TAKEN` and admitted `10:30` for the 30-minute instant fixture, then rejected `13:45` with `SLOT_TAKEN` and admitted `14:00` for the 60-minute request fixture. S12-2 Run F carried both boundaries. Hosted proof awaits the gate. |
| 6a. Editable meeting types. LOCAL DB/UI and HOSTED PREVIEW 18. | **Closed locally, carried.** S12-2 quoted durations of `coaching_30` 30, `coaching_60` 60, `meet_greet` 15, `consult_short` 30, `consult_long` 45 and founder-only `private_planning` 50. The editable templates use ordinary founder controls. `20261201075104_scheduling_meet_and_greet_default.sql` corrects the unedited 20-minute seed to 15 and preserves staff-edited durations. Hosted per-type receipts await the gate. |
| 6b. Bookable closer population and increasing roster control. LOCAL DB/source and HOSTED PREVIEW 18. | **Synthetic capability closed locally, carried. Actual roster diagnosed-and-owned.** S12-5 reported `configured team host rosters can narrow across synthetic closer tiers` and `an explicitly provisioned Health Advocate can host without unrelated staff access`. Scheduling ownership and the authorized staff access administrator own the approved actual closer roster, identity matches, per-person booking permissions, and preview readback. |
| 6c. Monday–Saturday typical week. LOCAL UI/config and HOSTED PREVIEW 4. | **Closed locally, carried.** Prior fixture output was `Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date`. Week display uses `[1, 2, 3, 4, 5, 6, 0]`. Saved windows set the actual open days. Hosted proof awaits the gate. |
| 7a. Time zone, maximum bookings, buffers, notice, horizon and copy. LOCAL SQL/DB/UI and HOSTED PREVIEW 4–5. | **Persisted controls closed locally, carried. Copy defect fixed on the handoff lineage and diagnosed-and-owned at the candidate.** S12-5 reported `window-specific timezone, buffers, and capacity agree in listing and booking and keep conflicts by name`, `weekly notices and horizons replace inherited limits without turning ineligible openings into requests` and `weekly and date-specific openings retain window limits, including zero, while closures omit them`. S13-5 diagnosed and fixed the mixed-zone copy in `3ec357d48edcb0f90d5074f399c8816af6a7a2c9`, carried by `codex/rva-sn13-5` at `288ce706bb398985c12c9d6d2ebaafbf515d8d38`. The new candidate/branch differential below exercises the repeated local hour and every limit. Scheduling Release Engineering owns incorporating the fix in an approved candidate and re-verifying the resulting exact head. Hosted proof awaits publication of that head. |
| 7b. Full purpose fields, future-only edits, named conflicts, audit, and capability without windows. LOCAL SQL/DB/UI and HOSTED PREVIEW 3–7, 14–16. | **Closed locally, carried.** S12-5 reported `named conflict warning blocks silent edits, supports cancel and requires confirmation of a new conflict` and `founder can clone, deactivate and reactivate data-backed purposes`. The existing booking remained `scheduled` after acknowledgment, `person_name` surfaced, `scheduling_config_audit` received the change, and the no-active-windows capability fixture returned `[]`. The verified form fields include duration, eligible hosts, permitted bookers, required participants, location and link, preparation, reminders, and follow-up tasks. Hosted proof awaits the gate. |

The previously established assignment scope is closed locally on carried evidence. The S12-5 frontend execution reported `booked appointment renders in calendar list and Scheduled board for authorized staff and advocate` and `owner assigns a board task; advocate sees both sources in My Work and moves assigned tasks`. Hosted steps 11, 12, and 17 await the gate.

## New LOCAL mixed-zone copy evidence

Next13 described the cause as losing the source window's own zone and changing its local clock across different daylight transitions. Its original check on the fixed branch reported `tests 125`, `pass 125`, `fail 0`, `skipped 0` from `npm run test:scheduling`. New evidence holds the synthetic host in `America/Chicago` and copies an `America/Los_Angeles` 01:15–01:45 opening into the repeated local hour on November 7, 2027. It requires the earlier possible start, later possible end, the source time zone, and all five saved booking controls to survive the copy, including a zero-minute configured prep buffer.

The remote PR branch read back `93be693f7890cf553fb70293ca43dcef34361ead`, and `git merge-base --is-ancestor 3ec357d48edcb0f90d5074f399c8816af6a7a2c9 93be693f7890cf553fb70293ca43dcef34361ead` returned exit `1`. The candidate's exact `portal/portal-scheduling-setup.js` was extracted with `git show` into an isolated scratch directory. With the new test file presented to that source, `NODE_PATH=/workspace/revitalizedacademy/node_modules node --test --test-name-pattern='repeated local hour' tests/staff-scheduling-setup.cjs` returned:

```text
tests 1
pass 0
fail 1
skipped 0
actual: [ '2027-11-07T09:15:00.000Z', '2027-11-07T09:45:00.000Z', 'America/Chicago' ]
expected: [ '2027-11-07T08:15:00.000Z', '2027-11-07T09:45:00.000Z', 'America/Los_Angeles' ]
```

The handoff descends from the original fix. The fixed implementation computes the calendar shift from the selected dates, converts source endpoints in `row.time_zone || zone`, and reconstructs each endpoint with `localInstant(addDays(local.slice(0, 10), dayShift), local.slice(11), windowZone, isEnd)`. It writes `copiedWindow(startsAt, endsAt, type, row, windowZone)` through the existing save path. `git diff --exit-code 93be693f7890cf553fb70293ca43dcef34361ead 3ec357d48edcb0f90d5074f399c8816af6a7a2c9 -- supabase` returned exit `0` with no output.

`NODE_PATH=/workspace/revitalizedacademy/node_modules node --test tests/staff-scheduling-setup.cjs` on this handoff's tree returned:

```text
✔ weekly and date-specific openings retain window limits, including zero, while closures omit them
✔ copy day and week preserve local hours through daylight changes and leave the source in place
✔ copy day and week preserve each opening time zone across different daylight transitions
✔ copying an opening into a repeated local hour keeps both endpoints and booking controls
tests 11
pass 11
fail 0
skipped 0
```

`NODE_PATH=/workspace/revitalizedacademy/node_modules npm run test:scheduling` exited `0` on the handoff tree with the new regression.

```text
ℹ tests 126
ℹ pass 126
ℹ fail 0
ℹ skipped 0
```

The copy item is diagnosed-and-fixed on the handoff. It stays diagnosed-and-owned for the release candidate, with Scheduling Release Engineering responsible for approved integration, exact-head regression evidence and the hosted copy exercise. [Original fix](https://github.com/eaglevisiondigital/revitalizedacademy/commit/3ec357d48edcb0f90d5074f399c8816af6a7a2c9)

## Configuration and record gaps

- **Released 45-minute configuration.** `git show 93be693:supabase/migrations/20261201073914_d10a_booking_request_timeout.sql` showed `request_auto_decline_minutes = 45`, `alter column request_auto_decline_minutes set default 45` and `check (request_auto_decline_minutes = 45)`. The candidate `20261201074308_scheduling_window_booking_controls.sql:377` has `expires_at := current_time_at + make_interval(mins => request_window)`. The original policy migration registers `cron.schedule('rva-d10-expire-booking-requests','* * * * *','select private.scheduling_expire_requests()')` when `cron.job` exists. The stored deadline determines job eligibility. The release configuration is packaged and production SQL remains unapplied. [Candidate timeout migration](https://github.com/eaglevisiondigital/revitalizedacademy/blob/93be693f7890cf553fb70293ca43dcef34361ead/supabase/migrations/20261201073914_d10a_booking_request_timeout.sql)
- **Native app integration.** The carried LOCAL `git grep -nE 'register_my_device|push_delivery_jobs|FirebaseMessaging|serviceWorker|PushManager' 93be693 -- portal supabase/functions` returned no matches and exit `1`. The candidate Edge dispatcher reads `result=job.channel==="email"?await sendResend(job):await sendTwilio(job);`. The pinned baseline defines `public.register_my_device`, the `AFTER INSERT ON member_notifications` trigger and `d.user_id=new.user_id and d.revoked_at is null`. This establishes a queue and the precise implementation boundary the app and push integration maintainer owns. [S12-5 wiring read](https://github.com/eaglevisiondigital/revitalizedacademy/blob/65651ca605bfc2c8376bf756be7c315c04864f39/docs/engineering/scheduling-next12/s12-5-d10-booking-policy.md#local-source-evidence)
- **Superseded wording.** Historical PR #160 sections for rounds 8, 7, and 6 carry `David and Justyn own the production expiry setting of 30, 45, or 60 minutes` or the equivalent without the Oxford comma. Round 5 says `the production expiry value remain open`. Round 4 says `David and Justyn own the 30-, 45- or 60-minute production configuration value`. These passages, the historical S9-5 (`e733854a92`), S8-5 (`cf327e19f8`), S7-5 (`2895a50fa5`), S6-5 (`f0a950ef0a`), S5-5 (`9487dcbfd4`), and S4-5 (`b1bc55e5af`) reports, and the original three-value migration constraint are superseded by the current `Next scheduling round · D10-A ruled` PR section and the forward 45-minute migration. [PR #160](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160)
- **Historical wording record gap.** The exact standalone statement about the interim next-ten-scheduling-days window replacing the prior 90 remains with the historical task submitter and DT in the scheduling task record. S13-5 carried this gap. The candidate's 45-minute rule has independent SQL and installed-job evidence. [Next13 policy record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/288ce706bb398985c12c9d6d2ebaafbf515d8d38/docs/engineering/scheduling-next13/s13-5-d10-booking-policy.md#configuration-and-evidence-gaps)

The policy implementation and acceptance remain open for native app delivery, approved closer roster evidence, candidate copy integration, and hosted verification. The 45-minute policy decision is closed.
