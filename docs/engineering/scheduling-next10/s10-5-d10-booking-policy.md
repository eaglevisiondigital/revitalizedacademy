# S10-5 D10 booking policy

**MODE A. D10-A is set to 45 minutes in the candidate and verified in the local database fixture. Policy completeness remains open on hosted behavior, native app delivery and approved closer configuration.**

## Starting policy and verification surfaces

S9-5's closing at `e733854a92b3ceead85d85c3f2d8ac87392edd3b` classified instant blocks, pending requests, decisions, the expiry mechanism, coach eligibility, matching prep, meeting types and the Monday–Saturday pattern as verified from S8-5. It kept website plus native delivery, the actual closer roster and the expiry setting open. The exact setting row said “David and Justyn own the choice of 30, 45 or 60 for `private.scheduling_booking_policy.request_auto_decline_minutes`. Production value remains unset in the candidate.” David's ruling supersedes that row. The opening candidate was `629210135fc51db2b51797ad941467c0ddf90326`. [S9-5 closing table](https://github.com/eaglevisiondigital/revitalizedacademy/blob/e733854a92b3ceead85d85c3f2d8ac87392edd3b/docs/engineering/scheduling-next9/s9-5-d10-booking-policy.md#closing-policy-completeness-table)

The required surfaces for this handoff are LOCAL for source, configuration and synthetic fixture verification, and HOSTED PREVIEW for visible policy behavior, true native push delivery, fixture roles and scheduled expiry timing. The local verification commands below use disposable PostgreSQL on loopback or Node browser fixtures. Hosted results depend on S10-2's exact-head acceptance. The policy's production setting is packaged as source SQL and read from the restored candidate locally. Production deployment and provider configuration belong to the release step.

## Quoted gate evidence and hosted closing

The Cloud Environment's opening and confirmation records state restricted, enforced networking. The custom allowlist was:

```text
6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app
6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app
```

| Fresh probe in CST | Output |
| --- | --- |
| 01:36:39, first listed Netlify host | `http=200 connect=200 redirect= exit=0`, `HTTP/1.1 200 OK`, `HTTP/2 200`, `x-nf-request-id: 01M8R8HHDGAW5NQRSHH7MN4HWB` |
| 01:36:39, second listed Netlify host | `http=500 connect=200 redirect= exit=0`, `HTTP/1.1 200 OK`, `HTTP/2 500`, `x-nf-request-id: 01M8R8HJ29446M5MFBNA78ES4K` |
| 01:36:40, `ferlxtisjxdvkjkgkqiy.supabase.co` | `curl: (56) CONNECT tunnel failed, response 403`, `http=000 connect=403 redirect= exit=56`, `HTTP/1.1 403 Forbidden` |

S10-2 recorded `Pass 0, fail 24, skip 0`, with every hosted step marked `FAIL — not run`. The qualifying Netlify transport probes reached historical builds. Netlify's opening candidate receipt showed `state: error`, `published_at: null` and `Failed during stage 'building site': Build script returned non-zero exit code: 2`. The enforced allowlist excludes the preview Supabase hostname. Scheduling Release Engineering owns publishing a Deploy Preview for the verified candidate. Managed Cloud Environment administration owns allowing that preview Supabase hostname and reading back the applied network rule. This applies to every HOSTED PREVIEW remainder in the table. [Full gate evidence](https://github.com/eaglevisiondigital/revitalizedacademy/blob/3749c8ee33ee297a5f273d051a21929f8112a2c5/docs/engineering/scheduling-next10/s10-2-hosted-gate.md) · [S10-2 per-step acceptance](https://github.com/eaglevisiondigital/revitalizedacademy/tree/codex/rva-sn10-2)

## Policy-completeness table

Commands and counts for the quoted local results follow the table.

| Policy element and S9-5 starting state | Required and observed evidence | Closing form |
| --- | --- | --- |
| 1a. Instant open-block booking, first come first served. S9-5 (a) verified locally. | LOCAL DB `✔ D10 accepts the first instant booking inside a host open block`. It confirms the first appointment, its Calendar/task rows and `SLOT_TAKEN` for the second local fixture. LOCAL rollback rehearsal retained `✔ two simultaneous attempts on one last slot yield exactly one booking, with zero duplicate consequences`. | Local verification closed. HOSTED PREVIEW steps 8–10 await exact-head publication and S10-3's database receipt. |
| 1b. Outside-window requests stay pending. S9-5 (b) verified locally. | LOCAL DB `✔ D10 request stays separate until its host approves, then generates one calendar entry and follow-up`. LOCAL browser `✔ request-mode selection and receipt stay distinct from a confirmed appointment`. The pending fixture carried zero Calendar and task rows before approval. | Local verification closed. HOSTED PREVIEW step 19 awaits the published preview and fixture backend. |
| 2a. Host approval and booker status. S9-5 (c) verified locally. | LOCAL DB `✔ D10 manual decline returns the slot and creates no calendar entry or follow-up` and the approval case above. LOCAL browser `✔ booker sees approval and expiry and can return to open slots for the affected host`. | Local verification closed. HOSTED PREVIEW steps 19–21 await the published preview and fixture backend. |
| 2b. Website and native app notification. S9-5 (d) open. | LOCAL DB `✔ D10 new request creates one private website notice and routes push only to the host’s registered device`. LOCAL browser `✔ staff host receives a website request notice, can approve or decline, and can disable a structural booker`. The fixture assertion reads a delivery job with `status: "queued"`, `attempt_count: 0`, `sent_at: null`. The filename-scoped sender read returned `result=job.channel==="email"?await sendResend(job):await sendTwilio(job);`, while the only D10 runtime `push_delivery_jobs` matches were the migration constraint lines. | Website and queue behavior verified locally. Native delivery remains diagnosed-and-owned. The native app and push integration maintainer owns supplying the approved signed-in device registrar and provider, connecting the existing queue to a provider sender and recording acknowledgment and receipt on the same preview request as the website notice. HOSTED PREVIEW step 20 remains open. |
| 2c. The manual 20–30 minute follow-up is team practice. | LOCAL source. `git grep -nEi 'manual follow.?up\|20.?30.minute(s)?\|20 to 30 minute(s)?\|call or text' 6292101 -- portal/portal-scheduling-requests.js portal/portal-scheduling-setup.js supabase/migrations/20261130202000_d10_booking_policy.sql supabase/migrations/20261201001949_d10_request_outcome_links.sql` returned no matches, exit 1. The notification routine routes request, approval and decline events. The website offers the host's decision and the booker's proposed new open time. | Source verification closed. The 20–30 minute target remains a call or text by the booker. |
| 3. D10-A expiry and return to open booking. S9-5 (e) knew the handler, and its production-expiry row was open. | LOCAL DB `ℹ private.scheduling_booking_policy.request_auto_decline_minutes = 45` and `✔ D10-A uses the installed 45-minute deadline, releases the request slot, and directs the booker to open availability`. LOCAL browser `✔ expiry notification link opens the fresh booking page filtered to instant slots`. The fixture observes an unexpired request, makes it due in loopback, runs the actual expiry routine, checks the resulting `auto_declined` state, verifies one notice with the correct host-and-purpose link, and checks that a second run expires zero requests. | Named configuration and expiry wiring closed locally on the ruled 45. HOSTED PREVIEW step 23 is `FAIL — not demonstrated; not run`. Preview database administration owns managed cron registration and timing evidence with the S10-2 fixture. |
| 4. Structure, host toggle, and founder coach access. S9-5 (f) verified locally. | LOCAL DB `✔ D10 rejects ineligible bookers at the coach RPC, honors the coach toggle, and allows both founders`, `✔ D10 grants a client an allowed call after verified membership and a current coach assignment`, and `✔ explicit coach approval tightens booker scope and preserves the structural rule and founder access`. | Local verification closed. HOSTED PREVIEW role evidence awaits step 16 and the verified role fixtures. |
| 5. Matching-length prep buffer. S9-5 (g) verified locally. | LOCAL DB `✔ D10 matching preparation blocks a 30-minute instant slot and a 60-minute request slot`. The new per-window helper takes `greatest(purpose.duration_minutes, coalesce(w.buffer_before_minutes,purpose.buffer_before_minutes))` for instant bookings. Outside-hours requests use the purpose fallback. | Local verification closed for both booking modes. HOSTED PREVIEW step 22 awaits the published preview with the fixture reservation. |
| 6a. Editable meeting types. S9-5 (h1) verified locally. | LOCAL browser `✔ founder saves editable coaching, Meet and Greet, health consultation and private meeting templates as inactive purposes`. LOCAL DB `✔ configured Meet and Greet and consultation lengths carry through slots and confirmed bookings`; the three-purpose DB case reads the default Meet and Greet through the normal purposes RPC and asserts 15. The seed migration updates only the proven untouched 20-minute seed, retaining audited founder duration edits and booked dates and durations. | Local verification closed. HOSTED PREVIEW step 18 needs the 30- and 60-minute coaching bookings, 15-minute Meet and Greet, 30–45-minute consultation and customized private booking. |
| 6b. Bookable closers and progressively narrower eligibility. S9-5 (h2) open. | LOCAL DB `✔ configured team host rosters can narrow across synthetic closer tiers`, `✔ an explicitly provisioned Health Advocate can host without unrelated staff access` and `✔ provisioned team hosts apply individual booker approval to host lists, slots and bookings`. | Local model verified. Scheduling ownership and the authorized staff access administrator own supplying approved host identities and configured individual/tier permissions. HOSTED PREVIEW step 18 requires those role fixtures. |
| 6c. Monday–Saturday availability. S9-5 (h3) verified locally. | LOCAL browser `✔ Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date`. LOCAL rollback rehearsal exercises time-zone, override, date and horizon behavior. | Local verification closed. HOSTED PREVIEW step 4 awaits the published preview. |
| 7a. Weekly and date-specific window controls, copy and legacy fallback. | LOCAL browser `✔ weekly and date-specific openings retain window limits, including zero, while closures omit them` and `✔ copy day and week preserve local hours through daylight changes and leave the source in place`. LOCAL DB `✔ window-specific timezone, buffers, and capacity agree in listing and booking and keep conflicts by name` and `✔ weekly notices and horizons replace inherited limits without turning ineligible openings into requests`. | Diagnosed and fixed locally. The opening editor and database persisted time zones on weekly rules but placed count, buffer, notice and horizon on purposes. The candidate adds typed per-window controls, an editable date-specific time zone and a common selection rule for listing and booking. Blank controls inherit the purpose settings. HOSTED PREVIEW step 4 awaits evidence on a published candidate. |
| 7b. Purpose fields, conflict names, audit and empty capability. | LOCAL browser covers preview, eligibility, participants, location, links, prep, reminders and follow-ups, and reports `✔ named conflict warning blocks silent edits, supports cancel and requires confirmation of a new conflict`. LOCAL DB reports `✔ founder saves recurring windows, empty host remains valid, purpose and availability changes are audited` and `✔ configuration warns with affected booking names, requires matching acknowledgement and preserves existing dates/status`. LOCAL policy fixture verifies the audit row after an acknowledged capacity change and confirms the affected appointment remains scheduled. | Local verification closed. HOSTED PREVIEW steps 3–7 and 14–16 await the published preview and isolated fixtures. |

## Candidate changes and ruled setting

- The standalone D10-A change introduced `20261201073914_d10a_booking_request_timeout.sql`. It normalizes the singleton, sets the default and constraint to 45, and keeps the previous value for rollback. Stored request deadlines belong to their existing requests. [D10-A change](https://github.com/eaglevisiondigital/revitalizedacademy/commit/708b6a3ba7e1c82f614f32c610d3cb1386580ed0)
- The candidate added `20261201074308_scheduling_window_booking_controls.sql` and `20261201075104_scheduling_meet_and_greet_default.sql` with matching rollback files. Configured daily exceptions take priority in their covered time. The existing purpose-level daily cap still applies. Copied destination windows preserve their local hours in the destination host's calendar. Existing configs with omitted values still inherit the purpose's rules. The window rollback refuses to erase configured limits or custom date-specific zones. A database owner must preserve that configuration before downgrade. [Per-window and seed changes](https://github.com/eaglevisiondigital/revitalizedacademy/commit/93be693f7890cf553fb70293ca43dcef34361ead)
- The request expiration uses `current_time_at + make_interval(mins => request_window)`. The managed worker registration remains `cron.schedule('rva-d10-expire-booking-requests','* * * * *','select private.scheduling_expire_requests()')` conditional on available `cron.job`. It reads `request_expires_at <= statement_timestamp()` and uses the host-and-purpose scoped `?open=1` return path.

### Superseded records

The earlier open setting and choice of 30, 45 or 60 are stale in [S9-5's Production expiry minutes row](https://github.com/eaglevisiondigital/revitalizedacademy/blob/e733854a92b3ceead85d85c3f2d8ac87392edd3b/docs/engineering/scheduling-next9/s9-5-d10-booking-policy.md#closing-policy-completeness-table), [S8-5's Production expiry minutes row](https://github.com/eaglevisiondigital/revitalizedacademy/blob/cf327e19f84986bc40129f59e029bd3dffe01444/docs/engineering/scheduling-next8/s8-5-d10-booking-policy.md#closing-policy-completeness-table) and [S7-5's corresponding closing](https://github.com/eaglevisiondigital/revitalizedacademy/blob/2895a50fa5bcc72443a42bba2e70fe5bef4b4def/docs/engineering/scheduling-next7/s7-5-d10-booking-policy.md#closing-policy-completeness). The prior schema migration remains pinned as the historical input. The reviewed forward migration installs the named 45-minute value. The historical seed was 20 minutes. The later forward migration updates the proven untouched seed to 15.

The same open-choice text remains in `docs/engineering/scheduling-next6/s6-5-d10-booking-policy.md` at lines 21, 89, and 112, `docs/engineering/scheduling-next5/s5-5-booking-policy.md` at lines 18, 30, and 59, and `docs/engineering/scheduling-next4/s4-5.md` at line 24. Each describes its earlier round. The controlling D10-A setting is 45 minutes. [S6-5](https://github.com/eaglevisiondigital/revitalizedacademy/blob/f0a950ef0af8472b977a80b90645d9de960885ab/docs/engineering/scheduling-next6/s6-5-d10-booking-policy.md) · [S5-5](https://github.com/eaglevisiondigital/revitalizedacademy/blob/9487dcbfd48c68650379927e3238252d6df6f1d6/docs/engineering/scheduling-next5/s5-5-booking-policy.md) · [S4-5](https://github.com/eaglevisiondigital/revitalizedacademy/blob/b1bc55e5afb806e78dc1ed675df54e7ca08ba65d/docs/engineering/scheduling-next4/s4-5.md)

## Local execution evidence

Code head `93be693f7890cf553fb70293ca43dcef34361ead`. The two database runs restored the pinned fixture plus every forward migration in a fresh database on disposable PostgreSQL 17. The local image was `pgvector/pgvector:0.8.2-pg17` and the runner enforced loopback.

`RVA_TEST_PGPORT=25405 RVA_TEST_FILE=d10-scheduling-policy.test.cjs npm run test:backend`

```text
Restored live baseline + forward migrations into an empty local database.
✔ D10 accepts the first instant booking inside a host open block (2589.109658ms)
✔ D10 request stays separate until its host approves, then generates one calendar entry and follow-up (1222.763979ms)
✔ D10 manual decline returns the slot and creates no calendar entry or follow-up (1958.782574ms)
✔ D10-A uses the installed 45-minute deadline, releases the request slot, and directs the booker to open availability (1215.045442ms)
ℹ private.scheduling_booking_policy.request_auto_decline_minutes = 45
✔ window-specific timezone, buffers, and capacity agree in listing and booking and keep conflicts by name (7103.025414ms)
✔ weekly notices and horizons replace inherited limits without turning ineligible openings into requests (3036.342872ms)
✔ D10 rejects ineligible bookers at the coach RPC, honors the coach toggle, and allows both founders (1662.11956ms)
✔ D10 grants a client an allowed call after verified membership and a current coach assignment (1496.578507ms)
✔ D10 matching preparation blocks a 30-minute instant slot and a 60-minute request slot (8706.436328ms)
✔ D10 new request creates one private website notice and routes push only to the host’s registered device (862.675365ms)
✔ provisioned team hosts apply individual booker approval to host lists, slots and bookings (16521.501906ms)
✔ configured team host rosters can narrow across synthetic closer tiers (16014.705638ms)
✔ an explicitly provisioned Health Advocate can host without unrelated staff access (3964.636048ms)
✔ scheduling-only host assignments follow current managed advocate authority and preserve staff cascade (122.171879ms)
✔ configured Meet and Greet and consultation lengths carry through slots and confirmed bookings (8290.259512ms)
✔ explicit coach approval tightens booker scope and preserves the structural rule and founder access (6291.409923ms)
ℹ tests 16
ℹ pass 16
ℹ fail 0
ℹ skipped 0
```

`RVA_TEST_PGPORT=25405 RVA_TEST_SCHEDULING_ROLLBACK=1 RVA_TEST_FILE=round12-scheduling-rules.test.cjs npm run test:backend`

```text
Restored live baseline + forward migrations into an empty local database.
✔ founder saves recurring windows, empty host remains valid, purpose and availability changes are audited (1111.195438ms)
✔ slot generation applies each host time zone, both buffers, overrides, exceptions, effective dates, notice and horizon (6815.504362ms)
✔ spring-forward gaps do not generate fake slots and fall-back wall minutes map to both real ranges (10.392178ms)
✔ all three seeded purposes create a calendar row, participants, follow-up assignments, confirmations and reminders (1350.129311ms)
✔ configuration warns with affected booking names, requires matching acknowledgement and preserves existing dates/status (7986.589808ms)
✔ two simultaneous attempts on one last slot yield exactly one booking, with zero duplicate consequences (7767.492242ms)
✔ legacy coaching without an end reserves sixty minutes across scopes and cannot overlap a new booking (3873.935712ms)
✔ a purpose daily cap uses the host's civil day and failed writes leave no partial booking (4069.601353ms)
✔ a follow-up failure rolls back the booking, its reservations and its participant/notification writes (3434.063088ms)
✔ a managed Health Advocate authority takes precedence over the standalone registry (47.158446ms)
✔ confirmations and reminders link Health Advocates, hosts and verified clients to their own portals (2007.701271ms)
✔ advocate host rollback preserves existing scheduling-only host assignments (103.040116ms)
✔ team scheduling rollback refuses to erase an active explicit booker policy (11.328591ms)
✔ rollback in a populated local database archives Round 12 records and restores legacy configuration (379.966345ms)
ℹ tests 14
ℹ pass 14
ℹ fail 0
ℹ skipped 0
```

`node --test tests/staff-scheduling-setup.cjs tests/advocate-booking.cjs`

```text
✔ Three-way call sends the selected server slot, client details and preparation to one booking RPC (154.185564ms)
✔ Meet and greet sends the selected server slot, client details and preparation to one booking RPC (27.665332ms)
✔ Consultation sends the selected server slot, client details and preparation to one booking RPC (17.598007ms)
✔ last slot taken refreshes availability and retains details without showing a second confirmation (54.548674ms)
✔ host withdrawal and minimum notice explain the rejection and preserve client details (21.76587ms)
✔ purpose deactivation refreshes the catalog and retains the entered client details (25.315256ms)
✔ incomplete preparation prevents submission and a stale slot request never replaces the current result (26.220679ms)
✔ unauthorized sessions do not load data and revoked sessions clear private fields before stale result (34.575298ms)
✔ founder preview shares host, slot and preparation controls without booking capability (29.976897ms)
✔ request-mode selection and receipt stay distinct from a confirmed appointment (48.008723ms)
✔ staff host receives a website request notice, can approve or decline, and can disable a structural booker (29.600033ms)
✔ booker sees approval and expiry and can return to open slots for the affected host (25.085886ms)
✔ expiry notification link opens the fresh booking page filtered to instant slots (31.980284ms)
✔ request outcome links select the original purpose and host and show only instant slots (40.403219ms)
✔ request outcome links for unlisted purposes or hosts wait for a new selection (41.079593ms)
✔ Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date (989.151675ms)
✔ founder saves editable coaching, Meet and Greet, health consultation and private meeting templates as inactive purposes (343.595616ms)
✔ Elle fixture opens her first limited window and cannot edit another founder’s window (221.731021ms)
✔ weekly and date-specific openings retain window limits, including zero, while closures omit them (357.793323ms)
✔ named conflict warning blocks silent edits, supports cancel and requires confirmation of a new conflict (265.680006ms)
✔ founder can clone, deactivate and reactivate data-backed purposes (408.845427ms)
✔ a minimal purpose and default reminder follow database field constraints (163.786533ms)
✔ copy day and week preserve local hours through daylight changes and leave the source in place (196.548927ms)
✔ a denied RPC leaves scheduling setup hidden (111.764427ms)
ℹ tests 24
ℹ pass 24
ℹ fail 0
ℹ skipped 0
```

The initial D10-A regression exposed three earlier checks that implicitly assumed all returned slots were instant. The fixture now filters by `booking_mode` where it tests open-block ranges and reserves the known instant slot before asserting its named conflict. The full expiry behavior has its own cases. The per-window rollback originally restored the old database function while the new exception column still existed, yielding `column reference "time_zone" is ambiguous`. The downgrade now removes the column before restoring the old function. The final isolated closure stops before the next fixture's prep starts. The quoted rehearsal checks refusal to discard configured windows, restores earlier D10-A settings, and demonstrates that the seeded 15-minute fix can be rolled back and reapplied while preserving a later audited 17-minute founder edit.

`git diff --cached --check` exited 0 with no output before the code commit. `git ls-remote --exit-code origin refs/heads/codex/rva-sn10-5` returned the code head at the time of publication.

```text
93be693f7890cf553fb70293ca43dcef34361ead	refs/heads/codex/rva-sn10-5
```
