# S12-2 local scheduling proof remainder

**MODE L.** Hosted totals are **0/18 carried and 0/24 total**, with **pass 0 / fail 24 unrun / skip 0**. Netlify deploy `6b0e7d6e8dbb5c8f46eb8ffa` matches PR #160 at `93be693f7890cf553fb70293ca43dcef34361ead` and returned `"state":"error","published_at":null`. No hosted step was run. Each row's required product surface is HOSTED PREVIEW and remains gated. The quoted gate and direct database route evidence, with owners, are in the [opening record](s12-2-gate.md). The [one-pass continuation](s12-2-one-pass-verification.md) carries the standing package and names the remaining hosted prerequisites.

The Netlify project readback filtered to the key name only returned `{"listed":38,"matches":[]}`. The team lookup returned `No env var found matching key: RVA_R12_PREVIEW_PUBLISHABLE_KEY`. Cloud Runtime reported that key name `ready` within its own environment. David owns action board item 11 for the separate Netlify binding and PR #160 preview rebuild. The exact packaged action follows.

1. Open the revitalizedacademy project in Netlify.
2. Under Builds > Deploy Previews, add the variable named exactly RVA_R12_PREVIEW_PUBLISHABLE_KEY, with the same preview publishable key value David entered in the Codex environment.
3. Rebuild the PR #160 deploy preview.
4. The published deploy receipt, with a matching /scheduling-build.json at the candidate head, is the evidence the gate has lifted.

## Fixture readiness and fixed inputs

LOCAL source read of the standing S11-2 fixture table verified these named identities and value sources. Confirm the private readbacks on the approved preview before authenticating. All credential routes below use existing managed preview sign-in and the approved private preview fixture store.

| Role | Fixture, route, and fixed seed prerequisite | Verification state |
| --- | --- | --- |
| Founder one | `R12 Fixture Justyn` (J), `JUSTYN_FIXTURE_UID` / `LOGIN_JUSTYN`, `/portal/`; synthetic bookable founder with Scheduling Setup. | Private Auth identity and founder enrollment receipt missing. The designated preview fixture administrator supplies it in the private store. |
| Founder two | `R12 Fixture Elle` (E), `ELLE_FIXTURE_UID` / `LOGIN_ELLE`, `/portal/`; synthetic bookable founder holding Scheduling Setup. | Private Auth identity and independent founder enrollment receipt missing. The same administrator supplies it. |
| Capability with no windows | E is the fixed actor. Start with `no active future windows`. Remove only E's step-5 run-owned window for step 6 and restore it in step 7. | Empty-baseline receipt missing from the accessible evidence. The same administrator supplies preview readback. |
| Health Advocate booker | `R12 Fixture Advocate A`, `ADVOCATE_A_UID` / `LOGIN_ADVOCATE_A`, `/portal/scheduling.html`; active synthetic Health Advocate with managed onboarding. | Private account and approved role receipt missing. The same administrator supplies it. |
| Health Advocate control | `R12 Fixture Advocate B`, `ADVOCATE_B_UID` / `LOGIN_ADVOCATE_B`, `/portal/scheduling.html`; a separate active synthetic Health Advocate with their own step-13 booking. | Private account and approved role receipt missing. The same administrator supplies it. |
| Clients, auditor and device | Named `CLIENT_A`, `CLIENT_B` and `AUTH_ADMIN_CHANNEL` records. The device must be a permitted synthetic device registered to J in the preview project with isolated test destinations. | The administrator owns client/auditor and isolation readback. The native app and push maintainer owns device registration and delivery proof. |
| Closers | Synthetic senior Health Advocate, coach, manager and executive with approved booker relationships. Choose the earliest eligible instant slot and break ties by fixture label, then ID. | Preview Scheduling and authorized staff access administration own the approved private roster and availability record. |

