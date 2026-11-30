# S5-5 D10 booking policy and scheduling inputs

Mode B. The hosted policy run did not run. Both corrected Netlify preview requests returned `curl: (56) CONNECT tunnel failed, response 403` in S5-2. The local tests below use synthetic accounts and disposable state.

The integrated candidate opened at `7185799141ed9b76cad8f8d315f46e65b07c6b83`. The S4-5 branch head was `b1bc55e5afb806e78dc1ed675df54e7ca08ba65d` with policy implementation and output at `139c746f2a3637fbfcb4faf973d5b5f8f3445be8`. Between the implementation commit and the integrated opening head, `git diff --name-status` returned only `M tests/backend/round12-scheduling-rules.test.cjs` for the reverse-order rollback rehearsal. [S4-5 closing source](https://github.com/eaglevisiondigital/revitalizedacademy/blob/b1bc55e5afb806e78dc1ed675df54e7ca08ba65d/docs/engineering/scheduling-next4/s4-5.md)

## S4-5 table as issued

| Policy element | Closing state | Evidence |
| --- | --- | --- |
| Instant booking inside open blocks | EXISTS | Instant booking is available for provisioned hosts with configured open windows. Founders can configure their own windows, and authorized admins can configure coach windows. The opening record locates `private.scheduling_open_windows` and `private.scheduling_booking`. Local proof at `139c746` returned `D10 accepts instant booking inside a host open block without a configured request deadline`. |
| Pending request outside open hours | BUILT THIS ROUND | `139c746` returned `D10 request stays separate until its host approves, then generates one calendar entry and follow-up`. The request is separately displayed and does not create calendar or task records before approval. |
| Host approval or decline and booker status | BUILT THIS ROUND | `139c746` returned `D10 manual decline returns the slot and creates no calendar entry or follow-up` and `booker sees approval and expiry and can return to open slots for the affected host`. |
| Website and app push notification | OPEN | `139c746` returned `D10 new request creates one private website notice and routes push only to the host’s registered device` and `staff host receives a website request notice, can approve or decline, and can disable a structural booker`. The website notice and app push job are implemented. Transport to the app remains open with the native app platform maintainer. The pinned `ARCHITECTURE.md` at `afed849` says, “backend tables/RPCs and settings exist; native client retry/sync and a working APNs/FCM delivery path were not demonstrated.” The current candidate's notification worker implements email and SMS. The baseline push queue respects device preferences and quiet hours, which the native delivery proof must account for. The scheduled delivery worker or receiver for `public.push_delivery_jobs` was not located. |
| Scheduled, configurable auto-decline | BUILT THIS ROUND | `139c746` returned `D10 expiry uses the configured deadline, releases the request slot, and directs the booker to open availability`. Managed PostgreSQL registers `rva-d10-expire-booking-requests` every minute where `pg_cron` is installed. Local proof invoked the same SQL expiry function on a disposable fixture and verified its state change. Production and preview scheduler registration have no receipt. |
| Coach structure, own host control, and Justyn/Elle exception | BUILT THIS ROUND | `139c746` returned `D10 rejects ineligible bookers at the coach RPC, honors the coach toggle, and allows both founders` and `D10 grants a client an allowed call after verified membership and a current coach assignment`. |
| Matching-length prep buffer | BUILT THIS ROUND | `139c746` returned `D10 matching preparation blocks a 30-minute instant slot and a 60-minute request slot`. The tests verified slot omission and a direct booking attempt refusal at both lengths. |
| Auto-decline production minutes | OPEN | David and Justyn own selection of 30, 45, or 60. The one named setting is `private.scheduling_booking_policy.request_auto_decline_minutes`. It defaults to null, which keeps request slots disabled until configured. The tests use 30 and 45 minutes in disposable local fixtures only. |

## Verification before changes

The eight policy cases above were the database cases at `139c746`. The prior outputs were `ℹ tests 274`, `ℹ pass 274`, `ℹ fail 0` for the database and `ℹ tests 118`, `ℹ pass 118`, `ℹ fail 0` for the focused frontend. The populated rollback at `7185799` returned `ℹ tests 12`, `ℹ pass 12`, `ℹ fail 0`. The current runs below validate a changed candidate.

| Element | Reading at `7185799` |
| --- | --- |
| (a) Open blocks | `private.scheduling_open_windows` and `private.scheduling_can_edit_host` in the Round 12 scheduling migration establish the effective windows and authority. `private.scheduling_slots_for_actor` and `private.scheduling_booking` in the D10 migration distinguish the `instant` path. Founders manage their own open windows. Authorized admins manage other hosts’ windows under the design’s configuration gate. |
| (b) Request outside open hours | `private.scheduling_slots_for_actor` offers free outside-hours slots as `request` only with a configured deadline and sufficient prep time. `private.scheduling_booking` records `requested` and stores its separate payload. `private.scheduling_calendar` returns the booking once approved. |
| (c) Host approval, decline and booker status | `private.scheduling_decide_request` locks the host and request, checks the deadline and eligibility, and uses `private.scheduling_confirm_booking` on approval. `private.scheduling_decline_request` releases the reservation. `portal/portal-scheduling-requests.js` renders the pending and resulting states and links the booker to open blocks. |
| (d) Website and app push | `private.scheduling_notify_request` creates the website notice. The pinned notification trigger routes to eligible devices. The browser request panel and recipient-only website row are covered. The tests prove `queued` push jobs and `blocked` jobs for missing tokens. The tracked candidate has no native app enrollment caller, push delivery worker, or APNs/FCM receiver. The existing Edge delivery function uses email and SMS. |
| (e) Scheduled expiry | `private.scheduling_booking_policy` accepts 30, 45, or 60 and leaves the singleton value unset. The D10 migration defines `private.scheduling_expire_requests` and registers `rva-d10-expire-booking-requests` every minute where `pg_cron` is installed. The prior local test invoked this same function. Managed registration and automatic firing need a preview receipt. |
| (f) Coach structure, adjustment and founder access | `private.scheduling_coach_bookers` reads current coach assignments and live booker identities, and `private.scheduling_booker_is_eligible` combines the purpose audience with the roster and host preferences. The scoped list and setter let hosts toggle their bookers. The two active founder bindings may book any provisioned coach eligible for the selected purpose. The original default enables eligible people unless individually disabled. |
| (g) Matching-length prep | `private.scheduling_slots_for_actor`, `private.scheduling_booking` and the reservation exclusion check use the meeting duration as the prep minimum. The prior proof tests a 30-minute instant slot and a 60-minute request slot. A longer explicit buffer is preserved. |
| (h1) Meeting types | The editor and the purpose RPC supported arbitrary integer lengths. The seeded Meet and Greet was 20 minutes, the consultation was 45, and the editor offered no coaching or private-meeting templates. The prior S4-5 table did not cover these additional inputs. |
| (h2) Bookable population and tightening controls | The existing table limited capability types to `founder` and `coach` under `staff_access`. The eligible-hosts default in the editor meant either founder. The D10 lookup returned any active provisioned host when no explicit IDs were set. Staff role keys are owner, admin, coach, financial, and support. No business roster identifies every approved closer, and no rank source was available to map senior Health Advocates, managers and executives to booking controls automatically. The prior S4-5 table did not cover this input. |
| (h3) Monday–Saturday | `staff_availability_rules.day_of_week`, `private.scheduling_open_windows` and `portal/portal-scheduling-setup.js` support Monday through Saturday, Sunday and exceptions. The prior scheduling editor case saved only Monday–Friday. The prior S4-5 table did not cover this input. |
| Production expiry minutes | No production value was chosen. The S4-5 choice remains with David and Justyn. |

## Implemented changes

- `553df44789e9696a2034493ffd2eacf7602a3996` adds draft templates for 30- and 60-minute coaching, a 15-minute Meet and Greet, a Health Consultation initialized at 30 minutes and editable to 45, and a customizable private meeting initially scoped to Founders. A founder can save and activate a purpose through the existing editor. The stored 20-minute seeded Meet and Greet was left as configured. The calendar snapshot for existing bookings is unchanged.
- `dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c` adds an explicit `team` scheduling capability for active onboarded staff. The team capability requires an individual opt-in roster. Its approved members must remain current. The host can enable or disable preprovisioned entries through the existing audited host controls. Booking and approval both recheck eligibility. Founders and coaches retain the existing default for their structural groups. A tighter opt-in policy is configurable per host, and Justyn and Elle retain the coach-booking exception. The migration restores the either-founder default for empty purpose host selections so team and coach hosts must be selected explicitly. Team capability and roster entries require authorized provisioning in the same staff model. The software does not infer qualification, create identities, or assign staff roles from business titles.
- The existing recurring editor supports Monday through Saturday. The test covers saving exactly those windows with Sunday still configurable and no automatically inserted availability. Request mode may consider otherwise free time outside those windows unless the host’s configuration explicitly closes it.
- The call-or-text follow-up stays a manual team practice.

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

## Hosted acceptance

Part 4 did not run in Mode B. The outside-hours booking, delivery on the website and native app, approval side effects, and occupied prep interval have no hosted result this round.

## Supplementary migration and rollback

`20261130211614_d10_team_scheduling_hosts.sql` follows `20261130202000_d10_booking_policy.sql`. Migration SHA-256 `9dfc3653b1c81fe9783a7e8b71827c60f8eb0f193400efd92c7d163e5c591787`. Its paired rollback has SHA-256 `64b20fb426b107d5933b74f559809bc1e848366ca2102ae20060a3c4ab34a33b`. Apply through the release owner’s approved migration workflow once the preview proof authorizes release. Reverse order is team scheduling, D10, calendar/project tasks, then scheduling rules. The team rollback rejects removing a configured team capability or opt-in roster policy until the operator reviews the configuration. Existing booked records are protected by the reverse-order rehearsal. These migrations and rollbacks were exercised locally.

## Local output at the code head

`npm run test:backend` on a disposable PostgreSQL 17 database, after restoring the pinned baseline and all candidate migrations. `dfc7290` adds three database cases to the Round 4 suite.

```text
✔ D10 accepts instant booking inside a host open block without a configured request deadline (708.8332ms)
✔ D10 request stays separate until its host approves, then generates one calendar entry and follow-up (463.481007ms)
✔ D10 manual decline returns the slot and creates no calendar entry or follow-up (642.213631ms)
✔ D10 expiry uses the configured deadline, releases the request slot, and directs the booker to open availability (312.572045ms)
✔ D10 rejects ineligible bookers at the coach RPC, honors the coach toggle, and allows both founders (390.330203ms)
✔ D10 grants a client an allowed call after verified membership and a current coach assignment (388.069019ms)
✔ D10 matching preparation blocks a 30-minute instant slot and a 60-minute request slot (615.815443ms)
✔ D10 new request creates one private website notice and routes push only to the host’s registered device (32.101545ms)
✔ provisioned team hosts apply individual booker approval to host lists, slots and bookings (2700.749726ms)
✔ configured Meet and Greet and consultation lengths carry through slots and confirmed bookings (969.298535ms)
✔ explicit coach approval tightens booker scope and preserves the structural rule and founder access (373.577053ms)
ℹ tests 277
ℹ pass 277
ℹ fail 0
ℹ skipped 0
```

`RVA_TEST_SCHEDULING_ROLLBACK=1 RVA_TEST_FILE=round12-scheduling-rules.test.cjs npm run test:backend` on its own disposable database. The team guard is the additional case beyond the prior 12-case rehearsal.

```text
✔ team scheduling rollback refuses to erase an active explicit booker policy (3.342289ms)
✔ rollback in a populated local database archives Round 12 records and restores legacy configuration (41.208899ms)
ℹ tests 13
ℹ pass 13
ℹ fail 0
ℹ skipped 0
```

`npm run test:scheduling` on the code head. The meeting template test adds one case to the focused frontend suite. The weekday proof extends an existing case.

```text
✔ request-mode selection and receipt stay distinct from a confirmed appointment (31.409227ms)
✔ staff host receives a website request notice, can approve or decline, and can disable a structural booker (35.668019ms)
✔ booker sees approval and expiry and can return to open slots for the affected host (29.206419ms)
✔ Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date (866.704258ms)
✔ founder saves editable coaching, Meet and Greet, health consultation and private meeting templates as inactive purposes (456.53025ms)
ℹ tests 119
ℹ pass 119
ℹ fail 0
ℹ skipped 0
```
