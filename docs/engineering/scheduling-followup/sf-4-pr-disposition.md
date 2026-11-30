# SF-4 draft PR dispositions and candidate checks

The verified GitHub candidate is `codex/rva-r12-6` at `afed8496a80338aa81476397c75654c30f923e5a`. GitHub shows that #160 is open, draft, unmerged, and mergeable against its configured base `codex/rva-h09-availability-kanban` at `61c74e40c5eada1af0c095514f9d47a091c6267a`.

## Draft #157

GitHub returned `state: closed`, `draft: true`, `merged: false` for `codex/rva-r12-3` at `01463bf04a134fd002166818e78051e5698f56ca`. The PR description records the superseded-by-integration disposition and owner `@eaglevisiondigital` for R12-3. The dependency is tracked on R12-2 PR #159. [PR #157](https://github.com/eaglevisiondigital/revitalizedacademy/pull/157)

The standalone branch adds the founder UI database fixture but lacks `supabase/migrations/20261130051859_round12_scheduling_rules.sql`, which creates `public.scheduling_hosts`. Both GitHub regression jobs failed with `error: relation "public.scheduling_hosts" does not exist`. The assessment job passed. [Push regression](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46360593437/job/141654631991) · [PR regression](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46360600360/job/141654651605) · [Assessment](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46360600361)

A fresh `npm run test:backend` on this exact head used PostgreSQL 17 with a writable test database reachable only on loopback. The command reproduced this output:

```text
Restored live baseline + forward migrations into an empty local database.
ℹ tests 243
ℹ pass 242
ℹ fail 1
✖ founder scheduling screen persists synthetic setup with the actual scheduling RPCs (35.153709ms)
  error: relation "public.scheduling_hosts" does not exist
```

`git merge-base --is-ancestor` returned `0` for both R12-3 and R12-2 heads against this #160 head. The integrated backend regression passed with the prerequisite present. The closing action is to carry this gate on #160 with both migrations in order. [Integrated job](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46376813756/job/141706152782)

## Draft #158

GitHub returned `state: closed`, `draft: true`, `merged: false` for `codex/rva-r12-5` at `587eb30c69e5c8189d77ccf33a1cca61ba704f8e`. The PR description records the superseded-by-integration disposition and owner `@eaglevisiondigital` for R12-5. The dependency is tracked on R12-2 PR #159. [PR #158](https://github.com/eaglevisiondigital/revitalizedacademy/pull/158)

The standalone branch contains the calendar/tasks migration and lacks the rules prerequisite that creates `public.scheduling_bookings`. Both GitHub regression jobs failed while restoring forward SQL. The assessment job passed. [Push regression](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46369093148/job/141681534240) · [PR regression](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46369098772/job/141681553011) · [Assessment](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46369098832)

A separate fresh `npm run test:backend` on this exact head reproduced the same restore error in a disposable loopback PostgreSQL 17 database:

```text
psql:supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql:5: ERROR:  relation "public.scheduling_bookings" does not exist
```

`git merge-base --is-ancestor` returned `0` for R12-5 and R12-2 heads against this #160 head. The integrated backend regression passed with both exact files in order. The closing action is to carry the calendar/task gate on #160 with both migrations in order. SF-2 separately tracks provider receipts. [Integrated job](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46376813756/job/141706152782)

## Candidate CI and Edge

