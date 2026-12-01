# S11-6 scheduling consolidation

**MODE L: NOT PRODUCTION READY**

The five handoffs delivered local evidence and an ordered hosted verification package. Hosted scheduling acceptance closed at **0/18 carried and 0/24 total** (0 passed, 24 unrun, 0 skipped). The local and code-level remainder comprises **18 CLOSED LOCAL, 2 HOSTED-ONLY, 4 DIAGNOSED-AND-OWNED**. [Local evidence and all 24 rows][local] · [One-pass package][onepass] · [Release package](release-package.md)

## Opening gate

MODE L, the gate still stands CLOSED and this round closes the non-hosted remainder.

The required surface was Netlify provider metadata and, conditional on exact-head publication, the designated preview host. GitHub exact-head status reported `{"context":"netlify/revitalizedacademy/deploy-preview","state":"failure","target_url":"https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa"}`. S11-2's Netlify deploy read returned these publication fields. [Opening gate][gate] · [Netlify deploy][netlify]

```json
{
  "id": "6b0e7d6e8dbb5c8f46eb8ffa",
  "build_id": "6b0e7d6e8dbb5c8f46eb8ff8",
  "review_id": 160,
  "commit_ref": "93be693f7890cf553fb70293ca43dcef34361ead",
  "context": "deploy-preview",
  "state": "error",
  "published_at": null,
  "error_message": "Failed during stage 'building site': Build script returned non-zero exit code: 2",
  "summary": {"status":"unavailable","messages":[]}
}
```

The site list showed the same latest deploy and `"hasActiveDeploys":false`. The conditional `/scheduling-build.json` read at `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app` awaits exact-head publication. The deploy detail omits variable binding. S11-4's site exact-name filter returned `{"listed":38,"matches":[]}` and its team lookup returned `No env var found matching key: RVA_R12_PREVIEW_PUBLISHABLE_KEY`. The separate Cloud runtime name readback is `ready`. The exact failed command and first exception are in the Netlify project maintainer's build transcript. The historical `dfc7290` deploy also remains an unpublished build-stage exit 2. [Exact and historical publication evidence][s114]

S11-2 directly ran the required HOSTED PREVIEW transport probe without credentials.

```sh
curl --silent --show-error --head --max-time 12 --output /dev/null --write-out 'HTTP %{http_code}\n' https://ferlxtisjxdvkjkgkqiy.supabase.co
```

```text
curl: (56) CONNECT tunnel failed, response 403
HTTP 000
```

The command exited 56. The Managed Cloud Environment administrator owns restoring the direct preview route, publishing and reading back the enforced rule, and obtaining an origin status line. [Opening gate][gate] · [Migration receipt][schema]

## Verified handoffs

`git ls-remote origin 'refs/heads/codex/rva-sn11-*' refs/pull/160/head refs/heads/main` returned each of the five branch heads below, live main `1c685b61afc511e24e4e410a9ade2608c8790c0c`, and exact PR #160 head `93be693f7890cf553fb70293ca43dcef34361ead`.

| Branch | GitHub head | Accepted evidence and open items |
| --- | --- | --- |
| `codex/rva-sn11-1` | `6338445de5ea5adf1058d9b30e8c57641bbf5e89` | GitHub established all six Next10 heads and zero handoff PRs, the prior committed close, and 13 original S10-5 policy rows. Prior checks were 282 DB, 124 frontend, 40 Edge, 20 assessment, 14 rollback, with zero failures or skips. Prior hosted acceptance was 0/24. The original Codex task read returned `http=403 connect=200 exit=0` and `Domain forbidden`. The task submitter and DT hold the standalone transcript and exact interim next-ten-days wording. [Establishment and historical quotes][s111] |
| `codex/rva-sn11-2` | `c0622a645d2a51bd04ff4b03dbda03ea82787637` | Gate committed first at `6330a5bab064eeeab498fa807b98bab4deaf0d41`. The remainder covers all 24 steps. The real founder UI and local DB run passed 1/0/0, request DB run 16/0/0, and board/My Work component run 2/0/0. The four diagnosed rows cover founder sign-in fixture readback, hosted/index-backed conflict evidence, approved closer roster, and native delivery. [Gate][gate] · [Remainder and commands][local] · [One-pass package][onepass] |
| `codex/rva-sn11-3` | `a1022a1b40e5aa3c845a32ad813b9967ed50b41f` | Zero preview applies and receipts on the direct route. Local database controls passed 4/0/0. The shipped scheduling exclusion rejected the conflict with SQLSTATE `23P01`, left one booking and reservation, admitted a touching slot and left zero fixture rows after rollback. Nine forward and nine rollback files match the candidate and prior package `18/18`; the pinned originals match `4/4`. The approved concurrent `public.appointments` index and rollback source remains an independent gap with R12-2/R12-5 migration owners. [Receipt and exact command][schema] · [Ordered full SQL][sql] |
| `codex/rva-sn11-4` | `17231f25cea7e8d79014310e5307c743c25a0e32` | GitHub returned `state:open`, `draft:true`, `merged:false`, `mergeable:true`. Server comparison `18dcd66181b7578791d6327e08201fec1a2afe77` agrees with a clean local comparison of live main and the candidate. Five exact-head local checks exited 0 at 282/124/40/20/14 passes, zero failures and skips. Exact-head Actions regression and assessment completed successfully. The Netlify check remains failed and unpublished. [Commands and outputs][s114] |
| `codex/rva-sn11-5` | `20fa4d6256319bebc143cd83620a22e41aef21ea` | Thirteen policy rows re-issued. Local timed and ordinary database cases each passed 16/0/0, and the targeted UI re-observation passed 24/0/0. The test-only additions preserve the exact PR application and SQL tree. The app/push owner and Scheduling with staff access administration hold the named native delivery and actual roster gaps. [Policy rows, sources and output][policy] |

