# S13-2 scheduling proof remainder

**MODE L.** Hosted acceptance remains **0/18 carried and 0/24 total**. All 24 hosted steps were unrun. The [gate record](s13-2-gate.md) quotes exact-head Netlify deploy `6b0e7d6e8dbb5c8f46eb8ffa` with `state: error`, `published_at: null`, and the direct preview Supabase probe with `curl: (56) CONNECT tunnel failed, response 403` and HTTP `000`. The [one-pass continuation](s13-2-one-pass-verification.md) carries the existing package for the unchanged candidate.

## Evidence surfaces

The product demonstration for each numbered row requires HOSTED PREVIEW. The records below carry the locally established candidate evidence and the related owner actions at the states Next12 left them. Local evidence consists of Git source and fixture-run records, isolated PostgreSQL, and local browser tests. No replacement hosted surface was used.

The [Next12 remainder](https://github.com/eaglevisiondigital/revitalizedacademy/blob/bf2a9e0243da91758f25eb1b49df58c75b726c2b/docs/engineering/scheduling-next12/s12-2-local-remainder.md) supplies the starting disposition of each row and its executed meeting-type evidence. Carried runs A–F refer to the [Next11 execution commands and quoted results](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c0622a645d2a51bd04ff4b03dbda03ea82787637/docs/engineering/scheduling-next11/s11-2-local-remainder.md#executed-evidence). The source-to-source comparison below produced no differing application or migration paths. No unchanged product suite run is claimed for this handoff.

| # | Step | Local disposition | Evidence carried at its named surface and owner of any gap |
| --- | --- | --- | --- |
| 1 | Anonymous landing | HOSTED-ONLY | The standing package fixes `/` and the supported sign-in entry. Capture the exact approved HTTPS status and anonymous screen when published. |
| 2 | Founder sign-in | DIAGNOSED-AND-OWNED | LOCAL Run A rendered founder setup. The managed `/portal/` route for J is named, with `JUSTYN_FIXTURE_UID` and `LOGIN_JUSTYN`. The designated preview fixture administrator owns the missing preview Auth and founder-role enrollment receipt in the approved private fixture store. |
| 3 | Fully configured purpose | CLOSED LOCAL | Run A saved the inactive 30-minute `Synthetic scheduling acceptance` purpose with two eligible founders, `"bookable_by":["advocate"]`, three participant roles, room/link, required prep, a 60-minute reminder and a 1,440-minute advocate follow-up. |
| 4 | Weekly and dated opening controls | CLOSED LOCAL | Run A persisted weekly Chicago/cap 2/buffers 30 and 15/notice 60/horizon 14, and dated Los Angeles/cap 3/buffers 45 and 0/notice 120/horizon 16 through the founder form and RPC. |
| 5 | Separate founder window | CLOSED LOCAL | Run A reported `Elle started with empty availability and saved a limited extra window.` It also recorded both founders' genuine draft slot availability. |
| 6 | Capability with no windows | CLOSED LOCAL | Run A reported `Bookable founder with no windows: {"data":[],"error":null}`. The preview fixture administrator owns the matching E empty-baseline receipt. |
| 7 | Advocate preview before activation | CLOSED LOCAL | Run A reported `556 slots and wrote zero purposes`; the Health Advocate catalog omitted the inactive purpose and included it following activation. |
| 8 | Instant three-way call | CLOSED LOCAL | Run A's normal instant booking returned `"status":"scheduled"`. Run E exercised the ordinary Three-way call submission. |
| 9 | Team Calendar entry | CLOSED LOCAL | Run A returned the same scheduled item for host and booker calendars. Run C rendered the booked fixture on the calendar. |
| 10 | Duplicate-slot protection | DIAGNOSED-AND-OWNED | Run A returned `{"code":"23P01","message":"SLOT_TAKEN"}` and `"survivors":1`. [S12-3](https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-preview-migration-receipt.md) captured local `SQLSTATE 23P01, constraint scheduling_host_no_overlap` with one booking, one reservation, both proposed IDs absent and positive controls. This round's [S13-3 receipt](https://github.com/eaglevisiondigital/revitalizedacademy/tree/codex/rva-sn13-3/docs/engineering/scheduling-next13) adds an exact-head, two-transaction LOCAL check over all nine forward migrations. It reported `Lock\|transactionid\|winner_blocks_loser=true`, then `ERROR:  23P01: conflicting key value violates exclusion constraint "scheduling_host_no_overlap"` and controls `1\|1\|0\|0\|1\|1`, with 5 pass / 0 fail / 0 skip. These are one winning booking/reservation pair, zero loser rows and an accepted same-host nonconflicting boundary booking/reservation pair. Managed Cloud Environment administration owns restoring the direct route and the preview Supabase administrator then owns provider apply and readback. The R12-2/R12-5 migration owners hold any separately approved concurrent-index DDL record. |
| 11 | Booking follow-up in My Work | CLOSED LOCAL | Run A returned booking-linked, booker-assigned `Record fixture next steps`; Run C rendered `1 Booking follow-up`. |
| 12 | Appointment board placement | CLOSED LOCAL | Run C rendered `scheduled (1), one appointment-1 card` in each authorized local view. |
| 13 | Meet and Greet, Consultation and B control | CLOSED LOCAL | Run A created B's own scheduled calendar record. Run B and the Next12 meeting-type test verified the 15-minute Meet and Greet and 30-/45-minute consultations. |
| 14 | Preserve and name existing booking during an edit | CLOSED LOCAL | Run A reported `The warning named Jordan SQL Fixture. Confirmation saved the availability change while preserving the booked time and status.` |
| 15 | Audit entry | CLOSED LOCAL | Run A returned J's actual audit row for the edited window with `"operation":"UPDATE","previous_start":"09:00:00","updated_start":"10:00:00"`. |
| 16 | Permission scoping | CLOSED LOCAL | Both synthetic actors' normal local calendar views returned their own different record IDs. Run A reported `The database denied advocate configuration access with 42501 and the UI stayed hidden.` |
| 17 | Assigned task and combined My Work | CLOSED LOCAL | Run C rendered `1 Project task (Review project plan), 1 Booking follow-up (Prepare three-way call)`; Run D records assignee and task-source scoping. |
| 18 | Meeting types and approved closer roster | DIAGNOSED-AND-OWNED | The Next12 clean database run verified distinct configured 30-/60-minute coaching, Meet and Greet 15, Consultation 30/45, and 50-minute private bookings, `pass 16 / fail 0 / skip 0`. Preview Scheduling and authorized staff access administration own the approved private roster, active fixture links and booker-relationship receipt. |
| 19 | Outside-opening request | CLOSED LOCAL | Run B reported `"mode":"request","before":{"status":"requested","calendar":0,"todos":0}`. Run E rendered the separate request confirmation. |
| 20 | Both host notification channels | DIAGNOSED-AND-OWNED | Run B created unread website and queued `native` push jobs for the same host. The source check below confirms host routing, visible website polling and the native app integration gap. The native app and push maintainer owns the authenticated preview registrar, approved native sender integration and synthetic device receipt for the corresponding website notice. |
| 21 | Approval, calendar and follow-up | CLOSED LOCAL | Run B reported `"after":{"status":"scheduled","calendar":1,"todos":1},"approvalReplay":"same single calendar entry and follow-up"`. |
| 22 | Equal-length prep boundary | CLOSED LOCAL | Run F rejected the inside start with `SLOT_TAKEN` and admitted the true 30- and 60-minute edges. The exact outcomes were 10:15 rejected and 10:30 admitted for the 30-minute case, 13:45 rejected and 14:00 admitted for the 60-minute case. |
| 23 | Timed D10-A expiry and return path | CLOSED LOCAL | Run F reported `private.scheduling_booking_policy.request_auto_decline_minutes = 45` and `private.scheduling_expire_requests(): 2026-12-01T12:44:59.000Z -> 0 (requested), 2026-12-01T12:45:00.000Z -> 1 (auto_declined), repeat -> 0`. The mechanism's booker notice read `Pick an available time in the host's open blocks.`; the filtered application path produced instant choices and released the former request slot. [S12-5's separate timing fixture](https://github.com/eaglevisiondigital/revitalizedacademy/tree/codex/rva-sn12-5/docs/engineering/scheduling-next12) also preserved an already-approved appointment. |
| 24 | Sign-out | HOSTED-ONLY | The standing package fixes normal sign-out in all managed fixture contexts and reload of protected routes. Run E's unchanged browser check was a local re-observation. |

**18 CLOSED LOCAL, 2 HOSTED-ONLY, 4 DIAGNOSED-AND-OWNED.** Each matches the named Next12 disposition.

## New local source readback

The readback below verifies the exact artifacts and source paths at the current candidate. The product tests above retain their original run identity.

```sh
git show c0622a645d2a51bd04ff4b03dbda03ea82787637:docs/engineering/scheduling-next11/s11-2-one-pass-verification.md | sha256sum
git show c0622a645d2a51bd04ff4b03dbda03ea82787637:docs/engineering/scheduling-next11/s11-2-one-pass-verification.md | awk -F '[|]' '/^\| [0-9]+ \|/ { if ($2 + 0 != ++n || NF != 5 || length($3) < 5 || length($4) < 5) exit 1 } END { if (n != 24) exit 1; print "Canonical hosted package contains 24 ordered action and evidence rows." }'
git show bf2a9e0243da91758f25eb1b49df58c75b726c2b:docs/engineering/scheduling-next12/s12-2-local-remainder.md | awk -F '[|]' '/^\| [0-9]+ \|/ { if($2+0!=++n) exit 1; count[$4]++ } END { if(n!=24) exit 1; printf "Source dispositions: %d CLOSED LOCAL, %d HOSTED-ONLY, %d DIAGNOSED-AND-OWNED.\n", count[" CLOSED LOCAL "], count[" HOSTED-ONLY "], count[" DIAGNOSED-AND-OWNED "] }'
git diff --exit-code --name-only 93be693f7890cf553fb70293ca43dcef34361ead c0622a645d2a51bd04ff4b03dbda03ea82787637 -- portal supabase netlify
git cat-file -t c6acbdcc141775add328e18b30c49d52d14d46d4:docs/engineering/scheduling-next8/s8-2-one-pass-hosted-verification.md
git cat-file -t 241f766f7a04307d3c4d91b085d61f108daf2501:docs/engineering/scheduling-next10/s10-2-hosted-acceptance.md
```

```text
e586f2b5b97c0286401cb6d4299389e5183105f9f13f08731a9def801033f75d  -
Canonical hosted package contains 24 ordered action and evidence rows.
Source dispositions: 18 CLOSED LOCAL, 2 HOSTED-ONLY, 4 DIAGNOSED-AND-OWNED.
blob
blob
```

The path-scoped diff exited successfully with no filenames. Those paths include the application and scheduling SQL evaluated in carried runs A–F.

For step 20, candidate application and database-notice routing returned:

```text
93be693:portal/portal-scheduling-requests.js:122:      const rows = await rpc("list_requests");
93be693:portal/portal-scheduling-requests.js:237:    next.timer = window.setInterval(refreshVisible, 30_000);
93be693:supabase/functions/notification-delivery/index.ts:154:        result=job.channel==="email"?await sendResend(job):await sendTwilio(job);
93be693:supabase/migrations/20261201001949_d10_request_outcome_links.sql:9:    case when p_event = 'scheduling_booking_request' then booking.host_user_id else booking.advocate_user_id end,
```

`git grep -n -E 'register_my_device|push_delivery_jobs|FirebaseMessaging|PushManager' 93be693 -- ':(exclude)supabase/baselines' ':(exclude)docs' ':(exclude)tests' ':(exclude)supabase/migrations' ':(exclude)supabase/rollbacks'` produced no implementation hits in the other candidate paths. The prior run's pinned SQL baseline defines `public.register_my_device`, `private.queue_push_delivery`, and `queue_push_delivery_trigger` on `member_notifications`. Run B quoted `"website":{"recipientUserId":"bb4e38ff-42be-406d-a791-8defe04798e8","status":"unread"}` and `"appPush":{"recipientUserId":"bb4e38ff-42be-406d-a791-8defe04798e8","provider":"native","status":"queued","noTokenDevice":"missing_push_token"}` as the relevant fields for synthetic request `ec0d10c9-4254-4981-91de-f897a0057adb`. Actual native delivery requires the maintainer's integration and approved synthetic device.

All fixture identifiers describe the standing private store or isolated synthetic loopback execution. The next launch needs the approved hosted receipts described in the [continuation](s13-2-one-pass-verification.md).