The [#160 GitHub Checks page](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160/checks) described each of these jobs as `This job succeeded` at the verified head:

| Job | GitHub result |
| --- | --- |
| Backend and public regression gate, push | [`conclusion: success`](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46376805539/job/141706127311) |
| Backend and public regression gate, pull request | [`conclusion: success`](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46376813756/job/141706152782) |
| Assessment regression checks | [`conclusion: success`](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46376813709/job/141706152525) |

The pull-request regression log reports:

```text
ℹ tests 567
ℹ pass 540
ℹ fail 0
ℹ skipped 27

ℹ tests 266
ℹ pass 266
ℹ fail 0
ℹ skipped 0

ℹ tests 8
ℹ pass 8
ℹ fail 0
ℹ skipped 0

ok | 51 passed | 0 failed (343ms)
```

The 51-pass result comes from `npx --yes --package=deno@2.9.6 deno test --frozen --config supabase/functions/deno.json tests/edge/` on GitHub. The Edge suite result is verified on the exact candidate. The same command locally reached npm and stopped at JSR dependency resolution. A separate HTTPS HEAD to the exact dependency manifest confirmed the engineer environment's egress denial:

```text
error: JSR package manifest for '@supabase/functions-js' failed to load. Import 'https://jsr.io/@supabase/functions-js/meta.json' failed.
HTTP/1.1 403 Forbidden
curl: (56) CONNECT tunnel failed, response 403
```

The local-only dependency denial is diagnosed and owned by the managed Codex environment networking administrator. The closing action for a local repeat is to enable `jsr.io` for this environment, confirm the exact manifest responds, and run the pinned command. The candidate already has a passing CI execution. [GitHub Edge output](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46376813756/job/141706152782)

Two Round 12 local acceptance issues have exact-head fixture coverage in that same log:

```text
✔ Both founders and authorized admin can configure, with host ownership and matching audit actors (159.768713ms)
✔ a minimal purpose and default reminder follow database field constraints (147.454002ms)
✔ founder scheduling screen persists synthetic setup with the actual scheduling RPCs (1153.089322ms)
```

The [database fixture](https://github.com/eaglevisiondigital/revitalizedacademy/blob/afed8496a80338aa81476397c75654c30f923e5a/tests/backend/r12-permissions.test.cjs#L245-L283) edits the seeded purpose by its ID and checks the returned ID and audit actor. The [UI and database fixture](https://github.com/eaglevisiondigital/revitalizedacademy/blob/afed8496a80338aa81476397c75654c30f923e5a/tests/backend/round12-founder-ui.test.cjs#L121-L146) submits an empty optional description and default reminder through the actual RPC, then reads the saved properties. These close the local acceptance residuals on this exact head.

## Main reconciliation and hosted gates

`git ls-remote` returned the full GitHub refs `79debed92925b920f9052d9c522a796bbf929223` for `main` and `afed8496a80338aa81476397c75654c30f923e5a` for `codex/rva-r12-6`. The common ancestor is `df8aba33cd8bac16e54aded92a4c99439f74f1d5`, with `git rev-list --left-right --count origin/main...HEAD` returning `49  454`. `git merge-tree --write-tree --name-only origin/main HEAD` exited `1` and listed 40 conflicts, including `netlify.toml`, `package.json`, `js/environment.js`, `portal/index.html`, and `supabase/functions/deno.lock`.

The existing `scripts/release/round12-production-port.py` was run with the exact verified candidate SHA, current main, and both paired down files. It reproduced these outputs:

```text
Resolved staff portal script tags for portal-coaching.js, portal-work-desk.js
Resolved staff portal script tags for portal-coach-capacity.js, portal-shell.js
Restored the H9 capacity request required by the production coaching loader
Candidate afed8496a80338aa81476397c75654c30f923e5a ported onto 79debed92925b920f9052d9c522a796bbf929223
```

The patch covers 20 files. Its SHA-256 is `b4bd74a5001736c10ac9e895ffd81dc3980c73e7917abc3ef6b715d203ad4b07`, matching the previous rehearsal. The offline `node scripts/build-production-vitality.cjs` reported `{"files":401,"environment":"production","projectRef":"voalfpxiyznnqfcqcymd"}`. Its configuration and emitted bytes were checked offline. The five candidate scheduling UI fixture files were copied into the disposable port solely to run `node --test`; they exercise advocate bookings, scheduling session, founder setup, calendar/tasks and the availability board. Output was `ℹ tests 23`, `ℹ pass 23`, `ℹ fail 0`, `ℹ skipped 0`. [Port helper](https://github.com/eaglevisiondigital/revitalizedacademy/blob/afed8496a80338aa81476397c75654c30f923e5a/scripts/release/round12-production-port.py)

The offline port also passed 77 existing production-source frontend regressions across staff session lifecycle, client lifecycle, Vitality resume and assessment pathways:

```sh
node --test tests/staff-session-runtime.cjs tests/production-client-lifecycle.cjs tests/vitality-resume.cjs tests/assessment-person.cjs
```

```text
ℹ tests 77
ℹ pass 77
ℹ fail 0
ℹ skipped 0
```

The Round 12 acceptance record gives its earlier 46-test total without the file selection. This round exercised the explicit 77-case command and the separate 23-case scheduling command above.

Main reconciliation remains open. The old preview build uses `scripts/build-site.cjs` and the fixture project, while the reviewed offline port retains main's production binding and does not have the candidate CI workflow. The unresolved work is owned by `@eaglevisiondigital`, R12-6 release integration. Prepare a scoped successor from current main with a reviewed isolated-preview build configuration. Re-run and verify the regression gates and hosted acceptance on that exact successor before carrying it to release. The draft head stayed at `afed8496a80338aa81476397c75654c30f923e5a`.

GitHub returned `state: open`, `draft: true`, `merged: false`, `mergeable: true` against its configured preview base after the #160 description was updated and re-read. The description links the two open proof items. SF-2 has no provider receipts or hosted index evidence. SF-3 has `curl: (56) CONNECT tunnel failed, response 403` on both preview probes and 0 of 16 hosted steps executed. [PR #160](https://github.com/eaglevisiondigital/revitalizedacademy/pull/160) · [SF-2](https://github.com/eaglevisiondigital/revitalizedacademy/blob/0628455e6cc522120757f9888dc8eeceba816cc6/docs/engineering/scheduling-followup/sf-2-preview-migrations.md) · [SF-3](https://github.com/eaglevisiondigital/revitalizedacademy/blob/bd41da9ac7436a1e092a33944379c9b176e266c2/docs/engineering/scheduling-followup/sf-3-hosted-proof.md)
