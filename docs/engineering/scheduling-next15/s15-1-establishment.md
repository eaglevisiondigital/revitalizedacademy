# S15-1 Scheduling Next15 establishment

**MODE L: NOT PRODUCTION READY**

## Opening gate

Required surface is HOSTED PREVIEW for the Netlify deploy record, matching build receipt and direct Supabase route. Required surface is GitHub for the live source identity. S15-2 executed the opening gate and supplied its provider and direct route evidence.

The gate stands closed at the start of Next15 because Netlify shows the exact-head PR #160 Deploy Preview in error with no publication timestamp. [Netlify deployment][deploy]

```json
{"id":"6b0e7d6e8dbb5c8f46eb8ffa","review_id":160,"commit_ref":"93be693f7890cf553fb70293ca43dcef34361ead","branch":"codex/rva-r12-6","context":"deploy-preview","state":"error","published_at":null,"error_message":"Failed during stage 'building site': Build script returned non-zero exit code: 2"}
```

GitHub's exact-head combined status returned `netlify/revitalizedacademy/deploy-preview`, `failure`, with a target URL ending in `/deploys/6b0e7d6e8dbb5c8f46eb8ffa`. The provider record exposes no binding field for `RVA_R12_PREVIEW_PUBLISHABLE_KEY`. Publication is the prerequisite for the matching `/scheduling-build.json` fetch, so the receipt has no hosted readback. [Draft PR][pr]

S15-2's direct probe of `https://ferlxtisjxdvkjkgkqiy.supabase.co/` returned exit `56` on HOSTED PREVIEW connectivity.

```text
curl: (56) CONNECT tunnel failed, response 403
HTTP 000 CONNECT 403
```

The Managed Cloud Environment admin owns restoring and publishing the approved direct preview database route and recording a response from the origin. This is a separate hosted blocker. Hosted acceptance stands at **0/18 carried and 0/24 total**, with all 24 steps unrun.

## Live GitHub identities

Required surface is GitHub. `git ls-remote origin HEAD refs/heads/main refs/pull/160/head 'refs/heads/codex/rva-sn14-*'` returned the exact remote heads.

```text
1c685b61afc511e24e4e410a9ade2608c8790c0c	HEAD
289b39c714b7a940fdc125b4e0e222ad8b4c8f2b	refs/heads/codex/rva-sn14-1
86c6df8e69f61701e92cd1678bd1c4100f239955	refs/heads/codex/rva-sn14-2
b4e1a36a9909607da5d5d6d826251cc0dd7d4718	refs/heads/codex/rva-sn14-3
41754e5ce737f9d46e5cd2ea9f367bfdc7e81ad1	refs/heads/codex/rva-sn14-4
84386abf7977a81bd91ebc60408929e8f4afd7d7	refs/heads/codex/rva-sn14-5
031aa799505d0e1c1bccb728db9af9fa0a4b8ec2	refs/heads/codex/rva-sn14-6
1c685b61afc511e24e4e410a9ade2608c8790c0c	refs/heads/main
93be693f7890cf553fb70293ca43dcef34361ead	refs/pull/160/head
```

S14-6's committed consolidation quotes all five preceding refs and each agrees with the current remote. The published ref establishes its own sixth head. The bundle gives the first and sixth abbreviated heads, and both agree with the current remote. The standalone transcript is required to verify its verbatim six-head list. [Next14 closing][consolidation]

GitHub `get_pr_info` returned `state: open`, `draft: true`, `merged: false`, and `mergeable: true` for PR #160. GitHub's separate `fetch_pr` exposed base SHA `79debed92925b920f9052d9c522a796bbf929223`. The output below verifies the actual comparison against live `main`. Scheduling Release Engineering owns reconciling that metadata discrepancy if the connector's base field is needed. [Draft PR][pr] · [GitHub comparison][comparison]

The live description opens with this text and includes the `Scheduling Next Round 14 proof · MODE L` section before Next13. The section records the same candidate, carried counts, closing mode, origin mismatch, provider gaps, time-zone fix and release package. [Draft PR][pr]

> Integrates all six Round 12 scheduling handoffs and reconciles the production-line candidate with `main`. The PR remains a draft. The rollout keeps the established approval, preview proof, and production release steps.

