# S17-1 Scheduling Next17 establishment

**MODE L.** S17-2 determined the opening mode from a direct refusal on the current PR #160 preview permalink. Hosted scheduling acceptance entered this round at **0/18 carried and 0/24 total**, with all 24 hosted steps unrun. The base recorded here is the opening state, before the S17-4 refresh.

| Item | Required evidence surface | Actual surface |
| --- | --- | --- |
| Next16 task transcript, elapsed time, individual replies, David list and composer | Standalone Codex task | Direct request denied by the environment. GitHub holds the committed handoff and PR records. |
| Six handoff heads, candidate, main, draft description, history and Actions | GitHub | Remote refs, provider PR/status/run records and verified Git blobs. |
| Conflict diagnosis and source-table equality | LOCAL | Git objects pinned to the GitHub refs below. |
| Production baseline | PRODUCTION Netlify metadata | Site and deploy record readback. |
| Preview publication and identity | HOSTED PREVIEW Netlify metadata and direct immutable permalink | Provider response and direct HTTPS CONNECT refusal. Historical served receipt from DT's supplied record. |
| Preview database route | HOSTED PREVIEW | Direct HTTPS CONNECT refusal. |

## Next16 standalone task record

The exact task link for `6b0ec052-4d30-83ea-8df6-39dddade6007` was requested directly. The task submitter and DT own providing the standalone final reply and the six individual replies, finish timestamp and elapsed time, complete David list and composer state at finish. The attachment records 06:55 CST, 14m 23s and six completed agents. Those details remain attributed to the attachment. The composer state remains unverified. An unsent composer draft provides neither David's authorization nor gate evidence. [Next16 standalone task](https://chatgpt.com/codex/tasks/6b0ec052-4d30-83ea-8df6-39dddade6007)

```sh
curl -sS --connect-timeout 10 --max-time 15 -o "$response" -w 'HTTP %{http_code} CONNECT %{http_connect}\n' https://chatgpt.com/codex/tasks/6b0ec052-4d30-83ea-8df6-39dddade6007
```

```text
HTTP 403 CONNECT 200
curl exit 0
Domain forbidden
```

## GitHub opening readback

`git ls-remote origin 'refs/heads/codex/rva-sn16-*' 'refs/heads/codex/rva-sn17-*' refs/heads/main refs/pull/160/head` returned the six Next16 heads, the current main and the PR candidate. Each of the six matches the finish head quoted by DT in the bundle. S16-6's last commit records the proof-description verification. The release package and consolidation were introduced by its parent `a77be201aba74a881d78a286990d925d2be5608a`.

```text
27dc08ce9689f62879eb03ae8382ae4dd821d7bf	refs/heads/codex/rva-sn16-1
0ada7396a8bcd377583ee72a22adce75893e3fa6	refs/heads/codex/rva-sn16-2
06e0688677d568e68a275414980d3681f2ba3daf	refs/heads/codex/rva-sn16-3
ad3e210eb87b585ec0f5085a37ce75fa66664c44	refs/heads/codex/rva-sn16-4
c61e13e5b84333d29e5ce055818c1d1294ee72a6	refs/heads/codex/rva-sn16-5
d5bee031477b4073520f5f8bb788f67a99f1cff2	refs/heads/codex/rva-sn16-6
bb35770b986bfd8a01601103818adabda407f8ca	refs/heads/main
93be693f7890cf553fb70293ca43dcef34361ead	refs/pull/160/head
```

