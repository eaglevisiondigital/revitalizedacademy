# ReVitalized Academy scheduling release package

**NOT PRODUCTION READY**

The release candidate is draft PR #160 at `b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1` against `main` at `79debed92925b920f9052d9c522a796bbf929223`. This package records the release sequence for later authorization. [PR #160][pr] · [Exact-head reconciliation][s4]

## Closing state

| Carried item | Closing state and owner |
| --- | --- |
| Hosted scheduling run | **Open.** All 18 steps are `FAIL (not run)`. David owns publishing the environment settings. The Netlify project maintainer owns getting the exact candidate preview to publish. The scheduling engineer owns recording that immutable deployment's candidate and preview-project binding, the fresh engineer probes, fixture and outbound notification isolation, and the 18 hosted results. [S-1 probe][s1-probe] · [S-3 acceptance][s3] · [S-4 deploy evidence][s4-preview] |
| Preview migration receipts and index proof | **Open.** The holder of working Supabase access to `ferlxtisjxdvkjkgkqiy` owns the two provider receipts, ledger and index read-back, and the index tests on isolated preview fixtures. R12-2 and R12-5 migration owners hold the missing concurrent-index source and rollback or own reconciliation of the acceptance target with the pinned constraint. [S-2 evidence and exact action][s2] |
| PR #160 merge-ready state | **Open.** Source conflicts against `main` closed from 40 to 0 and both exact-head Actions workflows succeeded. GitHub returned `state: failure` for the exact-head Netlify Deploy Preview. The Netlify project maintainer owns the detailed build log and preview recovery, coordinating the isolated preview input with the preview Supabase access holder. The scheduling engineer owns re-reading checks and mergeability at the resulting exact head. [S-4 conflict decisions and check results][s4] |
| R12 Edge suite stopped at JSR | **Closed in exact-head CI.** Frozen Deno check and test succeeded, with `ok \| 40 passed \| 0 failed (112ms)` on the successor. The local JSR type-check stop remains diagnosed and owned by the Codex environment networking administrator to restore and verify `jsr.io` manifest egress before a local repeat. [S-1 residual][s1] · [S-4 CI evidence][s4-ci] |
| R12 ambiguous SQL editing a seeded purpose | **Behavior closed.** The prior disposition and exact-head database result agree. The original failure output and linked fix/rerun are a named record gap held by R12-2 and R12-6. [S-1 residual][s1] · [S-4 CI evidence][s4-ci] |
| R12 blank form defaults against DB validation | **Behavior closed.** The prior disposition and exact-head frontend and database results agree. The original failure output and issue-level closure are a named record gap held by R12-3 and R12-6. [S-1 residual][s1] · [S-4 CI evidence][s4-ci] |

## Handoff evidence

`git ls-remote --heads origin 'codex/rva-sn-*' 'codex/rva-r12-6' 'main'` returned the following refs. The records were read from the Git objects at those exact heads.

```text
b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1	refs/heads/codex/rva-r12-6
2672c403429b11a86376b0816187b2a393408660	refs/heads/codex/rva-sn-1
6658e4ff47b00f490b67c686b28a6e3467238008	refs/heads/codex/rva-sn-2
3f645bdc38ceede3595a7e0276bf2badaf337783	refs/heads/codex/rva-sn-3
544c9bb683659762adb3ea4e41624910434f83cd	refs/heads/codex/rva-sn-4
79debed92925b920f9052d9c522a796bbf929223	refs/heads/main
```

### S-1 · Establishment and allowlist

S-1 verified SF-1 through SF-5 at `34b1ef63ee496139026ffd29de7e1749f12e09f4`, `0628455e6cc522120757f9888dc8eeceba816cc6`, `bd41da9ac7436a1e092a33944379c9b176e266c2`, `1be38f554505db2d5f54081f2bb9e6e41aa50f25`, and `0dae096e27628502a32e7d0e77a2123c1e3873b0`. The historical gate record quotes `"allowed_hosts": []`, `curl: (56) CONNECT tunnel failed, response 403`, `"queried_history_versions":[]`, and `"appointment_indexes":[]`. The original Follow-Up task reply and sweep timing remain a named gap. The Codex task surface returned `HTTP/2 403` and `Domain forbidden`. The task submitter holds the original reply and the sweep record owner holds the finish timing. [S-1 establishment][s1]

> Hosted work CANNOT run now.

