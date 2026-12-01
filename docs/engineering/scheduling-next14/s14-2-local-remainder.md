# S14-2 scheduling proof remainder

**MODE L.** Hosted acceptance remains **0/18 carried, 0/24 total**, with 0 passed, 24 unrun and 0 skipped. No hosted step was run and none is claimed. Netlify deploy `6b0e7d6e8dbb5c8f46eb8ffa` for the live candidate `93be693f7890cf553fb70293ca43dcef34361ead` returned `"state":"error","published_at":null`. The preview database probe exited 56 with `curl: (56) CONNECT tunnel failed, response 403` and `HTTP 000`. [Gate readback and owner actions](s14-2-gate.md)

The [S13-2 source table](https://github.com/eaglevisiondigital/revitalizedacademy/blob/1eb21a949300ff679a3aaf8b15ae5422a61e9832/docs/engineering/scheduling-next13/s13-2-local-remainder.md) is the baseline for each row. Carried runs A–F refer to the [S11-2 commands and output](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c0622a645d2a51bd04ff4b03dbda03ea82787637/docs/engineering/scheduling-next11/s11-2-local-remainder.md#executed-evidence). The application, tests and database sources remained equal when compared from the exact candidate to the S13-2 checkout. That retained the relevance of the original Run A–F and Next12 local observations on the unchanged head. The product demonstration for each row requires HOSTED PREVIEW. This table states the LOCAL remainder, with new checks and earlier evidence identified separately.

| Step | Proof item | S13-2 start | S14-2 close | Local evidence and owner of any gap |
| --- | --- | --- | --- | --- |
| 1 | Anonymous landing | HOSTED-ONLY | HOSTED-ONLY | The standing package fixes `/` and the supported sign-in entry. Capture the exact approved HTTPS status and anonymous screen when published. |
| 2 | Founder sign-in | DIAGNOSED-AND-OWNED | DIAGNOSED-AND-OWNED | LOCAL Run A rendered founder setup. The managed `/portal/` route for J is named, with `JUSTYN_FIXTURE_UID` and `LOGIN_JUSTYN`. The designated preview fixture administrator owns the missing preview Auth and founder-role enrollment receipt in the approved private fixture store. |
| 3 | Fully configured purpose | CLOSED LOCAL | CLOSED LOCAL | Run A saved the inactive 30-minute `Synthetic scheduling acceptance` purpose with two eligible founders, `"bookable_by":["advocate"]`, three participant roles, room/link, required prep, a 60-minute reminder and a 1,440-minute advocate follow-up. |
| 4 | Weekly and dated opening controls | CLOSED LOCAL | CLOSED LOCAL | Run A persisted weekly Chicago/cap 2/buffers 30 and 15/notice 60/horizon 14, and dated Los Angeles/cap 3/buffers 45 and 0/notice 120/horizon 16 through the founder form and RPC. |
| 5 | Separate founder window | CLOSED LOCAL | CLOSED LOCAL | Run A reported `Elle started with empty availability and saved a limited extra window.` It also recorded both founders' genuine draft slot availability. |
| 6 | Capability with no windows | CLOSED LOCAL | CLOSED LOCAL | Run A reported `Bookable founder with no windows: {"data":[],"error":null}`. The preview fixture administrator owns the matching E empty-baseline receipt. |
| 7 | Advocate preview before activation | CLOSED LOCAL | CLOSED LOCAL | Run A reported `556 slots and wrote zero purposes`; the Health Advocate catalog omitted the inactive purpose and included it following activation. |
| 8 | Instant three-way call | CLOSED LOCAL | CLOSED LOCAL | Run A's normal instant booking returned `"status":"scheduled"`. Run E exercised the ordinary Three-way call submission. |
| 9 | Team Calendar entry | CLOSED LOCAL | CLOSED LOCAL | Run A returned the same scheduled item for host and booker calendars. Run C rendered the booked fixture on the calendar. |
| 10 | Duplicate-slot protection | DIAGNOSED-AND-OWNED | DIAGNOSED-AND-OWNED | Run A returned `{"code":"23P01","message":"SLOT_TAKEN"}` and `"survivors":1`. [S12-3](https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-preview-migration-receipt.md) captured local `SQLSTATE 23P01, constraint scheduling_host_no_overlap` with one booking, one reservation, both proposed IDs absent and positive controls. This round's [S13-3 receipt](https://github.com/eaglevisiondigital/revitalizedacademy/tree/codex/rva-sn13-3/docs/engineering/scheduling-next13) adds an exact-head, two-transaction LOCAL check over all nine forward migrations. It reported `Lock\|transactionid\|winner_blocks_loser=true`, then `ERROR:  23P01: conflicting key value violates exclusion constraint "scheduling_host_no_overlap"` and controls `1\|1\|0\|0\|1\|1`, with 5 pass / 0 fail / 0 skip. These are one winning booking/reservation pair, zero loser rows and an accepted same-host nonconflicting boundary booking/reservation pair. Managed Cloud Environment administration owns restoring the direct route and the preview Supabase administrator then owns provider apply and readback. The R12-2/R12-5 migration owners hold any separately approved concurrent-index DDL record. S14-3 adds an isolated cancellation/replacement control over the exact migration overlays and quotes `23P01` with one active same-slot booking, one reservation and no rejected rows. The hosted receipt remains open. [S14-3 evidence](https://github.com/eaglevisiondigital/revitalizedacademy/blob/b4e1a36a9909607da5d5d6d826251cc0dd7d4718/docs/engineering/scheduling-next14/s14-3-preview-migration-receipt.md) |
| 11 | Booking follow-up in My Work | CLOSED LOCAL | CLOSED LOCAL | Run A returned booking-linked, booker-assigned `Record fixture next steps`; Run C rendered `1 Booking follow-up`. |
| 12 | Appointment board placement | CLOSED LOCAL | CLOSED LOCAL | Run C rendered `scheduled (1), one appointment-1 card` in each authorized local view. |
| 13 | Meet and Greet, Consultation and B control | CLOSED LOCAL | CLOSED LOCAL | Run A created B's own scheduled calendar record. Run B and the Next12 meeting-type test verified the 15-minute Meet and Greet and 30-/45-minute consultations. |
| 14 | Preserve and name existing booking during an edit | CLOSED LOCAL | CLOSED LOCAL | Run A reported `The warning named Jordan SQL Fixture. Confirmation saved the availability change while preserving the booked time and status.` |
| 15 | Audit entry | CLOSED LOCAL | CLOSED LOCAL | Run A returned J's actual audit row for the edited window with `"operation":"UPDATE","previous_start":"09:00:00","updated_start":"10:00:00"`. |
| 16 | Permission scoping | CLOSED LOCAL | CLOSED LOCAL | Both synthetic actors' normal local calendar views returned their own different record IDs. Run A reported `The database denied advocate configuration access with 42501 and the UI stayed hidden.` |
| 17 | Assigned task and combined My Work | CLOSED LOCAL | CLOSED LOCAL | Run C rendered `1 Project task (Review project plan), 1 Booking follow-up (Prepare three-way call)`; Run D records assignee and task-source scoping. |
| 18 | Meeting types and approved closer roster | DIAGNOSED-AND-OWNED | DIAGNOSED-AND-OWNED | The Next12 clean database run verified distinct configured 30-/60-minute coaching, Meet and Greet 15, Consultation 30/45, and 50-minute private bookings, `pass 16 / fail 0 / skip 0`. Preview Scheduling and authorized staff access administration own the approved private roster, active fixture links and booker-relationship receipt. |
| 19 | Outside-opening request | CLOSED LOCAL | CLOSED LOCAL | Run B reported `"mode":"request","before":{"status":"requested","calendar":0,"todos":0}`. Run E rendered the separate request confirmation. |
| 20 | Both host notification channels | DIAGNOSED-AND-OWNED | DIAGNOSED-AND-OWNED | Run B created unread website and queued `native` push jobs for the same host. The source check below confirms host routing, visible website polling and the native app integration gap. The native app and push maintainer owns the authenticated preview registrar, approved native sender integration and synthetic device receipt for the corresponding website notice. S14-2 adds the LOCAL timed-poll and role-transition rendering exercise below. Actual native delivery and hosted website notification remain open. |
| 21 | Approval, calendar and follow-up | CLOSED LOCAL | CLOSED LOCAL | Run B reported `"after":{"status":"scheduled","calendar":1,"todos":1},"approvalReplay":"same single calendar entry and follow-up"`. |
| 22 | Equal-length prep boundary | CLOSED LOCAL | CLOSED LOCAL | Run F rejected the inside start with `SLOT_TAKEN` and admitted the true 30- and 60-minute edges. The exact outcomes were 10:15 rejected and 10:30 admitted for the 30-minute case, 13:45 rejected and 14:00 admitted for the 60-minute case. |
| 23 | Timed D10-A expiry and return path | CLOSED LOCAL | CLOSED LOCAL | Run F reported `private.scheduling_booking_policy.request_auto_decline_minutes = 45` and `private.scheduling_expire_requests(): 2026-12-01T12:44:59.000Z -> 0 (requested), 2026-12-01T12:45:00.000Z -> 1 (auto_declined), repeat -> 0`. The mechanism's booker notice read `Pick an available time in the host's open blocks.`; the filtered application path produced instant choices and released the former request slot. [S12-5's separate timing fixture](https://github.com/eaglevisiondigital/revitalizedacademy/tree/codex/rva-sn12-5/docs/engineering/scheduling-next12) also preserved an already-approved appointment. |
| 24 | Sign-out | HOSTED-ONLY | HOSTED-ONLY | The standing package fixes normal sign-out in all managed fixture contexts and reload of protected routes. Run E's unchanged browser check was a local re-observation. |

**18 CLOSED LOCAL, 2 HOSTED-ONLY, 4 DIAGNOSED-AND-OWNED.** The [one-pass continuation](s14-2-one-pass-verification.md) carries the existing ordered proof, fixes every run-time input source and names fixture receipts by role. The exact preview Auth, founder and Health Advocate enrollment, E empty seed, and recipient-isolation receipts belong in the approved private fixture store with the designated preview fixture administrator. The approved closer roster and relationship receipts belong with Preview Scheduling and authorized staff access administration. The native app and push maintainer owns the preview registrar, sender integration and actual device receipt for J.

## Step 20 local website poll

Surface declared before execution: LOCAL candidate portal HTML and script, jsdom browser fixture with a synthetic scheduling RPC response, controlled 30-second poll callback and authenticated fixture role transitions. The new test covers a request arriving in an already open host tab, including hidden/visible behavior, and then checks the booker and sign-out controls. The command used the workspace's existing jsdom installation.

```sh
NODE_PATH=/workspace/revitalizedacademy/node_modules node --test docs/engineering/scheduling-next14/s14-2-local/website-notice.cjs
```

```text
✔ a pending request updates an open host tab through the website poll and retains recipient scoping (464.754204ms)
ℹ {"pollIntervalMs":30000,"hiddenTabReads":0,"visibleHostPollReads":1,"hostNotice":"1 booking request","hostAction":"Approve booking","bookerNoticeVisible":false,"bookerApprovalAction":false,"signedOutTimer":"cleared","signedOutRows":0}
ℹ tests 1
ℹ suites 0
ℹ pass 1
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 967.824871
```

## Step 20 local routing and native delivery gap

Surface declared before execution: LOCAL candidate Git source and the pinned local database baseline at `afed8496a80338aa81476397c75654c30f923e5a`. Run B's executed database control established request `ec0d10c9-4254-4981-91de-f897a0057adb` with website `{"notificationId":"1606858b-300c-4b8d-bb19-1dce6a139c31","recipientUserId":"bb4e38ff-42be-406d-a791-8defe04798e8","status":"unread"}`, app queue `{"recipientUserId":"bb4e38ff-42be-406d-a791-8defe04798e8","provider":"native","status":"queued","noTokenDevice":"missing_push_token"}`, and `"peerVisibleRecords":0`. [Run B](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c0622a645d2a51bd04ff4b03dbda03ea82787637/docs/engineering/scheduling-next11/s11-2-local-remainder.md#b-request-lifecycle-duplicate-approval-and-notification-addressing)

```sh
git diff --exit-code 93be693f7890cf553fb70293ca43dcef34361ead..1eb21a949300ff679a3aaf8b15ae5422a61e9832 -- portal supabase scripts tests netlify
git show afed8496a80338aa81476397c75654c30f923e5a:supabase/baselines/2026-09-26/schema.sql | sed -n '12600,12785p'
rg -n 'sendResend|sendTwilio|claim_notification_delivery|public.*push' supabase/functions/notification-delivery/index.ts
git grep -n -E 'register_my_device|push_delivery_jobs|FirebaseMessaging|PushManager' 93be693 -- ':(exclude)docs' ':(exclude)tests' ':(exclude)supabase/migrations' ':(exclude)supabase/rollbacks'
```

The candidate path comparison exited 0 with empty output. The selected baseline lines put the device registration under `auth.uid()` and limit push jobs to the website notice's own recipient:

```text
    (select auth.uid()),v_contact_id,trim(p_device_key),p_platform,p_push_provider,
  insert into public.push_delivery_jobs(
    notification_id,device_id,user_id,contact_id,provider,push_token,
  from public.member_devices d
  where d.user_id=new.user_id
    and d.revoked_at is null
  on conflict(notification_id,device_id) do nothing;
```

Candidate migration `20261201001949_d10_request_outcome_links.sql` sets the notice's recipient with `case when p_event = 'scheduling_booking_request' then booking.host_user_id else booking.advocate_user_id end`. The sender readback was:

```text
27:async function sendResend(job:any){
52:async function sendTwilio(job:any){
154:        result=job.channel==="email"?await sendResend(job):await sendTwilio(job);
```

The final candidate grep found no registrar or native queue consumer in application paths. The named native integration and delivery receipt remain with the native app and push maintainer. Closing requires the authenticated preview registrar and approved native sender to produce an actual synthetic device receipt correlated to the same request as the rendered website notification.