```text
$ git ls-remote origin refs/pull/160/merge
18dcd66181b7578791d6327e08201fec1a2afe77	refs/pull/160/merge
$ git show -s --format='comparison=%H parents=%P tree=%T' 18dcd66181b7578791d6327e08201fec1a2afe77
comparison=18dcd66181b7578791d6327e08201fec1a2afe77 parents=1c685b61afc511e24e4e410a9ade2608c8790c0c 93be693f7890cf553fb70293ca43dcef34361ead tree=fb2fc22e7fbe12ed4470ef09f8993f87c0a0a84f
$ git merge-tree --write-tree 1c685b61afc511e24e4e410a9ade2608c8790c0c 93be693f7890cf553fb70293ca43dcef34361ead
fb2fc22e7fbe12ed4470ef09f8993f87c0a0a84f
```

GitHub `fetch_commit_workflow_runs` for candidate `93be693f7890cf553fb70293ca43dcef34361ead` returned the following fields, read during Next15. [Assessment run][assessment] · [Regression run][regression]

```json
{"id":46602393299,"name":"Assessment regression checks","status":"completed","conclusion":"success","run_number":150}
{"id":46602393204,"name":"Backend and public regression gate","status":"completed","conclusion":"success","run_number":618}
```

## Next14 source and record gap

The standalone Next14 task is the required primary surface for the finish text, each agent's own task reply, exact recorded timing, the complete David list and composer state. The direct read returned the following. [Next14 task][task]

```text
$ curl --silent --show-error --max-time 15 --output /tmp/rva-sn15-1-next14-task-response --write-out 'http=%{http_code} connect=%{http_connect} exit=%{exitcode}\n' https://chatgpt.com/codex/tasks/6b0eab79-d4e4-83e9-aec4-fe3bae84002c
http=403 connect=200 exit=0
Domain forbidden
```

The task submitter and DT hold the accessible primary record. They own releasing the exact finish and per-handoff text and verifying any unsent composer draft at the finish. Composer state is unverified. The committed GitHub handoff records and the current GitHub PR description independently establish the evidence quoted below. [Next14 closing][consolidation] · [Draft PR][pr]

## Next14 finish from the committed records

The opening verdict, the individual handoff summary and the check-count comparison are quoted from S14-6. [Next14 closing][consolidation]

> **MODE L: NOT PRODUCTION READY**

The gate still stands closed because the provider has no published preview at the live candidate head. Hosted scheduling acceptance remains **0/18 carried and 0/24 total**, with all 24 steps unrun. The local remainder records **18 CLOSED LOCAL, 2 HOSTED-ONLY and 4 DIAGNOSED-AND-OWNED**. The **Production switch-over on David's word** is packaged and unexecuted in every part.

### S14-1 through S14-6

| Handoff | Evidence and closing |
| --- | --- |
| S14-1 | Established six Next13 GitHub branch heads, quoted the committed handoff and PR text, and recorded the standalone task as an owned source gap. The direct task read returned `http=403 connect=200 exit=0` and `Domain forbidden`. [Establishment][establishment] |
| S14-2 | Recorded the closed gate, carried the 24-row remainder and fixed one-pass inputs, and independently tested website polling and sign-out clearing on the candidate. The new local test reported `pass 1`, `fail 0` and `skipped 0`. [Gate][gate] · [Remainder][local] · [One-pass package][onepass] |
| S14-3 | Preview applies and receipts `0`. The local cancellation, replacement, conflict and adjacent-slot check returned `5 pass / 0 fail / 0 skip`. Nine migration pairs match byte for byte. [Migration receipt][schema] |
| S14-4 | `mergeable: true` and both exact-head Actions runs `completed, success`. The Netlify check read `failure`. Re-established the PR #92 origin mismatch, published-state and key record gaps. [Merge-readiness evidence][checks] |
| S14-5 | Re-issued 13 D10 rows. The original time-zone copy fix is verified in the handoff lineage, with a fresh repeated-hour regression of `0 pass / 1 fail / 0 skip` on the exact candidate and `11/0/0` for the branch founder suite and `126/0/0` for the branch scheduling suite. [D10 evidence][policy] |

S14-6 recorded its own proof and readback in the source below. [Next14 PR proof readback][consolidation]

