# S17-4 · PR #160 refresh and preview publication

**MODE L: NOT PRODUCTION READY**. GitHub confirms the refreshed draft is conflict-free against live main. Netlify built the exact head. The direct preview request returned CONNECT 403 before any HTTP response, and hosted acceptance stands at **0/18 carried and 0/24 total**. [Draft PR][pr] · [Exact-head Netlify deploy][deploy]

| Item | Required evidence surface | Actual evidence surface |
| --- | --- | --- |
| Candidate, base, conflict and draft state | GitHub | GitHub PR metadata and remote refs, plus local inspection of GitHub's comparison tree |
| Exact-candidate standing suites and rollback | LOCAL and GitHub Actions | Isolated PostgreSQL, Node and Deno runs on the refreshed tree, plus GitHub PR workflow readback |
| Exact-head preview publication and match | Netlify provider and HOSTED PREVIEW | Exact-head provider record and GitHub status, with HOSTED PREVIEW marker blocked by CONNECT 403 |
| Locked-baseline production packaging | LOCAL, from checked-in scripts | Production guard and historical release helper read; Scheduling Release Engineering owns the verified locked-baseline scheduling overlay |
| Draft proof section | GitHub | S17-6 owns the Next17 draft description update after this handoff |

## Candidate refresh

Opening `git ls-remote origin refs/heads/main refs/heads/codex/rva-r12-6 refs/pull/160/head` returned these branch heads. GitHub PR metadata reported `"draft":true,"mergeable":false,"base_sha":"79debed92925b920f9052d9c522a796bbf929223"` and `"merge_commit_sha":null`. [Draft PR][pr]

```text
bb35770b986bfd8a01601103818adabda407f8ca refs/heads/main
93be693f7890cf553fb70293ca43dcef34361ead refs/heads/codex/rva-r12-6
93be693f7890cf553fb70293ca43dcef34361ead refs/pull/160/head
```

`git merge-base bb35770 93be693` returned `79debed92925b920f9052d9c522a796bbf929223`. `git rev-list --left-right --count bb35770...93be693` returned `19  471`. `git merge-tree --write-tree bb35770 93be693` exited 1 and named three conflicts.

```text
CONFLICT (content): Merge conflict in .gitignore
CONFLICT (content): Merge conflict in portal/index.html
CONFLICT (content): Merge conflict in scripts/build-production-vitality.cjs
```

The refresh reapplied the PR's net scheduling patch from its common ancestor onto an isolated checkout of `bb35770`. The single scoped commit avoids introducing a merge commit or replaying 471 diverged commits from the historical development branch. The predecessor remains reachable from GitHub branch `codex/rva-sn16-6` at `d5bee031477b4073520f5f8bb788f67a99f1cff2`. `git merge-base --is-ancestor 93be693 d5bee03` returned exit 0. The isolated database regression also retains its pinned baseline through that history. [Predecessor][previous] · [Archive head][archive] · [Refresh][refresh]

- `.gitignore` carries both the scheduling preview output exclusion and main's recovery exclusions.
- `portal/index.html` retains main's auth, MFA, diagnostics and current asset tags, includes the scheduling UI, and gives the changed core a new cache version. The portal source keeps the main Auth flow and selects its environment through the existing scheduling runtime configuration.
- `scripts/build-production-vitality.cjs` stays byte-for-byte at main's locked-baseline implementation. The old scheduling patch targeted the removed manifest-based build. The scheduling regression workflow now verifies the production input guard, and its frontend suite exercises the scheduling preview build independently.
- The preview builder emits one ordered runtime-script pair, including on main's Portal page where the source already includes both scripts. The targeted preview fixture asserts one of each script. Main's diagnostic and standalone Roadmap tags reference assets outside the isolated preview manifest. The production-scoped MFA script is also outside that manifest. These are carried source and packaging boundaries. Their HOSTED PREVIEW responses were unassessed.
- The shared Auth fixture initial runs returned `Cannot read properties of undefined (reading 'bind')` and a stale Portal at identity change. JSDOM lacked `window.fetch`, and the prior mock overwrote the core Auth listener when main's staff-onboarding module subscribed. The repair provides a no-network fetch stub, delivers events to each subscribed callback and waits for the first staff session to be ready before changing identity. `TZ=America/Chicago node --test tests/post-logout-module-guards.cjs tests/scheduling-preview-build.cjs tests/production-client-lifecycle.cjs` returned `ℹ tests 23`, `ℹ pass 23`, `ℹ fail 0`, `ℹ skipped 0`.
- `git diff --exit-code 93be693 HEAD -- supabase/migrations supabase/rollbacks` exited 0 with no output. The nine forward migrations and nine paired rollbacks retain their exact SQL.

