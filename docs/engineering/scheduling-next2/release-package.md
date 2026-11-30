# ReVitalized Academy scheduling release package

**NOT PRODUCTION READY**

The release candidate is draft PR #160 at `b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1` against `main` at `79debed92925b920f9052d9c522a796bbf929223`. [PR #160][pr] · [S2-4][s4]

## Closing state

| Carried item | Closing state and owner |
| --- | --- |
| Hosted booking proof | **Open.** All 18 steps are `FAIL (not run)`. David owns publishing the allowlist. The Netlify project maintainer owns the published candidate preview. The scheduling engineer owns the exact-head preview and preview-project check, fixture run and quoted results. The preview Supabase access holder owns the index-backed evidence needed for hosted step 10. [S2-3][s3] |
| Preview migration receipt | **Open.** The holder of working Supabase access to `ferlxtisjxdvkjkgkqiy` owns the two provider receipts, ledger and index read-back, active-row rejection and both controls. The R12-2 and R12-5 migration owners own the concurrent `public.appointments` index SQL and rollback source gap or reconciliation of that acceptance criterion with the shipped constraint. [S2-2][s2] |
| PR #160 merge-ready state | **Open.** GitHub returned `mergeable: true` with zero conflicts and two successful Actions jobs. Netlify returned `state: error` and `published_at: null`. The Netlify project maintainer owns retrieval of the exact failing command and exception, configuration recovery and published preview receipt. The scheduling engineer owns re-reading the resulting GitHub and deploy evidence. [S2-4][s4] |
| Allowlist state | **Open.** The enforced policy returned `allowed_hosts: []`. David owns publishing the settings action below. The scheduling engineer owns quoting fresh HTTPS probe status lines against the intended candidate and checking preview database connectivity. [S2-1 probes][s1-probe] · [S2-3][s3] |
| Edge suite residual | **Closed in exact-head CI.** The frozen Edge type-check step succeeded and the CI test reported `ok \| 40 passed \| 0 failed (112ms)`. The separate local all-functions type check stopped at the JSR manifest. The Codex environment networking administrator owns restoring and verifying `jsr.io` manifest egress before another local attempt. [S2-4][s4] · [Prior residuals][prior] |
| R12 seeded purpose edit and ambiguous SQL | **Behavior closed in exact-head tests.** The exact-head job reports `✔ Both founders and authorized admin can configure, with host ownership and matching audit actors`. That fixture edits the seeded `three_way_call` and checks that the saved ID is unchanged. The R12-2 and R12-6 owners hold the original failure output and issue-level fix and rerun links. [Pinned test][seed-test] · [Regression job][regression] · [Prior residuals][prior] |
| R12 blank form defaults and database validation | **Behavior closed in exact-head tests.** The exact-head job reports `✔ a minimal purpose and default reminder follow database field constraints` and `✔ founder scheduling screen persists synthetic setup with the actual scheduling RPCs`. The R12-3 and R12-6 owners hold the original failure output and issue-level closure. [Regression job][regression] · [S2-4][s4] · [Prior residuals][prior] |

## Verified handoff records

```text
dcbf0d7dd234bb1c444437d632cc99498e15057a	refs/heads/codex/rva-sn2-1
6e8b6d58481cd6af2ebbcb61ec7924913f4b33ab	refs/heads/codex/rva-sn2-2
05bb3ef665a27e5137a9979b5663b18d060eef9e	refs/heads/codex/rva-sn2-3
262e8d1b87a224ce695c05156f0e88209ea8ed1a	refs/heads/codex/rva-sn2-4
```

### S2-1 · Prior finish and current HTTPS probes

The five prior branch heads matched the stated abbreviations. Their GitHub records establish the prior verdict, absent migration receipts, all 18 hosted checks `FAIL (not run)`, the transition from 40 conflicts to zero, the failed preview, and the prior release package. The original Codex task reply returned `HTTP/2 403`, and the Codex surface returned `Domain forbidden`. The task submitter holds the original reply. The sweep record owner holds the finish details and the unspecified R12 discrepancy. [S2-1 establishment and per-step prior evidence][s1] · [Prior release package][prior]