```json
{
  "observations_current": true,
  "spec_revision": "1",
  "observed_spec_revision": "1",
  "network_policy": {
    "mode": "restricted",
    "state": "enforced",
    "allowed_hosts": [],
    "presets": ["package_managers"]
  }
}
```

Each probe exited 56 and produced the following exact output. [S-1 probe][s1-probe]

```text
curl: (56) CONNECT tunnel failed, response 403
0 000
```

| Host probed | Result |
| --- | --- |
| `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app` | CONNECT 403. Netlify identified deployment `6b0c1f0ebd18819b88c1e767` as `"review_id": 92`, commit `af1070f8b969960141b0183fce98e1b403f8b9b2`. |
| `deploy-preview-160--revitalizedacademy-staging.netlify.app` | CONNECT 403. This was the opening PR #160 candidate-related staging alias. |
| `ferlxtisjxdvkjkgkqiy.supabase.co` | CONNECT 403. |
| `r12g2-recovery--revitalizedacademy.netlify.app` | CONNECT 403. This host was listed in the separate general R12 task grant. |
| `6b0d7f3eac2b1998e8274e29--revitalizedacademy.netlify.app` | CONNECT 403. This host was listed in the separate general R12 task grant. |
| `deploy-preview-160--revitalizedacademy.netlify.app` | CONNECT 403. S-4 later identified it as the alias of the unpublished successor deploy. |

### S-2 · Preview receipts and migration sources

The current preview project lookup returned the first response below. SF-2 previously recorded both responses at its management preflight. S-2 found the exact project absent from the current connector's 12 visible projects and no available, authorized project-scoped writer. The earlier managed write invocation and provider-side apply trace remain with the Round 12 engineer and Supabase project administrator. No migration was submitted this round. The receipt and the rejection plus both control inserts remain open. [S-2 management route and receipt evidence][s2]

```json
{"error":{"name":"NotFoundException","message":"Project not found"}}
{"error":{"name":"ProtocolError","message":"MCP error -32600: You do not have permission to perform this action"}}
```

The two pinned files implement `scheduling_host_no_overlap` on `private.scheduling_host_reservations`, with the booked-slot error `raise exception 'SLOT_TAKEN' using errcode = '23P01';`. The specified `CREATE UNIQUE INDEX CONCURRENTLY` on `public.appointments (start_at, client_id) WHERE deleted_at IS NULL`, its old index name, and its rollback remain a separate source gap. S-2 records the prior catalog result `"appointments":null,"appointment_indexes":[]`. [S-2 source gap][s2-index] · [Full pinned SQL][s2-sql]

### S-3 · Hosted scheduling proof

S-3 carried the transport diagnosis and records `FAIL (not run)` for each of the 18 live steps. No fixture session opened. Step 10 has neither a live rejection nor the index receipt. [S-3 per-step acceptance][s3-steps]

The Netlify owner must deliver a serving immutable deployment at the exact PR #160 candidate. S-4 established the identity of the successor deployment, then read this provider result. [S-4 provider evidence][s4-preview] · [Netlify preview][deploy]

```text
"context":"deploy-preview"
"review_id":160
"commit_ref":"b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1"
"state":"error"
"published_at":null
"error_message":"Failed during stage 'building site': Build script returned non-zero exit code: 2"
"permalink":"https://6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app"
"alias":"https://deploy-preview-160--revitalizedacademy.netlify.app"
```

### S-4 · PR reconciliation and exact-head checks