The refresh was pushed to PR #160's own existing branch with `git push --force-with-lease=refs/heads/codex/rva-r12-6:93be693f7890cf553fb70293ca43dcef34361ead origin HEAD:refs/heads/codex/rva-r12-6`. Git returned `+ 93be693...a51a4f0 HEAD -> codex/rva-r12-6 (forced update)`. The subsequent GitHub readback returned the following. [Draft PR][pr] · [Comparison][comparison]

```json
{"base":"main","base_sha":"bb35770b986bfd8a01601103818adabda407f8ca","head":"codex/rva-r12-6","head_sha":"a51a4f00c229375c6ad8835dae93aa49a1dcdc56","merge_commit_sha":"166e9967497c2b3d8e5a0310fc26feb8df69dd32","draft":true,"state":"open","mergeable":true,"merged":false,"commits":1,"changed_files":72}
```

`git ls-remote origin refs/heads/main refs/heads/codex/rva-r12-6 refs/pull/160/head refs/pull/160/merge` matched both branch heads and both PR refs. `git show -s --format='%H %P %T' FETCH_HEAD` on the fetched comparison returned the parents in main/candidate order and the tree below. `git diff --exit-code a51a4f00 FETCH_HEAD` exited 0 with no output.

```text
166e9967497c2b3d8e5a0310fc26feb8df69dd32 bb35770b986bfd8a01601103818adabda407f8ca a51a4f00c229375c6ad8835dae93aa49a1dcdc56 d1ee1c3b790718c024e886c3056d1dbeced9d897
```

## Standing check results

The checkout tree for each run was `d1ee1c3b790718c024e886c3056d1dbeced9d897`. GitHub Actions runs `46662027301` and `46662027263` returned `"status":"completed","conclusion":"success"`, and each checkout log quoted comparison `166e9967497c2b3d8e5a0310fc26feb8df69dd32`. [Backend and public regression][regression] · [Assessment][assessment]