The prior S-1 probe record quotes this output for each of its six listed hosts. It concludes “Hosted work CANNOT run now.” [S2-1 prior probe evidence][s1-prior-probes]

```text
curl: (56) CONNECT tunnel failed, response 403
0 000
```

> Hosted work CANNOT run now.

This round the scheduling host `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app`, the exact PR #160 deploy permalink `6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app`, the preview Supabase endpoint `ferlxtisjxdvkjkgkqiy.supabase.co` and the supplemental alias `deploy-preview-160--revitalizedacademy.netlify.app` each exited `56` with this output. The active policy returned `mode: restricted`, `state: enforced` and `allowed_hosts: []`. [S2-1 current probes][s1-probe]

```text
HTTP/1.1 403 Forbidden
curl: (56) CONNECT tunnel failed, response 403
```

### S2-2 · Preview receipts and index proof

Current authenticated project discovery returned `{"error":false,"projects_returned":12,"exact_preview_ref_present":false}`. The historical management preflight recorded the two responses below for the exact project. The two earlier managed application attempts reset before a provider receipt. The Round 12 engineer and Supabase project administrator hold the exact historical invocation and any activity trace. This round obtained no apply, ledger or insert proof. [S2-2][s2]

```json
{"error":{"name":"NotFoundException","message":"Project not found"}}
{"error":{"name":"ProtocolError","message":"MCP error -32600: You do not have permission to perform this action"}}
```

The pinned rules file installs `scheduling_host_no_overlap` on `private.scheduling_host_reservations` and raises `SLOT_TAKEN` for the exclusion violation. Both forward files use transactions. The approved replacement `CREATE UNIQUE INDEX CONCURRENTLY` on `public.appointments (start_at, client_id) WHERE deleted_at IS NULL`, its predecessor index name and its rollback are missing from the pinned source. The historical catalog response included `"appointments":null,"appointment_indexes":[]` and `"configured_project_ref":null`. [S2-2 source gap][s2-index] · [Full pinned SQL][s2-set]

### S2-3 · Hosted booking acceptance

The allowlist prevented the first HTTPS request from reaching the application. The candidate preview itself was unpublished. The handoff records `FAIL (not run)` for all 18 live steps, with a reason per step. There was no hosted fixture sign-in, booking, calendar or permission result. The hosted run requires the published exact-head candidate, its confirmed preview-project binding and working HTTPS. Run the receipt-dependent double-booking check in step 10 after S2-2 provides the receipt. S2-3's acceptance can record a visible application rejection if observed, with index-backed proof still open until the receipt and controls are available. [S2-3 per-step evidence][s3-steps]

### S2-4 · PR #160 mergeability and preview build

