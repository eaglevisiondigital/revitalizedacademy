# S16-1 Scheduling Next16 establishment

**MODE L · NOT PRODUCTION READY**

The gate still stands closed at the start of Next16 because PR #160 has no published Deploy Preview at its live candidate head.

## Next16 opening evidence

| Required evidence surface | Observed surface |
| --- | --- |
| Netlify provider for publication and conditional HOSTED PREVIEW for the matching build receipt | S16-2 read the provider at the GitHub candidate head. Exact-head publication was absent. |
| HOSTED PREVIEW direct route to preview Supabase | S16-2 reached the CONNECT gate on the designated hostname. |
| GitHub for live refs, PR metadata, Actions and prior committed records | GitHub ref advertisement, PR metadata, Actions and pinned Git objects. |
| Standalone Codex task page for the verbatim task transcript and composer state | Direct task request received HTTP 403 and `Domain forbidden`. |

S16-2 committed the round-opening check first. The following provider fields and probe come from its GitHub-verified gate record. [S16-2 gate](https://github.com/eaglevisiondigital/revitalizedacademy/blob/6667c6ea516cb7df0d7855b636ec05a8f25682c2/docs/engineering/scheduling-next16/s16-2-gate.md)

Netlify Get Deploy returned these fields on deploy `6b0e7d6e8dbb5c8f46eb8ffa`:

```json
{"id":"6b0e7d6e8dbb5c8f46eb8ffa","state":"error","error_message":"Failed during stage 'building site': Build script returned non-zero exit code: 2","commit_ref":"93be693f7890cf553fb70293ca43dcef34361ead","review_id":160,"branch":"codex/rva-r12-6","published_at":null,"context":"deploy-preview"}
```

Netlify Open Deployments returned the same candidate-branch deploy as the newest site deploy, with `"state":"error"`, `"deployUrl":null` and `"hasActiveDeploys":false`. The deploy receipt exposes no binding state for `RVA_R12_PREVIEW_PUBLISHABLE_KEY`. Publication is the prerequisite for requesting the matching `/scheduling-build.json` from `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app`. That prerequisite was unmet and the receipt check did not run.

`curl -sS -o /dev/null -w 'HTTP %{http_code} CONNECT %{http_connect}\n' --connect-timeout 10 --max-time 15 https://ferlxtisjxdvkjkgkqiy.supabase.co` returned:

```text
curl: (56) CONNECT tunnel failed, response 403
HTTP 000 CONNECT 403
curl exit 56
```

The Managed Cloud Environment admin owns restoring the direct preview Supabase route and verifying an origin response. Hosted scheduling proof starts at **0/18 carried and 0/24 total**, all 24 unrun. [S16-2 gate][fresh-gate]

## Live GitHub candidate, comparison and handoff refs

`git ls-remote origin refs/heads/main refs/pull/160/head refs/pull/160/merge 'refs/heads/codex/rva-sn15-*'` returned the following.

```text
e9becf7b0c58a7cf9cb990fe5c9e485c835bcabe	refs/heads/codex/rva-sn15-1
fb45f291ae96f58350cb93b901eeb502615db7cf	refs/heads/codex/rva-sn15-2
7cbb07646a4823ca7d9807bc9764272b75752a60	refs/heads/codex/rva-sn15-3
28952da7c0bcec3f3e222aeddb64f4c30bcc305a	refs/heads/codex/rva-sn15-4
56c1990df321d0f1e1750ee55fdbfcd44e2601c0	refs/heads/codex/rva-sn15-5
c21743a754dae4a5a5cc4f2b731138622d4c6189	refs/heads/codex/rva-sn15-6
1c685b61afc511e24e4e410a9ade2608c8790c0c	refs/heads/main
93be693f7890cf553fb70293ca43dcef34361ead	refs/pull/160/head
18dcd66181b7578791d6327e08201fec1a2afe77	refs/pull/160/merge
```

The first five refs match S15-6’s table. S15-6 identifies its own row as `This document's branch`. Its final GitHub head is `c21743a754dae4a5a5cc4f2b731138622d4c6189`. The live PR description links the initial S15-6 evidence commit `b187af0f52a9eb99840c663954ff99d16b51fed4`. `git merge-base --is-ancestor b187af0f52a9eb99840c663954ff99d16b51fed4 c21743a754dae4a5a5cc4f2b731138622d4c6189` exited `0`. [S15-6 consolidation][consolidation] · [Draft PR][pr]

GitHub `get_pr_info` returned the verified description and these PR fields. The description contains 60,277 UTF-8 bytes. Its Next15 section is quoted below. [Draft PR][pr]

```json
{"number":160,"title":"R12-6 Scheduling release candidate and acceptance record","state":"open","merged":false,"mergeable":true,"draft":true,"base":"main","base_sha":"79debed92925b920f9052d9c522a796bbf929223","head":"codex/rva-r12-6","head_sha":"93be693f7890cf553fb70293ca43dcef34361ead","merge_commit_sha":"18dcd66181b7578791d6327e08201fec1a2afe77","updated_at":"2026-12-01T11:56:08Z"}
```

GitHub `fetch_commit_workflow_runs` at `93be693f7890cf553fb70293ca43dcef34361ead` returned these exact result fields. [Backend and public regression run][regression] · [Assessment run][assessment]

```json
{"workflow_runs":[{"id":46602393299,"name":"Assessment regression checks","status":"completed","conclusion":"success"},{"id":46602393204,"name":"Backend and public regression gate","status":"completed","conclusion":"success"}]}
```

### Live draft description, Next15 section

> ### Scheduling Next Round 15 proof · MODE L
>
> **MODE L: NOT PRODUCTION READY**
>
> Hosted scheduling acceptance stands at **0/18 carried and 0/24 total**. All 24 hosted steps were unrun. The local remainder records **18 CLOSED LOCAL, 2 HOSTED-ONLY and 4 DIAGNOSED-AND-OWNED**. The one-pass package carries the ordered proof, fixture inputs and preview migration dependency. [Gate, 24-row remainder and one-pass package](https://github.com/eaglevisiondigital/revitalizedacademy/tree/fb45f291ae96f58350cb93b901eeb502615db7cf/docs/engineering/scheduling-next15)
>
> Netlify exact-head deploy `6b0e7d6e8dbb5c8f46eb8ffa` returned `review_id: 160`, `state: error`, `published_at: null` and `Failed during stage 'building site': Build script returned non-zero exit code: 2`. The provider receipt exposes no key-binding state. The matching `/scheduling-build.json` remains gated on publication. The designated preview origin's provider metadata identifies PR #92. Scheduling Release Engineering owns reconciling and recording the approved exact-head origin and build marker. [Netlify deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa) · [Origin and binding evidence](https://github.com/eaglevisiondigital/revitalizedacademy/blob/28952da7c0bcec3f3e222aeddb64f4c30bcc305a/docs/engineering/scheduling-next15/s15-4-merge-readiness.md)
>
> The direct preview Supabase probe exited `56` with `curl: (56) CONNECT tunnel failed, response 403` and `HTTP 000 CONNECT 403`. The Managed Cloud Environment admin owns restoring direct access and verifying an origin response. Preview applies and provider receipts stand at zero. The exact-candidate local control returned `23P01` for a second same-host booking and admitted the same time for another host, with `5 pass / 0 fail / 0 skip`. The nine forward/rollback pairs remain unapplied. [Migration receipt and controls](https://github.com/eaglevisiondigital/revitalizedacademy/blob/7cbb07646a4823ca7d9807bc9764272b75752a60/docs/engineering/scheduling-next15/s15-3-preview-migration-receipt.md)
>
> Draft candidate `93be693f7890cf553fb70293ca43dcef34361ead` is conflict-free against live `main` at `1c685b61afc511e24e4e410a9ade2608c8790c0c`. GitHub comparison `18dcd66181b7578791d6327e08201fec1a2afe77` has both revisions as parents. Fresh local pass/fail/skip counts are **282/0/0 database, 124/0/0 scheduling frontend, 40/0/0 Edge, 20/0/0 assessment and 14/0/0 rollback**. Both exact-head Actions returned `completed, success`. Netlify publication status is `failure`. [Exact-head commands and results](https://github.com/eaglevisiondigital/revitalizedacademy/blob/28952da7c0bcec3f3e222aeddb64f4c30bcc305a/docs/engineering/scheduling-next15/s15-4-merge-readiness.md)
>
> The D10 configuration carries a 45-minute auto-decline, with local job evidence pending at 44:59 and declined at 45:00. The new mixed-zone copy regression failed on the exact PR head. The fix passed 12 focused and 127 frontend tests on `codex/rva-sn15-5`, each with zero failures and skips. Scheduling Release Engineering owns integrating the fix in an approved candidate and verifying that head. Hosted delivery receipts and the approved closer roster retain their named owners. [D10 policy and copy fix](https://github.com/eaglevisiondigital/revitalizedacademy/blob/56c1990df321d0f1e1750ee55fdbfcd44e2601c0/docs/engineering/scheduling-next15/s15-5-d10-booking-policy.md)
>
> David's existing action-board item 11 carries the Deploy Previews binding for `RVA_R12_PREVIEW_PUBLISHABLE_KEY` and the PR #160 preview rebuild. The closing evidence is the published deploy receipt with a matching `/scheduling-build.json` at the candidate head. The production switch-over remains packaged and unexecuted. [Consolidation](https://github.com/eaglevisiondigital/revitalizedacademy/blob/b187af0f52a9eb99840c663954ff99d16b51fed4/docs/engineering/scheduling-next15/s15-6-consolidation.md) · [Release package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/b187af0f52a9eb99840c663954ff99d16b51fed4/docs/engineering/scheduling-next15/release-package.md)

## Next15 standalone task record gap

The standalone task is the source for its exact user-facing finish, six individual replies, recorded duration, complete David list and any unsent composer at finish. The approved direct read returned the following. [Next15 Codex task][task]

```text
$ response=$(mktemp /workspace/work/sn16-1-task.XXXXXX)
$ curl --silent --show-error --max-time 12 --output "$response" --write-out 'HTTP %{http_code} CONNECT %{http_connect}\n' https://chatgpt.com/codex/tasks/6b0eb293-7bf0-83ea-b1de-0969314a101f
HTTP 403 CONNECT 200
curl exit 0
Domain forbidden
```

The task submitter and DT own supplying the exact standalone transcript and verifying the composer at finish. Composer state is unverified. An unsent draft carries no David authorization or gate evidence. The committed finish and individual GitHub handoff evidence are independently available below. [Next15 Codex task][task] · [S15-6 final record][consolidation]

## Next15 committed finish and handoff closings

The opening conclusion and first five handoff heads are quoted from final S15-6. [S15-6 consolidation][consolidation]

> **MODE L: NOT PRODUCTION READY**
>
> Hosted scheduling acceptance stands at **0/18 carried and 0/24 total**. All 24 steps were unrun because the exact candidate preview is unpublished. The local remainder records **18 CLOSED LOCAL, 2 HOSTED-ONLY and 4 DIAGNOSED-AND-OWNED**. The production switch-over on David's word is packaged and unexecuted. [Gate evidence][gate] · [Remainder and execution evidence][local] · [One-pass verification][onepass] · [Release package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c21743a754dae4a5a5cc4f2b731138622d4c6189/docs/engineering/scheduling-next15/release-package.md)

> | Handoff branch | GitHub head | Evidence and closing |
> | --- | --- | --- |
> | `codex/rva-sn15-1` | `e9becf7b0c58a7cf9cb990fe5c9e485c835bcabe` | Located six Next14 GitHub heads and reproduced the committed proof and policy tables. The standalone task request returned HTTP `403`, `Domain forbidden`. The task submitter and DT own the exact task replies, timing, complete David list and composer state. [Establishment][establishment] |
> | `codex/rva-sn15-2` | `fb45f291ae96f58350cb93b901eeb502615db7cf` | Recorded the closed gate first. The new LOCAL website notice regression returned `pass 1`, `fail 0`, `skipped 0`, with superseded responses ignored in the host session and after a session change. [Gate][gate] · [24 proof rows][local] · [One-pass continuation][onepass] |
> | `codex/rva-sn15-3` | `7cbb07646a4823ca7d9807bc9764272b75752a60` | Preview applies and provider receipts remain at zero. Exact-candidate LOCAL PostgreSQL rehearsal returned `5 pass / 0 fail / 0 skip`. A distinct booker on the same host and time received `23P01`, and the identical time succeeded for a different host. [Migration receipt][schema] |
> | `codex/rva-sn15-4` | `28952da7c0bcec3f3e222aeddb64f4c30bcc305a` | GitHub reported `mergeable:true` and both exact-head Actions runs returned `completed, success`. The five newly executed local suites passed with zero failures and skips. The separate Netlify status returned `failure`. [Merge-readiness evidence][checks] |
> | `codex/rva-sn15-5` | `56c1990df321d0f1e1750ee55fdbfcd44e2601c0` | Reissued all 13 D10 rows and reproduced a mixed-zone copy defect on PR #160. The isolated fix passed `12/0/0` focused and `127/0/0` scheduling tests. Scheduling Release Engineering owns approved candidate integration and exact-head verification. [D10 policy and repair][policy] |
> | `codex/rva-sn15-6` | This document's branch | Reissued the release package and recorded the independently verified draft PR proof. [Release package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c21743a754dae4a5a5cc4f2b731138622d4c6189/docs/engineering/scheduling-next15/release-package.md) |

### Next15 opening gate and direct database route

S15-2’s mode sentence, site-scoped provider fields and route result follow verbatim. [S15-2 gate][gate]

> MODE L, the gate still stands CLOSED and this round closes the non-hosted remainder (no published preview at the candidate head).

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
  "context": "deploy-preview",
  "summary": {"status":"unavailable","messages":[]}
}
```

```text
curl: (56) CONNECT tunnel failed, response 403
HTTP 000 CONNECT 403
```

### Next15 exact-head local counts and reconciliation

S15-6 consolidated fresh Next15 local execution. S15-4 supplies the command and exact output for each suite. The equal Next12 counts carried by Next14 are independent predecessor execution on the same SHA. The remote Actions results have their own run IDs and outcome. The committed count discrepancy is resolved by that provenance. The standalone task’s own phrasing is covered by the task-record gap above. [S15-6 counts][consolidation] · [S15-4 command evidence][checks]

> | Suite | Executed command | Quoted output |
> | --- | --- | --- |
> | Database | `RVA_TEST_PGHOST=127.0.0.1 RVA_TEST_PGPORT=25441 TZ=America/Chicago npm run test:backend` | `ℹ tests 282`, `ℹ pass 282`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 148868.47434`, `Restored live baseline + forward migrations into an empty local database.` |
> | Focused frontend | `TZ=America/Chicago npm run test:scheduling` | `ℹ tests 124`, `ℹ pass 124`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 211726.163595` |
> | Edge | `npx --yes --package=deno@2.9.6 deno test --allow-env --frozen --config supabase/functions/deno.json tests/edge/` | `running 16 tests from ./tests/edge/production_client_lifecycle_test.ts`, `running 24 tests from ./tests/edge/vitality_resume_test.ts`, `ok \| 40 passed \| 0 failed (202ms)`. Ignored cases `0`. |
> | Assessment | `node --test tests/assessment-person.cjs` | `ℹ tests 20`, `ℹ pass 20`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 222794.646689` |
> | Rollback | `RVA_TEST_PGHOST=127.0.0.1 RVA_TEST_PGPORT=25442 RVA_TEST_FILE=round12-scheduling-rules.test.cjs RVA_TEST_SCHEDULING_ROLLBACK=1 TZ=America/Chicago npm run test:backend` | `ℹ tests 14`, `ℹ pass 14`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 36549.258952`, `✔ rollback in a populated local database archives Round 12 records and restores legacy configuration (119.952199ms)` |

> | Suite | Pass / fail / skip |
> | --- | --- |
> | Database | 282 / 0 / 0 |
> | Focused frontend | 124 / 0 / 0 |
> | Edge | 40 / 0 / 0 |
> | Assessment | 20 / 0 / 0 |
> | Rollback | 14 / 0 / 0 |

### Next15 local prerequisite table, all 24 source rows

The S15-2 close is the Next16 starting state. Each hosted proof item remains subject to the publication gate. The following table carries the quoted classifications and local evidence. [S15-2 remainder][local]

> | Step | Proof item | S14-2 close | S15-2 close | Local evidence and owner of any gap |
> | --- | --- | --- | --- | --- |
> | 1 | Anonymous landing | HOSTED-ONLY | HOSTED-ONLY | The standing package fixes `/` and the supported sign-in entry. Capture the exact approved HTTPS status and anonymous screen when published. |
> | 2 | Founder sign-in | DIAGNOSED-AND-OWNED | DIAGNOSED-AND-OWNED | LOCAL Run A rendered founder setup. The managed `/portal/` route for J is named, with `JUSTYN_FIXTURE_UID` and `LOGIN_JUSTYN`. The designated preview fixture administrator owns the missing preview Auth and founder-role enrollment receipt in the approved private fixture store. |
> | 3 | Fully configured purpose | CLOSED LOCAL | CLOSED LOCAL | Run A saved the inactive 30-minute `Synthetic scheduling acceptance` purpose with two eligible founders, `"bookable_by":["advocate"]`, three participant roles, room/link, required prep, a 60-minute reminder and a 1,440-minute advocate follow-up. |
> | 4 | Weekly and dated opening controls | CLOSED LOCAL | CLOSED LOCAL | Run A persisted weekly Chicago/cap 2/buffers 30 and 15/notice 60/horizon 14, and dated Los Angeles/cap 3/buffers 45 and 0/notice 120/horizon 16 through the founder form and RPC. |
> | 5 | Separate founder window | CLOSED LOCAL | CLOSED LOCAL | Run A reported `Elle started with empty availability and saved a limited extra window.` It also recorded both founders' genuine draft slot availability. |
> | 6 | Capability with no windows | CLOSED LOCAL | CLOSED LOCAL | Run A reported `Bookable founder with no windows: {"data":[],"error":null}`. The preview fixture administrator owns the matching E empty-baseline receipt. |
> | 7 | Advocate preview before activation | CLOSED LOCAL | CLOSED LOCAL | Run A reported `556 slots and wrote zero purposes`; the Health Advocate catalog omitted the inactive purpose and included it following activation. |
> | 8 | Instant three-way call | CLOSED LOCAL | CLOSED LOCAL | Run A's normal instant booking returned `"status":"scheduled"`. Run E exercised the ordinary Three-way call submission. |
> | 9 | Team Calendar entry | CLOSED LOCAL | CLOSED LOCAL | Run A returned the same scheduled item for host and booker calendars. Run C rendered the booked fixture on the calendar. |
> | 10 | Duplicate-slot protection | DIAGNOSED-AND-OWNED | DIAGNOSED-AND-OWNED | Run A returned `{"code":"23P01","message":"SLOT_TAKEN"}` and `"survivors":1`. [S12-3](https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-preview-migration-receipt.md) captured local `SQLSTATE 23P01, constraint scheduling_host_no_overlap` with one booking, one reservation, both proposed IDs absent and positive controls. The [S13-3 receipt](https://github.com/eaglevisiondigital/revitalizedacademy/tree/codex/rva-sn13-3/docs/engineering/scheduling-next13) adds an exact-head, two-transaction LOCAL check over all nine forward migrations. It reported `Lock\|transactionid\|winner_blocks_loser=true`, then `ERROR:  23P01: conflicting key value violates exclusion constraint "scheduling_host_no_overlap"` and controls `1\|1\|0\|0\|1\|1`, with 5 pass / 0 fail / 0 skip. These are one winning booking/reservation pair, zero loser rows and an accepted same-host nonconflicting boundary booking/reservation pair. Managed Cloud Environment administration owns restoring the direct route and the preview Supabase administrator then owns provider apply and readback. The R12-2/R12-5 migration owners hold any separately approved concurrent-index DDL record. S14-3 adds an isolated cancellation/replacement control over the exact migration overlays and quotes `23P01` with one active same-slot booking, one reservation and no rejected rows. The hosted receipt remains open. [S14-3 evidence](https://github.com/eaglevisiondigital/revitalizedacademy/blob/b4e1a36a9909607da5d5d6d826251cc0dd7d4718/docs/engineering/scheduling-next14/s14-3-preview-migration-receipt.md) S15-3's new exact-candidate isolated PostgreSQL check retained the exclusion with a different booker attempting the same host and time, and admitted an independent host at the identical time. The S15-3 result was 5 pass / 0 fail / 0 skip. Provider apply/readback remains open. [S15-3 receipt][migration] |
> | 11 | Booking follow-up in My Work | CLOSED LOCAL | CLOSED LOCAL | Run A returned booking-linked, booker-assigned `Record fixture next steps`; Run C rendered `1 Booking follow-up`. |
> | 12 | Appointment board placement | CLOSED LOCAL | CLOSED LOCAL | Run C rendered `scheduled (1), one appointment-1 card` in each authorized local view. |
> | 13 | Meet and Greet, Consultation and B control | CLOSED LOCAL | CLOSED LOCAL | Run A created B's own scheduled calendar record. Run B and the Next12 meeting-type test verified the 15-minute Meet and Greet and 30-/45-minute consultations. |
> | 14 | Preserve and name existing booking during an edit | CLOSED LOCAL | CLOSED LOCAL | Run A reported `The warning named Jordan SQL Fixture. Confirmation saved the availability change while preserving the booked time and status.` |
> | 15 | Audit entry | CLOSED LOCAL | CLOSED LOCAL | Run A returned J's actual audit row for the edited window with `"operation":"UPDATE","previous_start":"09:00:00","updated_start":"10:00:00"`. |
> | 16 | Permission scoping | CLOSED LOCAL | CLOSED LOCAL | Both synthetic actors' normal local calendar views returned their own different record IDs. Run A reported `The database denied advocate configuration access with 42501 and the UI stayed hidden.` |
> | 17 | Assigned task and combined My Work | CLOSED LOCAL | CLOSED LOCAL | Run C rendered `1 Project task (Review project plan), 1 Booking follow-up (Prepare three-way call)`; Run D records assignee and task-source scoping. |
> | 18 | Meeting types and approved closer roster | DIAGNOSED-AND-OWNED | DIAGNOSED-AND-OWNED | The Next12 clean database run verified distinct configured 30-/60-minute coaching, Meet and Greet 15, Consultation 30/45, and 50-minute private bookings, `pass 16 / fail 0 / skip 0`. Preview Scheduling and authorized staff access administration own the approved private roster, active fixture links and booker-relationship receipt. The additional roster is fixed to approved synthetic senior Health Advocate, coach, manager and executive fixtures, with the earliest eligible instant slot and label then fixture ID as tie-breakers. |
> | 19 | Outside-opening request | CLOSED LOCAL | CLOSED LOCAL | Run B reported `"mode":"request","before":{"status":"requested","calendar":0,"todos":0}`. Run E rendered the separate request confirmation. |
> | 20 | Both host notification channels | DIAGNOSED-AND-OWNED | DIAGNOSED-AND-OWNED | Run B produced an unread website notice and queued `native` push job for the same host, with another actor seeing no matching record. S14-2 exercised the open-tab timed poll and role transitions. S15-2's new LOCAL browser fixture exercises responses completing out of order and across a session change. The native app and push maintainer owns the authenticated preview registrar, approved sender integration and actual matching synthetic device receipt. Hosted website notification and native delivery remain open. [Local Step 20 evidence](https://github.com/eaglevisiondigital/revitalizedacademy/blob/fb45f291ae96f58350cb93b901eeb502615db7cf/docs/engineering/scheduling-next15/s15-2-local-remainder.md#step-20-local-website-notification-order-and-recipient-isolation) |
> | 21 | Approval, calendar and follow-up | CLOSED LOCAL | CLOSED LOCAL | Run B reported `"after":{"status":"scheduled","calendar":1,"todos":1},"approvalReplay":"same single calendar entry and follow-up"`. |
> | 22 | Equal-length prep boundary | CLOSED LOCAL | CLOSED LOCAL | Run F rejected the inside start with `SLOT_TAKEN` and admitted the true 30- and 60-minute edges. The exact outcomes were 10:15 rejected and 10:30 admitted for the 30-minute case, 13:45 rejected and 14:00 admitted for the 60-minute case. |
> | 23 | Timed D10-A expiry and return path | CLOSED LOCAL | CLOSED LOCAL | Run F reported `private.scheduling_booking_policy.request_auto_decline_minutes = 45` and `private.scheduling_expire_requests(): 2026-12-01T12:44:59.000Z -> 0 (requested), 2026-12-01T12:45:00.000Z -> 1 (auto_declined), repeat -> 0`. The mechanism's booker notice read `Pick an available time in the host's open blocks.`; the filtered application path produced instant choices and released the former request slot. [S12-5's separate timing fixture](https://github.com/eaglevisiondigital/revitalizedacademy/tree/codex/rva-sn12-5/docs/engineering/scheduling-next12) also preserved an already-approved appointment. |
> | 24 | Sign-out | HOSTED-ONLY | HOSTED-ONLY | The standing package fixes normal sign-out in all managed fixture contexts and reload of protected routes. Run E's unchanged browser check was a local re-observation. |

S15-2’s new LOCAL Step 20 browser test ran `NODE_PATH=/workspace/revitalizedacademy/node_modules node --test docs/engineering/scheduling-next15/s15-2-local/website-notice-order.cjs` and returned `ℹ tests 1`, `ℹ pass 1`, `ℹ fail 0` and `ℹ skipped 0`. The synthetic recipient remained isolated when reads finished out of order. [Original command and transcript][local]

### Next15 one-pass package and remaining hosted inputs

S15-2 issued `docs/engineering/scheduling-next15/s15-2-one-pass-verification.md` at `fb45f291ae96f58350cb93b901eeb502615db7cf` as the continuation of the standing S11-2 package. The source states the following. [S15-2 continuation][onepass]

> **MODE L.** Carry the [standing S11-2 one-pass package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c0622a645d2a51bd04ff4b03dbda03ea82787637/docs/engineering/scheduling-next11/s11-2-one-pass-verification.md) through the [S13-2 continuation](https://github.com/eaglevisiondigital/revitalizedacademy/blob/1eb21a949300ff679a3aaf8b15ae5422a61e9832/docs/engineering/scheduling-next13/s13-2-one-pass-verification.md). This continuation links the current gate evidence and S15-3 dependency for the first eligible hosted run. It preserves the exact candidate, bundle-designated hostname, fixture inputs and 24 ordered action and evidence rows. [Next14 continuation](https://github.com/eaglevisiondigital/revitalizedacademy/blob/86c6df8e69f61701e92cd1678bd1c4100f239955/docs/engineering/scheduling-next14/s14-2-one-pass-verification.md)
>
> ## Start conditions
>
> 1. Re-read draft PR #160, its latest Netlify review deploy and this run's approved immutable origin at start. The exact current candidate is `93be693f7890cf553fb70293ca43dcef34361ead`. The bundle-designated gate host is `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app`. Require the provider's published deploy for review `160`, context `deploy-preview` and exact commit, then a direct HTTP 200 at `/scheduling-build.json` on the approved origin with matching full `head` and `projectRef: ferlxtisjxdvkjkgkqiy`. Record the SHA, hostname, deploy ID, publication time, and reason for any change. The [Netlify gate receipt](https://github.com/eaglevisiondigital/revitalizedacademy/blob/fb45f291ae96f58350cb93b901eeb502615db7cf/docs/engineering/scheduling-next15/s15-2-gate.md) has `"state":"error"` and `"published_at":null` for deploy `6b0e7d6e8dbb5c8f46eb8ffa`. Record `FAIL — not run (exact-candidate Deploy Preview publication; David / Netlify project administrator)` for an unstarted hosted row blocked by that prerequisite. The gate record quotes existing David action board item 11.
> 2. For the known origin mismatch, the [S14-4 provider record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/41754e5ce737f9d46e5cd2ea9f367bfdc7e81ad1/docs/engineering/scheduling-next14/s14-4-merge-readiness.md#preview-origin-mismatch) identifies the bundle-designated hostname's deploy as review `92`, commit `af1070f8b969960141b0183fce98e1b403f8b9b2`. “Scheduling Release Engineering owns reconciling and recording the approved immutable origin and matching marker once the actual PR #160 candidate publishes.” Stop on a mismatch and quote the provider and marker evidence through the approved path. Keep the bundle's direct-route restriction.
> 3. Require direct preview Supabase connectivity to `ferlxtisjxdvkjkgkqiy.supabase.co`. The Next15 direct route probe exited 56 with `curl: (56) CONNECT tunnel failed, response 403` and `HTTP 000 CONNECT 403`. The Managed Cloud Environment admin owns restoration of that direct route. Before fixture sign-in on an eligible origin, use the standing preflight `node scripts/staging/r12-acceptance.cjs --check-preview "$PREVIEW_ORIGIN" "$CANDIDATE_SHA"` and require `NET-01 PASS` and `NET-02 PASS` for the exact checkout, the isolated preview project and synthetic payments.
> 4. For step 10, use the [S15-3 migration receipt](https://github.com/eaglevisiondigital/revitalizedacademy/blob/codex/rva-sn15-3/docs/engineering/scheduling-next15/s15-3-preview-migration-receipt.md) and preview migration ledger. Full hosted acceptance requires the provider apply receipts and index or exclusion readback, actual ordinary `SLOT_TAKEN` rejection, one surviving booking and zero duplicates. If S15-3 closes as diagnosed-and-owned and the ordinary hosted application still rejects a submitted conflict, quote the actual rejection, response status and surviving record count and record `FAIL — surface rejection observed, index-backed protection unproven` with the applicable S15-3 owner. If the normal UI filters the stale slot before submission, quote the exclusion and record the conflict response as unrun. For any other step blocked by missing preview SQL, name the applicable S15-3 owner.
> 5. Require the private synthetic fixture mapping, enrollment, seed and isolation receipts fixed below. Use fresh anonymous, J, E, A and B contexts plus the privately approved roster accounts. Use managed sign-in and synthetic-only recipients and devices. The fixture receipts and actual credentials live in the approved private store.
> 6. The configured D10-A value is 45 minutes. At step 23 capture the request ID, UTC submission and deadline, the scheduler's processing time and resulting decline time, and the booker's rendered return to open blocks. Use real time or an authorized scheduler/time-control surface on an approved preview fixture. Record the facility by name if used. Require the scheduler's own timing evidence and the booker's rendered open-block return. Record a missing timing or return-path result as FAIL with its reason.
>
> ## Fixed fixture evidence and run order
>
> The [S13-2 fixture register](https://github.com/eaglevisiondigital/revitalizedacademy/blob/1eb21a949300ff679a3aaf8b15ae5422a61e9832/docs/engineering/scheduling-next13/s13-2-one-pass-verification.md#fixed-fixture-and-input-readback) fixes these identities, routes and required seed receipts. Its fixture mappings are complete as instructions. The preview fixture administrator owns the private exact-project receipts for the following hosted accounts and their seed state. The blocked route leaves those receipts outstanding.
>
> | Role | Fixed identity, lookup names and managed route | Required seed readback |
> | --- | --- | --- |
> | Founder one J | R12 Fixture Justyn, `JUSTYN_FIXTURE_UID`, `LOGIN_JUSTYN`, `/portal/` | Exact preview Auth mapping and bookable founder Scheduling Setup enrollment. |
> | Founder two E | R12 Fixture Elle, `ELLE_FIXTURE_UID`, `LOGIN_ELLE`, `/portal/` | Distinct exact preview Auth mapping and independent bookable founder Scheduling Setup enrollment. |
> | Capable founder with no active windows | E through the same mapping and route | No active future windows at baseline. For step 6 remove the run-owned step-5 window. Restore that window in step 7. |
> | Health Advocate booker A | R12 Fixture Advocate A, `ADVOCATE_A_UID`, `LOGIN_ADVOCATE_A`, `/portal/scheduling.html` | Managed preview role approval and synthetic active Health Advocate Auth mapping. |
> | Health Advocate scoping control B | R12 Fixture Advocate B, `ADVOCATE_B_UID`, `LOGIN_ADVOCATE_B`, `/portal/scheduling.html` | Distinct managed preview role approval and Auth mapping. Step 13 supplies the separate control booking. |
> | Clients, auditor and native device | `CLIENT_A`, `CLIENT_B`, `AUTH_ADMIN_CHANNEL`, approved synthetic device registered to J | Private fixture and synthetic-only delivery isolation receipts. The native app and push maintainer owns the registrar, sender and actual device receipt for the same request as the website notice. |
> | Closer roster | Approved synthetic senior Health Advocate, coach, manager and executive fixtures | Preview Scheduling and authorized staff access administration own the private roster, availability and eligible booker relationship for each role. |
>
> Use the [standing fixed input table](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c0622a645d2a51bd04ff4b03dbda03ea82787637/docs/engineering/scheduling-next11/s11-2-one-pass-verification.md#fixed-fixtures-and-input-sources) for dates, purposes, seeded keys, weekly and dated opening values, roster tie-breaks, ACL cases, booking slots and task values. It fixes the first outside-opening slot at or after 18:30 and before 21:00 Chicago time on F and G for steps 19 and 23. The step-22 protecting meeting is the scheduled 30-minute step-21 appointment and the enclosed candidate starts 15 minutes earlier. The same table fixes the independent ordinary bookings and their duration bands.
>
> Execute the [standing ordered 24 rows](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c0622a645d2a51bd04ff4b03dbda03ea82787637/docs/engineering/scheduling-next11/s11-2-one-pass-verification.md#ordered-24-steps), each with its actor, route and fields to evidence, using this continuation's gate and step 10 receipt. Retain the recording form `number | PASS or FAIL | actor | route and observed status | fixture IDs or none | quoted result and UTC timestamp | missing prerequisite and owner`. Record `N/18 carried, N/24 total, pass/fail/skip` along with the exact SHA, approved origin, deploy, publication, migration and fixture receipts. Record each unexecuted row as `FAIL — not run` with its precise prerequisite and owner. The remainder and any source gap are in the [S15-2 local record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/fb45f291ae96f58350cb93b901eeb502615db7cf/docs/engineering/scheduling-next15/s15-2-local-remainder.md).
>
> The weekly and dated creation in step 4 remains pinned to the standing actions. The separate copy-forward daylight-saving defect and fix live in [S14-5](https://github.com/eaglevisiondigital/revitalizedacademy/blob/84386abf7977a81bd91ebc60408929e8f4afd7d7/docs/engineering/scheduling-next14/s14-5-d10-booking-policy.md). S15-5's focused mixed-zone fixture failed against PR #160 and passed on its own fix branch. Scheduling Release Engineering owns carrying that fix to a successor and re-verifying the exact changed head. [S15-5 branch](https://github.com/eaglevisiondigital/revitalizedacademy/tree/codex/rva-sn15-5/docs/engineering/scheduling-next15)

### Next15 migration receipt, pinned SQL and index gap

S15-3 closed the hosted apply diagnosed-and-owned and recorded the exact-candidate local control separately. The next-round starting receipt retains the following source text and result. [S15-3 receipt][schema]

> **MODE L. NOT PRODUCTION READY.** The exact-head Netlify deploy is unpublished. The direct preview database route returned CONNECT 403 before reaching the origin. Preview applies, provider receipts, ledger and catalog reads, and hosted database controls all stand at zero. [S15-2 gate][gate] · [Next14 starting receipt][prior]

> **Diagnosed-and-owned.** The Managed Cloud Environment admin owns restoring and publishing the approved direct HTTPS route to `ferlxtisjxdvkjkgkqiy.supabase.co` and verifying an origin response. After access is restored, the authorized preview Supabase administrator confirms the exact project binding, reads the ledger and catalog, applies confirmed-unapplied files in order and captures one committed provider receipt per file. The R12-2 and R12-5 migration owners own resolving the separate index source before its phase. [Standing receipt procedure and catalog queries][queries]

```text
Candidate/main SQL diff: 9 forward additions, 9 paired rollback additions
Standing Next12 package: 18/18 SQL bodies match candidate Git blobs, including final newlines
Pinned R12-2 and R12-5 forward and rollback blobs: 4/4 exact bytes
Candidate package bodies containing public.appointments: 0/18
```

> **Named record gap.** The authoritative R12-2 or R12-5 source and its preview acceptance record must identify the approved old index name, exact `DROP`, complete concurrent replacement SQL, forward version and dependency position, and paired rollback. The R12-2 and R12-5 migration owners own supplying that exact pair and its supported apply procedure or recording the approved acceptance reconciliation with the shipped reservation exclusion. The quoted predicate and index type are the exact fragment available. [Next14 gap][prior] · [Original source][sf2]

```text
candidate=93be693f7890cf553fb70293ca43dcef34361ead fixture=afed8496a80338aa81476397c75654c30f923e5a candidate_forward_blob_overlays=9
network=none port_bindings={} image=pgvector/pgvector@sha256:feb68f4f15446397d8cac7f4fe48fe4586de83160d1fc48b46283312d1a33966
restore_file_count=46 restore_exit=0
psql:<stdin>:82: NOTICE:  PASS valid GiST-backed exclusion: EXCLUDE USING gist (host_user_id WITH =, occupied WITH &&, logical_booking WITH <>)
psql:<stdin>:82: NOTICE:  PASS original booking reserved host one: 00000000-0000-4000-8000-000000001511
summary: 5 pass / 0 fail / 0 skip
psql:<stdin>:82: NOTICE:  PASS same host and time, different booker rejected: 23P01 conflicting key value violates exclusion constraint "scheduling_host_no_overlap"
psql:<stdin>:82: NOTICE:  PASS independent host accepted at the identical time: 00000000-0000-4000-8000-000000001513
psql:<stdin>:82: NOTICE:  PASS one original host booking, one reservation, zero rows for rejected insert
disposable_container_removed=true
```

### Next15 preview-origin mismatch, publication and build binding

S15-4 recorded the original provider evidence and owners. These excerpts are the starting state for S16-4. [S15-4 merge and deploy evidence][checks]

> The exact-candidate GitHub combined status returned this Netlify context. [Draft PR #160][pr]
>
> ```json
> {"statuses":[{"context":"netlify/revitalizedacademy/deploy-preview","state":"failure","target_url":"https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa"}]}
> ```
>
> S15-2's live site-scoped Netlify provider readback returned these exact-candidate fields. [Exact candidate deploy][deploy]
>
> ```json
> {"id":"6b0e7d6e8dbb5c8f46eb8ffa","build_id":"6b0e7d6e8dbb5c8f46eb8ff8","review_id":160,"branch":"codex/rva-r12-6","commit_ref":"93be693f7890cf553fb70293ca43dcef34361ead","context":"deploy-preview","state":"error","published_at":null,"error_message":"Failed during stage 'building site': Build script returned non-zero exit code: 2"}
> ```
>
> Publication closes as **unpublished at the exact candidate head**. The `/scheduling-build.json` fetch awaits publication. The build receipt gives the failed stage and exit code. The Netlify project maintainer owns the build-transcript record gap for the failed command and first exception in build `6b0e7d6e8dbb5c8f46eb8ff8`. [Exact candidate deploy][deploy]
>
> The S15-1 predecessor record carries the same stage-level closing for older candidate `dfc7290`. A fresh site-scoped provider readback corroborated it. The Netlify project maintainer owns the failed command and first exception in build `6b0de8fe8b8f006bc8804f53`. [Historical deploy][historical] · [Next14 record][next14]
>
> ```json
> {"id":"6b0de8fe8b8f006bc8804f55","build_id":"6b0de8fe8b8f006bc8804f53","review_id":160,"commit_ref":"dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c","context":"deploy-preview","state":"error","published_at":null,"error_message":"Failed during stage 'building site': Build script returned non-zero exit code: 2"}
> ```
>
> The site-scoped provider record for the designated immutable origin `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app` returned these identity fields. [Origin deploy receipt][origin]
>
> ```json
> {"id":"6b0c1f0ebd18819b88c1e767","review_id":92,"commit_ref":"af1070f8b969960141b0183fce98e1b403f8b9b2","context":"deploy-preview","state":"ready","published_at":null}
> ```
>
> The predecessor closing carries the owner and clearing action in this form. “Scheduling Release Engineering owns reconciling and recording the approved immutable origin and matching marker once the actual PR #160 candidate publishes.” [Next14 record][next14]
>
> S15-2's direct HOSTED PREVIEW route probe of `https://ferlxtisjxdvkjkgkqiy.supabase.co/` exited `56` with the following output. The Managed Cloud Environment admin owns restoring the approved direct route and verifying an origin response.
>
> ```text
> curl: (56) CONNECT tunnel failed, response 403
> HTTP 000 CONNECT 403
> ```

> The preview Supabase project's publishable key is the Deploy Previews build variable `RVA_R12_PREVIEW_PUBLISHABLE_KEY`. The tracked candidate build command is `command = "node scripts/build-scheduling-preview.cjs"` under `[context.deploy-preview]`. The staging config reads `supabaseKey:env.RVA_R12_PREVIEW_PUBLISHABLE_KEY`. The live deploy receipt exposes no build binding state. Next14's team name-only check returned `No env var found matching key` for this name and its project read returned `isError: true`. David's item 11 remains **diagnosed-and-owned**, with the steps DT delivered on December 1, 2026. [Candidate build config][config] · [Candidate staging config][staging] · [Next14 record][next14]
>
> > 1. Open the revitalizedacademy project in Netlify.
> > 2. Under Builds > Deploy Previews, add the variable named exactly RVA_R12_PREVIEW_PUBLISHABLE_KEY, with the same preview publishable key value David entered in the Codex environment.
> > 3. Rebuild the PR #160 deploy preview.
> > 4. The published deploy receipt, with a matching /scheduling-build.json at the candidate head, is the evidence the gate has lifted.

### Next15 D10 source rows and copy defect

S15-5 published the following 13 policy rows. Row 3 carries the ruled 45-minute value, and the source’s execution evidence remains at its stated surface. [S15-5 policy][policy]

> | Element and required surface | Observed evidence and closing |
> | --- | --- |
> | 1a. Instant open blocks and first come first served. **LOCAL** database and **HOSTED PREVIEW** steps 8–10. | **Closed locally, carried.** S12-5 ran `D10 accepts the first instant booking inside a host open block`. The `instant` booking became `scheduled` with one Calendar entry and one follow-up. The duplicate returned `SLOT_TAKEN`. Hosted overlap proof awaits publication, the direct route, and the S15-3 index receipt. |
> | 1b. Outside-hours request is pending. **LOCAL** database and booking UI, **HOSTED PREVIEW** step 19. | **Closed locally, carried.** S12-2 run B returned `"mode":"request","before":{"status":"requested","calendar":0,"todos":0}`. The local UI test reported `request-mode selection and receipt stay distinct from a confirmed appointment`. Hosted proof awaits the gate. |
> | 2a. Host decision and booker state. **LOCAL** database and UI, **HOSTED PREVIEW** steps 19–21. | **Closed locally, carried.** S12-2 run B returned `"after":{"status":"scheduled","calendar":1,"todos":1},"approvalReplay":"same single calendar entry and follow-up"`. S12-5's approval at the deadline returned `auto_declined`. Manual decline released the slot and created zero Calendar or follow-up rows. Hosted proof awaits the gate. |
> | 2b. Website notification and native app push. **LOCAL** source and database, **HOSTED PREVIEW** step 20. | **Website and native queue closed locally, carried. Native registration, sender and delivery are diagnosed-and-owned.** S12-2 run B recorded `website.status=unread`, `appPush.provider=native`, `appPush.status=queued` and `noTokenDevice=missing_push_token`. The portal refreshes with `window.setInterval(refreshVisible, 30_000)`. On the exact candidate, the search `git grep -nE 'register_my_device\|push_delivery_jobs\|FirebaseMessaging\|serviceWorker\|PushManager' 93be693 -- portal supabase/functions` returned exit `1` with no matches. The candidate dispatcher at `supabase/functions/notification-delivery/index.ts:154` has `result=job.channel==="email"?await sendResend(job):await sendTwilio(job);`. The native app and push integration maintainer owns the approved authenticated device registrar, provider and token contract, sender attachment to the queue, and delivery receipt matched to the same website notification. Hosted dual-delivery needs that integration and the gate cleared. |
> | 2c. Manual 20–30 minute follow-up. **LOCAL** source. | **Closed as team practice, carried.** S12-5 ran `git grep -nEi 'manual follow.?up\|20.?30.minute(s)?\|20 to 30 minute(s)?\|call or text'` across scheduling portal files and four effective policy migrations and received exit `1` and no matches. S15 separately checked the exact candidate's `portal/portal-scheduling-requests.js`, `portal/portal-scheduling-setup.js`, `portal/scheduling.html`, and the D10, team hosts, D10-A and window controls migrations with the same expression and result. Request submission calls `private.scheduling_notify_request(booking,'scheduling_booking_request')`. The call or text is a team practice. |
> | 3. D10-A auto-decline and return to open slots. **LOCAL** installed rule, job and UI, **HOSTED PREVIEW** step 23. | **Closed locally at 45 minutes, carried.** Installed `private.scheduling_booking_policy.request_auto_decline_minutes` and `private.scheduling_request_timeout()` both returned `45`. S12-2 run F exercised the job's own entry point and reported `2026-12-01T12:44:59.000Z -> 0 (requested), 2026-12-01T12:45:00.000Z -> 1 (auto_declined), repeat -> 0`. S12-5 independently reported `config=45; submitted=2026-12-01T09:48:43.000Z; deadline=2026-12-01T10:33:43.000Z; job before=0; at deadline=1; at second deadline=1` and `approved control=scheduled (one Calendar item, one follow-up)`. The notice said `Pick an available time in the host's open blocks.` Its link returned to original host and purpose instant slots. Preview database administration owns managed job registration and firing evidence, and the managed return-path receipt after the gate clears. |
> | 4. Coach oversight, access toggle and founders' access to any coach. **LOCAL** database and source, **HOSTED PREVIEW** step 16. | **Closed locally, carried.** S12-5 reported `D10 rejects ineligible bookers at the coach RPC, honors the coach toggle, and allows both founders` and `D10 grants a client an allowed call after verified membership and a current coach assignment`. Ending the relationship revoked structural eligibility. The toggle recorded an audit event. Hosted proof awaits the gate. |
> | 5. Equal-length default preparation buffer for every host. **LOCAL** SQL and database, **HOSTED PREVIEW** step 22. | **Closed locally, carried.** Instant bookings use `greatest(purpose.duration_minutes, coalesce(w.buffer_before_minutes,purpose.buffer_before_minutes))`. Requests use `greatest(purpose.duration_minutes,purpose.buffer_before_minutes)`. S11-5 rejected a 30-minute `10:15` instant fixture with `SLOT_TAKEN` and accepted `10:30`. It rejected a 60-minute `13:45` request fixture with `SLOT_TAKEN` and accepted `14:00`. S12-2 run F carries both boundaries. Hosted proof awaits the gate. |
> | 6a. Editable meeting types. **LOCAL** database and UI, **HOSTED PREVIEW** step 18. | **Closed locally, carried.** S12-2 reported `coaching_30` 30, `coaching_60` 60, `meet_greet` 15, `consult_short` 30, `consult_long` 45 and founder-only `private_planning` 50. The ordinary founder controls edit those purposes. `20261201075104_scheduling_meet_and_greet_default.sql` updates the unedited seed to 15 and preserves staff changes. Hosted per-type receipts await the gate. |
> | 6b. Bookable closer population and increasing roster control. **LOCAL** database and source, **HOSTED PREVIEW** step 18. | **Synthetic capability closed locally, carried. Actual roster diagnosed-and-owned.** S12-5 reported `configured team host rosters can narrow across synthetic closer tiers` and `an explicitly provisioned Health Advocate can host without unrelated staff access`. Scheduling ownership and the authorized staff access administrator own the approved closer roster, identity matches, scoped booking permissions, and preview readback. |
> | 6c. Typical Monday–Saturday availability. **LOCAL** UI and configuration, **HOSTED PREVIEW** step 4. | **Closed locally, carried.** The prior fixture reported `Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date`. Week display uses `[1, 2, 3, 4, 5, 6, 0]`. Saved windows determine the actual open days. Hosted proof awaits the gate. |
> | 7a. Per-window timezone, capacity, buffers, notice, horizon and copying. **LOCAL** SQL, database and founder form, **HOSTED PREVIEW** steps 4–5. | **Persisted controls closed locally, carried. Copy diagnosed-and-fixed on this handoff and diagnosed-and-owned for the live candidate.** S12-5 reported `window-specific timezone, buffers, and capacity agree in listing and booking and keep conflicts by name`, `weekly notices and horizons replace inherited limits without turning ineligible openings into requests` and `weekly and date-specific openings retain window limits, including zero, while closures omit them`. The independent regression and handoff fix below cover an existing destination window that extends beyond the copied day. Scheduling Release Engineering owns approved integration and exact-head checks before hosted copy proof. |
> | 7b. Full purpose fields, future-only changes, named conflicts, audit, and capability with no windows. **LOCAL** SQL, database and UI, **HOSTED PREVIEW** steps 3–7 and 14–16. | **Closed locally, carried.** S12-5 reported `named conflict warning blocks silent edits, supports cancel and requires confirmation of a new conflict` and `founder can clone, deactivate and reactivate data-backed purposes`. Acknowledgment preserved the existing `scheduled` booking, surfaced `person_name`, inserted the audit record and returned `[]` for the no-active-windows fixture. Verified purpose fields include duration, eligible hosts, permitted bookers, required participants, location and link, preparation, reminders and follow-up tasks. Hosted proof awaits the gate. |

S15-5 reproduced the copy failure on `93be693f7890cf553fb70293ca43dcef34361ead` and verified the repair on `codex/rva-sn15-5` at `56c1990df321d0f1e1750ee55fdbfcd44e2601c0`. Next13’s original fix is `3ec357d48edcb0f90d5074f399c8816af6a7a2c9`. Next15 closed the handoff branch as diagnosed-and-fixed and the exact candidate as diagnosed-and-owned by Scheduling Release Engineering. S15-5 recorded the evidence below. [S15-5 reproduction and repair][policy]

> **Predecessor.** Next13 fixed the loss of an opening's time zone in `3ec357d48edcb0f90d5074f399c8816af6a7a2c9`, included in `codex/rva-sn13-5` at `288ce706bb398985c12c9d6d2ebaafbf515d8d38`. Next14 recorded **diagnosed-and-fixed on its handoff lineage** and **diagnosed-and-owned at the candidate**. Its repeated-hour fixture expected `2027-11-07T08:15:00.000Z`, `2027-11-07T09:45:00.000Z`, `America/Los_Angeles` while the candidate started at `09:15:00.000Z` and rewrote the zone as `America/Chicago`. [Original fix](https://github.com/eaglevisiondigital/revitalizedacademy/commit/3ec357d48edcb0f90d5074f399c8816af6a7a2c9) · [Next14 differential](https://github.com/eaglevisiondigital/revitalizedacademy/blob/84386abf7977a81bd91ebc60408929e8f4afd7d7/docs/engineering/scheduling-next14/s14-5-d10-booking-policy.md#new-local-mixed-zone-copy-evidence)
>
> **S15-5 new reproduction.** The synthetic founder form copies a Phoenix override across the Chicago host's daylight change into a day containing a preexisting Toronto availability exception. The form sends the ordinary `rva_scheduling_save_config` payload through its local fixture. It verifies the source remains intact and the portion of the destination exception beyond midnight keeps its zone and 60-minute notice. The opening itself must keep its Phoenix wall time and two-booking capacity. On candidate source with the new test, the run exited `1`.
>
> ```text
> NODE_PATH=/workspace/revitalizedacademy/node_modules node --test --test-name-pattern='preserves the existing window past the destination day boundary' tests/staff-scheduling-setup.cjs
> tests 1
> pass 0
> fail 1
> skipped 0
> actual: [ '2027-03-16T02:45:00.000Z', '2027-03-16T04:00:00.000Z', 'America/Chicago', 2 ]
> expected: [ '2027-03-16T03:45:00.000Z', '2027-03-16T05:00:00.000Z', 'America/Phoenix', 2 ]
> ```
>
> **Fix and verification.** The candidate converted source endpoints using the host zone. This branch ports the predecessor's isolated code fix to use `row.time_zone || zone`, shift the source-local day and time through `localInstant`, then clip the result to the destination interval. `git diff --exit-code 3ec357d48edcb0f90d5074f399c8816af6a7a2c9 -- portal/portal-scheduling-setup.js` and `git diff --exit-code 93be693f7890cf553fb70293ca43dcef34361ead -- supabase` both exited `0` with no output.
>
> ```text
> NODE_PATH=/workspace/revitalizedacademy/node_modules node --test tests/staff-scheduling-setup.cjs
> ✔ copy day and week preserve each opening time zone across different daylight transitions
> ✔ copying an opening into a repeated local hour keeps both endpoints and booking controls
> ✔ mixed-zone copying preserves the existing window past the destination day boundary
> tests 12
> pass 12
> fail 0
> skipped 0
> ```
>
> The standing frontend command exited `0` on this branch's executable tree.
>
> ```text
> NODE_PATH=/workspace/revitalizedacademy/node_modules npm run test:scheduling
> ℹ tests 127
> ℹ pass 127
> ℹ fail 0
> ℹ skipped 0
> ```
>
> The copy repair is verified on `codex/rva-sn15-5`. PR #160 remains on `93be693`, so it retains the defect and Scheduling Release Engineering owns integrating the repair into an approved candidate and collecting exact-head and hosted evidence for that candidate.

### Next15 release package and David items

The final S15-6 release package is `docs/engineering/scheduling-next15/release-package.md` at `c21743a754dae4a5a5cc4f2b731138622d4c6189`. The production path and verified paired migration package are preserved in its own wording. [S15-6 release package][release]

> | Production SQL | Nine forward migrations and nine paired rollbacks, ordered for forward apply and reverse rollback, verified `18/18` SQL bodies and `4/4` original pinned blobs byte for byte. The separate precise concurrent `public.appointments` index DDL and rollback remain a source gap owned by R12-2/R12-5 migration owners. The production set remains **unapplied**. [Full SQL package][sql] · [Byte comparison and index gap][schema] |

> **Unexecuted in every part in Next15.** Preconditions are David's express authorization, an approved publishing candidate incorporating the availability-copy fix, green standing checks and all 24 hosted proof steps passed on that exact head, closed preview migration and index evidence, and the verified production migration set with paired rollbacks. Scheduling Release Engineering reconfirms the tested candidate and live main, the locked November 26 baseline, the installed production catalog and ledger, a validated recovery point and the reconciled order of the approved index and rollback. [Exact candidate verification][checks] · [Preview migration evidence][schema] · [Policy fix][policy] · [SQL and rollbacks][sql]
>
> 1. After the preconditions are evidenced and on David's word, merge PR #160 or its approved successor to main. Record the resulting release SHA.
> 2. Apply the verified production migrations still unapplied, in the prepared dependency order, with paired rollbacks and the recovery point on hand. Record each provider receipt and ledger readback. Apply the separately approved index after reconciling its exact DDL, rollback and dependency order.
> 3. Deliberately publish production from the locked November 26 baseline. Record the baseline and new deploy IDs, release SHA and runtime identity.
> 4. Before directing the team to use scheduling, set and evidence one founder availability window on production. Complete and evidence one open-block booking and one request-mode booking through host approval. Record the resulting booking states and artifacts.

David’s existing item 11 is the only action evidenced for him in the committed finish. The complete standalone David list remains inside the named task-record gap. The committed item reads as follows. [S15-6 David list][consolidation]

Existing action-board item 11, carried for the record.

> 1. Open the revitalizedacademy project in Netlify.
> 2. Under Builds > Deploy Previews, add the variable named exactly RVA_R12_PREVIEW_PUBLISHABLE_KEY, with the same preview publishable key value David entered in the Codex environment.
> 3. Rebuild the PR #160 deploy preview.
> 4. The published deploy receipt, with a matching /scheduling-build.json at the candidate head, is the evidence the gate has lifted.

## Next16 working base and owned records

| Item | Starting state and owner |
| --- | --- |
| Candidate and verification origin | Draft PR #160 at `93be693f7890cf553fb70293ca43dcef34361ead`, against live `main` `1c685b61afc511e24e4e410a9ade2608c8790c0c`. The bundle-designated host is `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app`. Its cited provider origin is tied to review #92. Scheduling Release Engineering owns approved immutable PR #160 origin and build marker reconciliation. |
| Exact-head publication and build binding | Deploy `6b0e7d6e8dbb5c8f46eb8ffa` is `error` with `published_at:null`. The provider omits binding state. David’s existing item 11 owns the preview binding and rebuild. The Netlify project maintainer owns the missing failed command and first exception in builds `6b0e7d6e8dbb5c8f46eb8ff8` and `6b0de8fe8b8f006bc8804f53`. |
| Preview database route and receipts | Direct access returned `HTTP 000 CONNECT 403`. The Managed Cloud Environment admin owns route restoration and origin readback. Preview Supabase administration owns exact-project ledger, ordered confirmed-unapplied applies, schema, job and control receipts. Applies and receipts start at zero. |
| Pinned SQL and index | Nine forwards and nine paired rollbacks remain unapplied. The pinned matches are `18/18` completed package and `4/4` original blobs. R12-2 and R12-5 migration owners hold the separately approved `public.appointments` concurrent index and rollback or approved reconciliation with the shipped reservation exclusion. |
| Proof remainder and fixture inputs | The 24 rows above start at 18 CLOSED LOCAL, 2 HOSTED-ONLY and 4 DIAGNOSED-AND-OWNED. The preview fixture administrator owns approved exact-project Auth and role mappings, empty-window state and synthetic-recipient isolation in the private fixture register. Preview Scheduling and authorized staff access administration own the signed-off closer roster and scoped relationships. |
| D10 and request delivery | The 13 quoted rows are the policy baseline with a ruled 45-minute auto-decline. The native app and push maintainer owns the authenticated device registrar, approved sender and a synthetic device/website notification receipt for the same request. Preview database administration owns managed expiry registration, firing evidence and the preview acceptance operator owns the matched booker return. |
| Availability copy | S15-5 fixed the reported case on its handoff. Scheduling Release Engineering owns inclusion in an approved publishing candidate and exact-head verification. |
| Prior task and scheduling horizon wording | The task submitter and DT own the exact standalone Next15 transcript, timing, replies, complete David list and composer state. They also hold the original statement about the interim next-ten-scheduling-days window replacing the prior 90 days. |
| Production switch-over | The release package records the locked November 26 deploy `6b08f18e7db6bef5873e5d1e` as baseline. David owns the later express authorization after the package preconditions close. |

[fresh-gate]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/6667c6ea516cb7df0d7855b636ec05a8f25682c2/docs/engineering/scheduling-next16/s16-2-gate.md
[establishment]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/e9becf7b0c58a7cf9cb990fe5c9e485c835bcabe/docs/engineering/scheduling-next15/s15-1-establishment.md
[gate]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/fb45f291ae96f58350cb93b901eeb502615db7cf/docs/engineering/scheduling-next15/s15-2-gate.md
[local]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/fb45f291ae96f58350cb93b901eeb502615db7cf/docs/engineering/scheduling-next15/s15-2-local-remainder.md
[onepass]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/fb45f291ae96f58350cb93b901eeb502615db7cf/docs/engineering/scheduling-next15/s15-2-one-pass-verification.md
[schema]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7cbb07646a4823ca7d9807bc9764272b75752a60/docs/engineering/scheduling-next15/s15-3-preview-migration-receipt.md
[migration]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7cbb07646a4823ca7d9807bc9764272b75752a60/docs/engineering/scheduling-next15/s15-3-preview-migration-receipt.md
[checks]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/28952da7c0bcec3f3e222aeddb64f4c30bcc305a/docs/engineering/scheduling-next15/s15-4-merge-readiness.md
[policy]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/56c1990df321d0f1e1750ee55fdbfcd44e2601c0/docs/engineering/scheduling-next15/s15-5-d10-booking-policy.md
[consolidation]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/c21743a754dae4a5a5cc4f2b731138622d4c6189/docs/engineering/scheduling-next15/s15-6-consolidation.md
[release]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/c21743a754dae4a5a5cc4f2b731138622d4c6189/docs/engineering/scheduling-next15/release-package.md
[prior]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/031aa799505d0e1c1bccb728db9af9fa0a4b8ec2/docs/engineering/scheduling-next14/release-package.md
[next14]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/41754e5ce737f9d46e5cd2ea9f367bfdc7e81ad1/docs/engineering/scheduling-next14/s14-4-merge-readiness.md
[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[task]: https://chatgpt.com/codex/tasks/6b0eb293-7bf0-83ea-b1de-0969314a101f
[regression]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46602393204
[assessment]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46602393299
[deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa
[origin]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0c1f0ebd18819b88c1e767
[historical]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0de8fe8b8f006bc8804f55
[sql]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md
[config]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/93be693f7890cf553fb70293ca43dcef34361ead/netlify.toml
[staging]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/93be693f7890cf553fb70293ca43dcef34361ead/scripts/staging/config.cjs