| Suite | Surface and run | Command and quoted output | Pass / fail / skip |
| --- | --- | --- | --- |
| Database | GitHub Actions job `142693883559`, isolated PostgreSQL | `npm run test:backend`. `Restored live baseline + forward migrations into an empty local database.` `ℹ tests 282`, `ℹ pass 282`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 80242.223607`. | 282 / 0 / 0 |
| Scheduling frontend | GitHub Actions job `142693883559` | `npm run test:scheduling`. `ℹ tests 124`, `ℹ pass 124`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 104345.567749`. | 124 / 0 / 0 |
| Edge | LOCAL at `a51a4f00`; GitHub Actions job `142693883559` also green | `deno test --allow-env --frozen --config supabase/functions/deno.json tests/edge/`. `running 16 tests from ./tests/edge/production_client_lifecycle_test.ts`, `running 24 tests from ./tests/edge/vitality_resume_test.ts`, `ok \| 40 passed \| 0 failed (964ms)`. | 40 / 0 / 0 |
| Assessment | GitHub Actions job `142693883573` with isolated dependencies | `node --test tests/assessment-person.cjs`. `# tests 20`, `# pass 20`, `# fail 0`, `# skipped 0`, `# duration_ms 148783.794548`. | 20 / 0 / 0 |
| Rollback rehearsal | LOCAL at `a51a4f00` on a disposable PostgreSQL 17 database | `RVA_TEST_PGHOST=127.0.0.1 RVA_TEST_PGPORT=25443 RVA_TEST_FILE=round12-scheduling-rules.test.cjs RVA_TEST_SCHEDULING_ROLLBACK=1 TZ=America/Chicago npm run test:backend`. `✔ rollback in a populated local database archives Round 12 records and restores legacy configuration (105.246563ms)`. `ℹ tests 14`, `ℹ pass 14`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 93634.603917`. | 14 / 0 / 0 |

GitHub Actions job `142693883559` reported the production locked-input guard, JavaScript syntax, Deno type check and Edge tests each completed with success. The hosted preview status and all standing check results are attached to the draft's refreshed tree. S17-6 carries the round proof state into the draft description. [Backend and public regression][regression]

Three independent LOCAL runs at verified HEAD `a51a4f00c229375c6ad8835dae93aa49a1dcdc56` also returned exit 0.

| Command | Quoted output |
| --- | --- |
| `RVA_TEST_PGHOST=127.0.0.1 RVA_TEST_PGPORT=25443 TZ=America/Chicago npm run test:backend` | `Restored live baseline + forward migrations into an empty local database.` `ℹ tests 282`, `ℹ pass 282`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 231512.559476`. |
| `TZ=America/Chicago npm run test:scheduling` | `ℹ tests 124`, `ℹ pass 124`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 313390.872327`. |
| `TZ=America/Chicago node --test tests/assessment-person.cjs` | `ℹ tests 20`, `ℹ pass 20`, `ℹ fail 0`, `ℹ skipped 0`, `ℹ duration_ms 318775.759912`. |

The two LOCAL database commands targeted loopback PostgreSQL on the dedicated disposable container using the CI's `pgvector/pgvector:0.8.2-pg17` image. A containerized `psql` client read the local fixture files. Both runs used the backend harness's newly created local databases.

## Exact-head preview publication

Netlify's Deploy Preview automation rebuilt PR #160 after the branch refresh. The Netlify connector's exact deploy lookup returned the fields below, and GitHub's combined status returned `"context":"netlify/revitalizedacademy/deploy-preview","state":"success"`. Netlify's provider state for this preview is `ready` with `published_at:null`. [Exact-head Netlify deploy][deploy] · [Candidate status][refresh]

```json
{"id":"6b0ed26456a14862ba9b02d2","build_id":"6b0ed26456a14862ba9b02d0","state":"ready","commit_ref":"a51a4f00c229375c6ad8835dae93aa49a1dcdc56","review_id":160,"branch":"codex/rva-r12-6","context":"deploy-preview","published_at":null,"updated_at":"2026-12-01T13:58:14.417Z","error_message":null,"links":{"permalink":"https://6b0ed26456a14862ba9b02d2--revitalizedacademy.netlify.app"}}
```

S17-2 probed that immutable host directly at 07:58:23 CST. Its `/scheduling-build.json` request returned these lines. The origin body and matching head remain unverified, with the route diagnosed-and-owned on S17-2's evidence. David owns adding the exact host to the revitalizedacademy environment's allowed domains and publishing that environment configuration. Scheduling Release Engineering owns recording the marker match on the restored direct route. [S17-2 gate and final proof][gate]

```text
HTTP/1.1 403 Forbidden
curl: (56) CONNECT tunnel failed, response 403
connect=403 HTTP=000
curl exit 56
```

S17-1 preserved the origin mismatch at the Next16 finish. The formerly designated immutable host's provider receipt identifies PR #92 and commit `af1070f8b969960141b0183fce98e1b403f8b9b2`. Its established closing is “Scheduling Release Engineering owns reconciling and recording the approved immutable origin and matching marker once the actual PR #160 candidate publishes.” The new provider record identifies the correct review and head. The environment restriction still blocks the matching marker portion. [S17-1 establishment][establishment] · [Former origin record][origin]

## Preview key close

DT executed and verified `RVA_R12_PREVIEW_PUBLISHABLE_KEY` in Netlify Builds > Deploy Previews only and rebuilt PR #160 on December 1 at 07:04 CST, under David's 06:57 CST approval. S17-1 quotes DT's served JSON receipt at `93be693f7890cf553fb70293ca43dcef34361ead` and deploy `6b0ec55d77d6525df715d7a1`. David's action-board item 11 is DONE. The new exact-head deploy record exposes no binding field. [S17-1 establishment][establishment] · [Starting rebuild][startdeploy]

## Production artifact collision

The main builder's local no-input guard exited 1 with `Error: RVA_LOCKED_STATIC_DIR is required.` `git diff --exit-code bb35770 HEAD -- scripts/build-production-vitality.cjs` exited 0. The historical scheduling release helper ran with the refreshed head and a disposable target and exited 1 at `git merge-base --is-ancestor 8dc2e5bb64fd6294c07d9fcfc8f3d9d05f63bc19 a51a4f00c229375c6ad8835dae93aa49a1dcdc56`. Its source still pins production head `79debed92925b920f9052d9c522a796bbf929223` and the former runtime-injection condition. Scheduling Release Engineering owns preparing and verifying a scoped scheduling overlay against the approved locked production snapshot, before the separately authorized production switch-over. The production build, database migrations, production publish and main merge remain unexecuted in this round. [Main builder][build] · [Standing scheduling helper][port]

[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[previous]: https://github.com/eaglevisiondigital/revitalizedacademy/commit/93be693f7890cf553fb70293ca43dcef34361ead
[archive]: https://github.com/eaglevisiondigital/revitalizedacademy/commit/d5bee031477b4073520f5f8bb788f67a99f1cff2
[refresh]: https://github.com/eaglevisiondigital/revitalizedacademy/commit/a51a4f00c229375c6ad8835dae93aa49a1dcdc56
[comparison]: https://github.com/eaglevisiondigital/revitalizedacademy/commit/166e9967497c2b3d8e5a0310fc26feb8df69dd32
[deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0ed26456a14862ba9b02d2
[startdeploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0ec55d77d6525df715d7a1
[origin]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0c1f0ebd18819b88c1e767
[establishment]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/codex/rva-sn17-1/docs/engineering/scheduling-next17/s17-1-establishment.md
[gate]: https://github.com/eaglevisiondigital/revitalizedacademy/tree/codex/rva-sn17-2/docs/engineering/scheduling-next17
[build]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/bb35770b986bfd8a01601103818adabda407f8ca/scripts/build-production-vitality.cjs
[port]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/a51a4f00c229375c6ad8835dae93aa49a1dcdc56/scripts/release/round12-production-port.py
[regression]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46662027301/job/142693883559
[assessment]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46662027263/job/142693883573
