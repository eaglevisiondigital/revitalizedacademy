# S14-6 · Scheduling Next14 consolidation

**MODE L: NOT PRODUCTION READY**

The gate still stands closed because the provider has no published preview at the live candidate head. Hosted scheduling acceptance remains **0/18 carried and 0/24 total**, with all 24 steps unrun. The local remainder records **18 CLOSED LOCAL, 2 HOSTED-ONLY and 4 DIAGNOSED-AND-OWNED**. The **Production switch-over on David's word** is packaged and unexecuted in every part. [Opening gate][gate] · [One-pass verification][onepass] · [Release package](release-package.md)

## Opening gate

S14-2 declared HOSTED PREVIEW as the publication and route surface and committed the opening gate record first at `6a24cb23e48450ffc5272ba4f975b7767acf6989`. Its exact-head Netlify provider readback returned these fields. [Opening gate][gate] · [Provider deploy][deploy]

```json
{
  "id": "6b0e7d6e8dbb5c8f46eb8ffa",
  "site_id": "ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06",
  "build_id": "6b0e7d6e8dbb5c8f46eb8ff8",
  "state": "error",
  "name": "revitalizedacademy",
  "created_at": "2026-12-01T07:55:26.291Z",
  "updated_at": "2026-12-01T07:55:38.871Z",
  "error_message": "Failed during stage 'building site': Build script returned non-zero exit code: 2",
  "commit_ref": "93be693f7890cf553fb70293ca43dcef34361ead",
  "review_id": 160,
  "branch": "codex/rva-r12-6",
  "published_at": null,
  "context": "deploy-preview"
}
```

The unfiltered latest deploy listing put this deploy first and reported `"hasActiveDeploys":false`. GitHub returned this separate exact-head status. [S14-2 gate evidence][gate]

```json
{"context":"netlify/revitalizedacademy/deploy-preview","state":"failure","target_url":"https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa"}
```

Publication is the prerequisite for a `/scheduling-build.json` fetch. The matching marker has no hosted readback. The live record exposes no field for `RVA_R12_PREVIEW_PUBLISHABLE_KEY`. The by-name team lookup returned `No env var found matching key`. The Next14 site listing returned `isError: true`, so the site binding remains unverified. The Codex runtime name was marked `ready`. The project maintainer owns the provider transcript gap for this build and the historical `dfc7290` deploy, whose provider also returned `state: error` and `published_at: null`. [Publication and key evidence][checks]

The direct preview Supabase probe used `curl --silent --show-error --max-time 20 --output /dev/null --write-out 'HTTP %{http_code}\n' https://ferlxtisjxdvkjkgkqiy.supabase.co/`. It exited `56`. The Managed Cloud Environment admin owns restoring and publishing the approved direct route and verifying an origin response. [Direct route evidence][gate]

```text
curl: (56) CONNECT tunnel failed, response 403
HTTP 000
```

The designated immutable host `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app` returned provider metadata `"review_id":92`, `"commit_ref":"af1070f8b969960141b0183fce98e1b403f8b9b2"`, `"state":"ready"` and `"published_at":null`. S13-4's closing remains in force: “Scheduling Release Engineering owns reconciling and recording the approved immutable origin and matching marker once the actual PR #160 candidate publishes.” The exact-head PR #160 deployment is a separate record. [Origin mismatch][checks]

## Verified handoffs