The historical check counts and pinned SQL reconcile to their exact source records. S11-1 carries the missing approved index source alongside the byte-for-byte package match. S11-2 retained the inherited one-pass package's verified checksum `f5850842550dbffb713d210f6333adc4a46eb3e3cedfd06ba5b992026f098fd2` and documented the expanded 24-step instructions. Release Engineering owns recording the exact published deploy identity and resolving a mismatch with the designated historical gate hostname. The preview fixture administrator owns confirming approved private fixture and delivery-isolation readbacks. [Establishment][s111] · [Preview receipt][schema] · [One-pass package][onepass]

## Exact candidate checks

The required LOCAL checks were rerun on clean candidate `93be693f7890cf553fb70293ca43dcef34361ead`. One rollback fixture setup collided on the cluster-wide `authenticated` role during parallel bootstrapping. A dedicated PostgreSQL instance reproduced the intended isolated setup and passed. A supplemental local Deno type check hit the JSR dependency route's `CONNECT 403`. The exact-head GitHub regression job independently reported success for the frozen type check. [S11-4 complete record][s114]

| Suite | Command | Quoted local output |
| --- | --- | --- |
| Database | `RVA_TEST_PGPORT=25411 npm run test:backend` | `ℹ tests 282`, `ℹ pass 282`, `ℹ fail 0`, `ℹ skipped 0` |
| Focused frontend | `TZ=America/Chicago npm run test:scheduling` | `ℹ tests 124`, `ℹ pass 124`, `ℹ fail 0`, `ℹ skipped 0` |
| Edge | `deno test --allow-env --frozen --cached-only --config supabase/functions/deno.json tests/edge/` | `ok \| 40 passed \| 0 failed (140ms)`, zero ignored |
| Assessment | `node --test tests/assessment-person.cjs` | `ℹ tests 20`, `ℹ pass 20`, `ℹ fail 0`, `ℹ skipped 0` |
| Rollback | `RVA_TEST_PGPORT=25414 RVA_TEST_FILE=round12-scheduling-rules.test.cjs RVA_TEST_SCHEDULING_ROLLBACK=1 npm run test:backend` | `ℹ tests 14`, `ℹ pass 14`, `ℹ fail 0`, `ℹ skipped 0` |

## D10 policy closing

The row-by-row table distinguishes local behavior and configuration, carried re-observations, and required preview behavior. D10-A's installed value reads `private.scheduling_booking_policy.request_auto_decline_minutes = 45`. On isolated PostgreSQL process time, the job's actual entry point reported `12:44:59Z -> 0 (requested), 12:45:00Z -> 1 (auto_declined), repeat -> 0`. The resulting notice offered the original host and purpose's open slots. The 30- and 60-minute buffer cases rejected overlaps with `SLOT_TAKEN` and admitted the exact edges. The website notice and device job named the same host. The native job was `queued`, `attempt_count:0`, `sent_at:null`. The native integration owner must provide the approved registrar, provider sender and device-side receipt. The preview database administrator owns managed job timing evidence after the gate clears. [Policy table and evidence][policy]

