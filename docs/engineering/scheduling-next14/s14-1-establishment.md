# S14-1 · Scheduling Next14 establishment

**MODE L: NOT PRODUCTION READY**

## Next14 opening gate

MODE L, the gate still stands CLOSED and this round closes the non-hosted remainder because no published preview stands at the candidate head.

The gate requires the Netlify provider's exact Deploy Preview record for PR #160, the matching build receipt on the approved HOSTED PREVIEW origin if publication exists, and the direct HOSTED PREVIEW Supabase route. S14-2 ran the gate first. Its site-scoped Netlify record and exact-head GitHub status returned the fields below. The latest Netlify listing placed this deploy first with `"hasActiveDeploys":false`. [S14-2 opening gate][live-gate] · [Netlify deploy][deploy] · [PR #160][pr]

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

```json
{"context":"netlify/revitalizedacademy/deploy-preview","state":"failure","target_url":"https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa"}
```

The candidate is unpublished, so `/scheduling-build.json` has no result at this head. This receipt exposes the failed stage and process exit number. Its build variable binding field is absent. The historical Netlify project and team name-only checks are quoted below. [S14-2 opening gate][live-gate] · [S13-4 publication and binding][checks]

S14-2's direct preview database route probe returned the output below and exited 56. Managed Cloud Environment administration owns publishing a managed configuration that restores the approved direct HTTPS route and obtaining an origin response. [S14-2 opening gate][live-gate]

```sh
curl --silent --show-error --max-time 20 --output /dev/null --write-out 'HTTP %{http_code}\n' https://ferlxtisjxdvkjkgkqiy.supabase.co/
```

```text
curl: (56) CONNECT tunnel failed, response 403
HTTP 000
```

## Standalone task record and GitHub sources

The original Next13 task was the required source for task-page-only details. The direct read returned the quoted response below. The task submitter and DT hold the standalone final response, exact opening and finish metadata, individual handoff replies, historical branch-receipt timing, and unsent composer state at the Next13 finish. Those are a named record gap at the task itself. The bundle reports a finish on December 1, 2026 at 04:50 CST and a duration of 12m 54s. That metadata is a carried report. The composer state remains unverified. An unsent composer draft carries no authorization or gate evidence. GitHub supplies the committed handoff text, independently verified refs and posted PR proof below. [Original Next13 task][task]

```sh
curl --silent --show-error --connect-timeout 8 --max-time 15 \
  --output /workspace/work/s14-1-source/next13-task.html \
  --write-out 'http=%{http_code} connect=%{http_connect} exit=%{exitcode}\n' \
  https://chatgpt.com/codex/tasks/6b0ea359-996c-83e9-b117-da9145bfc014
```

```text
http=403 connect=200 exit=0
Domain forbidden
```

The required repository surfaces were GitHub live refs, comparison commit, draft metadata and body, and Git blobs at the published handoff heads. `git ls-remote origin refs/heads/main refs/heads/codex/rva-r12-6 refs/pull/160/head refs/pull/160/merge 'refs/heads/codex/rva-sn13-*'` returned the refs below. The final two lines came from `git show -s --format='%H %P %s'` for the comparison commit and copy fix.

```text
93be693f7890cf553fb70293ca43dcef34361ead	refs/heads/codex/rva-r12-6
b545a441528f8e17690f2f783f43150a273c25ed	refs/heads/codex/rva-sn13-1
1eb21a949300ff679a3aaf8b15ae5422a61e9832	refs/heads/codex/rva-sn13-2
ef55cfdfae0e363782b6e2f74e8d2c6b938d1d29	refs/heads/codex/rva-sn13-3
f8ccf5545077a04f5b53d57be7de91efa1827eda	refs/heads/codex/rva-sn13-4
288ce706bb398985c12c9d6d2ebaafbf515d8d38	refs/heads/codex/rva-sn13-5
c797f8849df838603930ff6bd1525281eda8ceab	refs/heads/codex/rva-sn13-6
1c685b61afc511e24e4e410a9ade2608c8790c0c	refs/heads/main
93be693f7890cf553fb70293ca43dcef34361ead	refs/pull/160/head
18dcd66181b7578791d6327e08201fec1a2afe77	refs/pull/160/merge
18dcd66181b7578791d6327e08201fec1a2afe77 1c685b61afc511e24e4e410a9ade2608c8790c0c 93be693f7890cf553fb70293ca43dcef34361ead Merge 93be693f7890cf553fb70293ca43dcef34361ead into 1c685b61afc511e24e4e410a9ade2608c8790c0c
3ec357d48edcb0f90d5074f399c8816af6a7a2c9 93be693f7890cf553fb70293ca43dcef34361ead Preserve window time zones when copying founder availability [skip netlify]
```

The committed S13-6 handoff sweep gives the following outcomes. Its five recorded heads match the independent GitHub readback. The first and last short heads in the bundle also match the current refs. The sweep predates S13-6's own closing commit `c797f8849df838603930ff6bd1525281eda8ceab`. Its initial consolidation and release package are at `03f56312a5ade0c58e4619a3ba0e8c1ecefe0fcf`. [S13-6 consolidation][consolidation]

> I read the published refs directly from GitHub using `git ls-remote origin refs/heads/main refs/pull/160/head refs/pull/160/merge 'refs/heads/codex/rva-sn13-*'`. Each other handoff is pinned to its resulting head below.
>
> | Handoff branch | GitHub head | Acceptance evidence |
> | --- | --- | --- |
> | `codex/rva-sn13-1` | `b545a441528f8e17690f2f783f43150a273c25ed` | Sourced the Next12 finish from GitHub records, quoting all 24 starting remainder rows and all 13 starting D10 rows. The standalone task read returned `http=403 connect=200 exit=0` and `Domain forbidden`. [Establishment][establishment] |
> | `codex/rva-sn13-2` | `1eb21a949300ff679a3aaf8b15ae5422a61e9832` | Opening gate commit `23d8a2e7ee14b2e5bd0683eebf6b47bf919cb4a4`. Validation read `Canonical hosted package contains 24 ordered action and evidence rows.` Local closing 18/2/4, with 0/18 and 0/24 unrun. [Gate][gate] · [Remainder][local] · [One-pass continuation][onepass] |
> | `codex/rva-sn13-3` | `ef55cfdfae0e363782b6e2f74e8d2c6b938d1d29` | `summary: 5 pass / 0 fail / 0 skip` on the isolated overlap check. Exact SQL bodies `18/18`, pinned original blobs `4/4`. Zero hosted applies and provider receipts. [Migration receipt][schema] · [Unapplied production package][sql] |
> | `codex/rva-sn13-4` | `f8ccf5545077a04f5b53d57be7de91efa1827eda` | Draft conflict-free comparison and green standing code suites on the unchanged exact head. Both exact-head GitHub Actions runs reported `completed, success`. The separate Netlify status is `failure`. [Merge-readiness evidence][checks] |
> | `codex/rva-sn13-5` | `288ce706bb398985c12c9d6d2ebaafbf515d8d38` | Re-issued 13 D10 policy rows. Reproduced copy-forward fault on the candidate, then branch fix `3ec357d48edcb0f90d5074f399c8816af6a7a2c9` passed focused `10/0/0` and scheduling `125/0/0`. This fix stands on the handoff branch. [Policy record and outputs][policy] |

