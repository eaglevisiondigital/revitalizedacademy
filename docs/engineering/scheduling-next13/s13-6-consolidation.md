# Scheduling Next Round 13 consolidation

**MODE L: NOT PRODUCTION READY**

Hosted acceptance stands at **0/18 carried and 0/24 total**, all 24 steps unrun. The local remainder stands at **18 CLOSED LOCAL, 2 HOSTED-ONLY and 4 DIAGNOSED-AND-OWNED**. [Release package](release-package.md) · [One-pass verification continuation][onepass]

## Opening gate

MODE L, the gate still stands CLOSED and this round closes the non-hosted remainder.

The exact-head GitHub combined status and site-scoped Netlify provider record returned the quoted fields below. A published exact-head preview is required for the `/scheduling-build.json` comparison. [Gate record][gate] · [Netlify deploy][deploy]

```json
{"statuses":[{"context":"netlify/revitalizedacademy/deploy-preview","state":"failure","target_url":"https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa"}]}
```

```json
{
  "id": "6b0e7d6e8dbb5c8f46eb8ffa",
  "site_id": "ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06",
  "build_id": "6b0e7d6e8dbb5c8f46eb8ff8",
  "state": "error",
  "created_at": "2026-12-01T07:55:26.291Z",
  "updated_at": "2026-12-01T07:55:38.871Z",
  "error_message": "Failed during stage 'building site': Build script returned non-zero exit code: 2",
  "commit_ref": "93be693f7890cf553fb70293ca43dcef34361ead",
  "review_id": 160,
  "branch": "codex/rva-r12-6",
  "review_url": "https://github.com/eaglevisiondigital/revitalizedacademy/pull/160",
  "published_at": null,
  "context": "deploy-preview",
  "summary": {
    "status": "unavailable",
    "messages": []
  }
}
```

The provider record has no build-variable binding field. The preceding name-only Netlify readback found no project or team match, `{"listed":38,"matches":[]}` and `No env var found matching key: RVA_R12_PREVIEW_PUBLISHABLE_KEY`. The separate Codex runtime read returned the variable name with state `ready`. The named binding is the preview Supabase publishable key in Netlify's Deploy Previews build environment. The Netlify project maintainer owns the exact failed command and first exception in build `6b0e7d6e8dbb5c8f46eb8ff8`. The prior head `dfc7290` has the carried stage-level closure and the corresponding transcript gap for build `6b0de8fe8b8f006bc8804f53`. [Publication and binding evidence][checks]

The designated historical host `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app` returned this identity in its provider record. Scheduling Release Engineering owns reconciling and recording the approved immutable origin and matching marker when the exact candidate publishes. [Origin mismatch][checks]

```json
{
  "id": "6b0c1f0ebd18819b88c1e767",
  "review_id": 92,
  "commit_ref": "af1070f8b969960141b0183fce98e1b403f8b9b2",
  "links": {
    "permalink": "https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app",
    "alias": "https://deploy-preview-92--revitalizedacademy.netlify.app"
  }
}
```

The direct preview Supabase route returned exit `56`. Managed Cloud Environment administration owns restoring the approved direct route, publishing the managed configuration and verifying origin reachability. [Opening probe][gate]

```sh
curl -sS --max-time 20 -o /dev/null -w '%{http_code}\n' https://ferlxtisjxdvkjkgkqiy.supabase.co
```

```text
curl: (56) CONNECT tunnel failed, response 403
000
```

## Verified handoffs

I read the published refs directly from GitHub using `git ls-remote origin refs/heads/main refs/pull/160/head refs/pull/160/merge 'refs/heads/codex/rva-sn13-*'`. Each other handoff is pinned to its resulting head below.

