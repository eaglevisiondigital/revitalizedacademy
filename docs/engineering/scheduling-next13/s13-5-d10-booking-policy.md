# S13-5 D10 booking policy

**MODE L: NOT PRODUCTION READY**

The exact PR #160 candidate is `93be693f7890cf553fb70293ca43dcef34361ead`. This handoff carries the [S12-5 row-by-row record and command transcripts](https://github.com/eaglevisiondigital/revitalizedacademy/blob/65651ca605bfc2c8376bf756be7c315c04864f39/docs/engineering/scheduling-next12/s12-5-d10-booking-policy.md) and [S12-2 local acceptance evidence](https://github.com/eaglevisiondigital/revitalizedacademy/blob/bf2a9e0243da91758f25eb1b49df58c75b726c2b/docs/engineering/scheduling-next12/s12-2-local-remainder.md). The S12-5 test branch ran on the same application and migration tree as this candidate. Evidence already closed on that tree is carried at its recorded surface. The copy-forward fix on this handoff branch is identified separately below.

## Required surfaces and gate

- **LOCAL** for source, installed SQL configuration, synthetic PostgreSQL records and synthetic browser fixtures. The copy-forward check exercises the ordinary founder form, save action and submitted RPC payload in the existing local DOM fixture.
- **HOSTED PREVIEW** for portal behaviors with managed fixtures, actual web and native notification delivery, actual roster permissions, managed timer execution and hosted return flow. All hosted results in the table await publication of the exact candidate and restoration of the preview route. The hosted policy verification was unrun.

S13-2 read the exact candidate's Netlify deploy `6b0e7d6e8dbb5c8f46eb8ffa` with `state: error`, `published_at: null`, and `Failed during stage 'building site': Build script returned non-zero exit code: 2`. The build marker was unavailable at the candidate head. The direct probe of `ferlxtisjxdvkjkgkqiy.supabase.co` returned exit `56`, `curl: (56) CONNECT tunnel failed, response 403`, then `000`. The Managed Cloud Environment administrator owns restoration of that direct route. David's existing action-board item 11 covers the Netlify Deploy Previews variable binding and PR #160 preview rebuild. [Netlify deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa)

## Policy-completeness table