GitHub reported `state: open`, `draft: true`, `base: main`, `mergeable: true` and merge ref `c5856c2c5534a52ced2e4dcb4f55a9a2788aa464`. The merge tree matched the candidate exactly and `git diff --exit-code HEAD origin/pr-160-merge` returned `exit 0`. GitHub read back the updated PR proof statement at `2026-11-30T19:03:24Z`. The description records the open migration and hosted proof and the separate Netlify gate. [S2-4 opening and close evidence][s4] · [PR #160][pr]

```text
Backend and public regression gate 46483666446: status: completed, conclusion: success
Assessment regression checks 46483666417: status: completed, conclusion: success
context: netlify/revitalizedacademy/deploy-preview
state: failure
```

The scoped frontend suite reported `ℹ pass 113`, `ℹ fail 0`, `ℹ skipped 0` in CI and locally. The 12-file command covers the reviewed scheduling port and main-side regressions and differs in scope from R12's 540 passed, 0 failed and 27 skipped. The database suite reported `ℹ pass 266`, `ℹ fail 0`, `ℹ skipped 0` and `DB command exit 0`, matching the R12 and Scheduling Next opening totals. The separate assessment job reported `# pass 20`, `# fail 0`, `# skipped 0`. The local cached Edge test reported `ok | 40 passed | 0 failed (211ms)`. The separate local type-check failure was `error: JSR package manifest for '@supabase/functions-js' failed to load. Import 'https://jsr.io/@supabase/functions-js/meta.json' failed.` [S2-4][s4] · [Regression job][regression] · [Assessment job][assessment]

The supplemental frontend glob reported `170` passed and `49` failed. S2-4 reproduces 29 historical snapshot failures on clean current `main`, closes 12 absent-artifact failures after an offline build, and assigns the six optional browser setup and two RepDB fixture failures to their respective maintainers. [S2-4 local diagnostic dispositions][s4]

Netlify returned this summary for the exact candidate. [Deploy record][deploy] · [S2-4 reproduction and owner][s4-build]

```text
id: 6b0dbeff3a693f25d01bec26
build_id: 6b0dbeff3a693f25d01bec24
commit_ref: b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1
state: error
published_at: null
error_message: Failed during stage 'building site': Build script returned non-zero exit code: 2
```

The prior provider lookup returned `No env var found matching key: RVA_R12_PREVIEW_PUBLISHABLE_KEY`. At the exact candidate, the local build reported `With input omitted: Error: Missing RVA configuration: supabaseKey` and `Files after missing-input rejection: 0`. With the synthetic control, it reported `{ files: 250, projectRef: 'ferlxtisjxdvkjkgkqiy' }` and the exact SHA in the artifact marker. This supports the missing preview input as the likely hosted cause. The Netlify project maintainer owns the detailed build log and confirmation. If the log matches the local guard, the maintainer and preview Supabase access holder supply the required input in the Deploy Preview Builds context, rebuild and return a published deploy receipt tied to the candidate and preview project. [S2-4 build evidence and action][s4-build]

## David's current action

### Publish the Codex environment settings

> 1. Open the ChatGPT Codex environment settings for the revitalizedacademy environment.
> 2. Open Public internet access.
> 3. In the field "Additional allowed domains" (the restricted HTTP custom host list), confirm this exact entry is present, character for character: 6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app (note the double hyphen between e767 and revitalizedacademy). Confirm the candidate's preview deployment host is present as a second exact entry in the same field: 6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app.
> 4. Click Publish, not Save draft; a saved draft does not take effect.
> 5. Confirm the settings page shows the published state with the entry listed.
>
> After publication, verify with a fresh probe from the engineer environment for each listed Netlify host. Quote the returned HTTPS status line as the evidence that the connection tunnel no longer returns `curl: (56) CONNECT tunnel failed, response 403`. Before attempting step 1, confirm the candidate permalink serves a published Deploy Preview corresponding to PR #160's current head.

The final step 1 reference in the quote is hosted acceptance’s anonymous landing. The scheduling engineer also confirms preview Supabase connectivity and the immutable preview project's binding before fixture use. If Netlify publishes a successor with a different immutable hostname, the engineer verifies and records that hostname for the environment publisher. [S2-3 exact settings action][s3-action] · [S2-1 current probes][s1-probe]

## Preview migration clearing action for the Supabase access holder

**Owner.** The holder of working Supabase access to `ferlxtisjxdvkjkgkqiy`.

> Open the [Supabase dashboard SQL Editor for `ferlxtisjxdvkjkgkqiy`](https://supabase.com/dashboard/project/ferlxtisjxdvkjkgkqiy/sql/new) and verify the selected project ref. Read the ledger and index catalog using the queries below. Run the full SQL of `20261130051859_round12_scheduling_rules.sql` first and `20261130051918_round12_calendar_and_project_tasks.sql` second, in separate executions. Capture both exact provider responses and verify each committed before marking its version applied. The [full SQL and rollback package](https://github.com/eaglevisiondigital/revitalizedacademy/blob/6e8b6d58481cd6af2ebbcb61ec7924913f4b33ab/docs/rva-scheduling-next2/s2-2-production-migration-set.md) supplies the exact files. If a version already exists or an execution result is ambiguous, reconcile the ledger and installed objects before executing it again.
>
> If the SQL Editor was the apply route, register only successfully committed versions using the same preview project's database connection from **Connect**. From a checkout containing the exact files under `supabase/migrations`, use `supabase migration repair 20261130051859 --status applied --db-url "$RVA_PREVIEW_DB_URL"` and `supabase migration repair 20261130051918 --status applied --db-url "$RVA_PREVIEW_DB_URL"`, in that order. Keep the connection string private and capture both repair results. [Supabase migration history repair](https://supabase.com/docs/reference/cli/supabase-migration-repair)
>
> Resolve the approved concurrent index SQL and rollback with the R12-2 and R12-5 migration owners before claiming index-backed proof. The index migration cannot run inside a transaction block. Run the approved `CREATE UNIQUE INDEX CONCURRENTLY` as a standalone autocommit statement over the same project's direct or session-mode PostgreSQL connection from **Connect**. Follow the approved file's order for the index drop. Run each nontransactional statement separately, for example with `psql -X -v ON_ERROR_STOP=1 -c`, and verify index validity before recording that version as applied.
>
> Return the two exact apply responses, the `supabase_migrations.schema_migrations` result showing versions `20261130051859` and `20261130051918`, and the `pg_indexes` result showing the valid unique index definition. Complete the index proof with isolated preview fixtures and quote the exact rejection for a second active row with the same `start_at` and `client_id`, the successful same-key insert when the conflicting row has `deleted_at` populated, and the successful same-time insert for a different client.

### Receipt queries

```sql
select version, name
from supabase_migrations.schema_migrations
where version in ('20261130051859', '20261130051918')
order by version;

select indexes.schemaname, indexes.tablename, indexes.indexname,
       indexes.indexdef, catalog.indisvalid
from pg_indexes as indexes
join pg_namespace as schema on schema.nspname = indexes.schemaname
join pg_class as relation on relation.relnamespace = schema.oid
  and relation.relname = indexes.indexname
join pg_index as catalog on catalog.indexrelid = relation.oid
where indexes.schemaname = 'public' and indexes.tablename = 'appointments'
order by indexes.indexname;
```

[S2-2 exact clearing action][s2-action] · [Full SQL and rollback package][s2-set]

## Verified production migration set

The full SQL of both forward migrations and both rollback files in the GitHub-verified S2-2 package matches the corresponding PR #160 candidate files byte for byte. I extracted all four SQL code blocks, compared them in order to `git show` on candidate `b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1`, and recorded the comparison output. The preview ledger and provider receipts remain open. [S2-2 full SQL and rollbacks][s2-set] · [Candidate][candidate]

| Apply order | Forward | Paired rollback |
| --- | --- | --- |
| 1 | `supabase/migrations/20261130051859_round12_scheduling_rules.sql` | `supabase/rollbacks/20261130051859_round12_scheduling_rules.sql` |
| 2 | `supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql` | `supabase/rollbacks/20261130051918_round12_calendar_and_project_tasks.sql` |

```text
MATCH supabase/migrations/20261130051859_round12_scheduling_rules.sql 59281 bytes sha256=6b9e36ed313e0cbf0c346ae19fbc7cdf4cf9195b4d2d3900c81c74599400a3d2
MATCH supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql 12898 bytes sha256=557a2fb85e73ae982c8dbee7b48a881e651948f92c316fb3d568d856eaa6c5d7
MATCH supabase/rollbacks/20261130051859_round12_scheduling_rules.sql 8983 bytes sha256=e239d244399ce203b3cacc62c3aa74f901dfaad9002a7d98d90f8882a7294fdc
MATCH supabase/rollbacks/20261130051918_round12_calendar_and_project_tasks.sql 1342 bytes sha256=b0ac93898db019a98ac31ef53d129f9b629a019d7006fd8e66600cd8532e5997
```

For an authorized rollback, the release maintainer confirms a restore point, reviews post-release data and restores the previous compatible frontend. The production Supabase access holder applies the calendar and project tasks rollback first, then the scheduling rules rollback, and verifies the retained records and restored surfaces. [S2-2 recovery details][s2-set]

## Ordered future production release

1. **Production publish word — David.** Give the standing final authorization after all proofs and checks close on the exact candidate. The Netlify production maintainer confirms the previous deployment and recovery point and holds automatic production publishing before the merge so step 3 precedes step 4.
2. **Merge PR #160 — authorized release maintainer.** Verify the approved candidate and current base, merge the reviewed PR and record the merged SHA and matching tested tree. [PR #160][pr]
3. **Apply and capture production migration receipts — holder of working production Supabase access.** On `voalfpxiyznnqfcqcymd`, apply the verified scheduling rules file first and the calendar and project tasks file second. Capture each exact provider response and read back the ledger and approved protection. If the reconciled source includes the approved appointments index change, run `CREATE UNIQUE INDEX CONCURRENTLY` as a separate standalone autocommit statement in the reviewed order. The index migration cannot run inside a transaction block. Capture its valid index definition and receipt. [S2-2 migration set][s2-set]
4. **Deploy production — Netlify production maintainer.** Deploy the recorded merge after verification of the production migration receipts. Record the deploy ID and serving source SHA.
5. **Run post-release verification — release verification operator.** Record the following four checks with their performers.
   - **Founder configuration smoke check.** The founders verify scheduling settings, availability and call-purpose behavior through their authorized views.
   - **One real booking path check.** The founders themselves complete one real booking path and record its visible result.
   - **Double-booking rejection check.** The release verification operator and founders check the approved conflict case and verify a single surviving booking.
   - **Audit log check.** The authorized audit operator verifies the expected configuration event and recorded actor.

[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[candidate]: https://github.com/eaglevisiondigital/revitalizedacademy/commit/b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1
[s1]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/dcbf0d7dd234bb1c444437d632cc99498e15057a/docs/engineering/scheduling-next2/s2-1-establishment.md
[s1-probe]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/dcbf0d7dd234bb1c444437d632cc99498e15057a/docs/engineering/scheduling-next2/s2-1-allowlist-probe.md
[s1-prior-probes]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/dcbf0d7dd234bb1c444437d632cc99498e15057a/docs/engineering/scheduling-next2/s2-1-establishment.md#prior-allowlist-conclusion-and-verbatim-probes
[s2]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/6e8b6d58481cd6af2ebbcb61ec7924913f4b33ab/docs/rva-scheduling-next2/s2-2.md
[s2-index]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/6e8b6d58481cd6af2ebbcb61ec7924913f4b33ab/docs/rva-scheduling-next2/s2-2.md#concurrent-appointments-index-source-gap
[s2-action]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/6e8b6d58481cd6af2ebbcb61ec7924913f4b33ab/docs/rva-scheduling-next2/s2-2.md#packaged-clearing-action
[s2-set]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/6e8b6d58481cd6af2ebbcb61ec7924913f4b33ab/docs/rva-scheduling-next2/s2-2-production-migration-set.md
[s3]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/05bb3ef665a27e5137a9979b5663b18d060eef9e/docs/rva-scheduling-next2/s2-3.md
[s3-action]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/05bb3ef665a27e5137a9979b5663b18d060eef9e/docs/rva-scheduling-next2/s2-3.md#davids-codex-environment-action
[s3-steps]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/05bb3ef665a27e5137a9979b5663b18d060eef9e/docs/rva-scheduling-next2/s2-3.md#hosted-check-status
[s4]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/262e8d1b87a224ce695c05156f0e88209ea8ed1a/docs/rva-scheduling-next2/s2-4.md
[s4-build]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/262e8d1b87a224ce695c05156f0e88209ea8ed1a/docs/rva-scheduling-next2/s2-4.md#netlify-build-and-owner
[prior]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/38a98e28825a399488d43bc7658536c1d0213582/docs/engineering/scheduling-next/release-package.md
[seed-test]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1/tests/backend/r12-permissions.test.cjs#L245
[regression]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46483666446/job/142077384900
[assessment]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46483666417/job/142077384849
[deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0dbeff3a693f25d01bec26
