# S18-4 · PR #160 candidate and preview verification

**MODE A · Exact-head preview verified.** GitHub reports the exact candidate conflict-free against live main. The separate D10 time-zone repair and the preview Supabase route remain open for this candidate. S18-6 owns the draft proof record and release verdict. [Draft PR][pr] · [S18-2 gate][gate]

| Item | Required surface | Actual surface |
| --- | --- | --- |
| Live PR, base, conflict and staleness | GitHub, with local inspection of the returned comparison ref | GitHub connector, remote refs, LOCAL Git comparison |
| Standing checks and rollback | LOCAL disposable test environment; GitHub Actions for CI readback | LOCAL Node, Deno and disposable PostgreSQL; GitHub Actions connector |
| Exact-head deploy and build marker | Netlify provider and HOSTED PREVIEW | Netlify deploy lookup and S18-2's direct HOSTED PREVIEW probe |
| Preview-origin mismatch and key gate history | Prior GitHub evidence and current provider evidence | S17-4 and S18-1 source records, Netlify and S18-2 |
| Locked production build precondition | LOCAL source and no-input guard | LOCAL source and guard only |

## Live candidate

The GitHub `fetch_pr` connector returned these fields for PR #160. [Draft PR][pr]

```json
{"state":"open","merged":false,"mergeable":true,"draft":true,"base":"main","base_sha":"bb35770b986bfd8a01601103818adabda407f8ca","head":"codex/rva-r12-6","head_sha":"a51a4f00c229375c6ad8835dae93aa49a1dcdc56","merge_commit_sha":"166e9967497c2b3d8e5a0310fc26feb8df69dd32","commits":1,"changed_files":72}
```

`git ls-remote origin refs/heads/main refs/pull/160/head refs/pull/160/merge` returned:

```text
bb35770b986bfd8a01601103818adabda407f8ca refs/heads/main
a51a4f00c229375c6ad8835dae93aa49a1dcdc56 refs/pull/160/head
166e9967497c2b3d8e5a0310fc26feb8df69dd32 refs/pull/160/merge
```

`git merge-base bb35770 a51a4f0` returned `bb35770b986bfd8a01601103818adabda407f8ca`, and `git rev-list --left-right --count bb35770...a51a4f0` returned `0 1`. The candidate's sole parent is `bb35770b986bfd8a01601103818adabda407f8ca`. `git fetch --no-tags origin refs/pull/160/merge` followed by `git show -s --format='%H %P %T' FETCH_HEAD` returned the following comparison and `git diff --exit-code a51a4f0 FETCH_HEAD` exited 0 with empty output. The current base already sits beneath the candidate and requires no refresh. [Candidate][candidate] · [GitHub comparison][comparison]

```text
166e9967497c2b3d8e5a0310fc26feb8df69dd32 bb35770b986bfd8a01601103818adabda407f8ca a51a4f00c229375c6ad8835dae93aa49a1dcdc56 d1ee1c3b790718c024e886c3056d1dbeced9d897
```

## Exact-candidate suites

The LOCAL runs used the candidate tree `d1ee1c3b790718c024e886c3056d1dbeced9d897` from the isolated S18-4 worktree. The database harness restores the pinned repository fixture `afed8496a80338aa81476397c75654c30f923e5a` with the candidate's scheduling SQL and tests into newly created databases on loopback PostgreSQL. The two completed rehearsals use distinct disposable PostgreSQL 17.10 instances of `pgvector/pgvector:0.8.2-pg17`, Docker digest `sha256:feb68f4f15446397d8cac7f4fe48fe4586de83160d1fc48b46283312d1a33966`. The image's `psql` reads the harness files in their given order through a local wrapper.

| Suite | Command | Quoted output | Pass / fail / skip |
| --- | --- | --- | --- |
| Database | `RVA_TEST_PGHOST=127.0.0.1 RVA_TEST_PGPORT=25444 TZ=America/Chicago npm run test:backend` | `Restored live baseline + forward migrations into an empty local database.` `ℹ tests 282`, `ℹ pass 282`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 291006.157055`. Exit 0. | 282 / 0 / 0 |
| Scheduling frontend | `TZ=America/Chicago npm run test:scheduling` | `ℹ tests 124`, `ℹ pass 124`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 447229.360423`. Exit 0. | 124 / 0 / 0 |
| Edge | Deno 2.9.6, `deno test --allow-env --frozen --config supabase/functions/deno.json tests/edge/` | `running 16 tests from ./tests/edge/production_client_lifecycle_test.ts`, `running 24 tests from ./tests/edge/vitality_resume_test.ts`, `ok \| 40 passed \| 0 failed (499ms)`. Exit 0. | 40 / 0 / 0 |
| Assessment | `TZ=America/Chicago node --test tests/assessment-person.cjs` | `ℹ tests 20`, `ℹ pass 20`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 465951.054958`. Exit 0. | 20 / 0 / 0 |
| Rollback rehearsal | `RVA_TEST_PGHOST=127.0.0.1 RVA_TEST_PGPORT=25445 RVA_TEST_FILE=round12-scheduling-rules.test.cjs RVA_TEST_SCHEDULING_ROLLBACK=1 TZ=America/Chicago npm run test:backend` | `Restored live baseline + forward migrations into an empty local database.` `ℹ tests 14`, `ℹ pass 14`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 110437.028838`. Exit 0. | 14 / 0 / 0 |

The initial concurrent rollback setup used the same cluster as the database suite. The restores raced at creation of the cluster-wide `supabase_storage_admin` role. Its exit 1 occurred before assertions, with `ERROR: duplicate key value violates unique constraint "pg_authid_rolname_index"` and `DETAIL: Key (rolname)=(supabase_storage_admin) already exists.` The rollback command above uses a new standalone cluster at `127.0.0.1:25445`, separating fixture initialization. It returned exit 0 and `✔ rollback in a populated local database archives Round 12 records and restores legacy configuration (174.192066ms)`.