| Handoff branch | GitHub head | Acceptance evidence |
| --- | --- | --- |
| `codex/rva-sn13-1` | `b545a441528f8e17690f2f783f43150a273c25ed` | Sourced the Next12 finish from GitHub records, quoting all 24 starting remainder rows and all 13 starting D10 rows. The standalone task read returned `http=403 connect=200 exit=0` and `Domain forbidden`. [Establishment][establishment] |
| `codex/rva-sn13-2` | `1eb21a949300ff679a3aaf8b15ae5422a61e9832` | Opening gate commit `23d8a2e7ee14b2e5bd0683eebf6b47bf919cb4a4`. Validation read `Canonical hosted package contains 24 ordered action and evidence rows.` Local closing 18/2/4, with 0/18 and 0/24 unrun. [Gate][gate] · [Remainder][local] · [One-pass continuation][onepass] |
| `codex/rva-sn13-3` | `ef55cfdfae0e363782b6e2f74e8d2c6b938d1d29` | `summary: 5 pass / 0 fail / 0 skip` on the isolated overlap check. Exact SQL bodies `18/18`, pinned original blobs `4/4`. Zero hosted applies and provider receipts. [Migration receipt][schema] · [Unapplied production package][sql] |
| `codex/rva-sn13-4` | `f8ccf5545077a04f5b53d57be7de91efa1827eda` | Draft conflict-free comparison and green standing code suites on the unchanged exact head. Both exact-head GitHub Actions runs reported `completed, success`. The separate Netlify status is `failure`. [Merge-readiness evidence][checks] |
| `codex/rva-sn13-5` | `288ce706bb398985c12c9d6d2ebaafbf515d8d38` | Re-issued 13 D10 policy rows. Reproduced copy-forward fault on the candidate, then branch fix `3ec357d48edcb0f90d5074f399c8816af6a7a2c9` passed focused `10/0/0` and scheduling `125/0/0`. This fix stands on the handoff branch. [Policy record and outputs][policy] |

## Next12 standing evidence and exact candidate

The live Next12 heads were `620d74f103826b9ca97d6e7bea56cc75a79bc9c3`, `bf2a9e0243da91758f25eb1b49df58c75b726c2b`, `7c453ad845e21e6d75074579ae67104240e9c339`, `b81c280fa64e6932738a8cada5670229aff64a6f`, `65651ca605bfc2c8376bf756be7c315c04864f39` and `dedf5a59adb74759035ddb5ecf2eeb65ad9313b9`, in S12-1 through S12-6 order. S13-1 quotes the committed closings, including the earlier unpublished preview and direct CONNECT 403, zero migration receipts, the preview-origin mismatch and key status, the prior step-by-step and D10 tables, and the Next12 one-pass and release-package identities. The task submitter and DT hold the standalone primary transcript, its exact finish and handoff replies, composer state, historical preview-origin curl result and interim push readbacks. [Next12 establishment][establishment] · [Prior release package][prior-release]

The exact-source check-count reconciliation remains resolved. Next12's evidence on `93be693f7890cf553fb70293ca43dcef34361ead` carries the following execution outputs. Next13 independently read the two successful Actions runs and the live comparison. [Exact execution commands and comparison][checks]

| Standing suite | Next12 quoted output on the unchanged candidate |
| --- | --- |
| Database | `ℹ tests 282`, `ℹ pass 282`, `ℹ fail 0`, `ℹ skipped 0` |
| Focused frontend | `ℹ tests 124`, `ℹ pass 124`, `ℹ fail 0`, `ℹ skipped 0` |
| Edge | `ok \| 40 passed \| 0 failed (561ms)`, zero ignored |
| Assessment | `ℹ tests 20`, `ℹ pass 20`, `ℹ fail 0`, `ℹ skipped 0` |
| Rollback | `ℹ tests 14`, `ℹ pass 14`, `ℹ fail 0`, `ℹ skipped 0`, `✔ rollback in a populated local database archives Round 12 records and restores legacy configuration` |

GitHub returned `open`, `draft:true`, `merged:false`, `mergeable:true`. Live main `1c685b61afc511e24e4e410a9ade2608c8790c0c` and candidate `93be693f7890cf553fb70293ca43dcef34361ead` are the parents of comparison commit `18dcd66181b7578791d6327e08201fec1a2afe77`. The conflict-free comparison, standing code checks and posted draft proof are the bundle's merge-readiness evidence. Scheduling Release Engineering owns incorporating S13-5 and re-verifying the resulting exact release head before hosted proof and production release. [PR #160][pr] · [Exact candidate and Actions][checks] · [Branch fix][policy]

## Next13 local remainder

The rows below carry S13-2's same-number reconciliation with the quoted Next12 starting table. The one-pass package contains the 24 ordered hosted actions, prerequisites and result forms. [Next12 starting table][establishment] · [Next13 remainder record][local] · [One-pass continuation][onepass]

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

## Preview migration receipt and production SQL

**Diagnosed-and-owned.** The preview route returned CONNECT 403. Managed Cloud Environment administration owns restoring the approved direct HTTPS route to `ferlxtisjxdvkjkgkqiy.supabase.co`, publishing the managed configuration and verifying an origin response. The authorized preview Supabase administrator then confirms binding and catalog, applies confirmed-unapplied versions in prepared dependency order and returns provider execution and commit receipts, ledger, cron and fixture readbacks. Next13 has zero preview applies, provider receipts, hosted catalog or ledger checks and hosted database controls. [Receipt and clearing procedure][schema]