| Element and required surface | Evidence and closing |
| --- | --- |
| 1a. Instant open blocks, first come first served. LOCAL DB and HOSTED PREVIEW 8–10. | **Closed locally on carried evidence.** S12-5 reported `D10 accepts the first instant booking inside a host open block`. `instant` became `scheduled`, with one Calendar item and one follow-up, and a duplicate returned `SLOT_TAKEN`. The S13-3 receipt governs the hosted index-backed proof. |
| 1b. Outside-hours requests land pending. LOCAL DB/UI and HOSTED PREVIEW 19. | **Closed locally on carried evidence.** S12-2 Run B returned `"mode":"request","before":{"status":"requested","calendar":0,"todos":0}`. S12-5 reported `request-mode selection and receipt stay distinct from a confirmed appointment`. |
| 2a. Host decision and booker status. LOCAL DB/UI and HOSTED PREVIEW 19–21. | **Closed locally on carried evidence.** S12-2 Run B returned `"after":{"status":"scheduled","calendar":1,"todos":1},"approvalReplay":"same single calendar entry and follow-up"`. S12-5 recorded an approval at the deadline as `auto_declined`; its manual-decline fixture returned the slot with no Calendar item or follow-up. |
| 2b. Website notice and native app push. LOCAL source/DB and HOSTED PREVIEW 20. | **Website and queue closed locally. Native sender and delivery diagnosed-and-owned.** S12-2 Run B recorded `website.status=unread`, `appPush.provider=native`, `appPush.status=queued` and `noTokenDevice=missing_push_token`, using the same host recipient for both deliveries. Candidate portal line 237 runs `window.setInterval(refreshVisible, 30_000)`. Registration RPC, recipient filter, and queue trigger are carried below. The native app and push integration maintainer owns the approved authenticated registrar and provider token protocol, queue dispatch integration, and a synthetic device delivery receipt matched to the website notice for the same request. The app client and provider integration are absent from the scheduling candidate. |
| 2c. Manual 20–30 minute follow-up. LOCAL source. | **Closed as team practice on carried evidence.** The scoped S12-5 source search below returned no matching lines, exit `1`. The scheduler uses `private.scheduling_notify_request(booking,'scheduling_booking_request')` and has host decision and expiry paths. The booker's manual call or text remains team practice. |
| 3. D10-A 45-minute auto-decline and the booker's return. LOCAL installed config/job/UI and HOSTED PREVIEW 23. | **Closed locally at the ruled value on carried evidence.** Installed `private.scheduling_booking_policy.request_auto_decline_minutes = 45` and `private.scheduling_request_timeout() = 45`. S12-2 Run F quoted `private.scheduling_expire_requests(): 2026-12-01T12:44:59.000Z -> 0 (requested), 2026-12-01T12:45:00.000Z -> 1 (auto_declined), repeat -> 0`. S12-5 independently reported `config=45; submitted=2026-12-01T09:48:43.000Z; deadline=2026-12-01T10:33:43.000Z; job before=0; at deadline=1; at second deadline=1` and `approved control=scheduled (one Calendar item, one follow-up)`. The scheduler job used its own stored deadline, and the booker notice said `Pick an available time in the host's open blocks.` The return link filtered to instant availability for the original host and purpose. Preview database administration owns the managed registration, firing and return readbacks. |
| 4. Coach oversight, host toggle, and both founders' coach access. LOCAL DB/source and HOSTED PREVIEW 16. | **Closed locally on carried evidence.** S12-5 reported `D10 rejects ineligible bookers at the coach RPC, honors the coach toggle, and allows both founders` and `D10 grants a client an allowed call after verified membership and a current coach assignment`. Ending the assignment removed structural eligibility. The configured coach toggle changed scope and recorded an audit event. |
| 5. Equal-length preparation default for every host. LOCAL SQL/DB and HOSTED PREVIEW 22. | **Closed locally on carried evidence.** Instant uses `greatest(purpose.duration_minutes, coalesce(w.buffer_before_minutes,purpose.buffer_before_minutes))`; request uses `greatest(purpose.duration_minutes,purpose.buffer_before_minutes)`. S11-5 rejected `10:15` with `SLOT_TAKEN` and admitted `10:30` for a 30-minute instant slot. It rejected `13:45` with `SLOT_TAKEN` and admitted `14:00` for a 60-minute request slot. S12-2 Run F carried both boundaries. |
| 6a. Editable purpose types. LOCAL DB/UI and HOSTED PREVIEW 18. | **Closed locally on carried evidence.** S12-2 quoted confirmed durations of `coaching_30` 30, `coaching_60` 60, `meet_greet` 15, `consult_short` 30, `consult_long` 45 and founder-only `private_planning` 50. S12-5 carried the editable template finding and the `20261201075104_scheduling_meet_and_greet_default.sql` seed correction from 20 minutes to 15 for unedited purposes. |
| 6b. Bookable closer population and control up the chain. LOCAL DB/source and HOSTED PREVIEW 18. | **Synthetic capability closed locally. Actual roster diagnosed-and-owned.** S12-5 reported `configured team host rosters can narrow across synthetic closer tiers` and `an explicitly provisioned Health Advocate can host without unrelated staff access`. Scheduling ownership and the authorized staff access administrator own the approved preview closer roster, identity matches, per-person booking permissions and preview readback. |
| 6c. Monday–Saturday typical week. LOCAL UI/config and HOSTED PREVIEW 4. | **Closed locally.** The carried and branch regression both reported `Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date`. Week starts with day order `[1, 2, 3, 4, 5, 6, 0]`, while saved windows determine the actual days. |
| 7a. Per-window timezone, max bookings, buffers, notice, horizon, and copy. LOCAL SQL/DB/UI and HOSTED PREVIEW 4–5. | **Carried locally for the persisted limits and diagnosed-and-fixed on this branch for copy-forward.** S12-5 reported `window-specific timezone, buffers, and capacity agree in listing and booking and keep conflicts by name`, `weekly notices and horizons replace inherited limits without turning ineligible openings into requests`, and `weekly and date-specific openings retain window limits, including zero, while closures omit them`. This round reproduced a different-zone copy shifting the window's clock and metadata at a DST boundary on PR #160. Branch commit `3ec357d48edcb0f90d5074f399c8816af6a7a2c9` closes that defect in local day and week copy tests only for the S13-5 branch. Scheduling Release Engineering owns carrying the change into the release candidate through the approved sequence and re-verifying the new exact head. |
| 7b. Full purpose fields, future-only changes, named conflicts, audit, and capability without active windows. LOCAL SQL/DB/UI and HOSTED PREVIEW 3–7 and 14–16. | **Closed locally on carried evidence.** S12-5 reported `named conflict warning blocks silent edits, supports cancel and requires confirmation of a new conflict` and `founder can clone, deactivate and reactivate data-backed purposes`. The existing booking remained `scheduled` after acknowledgment, the affected `person_name` was surfaced, `scheduling_config_audit` received the change, and the empty-capability fixture listed `[]`. The form's verified fields cover duration, eligible hosts and bookers, required participants, meeting location/link, preparation, reminders, and follow-up tasks. |

The existing appointment board, task Kanban, and combined My Work scope is **closed locally on carried evidence**. S12-5 reported `booked appointment renders in calendar list and Scheduled board for authorized staff and advocate` and `owner assigns a board task; advocate sees both sources in My Work and moves assigned tasks`. S13-2 carries the HOSTED PREVIEW items 11, 12, and 17.

## S13-5 copy-forward execution

The earlier fixture expected the copied exception to have the founder's time zone even when the source used a different zone. That lost the window's own zone. Copying through a daylight transition that differs between the host and window zones also changed the opening's wall time. The added regression holds the founder in `America/Chicago` and copies a 09:00 `Europe/London` weekly opening through Chicago's daylight change. The ordinary save writes a dated opening. The week fixture separately verifies the `Asia/Tokyo` source's day offset relative to the host calendar. The focused check used the installed workspace dependencies and synthetic JSDOM form path.

```sh
node --test --test-name-pattern='preserve each opening time zone' tests/staff-scheduling-setup.cjs
```

```text
✖ copy day and week preserve each opening time zone across different daylight transitions
ℹ tests 1
ℹ pass 0
ℹ fail 1
ℹ skipped 0
actual: [ [ '2027-03-15T08:00:00.000Z', '2027-03-15T09:00:00.000Z', 'America/Chicago', 2 ] ]
expected: [ [ '2027-03-15T09:00:00.000Z', '2027-03-15T10:00:00.000Z', 'Europe/London', 2 ] ]
```

The fix in `portal/portal-scheduling-setup.js` translates each source endpoint by the selected calendar-day delta in the source window zone and writes that zone to the copied opening. It keeps the selected destination dates bounded in the host calendar and passes the window's booking controls through the existing copy helper. The new expectations preserve London's 09:00–10:00 and the source maximum of 2, and Tokyo's 01:00–02:00 and its source minimum notice of 45. The existing same-zone copy, zero-value limits, and daylight cases still pass.

```sh
node --test tests/staff-scheduling-setup.cjs
```

```text
✔ weekly and date-specific openings retain window limits, including zero, while closures omit them
✔ copy day and week preserve local hours through daylight changes and leave the source in place
✔ copy day and week preserve each opening time zone across different daylight transitions
ℹ tests 10
ℹ pass 10
ℹ fail 0
ℹ skipped 0
```

`npm run test:scheduling` on the S13-5 application code subsequently reported

```text
✔ copy day and week preserve each opening time zone across different daylight transitions (265.071054ms)
ℹ tests 125
ℹ pass 125
ℹ fail 0
ℹ skipped 0
```

`git diff --exit-code 93be693f7890cf553fb70293ca43dcef34361ead 65651ca605bfc2c8376bf756be7c315c04864f39 -- portal supabase` returned exit `0` with no output, confirming the application and SQL equivalence for the carried S12-5 results. The branch fix itself changes only founder copy behavior and its regression coverage.

The branch fix is a candidate prerequisite for the next release package. It has no migration changes. Hosted verification at the approved updated release candidate must still exercise the copied window controls.

## Configuration and evidence gaps

- **D10-A released SQL.** `20261201073914_d10a_booking_request_timeout.sql` sets `request_auto_decline_minutes = 45`, `alter column request_auto_decline_minutes set default 45` and `check (request_auto_decline_minutes = 45)`. `20261201074308_scheduling_window_booking_controls.sql` computes `expires_at := current_time_at + make_interval(mins => request_window)`. The original policy migration registers `cron.schedule('rva-d10-expire-booking-requests','* * * * *','select private.scheduling_expire_requests()')` when `cron.job` exists. The cron cadence schedules job attempts and the stored deadline sets the expiry threshold. The isolated S12-5 job's exact 45-minute transition and idempotent repeat are local receipts. The production migration remains unapplied.
- **Delivery wiring.** `20261201001949_d10_request_outcome_links.sql` selects `case when p_event = 'scheduling_booking_request' then booking.host_user_id else booking.advocate_user_id end`. The pinned baseline `afed8496a80338aa81476397c75654c30f923e5a` defines `public.register_my_device`, `queue_push_delivery_trigger` as `AFTER INSERT ON member_notifications` and the device filter `d.user_id=new.user_id and d.revoked_at is null`. The carried source read `git grep -nE 'register_my_device|push_delivery_jobs|FirebaseMessaging|serviceWorker|PushManager' 93be693 -- portal supabase/functions` returned exit `1` with no matches. The candidate dispatch expression in `supabase/functions/notification-delivery/index.ts` is `result=job.channel==="email"?await sendResend(job):await sendTwilio(job);`. The native registrar and sender have no approved client and provider contract here. The native app and push integration maintainer owns that precise implementation and delivery gap.
- **Manual team practice read.** `git grep -nEi 'manual follow.?up|20.?30.minute(s)?|20 to 30 minute(s)?|call or text' 93be693 -- portal/portal-scheduling-requests.js portal/portal-scheduling-setup.js supabase/migrations/20261130202000_d10_booking_policy.sql supabase/migrations/20261130224709_d10_advocate_team_hosts.sql supabase/migrations/20261201001949_d10_request_outcome_links.sql supabase/migrations/20261201074308_scheduling_window_booking_controls.sql` returned no output and exit `1`, consistent with the carried S12-5 finding.
- **Superseded expiry wording.** PR #160's historical Next Round 8, 7, and 6 sections say `David and Justyn own the production expiry setting of 30, 45, or 60 minutes` or the equivalent without an Oxford comma. Round 5 says `the production expiry value remain open`. Round 4 says `David and Justyn own the 30-, 45- or 60-minute production configuration value`. The current `Next scheduling round · D10-A ruled` PR section and the released 45-minute configuration supersede all of those passages. S12-5 also identified the historical S9-5 (`e733854a92`), S8-5 (`cf327e19f8`), S7-5 (`2895a50fa5`), S6-5 (`f0a950ef0a`), S5-5 (`9487dcbfd4`), and S4-5 (`b1bc55e5af`) records as superseded. The prior migration constraint `request_auto_decline_minutes in (30,45,60)` is migration history superseded by the forward D10-A constraint. [PR #160](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160)
- **Historical wording record gap.** The exact standalone statement about an interim next-ten-scheduling-days window replacing the prior 90 remains with the historical task submitter and DT in the scheduling task record, as S12-5 carried from [S11-1](https://github.com/eaglevisiondigital/revitalizedacademy/blob/6338445de5ea5adf1058d9b30e8c57641bbf5e89/docs/engineering/scheduling-next11/s11-1-establishment.md). The current executable 45-minute rule is established independently by the forward SQL and the carried installed-configuration and job receipts.

Policy completeness still requires the exact-candidate hosted behavior, app device delivery, approved roster configuration and managed expiry evidence. It also requires carrying the locally verified copy fix into the release candidate and verifying that candidate. The S13-5 branch records the fix, and PR #160 retained the original tested head for the round's gate.