GitHub's PR metadata returned the following fields. The provider's `base_sha` matches the merge-base below. The branch ref supplies the live main. The description is 64,037 UTF-8 bytes (63,944 characters), includes one Next16 proof section immediately before Next15, and matches S16-6's reported byte length. The live description's scheduling round section is quoted below. [Draft PR #160](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160) · [S16-6 description readback][consolidation]

```json
{"state":"open","draft":true,"merged":false,"mergeable":false,"base":"main","base_sha":"79debed92925b920f9052d9c522a796bbf929223","head":"codex/rva-r12-6","head_sha":"93be693f7890cf553fb70293ca43dcef34361ead","merge_commit_sha":null,"updated_at":"2026-12-01T13:02:45Z"}
```

`git merge-base origin/main origin/pr-160-next17-start` returned `79debed92925b920f9052d9c522a796bbf929223`. `git rev-list --left-right --count origin/main...origin/pr-160-next17-start` returned `19  471` (tab-delimited). `git merge-tree --write-tree --name-only origin/main origin/pr-160-next17-start` exited `1`. It was a local comparison without updating either branch. S17-4 owns the candidate refresh against this live main.

```text
afe81baf3a9be093a7b77fd4a7c02ba022489cfd
.gitignore
portal/index.html
scripts/build-production-vitality.cjs

Auto-merging .gitignore
CONFLICT (content): Merge conflict in .gitignore
Auto-merging package.json
Auto-merging portal/index.html
CONFLICT (content): Merge conflict in portal/index.html
Auto-merging portal/portal.js
Auto-merging scripts/build-production-vitality.cjs
CONFLICT (content): Merge conflict in scripts/build-production-vitality.cjs
```

GitHub workflow readback for the opening exact candidate returned Assessment regression checks `46602393299` and Backend and public regression gate `46602393204`, both `completed`/`success`. GitHub's combined status now returns `{"statuses":[{"context":"netlify/revitalizedacademy/deploy-preview","state":"success","target_url":"https://deploy-preview-160--revitalizedacademy.netlify.app"}]}`. The status target is the provider's PR alias. The direct probe below uses the immutable permalink from the Netlify deploy record. [Assessment run](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46602393299) · [Regression run](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46602393204)

## Gate and reachability at opening

The preview build-binding gate stands lifted on DT's recorded execution evidence, and the current preview permalink refuses direct access from this environment.

DT's supplied execution record from **December 1, 2026 at 07:04 CST** follows. The verified scope and closed action are reported by name and state.

- David approved DT executing the Netlify step in his signed-in Chrome on 2026-12-01 at 06:57 CST (the publishable key is a public client key class, readable from Supabase; the value never entered chat, any report, any commit, or any PR text, and it never does).
- RVA_R12_PREVIEW_PUBLISHABLE_KEY now exists in Netlify on the revitalizedacademy project, scoped to Builds, with its value in the Deploy Previews context only, taken from the Supabase preview branch ferlxtisjxdvkjkgkqiy (branch rva-affiliate-friday-20261124 of the production project). Its detail view confirms a value only under Deploy Previews; Production, Branch deploys, and Local development are empty.
- PR #160's preview was rebuilt on that binding: deploy 6b0ec55d77d6525df715d7a1 at head 93be693 completed successfully on 2026-12-01 (build 07:02:25 to 07:02:41 CST), and its preview URL serves /scheduling-build.json = {"head":"93be693f7890cf553fb70293ca43dcef34361ead","projectRef":"ferlxtisjxdvkjkgkqiy"}: the head matches PR #160's candidate head and the projectRef matches the preview branch. The preview build picked up the new variable and the preview branch.
- The Netlify project revitalizedacademy is connected to github.com/eaglevisiondigital/revitalizedacademy (established from Netlify's own record in the same session; the dfowler4232 spelling is not the deploy source and is never used). Auto publishing for production remains Locked; the deploy preview itself is served.
- David's action board item id 11 is DONE on this evidence. The key item is CLOSED in this line.

**Fresh provider read.** Netlify Get Deploy returned the following fields. The site deployment list independently identified the same ready PR #160 deploy and immutable permalink. The provider's raw deploy-preview timestamp field is `published_at:null`, with the build state `ready`. The response does not expose a binding-state field. DT's historical HTTP marker above and this round's HTTP probe below have separate provenance. [Netlify opening preview record](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0ec55d77d6525df715d7a1)

```json
{"id":"6b0ec55d77d6525df715d7a1","build_id":"6b0ec55d77d6525df715d79f","state":"ready","review_id":160,"branch":"codex/rva-r12-6","commit_ref":"93be693f7890cf553fb70293ca43dcef34361ead","context":"deploy-preview","published_at":null,"updated_at":"2026-12-01T13:02:45.567Z","error_message":null,"links":{"permalink":"https://6b0ec55d77d6525df715d7a1--revitalizedacademy.netlify.app","alias":"https://deploy-preview-160--revitalizedacademy.netlify.app","branch":null}}
```

**Direct immutable preview probe.** `curl -sS --connect-timeout 10 --max-time 15 -D - -w '\nHTTP %{http_code} CONNECT %{http_connect}\n' https://6b0ec55d77d6525df715d7a1--revitalizedacademy.netlify.app/scheduling-build.json` returned the following at 07:51:34 CST. The environment refused CONNECT before a response from the preview. No marker bytes were served to this execution. David owns adding the current PR #160 preview host named by S17-2 to the Codex environment's allowed domains and publishing the setting. S17-4 sources any refreshed head and its permalink before S17-2 would rely on them. [Netlify deploy permalink source](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0ec55d77d6525df715d7a1)

```text
HTTP/1.1 403 Forbidden
content-length: 16
content-type: text/plain
date: Tue, 01 Dec 2026 13:51:34 GMT
server: envoy
connection: close

curl: (56) CONNECT tunnel failed, response 403

HTTP 000 CONNECT 403
curl exit 56
```

**Direct preview Supabase probe.** `curl -sS -o /dev/null -w 'HTTP %{http_code} CONNECT %{http_connect}\n' --connect-timeout 10 --max-time 15 https://ferlxtisjxdvkjkgkqiy.supabase.co` returned the following. The Managed Cloud Environment admin owns restoring and publishing the approved direct route, then verifying an origin response. Preview Supabase administration owns the project-bound ledger, catalog, applies and controlled acceptance receipts after the route is restored. [S16-3 standing route and receipt ownership][schema]

```text
HTTP 000 CONNECT 403
curl: (56) CONNECT tunnel failed, response 403
curl exit 56
```

**Production baseline.** Netlify Get Project identifies `{"id":"6b08f18e7db6bef5873e5d1e","state":"ready"}` as the current published deploy. Get Deploy returns `{"id":"6b08f18e7db6bef5873e5d1e","state":"ready","branch":"main","context":"production","locked":true,"published_at":"2026-11-27T03:02:06.229Z","commit_ref":null}`. That is the November 26, 2026 21:02 CST locked baseline. [Current production deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e)

## Next16 committed finish

The quotes below come from the Next16 handoff branches and the live PR description. They preserve historic action states as of the Next16 finish. Opening Next17 states and owners are above.


> **MODE L: NOT PRODUCTION READY**
>
> Hosted scheduling acceptance is **0/18 carried and 0/24 total**. All 24 hosted steps were unrun. The Next16 local remainder records **18 CLOSED LOCAL, 2 HOSTED-ONLY and 4 DIAGNOSED-AND-OWNED**. The standing verification package carries the ordered actions, fixture inputs and output forms. The production switch-over remains unexecuted in every part. [24-row acceptance record][local] · [One-pass verification][onepass] · [Release package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/d5bee031477b4073520f5f8bb788f67a99f1cff2/docs/engineering/scheduling-next16/release-package.md)

### Individual handoff closings

The committed S16-6 handoff table follows. Each row links to the handoff's own detailed source. Its S16-6 self-reference is established by the remote full head above. [S16-6 handoff table][consolidation]

> | Handoff branch | Verified head | Evidence and closing |
> | --- | --- | --- |
> | `codex/rva-sn16-1` | `27dc08ce9689f62879eb03ae8382ae4dd821d7bf` | Pinned-source comparison returned `24/24 proof rows and 13/13 policy rows, with one relative anchor made absolute`. It verified all six Next15 branch heads, prior suite counts and committed closing records. The standalone task direct read returned `HTTP 403 CONNECT 200`, `curl exit 0`, `Domain forbidden`. The task submitter and DT own the exact transcript, timings, complete prior David list and composer verification. [Establishment][establishment] |
> | `codex/rva-sn16-2` | `0ada7396a8bcd377583ee72a22adce75893e3fa6` | Opening gate was committed first at `6667c6ea516cb7df0d7855b636ec05a8f25682c2`. The 24 ordered steps retain their Next15 local classifications. The fresh isolated PostgreSQL step 20 run returned `summary: 5 pass / 0 fail / 0 skip` for device lifecycle and queue recipient controls, with zero delivery attempts. [Gate][gate] · [Local proof rows][local] · [One-pass verification][onepass] |
> | `codex/rva-sn16-3` | `06e0688677d568e68a275414980d3681f2ba3daf` | Preview applies and provider receipts are zero. The local isolated PostgreSQL rehearsal returned `5 pass / 0 fail / 0 skip`. It coalesced linked journey and coaching records, rejected an independent same-slot booking with `23P01`, admitted an adjacent booking and left zero rejected booking or reservation rows. SQL source verification returned `18/18` exact candidate bodies and `4/4` original pinned blobs. [Migration receipt and runner][schema] |
> | `codex/rva-sn16-4` | `ad3e210eb87b585ec0f5085a37ce75fa66664c44` | GitHub reported `mergeable:true` and `mergeable_state:"unstable"`. Current exact-candidate Actions `46602393204` and `46602393299` returned `completed, success`. It carried the five unchanged-head local suites and the distinct Netlify failure, retained the origin mismatch and recorded the key action. [Merge evidence][checks] |
> | `codex/rva-sn16-5` | `c61e13e5b84333d29e5ce055818c1d1294ee72a6` | Reissued all 13 D10 rows, reproduced a Berlin clock-change copy defect on the exact candidate at `0/1/0` and verified handoff repair `fb9e9722347862352cf5f214cb360a9abf802827` at `13/0/0` focused and `128/0/0` scheduling. Scheduling Release Engineering owns integration into an approved candidate. [Policy table and local differential][policy] |
> | `codex/rva-sn16-6` | This document's branch | Consolidation, release package and draft description readback. [Release package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/d5bee031477b4073520f5f8bb788f67a99f1cff2/docs/engineering/scheduling-next16/release-package.md) · [Draft PR][pr] |

### Historical gate, candidate and carried checks

The Next16 step-1 gate record ended MODE L on the then-unpublished exact head. The records below identify the provider failure, lack of marker and blocked preview route at that time. The fresh opening gate evidence is above. [S16-2 gate][gate] · [S16-4 commands and Actions][checks]

> MODE L, the gate still stands CLOSED and this round closes the non-hosted remainder.
>
> The opening HOSTED PREVIEW provider check returned these fields for the exact candidate. GitHub's combined status reported `netlify/revitalizedacademy/deploy-preview: failure`. [Opening gate][gate] · [Netlify deploy][deploy]
>
> ```json
> {"id":"6b0e7d6e8dbb5c8f46eb8ffa","state":"error","error_message":"Failed during stage 'building site': Build script returned non-zero exit code: 2","commit_ref":"93be693f7890cf553fb70293ca43dcef34361ead","review_id":160,"branch":"codex/rva-r12-6","published_at":null,"context":"deploy-preview"}
> ```
>
> Netlify's deployment listing read back the same candidate deploy as the newest site deploy with `"state":"error"`, `"deployUrl":null` and `"hasActiveDeploys":false`. The provider response includes no binding field for `RVA_R12_PREVIEW_PUBLISHABLE_KEY`. The matching `/scheduling-build.json` check is conditional on publication and was unrun. The designated host's provider identity is PR #92. Scheduling Release Engineering owns recording the approved immutable review-160 origin and matching marker once the exact candidate publishes. The Netlify project maintainer owns the failed command and first exception transcript for current build `6b0e7d6e8dbb5c8f46eb8ff8` and historical failure `6b0de8fe8b8f006bc8804f53` at `dfc7290`. [Preview publication, origin and binding][checks]
>
> S16-2's direct HOSTED PREVIEW route check ran the following command and returned exit 56. The Managed Cloud Environment admin owns restoring the approved direct route and verifying an origin response. The preview Supabase administrator then owns confirmed-unapplied migrations, ledger, catalog, scheduler and controlled hosted booking receipts. [Direct route evidence][gate] · [Preview migration receipt][schema]
>
> ```sh
> curl -sS -o /dev/null -w 'HTTP %{http_code} CONNECT %{http_connect}\n' --connect-timeout 10 --max-time 15 https://ferlxtisjxdvkjkgkqiy.supabase.co
> ```
>
> ```text
> curl: (56) CONNECT tunnel failed, response 403
> HTTP 000 CONNECT 403
> curl exit 56
> ```

S16-6's exact-head carry is quoted below. These are the identified Next15 LOCAL executions, as carried by Next16 on the unchanged `93be693` tree. S16-4 separately quotes their individual run commands and outputs, and identifies GitHub comparison checkout `18dcd66181b7578791d6327e08201fec1a2afe77` and Actions runs `46602393204` and `46602393299`. [S16-4 exact-head command and log evidence][checks]

> The draft candidate remains `93be693f7890cf553fb70293ca43dcef34361ead` against live `main` `1c685b61afc511e24e4e410a9ade2608c8790c0c`. GitHub comparison `18dcd66181b7578791d6327e08201fec1a2afe77` has both heads as parents and establishes conflict-free comparison. The draft proof section and green standing suites satisfy the round's scoped merge-readiness criteria. GitHub's actual `mergeable_state: unstable` remains, and Netlify's exact-head status is `failure`. [GitHub draft][pr] · [Commands and quoted check outputs][checks]
>
> | LOCAL exact-head suite carried from Next15 | Pass / fail / skip |
> | --- | --- |
> | Database | 282 / 0 / 0 |
> | Focused scheduling frontend | 124 / 0 / 0 |
> | Edge | 40 / 0 / 0 |
> | Assessment | 20 / 0 / 0 |
> | Rollback rehearsal | 14 / 0 / 0 |

> | Suite | Next15 command | Quoted LOCAL output | Pass / fail / skip |
> | --- | --- | --- | --- |
> | Database | `RVA_TEST_PGHOST=127.0.0.1 RVA_TEST_PGPORT=25441 TZ=America/Chicago npm run test:backend` | `ℹ tests 282`, `ℹ pass 282`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 148868.47434`, `Restored live baseline + forward migrations into an empty local database.` | 282 / 0 / 0 |
> | Scheduling frontend | `TZ=America/Chicago npm run test:scheduling` | `ℹ tests 124`, `ℹ pass 124`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 211726.163595` | 124 / 0 / 0 |
> | Edge | `npx --yes --package=deno@2.9.6 deno test --allow-env --frozen --config supabase/functions/deno.json tests/edge/` | `running 16 tests from ./tests/edge/production_client_lifecycle_test.ts`, `running 24 tests from ./tests/edge/vitality_resume_test.ts`, `ok \| 40 passed \| 0 failed (202ms)` | 40 / 0 / 0 |
> | Assessment | `node --test tests/assessment-person.cjs` | `ℹ tests 20`, `ℹ pass 20`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 222794.646689` | 20 / 0 / 0 |
> | Rollback | `RVA_TEST_PGHOST=127.0.0.1 RVA_TEST_PGPORT=25442 RVA_TEST_FILE=round12-scheduling-rules.test.cjs RVA_TEST_SCHEDULING_ROLLBACK=1 TZ=America/Chicago npm run test:backend` | `ℹ tests 14`, `ℹ pass 14`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 36549.258952`, `✔ rollback in a populated local database archives Round 12 records and restores legacy configuration (119.952199ms)` | 14 / 0 / 0 |

S16-1 closed numerical provenance for the committed record as follows. The task-only phrasings remain part of the standalone access gap. [S16-1 reconciliation][establishment]

> S15-6 consolidated fresh Next15 local execution. S15-4 supplies the command and exact output for each suite. The equal Next12 counts carried by Next14 are independent predecessor execution on the same SHA. The remote Actions results have their own run IDs and outcome. The committed count discrepancy is resolved by that provenance. The standalone task’s own phrasing is covered by the task-record gap above. [S15-6 counts](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c21743a754dae4a5a5cc4f2b731138622d4c6189/docs/engineering/scheduling-next15/s15-6-consolidation.md) · [S15-4 command evidence](https://github.com/eaglevisiondigital/revitalizedacademy/blob/28952da7c0bcec3f3e222aeddb64f4c30bcc305a/docs/engineering/scheduling-next15/s15-4-merge-readiness.md)

### All 24 local remainder rows

The required behavior evidence is HOSTED PREVIEW. S16-2's carried and fresh execution evidence for the local prerequisites is quoted at its LOCAL surface in the 24 original rows. S16-2's new isolated device-lifecycle runner returned `summary: 5 pass / 0 fail / 0 skip` with zero delivery attempts. Opening S17 classifications start with the S16-2 column. [S16-2 exact source rows and runner][local]

> | Step | Proof item | S15-2 close | S16-2 close | Hosted result | LOCAL evidence and owner |
> | --- | --- | --- | --- | --- | --- |
> | 1 | Anonymous landing | HOSTED-ONLY | HOSTED-ONLY | FAIL — not run | The standing package fixes `/` and the supported sign-in entry. Capture the exact approved HTTPS status and anonymous screen when published. |
> | 2 | Founder sign-in | DIAGNOSED-AND-OWNED | DIAGNOSED-AND-OWNED | FAIL — not run | LOCAL Run A rendered founder setup. The managed `/portal/` route for J is named, with `JUSTYN_FIXTURE_UID` and `LOGIN_JUSTYN`. The designated preview fixture administrator owns the missing preview Auth and founder-role enrollment receipt in the approved private fixture store. |
> | 3 | Fully configured purpose | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run | Run A saved the inactive 30-minute `Synthetic scheduling acceptance` purpose with two eligible founders, `"bookable_by":["advocate"]`, three participant roles, room/link, required prep, a 60-minute reminder and a 1,440-minute advocate follow-up. |
> | 4 | Weekly and dated opening controls | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run | Run A persisted weekly Chicago/cap 2/buffers 30 and 15/notice 60/horizon 14, and dated Los Angeles/cap 3/buffers 45 and 0/notice 120/horizon 16 through the founder form and RPC. |
> | 5 | Separate founder window | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run | Run A reported `Elle started with empty availability and saved a limited extra window.` It also recorded both founders' genuine draft slot availability. |
> | 6 | Capability with no windows | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run | Run A reported `Bookable founder with no windows: {"data":[],"error":null}`. The preview fixture administrator owns the matching E empty-baseline receipt. |
> | 7 | Advocate preview before activation | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run | Run A reported `556 slots and wrote zero purposes`; the Health Advocate catalog omitted the inactive purpose and included it following activation. |
> | 8 | Instant three-way call | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run | Run A's normal instant booking returned `"status":"scheduled"`. Run E exercised the ordinary Three-way call submission. |
> | 9 | Team Calendar entry | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run | Run A returned the same scheduled item for host and booker calendars. Run C rendered the booked fixture on the calendar. |
> | 10 | Duplicate-slot protection | DIAGNOSED-AND-OWNED | DIAGNOSED-AND-OWNED | FAIL — not run | Run A returned `{"code":"23P01","message":"SLOT_TAKEN"}` and `"survivors":1`. [S12-3](https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-preview-migration-receipt.md) captured local `SQLSTATE 23P01, constraint scheduling_host_no_overlap` with one booking, one reservation, both proposed IDs absent and positive controls. The [S13-3 receipt](https://github.com/eaglevisiondigital/revitalizedacademy/tree/codex/rva-sn13-3/docs/engineering/scheduling-next13) adds an exact-head, two-transaction LOCAL check over all nine forward migrations. It reported `Lock\|transactionid\|winner_blocks_loser=true`, then `ERROR:  23P01: conflicting key value violates exclusion constraint "scheduling_host_no_overlap"` and controls `1\|1\|0\|0\|1\|1`, with 5 pass / 0 fail / 0 skip. These are one winning booking/reservation pair, zero loser rows and an accepted same-host nonconflicting boundary booking/reservation pair. Managed Cloud Environment administration owns restoring the direct route and the preview Supabase administrator then owns provider apply and readback. The R12-2/R12-5 migration owners hold any separately approved concurrent-index DDL record. S14-3 adds an isolated cancellation/replacement control over the exact migration overlays and quotes `23P01` with one active same-slot booking, one reservation and no rejected rows. The hosted receipt remains open. [S14-3 evidence](https://github.com/eaglevisiondigital/revitalizedacademy/blob/b4e1a36a9909607da5d5d6d826251cc0dd7d4718/docs/engineering/scheduling-next14/s14-3-preview-migration-receipt.md) S15-3's new exact-candidate isolated PostgreSQL check retained the exclusion with a different booker attempting the same host and time, and admitted an independent host at the identical time. The S15-3 result was 5 pass / 0 fail / 0 skip. Provider apply/readback remains open. [S15-3 receipt][migration] S16-3's new isolated cross-source check reported `PASS same-slot scheduling booking rejected: 23P01 conflicting key value violates exclusion constraint "scheduling_host_no_overlap"` and `5 pass / 0 fail / 0 skip`. The adjacent booking passed and no rejected booking or reservation rows remained. The provider receipt is still open. [S16-3 receipt][current-migration] |
> | 11 | Booking follow-up in My Work | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run | Run A returned booking-linked, booker-assigned `Record fixture next steps`; Run C rendered `1 Booking follow-up`. |
> | 12 | Appointment board placement | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run | Run C rendered `scheduled (1), one appointment-1 card` in each authorized local view. |
> | 13 | Meet and Greet, Consultation and B control | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run | Run A created B's own scheduled calendar record. Run B and the Next12 meeting-type test verified the 15-minute Meet and Greet and 30-/45-minute consultations. |
> | 14 | Preserve and name existing booking during an edit | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run | Run A reported `The warning named Jordan SQL Fixture. Confirmation saved the availability change while preserving the booked time and status.` |
> | 15 | Audit entry | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run | Run A returned J's actual audit row for the edited window with `"operation":"UPDATE","previous_start":"09:00:00","updated_start":"10:00:00"`. |
> | 16 | Permission scoping | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run | Both synthetic actors' normal local calendar views returned their own different record IDs. Run A reported `The database denied advocate configuration access with 42501 and the UI stayed hidden.` |
> | 17 | Assigned task and combined My Work | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run | Run C rendered `1 Project task (Review project plan), 1 Booking follow-up (Prepare three-way call)`; Run D records assignee and task-source scoping. |
> | 18 | Meeting types and approved closer roster | DIAGNOSED-AND-OWNED | DIAGNOSED-AND-OWNED | FAIL — not run | The Next12 clean database run verified distinct configured 30-/60-minute coaching, Meet and Greet 15, Consultation 30/45, and 50-minute private bookings, `pass 16 / fail 0 / skip 0`. Preview Scheduling and authorized staff access administration own the approved private roster, active fixture links and booker-relationship receipt. The additional roster is fixed to approved synthetic senior Health Advocate, coach, manager and executive fixtures, with the earliest eligible instant slot and label then fixture ID as tie-breakers. |
> | 19 | Outside-opening request | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run | Run B reported `"mode":"request","before":{"status":"requested","calendar":0,"todos":0}`. Run E rendered the separate request confirmation. |
> | 20 | Both host notification channels | DIAGNOSED-AND-OWNED | DIAGNOSED-AND-OWNED | FAIL — not run | Run B produced an unread website notice and queued `native` push job for the same host, with another actor seeing no matching record. S14-2 exercised the open-tab timed poll and role transitions. S15-2's new LOCAL browser fixture exercises responses completing out of order and across a session change. The native app and push maintainer owns the authenticated preview registrar, approved sender integration and actual matching synthetic device receipt. Hosted website notification and native delivery remain open. [S15-2 executed check][next15] The new S16-2 local device lifecycle check below exercises the pinned fixture registrar, enabled and disabled registrations, rotation and revocation. The preview app integration, hosted website read and synthetic device receipt remain open. |
> | 21 | Approval, calendar and follow-up | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run | Run B reported `"after":{"status":"scheduled","calendar":1,"todos":1},"approvalReplay":"same single calendar entry and follow-up"`. |
> | 22 | Equal-length prep boundary | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run | Run F rejected the inside start with `SLOT_TAKEN` and admitted the true 30- and 60-minute edges. The exact outcomes were 10:15 rejected and 10:30 admitted for the 30-minute case, 13:45 rejected and 14:00 admitted for the 60-minute case. |
> | 23 | Timed D10-A expiry and return path | CLOSED LOCAL | CLOSED LOCAL | FAIL — not run | Run F reported `private.scheduling_booking_policy.request_auto_decline_minutes = 45` and `private.scheduling_expire_requests(): 2026-12-01T12:44:59.000Z -> 0 (requested), 2026-12-01T12:45:00.000Z -> 1 (auto_declined), repeat -> 0`. The mechanism's booker notice read `Pick an available time in the host's open blocks.`; the filtered application path produced instant choices and released the former request slot. [S12-5's separate timing fixture](https://github.com/eaglevisiondigital/revitalizedacademy/tree/codex/rva-sn12-5/docs/engineering/scheduling-next12) also preserved an already-approved appointment. |
> | 24 | Sign-out | HOSTED-ONLY | HOSTED-ONLY | FAIL — not run | The standing package fixes normal sign-out in all managed fixture contexts and reload of protected routes. Run E's unchanged browser check was a local re-observation. |

> **18 CLOSED LOCAL, 2 HOSTED-ONLY, 4 DIAGNOSED-AND-OWNED.** The [one-pass continuation][onepass] carries the established 24 actions and fixed inputs. The designated preview fixture administrator owns the missing exact-project Auth mapping, founder and Health Advocate enrollments, empty-window seed and approved synthetic isolation receipts. Preview Scheduling and authorized staff access administration own the closer roster and active booker relationships. The preview Supabase administrator owns the provider apply and readback after the Managed Cloud Environment admin restores the route. The native app and push maintainer owns the preview application registrar, approved sender and matching synthetic device receipt.

### One-pass and release package identities

The one-pass package stands at `docs/engineering/scheduling-next16/s16-2-one-pass-verification.md` on `0ada7396a8bcd377583ee72a22adce75893e3fa6`. Its inherited fixed-input and ordered-action package remains linked in the S16 source. [S16-2 one-pass package][onepass]

> **MODE L.** Carry the committed [S15-2 one-pass package][s15-onepass] and its fixed fixtures, [input table][inputs] and [24 ordered action and evidence rows][ordered]. PR #160's full candidate remains `93be693f7890cf553fb70293ca43dcef34361ead` and the bundle-designated check host remains `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app`. This continuation carries the fresh gate check, identifies the S16-3 receipt dependency for Step 10, and links the new local device lifecycle evidence for Step 20. The underlying actions and inputs stand as recorded. [Gate check][gate] · [24-row remainder][local]

The release package stands at `docs/engineering/scheduling-next16/release-package.md` on `d5bee031477b4073520f5f8bb788f67a99f1cff2`. S16-6 reissued it with the nine forward migrations and nine paired rollbacks in dependency order and reverse rollback order, with the production set unapplied. [S16-6 release package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/d5bee031477b4073520f5f8bb788f67a99f1cff2/docs/engineering/scheduling-next16/release-package.md)

> | Production SQL and rollback | The existing nine forward SQL files and nine paired rollbacks remain **unapplied**. S16-3 matched `18/18` full SQL bodies to exact candidate Git blobs, including final newlines, and `4/4` original pinned blobs to their sources. Apply in dependency order and roll back in reverse. The exact independent concurrent `public.appointments` index and rollback remain a named record gap with the R12-2/R12-5 migration owners. [Full ordered SQL and rollbacks][sql] · [Byte comparison and source gap][schema] |

### Migration receipt, pinned SQL and index

S16-3's prepared preview receipt starts at zero preview applies and zero provider receipts. The catalog reply was unbound, and the direct preview database route remained blocked. Its opening result reads `Zero applies, zero provider receipts, zero preview ledger or catalog reads, and zero hosted fixture runs.` The source identifies each ordered migration and its receipt form. [S16-3 preview migration receipt][schema]

> The Next15 closing recorded zero preview applies and provider receipts. It carried the historical SF-2 catalog scope exactly as returned, `"configured_project_ref":null`, `"appointments":null` and `"appointment_indexes":[]`. No preview project binding was established by that response. [S15-3 starting receipt][migration] · [SF-2 source][sf2]
>
> S16-2 queried Netlify for PR #160 at `93be693f7890cf553fb70293ca43dcef34361ead`. The following provider fields establish that the preview stood unpublished. The conditional build marker check was unrun. [S16-2 gate evidence][gate] · [Netlify deploy][deploy]
>
> ```text
> id: 6b0e7d6e8dbb5c8f46eb8ffa
> state: error
> published_at: null
> error_message: Failed during stage 'building site': Build script returned non-zero exit code: 2
> ```
>
> S16-2's direct preview database probe exited `56`. The CONNECT response came from the transport before an origin response. [S16-2 gate evidence][gate]
>
> ```sh
> curl -sS -o /dev/null -w 'HTTP %{http_code} CONNECT %{http_connect}\n' --connect-timeout 10 --max-time 15 https://ferlxtisjxdvkjkgkqiy.supabase.co
> ```
>
> ```text
> curl: (56) CONNECT tunnel failed, response 403
> HTTP 000 CONNECT 403
> ```
>
> The **Managed Cloud Environment admin** owns one clearing action: restore and publish the approved direct HTTPS route to `ferlxtisjxdvkjkgkqiy.supabase.co` and verify an origin response. The authorized preview Supabase administrator then verifies the exact preview binding, reads the preview ledger and catalog, and applies confirmed-unapplied, approved versions in dependency order. [Standing catalog queries and receipt procedure][queries]
>
> | Receipt | Required provider evidence |
> | --- | --- |
> | Every applied forward | Exact preview project ref, forward version and filename, SQL SHA-256, provider execution ID and UTC timestamp, verbatim execution result, committed outcome and ledger readback. If the SQL editor is authorized outside the ledger, include the provider migration-history repair receipt. |
> | Installed objects | Shipped reservation exclusion definition, underlying index validity, the independent appointments index after its source reconciliation, the 45-minute configuration, and active expiry job name, cadence and command. |
> | Isolated preview controls | Original reservation, same-slot rejection with SQLSTATE and constraint, non-conflicting acceptance, no duplicate row or reservation, and cleanup. For the approved independent index, run its soft-delete and different-client controls. |

> SF-2 recorded the pinned-SQL discrepancy in these words. [SF-2 source][sf2]
>
> > The attachment calls for replacing an index on `public.appointments (start_at, client_id) WHERE deleted_at IS NULL` with `CREATE UNIQUE INDEX CONCURRENTLY`. The two pinned migrations contain neither that statement nor a reference to `public.appointments`.
>
> **Named record gap.** The R12-2 and R12-5 migration owners hold the approved old index name, exact drop statement, complete concurrent replacement SQL, forward migration version and dependency position, and paired rollback or the approved written reconciliation with the shipped scheduling reservation constraint. The record belongs on the R12-2 or R12-5 migration line and in the preview receipt. The predicate and index type in the quotation are the available source fragment. The byte match above applies to the nine prepared pairs. [S15-3 source-gap closing][migration]
>
> The shipped reservation guard is on `private.scheduling_host_reservations`. The booking RPC maps this constraint violation to `SLOT_TAKEN` with SQLSTATE `23P01`. [Shipped reservation guard][exclusion] · [Booking RPC mapping][rpc]
>
> ```sql
>   constraint scheduling_host_no_overlap exclude using gist (
>     host_user_id with =, occupied with &&, logical_booking with <>
>   )
> ```

> Zero preview migrations were applied and zero provider receipts were obtained. The prepared nine-forward sequence starts with `20261130051859_round12_scheduling_rules.sql` and `20261130051918_round12_calendar_and_project_tasks.sql`, the absent preview migrations identified from R12-2 and R12-5. All nine reverse pairs carry forward in reverse order. The source comparison returned `18/18 SQL bodies match candidate Git blobs, including final newlines`, `4/4 exact bytes` for original pinned blobs, and `Candidate package bodies containing public.appointments: 0/18`. R12-2/R12-5 migration owners hold the record gap for the independent concurrent `public.appointments` index and rollback. The nine production SQL pairs remain verified and unapplied. [Prepared applies, receipt form and owner actions][schema] · [Full production forward and rollback SQL][sql]

The fresh S16-3 LOCAL cross-source rehearsal used the candidate's nine overlays and returned the following on a disposable, isolated fixture. [S16-3 rehearsal command and output][schema]

> ```text
> candidate=93be693f7890cf553fb70293ca43dcef34361ead fixture=afed8496a80338aa81476397c75654c30f923e5a candidate_forward_blob_overlays=9
> network=none port_bindings={} image=pgvector/pgvector@sha256:feb68f4f15446397d8cac7f4fe48fe4586de83160d1fc48b46283312d1a33966
> restore_file_count=46 restore_exit=0
> psql:<stdin>:105: NOTICE:  PASS valid GiST-backed exclusion: EXCLUDE USING gist (host_user_id WITH =, occupied WITH &&, logical_booking WITH <>)
> psql:<stdin>:105: NOTICE:  PASS linked journey appointment and coaching session coalesce as one logical booking: 00000000-0000-4000-8000-000000001611
> psql:<stdin>:105: NOTICE:  PASS same-slot scheduling booking rejected: 23P01 conflicting key value violates exclusion constraint "scheduling_host_no_overlap"
> psql:<stdin>:105: NOTICE:  PASS adjacent scheduling booking accepted after its prep buffer: 00000000-0000-4000-8000-000000001614
> psql:<stdin>:105: NOTICE:  PASS occupied slot has one logical booking and zero rejected booking or reservation rows
> summary: 5 pass / 0 fail / 0 skip
> disposable_container_removed=true
> ```

### Preview-origin mismatch at the Next16 finish

> Next15 recorded this provider identity for the designated immutable origin `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app`. Its closing stands as quoted. “Scheduling Release Engineering owns reconciling and recording the approved immutable origin and matching marker once the actual PR #160 candidate publishes.” [Next15 origin closing][next15] · [Origin deploy receipt][origin]

> ```json
> {"id":"6b0c1f0ebd18819b88c1e767","review_id":92,"commit_ref":"af1070f8b969960141b0183fce98e1b403f8b9b2","context":"deploy-preview","state":"ready","published_at":null}
> ```

At Next17 opening the Netlify record identifies the different immutable permalink for review 160. The fresh marker remains unreachable. The historical mismatch stays in the record, with Scheduling Release Engineering's exact-head origin and matching-marker responsibility. [S16-4 origin receipt and owner][checks]

### All D10 policy rows and time-zone defect

The following are the original S16-5 rows. S16-5 described 13 D10 rows and listed the recorded assignment scope separately. The D10-A installed rule and local expiry read are included. [S16-5 policy-completeness source][policy]

> | Element and required surface | Evidence and closing |
> | --- | --- |
> | 1a. Instant open blocks and first come first served. **LOCAL** database and **HOSTED PREVIEW** steps 8–10. | **Closed locally, carried.** S12-5's `D10 accepts the first instant booking inside a host open block` yielded `instant`, `scheduled`, one Calendar entry and one follow-up. The duplicate returned `SLOT_TAKEN`. The hosted collision also requires the S16-3 preview index receipt. |
> | 1b. Outside-hours request is pending. **LOCAL** database and booking UI, **HOSTED PREVIEW** step 19. | **Closed locally, carried.** S12-2 run B recorded `"mode":"request","before":{"status":"requested","calendar":0,"todos":0}`. The UI test reported `request-mode selection and receipt stay distinct from a confirmed appointment`. |
> | 2a. Host decision and booker state. **LOCAL** database and UI, **HOSTED PREVIEW** steps 19–21. | **Closed locally, carried.** S12-2 run B recorded `"after":{"status":"scheduled","calendar":1,"todos":1},"approvalReplay":"same single calendar entry and follow-up"`. S12-5's late approval returned `auto_declined`. Its manual decline released the slot with zero Calendar and follow-up rows. |
> | 2b. Website notice and native app push. **LOCAL** source and database, **HOSTED PREVIEW** step 20. | **Website and native queue closed locally, carried. Native app integration diagnosed-and-owned.** Run B recorded `website.status=unread`, `appPush.provider=native`, `appPush.status=queued` and `noTokenDevice=missing_push_token`. Both routes addressed the same host. The portal refreshes with `window.setInterval(refreshVisible, 30_000)`. The app/push maintainer owns the authenticated app registration path, the approved provider and token contract, the sender wired to the queue, and the delivered device receipt paired with the same website notice. The exact source distinction appears below. |
> | 2c. Manual 20–30 minute follow-up. **LOCAL** source. | **Closed as team practice, carried.** The S12-5 and S15-5 scoped searches for `manual follow.?up\|20.?30.minute(s)?\|20 to 30 minute(s)?\|call or text` in the scheduling UI and active booking-policy migrations exited `1` with no matches. Request submission calls `private.scheduling_notify_request(booking,'scheduling_booking_request')`. The scheduler's system actions are the host decision and scheduled expiry. |
> | 3. D10-A auto-decline and return to open slots. **LOCAL** configuration, job and UI, **HOSTED PREVIEW** step 23. | **Closed locally at 45 minutes, carried.** `private.scheduling_booking_policy.request_auto_decline_minutes` and `private.scheduling_request_timeout()` returned `45` in the installed local rule. S12-2 run F called the installed job and reported `2026-12-01T12:44:59.000Z -> 0 (requested), 2026-12-01T12:45:00.000Z -> 1 (auto_declined), repeat -> 0`. The notice said `Pick an available time in the host's open blocks.` Its link selected the original host and purpose's instant slots. Preview database administration owns the managed registration, firing and return-path receipts. |
> | 4. Coach oversight, host toggle and founders' access to any coach. **LOCAL** database and source, **HOSTED PREVIEW** step 16. | **Closed locally, carried.** S12-5 recorded `D10 rejects ineligible bookers at the coach RPC, honors the coach toggle, and allows both founders` and `D10 grants a client an allowed call after verified membership and a current coach assignment`. Ending the relationship revoked eligibility. The coach toggle left an audit event. |
> | 5. Equal-length preparation buffer for every host. **LOCAL** SQL and database, **HOSTED PREVIEW** step 22. | **Closed locally, carried.** The instant calculation uses `greatest(purpose.duration_minutes, coalesce(w.buffer_before_minutes,purpose.buffer_before_minutes))`; request uses `greatest(purpose.duration_minutes,purpose.buffer_before_minutes)`. S11-5 and S12-2 run F rejected the 30-minute `10:15` instant fixture with `SLOT_TAKEN` and admitted `10:30`. They rejected the 60-minute `13:45` request fixture with `SLOT_TAKEN` and admitted `14:00`. |
> | 6a. Editable meeting types. **LOCAL** database and UI, **HOSTED PREVIEW** step 18. | **Closed locally, carried.** S12-2 recorded `coaching_30` at 30, `coaching_60` at 60, `meet_greet` at 15, `consult_short` at 30, `consult_long` at 45 and a founder-only custom `private_planning` at 50. `20261201075104_scheduling_meet_and_greet_default.sql` applies 15 to the untouched seed and retains edited durations. |
> | 6b. Bookable closer population and increasing roster control. **LOCAL** database and source, **HOSTED PREVIEW** step 18. | **Synthetic capability closed locally, actual roster diagnosed-and-owned.** S12-5 recorded `configured team host rosters can narrow across synthetic closer tiers` and `an explicitly provisioned Health Advocate can host without unrelated staff access`. Scheduling ownership and the authorized staff access administrator own the signed-off closer roles and relationships, identity matches, scoped permissions and preview readback. |
> | 6c. Typical Monday–Saturday availability. **LOCAL** UI and configuration, **HOSTED PREVIEW** step 4. | **Closed locally, carried.** S12-5 reported `Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date`. The week control uses `[1, 2, 3, 4, 5, 6, 0]`. Saved windows control the actual open days. |
> | 7a. Per-window time zone, capacity, buffers, notice, horizon and copying. **LOCAL** SQL, database and founder form, **HOSTED PREVIEW** steps 4–5. | **Persisted controls closed locally, carried. Copy diagnosed-and-fixed on the handoff and diagnosed-and-owned for the live candidate.** S12-5 reported `window-specific timezone, buffers, and capacity agree in listing and booking and keep conflicts by name`, `weekly notices and horizons replace inherited limits without turning ineligible openings into requests`, and `weekly and date-specific openings retain window limits, including zero, while closures omit them`. The new differential below verifies preview and save. Scheduling Release Engineering owns candidate integration and exact-head checks before hosted copy acceptance. |
> | 7b. Full purpose fields, future-only changes, named conflicts, audit and capability with no windows. **LOCAL** SQL, database and UI, **HOSTED PREVIEW** steps 3–7 and 14–16. | **Closed locally, carried.** S12-5 recorded `named conflict warning blocks silent edits, supports cancel and requires confirmation of a new conflict` and `founder can clone, deactivate and reactivate data-backed purposes`. The acknowledgment surfaced `person_name`, kept the existing booking `scheduled`, inserted `scheduling_config_audit`, and returned `[]` for the empty-window test. Purpose fields comprised duration, eligible hosts, permitted bookers, participants, location or link, preparation, reminders and follow-up tasks. |
> | Recorded assignment scope. **LOCAL** UI, **HOSTED PREVIEW** steps 11–12 and 17. | **Closed locally, carried.** S12-5 reported `booked appointment renders in calendar list and Scheduled board for authorized staff and advocate` and `owner assigns a board task; advocate sees both sources in My Work and moves assigned tasks`. |

At S16-5's branch head `c61e13e5b84333d29e5ce055818c1d1294ee72a6` the repair code change is `fb9e9722347862352cf5f214cb360a9abf802827`. The opening candidate was `93be693f7890cf553fb70293ca43dcef34361ead`. `git merge-base --is-ancestor fb9e9722347862352cf5f214cb360a9abf802827 93be693f7890cf553fb70293ca43dcef34361ead` exited `1`, and the candidate and repair differ in `portal/portal-scheduling-setup.js`. The branch and candidate therefore carry the distinct closing forms in row 7a. [S16-5 repair and verification][policy]

> The original repair is `3ec357d48edcb0f90d5074f399c8816af6a7a2c9` on `codex/rva-sn13-5` at `288ce706bb398985c12c9d6d2ebaafbf515d8d38`. S14-5 documented the repeated-hour candidate failure. S15-5 at `56c1990df321d0f1e1750ee55fdbfcd44e2601c0` verified the repair and a mixed-zone destination boundary. `git ls-remote origin` read back both handoff refs. `git merge-base --is-ancestor 3ec357d48edcb0f90d5074f399c8816af6a7a2c9 93be693` exited `1`. [Original repair](https://github.com/eaglevisiondigital/revitalizedacademy/commit/3ec357d48edcb0f90d5074f399c8816af6a7a2c9) · [S15-5 differential](https://github.com/eaglevisiondigital/revitalizedacademy/blob/56c1990df321d0f1e1750ee55fdbfcd44e2601c0/docs/engineering/scheduling-next15/s15-5-d10-booking-policy.md#local-availability-copy-defect)
>
> The fresh founder form fixture copies a recurring Berlin opening from March 21 to March 28, 2027. The host is in Chicago, whose offset stays the same across those dates. Berlin changes from UTC+1 to UTC+2. Preview must preserve the Berlin wall clock and 14-day booking horizon without writing the fixture. The save RPC must receive the same opening while preserving the original weekly rule. On `93be693` JavaScript with the new test, the run exited `1`.
>
> ```text
> NODE_PATH=/workspace/revitalizedacademy/node_modules node --test --test-name-pattern='copy preview and save preserve wall time across the opening zone clock change' tests/staff-scheduling-setup.cjs
> ℹ tests 1
> ℹ pass 0
> ℹ fail 1
> ℹ skipped 0
> actual:   [ '2027-03-28T09:00:00.000Z', '2027-03-28T10:30:00.000Z', 'America/Chicago', 14 ]
> expected: [ '2027-03-28T08:00:00.000Z', '2027-03-28T09:30:00.000Z', 'Europe/Berlin', 14 ]
> ```
>
> The candidate used the host's zone for both endpoints and the copied record. The handoff code commit `fb9e9722347862352cf5f214cb360a9abf802827` ports the existing repair that selects `row.time_zone || zone`, shifts from the source wall clock, and clips the resulting interval to the destination day. `git diff --exit-code 3ec357d48edcb0f90d5074f399c8816af6a7a2c9 -- portal/portal-scheduling-setup.js` and `git diff --exit-code 93be693 -- supabase` both exited `0` with no output.
>
> ```text
> NODE_PATH=/workspace/revitalizedacademy/node_modules node --test tests/staff-scheduling-setup.cjs
> ✔ copy day and week preserve each opening time zone across different daylight transitions
> ✔ copying an opening into a repeated local hour keeps both endpoints and booking controls
> ✔ copy preview and save preserve wall time across the opening zone clock change
> ✔ mixed-zone copying preserves the existing window past the destination day boundary
> ℹ tests 13
> ℹ pass 13
> ℹ fail 0
> ℹ skipped 0
> ```
>
> The standing frontend suite also exited `0` on S16-5's repaired executable tree.
>
> ```text
> NODE_PATH=/workspace/revitalizedacademy/node_modules npm run test:scheduling
> ℹ tests 128
> ℹ pass 128
> ℹ fail 0
> ℹ skipped 0
> ```

### Hosted prerequisites and owners at the Next16 finish

> The four diagnosed-and-owned rows are founder sign-in fixture receipts (2), hosted index-backed collision controls (10), approved closer roster (18), and native device delivery (20). The designated preview fixture administrator owns exact-project Auth mapping, roles, seed and synthetic isolation receipts. Preview Scheduling and authorized staff access administration own the approved closer fixtures and booker relationships. S16-3 names the preview route, administrator and SQL source gaps for step 10. The native app and push maintainer owns app-side device registration, the approved sender and correlated hosted delivery. S16-2's local runner established queued device eligibility even though hosted delivery remains unproved. [Local proof rows and owner actions][local] · [Migration receipt][schema]

> The D10 decision is closed. Policy acceptance still requires the native app delivery, approved closer roster, copy repair in an approved candidate, and the hosted proofs for that published candidate.

Exact-project founder/advocate fixture role and synthetic isolation receipts, approved closer fixtures, native registration/sender/device receipt, the preview migration and index receipt, hosted website notice and 45-minute hosted timing and return path retain their named owners in the one-pass package. The direct preview host and preview database route are the distinct Next17 opening blockers above. [One-pass prerequisites][onepass] · [Preview migration receipt][schema]

### Historic David list and record gaps

S16-6's committed David list included existing action-board item 11, narrated in its historical form immediately below. DT's verified subsequent execution closes it as stated above. It transfers to no current David list. The standalone task gap prevents confirmation of a longer historical list or its composer state. [S16-6 historical David list][consolidation]

Existing action-board item 11, carried for the record. [S16-4 exact packaged action][checks]

> 1. Open the revitalizedacademy project in Netlify.
> 2. Under Builds > Deploy Previews, add the variable named exactly RVA_R12_PREVIEW_PUBLISHABLE_KEY, with the same preview publishable key value David entered in the Codex environment.
> 3. Rebuild the PR #160 deploy preview.
> 4. The published deploy receipt, with a matching /scheduling-build.json at the candidate head, is the evidence the gate has lifted.

The R12-2 and R12-5 migration owners hold the independent appointments index and rollback source record or approved reconciliation. The Netlify project maintainer owns the first failed command and first exception in historical build transcripts `6b0e7d6e8dbb5c8f46eb8ff8` and `6b0de8fe8b8f006bc8804f53`. The historical task submitter and DT hold the exact interim wording about ten scheduling days replacing 90. Preview Scheduling and authorized staff access administration hold the approved closer fixtures, and the authorized preview fixture administrator holds the exact-project synthetic setup receipts. [S16-3 source gap][schema] · [S16-4 build-record gaps][checks] · [S16-5 policy gaps][policy]

### Next16 proof section as served by GitHub

> ### Scheduling Next Round 16 proof · MODE L
>
> **MODE L: NOT PRODUCTION READY**
>
> MODE L, the gate still stands CLOSED and this round closes the non-hosted remainder.
>
> Hosted acceptance stands at **0/18 carried and 0/24 total**. All 24 hosted steps were unrun. The local remainder is **18 CLOSED LOCAL, 2 HOSTED-ONLY and 4 DIAGNOSED-AND-OWNED**. The one-pass package carries the ordered proof, fixture inputs and preview migration dependency. [Remainder and one-pass verification](https://github.com/eaglevisiondigital/revitalizedacademy/tree/0ada7396a8bcd377583ee72a22adce75893e3fa6/docs/engineering/scheduling-next16)
>
> Netlify Get Deploy returned the following exact-candidate record.
>
> ```json
> {"id":"6b0e7d6e8dbb5c8f46eb8ffa","state":"error","error_message":"Failed during stage 'building site': Build script returned non-zero exit code: 2","commit_ref":"93be693f7890cf553fb70293ca43dcef34361ead","review_id":160,"branch":"codex/rva-r12-6","published_at":null,"context":"deploy-preview"}
> ```
>
> The matching `/scheduling-build.json` awaits publication. The designated origin's provider record identifies PR #92. Scheduling Release Engineering owns the approved exact-head origin and match. David's existing item 11 covers the `RVA_R12_PREVIEW_PUBLISHABLE_KEY` Deploy Previews binding and rebuild. [Netlify deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa) · [Publication and binding](https://github.com/eaglevisiondigital/revitalizedacademy/blob/ad3e210eb87b585ec0f5085a37ce75fa66664c44/docs/engineering/scheduling-next16/s16-4-merge-readiness.md)
>
> The direct preview Supabase probe returned the following.
>
> ```text
> curl: (56) CONNECT tunnel failed, response 403
> HTTP 000 CONNECT 403
> curl exit 56
> ```
>
> The Managed Cloud Environment admin owns direct route restoration and origin readback. Preview applies and provider receipts are zero. The new local same-slot control returned `23P01` and `5 pass / 0 fail / 0 skip`. Nine forward SQL files and nine paired rollbacks matched the candidate byte for byte. The production set remains unapplied. [Migration receipt](https://github.com/eaglevisiondigital/revitalizedacademy/blob/06e0688677d568e68a275414980d3681f2ba3daf/docs/engineering/scheduling-next16/s16-3-preview-migration-receipt.md)
>
> The draft candidate `93be693f7890cf553fb70293ca43dcef34361ead` is conflict-free against live `main` at `1c685b61afc511e24e4e410a9ade2608c8790c0c`. Carried exact-head local pass/fail/skip counts are **282/0/0 database, 124/0/0 scheduling frontend, 40/0/0 Edge, 20/0/0 assessment and 14/0/0 rollback**. Both exact-head Actions returned `completed, success`. GitHub still reports `mergeable_state: unstable` and Netlify deploy status `failure`. [Exact-head evidence](https://github.com/eaglevisiondigital/revitalizedacademy/blob/ad3e210eb87b585ec0f5085a37ce75fa66664c44/docs/engineering/scheduling-next16/s16-4-merge-readiness.md)
>
> D10-A remains set to 45 minutes. The Berlin clock-change copy regression failed on the live candidate. The repair on `codex/rva-sn16-5` passed 13 focused and 128 scheduling tests with zero failures and skips. Scheduling Release Engineering owns approved candidate integration and exact-head verification. The production switch-over remains unexecuted. [Policy and repair](https://github.com/eaglevisiondigital/revitalizedacademy/blob/c61e13e5b84333d29e5ce055818c1d1294ee72a6/docs/engineering/scheduling-next16/s16-5-d10-booking-policy.md)
>
> [Consolidation](https://github.com/eaglevisiondigital/revitalizedacademy/blob/codex/rva-sn16-6/docs/engineering/scheduling-next16/s16-6-consolidation.md) · [Release package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/codex/rva-sn16-6/docs/engineering/scheduling-next16/release-package.md)

[establishment]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/27dc08ce9689f62879eb03ae8382ae4dd821d7bf/docs/engineering/scheduling-next16/s16-1-establishment.md
[gate]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/6667c6ea516cb7df0d7855b636ec05a8f25682c2/docs/engineering/scheduling-next16/s16-2-gate.md
[local]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/0ada7396a8bcd377583ee72a22adce75893e3fa6/docs/engineering/scheduling-next16/s16-2-local-remainder.md
[onepass]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/0ada7396a8bcd377583ee72a22adce75893e3fa6/docs/engineering/scheduling-next16/s16-2-one-pass-verification.md
[schema]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/06e0688677d568e68a275414980d3681f2ba3daf/docs/engineering/scheduling-next16/s16-3-preview-migration-receipt.md
[checks]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/ad3e210eb87b585ec0f5085a37ce75fa66664c44/docs/engineering/scheduling-next16/s16-4-merge-readiness.md
[policy]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/c61e13e5b84333d29e5ce055818c1d1294ee72a6/docs/engineering/scheduling-next16/s16-5-d10-booking-policy.md
[consolidation]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/d5bee031477b4073520f5f8bb788f67a99f1cff2/docs/engineering/scheduling-next16/s16-6-consolidation.md
[prior]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/86c6df8e69f61701e92cd1678bd1c4100f239955/docs/engineering/scheduling-next14/s14-2-local-remainder.md
[runs]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/c0622a645d2a51bd04ff4b03dbda03ea82787637/docs/engineering/scheduling-next11/s11-2-local-remainder.md#executed-evidence
[migration]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7cbb07646a4823ca7d9807bc9764272b75752a60/docs/engineering/scheduling-next15/s15-3-preview-migration-receipt.md
[prior-remainder]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/fb45f291ae96f58350cb93b901eeb502615db7cf/docs/engineering/scheduling-next15/s15-2-local-remainder.md
[next15]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/fb45f291ae96f58350cb93b901eeb502615db7cf/docs/engineering/scheduling-next15/s15-2-local-remainder.md#step-20-local-website-notification-order-and-recipient-isolation
[current-migration]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/06e0688677d568e68a275414980d3681f2ba3daf/docs/engineering/scheduling-next16/s16-3-preview-migration-receipt.md
[deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa
[sf2]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/0628455e6cc522120757f9888dc8eeceba816cc6/docs/engineering/scheduling-followup/sf-2-preview-migrations.md
[queries]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-preview-migration-receipt.md#single-clearing-action-and-provider-receipt-form
[package]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md
[compare]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/ef55cfdfae0e363782b6e2f74e8d2c6b938d1d29/docs/engineering/scheduling-next13/s13-3-local-overlap/verify-migration-package.py
[exclusion]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/c1c145e86c85a0009953d14ab35e5499dd7f8426/supabase/migrations/20261130051859_round12_scheduling_rules.sql#L130-L140
[rpc]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/93be693f7890cf553fb70293ca43dcef34361ead/supabase/migrations/20261201074308_scheduling_window_booking_controls.sql#L453-L458
[f1]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md#supabasemigrations20261130051859_round12_scheduling_rulessql
[r1]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md#supabaserollbacks20261130051859_round12_scheduling_rulessql
[f2]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md#supabasemigrations20261130051918_round12_calendar_and_project_taskssql
[r2]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md#supabaserollbacks20261130051918_round12_calendar_and_project_taskssql
[f3]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md#supabasemigrations20261130202000_d10_booking_policysql
[r3]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md#supabaserollbacks20261130202000_d10_booking_policysql
[f4]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md#supabasemigrations20261130211614_d10_team_scheduling_hostssql
[r4]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md#supabaserollbacks20261130211614_d10_team_scheduling_hostssql
[f5]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md#supabasemigrations20261130224709_d10_advocate_team_hostssql
[r5]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md#supabaserollbacks20261130224709_d10_advocate_team_hostssql
[f6]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md#supabasemigrations20261201001949_d10_request_outcome_linkssql
[r6]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md#supabaserollbacks20261201001949_d10_request_outcome_linkssql
[f7]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md#supabasemigrations20261201073914_d10a_booking_request_timeoutsql
[r7]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md#supabaserollbacks20261201073914_d10a_booking_request_timeoutsql
[f8]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md#supabasemigrations20261201074308_scheduling_window_booking_controlssql
[r8]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md#supabaserollbacks20261201074308_scheduling_window_booking_controlssql
[f9]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md#supabasemigrations20261201075104_scheduling_meet_and_greet_defaultsql
[r9]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md#supabaserollbacks20261201075104_scheduling_meet_and_greet_defaultsql
[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[comparison]: https://github.com/eaglevisiondigital/revitalizedacademy/commit/18dcd66181b7578791d6327e08201fec1a2afe77
[branch]: https://api.github.com/repos/eaglevisiondigital/revitalizedacademy/branches/main
[rulesets]: https://api.github.com/repos/eaglevisiondigital/revitalizedacademy/rulesets?includes_parents=true
[regression]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46602393204/job/142486620484
[assessment]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46602393299/job/142486621126
[historical]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0de8fe8b8f006bc8804f55
[origin]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0c1f0ebd18819b88c1e767
[config]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/93be693f7890cf553fb70293ca43dcef34361ead/netlify.toml
[staging]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/93be693f7890cf553fb70293ca43dcef34361ead/scripts/staging/config.cjs
[sql]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md
[s15-onepass]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/fb45f291ae96f58350cb93b901eeb502615db7cf/docs/engineering/scheduling-next15/s15-2-one-pass-verification.md
[inputs]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/c0622a645d2a51bd04ff4b03dbda03ea82787637/docs/engineering/scheduling-next11/s11-2-one-pass-verification.md#fixed-fixtures-and-input-sources
[ordered]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/c0622a645d2a51bd04ff4b03dbda03ea82787637/docs/engineering/scheduling-next11/s11-2-one-pass-verification.md#ordered-24-steps