The GitHub ref read through `git ls-remote origin refs/heads/main refs/pull/160/head refs/pull/160/merge 'refs/heads/codex/rva-sn14-*'` returned these handoff refs before S14-6. This handoff records the PR description readback separately. [Draft PR #160][pr]

```text
289b39c714b7a940fdc125b4e0e222ad8b4c8f2b	refs/heads/codex/rva-sn14-1
86c6df8e69f61701e92cd1678bd1c4100f239955	refs/heads/codex/rva-sn14-2
b4e1a36a9909607da5d5d6d826251cc0dd7d4718	refs/heads/codex/rva-sn14-3
41754e5ce737f9d46e5cd2ea9f367bfdc7e81ad1	refs/heads/codex/rva-sn14-4
84386abf7977a81bd91ebc60408929e8f4afd7d7	refs/heads/codex/rva-sn14-5
```

| Handoff | Evidence and closing |
| --- | --- |
| S14-1 | Established six Next13 GitHub branch heads, quoted the committed handoff and PR text, and recorded the standalone task as an owned source gap. The direct task read returned `http=403 connect=200 exit=0` and `Domain forbidden`. [Establishment][establishment] |
| S14-2 | Recorded the closed gate, carried the 24-row remainder and fixed one-pass inputs, and independently tested website polling and sign-out clearing on the candidate. The new local test reported `pass 1`, `fail 0` and `skipped 0`. [Gate][gate] · [Remainder][local] · [One-pass package][onepass] |
| S14-3 | Preview applies and receipts `0`. The local cancellation, replacement, conflict and adjacent-slot check returned `5 pass / 0 fail / 0 skip`. Nine migration pairs match byte for byte. [Migration receipt][schema] |
| S14-4 | `mergeable: true` and both exact-head Actions runs `completed, success`. The Netlify check read `failure`. Re-established the PR #92 origin mismatch, published-state and key record gaps. [Merge-readiness evidence][checks] |
| S14-5 | Re-issued 13 D10 rows. The original time-zone copy fix is verified in the handoff lineage, with a fresh repeated-hour regression of `0 pass / 1 fail / 0 skip` on the exact candidate and `11/0/0` for the branch founder suite and `126/0/0` for the branch scheduling suite. [D10 evidence][policy] |

## Next13 starting evidence

S14-1 read these six Next13 refs from GitHub and quoted the earlier opening gate and individual committed handoff records. Its direct task read returned `Domain forbidden`. The task submitter and DT own the standalone transcript, exact timing and composer state. The GitHub records establish prior proof as `MODE L: NOT PRODUCTION READY`, with all hosted rows unrun. They carry the same exact candidate, the unchanged standing checks, prior preview route and migration gaps, and the prior production release package. [Detailed Next13 establishment, source outputs and gaps][establishment]

```text
b545a441528f8e17690f2f783f43150a273c25ed	refs/heads/codex/rva-sn13-1
1eb21a949300ff679a3aaf8b15ae5422a61e9832	refs/heads/codex/rva-sn13-2
ef55cfdfae0e363782b6e2f74e8d2c6b938d1d29	refs/heads/codex/rva-sn13-3
f8ccf5545077a04f5b53d57be7de91efa1827eda	refs/heads/codex/rva-sn13-4
288ce706bb398985c12c9d6d2ebaafbf515d8d38	refs/heads/codex/rva-sn13-5
c797f8849df838603930ff6bd1525281eda8ceab	refs/heads/codex/rva-sn13-6
```

The established check-count reconciliation carries Next12's actual execution and the two fresh GitHub Actions readbacks. The pinned-SQL comparison carries independently verified `18/18` exact candidate SQL and `4/4` pinned originals, with the separate `public.appointments` index source gap. [Reconciliation and evidence][establishment]

## Exact candidate and standing checks

Draft PR #160 head `93be693f7890cf553fb70293ca43dcef34361ead` is conflict-free against live `main` `1c685b61afc511e24e4e410a9ade2608c8790c0c`. Comparison `18dcd66181b7578791d6327e08201fec1a2afe77` has those parents and its tree matches the local `git merge-tree --write-tree` result. The unchanged exact head carries the Next12 executed local suites below in pass/fail/skip order. The two live exact-head Actions readbacks both returned `completed, success`. [Exact commands, outputs and run identities][checks] · [Regression run][regression] · [Assessment run][assessment]

| Candidate check | Local pass/fail/skip |
| --- | --- |
| Database | 282/0/0 |
| Focused frontend | 124/0/0 |
| Edge | 40/0/0 |
| Assessment | 20/0/0 |
| Rollback rehearsal | 14/0/0 |

The standing code-suite, conflict and PR proof-record criteria are separate from hosted release readiness. The Netlify publication check failed, the preview database evidence remains blocked and the approved candidate still needs the S14-5 copy fix and exact-head reverification. [Merge-readiness evidence][checks] · [Policy record][policy]

## All 24 hosted proof remainder rows

Every product confirmation in this table still requires HOSTED PREVIEW. The rows below reproduce S14-2's LOCAL closing table keyed to S13-2. The one-pass package carries the approved origin pin and receipt check, fixed fixture roles and inputs, all 24 actions, evidence and owner forms, and S14-3's fallback for step 10. [Local commands and evidence][local] · [Standing one-pass continuation][onepass]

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

Step 20's new timed local run returned `"pollIntervalMs":30000`, `"visibleHostPollReads":1`, `"hostNotice":"1 booking request"`, `"bookerNoticeVisible":false` and `"signedOutTimer":"cleared"`. Its evidence is local. Fixture approval, native delivery and hosted scoping still need their named receipts. [New website notification output][local]

## Preview migration receipt and production SQL

**Diagnosed-and-owned.** The route probe above returned CONNECT 403 and the receipt has zero preview applies and zero provider receipts. The Managed Cloud Environment admin owns restoring and publishing the approved direct HTTPS route and verifying an origin response. The authorized preview Supabase administrator then verifies the project binding, catalog and ledger, applies confirmed-unapplied versions in the prepared dependency order and captures the execution, ledger, cron and fixture receipts. The provider receipt form and the ordered full SQL and rollbacks are pinned in S14-3. [Receipt and prepared apply set][schema] · [Full unapplied SQL][sql]

The new isolated PostgreSQL control used nine exact candidate forward migration overlays and returned `23P01 conflicting key value violates exclusion constraint "scheduling_host_no_overlap"`, `PASS non-conflicting adjacent booking accepted`, `1 active same-slot booking, 1 same-slot reservation, 0 rejected booking or reservation rows` and `summary: 5 pass / 0 fail / 0 skip`. The `18/18` SQL bodies and `4/4` pinned original blobs match byte for byte. The nine forwards and nine paired rollbacks remain prepared and unapplied. `0/18` package bodies refer to `public.appointments`. The R12-2 and R12-5 migration owners hold the approved index name, exact drop and replacement SQL, version/order, paired rollback or written reconciliation with the shipped exclusion. [Control commands and transcript][schema]

## D10 policy closing

S14-5 re-issued the 13 rows below. They carry the configured 45-minute decision, local proof and hosted dependencies. [Policy test commands and inputs][policy]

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

The fresh repeated-hour test on the exact PR candidate produced `pass 0` and `fail 1`, with `America/Chicago` and `09:15Z` where the fixture requires `America/Los_Angeles` and `08:15Z`. The handoff descends from `3ec357d48edcb0f90d5074f399c8816af6a7a2c9` and returned `pass 126`, `fail 0` and `skipped 0` for scheduling. Scheduling Release Engineering owns integration into the approved candidate, exact-head reverification and the hosted copy exercise. [Candidate and handoff transcripts][policy]

## Production switch-over

The Netlify production provider returned `id:6b08f18e7db6bef5873e5d1e`, `state:ready`, `locked:true`, `context:production`, `branch:main` and `published_at:2026-11-27T03:02:06.229Z` (November 26, 2026 at 21:02 CST). The release package specifies the exact preconditions and the order from David's authorization to production verification. The switch-over is unexecuted in every part. [Release package](release-package.md#production-switch-over-on-davids-word) · [Production baseline][production]

## David list

Existing action-board item 11, carried for the record.

> 1. Open the revitalizedacademy project in Netlify.
> 2. Under Builds > Deploy Previews, add the variable named exactly RVA_R12_PREVIEW_PUBLISHABLE_KEY, with the same preview publishable key value David entered in the Codex environment.
> 3. Rebuild the PR #160 deploy preview.
> 4. The published deploy receipt, with a matching /scheduling-build.json at the candidate head, is the evidence the gate has lifted.

## Draft PR proof readback

The GitHub connector inserted Next14 immediately before the Next13 heading. An independent GitHub read matched the submitted description exactly. Removing the insertion recovered all 52,240 historical bytes. The readback preserved the title, base, head, draft and open status, and the existing comparison state. The PR proof record now completes the bundle's conflict-free, exact-head standing-check and posted-proof criteria. The separate Netlify check remains failed and production readiness remains blocked. The description links the initial published evidence at `88b857a53d39c3279782f62b6c65bbee5d3cb61c`. [Draft PR #160][pr]

```json
{"body_match":true,"old_bytes_preserved":true,"metadata_unchanged":true,"old_body_bytes":52240,"new_body_bytes":56192,"insert_bytes":3952,"state":"open","draft":true,"merged":false,"mergeable":true,"head_sha":"93be693f7890cf553fb70293ca43dcef34361ead","updated_at":"2026-12-01T11:24:07Z"}
```

[establishment]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/289b39c714b7a940fdc125b4e0e222ad8b4c8f2b/docs/engineering/scheduling-next14/s14-1-establishment.md
[gate]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/86c6df8e69f61701e92cd1678bd1c4100f239955/docs/engineering/scheduling-next14/s14-2-gate.md
[local]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/86c6df8e69f61701e92cd1678bd1c4100f239955/docs/engineering/scheduling-next14/s14-2-local-remainder.md
[onepass]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/86c6df8e69f61701e92cd1678bd1c4100f239955/docs/engineering/scheduling-next14/s14-2-one-pass-verification.md
[schema]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/b4e1a36a9909607da5d5d6d826251cc0dd7d4718/docs/engineering/scheduling-next14/s14-3-preview-migration-receipt.md
[checks]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/41754e5ce737f9d46e5cd2ea9f367bfdc7e81ad1/docs/engineering/scheduling-next14/s14-4-merge-readiness.md
[policy]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/84386abf7977a81bd91ebc60408929e8f4afd7d7/docs/engineering/scheduling-next14/s14-5-d10-booking-policy.md
[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa
[production]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e
[sql]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md
[prior]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/c797f8849df838603930ff6bd1525281eda8ceab/docs/engineering/scheduling-next13/release-package.md
[priorCheck]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/b81c280fa64e6932738a8cada5670229aff64a6f/docs/engineering/scheduling-next12/s12-4-merge-readiness.md
[regression]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46602393204
[assessment]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46602393299
