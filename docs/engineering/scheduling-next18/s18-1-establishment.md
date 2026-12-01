# S18-1 Scheduling Next18 establishment

**MODE A at opening. NOT PRODUCTION READY.** The current PR #160 Netlify permalink served the exact-head build marker. The direct preview Supabase connection returned CONNECT 403. Next17 closed in MODE L.

| Item | Required surface before verification | Observed surface |
| --- | --- | --- |
| Next17 exact final reply, individual replies, timing and composer | Standalone Codex task | Direct task request refused. GitHub returned the committed handoff records and PR proof section. |
| Next17 heads, candidate, main, PR state and workflow runs | GitHub | Remote refs, PR metadata, workflow metadata and source blobs at the verified heads |
| Next17 local remainder, policy, SQL and copy proof | LOCAL records pinned to GitHub revisions | Source rows and recorded LOCAL execution at the indicated commits |
| Current Netlify build and Supabase route | HOSTED PREVIEW | Netlify metadata, exact permalink origin response and independent Supabase CONNECT refusal |
| Live production baseline | PRODUCTION Netlify metadata | Current published-deploy readback and exact provider deploy record |

## Next17 standalone task

The direct request used the following command. [Next17 task](https://chatgpt.com/codex/tasks/6b0ecfee-5320-83e9-8b14-45a29e191030)

```sh
curl -sS --connect-timeout 10 --max-time 15 -o "$record_response" -w 'HTTP %{http_code} CONNECT %{http_connect}\n' 'https://chatgpt.com/codex/tasks/6b0ecfee-5320-83e9-8b14-45a29e191030'
```

```text
HTTP 403 CONNECT 200
curl exit 0
Domain forbidden
```

**Diagnosed-and-owned.** The task submitter and DT hold the standalone final reply, six individual replies, exact times, complete David list and whether an unsent composer draft was present. The bundle attributes submission to DT at 07:47:29 CST and finish at 08:10 CST on December 1, 2026, after 22m 45s. The composer state remains unknown. An unsent draft supplies neither an authorization nor a gate receipt. The committed GitHub records below preserve the six work products and consolidated finish.

## Opening GitHub state

`git ls-remote origin 'refs/heads/codex/rva-sn17-*' refs/heads/main refs/heads/codex/rva-r12-6 refs/pull/160/head` and a separate `git ls-remote origin refs/pull/160/merge` returned the following refs. The first five handoff heads match the Next17 consolidation exactly. The sixth head is established by its live remote ref. A thread-only comparison remains within the standalone gap above. [Next17 consolidation][s17-6]

```text
a51a4f00c229375c6ad8835dae93aa49a1dcdc56	refs/heads/codex/rva-r12-6
772e352b8a6b2f4e383d48f6cfaa9adbe30d80eb	refs/heads/codex/rva-sn17-1
8ceea39dd11f51dd763ae3c35af8f6af60282026	refs/heads/codex/rva-sn17-2
f33ac99072a12052e648c4dacb686cce00d5f2d0	refs/heads/codex/rva-sn17-3
f83192d1dceb29b8ab086b49d2d15bfb7b1fc5c4	refs/heads/codex/rva-sn17-4
b1a693d0cb46c35830b2fe503182330df3c3b60d	refs/heads/codex/rva-sn17-5
f7ff36a8f4464ad8dea32dccf9b4a54b3d32ecf5	refs/heads/codex/rva-sn17-6
bb35770b986bfd8a01601103818adabda407f8ca	refs/heads/main
a51a4f00c229375c6ad8835dae93aa49a1dcdc56	refs/pull/160/head
```

GitHub Get PR Info returned the fields below. `git merge-base origin/main HEAD` returned `bb35770b986bfd8a01601103818adabda407f8ca`. `git rev-list --left-right --count origin/main...HEAD` returned `0    1` with tab separation. `git rev-parse 'HEAD^{tree}'` returned `d1ee1c3b790718c024e886c3056d1dbeced9d897`. The candidate was current and conflict-free at opening. [PR #160][pr]

```json
{"title":"R12-6 Scheduling release candidate and acceptance record","state":"open","draft":true,"merged":false,"mergeable":true,"head":"codex/rva-r12-6","head_sha":"a51a4f00c229375c6ad8835dae93aa49a1dcdc56","base":"main","base_sha":"bb35770b986bfd8a01601103818adabda407f8ca","merge_commit_sha":"166e9967497c2b3d8e5a0310fc26feb8df69dd32","updated_at":"2026-12-01T14:08:18Z"}
```

The draft description read back at 65,349 UTF-8 bytes with 1 Next17 proof section, matching S17-6's recorded readback. The opening description and Next17 section read as follows. [PR #160 description][pr]

> Integrates all six Round 12 scheduling handoffs and reconciles the production-line candidate with `main`. The PR remains a draft. The rollout keeps the established approval, preview proof, and production release steps.

> ### Scheduling Next Round 17 proof · MODE L
>
> **MODE L: NOT PRODUCTION READY**
>
> Hosted: **0/18 carried, 0/24 total**. All 24 were unrun. LOCAL remainder: **18 CLOSED LOCAL, 2 HOSTED-ONLY, 4 DIAGNOSED-AND-OWNED**.
>
> DT verified `RVA_R12_PREVIEW_PUBLISHABLE_KEY` in Netlify Builds > Deploy Previews only at 07:04 CST, under David's 06:57 approval. Item 11 is DONE. Ready deploy `6b0ec55d77d6525df715d7a1` served `{"head":"93be693f7890cf553fb70293ca43dcef34361ead","projectRef":"ferlxtisjxdvkjkgkqiy"}` per DT.
>
> Candidate `a51a4f00c229375c6ad8835dae93aa49a1dcdc56` is conflict-free against `bb35770`. LOCAL database/frontend/Edge/assessment/rollback: `282/0/0, 124/0/0, 40/0/0, 20/0/0, 14/0/0`.
>
> Current `6b0ed26456a14862ba9b02d2--revitalizedacademy.netlify.app`: `state:ready`, `published_at:null`. Direct marker and preview Supabase probes: `HTTP/1.1 403 Forbidden`, `curl: (56) CONNECT tunnel failed, response 403`, `connect=403 HTTP=000`. Curl exited 56. The current marker is unverified. David owns the preview allowlist and Publish. The Managed Cloud Environment admin owns the Supabase route. Production switch-over remains unexecuted. [Full proof and release package](https://github.com/eaglevisiondigital/revitalizedacademy/tree/88a2ec1b56ed95a15aaa6fe7690bcf96bddb9dd5/docs/engineering/scheduling-next17)

## Next17 committed handoff closings

S17-6 records the finish in its own words. [Next17 consolidation][s17-6]

> **MODE L: NOT PRODUCTION READY**

> The refreshed draft is conflict-free against current main and passed its five standing suites. The exact-head Netlify preview reports ready. Its immutable permalink refused direct CONNECT, so the current build marker and all 24 hosted steps remain unverified. Hosted accounting is **0/18 carried and 0/24 total**, with all 24 unrun. The LOCAL remainder is **18 CLOSED LOCAL, 2 HOSTED-ONLY, 4 DIAGNOSED-AND-OWNED**. [Draft PR][pr] · [Exact-head checks][candidate] · [Release package](release-package.md)

### S17-1 establishment

S17-1 records initial source and mode. [S17-1 establishment][s17-1]

> **MODE L.** S17-2 determined the opening mode from a direct refusal on the current PR #160 preview permalink. Hosted scheduling acceptance entered this round at **0/18 carried and 0/24 total**, with all 24 hosted steps unrun. The base recorded here is the opening state, before the S17-4 refresh.

### S17-2 gate

S17-2 records the refreshed provider identity, preview refusal, remaining action, and previous Supabase route result. [S17-2 gate][s17-2]

> MODE L, the hosted surface is NOT REACHABLE because the current Netlify preview permalink refused the direct connection with CONNECT 403 and returned HTTP 000.

> The required evidence surface for this check is HOSTED PREVIEW provider metadata and direct access to the provider's current immutable permalink. `git ls-remote origin refs/heads/codex/rva-r12-6 refs/pull/160/head` returned both refs at the same full SHA.
>
> ```text
> a51a4f00c229375c6ad8835dae93aa49a1dcdc56	refs/heads/codex/rva-r12-6
> a51a4f00c229375c6ad8835dae93aa49a1dcdc56	refs/pull/160/head
> ```
>
> Netlify Open Deployments listed the newest candidate-branch preview as `state: ready` with the matching immutable provider URL. Netlify Get Deploy returned the following fields.
>
> ```json
> {"id":"6b0ed26456a14862ba9b02d2","state":"ready","updated_at":"2026-12-01T13:58:14.417Z","error_message":null,"commit_ref":"a51a4f00c229375c6ad8835dae93aa49a1dcdc56","review_id":160,"branch":"codex/rva-r12-6","published_at":null,"context":"deploy-preview","links":{"permalink":"https://6b0ed26456a14862ba9b02d2--revitalizedacademy.netlify.app"},"deploy_source":"api"}
> ```
>
> The provider record exposes no variable-binding fields. The refreshed deploy's immutable permalink supersedes the opening permalink.
>
> ```sh
> curl --silent --show-error --max-time 15 --dump-header - --write-out '\nconnect=%{http_connect} HTTP=%{http_code}\n' 'https://6b0ed26456a14862ba9b02d2--revitalizedacademy.netlify.app/scheduling-build.json' 2>&1
> ```
>
> Curl exited 56 and returned the following.
>
> ```text
> HTTP/1.1 403 Forbidden
> content-length: 16
> content-type: text/plain
> date: Tue, 01 Dec 2026 13:58:23 GMT
> server: envoy
> connection: close
>
> curl: (56) CONNECT tunnel failed, response 403
>
> connect=403 HTTP=000
> ```
>
> No build receipt bytes were returned on the current head. David owns this action: “In your Codex environment settings for the revitalizedacademy environment, add the current PR #160 preview host (`6b0ed26456a14862ba9b02d2--revitalizedacademy.netlify.app`) to the allowed domains, and Publish”. The Managed Cloud Environment admin owns the independent Supabase route restoration. Hosted acceptance remains 0/18 carried and 0/24 total, with all 24 hosted steps unrun.

> ```sh
> curl --silent --show-error --max-time 15 --dump-header - --write-out '\nconnect=%{http_connect} HTTP=%{http_code}\n' 'https://ferlxtisjxdvkjkgkqiy.supabase.co/rest/v1/'
> ```
>
> Curl exited 56.
>
> ```text
> HTTP/1.1 403 Forbidden
> content-length: 16
> content-type: text/plain
> date: Tue, 01 Dec 2026 13:49:10 GMT
> server: envoy
> connection: close
>
> curl: (56) CONNECT tunnel failed, response 403
>
> connect=403 HTTP=000
> ```
>
> The Managed Cloud Environment admin owns restoring the direct preview Supabase route and confirming an origin response for `ferlxtisjxdvkjkgkqiy`. Hosted acceptance was unrun at this check and stands at 0/18 carried and 0/24 total.

### S17-3 migration receipt

S17-3 records the starting and closing migration surface. [S17-3 migration receipt][s17-3]

> **MODE L: NOT PRODUCTION READY.** Preview applies, ledger and catalog verification, and hosted database controls remain diagnosed-and-owned. The ordered nine migration pairs and the local index-backed rehearsal are ready for the release package. [Next16 migration receipt][prior] · [S17-2 direct route evidence][gate]

> | Approved preview binding, applies, receipts, ledger, installed catalog and test fixture controls | HOSTED PREVIEW on `ferlxtisjxdvkjkgkqiy` | HOSTED PREVIEW transport probe. Zero applies, zero provider receipts, zero ledger or catalog reads, and zero hosted database fixture runs. |

### S17-4 candidate and preview

S17-4 records the refreshed candidate and marker state. [S17-4 candidate record][s17-4]

> **MODE L: NOT PRODUCTION READY**. GitHub confirms the refreshed draft is conflict-free against live main. Netlify built the exact head. The direct preview request returned CONNECT 403 before any HTTP response, and hosted acceptance stands at **0/18 carried and 0/24 total**. [Draft PR][pr] · [Exact-head Netlify deploy][deploy]

> Netlify's Deploy Preview automation rebuilt PR #160 after the branch refresh. The Netlify connector's exact deploy lookup returned the fields below, and GitHub's combined status returned `"context":"netlify/revitalizedacademy/deploy-preview","state":"success"`. Netlify's provider state for this preview is `ready` with `published_at:null`. [Exact-head Netlify deploy][deploy] · [Candidate status][refresh]
>
> ```json
> {"id":"6b0ed26456a14862ba9b02d2","build_id":"6b0ed26456a14862ba9b02d0","state":"ready","commit_ref":"a51a4f00c229375c6ad8835dae93aa49a1dcdc56","review_id":160,"branch":"codex/rva-r12-6","context":"deploy-preview","published_at":null,"updated_at":"2026-12-01T13:58:14.417Z","error_message":null,"links":{"permalink":"https://6b0ed26456a14862ba9b02d2--revitalizedacademy.netlify.app"}}
> ```
>
> S17-2 probed that immutable host directly at 07:58:23 CST. Its `/scheduling-build.json` request returned these lines. The origin body and matching head remain unverified, with the route diagnosed-and-owned on S17-2's evidence. David owns adding the exact host to the revitalizedacademy environment's allowed domains and publishing that environment configuration. Scheduling Release Engineering owns recording the marker match on the restored direct route. [S17-2 gate and final proof][gate]
>
> ```text
> HTTP/1.1 403 Forbidden
> curl: (56) CONNECT tunnel failed, response 403
> connect=403 HTTP=000
> curl exit 56
> ```
>
> S17-1 preserved the origin mismatch at the Next16 finish. The formerly designated immutable host's provider receipt identifies PR #92 and commit `af1070f8b969960141b0183fce98e1b403f8b9b2`. Its established closing is “Scheduling Release Engineering owns reconciling and recording the approved immutable origin and matching marker once the actual PR #160 candidate publishes.” The new provider record identifies the correct review and head. The environment restriction still blocks the matching marker portion. [S17-1 establishment][establishment] · [Former origin record][origin]

### S17-5 policy and copy

S17-5 records the candidate and copy-repair responsibility. Its fourteen D10 rows and exact copy proof are below. [S17-5 policy][s17-5]

> The PR #160 candidate reviewed for this handoff is `a51a4f00c229375c6ad8835dae93aa49a1dcdc56`, based on `bb35770b986bfd8a01601103818adabda407f8ca`. GitHub read-back returned `a51a4f00c229375c6ad8835dae93aa49a1dcdc56` for both `refs/heads/codex/rva-r12-6` and `refs/pull/160/head`. The next16 policy record was read from GitHub branch `codex/rva-sn16-5` at `c61e13e5b84333d29e5ce055818c1d1294ee72a6`. The record below carries its completed local rows, verifies source continuity on the refreshed candidate, and contains a fresh availability-copy differential. [S16-5 policy table](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c61e13e5b84333d29e5ce055818c1d1294ee72a6/docs/engineering/scheduling-next16/s16-5-d10-booking-policy.md)



### S17-6 release package

S17-6 reissued `docs/engineering/scheduling-next17/release-package.md` with exact SQL and rollback links. [Next17 release package][release]

> Hosted acceptance is **0/18 carried and 0/24 total**, with every hosted step unrun. The LOCAL remainder is **18 CLOSED LOCAL, 2 HOSTED-ONLY and 4 DIAGNOSED-AND-OWNED**. The refreshed draft passed its standing checks. Release still requires the named hosted, integration and production package receipts. [Consolidation](s17-6-consolidation.md) · [Next16 release package][next16]

> | Production SQL and rollback | Nine exact forward SQL files and nine reverse-order pairs are verified, packaged and **unapplied**. S17-3 matched 18/18 candidate bodies including final newlines and 4/4 original pinned blobs. SQL files and dependency order carry forward byte for byte. The R12-2/R12-5 migration owners hold the independent concurrent `public.appointments` index, dependency and rollback gap. [Full SQL bodies][sql] · [Ordered pairs, checksums and owned gap][migration] |

## Final Next17 checks and provenance

S17-4's suite table and independent local execution rows follow. These are Next17 receipts at exact candidate `a51a4f0`. GitHub separately read back those historical workflow runs. [S17-4 checks][s17-4] · [Regression run][regression] · [Assessment run][assessment]

> The checkout tree for each run was `d1ee1c3b790718c024e886c3056d1dbeced9d897`. GitHub Actions runs `46662027301` and `46662027263` returned `"status":"completed","conclusion":"success"`, and each checkout log quoted comparison `166e9967497c2b3d8e5a0310fc26feb8df69dd32`. [Backend and public regression][regression] · [Assessment][assessment]
>
> | Suite | Surface and run | Command and quoted output | Pass / fail / skip |
> | --- | --- | --- | --- |
> | Database | GitHub Actions job `142693883559`, isolated PostgreSQL | `npm run test:backend`. `Restored live baseline + forward migrations into an empty local database.` `ℹ tests 282`, `ℹ pass 282`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 80242.223607`. | 282 / 0 / 0 |
> | Scheduling frontend | GitHub Actions job `142693883559` | `npm run test:scheduling`. `ℹ tests 124`, `ℹ pass 124`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 104345.567749`. | 124 / 0 / 0 |
> | Edge | LOCAL at `a51a4f00`; GitHub Actions job `142693883559` also green | `deno test --allow-env --frozen --config supabase/functions/deno.json tests/edge/`. `running 16 tests from ./tests/edge/production_client_lifecycle_test.ts`, `running 24 tests from ./tests/edge/vitality_resume_test.ts`, `ok \| 40 passed \| 0 failed (964ms)`. | 40 / 0 / 0 |
> | Assessment | GitHub Actions job `142693883573` with isolated dependencies | `node --test tests/assessment-person.cjs`. `# tests 20`, `# pass 20`, `# fail 0`, `# skipped 0`, `# duration_ms 148783.794548`. | 20 / 0 / 0 |
> | Rollback rehearsal | LOCAL at `a51a4f00` on a disposable PostgreSQL 17 database | `RVA_TEST_PGHOST=127.0.0.1 RVA_TEST_PGPORT=25443 RVA_TEST_FILE=round12-scheduling-rules.test.cjs RVA_TEST_SCHEDULING_ROLLBACK=1 TZ=America/Chicago npm run test:backend`. `✔ rollback in a populated local database archives Round 12 records and restores legacy configuration (105.246563ms)`. `ℹ tests 14`, `ℹ pass 14`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 93634.603917`. | 14 / 0 / 0 |
>
> GitHub Actions job `142693883559` reported the production locked-input guard, JavaScript syntax, Deno type check and Edge tests each completed with success. The hosted preview status and all standing check results are attached to the draft's refreshed tree. S17-6 carries the round proof state into the draft description. [Backend and public regression][regression]
>
> Three independent LOCAL runs at verified HEAD `a51a4f00c229375c6ad8835dae93aa49a1dcdc56` also returned exit 0.
>
> | Command | Quoted output |
> | --- | --- |
> | `RVA_TEST_PGHOST=127.0.0.1 RVA_TEST_PGPORT=25443 TZ=America/Chicago npm run test:backend` | `Restored live baseline + forward migrations into an empty local database.` `ℹ tests 282`, `ℹ pass 282`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 231512.559476`. |
> | `TZ=America/Chicago npm run test:scheduling` | `ℹ tests 124`, `ℹ pass 124`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 313390.872327`. |
> | `TZ=America/Chicago node --test tests/assessment-person.cjs` | `ℹ tests 20`, `ℹ pass 20`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 318775.759912`. |
>
> The two LOCAL database commands targeted loopback PostgreSQL on the dedicated disposable container using the CI's `pgvector/pgvector:0.8.2-pg17` image. A containerized `psql` client read the local fixture files. Both runs used the backend harness's newly created local databases.

```json
[{"id":46662027301,"name":"Backend and public regression gate","status":"completed","conclusion":"success"},{"id":46662027263,"name":"Assessment regression checks","status":"completed","conclusion":"success"}]
```

```json
[{"context":"netlify/revitalizedacademy/deploy-preview","state":"success"}]
```

The final counts resolve the attachment's interim database status. Database was 282 / 0 / 0, scheduling frontend 124 / 0 / 0, Edge 40 / 0 / 0, assessment 20 / 0 / 0 and rollback 14 / 0 / 0. S17-4's independent LOCAL execution and GitHub Actions jobs have distinct durations and run provenance. The standalone task wording remains with its record owners.

## Next17 local remainder

The exact source rows preserve opening and closing states, hosted accounting, LOCAL evidence and owners. Runs A–F refer to the reports linked in S17-2's record. [S17-2 remainder and original runs][remainder]

```text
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
```

The concurrent rehearsal ran at initial refresh `6e185a3c215ca2a8b8c21e662fe76e2a1efb3c85`. S17-3 found identical migration and rollback inputs at final `a51a4f0`, with `M tests/post-logout-module-guards.cjs` as the only changed path. [S17-3 execution and source comparison][s17-3]

> ERROR:  23P01: conflicting key value violates exclusion constraint "scheduling_host_no_overlap"
> PASS pending bookings|same-slot reservations|rejected bookings|rejected reservations|adjacent reservations=1|1|0|0|1
> summary: 5 pass / 0 fail / 0 skip
> migration_and_rollback_diff_exit=0

### One-pass package and remaining needs

S17-2 issued `docs/engineering/scheduling-next17/s17-2-one-pass-verification.md` at `8ceea39dd11f51dd763ae3c35af8f6af60282026`. Its introduction and start conditions give the exact remaining needs and owners. [Next17 one-pass package][onepass]

> **MODE L.** The [S16-2 package][next16] carries the standing [fixed inputs][inputs] and [24 ordered action and evidence rows][ordered]. This continuation updates the PR #160 commit and provider-host checks, replaces the Step 10 migration dependency, and records the current route and receipt owners. The fixture assignments, actions, input values, selection rules and evidence requirements come from the committed package. Use this record with those sections. [24-row local remainder](s17-2-local-remainder.md)

> 1. Re-read draft PR #160, the Netlify provider record for its live head and the direct build receipt immediately before proof. At the opening check, GitHub reported candidate `93be693f7890cf553fb70293ca43dcef34361ead` against main `bb35770b986bfd8a01601103818adabda407f8ca`. Netlify Get Deploy identified `6b0ec55d77d6525df715d7a1` at that head and the immutable review-160 permalink `https://6b0ec55d77d6525df715d7a1--revitalizedacademy.netlify.app`. That permalink superseded the prior package's designated origin at the opening check and was subsequently replaced by the refreshed deploy above. The record returned `state: ready` and `published_at: null`. The direct receipt check returned CONNECT 403, HTTP 000, and curl exit 56. [Opening provider record and route output](s17-2-gate.md)
> 2. Record the full candidate SHA, deploy ID, review ID, context, approved immutable HTTPS permalink and publication evidence. Require publication of that exact commit for PR `160` in context `deploy-preview`, plus direct HTTP 200 for `/scheduling-build.json` on the provider's current permalink with the matching full `head` and `projectRef: ferlxtisjxdvkjkgkqiy`. If the candidate or permalink has changed, record the new provider identity and the reason before continuing. If the record or marker is unavailable or disagrees, stop and quote the observed prerequisite. Scheduling Release Engineering owns exact-head publication and marker reconciliation. For CONNECT 403 on the provider's current immutable host, David owns adding that exact hostname and publishing the Codex environment settings. No other origin substitutes for it.
> 3. Require direct preview Supabase access to `ferlxtisjxdvkjkgkqiy.supabase.co`. The [gate check](s17-2-gate.md#direct-preview-supabase-probe) returned `curl: (56) CONNECT tunnel failed, response 403`, CONNECT 403 and HTTP 000. The Managed Cloud Environment admin owns restoring the direct route and verifying an origin response. Then run the standing preflight on the eligible exact checkout: `node scripts/staging/r12-acceptance.cjs --check-preview "$PREVIEW_ORIGIN" "$CANDIDATE_SHA"`. Require `NET-01 PASS` and `NET-02 PASS` for the exact approved origin, isolated preview project and synthetic payments before fixture sign-in.
> 4. Read the exact-project Auth, role and isolation receipts from the approved private fixture store. The designated preview fixture administrator owns the receipts, and Preview Scheduling and authorized staff access administration own the private closer roster, availability and eligible relationships. Use fresh anonymous, J, E, A and B contexts, plus approved closer fixtures where required. Resolve the fixture IDs and seed readback using the table below. Use approved synthetic recipients and devices.
> 5. For Step 10 use the [S17-3 migration receipt][migration] and preview migration ledger. Full acceptance requires provider apply receipts and database exclusion or index readback, a submitted ordinary conflict rejected as `SLOT_TAKEN`, one surviving booking and zero duplicates. If the receipt closes diagnosed-and-owned and the ordinary hosted surface rejects a submitted conflict, quote the response code, actual result and surviving count, then record `FAIL — surface rejection observed, index-backed protection unproven` with the applicable S17-3 owner. If the ordinary UI clears the stale slot before submission, capture the exclusion and record the ordinary conflict response as unrun.
> 6. For Step 20 capture both channels for the same approved synthetic request and intended host J. Record the website route, status and notice ID and the matching native push delivery and synthetic device receipt identifiers. With one demonstrated channel, record FAIL. The native app and push maintainer owns the approved app registrar, native sender integration and matching receipt. [Step 20 local evidence](s17-2-local-remainder.md#step-20-source-verification)
> 7. For Step 23, D10-A rules `private.scheduling_booking_policy.request_auto_decline_minutes = 45`. Record the request ID, UTC creation and deadline, the scheduler's processing evidence, resulting `auto_declined` timestamp and the booker's rendered return to open blocks. Observe elapsed time or use a named authorized scheduler or time-control surface for that fixture. Require the scheduler's own timing evidence and the rendered return. Record missing evidence as FAIL with its reason.

## Next17 D10 policy

S17-5 reissued the fourteen source rows below, including the distinct LOCAL and HOSTED PREVIEW evidence for each item. [S17-5 policy table][s17-5]

> | Element and designated surface | Quoted evidence and closing |
> | --- | --- |
> | 1a. Instant open blocks, first come first served. **LOCAL** isolated DB. **HOSTED PREVIEW** steps 8–10. | **Closed locally, carried.** S12-5's `D10 accepts the first instant booking inside a host open block` yielded `instant`, `scheduled`, one Calendar entry and one follow-up. The duplicate returned `SLOT_TAKEN`. S17-3 recorded the separate local contention proof and the route-blocked hosted index receipt. [S17-3 receipt](https://github.com/eaglevisiondigital/revitalizedacademy/tree/f82a5278fda6d148523f9815954e6ab6e9716378/docs/engineering/scheduling-next17) |
> | 1b. Outside-hours request remains pending. **LOCAL** isolated DB and UI. **HOSTED PREVIEW** step 19. | **Closed locally, carried.** S12-2 run B recorded `"mode":"request","before":{"status":"requested","calendar":0,"todos":0}`. The UI check reported `request-mode selection and receipt stay distinct from a confirmed appointment`. |
> | 2a. Host approval and booker state. **LOCAL** isolated DB and UI. **HOSTED PREVIEW** steps 19–21. | **Closed locally, carried.** Run B recorded `"after":{"status":"scheduled","calendar":1,"todos":1},"approvalReplay":"same single calendar entry and follow-up"`. S12-5 recorded `late approval=auto_declined`. Its manual decline released the slot with zero Calendar and follow-up rows. |
> | 2b. Host website notification and native app push. **LOCAL** source and isolated DB. **HOSTED PREVIEW** step 20. | **Website and native queue closed locally, carried. Native delivery diagnosed-and-owned.** Run B recorded `website.status=unread`, `appPush.provider=native`, `appPush.status=queued`, and `noTokenDevice=missing_push_token`, with both channels addressed to the same host. The portal refreshes using `window.setInterval(refreshVisible, 30_000)`. The native app and push integration maintainer owns the authenticated app registrar, approved provider and token contract, queue sender, and delivered device receipt paired with that request's website notice. |
> | 2c. Manual 20–30 minute follow-up. **LOCAL** source. | **Closed as team practice, carried.** The S12-5 and S15-5 source searches exited `1` with zero matches for `manual follow.?up\|20.?30.minute(s)?\|20 to 30 minute(s)?\|call or text`. The booking path calls `private.scheduling_notify_request(booking,'scheduling_booking_request')`. The system performs host decisions and scheduled expiry. |
> | 3. D10-A at 45 minutes, with return to open availability. **LOCAL** forward configuration, installed-job fixture and UI. **HOSTED PREVIEW** step 23. | **Configuration and mechanism closed locally, carried.** The named setting `private.scheduling_booking_policy.request_auto_decline_minutes` and `private.scheduling_request_timeout()` both returned `45`. The installed `private.scheduling_expire_requests()` job returned `2026-12-01T12:44:59.000Z -> 0 (requested), 2026-12-01T12:45:00.000Z -> 1 (auto_declined), repeat -> 0` in run F. The notice said `Pick an available time in the host's open blocks.` The link selected that host and purpose's instant slots. Preview database administration owns a managed registration, timing and return-path receipt once its direct route is restored. |
> | 4. Coach oversight, host toggle and both founders' access to any coach. **LOCAL** isolated DB and source. **HOSTED PREVIEW** step 16. | **Closed locally, carried.** S12-5 recorded `D10 rejects ineligible bookers at the coach RPC, honors the coach toggle, and allows both founders` and `D10 grants a client an allowed call after verified membership and a current coach assignment`. Ending the relationship revoked eligibility. The toggle left an audit event. |
> | 5. Equal-length minimum prep buffer for every host. **LOCAL** SQL and isolated DB. **HOSTED PREVIEW** step 22. | **Closed locally, carried.** Run F and S11-5 rejected a 30-minute instant fixture at `10:15` with `SLOT_TAKEN` and accepted `10:30`. They rejected a 60-minute request fixture at `13:45` with `SLOT_TAKEN` and accepted `14:00`. The active window SQL uses `greatest(purpose.duration_minutes, coalesce(w.buffer_before_minutes,purpose.buffer_before_minutes))` for instant mode and `greatest(purpose.duration_minutes,purpose.buffer_before_minutes)` for requests. |
> | 6a. Editable meeting types. **LOCAL** isolated DB and UI. **HOSTED PREVIEW** step 18. | **Closed locally, carried.** S12-2 recorded confirmed `coaching_30` at 30, `coaching_60` at 60, `meet_greet` at 15, `consult_short` at 30, `consult_long` at 45 and a founder-only custom `private_planning` at 50. `20261201075104_scheduling_meet_and_greet_default.sql` applies 15 minutes to the untouched seed and retains edited durations. |
> | 6b. Bookable closers and increasing roster control up the chain. **LOCAL** synthetic isolated DB and source. **HOSTED PREVIEW** step 18. | **Synthetic capability closed locally, carried. Actual roster diagnosed-and-owned.** S12-5 recorded `configured team host rosters can narrow across synthetic closer tiers` and `an explicitly provisioned Health Advocate can host without unrelated staff access`. Scheduling ownership and the authorized staff access administrator own the actual closer roster and relationships, identity mapping, scoped permissions and approved preview read-back. |
> | 6c. Typical Monday–Saturday availability. **LOCAL** UI and configuration. **HOSTED PREVIEW** step 4. | **Closed locally, carried.** S12-5 reported `Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date`. The control orders weekdays `[1, 2, 3, 4, 5, 6, 0]`. A host's saved windows determine open days. |
> | 7a. Per-window time zone, maximum bookings, buffers, minimum notice, horizon and copying. **LOCAL** SQL, isolated DB and founder form. **HOSTED PREVIEW** steps 4–5. | **Persisted controls closed locally, carried. Copy diagnosed-and-fixed on the handoff and diagnosed-and-owned for the refreshed candidate.** S12-5 recorded `window-specific timezone, buffers, and capacity agree in listing and booking and keep conflicts by name`, `weekly notices and horizons replace inherited limits without turning ineligible openings into requests`, and `weekly and date-specific openings retain window limits, including zero, while closures omit them`. See the availability copy evidence below. |
> | 7b. Full purpose fields, future-only changes, named conflicts, audit and capability with no windows. **LOCAL** SQL, isolated DB and UI. **HOSTED PREVIEW** steps 3–7 and 14–16. | **Closed locally, carried.** S12-5 reported `named conflict warning blocks silent edits, supports cancel and requires confirmation of a new conflict` and `founder can clone, deactivate and reactivate data-backed purposes`. The fixture surfaced `person_name`, kept the booking `scheduled`, inserted `scheduling_config_audit` and returned `[]` with no windows. The purpose fields covered duration, eligible hosts, permitted bookers, participants, location or link, preparation, reminders and follow-up to-dos. |
> | Recorded task assignment scope. **LOCAL** UI. **HOSTED PREVIEW** steps 11–12 and 17. | **Closed locally, carried.** S12-5 reported `booked appointment renders in calendar list and Scheduled board for authorized staff and advocate` and `owner assigns a board task; advocate sees both sources in My Work and moves assigned tasks`. |

### Availability-copy defect

S17-5's copy failure, observed values and repair provenance follow. [S17-5 copy differential][s17-5-copy]

> The next16 branch `codex/rva-sn16-5` at `c61e13e5b84333d29e5ce055818c1d1294ee72a6` carried repair commit `fb9e9722347862352cf5f214cb360a9abf802827`. It recorded **copy diagnosed-and-fixed on the handoff and diagnosed-and-owned for the live candidate**, with 13/0/0 focused and 128/0/0 scheduling tests. This section verifies against the refreshed candidate with a separate fixture.
>
> The synthetic Chicago host selects March 27, 2027, containing a Lord Howe window at 01:35–01:45 on March 28 in its own zone. Copying to the Chicago April 3 selection places the window in Lord Howe's subsequent 30-minute repeated hour. The expected UTC interval is 14:35Z–15:15Z on April 3. The copy must retain `Australia/Lord_Howe`, maximum bookings `2`, minimum notice `0`, and the original source row. This exercises the date boundary, repeated fractional-hour offset and explicit zero setting together.
>
> S17-4 replaced the initial refresh `6e185a3c215ca2a8b8c21e662fe76e2a1efb3c85` with its final exact local revision. The intervening diff was `M tests/post-logout-module-guards.cjs`. The fixture below was executed against each revision. At refreshed candidate `a51a4f00c229375c6ad8835dae93aa49a1dcdc56`, the original scheduling setup blob `cb58480b7faac76f9cc3539f9678ffb55340cdef` still handles both endpoints in the host's zone. From that candidate's worktree, this handoff ran the new fixture with the setup harness and its unchanged source path.
>
> ```text
> NODE_PATH=/workspace/revitalizedacademy/node_modules node --test --test-name-pattern='half-hour repeated window boundary' /workspace/work/s17-5-evidence/lord-howe-test.cjs
> exit 1
> ✖ availability copy keeps the host-day selection and a half-hour repeated window boundary
> ℹ tests 1
> ℹ pass 0
> ℹ fail 1
> ℹ skipped 0
> actual:   ['2027-04-03T14:35:00.000Z','2027-04-03T14:45:00.000Z','America/Chicago',2,0]
> expected: ['2027-04-03T14:35:00.000Z','2027-04-03T15:15:00.000Z','Australia/Lord_Howe',2,0]
> ```
>
> The source repair uses the opening's `row.time_zone || zone`, shifts within that wall clock, and clips the shifted interval to the destination day. Its exact port is `d4b82d8bb00321b90414a25496168979a2352c1b` on `codex/rva-sn17-5`. The new case is committed in `c820ed5aaa07a0ae6c195727502e3ca57ee946ba`. The fixture is the test whose name includes `half-hour repeated window boundary` in `tests/staff-scheduling-setup.cjs` at that commit.
>
> ```text
> git diff --exit-code fb9e972 -- portal/portal-scheduling-setup.js
> exit 0, empty stdout
> git diff --exit-code a51a4f0 -- supabase
> exit 0, empty stdout
>
> NODE_PATH=/workspace/revitalizedacademy/node_modules node --test tests/staff-scheduling-setup.cjs
> exit 0
> ✔ copy day and week preserve each opening time zone across different daylight transitions
> ✔ copying an opening into a repeated local hour keeps both endpoints and booking controls
> ✔ copy preview and save preserve wall time across the opening zone clock change
> ✔ mixed-zone copying preserves the existing window past the destination day boundary
> ✔ availability copy keeps the host-day selection and a half-hour repeated window boundary
> ℹ tests 14
> ℹ pass 14
> ℹ fail 0
> ℹ skipped 0
> ```
>
> The following application-facing policy regression was run on `c820ed5aaa07a0ae6c195727502e3ca57ee946ba`, including the new fixture. S17-4 owns the standing full-suite result on the exact PR candidate.
>
> ```text
> NODE_PATH=/workspace/revitalizedacademy/node_modules node --test tests/advocate-booking.cjs tests/round12-calendar-and-project-tasks.cjs tests/rva-r12-scheduling-session.cjs tests/staff-availability-board.cjs tests/staff-scheduling-setup.cjs tests/staff-session-runtime.cjs tests/post-logout-module-guards.cjs
> exit 0
> ✔ availability copy keeps the host-day selection and a half-hour repeated window boundary
> ℹ tests 51
> ℹ pass 51
> ℹ fail 0
> ℹ skipped 0
> ```
>
> **Refreshed candidate remainder.** Scheduling Release Engineering owns approved integration of the repair into PR #160, followed by the exact-head checks and hosted copy acceptance. The repair closed on this handoff's local surface.

At Next18 opening, `git merge-base --is-ancestor d4b82d8bb00321b90414a25496168979a2352c1b HEAD` exited 1 and `git diff --name-status HEAD origin/codex/rva-sn17-5 -- portal/portal-scheduling-setup.js` returned `M    portal/portal-scheduling-setup.js` with tab separation. The opening candidate gap is diagnosed-and-owned by Scheduling Release Engineering for integration and hosted acceptance.

## Next17 preview migration and pinned SQL

The LOCAL SQL check exited 0 and recorded these lines. [S17-3 byte verification and ordered package][s17-3]

```text
Candidate/main SQL diff: 9 forward additions, 9 paired rollback additions
Standing Next12 package: 18/18 SQL bodies match candidate Git blobs, including final newlines
Pinned R12-2 and R12-5 forward and rollback blobs: 4/4 exact bytes
Candidate package bodies containing public.appointments: 0/18
```

> SF-2 recorded the discrepancy this way. [SF-2 receipt][sf2]
>
> > The attachment calls for replacing an index on `public.appointments (start_at, client_id) WHERE deleted_at IS NULL` with `CREATE UNIQUE INDEX CONCURRENTLY`. The two pinned migrations contain neither that statement nor a reference to `public.appointments`.
>
> **Named record gap.** The R12-2 and R12-5 migration owners hold the approved old index identity and drop SQL, exact concurrent replacement SQL, migration version and dependencies, and paired rollback or an approved written reconciliation with the shipped reservation exclusion. The record belongs on the R12-2 or R12-5 migration line and in the preview receipt. The available criterion is quoted above. The 18 verified bodies carry the shipped scheduling guard and contain zero references to the separately chartered relation. [Next16 source gap][prior]

The nine forward statements and paired reverse-order rollbacks stay packaged and unapplied. Preview applies, receipts, ledger queries, catalog queries and hosted fixtures begin at zero recorded. The authorized preview Supabase administrator owns confirming exact-project state on the restored route.

## Historical origin and production scheduling overlay

S17-1 preserved the earlier PR #92 provider identity and owner wording as follows. [S17-1 origin record][s17-1]

> Next15 recorded this provider identity for the designated immutable origin `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app`. Its closing stands as quoted. “Scheduling Release Engineering owns reconciling and recording the approved immutable origin and matching marker once the actual PR #160 candidate publishes.” [Next15 origin closing][next15] · [Origin deploy receipt][origin]

> ```json
> {"id":"6b0c1f0ebd18819b88c1e767","review_id":92,"commit_ref":"af1070f8b969960141b0183fce98e1b403f8b9b2","context":"deploy-preview","state":"ready","published_at":null}
> ```

Next17's provider record identified PR #160 at the refreshed candidate and its direct marker request returned no origin bytes. The Next18 marker below closes the review, commit and permalink match on the current preview.

S17-4 diagnosed the production scheduling overlay using the LOCAL build inputs. [S17-4 production artifact collision][s17-4]

> The main builder's local no-input guard exited 1 with `Error: RVA_LOCKED_STATIC_DIR is required.` `git diff --exit-code bb35770 HEAD -- scripts/build-production-vitality.cjs` exited 0. The historical scheduling release helper ran with the refreshed head and a disposable target and exited 1 at `git merge-base --is-ancestor 8dc2e5bb64fd6294c07d9fcfc8f3d9d05f63bc19 a51a4f00c229375c6ad8835dae93aa49a1dcdc56`. Its source still pins production head `79debed92925b920f9052d9c522a796bbf929223` and the former runtime-injection condition. Scheduling Release Engineering owns preparing and verifying a scoped scheduling overlay against the approved locked production snapshot, before the separately authorized production switch-over. The production build, database migrations, production publish and main merge remain unexecuted in this round. [Main builder][build] · [Standing scheduling helper][port]

Netlify Get Project identified the production site's current published deploy. Get Deploy returned its exact baseline fields below. Published November 26, 2026 at 21:02 CST. [Netlify locked deploy][baseline]

```json
{"state":"current","currentDeploy":{"id":"6b08f18e7db6bef5873e5d1e","state":"ready"}}
```

```json
{"id":"6b08f18e7db6bef5873e5d1e","state":"ready","locked":true,"context":"production","branch":"main","published_at":"2026-11-27T03:02:06.229Z"}
```

## Historical David action

S17-6 issued the following exact action. [S17-6 David list][s17-6]

> In your Codex environment settings for the revitalizedacademy environment, add the current PR #160 preview host (`6b0ed26456a14862ba9b02d2--revitalizedacademy.netlify.app`) to the allowed domains, and Publish

The bundled post-finish record says David was asked to add both `6b0ec55d77d6525df715d7a1--revitalizedacademy.netlify.app` and `6b0ed26456a14862ba9b02d2--revitalizedacademy.netlify.app` and Publish. It attributes a December 1, 2026 08:26 CST Publish observation to environment-edit chat `6b0ed8a2`. The observation is attributed to the bundle. S18-2 proved direct access to the current host.

## Next18 opening gate and preview

The build-binding gate stands lifted at the opening of Next18, with item 11 closed on DT's recorded execution and exact-preview build evidence.

The provider's deploy detail exposes no variable-binding field. DT's verified evidence comes from the supplied bundle section “THE GATE AND THE HOST.”

> - David approved DT executing the Netlify step in his signed-in Chrome on 2026-12-01 at 06:57 CST (the publishable key is a public client key class, readable from Supabase; the value never entered chat, any report, any commit, or any PR text, and it never does).
> - RVA_R12_PREVIEW_PUBLISHABLE_KEY now exists in Netlify on the revitalizedacademy project, scoped to Builds, with its value in the Deploy Previews context only, taken from the Supabase preview branch ferlxtisjxdvkjkgkqiy (branch rva-affiliate-friday-20261124 of the production project). Its detail view confirms a value only under Deploy Previews; Production, Branch deploys, and Local development are empty.
> - PR #160's preview was rebuilt on that binding: deploy 6b0ec55d77d6525df715d7a1 at head 93be693 completed successfully on 2026-12-01 (build 07:02:25 to 07:02:41 CST), and its preview URL serves /scheduling-build.json = {"head":"93be693f7890cf553fb70293ca43dcef34361ead","projectRef":"ferlxtisjxdvkjkgkqiy"}: the head matches PR #160's candidate head and the projectRef matches the preview branch. The preview build picked up the new variable and the preview branch.

Netlify Open Deployments listed ready deploy `6b0ed26456a14862ba9b02d2` first, on branch `codex/rva-r12-6` in context `deploy-preview`. Get Deploy returned the following fields. Its review and commit match current PR #160. [Current provider record][netlify]

```json
{"id":"6b0ed26456a14862ba9b02d2","state":"ready","updated_at":"2026-12-01T13:58:14.417Z","error_message":null,"commit_ref":"a51a4f00c229375c6ad8835dae93aa49a1dcdc56","review_id":160,"branch":"codex/rva-r12-6","published_at":null,"context":"deploy-preview","links":{"permalink":"https://6b0ed26456a14862ba9b02d2--revitalizedacademy.netlify.app","alias":"https://deploy-preview-160--revitalizedacademy.netlify.app","branch":null},"deploy_source":"api"}
```

S18-2's first direct HOSTED PREVIEW request produced the current immutable permalink's response below. The served marker verifies the available preview at the exact candidate and project. The provider metadata retains `published_at:null`. [S18-2 opening gate and commands][s18-2]

```text
https://6b0ed26456a14862ba9b02d2--revitalizedacademy.netlify.app/scheduling-build.json
HTTP/1.1 200 OK
date: Tue, 01 Dec 2026 14:50:33 GMT
server: envoy

HTTP/2 200
accept-ranges: bytes
age: 0
cache-control: public,max-age=0,must-revalidate
cache-status: "Netlify Edge"; fwd=miss; fwd-status=200; stored
content-security-policy: connect-src 'self' https://ferlxtisjxdvkjkgkqiy.supabase.co wss://ferlxtisjxdvkjkgkqiy.supabase.co; form-action 'self'; object-src 'none'; base-uri 'self'; worker-src 'none'
content-type: application/json
date: Tue, 01 Dec 2026 14:50:34 GMT
etag: "ca10588a06979138082054c513ab227e-ssl"
referrer-policy: strict-origin-when-cross-origin
server: envoy
strict-transport-security: max-age=31536000; includeSubDomains; preload
x-content-type-options: nosniff
x-frame-options: SAMEORIGIN
x-nf-request-id: 01M8S1C1QHBXEYGK89E3VR0ZF1
x-robots-tag: noindex, nofollow, noarchive
x-robots-tag: noindex
content-length: 88
x-envoy-upstream-service-time: 474

connect=200 HTTP=200
curl exit 0
{"head":"a51a4f00c229375c6ad8835dae93aa49a1dcdc56","projectRef":"ferlxtisjxdvkjkgkqiy"}
```

The same opening check recorded the independent Supabase transport state. **Diagnosed-and-owned.** The Managed Cloud Environment admin owns restoring direct HTTPS to the exact preview Supabase hostname and confirming an origin response. The authorized preview Supabase administrator then owns the project, ledger, catalog and migration receipts. [S18-2 opening gate and commands][s18-2]

```text
https://ferlxtisjxdvkjkgkqiy.supabase.co/rest/v1/
HTTP/1.1 403 Forbidden
content-length: 16
content-type: text/plain
date: Tue, 01 Dec 2026 14:50:34 GMT
server: envoy
connection: close

curl: (56) CONNECT tunnel failed, response 403
connect=403 HTTP=000
curl exit 56
```

## Starting gaps and owners

| Item | Starting evidence and owner action |
| --- | --- |
| Standalone prior record | Direct 403 with `Domain forbidden`. The task submitter and DT own the exact transcript, timings, complete David list and composer verification. |
| Preview Auth, seed and synthetic isolation | The Next17 fixture record diagnoses missing exact-project receipts. The designated preview fixture administrator owns the approved receipt in the private fixture store. |
| Preview route and index-backed receipt | `CONNECT 403` blocks the preview database. The Managed Cloud Environment admin owns the HTTPS route and origin response. The preview Supabase administrator owns the managed receipts after restoration. |
| Independent appointments SQL | The 18 pinned package SQL bodies contain zero `public.appointments` references. The R12-2/R12-5 migration owners own the independently approved DDL and rollback or written reconciliation. |
| D10 native delivery | The LOCAL records show website notice and native queue evidence. The native app and push maintainer owns the authenticated registrar, native sender and matching device delivery receipt. |
| D10 roster and expiry | Preview Scheduling and authorized staff access administration own approved closer identities and relationship receipts. Preview database administration owns the 45-minute scheduled firing and booker return after the route is restored. |
| Candidate copy and production overlay | Scheduling Release Engineering owns candidate repair and exact hosted copy acceptance, plus the scoped overlay against the locked production baseline and its verification. |
| Production switch-over | S17-6's release package describes the separately authorized actions and their preconditions. Netlify verifies the baseline currently locked. |

LOCAL and GitHub record comparison verified **6/6 remote handoff refs**, **5/5 cited historical heads matched**, **24/24 ordered remainder rows**, and **14/14 D10 policy rows**. Live GitHub returned the exact Next17 proof section quoted above. Fresh scheduler execution belongs to the run and candidate handoffs.

[s17-1]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/772e352b8a6b2f4e383d48f6cfaa9adbe30d80eb/docs/engineering/scheduling-next17/s17-1-establishment.md
[s17-2]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/8ceea39dd11f51dd763ae3c35af8f6af60282026/docs/engineering/scheduling-next17/s17-2-gate.md
[s17-3]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/f33ac99072a12052e648c4dacb686cce00d5f2d0/docs/engineering/scheduling-next17/s17-3-preview-migration-receipt.md
[s17-4]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/f83192d1dceb29b8ab086b49d2d15bfb7b1fc5c4/docs/engineering/scheduling-next17/s17-4-merge-readiness.md
[s17-5]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/b1a693d0cb46c35830b2fe503182330df3c3b60d/docs/engineering/scheduling-next17/s17-5-d10-booking-policy.md
[s17-6]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/f7ff36a8f4464ad8dea32dccf9b4a54b3d32ecf5/docs/engineering/scheduling-next17/s17-6-consolidation.md
[remainder]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/8ceea39dd11f51dd763ae3c35af8f6af60282026/docs/engineering/scheduling-next17/s17-2-local-remainder.md
[onepass]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/8ceea39dd11f51dd763ae3c35af8f6af60282026/docs/engineering/scheduling-next17/s17-2-one-pass-verification.md
[s17-5-copy]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/b1a693d0cb46c35830b2fe503182330df3c3b60d/docs/engineering/scheduling-next17/s17-5-d10-booking-policy.md#availability-copy
[release]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/f7ff36a8f4464ad8dea32dccf9b4a54b3d32ecf5/docs/engineering/scheduling-next17/release-package.md

[s18-2]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/9ed3cac9f1bc394f6226bfed47719a61746582fe/docs/engineering/scheduling-next18/s18-2-gate.md
[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[regression]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46662027301
[assessment]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46662027263
[netlify]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0ed26456a14862ba9b02d2
[baseline]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e