GitHub reported `status: completed`, `conclusion: success` for opening jobs `141706127311`, `141706152525`, and `141706152782` at `afed8496a80338aa81476397c75654c30f923e5a`. The opening GitHub PR description reported “40 conflicted paths” against `main`. S-1 and S-4 each reproduced `merge-tree exit 1` and a count of `40`. S-4 documented every path and preserved both parents in the reconciliation commit `0ccc035219755716f87525ea774308bc08f18d11`. At close GitHub returned `state: open`, `draft: true`, `base: main`, `mergeable: true`, `head_sha: b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1`, and `merge_commit_sha: c5856c2c5534a52ced2e4dcb4f55a9a2788aa464`. The GitHub merge tree matched the exact candidate tree `35b019460d80f0b9ffffd5e5ecd13125eff059f7` with `git diff --exit-code` returning `exit 0`. [S-4 conflict decisions, commits and PR description read-back][s4] · [PR #160][pr]

| Exact-head check | Output |
| --- | --- |
| Backend and public regression gate `46483666446` | `status: completed`, `conclusion: success`. Frontend `ℹ pass 113`, `ℹ fail 0`, `ℹ skipped 0`. Database `ℹ pass 266`, `ℹ fail 0`, `ℹ skipped 0`. Frozen Deno `ok \| 40 passed \| 0 failed (112ms)`. [Regression job][regression] |
| Assessment regression checks `46483666417` | `status: completed`, `conclusion: success`. `# tests 20`, `# pass 20`, `# fail 0`, `# skipped 0`. [Assessment job][assessment] |
| Netlify Deploy Preview | `"context":"netlify/revitalizedacademy/deploy-preview","state":"failure"`. [Failed deploy][deploy] |

The database total remained at 266 passes. The successor frontend command uses 12 files covering the reviewed scheduling port and main-side regressions. It has 427 fewer passes and 27 fewer skips than the opening 540 pass, 0 fail, 27 skip count because the historical preview-only features are outside the reviewed production port. The Edge suite has 11 fewer passes than the opening 51 because the reconciled tree retains the main-side handlers and fixtures. The local full type check still returned `error: JSR package manifest for '@supabase/functions-js' failed to load. Import 'https://jsr.io/@supabase/functions-js/meta.json' failed.` The exact-head GitHub type check succeeded. [S-4 count reconciliation][s4-ci]

The exact-head job also records the two local-acceptance behaviors. [S-4 quoted test evidence][s4-ci] · [Exact-head regression job][regression]

```text
✔ Both founders and authorized admin can configure, with host ownership and matching audit actors (149.297242ms)
✔ a minimal purpose and default reminder follow database field constraints (329.611973ms)
✔ founder scheduling screen persists synthetic setup with the actual scheduling RPCs (1428.845443ms)
```

The short-lived old-base Enrollment Build 82 check returned `AssertionError [ERR_ASSERTION]: Missing plan: Vitality Accelerator Cohort`. Main had intentionally removed that cohort. The retargeted comparison triggered the two Actions workflows above. The Enrollment Build 82 workflow maintainer owns the historical assertion. [S-4 enrollment diagnosis][s4] · [Old-base job][old-enrollment]

The Netlify team lookup returned `No env var found matching key: RVA_R12_PREVIEW_PUBLISHABLE_KEY`. The site listing also lacked that build input. The exact provider-side exception remains in the build log held by the Netlify project maintainer. The maintainer owns reading the failed build log, supplying the preview project's publishable input securely in the Deploy Preview context with the preview Supabase access holder, and rebuilding and verifying the isolated runtime. [S-4 provider evidence][s4-preview]

## David’s settings action and preview receipt handoff

### David’s environment settings

> 1. Open the ChatGPT Codex environment settings for the revitalizedacademy environment.
> 2. Open Public internet access.
> 3. In the field "Additional allowed domains" (the restricted HTTP custom host list), confirm this exact entry is present, character for character: 6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app (note the double hyphen between e767 and revitalizedacademy).
> 4. Click Publish, not Save draft; a saved draft does not take effect.
> 5. Confirm the settings page shows the published state with the entry listed.

The scheduling engineer verifies afterward with a fresh engineer-environment probe and quotes an origin HTTP status line in place of the recorded CONNECT 403. The clicks concern the bundle-named PR #92 deployment. Once the Netlify project maintainer supplies a serving immutable PR #160 hostname, David verifies and publishes the effective grant for that hostname and the verified preview Supabase host as needed. The scheduling engineer confirms both transports and the project binding before opening fixtures. [S-3 exact settings action][s3-action] · [S-4 successor identity][s4-preview]

### Preview migration receipt owner’s action

> **Owner.** The holder of working Supabase access to `ferlxtisjxdvkjkgkqiy`.
>
> 1. Open the [Supabase dashboard SQL Editor for project `ferlxtisjxdvkjkgkqiy`](https://supabase.com/dashboard/project/ferlxtisjxdvkjkgkqiy/sql/new). Verify the selected project ref and record the pre-apply ledger and catalog with the queries below. Have the R12-2 and R12-5 migration owners reconcile the concurrent index source gap before treating this package as the complete index-backed proof.
> 2. For the confirmed two-file scheduling set, run the [full SQL](https://github.com/eaglevisiondigital/revitalizedacademy/blob/6658e4ff47b00f490b67c686b28a6e3467238008/docs/engineering/scheduling-next/s-2-migration-sql.md) of `20261130051859_round12_scheduling_rules.sql` first. Capture the exact provider result. Run `20261130051918_round12_calendar_and_project_tasks.sql` second after the first succeeds and capture the second provider result. Skip any version already present only after checking its installed state and corresponding SQL against the pinned version. If a run returns an ambiguous status, reconcile the ledger and installed objects before retrying.
> 3. If using the dashboard SQL Editor, confirm each exact SQL file committed successfully before registering that version using the Supabase CLI on the same preview database. From a checkout with the two exact files under `supabase/migrations`, run `supabase migration repair 20261130051859 --status applied --db-url "$RVA_PREVIEW_DB_URL"` for the rules file and `supabase migration repair 20261130051918 --status applied --db-url "$RVA_PREVIEW_DB_URL"` for the dependent file. `RVA_PREVIEW_DB_URL` comes from that project's dashboard **Connect** panel and stays private. Capture each repair output and the final ledger. The repair command registers already-applied SQL. [Supabase migration history repair](https://supabase.com/docs/reference/cli/supabase-migration-repair)
> 4. The index migration cannot run inside a transaction block. If the owners supply the approved index change, run the approved `CREATE UNIQUE INDEX CONCURRENTLY` as a standalone autocommit statement over the preview project's direct or session pooler PostgreSQL connection from **Connect**. Follow the file's reviewed order for the preceding index drop. Use a separate PostgreSQL command for each nontransactional statement via `psql -X -v ON_ERROR_STOP=1 -c` and capture each provider result. Confirm the index is valid before recording its migration version as applied.
> 5. Return the two migration provider success responses and the `supabase_migrations.schema_migrations` output showing both versions present. Return the exact `pg_indexes` definition and its validity from the query below. For the index-backed acceptance, return the exact conflicting insert error and the successful outputs of both controls on isolated preview fixtures. Capture the conflicting active row and same-start inserts for the soft-deleted-row and different-client controls under the approved preview test procedure.
>
> ### Exact read-back
>
> ```sql
> select version, name
> from supabase_migrations.schema_migrations
> where version in ('20261130051859', '20261130051918')
> order by version;
>
> select indexes.schemaname, indexes.tablename, indexes.indexname,
>        indexes.indexdef, catalog.indisvalid
> from pg_indexes as indexes
> join pg_namespace as schema on schema.nspname = indexes.schemaname
> join pg_class as relation on relation.relnamespace = schema.oid
>   and relation.relname = indexes.indexname
> join pg_index as catalog on catalog.indexrelid = relation.oid
> where indexes.schemaname = 'public' and indexes.tablename = 'appointments'
> order by indexes.indexname;
> ```

[S-2 exact action][s2-action] · [Full forward and rollback SQL][s2-sql]

## Verified production migration set

| Order | Forward | Rollback |
| --- | --- | --- |
| 1 | `supabase/migrations/20261130051859_round12_scheduling_rules.sql` | `supabase/rollbacks/20261130051859_round12_scheduling_rules.sql` |
| 2 | `supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql` | `supabase/rollbacks/20261130051918_round12_calendar_and_project_tasks.sql` |

S-5 compared each full SQL block in the GitHub-verified S-2 package byte for byte with its file from the exact PR head. These are the packaged SQL versions. The candidate adds exactly these two forward files relative to `main`. [S-2 pinned SQL][s2-sql] · [Candidate commit][candidate]

```text
Candidate b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1
S-2 SQL record 6658e4ff47b00f490b67c686b28a6e3467238008
MATCH supabase/migrations/20261130051859_round12_scheduling_rules.sql 59281 bytes sha256=6b9e36ed313e0cbf0c346ae19fbc7cdf4cf9195b4d2d3900c81c74599400a3d2
MATCH supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql 12898 bytes sha256=557a2fb85e73ae982c8dbee7b48a881e651948f92c316fb3d568d856eaa6c5d7
MATCH supabase/rollbacks/20261130051859_round12_scheduling_rules.sql 8983 bytes sha256=e239d244399ce203b3cacc62c3aa74f901dfaad9002a7d98d90f8882a7294fdc
MATCH supabase/rollbacks/20261130051918_round12_calendar_and_project_tasks.sql 1342 bytes sha256=b0ac93898db019a98ac31ef53d129f9b629a019d7006fd8e66600cd8532e5997
```

For an authorized rollback, restore the prior compatible frontend, verify the restore point and review records created after rollout. Run the calendar and project tasks rollback before the scheduling rules rollback. Verify the prior surfaces and retained data. [S-2 migration and rollback manifest][s2-set]

## Ordered production release after proof closes

1. **Production publish word — David.** After the open proofs and checks close on the exact candidate, David gives the standing final authorization. Before authorizing the merge, David has the Netlify production maintainer hold automatic production publishing and confirm the previous deployment and restore point. This keeps the migration and deploy in the approved order.
2. **Merge PR #160 — David or the release maintainer he authorizes.** Verify the approved candidate and current base, merge the reviewed PR, and record the merged SHA and matching tested tree. [PR #160][pr]
3. **Apply the production migrations and capture their receipts — holder of working production Supabase access.** Apply to `voalfpxiyznnqfcqcymd` in the verified set order, scheduling rules then calendar and project tasks. Record the exact provider response after each apply and read back the ledger and approved constraint or index. If the reconciled source includes the specified concurrent index, run `CREATE UNIQUE INDEX CONCURRENTLY` as a separate standalone autocommit statement. The index migration cannot run inside a transaction block. Verify the index is valid and capture its definition and receipt. [S-2 ordered migration and rollback manifest][s2-set]
4. **Production deployment — Netlify production maintainer.** Deploy the artifact for the recorded merge after the production migration receipts are verified. Record the deploy ID and the source SHA serving production.
5. **Post-release verification.** David coordinates the four checks and records the evidence.
   - **Founder configuration smoke check.** The founders verify the scheduling settings and the expected availability and call-purpose behavior in their authorized views.
   - **One real booking path.** The founders themselves complete one real booking path and verify its visible result.
   - **Double-booking rejection check.** The release verification operator, with the founders, checks the approved conflict case for that booking and verifies one booking survives.
   - **Audit log check.** The authorized audit operator verifies the expected founder configuration event and recorded actor.

[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[candidate]: https://github.com/eaglevisiondigital/revitalizedacademy/commit/b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1
[s1]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/2672c403429b11a86376b0816187b2a393408660/docs/engineering/scheduling-next/s-1-establishment.md
[s1-probe]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/2672c403429b11a86376b0816187b2a393408660/docs/engineering/scheduling-next/s-1-allowlist-probe.md
[s2]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/6658e4ff47b00f490b67c686b28a6e3467238008/docs/engineering/scheduling-next/s-2-preview-migrations.md
[s2-index]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/6658e4ff47b00f490b67c686b28a6e3467238008/docs/engineering/scheduling-next/s-2-preview-migrations.md#concurrent-index-source-gap
[s2-action]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/6658e4ff47b00f490b67c686b28a6e3467238008/docs/engineering/scheduling-next/s-2-preview-migrations.md#packaged-preview-action
[s2-sql]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/6658e4ff47b00f490b67c686b28a6e3467238008/docs/engineering/scheduling-next/s-2-migration-sql.md
[s2-set]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/6658e4ff47b00f490b67c686b28a6e3467238008/docs/engineering/scheduling-next/s-2-production-migration-set.md
[s3]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/3f645bdc38ceede3595a7e0276bf2badaf337783/docs/engineering/scheduling-next/s-3-hosted-acceptance.md
[s3-action]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/3f645bdc38ceede3595a7e0276bf2badaf337783/docs/engineering/scheduling-next/s-3-hosted-acceptance.md#packaged-david-step
[s3-steps]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/3f645bdc38ceede3595a7e0276bf2badaf337783/docs/engineering/scheduling-next/s-3-hosted-acceptance.md#acceptance-record
[s4]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/544c9bb683659762adb3ea4e41624910434f83cd/docs/engineering/scheduling-next/s-4-main-reconciliation.md
[s4-ci]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/544c9bb683659762adb3ea4e41624910434f83cd/docs/engineering/scheduling-next/s-4-main-reconciliation.md#github-close-at-the-pr-head
[s4-preview]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/544c9bb683659762adb3ea4e41624910434f83cd/docs/engineering/scheduling-next/s-4-main-reconciliation.md#provider-preview-and-merge-ready-state
[deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0dbeff3a693f25d01bec26
[regression]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46483666446/job/142077384900
[assessment]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46483666417/job/142077384849
[old-enrollment]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46483364852/job/142076314485