> The GitHub connector inserted Next14 immediately before the Next13 heading. An independent GitHub read matched the submitted description exactly. Removing the insertion recovered all 52,240 historical bytes. The readback preserved the title, base, head, draft and open status, and the existing comparison state. The PR proof record now completes the bundle's conflict-free, exact-head standing-check and posted-proof criteria. The separate Netlify check remains failed and production readiness remains blocked. The description links the initial published evidence at `88b857a53d39c3279782f62b6c65bbee5d3cb61c`. [Draft PR #160][pr]

### S14-2 opening gate and direct route

S14-2's exact opening mode, Netlify provider fields and route output are quoted from its gate record. [S14-2 gate][gate]

> MODE L, the gate still stands CLOSED and this round closes the non-hosted remainder because no published preview stands at the candidate head.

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

```text
curl: (56) CONNECT tunnel failed, response 403
HTTP 000
```

The probe exited 56. The Managed Cloud Environment admin owns restoration of direct access to the designated preview Supabase host.

### S14-6 standing local checks and check-count reconciliation

> Draft PR #160 head `93be693f7890cf553fb70293ca43dcef34361ead` is conflict-free against live `main` `1c685b61afc511e24e4e410a9ade2608c8790c0c`. Comparison `18dcd66181b7578791d6327e08201fec1a2afe77` has those parents and its tree matches the local `git merge-tree --write-tree` result. The unchanged exact head carries the Next12 executed local suites below in pass/fail/skip order. The two live exact-head Actions readbacks both returned `completed, success`. [Exact commands, outputs and run identities][checks] · [Regression run][regression] · [Assessment run][assessment]

| Candidate check | Local pass/fail/skip |
| --- | --- |
| Database | 282/0/0 |
| Focused frontend | 124/0/0 |
| Edge | 40/0/0 |
| Assessment | 20/0/0 |
| Rollback rehearsal | 14/0/0 |

The source of the executed counts is S12-4. The local totals are carried from that exact candidate run. The Actions status readbacks are separate results. [Next12 run and counts][next12-checks] · [Next14 check-count reconciliation][establishment]

### S14-2 local remainder, all 24 source rows

The table is transcribed from the committed handoff. The S14-2 close column is the Next15 starting state. [S14-2 remainder][local]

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

The same handoff reported **18 CLOSED LOCAL, 2 HOSTED-ONLY, 4 DIAGNOSED-AND-OWNED**. The new local website notification run captured a 30-second poll, one visible host read, no booker notice and a cleared sign-out timer. Steps 2, 10, 18 and 20 carry their named evidence owners. [S14-2 local execution][local]

### S14-2 one-pass package

The Next14 continuation is `docs/engineering/scheduling-next14/s14-2-one-pass-verification.md` at `86c6df8e69f61701e92cd1678bd1c4100f239955`. It pins candidate `93be693f7890cf553fb70293ca43dcef34361ead` and the designated gate origin `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app`. The fixed roles, approved inputs, order and step 10 migration dependency remain in the pinned artifact. [S14-2 one-pass continuation][onepass]

### S14-3 receipt, control and pinned SQL

> **Diagnosed-and-owned.** The route probe above returned CONNECT 403 and the receipt has zero preview applies and zero provider receipts. The Managed Cloud Environment admin owns restoring and publishing the approved direct HTTPS route and verifying an origin response. The authorized preview Supabase administrator then verifies the project binding, catalog and ledger, applies confirmed-unapplied versions in the prepared dependency order and captures the execution, ledger, cron and fixture receipts. The provider receipt form and the ordered full SQL and rollbacks are pinned in S14-3. [Receipt and prepared apply set][schema] · [Full unapplied SQL][sql]
>
> The new isolated PostgreSQL control used nine exact candidate forward migration overlays and returned `23P01 conflicting key value violates exclusion constraint "scheduling_host_no_overlap"`, `PASS non-conflicting adjacent booking accepted`, `1 active same-slot booking, 1 same-slot reservation, 0 rejected booking or reservation rows` and `summary: 5 pass / 0 fail / 0 skip`. The `18/18` SQL bodies and `4/4` pinned original blobs match byte for byte. The nine forwards and nine paired rollbacks remain prepared and unapplied. `0/18` package bodies refer to `public.appointments`. The R12-2 and R12-5 migration owners hold the approved index name, exact drop and replacement SQL, version/order, paired rollback or written reconciliation with the shipped exclusion. [Control commands and transcript][schema]