The inherited [fixed inputs](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c0622a645d2a51bd04ff4b03dbda03ea82787637/docs/engineering/scheduling-next11/s11-2-one-pass-verification.md#fixed-fixtures-and-input-sources) supply the calendar variables, purposes, windows, step-17 task, request times and equal-length buffer conflict. The canonical package's action/evidence rows cover every step in order. The fixture mappings remain private preview records and no credential values were read.

## Step-by-step local remainder

**18 CLOSED LOCAL, 2 HOSTED-ONLY, 4 DIAGNOSED-AND-OWNED.** The exact candidate's scheduling source and migrations are unchanged relative to the S11-2 source in the applicable paths. The [quoted next11 commands and results](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c0622a645d2a51bd04ff4b03dbda03ea82787637/docs/engineering/scheduling-next11/s11-2-local-remainder.md#executed-evidence) identify carried runs A–F. Additional evidence from this round is identified separately below.

| # | Step | Local remainder | Evidence and any separate open prerequisite |
| --- | --- | --- | --- |
| 1 | Anonymous landing | HOSTED-ONLY | The package requires `/` and the supported sign-in entry. Its HTTPS response and rendered anonymous landing depend on publication. |
| 2 | Founder sign-in | DIAGNOSED-AND-OWNED | Run A rendered setup as the local founder. The package identifies J's managed `/portal/` sign-in and lookup names. The designated preview fixture administrator owns the missing private Auth and role approval receipt. |
| 3 | Save a fully configured purpose | CLOSED LOCAL | Run A persisted `"active":false,"description":"Synthetic scheduling acceptance","duration_minutes":30` with two eligible founders, `"bookable_by":["advocate"]`, three required participants, room/link, required prompt, a 60-minute reminder and a 1,440-minute Health Advocate follow-up. |
| 4 | Weekly and dated opening controls | CLOSED LOCAL | Run A persisted weekly Chicago/cap 2/buffers 30 and 15/notice 60/horizon 14, and dated Los Angeles/cap 3/buffers 45 and 0/notice 120/horizon 16 through the actual founder form and RPC. |
| 5 | E has a separate window | CLOSED LOCAL | Run A printed `Elle started with empty availability and saved a limited extra window.` Both founders' genuine preview availability appeared separately. |
| 6 | Capability with no windows | CLOSED LOCAL | Run A's authenticated Health Advocate query for the capable founder before opening a window returned `{"data":[],"error":null}`. |
| 7 | Advocate preview before activation | CLOSED LOCAL | Run A returned `556 slots and wrote zero purposes` in read-only preview. The Health Advocate catalog omitted the inactive purpose and included it after activation. |
| 8 | Instant three-way call | CLOSED LOCAL | Run A's booking result for the engine's instant start was `"status":"scheduled"`. Run E records the normal Three-way call submission. |
| 9 | Team Calendar entry | CLOSED LOCAL | Run A returned the same item ID as `"status":"scheduled"` on the host and booker calendars. Run C rendered the calendar item. |
| 10 | Conflicting booking | DIAGNOSED-AND-OWNED | Run A returned `{"code":"23P01","message":"SLOT_TAKEN"}` and `"survivors":1`. Current S12-3 also returned `SQLSTATE 23P01, constraint scheduling_host_no_overlap` and `bookings 1, reservations 1, both proposed ids absent`, with another host and a touching range accepted. The Managed Cloud Environment administrator owns restoring the preview route for the applied receipt. The R12-2 and R12-5 migration owners hold any separately approved concurrent appointments-index DDL record. [S12-3 evidence](https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-preview-migration-receipt.md) |
| 11 | Booking follow-up in My Work | CLOSED LOCAL | Run A produced the booking-linked and booker-assigned `Record fixture next steps`. Run C rendered exactly `1 Booking follow-up`. |
| 12 | Appointment board placement | CLOSED LOCAL | Run C reported `scheduled (1), one appointment-1 card` for both authorized local roles. |
| 13 | Meet and Greet, Consultation and B control | CLOSED LOCAL | Run A created B's own scheduled record as the privacy control. Run B and this round's meeting-type run verified confirmed 15-minute Meet and Greet and 30-/45-minute consultations. |
| 14 | Preserve existing booking during an edit | CLOSED LOCAL | Run A reported `The warning named Jordan SQL Fixture. Confirmation saved the availability change while preserving the booked time and status.` |
| 15 | Audit entry | CLOSED LOCAL | Run A returned the real audit row under J's actor and the edited window ID with `"operation":"UPDATE","previous_start":"09:00:00","updated_start":"10:00:00"`. |
| 16 | Permission scoping | CLOSED LOCAL | Run A's normal local calendar reads under fixture roles returned each actor's own rows: `advocateCalendar` and `peerCalendar` each had a different ID. The ordinary configuration read returned `42501` and the setup UI stayed hidden. |
| 17 | Assigned task and combined My Work | CLOSED LOCAL | Run C rendered `1 Project task (Review project plan), 1 Booking follow-up (Prepare three-way call)` for the assignee. Run D exercised the two database sources. |
| 18 | Meeting-type range and approved closer roster | DIAGNOSED-AND-OWNED | The current local run verified normal save, slot listing and booking for distinct coaching 30/60, Meet and Greet 15, consultation 30/45 and a configurable 50-minute private founder purpose. Preview Scheduling and authorized staff access administration own the missing approved preview roster and booker-relationship readbacks. |
| 19 | Outside-opening request | CLOSED LOCAL | Run B's actual booking RPC returned `"mode":"request","before":{"status":"requested","calendar":0,"todos":0}`. Run E rendered a separate request confirmation. |
| 20 | Both host notice channels | DIAGNOSED-AND-OWNED | Run B created an unread website notice and a queued `native` push job with the same host recipient. The current source read confirms notification/queue wiring and the native sender gap. The native app and push maintainer owns the approved preview-host registrar, actual sender integration and synthetic device delivery readback. |
| 21 | Approval, calendar and follow-up | CLOSED LOCAL | Run B returned `"after":{"status":"scheduled","calendar":1,"todos":1},"approvalReplay":"same single calendar entry and follow-up"`. |
| 22 | Equal-length prep boundary | CLOSED LOCAL | Run F rejected the inside start with `SLOT_TAKEN` for 30- and 60-minute preparation buffers and admitted the ordinary booking on each exact boundary. |
| 23 | 45-minute auto-decline and return path | CLOSED LOCAL | Run F reported `private.scheduling_expire_requests(): 2026-12-01T12:44:59.000Z -> 0 (requested), 2026-12-01T12:45:00.000Z -> 1 (auto_declined), repeat -> 0` with configuration `45`. The booker notice said `Pick an available time in the host's open blocks.` Its filtered link rendered instant choices and the former request slot was released. |
| 24 | Sign-out | HOSTED-ONLY | Run E re-observed signed-out content protection. The fixed package carries sign-out and the protected-route checks for each managed preview fixture. |

## New local evidence

### Runbook and fixture record

```sh
git show c0622a645d2a51bd04ff4b03dbda03ea82787637:docs/engineering/scheduling-next11/s11-2-one-pass-verification.md > /workspace/work/rva-sn12-2-runtime/s11-2-one-pass-verification.md
sha256sum /workspace/work/rva-sn12-2-runtime/s11-2-one-pass-verification.md
awk -F '[|]' '/^\| [0-9]+ \|/ { if ($2 + 0 != ++n || NF < 5) exit 1 } END { if (n != 24) exit 1; print "Canonical package: 24 ordered action and evidence rows (1–24)." }' /workspace/work/rva-sn12-2-runtime/s11-2-one-pass-verification.md
rg -o 'JUSTYN_FIXTURE_UID|LOGIN_JUSTYN|ELLE_FIXTURE_UID|LOGIN_ELLE|ADVOCATE_[AB]_UID|LOGIN_ADVOCATE_[AB]|CLIENT_[AB]|AUTH_ADMIN_CHANNEL' /workspace/work/rva-sn12-2-runtime/s11-2-one-pass-verification.md | sort -u
git diff --name-only 93be693f7890cf553fb70293ca43dcef34361ead c0622a645d2a51bd04ff4b03dbda03ea82787637 -- portal supabase netlify
```

```text
e586f2b5b97c0286401cb6d4299389e5183105f9f13f08731a9def801033f75d  /workspace/work/rva-sn12-2-runtime/s11-2-one-pass-verification.md
Canonical package: 24 ordered action and evidence rows (1–24).
ADVOCATE_A_UID
ADVOCATE_B_UID
AUTH_ADMIN_CHANNEL
CLIENT_A
CLIENT_B
ELLE_FIXTURE_UID
JUSTYN_FIXTURE_UID
LOGIN_ADVOCATE_A
LOGIN_ADVOCATE_B
LOGIN_ELLE
LOGIN_JUSTYN
```

The path-scoped source comparison emitted no filenames.

### Notification channel wiring

LOCAL scheduling SQL at the exact head records the website notification's host recipient:

```text
20261201001949_d10_request_outcome_links.sql:7:  insert into public.member_notifications(user_id,notification_type,title,body,link_url,source_type,source_id)
20261201001949_d10_request_outcome_links.sql:9:    case when p_event = 'scheduling_booking_request' then booking.host_user_id else booking.advocate_user_id end,
```

The pinned backend fixture baseline supplies LOCAL push queue wiring and a registration RPC:

```text
12602:CREATE OR REPLACE FUNCTION public.register_my_device(p_device_key text, p_platform text, p_push_provider text DEFAULT 'native'::text, ...
12688:CREATE OR REPLACE FUNCTION private.queue_push_delivery()
24087:CREATE TRIGGER queue_push_delivery_trigger AFTER INSERT ON member_notifications FOR EACH ROW EXECUTE FUNCTION private.queue_push_delivery();
```

Run B's quoted fixture output verifies addressing of both channels with the same recipient and a blocked missing-device token:

```text
{"requestId":"ec0d10c9-4254-4981-91de-f897a0057adb","website":{"notificationId":"1606858b-300c-4b8d-bb19-1dce6a139c31","recipientUserId":"bb4e38ff-42be-406d-a791-8defe04798e8","status":"unread"},"appPush":{"recipientUserId":"bb4e38ff-42be-406d-a791-8defe04798e8","provider":"native","status":"queued","noTokenDevice":"missing_push_token"},"peerVisibleRecords":0}
```

`git grep -nE 'register_my_device|push_delivery_jobs|FirebaseMessaging|serviceWorker|PushManager' 93be693 -- portal supabase/functions` returned exit 1 with no matching lines. The candidate's `notification-delivery` function dispatches email/SMS. The required native client registrar and sender evidence remains with the native app and push maintainer. Hosted website rendering and native delivery both remain unrun.

### Confirmed meeting-type durations

LOCAL disposable PostgreSQL on loopback, using exact candidate application SQL and the extended meeting-type assertions in `tests/backend/d10-scheduling-policy.test.cjs`. The test uses the ordinary founder configuration, authenticated slot-listing and booking RPCs. It compares the offered duration with the duration saved for the confirmed appointment. All fixtures and records are synthetic.

```sh
PATH=/workspace/work/rva-sn12-2-runtime/bin:$PATH TMPDIR=/workspace/work/rva-sn12-2-runtime/tmp RVA_TEST_PGPORT=25421 RVA_TEST_FILE=d10-scheduling-policy.test.cjs npm run test:backend
```

```text
Restored live baseline + forward migrations into an empty local database.
✔ configured meeting types retain their duration through ordinary availability and confirmed bookings (12134.352038ms)
ℹ {"purpose":"coaching_30","audience":"advocate","minutes":30,"purposeId":"f2f21e7c-8e3e-41e0-8764-26fbeed29986","bookingId":"6abe2b88-b4fd-4122-a606-f6006d94a6b0","startsAt":"2026-12-04T10:00:00+00:00","mode":"instant","status":"scheduled"}
ℹ {"purpose":"coaching_60","audience":"advocate","minutes":60,"purposeId":"222c0a85-4cfc-4bdc-b344-af3d414fa758","bookingId":"871e5edc-50cb-4eca-bc73-24ff597fee07","startsAt":"2026-12-05T10:00:00+00:00","mode":"instant","status":"scheduled"}
ℹ {"purpose":"meet_greet","audience":"advocate","minutes":15,"purposeId":"69b232b5-b324-4d91-9806-68d07b887267","bookingId":"f2a45987-a8df-4ce8-abd7-33a2d23c00b8","startsAt":"2026-12-06T10:00:00+00:00","mode":"instant","status":"scheduled"}
ℹ {"purpose":"consult_short","audience":"advocate","minutes":30,"purposeId":"36019589-4d27-484b-8a79-4c847394205f","bookingId":"7da6fef1-4c61-4313-ac7e-7f238b9d1d70","startsAt":"2026-12-07T10:00:00+00:00","mode":"instant","status":"scheduled"}
ℹ {"purpose":"consult_long","audience":"advocate","minutes":45,"purposeId":"a4d670f0-6835-4d6a-8e44-3fbb59d0855f","bookingId":"c37f9636-1258-4cc7-bd1a-e43bf1309e12","startsAt":"2026-12-08T10:00:00+00:00","mode":"instant","status":"scheduled"}
ℹ {"purpose":"private_planning","audience":"founder","minutes":50,"purposeId":"be65cb70-7282-4635-999f-6aae16c7c917","bookingId":"ad9f2147-0725-48ff-ac69-26bd86207ba7","startsAt":"2026-12-09T10:00:00+00:00","mode":"instant","status":"scheduled"}
ℹ tests 16
ℹ pass 16
ℹ fail 0
ℹ skipped 0
```

The timed job and exact preparation boundary closures are carried from S11-2's Run F. The unchanged checks in this run provide regression coverage.