The isolated exact-candidate concurrency proof recorded `Lock|transactionid|winner_blocks_loser=true`, `ERROR: 23P01: conflicting key value violates exclusion constraint "scheduling_host_no_overlap"` and `1|1|0|0|1|1`. The winner persisted with its reservation. The second transaction left zero booking and reservation rows. The same-host boundary control succeeded. The run reported `summary: 5 pass / 0 fail / 0 skip`. [Full commands, transcript and controls][schema]

The package has nine forward SQL files and nine paired rollbacks. This round matched `18/18` SQL bodies and `4/4` pinned original blobs, and found zero `public.appointments` references in the eighteen files. The independent concurrent `public.appointments` index criterion still needs the approved old index name and exact drop, replacement SQL, ordering and paired rollback. R12-2 and R12-5 migration owners hold that source or an endorsed reconciliation with the shipped exclusion. The production package is carried forward unchanged and unapplied. [Source discrepancy and proof][schema] · [Complete prepared SQL][sql]

## D10 policy closing

The 13 rows below carry S13-5's policy record with its quoted local evidence and hosted dependencies. Production Readiness also requires the copy-forward candidate change and its exact-head retest. [Full policy record][policy]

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

## Production switch-over

The Netlify provider readback identifies current production deploy `6b08f18e7db6bef5873e5d1e` with `state:ready`, `locked:true`, `context:production`, `branch:main` and `published_at:2026-11-27T03:02:06.229Z` (November 26, 2026 at 21:02 CST). The **Production switch-over on David's word** is packaged with its preconditions and ordered proof. It is unexecuted in every part in Next13. [Netlify production baseline][production] · [Release package](release-package.md#production-switch-over-on-davids-word)

## David list

Existing action-board item 11, added December 1, 2026 at approximately 02:31 CST and carried here as the same diagnosed-and-owned action.

> 1. Open the revitalizedacademy project in Netlify.
> 2. Under Builds > Deploy Previews, add the variable named exactly RVA_R12_PREVIEW_PUBLISHABLE_KEY, with the same preview publishable key value David entered in the Codex environment.
> 3. Rebuild the PR #160 deploy preview.
> 4. The published deploy receipt, with a matching /scheduling-build.json at the candidate head, is the evidence the gate has lifted.


## Draft PR proof readback

The GitHub connector inserted the Next13 proof immediately before the Next12 heading. An independent GitHub read returned the exact submitted body. Removing the insertion restored the complete historical description byte for byte. The inserted block pins both documents to `03f56312a5ade0c58e4619a3ba0e8c1ecefe0fcf`. [Draft PR #160][pr]

```json
{"body_match":true,"old_bytes_preserved":true,"metadata_unchanged":true,"old_body_bytes":48900,"new_body_bytes":52240,"insert_bytes":3340,"state":"open","draft":true,"merged":false,"mergeable":true,"head_sha":"93be693f7890cf553fb70293ca43dcef34361ead","updated_at":"2026-12-01T10:48:43Z"}
```

[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa
[production]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e
[establishment]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/b545a441528f8e17690f2f783f43150a273c25ed/docs/engineering/scheduling-next13/s13-1-establishment.md
[gate]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/1eb21a949300ff679a3aaf8b15ae5422a61e9832/docs/engineering/scheduling-next13/s13-2-gate.md
[local]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/1eb21a949300ff679a3aaf8b15ae5422a61e9832/docs/engineering/scheduling-next13/s13-2-local-remainder.md
[onepass]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/1eb21a949300ff679a3aaf8b15ae5422a61e9832/docs/engineering/scheduling-next13/s13-2-one-pass-verification.md
[schema]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/ef55cfdfae0e363782b6e2f74e8d2c6b938d1d29/docs/engineering/scheduling-next13/s13-3-preview-migration-receipt.md
[checks]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/f8ccf5545077a04f5b53d57be7de91efa1827eda/docs/engineering/scheduling-next13/s13-4-merge-readiness.md
[policy]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/288ce706bb398985c12c9d6d2ebaafbf515d8d38/docs/engineering/scheduling-next13/s13-5-d10-booking-policy.md
[sql]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md
[prior-release]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/dedf5a59adb74759035ddb5ecf2eeb65ad9313b9/docs/engineering/scheduling-next12/release-package.md