The stand-alone receipt quotes the offered apply set, nine paired forward and rollback files, provider receipt form, and LOCAL cancellation, replacement, overlap and adjacent-slot controls. The exact approved concurrent index's name, drop, replacement, version/order and rollback or an endorsed reconciliation remain a separate record gap owned by the R12-2 and R12-5 migration owners. Preview applies and provider receipts start at zero. [S14-3 migration receipt][schema] · [Exact SQL package][sql]

### S14-4 preview publication, origin and key

> Publication is the prerequisite for a `/scheduling-build.json` fetch. The matching marker has no hosted readback. The live record exposes no field for `RVA_R12_PREVIEW_PUBLISHABLE_KEY`. The by-name team lookup returned `No env var found matching key`. The Next14 site listing returned `isError: true`, so the site binding remains unverified. The Codex runtime name was marked `ready`. The project maintainer owns the provider transcript gap for this build and the historical `dfc7290` deploy, whose provider also returned `state: error` and `published_at: null`. [Publication and key evidence][checks]

> The designated immutable host `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app` returned provider metadata `"review_id":92`, `"commit_ref":"af1070f8b969960141b0183fce98e1b403f8b9b2"`, `"state":"ready"` and `"published_at":null`. S13-4's closing remains in force: “Scheduling Release Engineering owns reconciling and recording the approved immutable origin and matching marker once the actual PR #160 candidate publishes.” The exact-head PR #160 deployment is a separate record. [Origin mismatch][checks]

The live evidence in Next15 above re-established the unpublished exact-head deploy. The provider's historical designated-origin record still associates it with review 92 at `af1070f8b969960141b0183fce98e1b403f8b9b2`. Scheduling Release Engineering owns the approved PR #160 immutable origin and its matching receipt. The Netlify project maintainer owns the exact failed build command and first exception in the provider transcripts for the current deploy and the earlier `dfc7290` attempt. [S14-4 publication and origin][checks]

### S14-5 D10 policy and copy defect

These are the 13 source rows as S14-5 published them. [S14-5 policy][policy]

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

The published S14-5 branch is `codex/rva-sn14-5` at `84386abf7977a81bd91ebc60408929e8f4afd7d7`. Its lineage contains fix `3ec357d48edcb0f90d5074f399c8816af6a7a2c9`. The candidate branch excludes that commit. S14-5's repeated-hour test reported 0/1/0 on the exact candidate and 11/0/0 for the full founder suite and 126/0/0 for the full scheduling suite on its handoff branch. [S14-5 differential][policy] · [Original fix][copyfix]

### S14-6 release package and David list

The release package is `docs/engineering/scheduling-next14/release-package.md` at `031aa799505d0e1c1bccb728db9af9fa0a4b8ec2`. Its SQL payload is pinned at `7c453ad845e21e6d75074579ae67104240e9c339`. [S14-6 release package][release] · [SQL payload][sql]

> | Production SQL | Nine forwards and nine paired rollbacks, ordered for forward apply and reverse rollback. The candidate comparison verified `18/18` SQL bodies and `4/4` pinned original blobs byte for byte. Exact concurrent `public.appointments` index and rollback source remains a separate R12-2/R12-5 owner gap. The standing package is **unapplied**. [Full prepared SQL][sql] · [Byte comparison and index discrepancy][schema] |

> The Netlify production provider returned `id:6b08f18e7db6bef5873e5d1e`, `state:ready`, `locked:true`, `context:production`, `branch:main` and `published_at:2026-11-27T03:02:06.229Z` (November 26, 2026 at 21:02 CST). The release package specifies the exact preconditions and the order from David's authorization to production verification. The switch-over is unexecuted in every part. [Release package](release-package.md#production-switch-over-on-davids-word) · [Production baseline][production]

The committed Next14 close names this existing David action. The full standalone task list awaits its primary record. [S14-6 David list][consolidation]

Existing action-board item 11, carried for the record.

> 1. Open the revitalizedacademy project in Netlify.
> 2. Under Builds > Deploy Previews, add the variable named exactly RVA_R12_PREVIEW_PUBLISHABLE_KEY, with the same preview publishable key value David entered in the Codex environment.
> 3. Rebuild the PR #160 deploy preview.
> 4. The published deploy receipt, with a matching /scheduling-build.json at the candidate head, is the evidence the gate has lifted.

## Next15 working base and owned records