| Policy row | Current evidence surface and status |
| --- | --- |
| 1a. Instant open blocks | LOCAL scheduling RPC accepted the first booking and returned `SLOT_TAKEN` for its competitor. Hosted steps 8–10 await publication and the preview receipt. |
| 1b. Outside-hours requests | LOCAL request started `requested` with zero calendar and follow-up rows. Hosted step 19 awaits publication. |
| 2a. Approval and booker status | LOCAL approved request became `scheduled` with one calendar item and one follow-up. Repeat approval preserved this single pair. Hosted steps 19–21 await publication. |
| 2b. Website and native notice | LOCAL produced one private website notice and one queued job for the same host. The app/push maintainer owns the authenticated registrar, provider sender and device receipt. Hosted step 20 remains open. |
| 2c. Manual follow-up | A LOCAL scoped source search for automated 20–30-minute follow-up returned no matches, exit 1. The booker's call or text remains a team practice. |
| 3. D10-A | LOCAL job trigger proved the ruled 45-minute boundary and open-block return link. Preview database administration owns the managed job and hosted timing for step 23. |
| 4. Oversight and founder coach access | LOCAL tests exercised structural booker eligibility, host toggle, and both founders' access. Hosted step 16 awaits preview and role fixtures. |
| 5. Prep buffer | LOCAL tests returned `SLOT_TAKEN` for overlapping 30- and 60-minute prep intervals and admitted the exact boundaries. Hosted step 22 awaits preview. |
| 6a. Editable meeting types | LOCAL configured and booked 30/60-minute coaching, 15-minute Meet and Greet, 30/45-minute consultation, and a custom founder-only 75-minute purpose. Hosted step 18 awaits preview. |
| 6b. Closer population and permissions | LOCAL tested synthetic closer tiers and individually scoped permissions. Scheduling and staff access administration own the actual approved roster and its permissions. |
| 6c. Monday–Saturday | LOCAL UI re-observed weekly selection for Monday through Saturday and a one-date closure. Hosted step 4 awaits preview. |
| 7a. Weekly and dated opening controls | LOCAL founder UI and PostgreSQL persisted separate time zones, caps, buffers, notices and horizons. Hosted steps 4–5 await preview. |
| 7b. Purpose, conflict, audit, empty host | LOCAL exercised the full purpose fields, named conflict, unchanged scheduled booking, audit row and an enabled host with zero slots. Hosted steps 3–7 and 14–16 await preview. |

## David list

Action-board item 11 is the remaining David-owned action for the existing preview Supabase publishable key, with its Netlify binding limited to Builds and Deploy Previews.

> 1. Open the revitalizedacademy project in Netlify.
> 2. Under Builds > Deploy Previews, add the variable named exactly RVA_R12_PREVIEW_PUBLISHABLE_KEY, with the same preview publishable key value David entered in the Codex environment.
> 3. Rebuild the PR #160 deploy preview.
> 4. The published deploy receipt, with a matching /scheduling-build.json at the candidate head, is the evidence the gate has lifted.

The production switch-over and its preconditions are specified in the [release package](release-package.md). The locked baseline remains in place and production SQL remains unapplied. [Production baseline][production]

## Draft PR proof record readback

S11-6 inserted the Next11 proof before the Round 10 heading and preserved the previous description byte for byte. GitHub independently read back the exact submitted description. The prior body was 40,458 UTF-8 bytes with SHA-256 `c1e6a6eb3381bfe398852ef0b94f2f104961bfb6565a68348a9fe964cbdf08c8`. [Draft PR #160][pr]

```text
body_match=true
old_bytes_preserved=true
body_utf8_bytes=44404
body_sha256=774b0243c6aa11d70aa27af1983fa24d567bfe0cf72de78377d778d787309910
state=open
draft=true
merged=false
mergeable=true
head_sha=93be693f7890cf553fb70293ca43dcef34361ead
updated_at=2026-12-01T09:17:39Z
```

[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[s111]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/6338445de5ea5adf1058d9b30e8c57641bbf5e89/docs/engineering/scheduling-next11/s11-1-establishment.md
[gate]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/6330a5bab064eeeab498fa807b98bab4deaf0d41/docs/engineering/scheduling-next11/s11-2-gate.md
[local]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/c0622a645d2a51bd04ff4b03dbda03ea82787637/docs/engineering/scheduling-next11/s11-2-local-remainder.md
[onepass]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/c0622a645d2a51bd04ff4b03dbda03ea82787637/docs/engineering/scheduling-next11/s11-2-one-pass-verification.md
[schema]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/a1022a1b40e5aa3c845a32ad813b9967ed50b41f/docs/engineering/scheduling-next11/s11-3-preview-migration-receipt.md
[sql]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/a1022a1b40e5aa3c845a32ad813b9967ed50b41f/docs/engineering/scheduling-next11/s11-3-production-migration-set.md
[s114]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/17231f25cea7e8d79014310e5307c743c25a0e32/docs/engineering/scheduling-next11/s11-4-merge-readiness.md
[policy]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/20fa4d6256319bebc143cd83620a22e41aef21ea/docs/engineering/scheduling-next11/s11-5-d10-booking-policy.md
[netlify]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa
[production]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e