### S13-6 verdict and PR description

The consolidated GitHub verdict and proof state at the Next13 finish follow. [S13-6 consolidation][consolidation]

> **MODE L: NOT PRODUCTION READY**
>
> Hosted acceptance stands at **0/18 carried and 0/24 total**, all 24 steps unrun. The local remainder stands at **18 CLOSED LOCAL, 2 HOSTED-ONLY and 4 DIAGNOSED-AND-OWNED**. [Release package](release-package.md) · [One-pass verification continuation][onepass]

The live GitHub PR connector returned `open`, `draft:true`, `merged:false`, `mergeable:true`, `head_sha:93be693f7890cf553fb70293ca43dcef34361ead`, `merge_commit_sha:18dcd66181b7578791d6327e08201fec1a2afe77` and `updated_at:2026-12-01T10:48:43Z`. The full description measured 52,240 UTF-8 bytes. The connector's `base_sha` field reported `79debed92925b920f9052d9c522a796bbf929223`, which equals the output of `git merge-base 1c685b61afc511e24e4e410a9ade2608c8790c0c 93be693f7890cf553fb70293ca43dcef34361ead`. The direct main ref and the comparison commit's first parent both identify `1c685b61afc511e24e4e410a9ade2608c8790c0c` as live main. The current-at-read Next13 PR proof is quoted below. [PR #160][pr] · [Comparison commit][comparison]

> **MODE L: NOT PRODUCTION READY**
>
> MODE L, the gate still stands CLOSED and this round closes the non-hosted remainder.
>
> **Hosted scheduling acceptance:** 0/18 carried and 0/24 total, all 24 steps unrun. The local remainder records **18 CLOSED LOCAL, 2 HOSTED-ONLY, 4 DIAGNOSED-AND-OWNED**.
>
> The draft head `93be693f7890cf553fb70293ca43dcef34361ead` is conflict-free against live `main` at `1c685b61afc511e24e4e410a9ade2608c8790c0c`. The unchanged head carries the Next12 execution of 282 database, 124 focused frontend, 40 Edge, 20 assessment and 14 rollback passes, each with zero failures and skips. GitHub Actions runs `46602393204` and `46602393299` both read back `completed, success`. The separate Netlify check returned `failure`.
>
> The Netlify provider reported the following for the exact head.
>
> ```json
> {"id":"6b0e7d6e8dbb5c8f46eb8ffa","review_id":160,"commit_ref":"93be693f7890cf553fb70293ca43dcef34361ead","context":"deploy-preview","state":"error","published_at":null,"error_message":"Failed during stage 'building site': Build script returned non-zero exit code: 2"}
> ```
>
> The matching `/scheduling-build.json` awaits publication. The historical designated origin's provider record ties it to PR #92. Scheduling Release Engineering owns reconciling the approved exact-head origin and receipt. David's existing action-board item 11 remains the Deploy Previews binding and rebuild. [Netlify deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa) · [Exact item 11](https://github.com/eaglevisiondigital/revitalizedacademy/blob/03f56312a5ade0c58e4619a3ba0e8c1ecefe0fcf/docs/engineering/scheduling-next13/s13-6-consolidation.md#david-list)
>
> The direct preview Supabase route probe exited `56`.
>
> ```text
> curl: (56) CONNECT tunnel failed, response 403
> 000
> ```
>
> Managed Cloud Environment administration owns restoring the approved direct route and verifying an origin response. The preview migration receipt has zero provider applies or receipts. The isolated same-slot concurrency proof returned `23P01` and verified zero duplicate booking or reservation rows, with five passes. The nine forward SQL files and nine paired rollbacks remain unapplied, with `18/18` exact candidate SQL matches and `4/4` pinned original matches.
>
> D10-A remains ruled and verified locally at 45 minutes. S13-5 reproduced and fixed the mixed-time-zone copy-forward defect on its handoff branch at `3ec357d48edcb0f90d5074f399c8816af6a7a2c9`, with 125 scheduling tests passing. Scheduling Release Engineering owns carrying the branch fix into the approved release candidate and re-verifying the resulting exact head. The PR's candidate head is unchanged. The production switch-over is packaged and unexecuted.
>
> [Next13 consolidation](https://github.com/eaglevisiondigital/revitalizedacademy/blob/03f56312a5ade0c58e4619a3ba0e8c1ecefe0fcf/docs/engineering/scheduling-next13/s13-6-consolidation.md) · [Release package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/03f56312a5ade0c58e4619a3ba0e8c1ecefe0fcf/docs/engineering/scheduling-next13/release-package.md) · [One-pass verification](https://github.com/eaglevisiondigital/revitalizedacademy/blob/1eb21a949300ff679a3aaf8b15ae5422a61e9832/docs/engineering/scheduling-next13/s13-2-one-pass-verification.md)

### S13-1 establishment

S13-1's opening statement and source record establish its individual outcome. The consolidation sweep above quotes its closing and ref. [S13-1 establishment][establishment]

>
> # S13-1 · Scheduling Next13 establishment
>

### S13-2 gate, local remainder and one-pass package

The S13-2 gate source quotes the provider record and direct probe used in that round. [S13-2 gate][gate]

> The publication record is Netlify provider evidence for the HOSTED PREVIEW. The build marker requires a direct response from the designated HOSTED PREVIEW, conditional on a published exact-head deploy. Route connectivity requires a direct HOSTED PREVIEW probe of the preview Supabase project. Neither a local result nor a result from an older deploy establishes publication.
>
> The 04:38 CST GitHub PR read returned the following fields.
>
> ```json
> {
>   "number": 160,
>   "state": "open",
>   "merged": false,
>   "mergeable": true,
>   "draft": true,
>   "base": "main",
>   "base_sha": "79debed92925b920f9052d9c522a796bbf929223",
>   "head": "codex/rva-r12-6",
>   "head_sha": "93be693f7890cf553fb70293ca43dcef34361ead"
> }
> ```
>
> GitHub's combined status for that SHA returned this result.
>
> ```json
> {"statuses":[{"context":"netlify/revitalizedacademy/deploy-preview","state":"failure","target_url":"https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa"}]}
> ```
>
> The site-scoped Netlify provider lookup returned these fields for that exact deploy.
>
> ```json
> {
>   "id": "6b0e7d6e8dbb5c8f46eb8ffa",
>   "site_id": "ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06",
>   "build_id": "6b0e7d6e8dbb5c8f46eb8ff8",
>   "state": "error",
>   "created_at": "2026-12-01T07:55:26.291Z",
>   "updated_at": "2026-12-01T07:55:38.871Z",
>   "error_message": "Failed during stage 'building site': Build script returned non-zero exit code: 2",
>   "commit_ref": "93be693f7890cf553fb70293ca43dcef34361ead",
>   "review_id": 160,
>   "branch": "codex/rva-r12-6",
>   "review_url": "https://github.com/eaglevisiondigital/revitalizedacademy/pull/160",
>   "published_at": null,
>   "context": "deploy-preview",
>   "summary": {
>     "status": "unavailable",
>     "messages": []
>   }
> }
> ```
>
> The provider record exposes no build-variable binding field. The prior-round name-only Netlify binding evidence is quoted in the current PR description. The Cloud runtime binding is independently reported by name as `RVA_R12_PREVIEW_PUBLISHABLE_KEY` with state `ready`. The Netlify deploy and Cloud runtime are different build environments.
>
> The provider record for the designated hostname `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app` identifies the release engineering mismatch.
>
> ```json
> {
>   "id": "6b0c1f0ebd18819b88c1e767",
>   "review_id": 92,
>   "commit_ref": "af1070f8b969960141b0183fce98e1b403f8b9b2",
>   "links": {
>     "permalink": "https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app",
>     "alias": "https://deploy-preview-92--revitalizedacademy.netlify.app"
>   }
> }
> ```
>
> The prerequisite to fetch `/scheduling-build.json` was unmet. Scheduling Release Engineering owns reconciliation of the approved exact-head preview origin and matching build marker. The direct connectivity check used the designated preview project.
>
> ```sh
> curl -sS --max-time 20 -o /dev/null -w '%{http_code}\n' https://ferlxtisjxdvkjkgkqiy.supabase.co
> ```
>
> ```text
> curl: (56) CONNECT tunnel failed, response 403
> 000
> ```
>
> Curl exited 56. Managed Cloud Environment administration owns restoring direct access to `ferlxtisjxdvkjkgkqiy.supabase.co`. This is a separate hosted blocker from David's Netlify action.

The 24 starting dispositions are quoted from `docs/engineering/scheduling-next13/s13-2-local-remainder.md` at `1eb21a949300ff679a3aaf8b15ae5422a61e9832`. Original local executions keep their run identities. [S13-2 local remainder][local]

> | # | Step | Local disposition | Evidence carried at its named surface and owner of any gap |
> | --- | --- | --- | --- |
> | 1 | Anonymous landing | HOSTED-ONLY | The standing package fixes `/` and the supported sign-in entry. Capture the exact approved HTTPS status and anonymous screen when published. |
> | 2 | Founder sign-in | DIAGNOSED-AND-OWNED | LOCAL Run A rendered founder setup. The managed `/portal/` route for J is named, with `JUSTYN_FIXTURE_UID` and `LOGIN_JUSTYN`. The designated preview fixture administrator owns the missing preview Auth and founder-role enrollment receipt in the approved private fixture store. |
> | 3 | Fully configured purpose | CLOSED LOCAL | Run A saved the inactive 30-minute `Synthetic scheduling acceptance` purpose with two eligible founders, `"bookable_by":["advocate"]`, three participant roles, room/link, required prep, a 60-minute reminder and a 1,440-minute advocate follow-up. |
> | 4 | Weekly and dated opening controls | CLOSED LOCAL | Run A persisted weekly Chicago/cap 2/buffers 30 and 15/notice 60/horizon 14, and dated Los Angeles/cap 3/buffers 45 and 0/notice 120/horizon 16 through the founder form and RPC. |
> | 5 | Separate founder window | CLOSED LOCAL | Run A reported `Elle started with empty availability and saved a limited extra window.` It also recorded both founders' genuine draft slot availability. |
> | 6 | Capability with no windows | CLOSED LOCAL | Run A reported `Bookable founder with no windows: {"data":[],"error":null}`. The preview fixture administrator owns the matching E empty-baseline receipt. |
> | 7 | Advocate preview before activation | CLOSED LOCAL | Run A reported `556 slots and wrote zero purposes`; the Health Advocate catalog omitted the inactive purpose and included it following activation. |
> | 8 | Instant three-way call | CLOSED LOCAL | Run A's normal instant booking returned `"status":"scheduled"`. Run E exercised the ordinary Three-way call submission. |
> | 9 | Team Calendar entry | CLOSED LOCAL | Run A returned the same scheduled item for host and booker calendars. Run C rendered the booked fixture on the calendar. |
> | 10 | Duplicate-slot protection | DIAGNOSED-AND-OWNED | Run A returned `{"code":"23P01","message":"SLOT_TAKEN"}` and `"survivors":1`. [S12-3](https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-preview-migration-receipt.md) captured local `SQLSTATE 23P01, constraint scheduling_host_no_overlap` with one booking, one reservation, both proposed IDs absent and positive controls. This round's [S13-3 receipt](https://github.com/eaglevisiondigital/revitalizedacademy/tree/codex/rva-sn13-3/docs/engineering/scheduling-next13) adds an exact-head, two-transaction LOCAL check over all nine forward migrations. It reported `Lock\|transactionid\|winner_blocks_loser=true`, then `ERROR:  23P01: conflicting key value violates exclusion constraint "scheduling_host_no_overlap"` and controls `1\|1\|0\|0\|1\|1`, with 5 pass / 0 fail / 0 skip. These are one winning booking/reservation pair, zero loser rows and an accepted same-host nonconflicting boundary booking/reservation pair. Managed Cloud Environment administration owns restoring the direct route and the preview Supabase administrator then owns provider apply and readback. The R12-2/R12-5 migration owners hold any separately approved concurrent-index DDL record. |
> | 11 | Booking follow-up in My Work | CLOSED LOCAL | Run A returned booking-linked, booker-assigned `Record fixture next steps`; Run C rendered `1 Booking follow-up`. |
> | 12 | Appointment board placement | CLOSED LOCAL | Run C rendered `scheduled (1), one appointment-1 card` in each authorized local view. |
> | 13 | Meet and Greet, Consultation and B control | CLOSED LOCAL | Run A created B's own scheduled calendar record. Run B and the Next12 meeting-type test verified the 15-minute Meet and Greet and 30-/45-minute consultations. |
> | 14 | Preserve and name existing booking during an edit | CLOSED LOCAL | Run A reported `The warning named Jordan SQL Fixture. Confirmation saved the availability change while preserving the booked time and status.` |
> | 15 | Audit entry | CLOSED LOCAL | Run A returned J's actual audit row for the edited window with `"operation":"UPDATE","previous_start":"09:00:00","updated_start":"10:00:00"`. |
> | 16 | Permission scoping | CLOSED LOCAL | Both synthetic actors' normal local calendar views returned their own different record IDs. Run A reported `The database denied advocate configuration access with 42501 and the UI stayed hidden.` |
> | 17 | Assigned task and combined My Work | CLOSED LOCAL | Run C rendered `1 Project task (Review project plan), 1 Booking follow-up (Prepare three-way call)`; Run D records assignee and task-source scoping. |
> | 18 | Meeting types and approved closer roster | DIAGNOSED-AND-OWNED | The Next12 clean database run verified distinct configured 30-/60-minute coaching, Meet and Greet 15, Consultation 30/45, and 50-minute private bookings, `pass 16 / fail 0 / skip 0`. Preview Scheduling and authorized staff access administration own the approved private roster, active fixture links and booker-relationship receipt. |
> | 19 | Outside-opening request | CLOSED LOCAL | Run B reported `"mode":"request","before":{"status":"requested","calendar":0,"todos":0}`. Run E rendered the separate request confirmation. |
> | 20 | Both host notification channels | DIAGNOSED-AND-OWNED | Run B created unread website and queued `native` push jobs for the same host. The source check below confirms host routing, visible website polling and the native app integration gap. The native app and push maintainer owns the authenticated preview registrar, approved native sender integration and synthetic device receipt for the corresponding website notice. |
> | 21 | Approval, calendar and follow-up | CLOSED LOCAL | Run B reported `"after":{"status":"scheduled","calendar":1,"todos":1},"approvalReplay":"same single calendar entry and follow-up"`. |
> | 22 | Equal-length prep boundary | CLOSED LOCAL | Run F rejected the inside start with `SLOT_TAKEN` and admitted the true 30- and 60-minute edges. The exact outcomes were 10:15 rejected and 10:30 admitted for the 30-minute case, 13:45 rejected and 14:00 admitted for the 60-minute case. |
> | 23 | Timed D10-A expiry and return path | CLOSED LOCAL | Run F reported `private.scheduling_booking_policy.request_auto_decline_minutes = 45` and `private.scheduling_expire_requests(): 2026-12-01T12:44:59.000Z -> 0 (requested), 2026-12-01T12:45:00.000Z -> 1 (auto_declined), repeat -> 0`. The mechanism's booker notice read `Pick an available time in the host's open blocks.`; the filtered application path produced instant choices and released the former request slot. [S12-5's separate timing fixture](https://github.com/eaglevisiondigital/revitalizedacademy/tree/codex/rva-sn12-5/docs/engineering/scheduling-next12) also preserved an already-approved appointment. |
> | 24 | Sign-out | HOSTED-ONLY | The standing package fixes normal sign-out in all managed fixture contexts and reload of protected routes. Run E's unchanged browser check was a local re-observation. |

> **18 CLOSED LOCAL, 2 HOSTED-ONLY, 4 DIAGNOSED-AND-OWNED.** Each matches the named Next12 disposition.

The Next13 one-pass continuation is `docs/engineering/scheduling-next13/s13-2-one-pass-verification.md` at `1eb21a949300ff679a3aaf8b15ae5422a61e9832`. Its scope follows. [S13-2 continuation][onepass]

> **MODE L.** The [standing S11-2 package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c0622a645d2a51bd04ff4b03dbda03ea82787637/docs/engineering/scheduling-next11/s11-2-one-pass-verification.md) remains the one ordered runbook. Carry its six start conditions, fixed inputs, 24 actions and evidence rows, and recording form through the [S12-2 continuation](https://github.com/eaglevisiondigital/revitalizedacademy/blob/bf2a9e0243da91758f25eb1b49df58c75b726c2b/docs/engineering/scheduling-next12/s12-2-one-pass-verification.md) and this round's updates. The exact candidate, designated hostname, step sequence and input sources are unchanged from Next12. This package is preparation for the first eligible hosted execution.

### S13-3 migration receipt and pinned SQL

The preview migration receipt's original opening and closure below establish the Next14 starting state. Preview Supabase administration owns ledger and catalog confirmation, any confirmed-unapplied migrations, and exact receipts after route restoration. [S13-3 receipt and provider form][schema]

> **MODE L: NOT PRODUCTION READY.** The nine verified SQL pairs are prepared. The preview apply and provider receipts are diagnosed-and-owned. The separate approved `public.appointments` index remains a named record gap.
> **Diagnosed-and-owned.** Managed Cloud Environment administration owns restoring the approved direct HTTPS route to `ferlxtisjxdvkjkgkqiy.supabase.co`, publishing the managed configuration and verifying an origin response on that route. This round records zero preview applies, provider receipts, hosted ledger or catalog reads, and hosted database controls.
> > The attachment calls for replacing an index on `public.appointments (start_at, client_id) WHERE deleted_at IS NULL` with `CREATE UNIQUE INDEX CONCURRENTLY`. The two pinned migrations contain neither that statement nor a reference to `public.appointments`.
> > **Named record gap:** the approved old index name, exact `DROP`, complete concurrent replacement SQL, migration filename or version, and paired rollback are absent from the inspected branches and packages. The R12-2 and R12-5 migration owners hold the source and must supply it or reconcile the separate index criterion with the shipped exclusion constraint. The evidence leaves open whether the underlying discrepancy originated in the record, in a file, or in packaging. The historical SF-2 catalog response `"configured_project_ref":null` and `"appointments":null,"appointment_indexes":[]` had no verified preview binding.

The test used `bash docs/engineering/scheduling-next13/s13-3-local-overlap/run-local-overlap.sh` and reported 5 pass / 0 fail / 0 skip on LOCAL isolated PostgreSQL. Its output follows. [S13-3 local database proof][schema]

```text
candidate_forward_blob_overlays=9
network=none port_bindings={} image=pgvector/pgvector@sha256:feb68f4f15446397d8cac7f4fe48fe4586de83160d1fc48b46283312d1a33966
restore_file_count=46
restore_exit=0
17.10 (Debian 17.10-1.pgdg12+1)|scheduling_bookings|<NULL>
scheduling_host_no_overlap|EXCLUDE USING gist (host_user_id WITH =, occupied WITH &&, logical_booking WITH <>)|gist|t|t
PASS first transaction inserted booking 00000000-0000-4000-8000-000000001311; commit withheld
PASS second transaction waited for first: Lock|transactionid|winner_blocks_loser=true
winning transaction committed
ERROR:  23P01: conflicting key value violates exclusion constraint "scheduling_host_no_overlap"
DETAIL:  Key (host_user_id, occupied, logical_booking)=(00000000-0000-4000-8000-000000001301, ["2030-01-03 14:30:00+00","2030-01-03 15:30:00+00"), scheduling:00000000-0000-4000-8000-000000001312) conflicts with existing key (host_user_id, occupied, logical_booking)=(00000000-0000-4000-8000-000000001301, ["2030-01-03 14:30:00+00","2030-01-03 15:30:00+00"), scheduling:00000000-0000-4000-8000-000000001311).
CONTEXT:  SQL statement "insert into private.scheduling_host_reservations(source,source_id,logical_booking,host_user_id,occupied)
    values (tg_table_name,existing_id,logical_id,host_id,tstzrange(occupied_start,occupied_end,'[)'))
    on conflict (source,source_id) do update
      set logical_booking=excluded.logical_booking,host_user_id=excluded.host_user_id,occupied=excluded.occupied"
PL/pgSQL function private.scheduling_sync_reservation() line 40 at SQL statement
SCHEMA NAME:  private
TABLE NAME:  scheduling_host_reservations
CONSTRAINT NAME:  scheduling_host_no_overlap
LOCATION:  check_exclusion_or_unique_constraint, execIndexing.c:879
PASS competing same-slot insert rejected; psql_exit=3
PASS same-host non-conflicting boundary accepted: 00000000-0000-4000-8000-000000001313
competing_slot_bookings|competing_slot_reservations|rejected_id_bookings|rejected_id_reservations|boundary_bookings|boundary_reservations
1|1|0|0|1|1
PASS rejected insert left neither a duplicate booking nor a reservation
summary: 5 pass / 0 fail / 0 skip
disposable_container_removed=rva-next13-s13-3-overlap
```

The S13-6 package confirms that the 18 SQL bodies and four pinned original blobs matched. The nine forward migrations and nine paired rollbacks carry forward unapplied. [S13-6 consolidation][consolidation] · [S13-6 release package][release]

> | Production migrations and rollbacks | The standing Next12 SQL package carries forward unchanged and unapplied. It contains nine forwards and nine paired rollbacks in dependency and reverse rollback order, with `18/18` exact candidate SQL bodies and `4/4` pinned original byte matches. The R12-2/R12-5 migration owners hold the separate `public.appointments` index, rollback and ordering gap. [Complete forward and rollback SQL][sql] · [Verification and source gap][schema] |

### S13-4 exact-head checks, publication, origin and binding

S13-6 records `The exact-source check-count reconciliation remains resolved.` Its source for the executed counts is Next12's S12-4 exact-head run. S13-4 independently read the workflow results and job steps and carried the prior exact-head execution. The commands and outputs follow. [S13-4 readiness][checks] · [S13-6 consolidated counts][consolidation]

> The PR head is unchanged from Next12. The following five LOCAL commands and outputs are carried from S12-4's run and S12-6's consolidation on candidate `93be693f7890cf553fb70293ca43dcef34361ead` and tree `453c3099beaba796ef7c94e0b80878cb7a4ad490`. Each command exited `0` in the S12-4 candidate worktree. The database and rollback commands used separate isolated loopback PostgreSQL 17.10 instances with pgvector 0.8.2. [Next12 execution record][checks] · [Next12 consolidation][next12]
>
> | Suite | S12-4 command | Quoted output |
> | --- | --- | --- |
> | Database | `RVA_TEST_PGHOST=127.0.0.1 RVA_TEST_PGPORT=25441 TZ=America/Chicago npm run test:backend` | `Restored live baseline + forward migrations into an empty local database.` `ℹ tests 282`, `ℹ pass 282`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 165039.231381` |
> | Focused frontend | `TZ=America/Chicago npm run test:scheduling` | `ℹ tests 124`, `ℹ pass 124`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 219709.060292` |
> | Edge | `deno test --allow-env --frozen --cached-only --config supabase/functions/deno.json tests/edge/` | `ok \| 40 passed \| 0 failed (561ms)`. Ignored: 0. |
> | Assessment | `node --test tests/assessment-person.cjs` | `ℹ tests 20`, `ℹ pass 20`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 227688.349147` |
> | Rollback | `RVA_TEST_PGHOST=127.0.0.1 RVA_TEST_PGPORT=25442 RVA_TEST_FILE=round12-scheduling-rules.test.cjs RVA_TEST_SCHEDULING_ROLLBACK=1 TZ=America/Chicago npm run test:backend` | `ℹ tests 14`, `ℹ pass 14`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 61094.280576`. `✔ rollback in a populated local database archives Round 12 records and restores legacy configuration` |
>
> A fresh `github_fetch_commit_workflow_runs` read on the candidate returned `46602393204 Backend and public regression gate: completed, success` and `46602393299 Assessment regression checks: completed, success`. `github_fetch_workflow_job_steps` returned `status: completed` and `conclusion: success` for `Run npm run test:scheduling`, `Run npm run test:backend`, `Run npm run build:production-vitality`, tracked JS syntax, frozen Deno check and frozen Deno Edge tests in job `142486620484`, and `Verify lead capture, all sections, and conditional pathways` in job `142486621126`. [Regression job][regression] · [Assessment job][assessment]
>
> GitHub confirms the open draft is conflict-free against live main, and the five standing suites are green on the exact head. S13-6 owns posting and verifying this round's MODE L proof on the draft description, the last criterion for the bundle's merge-ready state. [Draft PR #160][pr]

The older `dfc7290` deploy's stage failure remains diagnosed-and-owned at the transcript level. The exact failed command and first exception for both failed build IDs belong to the Netlify project maintainer in the provider build transcripts. The S13-4 publication and origin evidence follows. [S13-4 readiness][checks]

> GitHub `github_get_commit_combined_status` on the candidate returned the following separate status:
>
> ```json
> {"statuses":[{"context":"netlify/revitalizedacademy/deploy-preview","state":"failure","target_url":"https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa"}]}
> ```
>
> Netlify's site-scoped `get_deploy_for_site` returned these exact-head receipt fields. [Exact-head deploy][deploy]
>
> ```json
> {"id":"6b0e7d6e8dbb5c8f46eb8ffa","site_id":"ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06","build_id":"6b0e7d6e8dbb5c8f46eb8ff8","review_id":160,"branch":"codex/rva-r12-6","commit_ref":"93be693f7890cf553fb70293ca43dcef34361ead","context":"deploy-preview","state":"error","published_at":null,"error_message":"Failed during stage 'building site': Build script returned non-zero exit code: 2","updated_at":"2026-12-01T07:55:38.871Z","summary":{"status":"unavailable","messages":[]}}
> ```
>
> The exact candidate is unpublished. `/scheduling-build.json` awaits a published deploy at this head. The exact failed command and first exception are a build-transcript record gap for build `6b0e7d6e8dbb5c8f46eb8ff8`, owned by the Netlify project maintainer. The receipt gives the failing stage and exit number. [Exact-head deploy][deploy] · [Next12 binding evidence][checks]
>
> The historical failure for `dfc7290` stands closed with the same stage-level evidence and the corresponding build-transcript gap. The fresh site-scoped read returned the fields below. The Netlify project maintainer owns the exact failed command and first exception for build `6b0de8fe8b8f006bc8804f53`. [Historical deploy][historical] · [Next12 historical evidence][checks]
>
> ```json
> {"id":"6b0de8fe8b8f006bc8804f55","build_id":"6b0de8fe8b8f006bc8804f53","review_id":160,"commit_ref":"dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c","context":"deploy-preview","state":"error","published_at":null,"error_message":"Failed during stage 'building site': Build script returned non-zero exit code: 2"}
> ```

> The current site-scoped deploy read for the bundle's designated immutable origin, `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app`, returned the following scheduling-relevant identity fields:
>
> ```json
> {"id":"6b0c1f0ebd18819b88c1e767","review_id":92,"commit_ref":"af1070f8b969960141b0183fce98e1b403f8b9b2","context":"deploy-preview","state":"ready","published_at":null}
> ```
>
> Next12's consolidation records the owner and clearing action: “Scheduling Release Engineering owns reconciling and recording the approved immutable origin and matching marker once the actual PR #160 candidate publishes.” The record gap remains open for PR #160. [Origin deploy receipt][origin] · [Next12 consolidation][next12]

The preview project's Supabase publishable key is the Deploy Previews build binding. The S13-4 by-name evidence follows. S14-4's current team lookup found no matching variable name. The current site list returned `isError:true`, so the live site binding is unverified. [S13-4 key evidence][checks] · [S14-4 current readback][live-checks]

> The preview Supabase project's publishable key is the Netlify Deploy Previews build binding `RVA_R12_PREVIEW_PUBLISHABLE_KEY`. The candidate source read returned `command = "node scripts/build-scheduling-preview.cjs"` in `netlify.toml` and `supabaseKey:env.RVA_R12_PREVIEW_PUBLISHABLE_KEY` in `scripts/staging/config.cjs`. The live deploy record exposes the stage error and `published_at: null`. S12-4's name-only read recorded `{"listed":38,"matches":[]}` at the project and `No env var found matching key: RVA_R12_PREVIEW_PUBLISHABLE_KEY` at the team. Its separate Codex runtime by-name read recorded `ready`. [Candidate Netlify config][config] · [Candidate staging config][staging] · [Next12 binding evidence][checks]

### S13-5 D10 policy and copy-forward defect

The following 13 rows quote S13-5 at the recorded LOCAL and HOSTED PREVIEW surfaces. [S13-5 policy][policy]

> | Element and required surface | Evidence and closing |
> | --- | --- |
> | 1a. Instant open blocks, first come first served. LOCAL DB and HOSTED PREVIEW 8–10. | **Closed locally on carried evidence.** S12-5 reported `D10 accepts the first instant booking inside a host open block`. `instant` became `scheduled`, with one Calendar item and one follow-up, and a duplicate returned `SLOT_TAKEN`. The S13-3 receipt governs the hosted index-backed proof. |
> | 1b. Outside-hours requests land pending. LOCAL DB/UI and HOSTED PREVIEW 19. | **Closed locally on carried evidence.** S12-2 Run B returned `"mode":"request","before":{"status":"requested","calendar":0,"todos":0}`. S12-5 reported `request-mode selection and receipt stay distinct from a confirmed appointment`. |
> | 2a. Host decision and booker status. LOCAL DB/UI and HOSTED PREVIEW 19–21. | **Closed locally on carried evidence.** S12-2 Run B returned `"after":{"status":"scheduled","calendar":1,"todos":1},"approvalReplay":"same single calendar entry and follow-up"`. S12-5 recorded an approval at the deadline as `auto_declined`; its manual-decline fixture returned the slot with no Calendar item or follow-up. |
> | 2b. Website notice and native app push. LOCAL source/DB and HOSTED PREVIEW 20. | **Website and queue closed locally. Native sender and delivery diagnosed-and-owned.** S12-2 Run B recorded `website.status=unread`, `appPush.provider=native`, `appPush.status=queued` and `noTokenDevice=missing_push_token`, using the same host recipient for both deliveries. Candidate portal line 237 runs `window.setInterval(refreshVisible, 30_000)`. Registration RPC, recipient filter, and queue trigger are carried below. The native app and push integration maintainer owns the approved authenticated registrar and provider token protocol, queue dispatch integration, and a synthetic device delivery receipt matched to the website notice for the same request. The app client and provider integration are absent from the scheduling candidate. |
> | 2c. Manual 20–30 minute follow-up. LOCAL source. | **Closed as team practice on carried evidence.** The scoped S12-5 source search below returned no matching lines, exit `1`. The scheduler uses `private.scheduling_notify_request(booking,'scheduling_booking_request')` and has host decision and expiry paths. The booker's manual call or text remains team practice. |
> | 3. D10-A 45-minute auto-decline and the booker's return. LOCAL installed config/job/UI and HOSTED PREVIEW 23. | **Closed locally at the ruled value on carried evidence.** Installed `private.scheduling_booking_policy.request_auto_decline_minutes = 45` and `private.scheduling_request_timeout() = 45`. S12-2 Run F quoted `private.scheduling_expire_requests(): 2026-12-01T12:44:59.000Z -> 0 (requested), 2026-12-01T12:45:00.000Z -> 1 (auto_declined), repeat -> 0`. S12-5 independently reported `config=45; submitted=2026-12-01T09:48:43.000Z; deadline=2026-12-01T10:33:43.000Z; job before=0; at deadline=1; at second deadline=1` and `approved control=scheduled (one Calendar item, one follow-up)`. The scheduler job used its own stored deadline, and the booker notice said `Pick an available time in the host's open blocks.` The return link filtered to instant availability for the original host and purpose. Preview database administration owns the managed registration, firing and return readbacks. |
> | 4. Coach oversight, host toggle, and both founders' coach access. LOCAL DB/source and HOSTED PREVIEW 16. | **Closed locally on carried evidence.** S12-5 reported `D10 rejects ineligible bookers at the coach RPC, honors the coach toggle, and allows both founders` and `D10 grants a client an allowed call after verified membership and a current coach assignment`. Ending the assignment removed structural eligibility. The configured coach toggle changed scope and recorded an audit event. |
> | 5. Equal-length preparation default for every host. LOCAL SQL/DB and HOSTED PREVIEW 22. | **Closed locally on carried evidence.** Instant uses `greatest(purpose.duration_minutes, coalesce(w.buffer_before_minutes,purpose.buffer_before_minutes))`; request uses `greatest(purpose.duration_minutes,purpose.buffer_before_minutes)`. S11-5 rejected `10:15` with `SLOT_TAKEN` and admitted `10:30` for a 30-minute instant slot. It rejected `13:45` with `SLOT_TAKEN` and admitted `14:00` for a 60-minute request slot. S12-2 Run F carried both boundaries. |
> | 6a. Editable purpose types. LOCAL DB/UI and HOSTED PREVIEW 18. | **Closed locally on carried evidence.** S12-2 quoted confirmed durations of `coaching_30` 30, `coaching_60` 60, `meet_greet` 15, `consult_short` 30, `consult_long` 45 and founder-only `private_planning` 50. S12-5 carried the editable template finding and the `20261201075104_scheduling_meet_and_greet_default.sql` seed correction from 20 minutes to 15 for unedited purposes. |
> | 6b. Bookable closer population and control up the chain. LOCAL DB/source and HOSTED PREVIEW 18. | **Synthetic capability closed locally. Actual roster diagnosed-and-owned.** S12-5 reported `configured team host rosters can narrow across synthetic closer tiers` and `an explicitly provisioned Health Advocate can host without unrelated staff access`. Scheduling ownership and the authorized staff access administrator own the approved preview closer roster, identity matches, per-person booking permissions and preview readback. |
> | 6c. Monday–Saturday typical week. LOCAL UI/config and HOSTED PREVIEW 4. | **Closed locally.** The carried and branch regression both reported `Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date`. Week starts with day order `[1, 2, 3, 4, 5, 6, 0]`, while saved windows determine the actual days. |
> | 7a. Per-window timezone, max bookings, buffers, notice, horizon, and copy. LOCAL SQL/DB/UI and HOSTED PREVIEW 4–5. | **Carried locally for the persisted limits and diagnosed-and-fixed on this branch for copy-forward.** S12-5 reported `window-specific timezone, buffers, and capacity agree in listing and booking and keep conflicts by name`, `weekly notices and horizons replace inherited limits without turning ineligible openings into requests`, and `weekly and date-specific openings retain window limits, including zero, while closures omit them`. This round reproduced a different-zone copy shifting the window's clock and metadata at a DST boundary on PR #160. Branch commit `3ec357d48edcb0f90d5074f399c8816af6a7a2c9` closes that defect in local day and week copy tests only for the S13-5 branch. Scheduling Release Engineering owns carrying the change into the release candidate through the approved sequence and re-verifying the new exact head. |
> | 7b. Full purpose fields, future-only changes, named conflicts, audit, and capability without active windows. LOCAL SQL/DB/UI and HOSTED PREVIEW 3–7 and 14–16. | **Closed locally on carried evidence.** S12-5 reported `named conflict warning blocks silent edits, supports cancel and requires confirmation of a new conflict` and `founder can clone, deactivate and reactivate data-backed purposes`. The existing booking remained `scheduled` after acknowledgment, the affected `person_name` was surfaced, `scheduling_config_audit` received the change, and the empty-capability fixture listed `[]`. The form's verified fields cover duration, eligible hosts and bookers, required participants, meeting location/link, preparation, reminders, and follow-up tasks. |

Git shows `3ec357d48edcb0f90d5074f399c8816af6a7a2c9` as the direct child of the PR candidate and an ancestor of the published S13-5 branch head. `git merge-base --is-ancestor 3ec357d48edcb0f90d5074f399c8816af6a7a2c9 93be693f7890cf553fb70293ca43dcef34361ead` exited 1. The quoted diagnosed-and-fixed branch evidence stands on `codex/rva-sn13-5`. Scheduling Release Engineering owns carrying the fix into the approved release candidate and re-verifying that exact head. [S13-5 branch evidence][policy] · [Copy fix][copyfix]

> The earlier fixture expected the copied exception to have the founder's time zone even when the source used a different zone. That lost the window's own zone. Copying through a daylight transition that differs between the host and window zones also changed the opening's wall time. The added regression holds the founder in `America/Chicago` and copies a 09:00 `Europe/London` weekly opening through Chicago's daylight change. The ordinary save writes a dated opening. The week fixture separately verifies the `Asia/Tokyo` source's day offset relative to the host calendar. The focused check used the installed workspace dependencies and synthetic JSDOM form path.
>
> ```sh
> node --test --test-name-pattern='preserve each opening time zone' tests/staff-scheduling-setup.cjs
> ```
>
> ```text
> ✖ copy day and week preserve each opening time zone across different daylight transitions
> ℹ tests 1
> ℹ pass 0
> ℹ fail 1
> ℹ skipped 0
> actual: [ [ '2027-03-15T08:00:00.000Z', '2027-03-15T09:00:00.000Z', 'America/Chicago', 2 ] ]
> expected: [ [ '2027-03-15T09:00:00.000Z', '2027-03-15T10:00:00.000Z', 'Europe/London', 2 ] ]
> ```
>
> The fix in `portal/portal-scheduling-setup.js` translates each source endpoint by the selected calendar-day delta in the source window zone and writes that zone to the copied opening. It keeps the selected destination dates bounded in the host calendar and passes the window's booking controls through the existing copy helper. The new expectations preserve London's 09:00–10:00 and the source maximum of 2, and Tokyo's 01:00–02:00 and its source minimum notice of 45. The existing same-zone copy, zero-value limits, and daylight cases still pass.
>
> ```sh
> node --test tests/staff-scheduling-setup.cjs
> ```
>
> ```text
> ✔ weekly and date-specific openings retain window limits, including zero, while closures omit them
> ✔ copy day and week preserve local hours through daylight changes and leave the source in place
> ✔ copy day and week preserve each opening time zone across different daylight transitions
> ℹ tests 10
> ℹ pass 10
> ℹ fail 0
> ℹ skipped 0
> ```
>
> `npm run test:scheduling` on the S13-5 application code subsequently reported
>
> ```text
> ✔ copy day and week preserve each opening time zone across different daylight transitions (265.071054ms)
> ℹ tests 125
> ℹ pass 125
> ℹ fail 0
> ℹ skipped 0
> ```
>
> `git diff --exit-code 93be693f7890cf553fb70293ca43dcef34361ead 65651ca605bfc2c8376bf756be7c315c04864f39 -- portal supabase` returned exit `0` with no output, confirming the application and SQL equivalence for the carried S12-5 results. The branch fix itself changes only founder copy behavior and its regression coverage.
>
> The branch fix is a candidate prerequisite for the next release package. It has no migration changes. Hosted verification at the approved updated release candidate must still exercise the copied window controls.

The remaining policy requirements are quoted directly. [S13-5 policy][policy]

> Policy completeness still requires the exact-candidate hosted behavior, app device delivery, approved roster configuration and managed expiry evidence. It also requires carrying the locally verified copy fix into the release candidate and verifying that candidate. The S13-5 branch records the fix, and PR #160 retained the original tested head for the round's gate.

### S13-6 release package and David list

The release package is `docs/engineering/scheduling-next13/release-package.md` at `c797f8849df838603930ff6bd1525281eda8ceab`. Its paired SQL artifact is `docs/engineering/scheduling-next12/s12-3-production-migration-set.md` at `7c453ad845e21e6d75074579ae67104240e9c339`. The package records the locked November 26 production baseline and the unexecuted switch-over. [S13-6 release package][release] · [SQL and rollback payload][sql]

The Next13 David list is quoted below. Item 11 carries unchanged into Next14. [S13-6 David list][consolidation]

> Existing action-board item 11, added December 1, 2026 at approximately 02:31 CST and carried here as the same diagnosed-and-owned action.
>
> > 1. Open the revitalizedacademy project in Netlify.
> > 2. Under Builds > Deploy Previews, add the variable named exactly RVA_R12_PREVIEW_PUBLISHABLE_KEY, with the same preview publishable key value David entered in the Codex environment.
> > 3. Rebuild the PR #160 deploy preview.
> > 4. The published deploy receipt, with a matching /scheduling-build.json at the candidate head, is the evidence the gate has lifted.

## Next14 working base and remaining records

| Evidence | Starting state and owner |
| --- | --- |
| Exact candidate and live main | PR #160 draft `93be693f7890cf553fb70293ca43dcef34361ead` compared with `1c685b61afc511e24e4e410a9ade2608c8790c0c` at `18dcd66181b7578791d6327e08201fec1a2afe77`. S14-4 owns exact-head merge-readiness evidence. [PR #160][pr] |
| Preview host and origin | The bundle's designated host is `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app`. Provider identity associates it with PR #92. Scheduling Release Engineering owns recording the approved immutable PR #160 origin and matching build marker upon exact-head publication. [S13-4 origin evidence][checks] |
| Publication and preview key | Latest exact-head deploy `error` with `published_at:null`. David owns existing item 11. The Netlify project maintainer owns the exact failed command and first exception in each missing provider build transcript. [S14-2 gate][live-gate] · [S13-4 evidence][checks] |
| Preview route | Direct preview Supabase returned CONNECT 403 and exit 56. Managed Cloud Environment administration owns restoring the approved direct route and recording an origin response. [S14-2 opening gate][live-gate] |
| Preview migrations and pinned SQL | Zero preview applies and provider receipts. The prepared nine pairs, 18 exact SQL bodies and four pinned originals carry forward. The preview administrator owns provider ledger, apply, cron, and control evidence after access is restored. R12-2/R12-5 migration owners hold the separate appointments index forward and rollback record or an endorsed reconciliation. [S13-3 receipt][schema] |
| Local proof and one-pass package | The 24 quoted rows carry 18 CLOSED LOCAL, 2 HOSTED-ONLY and 4 DIAGNOSED-AND-OWNED. The designated preview fixture administrator owns founder Auth and role enrollment in the approved synthetic fixture record. Scheduling and authorized staff access administration own the actual closer roster and booker-relationship receipts. The native app and push integration maintainer owns the registrar, provider sender and same-request device delivery receipt. S14-2 owns the current continuation. [S13-2 remainder][local] · [S13-2 continuation][onepass] |
| D10 policy and time-zone copy | The 13 quoted policy rows carry the ruled 45-minute timer, local behavior and hosted dependencies. The copy fix is verified on S13-5 and absent from PR #160. Scheduling Release Engineering owns carrying it into the candidate. The historical exact wording on the next-ten-days and 90-day item belongs in the original scheduling task record with its submitter and DT. [S13-5 policy][policy] |
| Primary task | The inaccessible original Next13 task holds the standalone finish and per-handoff text, exact timing, and composer state. Its submitter and DT own that primary record. [Original Next13 task][task] |
| Release | The standing package is prepared and unapplied. S14-6 owns the carried release package and consolidated proof. The production switch-over remains a separate step requiring David's word after the readiness preconditions close. [S13-6 release package][release] |

[establishment]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/b545a441528f8e17690f2f783f43150a273c25ed/docs/engineering/scheduling-next13/s13-1-establishment.md
[gate]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/1eb21a949300ff679a3aaf8b15ae5422a61e9832/docs/engineering/scheduling-next13/s13-2-gate.md
[local]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/1eb21a949300ff679a3aaf8b15ae5422a61e9832/docs/engineering/scheduling-next13/s13-2-local-remainder.md
[onepass]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/1eb21a949300ff679a3aaf8b15ae5422a61e9832/docs/engineering/scheduling-next13/s13-2-one-pass-verification.md
[schema]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/ef55cfdfae0e363782b6e2f74e8d2c6b938d1d29/docs/engineering/scheduling-next13/s13-3-preview-migration-receipt.md
[checks]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/f8ccf5545077a04f5b53d57be7de91efa1827eda/docs/engineering/scheduling-next13/s13-4-merge-readiness.md
[policy]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/288ce706bb398985c12c9d6d2ebaafbf515d8d38/docs/engineering/scheduling-next13/s13-5-d10-booking-policy.md
[consolidation]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/c797f8849df838603930ff6bd1525281eda8ceab/docs/engineering/scheduling-next13/s13-6-consolidation.md
[release]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/c797f8849df838603930ff6bd1525281eda8ceab/docs/engineering/scheduling-next13/release-package.md
[task]: https://chatgpt.com/codex/tasks/6b0ea359-996c-83e9-b117-da9145bfc014
[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[comparison]: https://github.com/eaglevisiondigital/revitalizedacademy/commit/18dcd66181b7578791d6327e08201fec1a2afe77
[copyfix]: https://github.com/eaglevisiondigital/revitalizedacademy/commit/3ec357d48edcb0f90d5074f399c8816af6a7a2c9
[deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa
[live-gate]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/6a24cb23e48450ffc5272ba4f975b7767acf6989/docs/engineering/scheduling-next14/s14-2-gate.md
[live-checks]: https://github.com/eaglevisiondigital/revitalizedacademy/tree/41754e5ce737f9d46e5cd2ea9f367bfdc7e81ad1/docs/engineering/scheduling-next14
[sql]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md
[regression]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46602393204/job/142486620484
[assessment]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46602393299/job/142486621126
[historical]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0de8fe8b8f006bc8804f55
[origin]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0c1f0ebd18819b88c1e767
[next12]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/dedf5a59adb74759035ddb5ecf2eeb65ad9313b9/docs/engineering/scheduling-next12/s12-6-consolidation.md
[config]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/93be693f7890cf553fb70293ca43dcef34361ead/netlify.toml
[staging]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/93be693f7890cf553fb70293ca43dcef34361ead/scripts/staging/config.cjs