| Item | Working state and owner |
| --- | --- |
| Candidate and origin | Draft PR #160 at `93be693f7890cf553fb70293ca43dcef34361ead` against live `main` `1c685b61afc511e24e4e410a9ade2608c8790c0c`. The designated gate origin is `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app`. Scheduling Release Engineering owns the approved origin and matching marker for PR #160 because its current provider record identifies PR #92. |
| Preview publication and build transcript | David owns existing action board item 11 above. The Netlify project maintainer owns the missing exact command and first exception from the two build transcripts. |
| Direct preview database route and provider receipt | The Managed Cloud Environment admin owns restoring the approved direct route. The preview Supabase administrator then owns reading the catalog and ledger, applying confirmed-unapplied preview versions and producing the preview apply, ledger, cron and control receipts. |
| Pinned SQL and separate appointments index | The release package starts with nine unapplied forward files and nine paired rollbacks, with 18/18 exact candidate and 4/4 original byte matches. R12-2/R12-5 migration owners hold the separate exact index and rollback source or endorsed reconciliation. |
| Fixture and roster population | The designated preview fixture administrator owns managed founder and Health Advocate Auth/role mappings, E's empty availability baseline and recipient isolation receipts in the approved private fixture store. Preview Scheduling and authorized staff access administration own the approved closer roster and booker relationships. |
| Request delivery and expiry | The native app and push maintainer owns the authenticated registrar, sender and a synthetic device delivery receipt matched to the website notice. The preview database administrator owns managed 45-minute job registration and firing evidence, and the preview acceptance operator records the booker return. |
| Historical scheduling horizon wording | The task submitter and DT hold the exact original statement about the interim next-ten-scheduling-days window replacing the prior 90 days. [S14-5 policy][policy] |
| Local proof and policy | The 24 and 13 rows above are the source states. The copy change is fixed on the S14-5 lineage. Scheduling Release Engineering owns approved integration into a publishing candidate and exact-head local and hosted re-verification. |
| Standalone Next14 record | The task submitter and DT hold and own the exact user-facing finish, the six task handoff texts, full David list, recorded timing and composer state. The direct task response was `403` and `Domain forbidden`. |
| Production switch-over | The standing baseline is locked deploy `6b08f18e7db6bef5873e5d1e` and the prepared production SQL is unapplied. David owns the separate switch-over authorization after the release package's preconditions close. |

[establishment]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/289b39c714b7a940fdc125b4e0e222ad8b4c8f2b/docs/engineering/scheduling-next14/s14-1-establishment.md
[gate]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/86c6df8e69f61701e92cd1678bd1c4100f239955/docs/engineering/scheduling-next14/s14-2-gate.md
[local]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/86c6df8e69f61701e92cd1678bd1c4100f239955/docs/engineering/scheduling-next14/s14-2-local-remainder.md
[onepass]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/86c6df8e69f61701e92cd1678bd1c4100f239955/docs/engineering/scheduling-next14/s14-2-one-pass-verification.md
[schema]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/b4e1a36a9909607da5d5d6d826251cc0dd7d4718/docs/engineering/scheduling-next14/s14-3-preview-migration-receipt.md
[checks]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/41754e5ce737f9d46e5cd2ea9f367bfdc7e81ad1/docs/engineering/scheduling-next14/s14-4-merge-readiness.md
[policy]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/84386abf7977a81bd91ebc60408929e8f4afd7d7/docs/engineering/scheduling-next14/s14-5-d10-booking-policy.md
[consolidation]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/031aa799505d0e1c1bccb728db9af9fa0a4b8ec2/docs/engineering/scheduling-next14/s14-6-consolidation.md
[release]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/031aa799505d0e1c1bccb728db9af9fa0a4b8ec2/docs/engineering/scheduling-next14/release-package.md
[task]: https://chatgpt.com/codex/tasks/6b0eab79-d4e4-83e9-aec4-fe3bae84002c
[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[comparison]: https://github.com/eaglevisiondigital/revitalizedacademy/commit/18dcd66181b7578791d6327e08201fec1a2afe77
[copyfix]: https://github.com/eaglevisiondigital/revitalizedacademy/commit/3ec357d48edcb0f90d5074f399c8816af6a7a2c9
[deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa
[origin]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0c1f0ebd18819b88c1e767
[production]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e
[sql]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md
[next12-checks]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/b81c280fa64e6932738a8cada5670229aff64a6f/docs/engineering/scheduling-next12/s12-4-merge-readiness.md
[regression]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46602393204
[assessment]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46602393299
