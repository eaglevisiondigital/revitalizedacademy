# S17-2 scheduling proof remainder

**MODE L: NOT PRODUCTION READY**

The required surface for every hosted action was HOSTED PREVIEW. Both direct routes returned CONNECT 403, HTTP 000, curl exit 56. All 24 hosted steps remain unrun. The counts are **0/18 carried, 0/24 total, 0 pass, 24 fail (unrun), 0 skip**. The gate record names the preview permalink and the two route owners. [Gate and verbatim probes](s17-2-gate.md)

Each remainder row requires LOCAL evidence. The opening states and quoted local evidence below are carried from the GitHub-verified S16-2 record at `0ada7396a8bcd377583ee72a22adce75893e3fa6`. “Run A” through “Run F” refer to that record's executed commands and outputs. The candidate on which that evidence was collected was `93be693f7890cf553fb70293ca43dcef34361ead`. [S16-2 row record][next16] · [Runs A–F][runs]

| Step | Proof item | S16-2 close | S17-2 close | Hosted result | Quoted LOCAL evidence and owner |
| --- | --- | --- | --- | --- | --- |
| 1 | Anonymous landing | HOSTED-ONLY | HOSTED-ONLY | FAIL — not run | The standing package fixes `/` and the supported sign-in entry. Capture the exact approved HTTPS status and anonymous screen when published. |
| 2 | Founder sign-in | DIAGNOSED-AND-OWNED | DIAGNOSED-AND-OWNED | FAIL — not run | LOCAL Run A rendered founder setup. The managed `/portal/` route for J is named, with `JUSTYN_FIXTURE_UID` and `LOGIN_JUSTYN`. The designated preview fixture administrator owns the missing preview Auth and founder-role enrollment receipt in the approved private fixture store. |
| 3 | Fully configured purpose | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run | Run A saved the inactive 30-minute `Synthetic scheduling acceptance` purpose with two eligible founders, `"bookable_by":["advocate"]`, three participant roles, room/link, required prep, a 60-minute reminder and a 1,440-minute advocate follow-up. |
| 4 | Weekly and dated opening controls | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run | Run A persisted weekly Chicago/cap 2/buffers 30 and 15/notice 60/horizon 14, and dated Los Angeles/cap 3/buffers 45 and 0/notice 120/horizon 16 through the founder form and RPC. |
| 5 | Separate founder window | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run | Run A reported `Elle started with empty availability and saved a limited extra window.` It also recorded both founders' genuine draft slot availability. |
| 6 | Capability with no windows | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run | Run A reported `Bookable founder with no windows: {"data":[],"error":null}`. The preview fixture administrator owns the matching E empty-baseline receipt. |
| 7 | Advocate preview before activation | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run | Run A reported `556 slots and wrote zero purposes`; the Health Advocate catalog omitted the inactive purpose and included it following activation. |
| 8 | Instant three-way call | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run | Run A's normal instant booking returned `"status":"scheduled"`. Run E exercised the ordinary Three-way call submission. |
| 9 | Team Calendar entry | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run | Run A returned the same scheduled item for host and booker calendars. Run C rendered the booked fixture on the calendar. |
| 10 | Duplicate-slot protection | DIAGNOSED-AND-OWNED | DIAGNOSED-AND-OWNED | FAIL — not run | Run A returned `{"code":"23P01","message":"SLOT_TAKEN"}` and `"survivors":1`. [S12-3](https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-preview-migration-receipt.md) captured local `SQLSTATE 23P01, constraint scheduling_host_no_overlap` with one booking, one reservation, both proposed IDs absent and positive controls. The [S13-3 receipt](https://github.com/eaglevisiondigital/revitalizedacademy/tree/codex/rva-sn13-3/docs/engineering/scheduling-next13) adds an exact-head, two-transaction LOCAL check over all nine forward migrations. It reported `Lock\|transactionid\|winner_blocks_loser=true`, then `ERROR:  23P01: conflicting key value violates exclusion constraint "scheduling_host_no_overlap"` and controls `1\|1\|0\|0\|1\|1`, with 5 pass / 0 fail / 0 skip. These are one winning booking/reservation pair, zero loser rows and an accepted same-host nonconflicting boundary booking/reservation pair. Managed Cloud Environment administration owns restoring the direct route and the preview Supabase administrator then owns provider apply and readback. The R12-2/R12-5 migration owners hold any separately approved concurrent-index DDL record. S14-3 adds an isolated cancellation/replacement control over the exact migration overlays and quotes `23P01` with one active same-slot booking, one reservation and no rejected rows. The hosted receipt remains open. [S14-3 evidence](https://github.com/eaglevisiondigital/revitalizedacademy/blob/b4e1a36a9909607da5d5d6d826251cc0dd7d4718/docs/engineering/scheduling-next14/s14-3-preview-migration-receipt.md) S15-3's new exact-candidate isolated PostgreSQL check retained the exclusion with a different booker attempting the same host and time, and admitted an independent host at the identical time. The S15-3 result was 5 pass / 0 fail / 0 skip. Provider apply/readback remains open. [S15-3 receipt][migration] S16-3's new isolated cross-source check reported `PASS same-slot scheduling booking rejected: 23P01 conflicting key value violates exclusion constraint "scheduling_host_no_overlap"` and `5 pass / 0 fail / 0 skip`. The adjacent booking passed and no rejected booking or reservation rows remained. The provider receipt is still open. [S16-3 receipt][current-migration] | S17-3 independently verified the opening candidate and the refreshed candidate `6e185a3c215ca2a8b8c21e662fe76e2a1efb3c85` in isolated PostgreSQL. A concurrent instant same-slot insert waited for an uncommitted pending request, then returned `23P01`; the nonconflicting booking passed. Control counts were `1\|1\|0\|0\|1`, with `5 pass / 0 fail / 0 skip`. Its current provider dependency remains open. [S17-3 execution and receipt][current-receipt]
| 11 | Booking follow-up in My Work | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run | Run A returned booking-linked, booker-assigned `Record fixture next steps`; Run C rendered `1 Booking follow-up`. |
| 12 | Appointment board placement | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run | Run C rendered `scheduled (1), one appointment-1 card` in each authorized local view. |
| 13 | Meet and Greet, Consultation and B control | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run | Run A created B's own scheduled calendar record. Run B and the Next12 meeting-type test verified the 15-minute Meet and Greet and 30-/45-minute consultations. |
| 14 | Preserve and name existing booking during an edit | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run | Run A reported `The warning named Jordan SQL Fixture. Confirmation saved the availability change while preserving the booked time and status.` |
| 15 | Audit entry | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run | Run A returned J's actual audit row for the edited window with `"operation":"UPDATE","previous_start":"09:00:00","updated_start":"10:00:00"`. |
| 16 | Permission scoping | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run | Both synthetic actors' normal local calendar views returned their own different record IDs. Run A reported `The database denied advocate configuration access with 42501 and the UI stayed hidden.` |
| 17 | Assigned task and combined My Work | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run | Run C rendered `1 Project task (Review project plan), 1 Booking follow-up (Prepare three-way call)`; Run D records assignee and task-source scoping. |
| 18 | Meeting types and approved closer roster | DIAGNOSED-AND-OWNED | DIAGNOSED-AND-OWNED | FAIL — not run | The Next12 clean database run verified distinct configured 30-/60-minute coaching, Meet and Greet 15, Consultation 30/45, and 50-minute private bookings, `pass 16 / fail 0 / skip 0`. Preview Scheduling and authorized staff access administration own the approved private roster, active fixture links and booker-relationship receipt. The additional roster is fixed to approved synthetic senior Health Advocate, coach, manager and executive fixtures, with the earliest eligible instant slot and label then fixture ID as tie-breakers. |
| 19 | Outside-opening request | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run | Run B reported `"mode":"request","before":{"status":"requested","calendar":0,"todos":0}`. Run E rendered the separate request confirmation. |
| 20 | Both host notification channels | DIAGNOSED-AND-OWNED | DIAGNOSED-AND-OWNED | FAIL — not run | Run B produced an unread website notice and queued `native` push job for the same host, with another actor seeing no matching record. S14-2 exercised the open-tab timed poll and role transitions. S15-2's new LOCAL browser fixture exercises responses completing out of order and across a session change. The native app and push maintainer owns the authenticated preview registrar, approved sender integration and actual matching synthetic device receipt. Hosted website notification and native delivery remain open. [S15-2 executed check][next15] The new S16-2 local device lifecycle check below exercises the pinned fixture registrar, enabled and disabled registrations, rotation and revocation. The preview app integration, hosted website read and synthetic device receipt remain open. | See the current code-source check below.
| 21 | Approval, calendar and follow-up | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run | Run B reported `"after":{"status":"scheduled","calendar":1,"todos":1},"approvalReplay":"same single calendar entry and follow-up"`. |
| 22 | Equal-length prep boundary | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run | Run F rejected the inside start with `SLOT_TAKEN` and admitted the true 30- and 60-minute edges. The exact outcomes were 10:15 rejected and 10:30 admitted for the 30-minute case, 13:45 rejected and 14:00 admitted for the 60-minute case. |
| 23 | Timed D10-A expiry and return path | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run | Run F reported `private.scheduling_booking_policy.request_auto_decline_minutes = 45` and `private.scheduling_expire_requests(): 2026-12-01T12:44:59.000Z -> 0 (requested), 2026-12-01T12:45:00.000Z -> 1 (auto_declined), repeat -> 0`. The mechanism's booker notice read `Pick an available time in the host's open blocks.`; the filtered application path produced instant choices and released the former request slot. [S12-5's separate timing fixture](https://github.com/eaglevisiondigital/revitalizedacademy/tree/codex/rva-sn12-5/docs/engineering/scheduling-next12) also preserved an already-approved appointment. |
| 24 | Sign-out | HOSTED-ONLY | HOSTED-ONLY | FAIL — not run | The standing package fixes normal sign-out in all managed fixture contexts and reload of protected routes. Run E's unchanged browser check was a local re-observation. |

**18 CLOSED LOCAL, 2 HOSTED-ONLY, 4 DIAGNOSED-AND-OWNED.** Fixture mapping instructions cover each role. The preview fixture administrator still owns the exact-project Auth and role enrollments, E’s empty-window seed receipt and the synthetic delivery-isolation receipt in the approved private fixture store. Preview Scheduling and authorized staff access administration own the closer roster and active relationships. The preview Supabase administrator owns the apply and provider readback after the Managed Cloud Environment admin restores the direct route. The native app and push maintainer owns the preview app registrar, approved native sender and matching device receipt. The [one-pass continuation](s17-2-one-pass-verification.md) carries the fixed inputs and 24 ordered actions.

## Step 20 source verification

The required surface is LOCAL candidate and pinned-fixture source. The current booking-request migration routes the website record to the host in `private.scheduling_notify_request`.

```text
insert into public.member_notifications(user_id,notification_type,title,body,link_url,source_type,source_id)
case when p_event = 'scheduling_booking_request' then booking.host_user_id else booking.advocate_user_id end,
```

The preview website read and matching native device delivery require HOSTED PREVIEW evidence. The pinned platform fixture’s native queue matches the same user. Its queue insertion is at line 12746 in the pinned schema.

```text
  insert into public.push_delivery_jobs(
    notification_id,device_id,user_id,contact_id,provider,push_token,
...
  from public.member_devices d
  where d.user_id=new.user_id
    and d.revoked_at is null
```

Next16’s executed isolated PostgreSQL control showed `PASS one unread website notice`, `PASS two eligible host devices queued exactly once apiece using current registrations` and `summary: 5 pass / 0 fail / 0 skip`; it observed zero delivery attempts. [S16-2 commands and execution output][next16-device] · [Pinned platform fixture][platform]

The scheduling candidate’s notification-delivery worker reads `notification_delivery_jobs` for email and SMS, with `result=job.channel==="email"?await sendResend(job):await sendTwilio(job);`. The maintained app registrar and an approved consumer of the native device queue, plus a matching provider/device receipt, must be supplied by the native app and push maintainer before Step 20 can pass. The source-read output does not establish a native sender. [Candidate Edge worker][edge]

## Refreshed candidate source readback

The required surface is LOCAL source comparison. The candidate moved onto live main. The migrations, rollbacks, dedicated scheduling entrypoints, isolated preview preflight, and notification worker named below have identical content at the opening and refreshed heads.

```sh
git diff --exit-code 93be693f7890cf553fb70293ca43dcef34361ead a51a4f00c229375c6ad8835dae93aa49a1dcdc56 -- supabase/migrations supabase/rollbacks supabase/functions/notification-delivery portal/portal-scheduling-setup.js portal/portal-scheduling-requests.js portal/scheduling-session.js portal/scheduling.html scripts/staging/r12-acceptance.cjs
git diff --name-only 6e185a3c215ca2a8b8c21e662fe76e2a1efb3c85 a51a4f00c229375c6ad8835dae93aa49a1dcdc56
```

The first command exited 0 with empty output. The second exited 0 and returned `tests/post-logout-module-guards.cjs`. S17-3's isolated database controls on `6e185a3c215ca2a8b8c21e662fe76e2a1efb3c85` therefore carry the same SQL files on `a51a4f00c229375c6ad8835dae93aa49a1dcdc56`. S17-4 records exact-head checks for the refreshed portal integration, preview build and post-logout regression. [S17-3 receipt][current-receipt] · [S17-4 exact-head evidence][s17-4]

## Local package checks

The required surface is LOCAL runbook and remainder Markdown. These checks establish the number of ordered actions, matching carried states, and the recorded status of each hosted action.

```sh
git show c0622a645d2a51bd04ff4b03dbda03ea82787637:docs/engineering/scheduling-next11/s11-2-one-pass-verification.md | awk -F '|' '/^\| [0-9]+ \|/ { if ($2 + 0 != ++n || NF != 5 || length($3) < 5 || length($4) < 5) exit 1 } END { if (n != 24) exit 1; print "Standing one-pass package: 24 ordered action and evidence rows." }'
awk -F '|' '/^\| [0-9]+ \|/ { if ($2 + 0 != ++n || $4 != $5 || $6 != " FAIL — not run ") exit 1; count[$5]++ } END { if (n != 24 || count[" CLOSED LOCAL "] != 18 || count[" HOSTED-ONLY "] != 2 || count[" DIAGNOSED-AND-OWNED "] != 4) exit 1; printf "Next17 remainder: %d ordered rows, %d CLOSED LOCAL, %d HOSTED-ONLY, %d DIAGNOSED-AND-OWNED, 24 hosted unrun.\n", n, count[" CLOSED LOCAL "], count[" HOSTED-ONLY "], count[" DIAGNOSED-AND-OWNED "] }' docs/engineering/scheduling-next17/s17-2-local-remainder.md
```

```text
Standing one-pass package: 24 ordered action and evidence rows.
Next17 remainder: 24 ordered rows, 18 CLOSED LOCAL, 2 HOSTED-ONLY, 4 DIAGNOSED-AND-OWNED, 24 hosted unrun.
```

[next16]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/0ada7396a8bcd377583ee72a22adce75893e3fa6/docs/engineering/scheduling-next16/s16-2-local-remainder.md
[next16-device]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/0ada7396a8bcd377583ee72a22adce75893e3fa6/docs/engineering/scheduling-next16/s16-2-local-remainder.md#step-20-local-device-lifecycle-evidence
[runs]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/c0622a645d2a51bd04ff4b03dbda03ea82787637/docs/engineering/scheduling-next11/s11-2-local-remainder.md#executed-evidence
[migration]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7cbb07646a4823ca7d9807bc9764272b75752a60/docs/engineering/scheduling-next15/s15-3-preview-migration-receipt.md
[next15]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/fb45f291ae96f58350cb93b901eeb502615db7cf/docs/engineering/scheduling-next15/s15-2-local-remainder.md#step-20-local-website-notification-order-and-recipient-isolation
[current-migration]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/06e0688677d568e68a275414980d3681f2ba3daf/docs/engineering/scheduling-next16/s16-3-preview-migration-receipt.md
[current-receipt]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/f33ac99072a12052e648c4dacb686cce00d5f2d0/docs/engineering/scheduling-next17/s17-3-preview-migration-receipt.md
[platform]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/afed8496a80338aa81476397c75654c30f923e5a/supabase/baselines/2026-09-26/schema.sql#L12746
[edge]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/a51a4f00c229375c6ad8835dae93aa49a1dcdc56/supabase/functions/notification-delivery/index.ts#L131
[s17-4]: https://github.com/eaglevisiondigital/revitalizedacademy/tree/codex/rva-sn17-4/docs/engineering/scheduling-next17