The GitHub Actions readback carries the existing exact-candidate runs `46662027301` (regression job `142693883559`) and `46662027263` (assessment job `142693883573`). Both returned `"status":"completed","conclusion":"success"`. The regression job reports success for scheduling, backend, the locked-input guard, syntax, Deno type checking and Edge tests. These are existing CI results, distinct from this round's LOCAL runs. [Regression][regression] · [Assessment][assessment] · [S17-4 checkout record][previous]

The draft satisfies the live-main conflict and staleness check. S18-5's targeted availability-copy test on `a51a4f0` returned `✖ availability copy keeps the host-day selection and a half-hour repeated window boundary`, `ℹ pass 0`, `ℹ fail 1`, `ℹ skipped 0`. S18-5 ported the earlier repair and regression on its separate handoff branch as `0f117b722cf28fe8e984e02b9ee305abe497f575` and `1b8827fe66a725824dc7eaa68650913a137ad6ed`. Scheduling Release Engineering owns integrating these verified changes into the next approved candidate, rebuilding the preview and rechecking its exact head. The candidate repair and S18-6's draft proof update remain merge-readiness requirements. [S18-5 differential][policy]

## Netlify publication and exact receipt

Netlify Get Deploy returned the following fields for the current exact-head Deploy Preview in this round. [Netlify deploy][deploy]

```json
{"id":"6b0ed26456a14862ba9b02d2","build_id":"6b0ed26456a14862ba9b02d0","state":"ready","commit_ref":"a51a4f00c229375c6ad8835dae93aa49a1dcdc56","review_id":160,"branch":"codex/rva-r12-6","published_at":null,"context":"deploy-preview","updated_at":"2026-12-01T13:58:14.417Z","error_message":null,"links":{"permalink":"https://6b0ed26456a14862ba9b02d2--revitalizedacademy.netlify.app"}}
```

S18-2's direct `GET /scheduling-build.json` at the immutable host verified that this preview serves the exact candidate. The provider record separately reports `published_at:null`. [S18-2 gate][gate]

```text
connect=200 HTTP=200
curl exit 0
{"head":"a51a4f00c229375c6ad8835dae93aa49a1dcdc56","projectRef":"ferlxtisjxdvkjkgkqiy"}
```

S18-2 separately probed `ferlxtisjxdvkjkgkqiy.supabase.co` at `/rest/v1/` and captured the following reachability result. The Managed Cloud Environment admin owns restoring the exact direct preview Supabase route. Authenticated hosted acceptance and preview database verification require that route. [S18-2 gate][gate]

```text
HTTP/1.1 403 Forbidden
curl: (56) CONNECT tunnel failed, response 403
connect=403 HTTP=000
curl exit 56
```

The historical origin mismatch remains in the release record. S17-4 recorded that the former designated origin was tied to Netlify PR #92 and commit `af1070f8b969960141b0183fce98e1b403f8b9b2`. It assigned reconciliation and recording of the approved immutable origin and matching marker to Scheduling Release Engineering once the actual PR #160 candidate publishes. The current PR #160 provider receipt and matching hosted marker above close the preview origin and marker match for this round's exact candidate. [S17-4 origin evidence][previous] · [S18-1 establishment][establishment] · [S18-2 gate][gate]

## Preview key close

The preview publishable-key item is **closed**. The DT evidence records `RVA_R12_PREVIEW_PUBLISHABLE_KEY` under Netlify Builds > Deploy Previews, with David's December 1, 2026 approval at 06:57 CST and DT's execution and verification at 07:04 CST. Earlier deploy `6b0ec55d77d6525df715d7a1` at candidate `93be693f7890cf553fb70293ca43dcef34361ead` supplied the served marker quoted in the S18-1 establishment and S18-2 gate. David action item 11 is DONE. The current provider deploy metadata exposes no binding field. [Earlier Netlify deploy][earlier] · [S18-2 gate][gate]

## Locked production precondition

`env -u RVA_LOCKED_STATIC_DIR node scripts/build-production-vitality.cjs` exited 1 and emitted `Error: RVA_LOCKED_STATIC_DIR is required.` `git diff --exit-code bb35770 HEAD -- scripts/build-production-vitality.cjs` exited 0 without output. The scheduling overlay for the approved locked production snapshot remains a switch-over precondition owned by Scheduling Release Engineering. [S17-4 production overlay evidence][previous]

[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[candidate]: https://github.com/eaglevisiondigital/revitalizedacademy/commit/a51a4f00c229375c6ad8835dae93aa49a1dcdc56
[comparison]: https://github.com/eaglevisiondigital/revitalizedacademy/commit/166e9967497c2b3d8e5a0310fc26feb8df69dd32
[regression]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46662027301/job/142693883559
[assessment]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46662027263/job/142693883573
[previous]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/f83192d/docs/engineering/scheduling-next17/s17-4-merge-readiness.md
[policy]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/c197b69b2c4f81a9982ec51129a119c3a42f481e/docs/engineering/scheduling-next18/s18-5-d10-booking-policy.md#availability-copy-differential
[establishment]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/af00ab0e0c1ffd4089311e9ceeaeea3daf7bbca8/docs/engineering/scheduling-next18/s18-1-establishment.md
[deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0ed26456a14862ba9b02d2
[earlier]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0ec55d77d6525df715d7a1
[gate]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/9ed3cac9f1bc394f6226bfed47719a61746582fe/docs/engineering/scheduling-next18/s18-2-gate.md
