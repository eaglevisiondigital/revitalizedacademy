# S3-1 · Scheduling Next Round 2 establishment

Round mode recorded by S3-2 is **MODE B**. This handoff establishes the prior record and the opening state of PR #160.

## 1. Prior task and verified handoffs

The S2-5 release package opens with `**NOT PRODUCTION READY**`. Its commit metadata reports `2026-11-30T13:10:00-06:00`. The submitted bundle records a November 30 submission at 12:58:36 p.m. CST and attributes the 1:11 p.m. CST finish, 12m 31s duration and five completed subagents to the courier sweep. The package independently establishes the verdict and handoff evidence. [S2-5 release package][next2-package]

**Record gap — prior task final reply and sweep.** The round lead's HEAD read of the [original Codex task](https://chatgpt.com/codex/tasks/6b0dc759-2274-83ea-8471-aa03b5ca2012) returned `HTTP/1.1 200 OK` for the connection proxy and `HTTP/2 403` at the endpoint. Searches of accessible Pages for `6b0dc759-2274-83ea-8471-aa03b5ca2012` and `ReVitalized Academy Scheduling Next Round 2` each returned only `Your guide to pages` with `next_cursor: null`. The original Codex final reply, exact task submission and finish metadata, and courier sweep are absent from the accessible sources. The task submitter holds the final reply and task metadata in that Codex task. The sweep record owner holds the independent finish details and discrepancy notes.

GitHub returned the following five refs. Every supplied abbreviation matches its full head.

```text
dcbf0d7dd234bb1c444437d632cc99498e15057a	refs/heads/codex/rva-sn2-1
6e8b6d58481cd6af2ebbcb61ec7924913f4b33ab	refs/heads/codex/rva-sn2-2
05bb3ef665a27e5137a9979b5663b18d060eef9e	refs/heads/codex/rva-sn2-3
262e8d1b87a224ce695c05156f0e88209ea8ed1a	refs/heads/codex/rva-sn2-4
ddbdd69b59a1b7f309909609256158433c8e10b8	refs/heads/codex/rva-sn2-5
```

| Handoff | Outcome from its pinned record |
| --- | --- |
| S2-1 | “Hosted work CANNOT run now.” The prior Scheduling Next final reply and sweep were recorded as a named gap. [Establishment][s1] · [Probe evidence][s1-probe] |
| S2-2 | “Neither migration was submitted.” The receipt is diagnosed-and-owned, both scheduling migrations and rollbacks were pinned, and the concurrent index is a separate source gap. [Migration receipt][s2] · [SQL set][s2-sql] |
| S2-3 | “Hosted work CANNOT run now.” All 18 hosted checks were recorded `FAIL (not run)`. [Hosted acceptance and action][s3] |
| S2-4 | “The generated merge ref has zero conflicts and matches the candidate tree exactly.” Two Actions jobs passed and the Netlify preview failed before publication. [Merge readiness][s4] |
| S2-5 | `**NOT PRODUCTION READY**`. The release package traces the proof states, ownership, SQL/rollback match and future release sequence. [Release package][next2-package] |

## 2. Prior allowlist probes and candidate identity

S2-1 and S2-3 conclude “Hosted work CANNOT run now.” S2-1 gives the execution and output below. S2-3 quotes the same lines and exit codes for the three primary hosts and the supplementary alias. [S2-1 probes][s1-probe] · [S2-3 closing][s3]

> From `/workspace`, I ran one `curl -sS -I --max-time 15 https://<host>/` per host with inherited proxy and TLS configuration. All four commands exited 56. The response lines below are from the CONNECT proxy.
>
> ### Bundle-named scheduling host `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app`
>
> ```text
> HTTP/1.1 403 Forbidden
> curl: (56) CONNECT tunnel failed, response 403
> ```
>
> ### Exact PR #160 deployment `6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app`
>
> ```text
> HTTP/1.1 403 Forbidden
> curl: (56) CONNECT tunnel failed, response 403
> ```
>
> ### Preview Supabase `ferlxtisjxdvkjkgkqiy.supabase.co`
>
> ```text
> HTTP/1.1 403 Forbidden
> curl: (56) CONNECT tunnel failed, response 403
> ```
>
> ### Supplementary PR alias `deploy-preview-160--revitalizedacademy.netlify.app`
>
> ```text
> HTTP/1.1 403 Forbidden
> curl: (56) CONNECT tunnel failed, response 403
> ```

S2-1 reported `"observations_current": true`, `"spec_revision": "1"`, `"observed_spec_revision": "1"`, `"mode": "restricted"`, `"state": "enforced"`, `"allowed_hosts": []`, and `"presets": ["package_managers"]`. It wrote, “Matching the four hostnames against `effective_allowed_hosts` for exact and wildcard entries returned `[]`.” [S2-1 policy][s1-probe]

S2-1 identifies `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app` as the ready PR #92 deploy at `af1070f8b969960141b0183fce98e1b403f8b9b2`. S2-3 identifies the integrated PR #160 release candidate this way. [S2-1 provider results][s1-probe] · [S2-3 target][s3]

> The intended run target is the Netlify permalink for PR #160 at `b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1`, `6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app`.

The bundle's second host is `6b0dbff3a693f25d01bec26--revitalizedacademy.netlify.app`. The provider-confirmed host above has an additional `e` immediately before `ff3`. The verified Next Round 2 records do not identify or quote a probe of the spelling in the bundle. The bundle author holds the source for its candidate attribution. The round's Netlify lookup for that deploy ID returned `Failed to fetch API: 404` per S3-4. The provider-confirmed spelling is independently verified below. [S2-1 provider identity][s1-probe] · [S2-3 target][s3] · [Netlify deploy][deploy]

## 3. Prior migration receipt and exact action

> The preview migration receipt is **diagnosed-and-owned** by the holder of working Supabase access to `ferlxtisjxdvkjkgkqiy`. Authenticated project discovery omitted that ref, the earlier management preflight failed for that ref, and this environment exposed no project-scoped credentials or authorized alternate writer. Neither migration was submitted. The provider responses, ledger read-back, index-definition query, competing active insert, soft-deleted-row control, and different-client control have no current execution evidence.

The two named files in execution order are `supabase/migrations/20261130051859_round12_scheduling_rules.sql` and `supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql`. Their complete SQL and paired rollbacks are preserved in S2-2. The separate approved concurrent `public.appointments` index replacement, the old index name and the index rollback are absent from the pinned migration sources. S2-2 assigns that source gap to the R12-2 and R12-5 migration owners. [S2-2 source and route][s2] · [Full SQL and rollbacks][s2-sql]

S2-2 quotes the earlier Supabase management preflight.

```json
{"error":{"name":"NotFoundException","message":"Project not found"}}
{"error":{"name":"ProtocolError","message":"MCP error -32600: You do not have permission to perform this action"}}
```

It quotes the earlier scoped catalog with `"configured_project_ref":null`, `"appointments":null`, `"history_rows":213`, `"latest_history_version":"20261128142526"`, `"queried_history_versions":[]`, and `"appointment_indexes":[]`. Its own provider project discovery reported `{"error":false,"projects_returned":12,"exact_preview_ref_present":false}`. The earlier exact apply invocation and any provider-side trace remain record gaps held by the Round 12 engineer and Supabase project administrator, respectively. [S2-2 route evidence][s2]

S2-2 issued this clearing action. [S2-2 exact action][s2-action]

**Owner.** The holder of working Supabase access to `ferlxtisjxdvkjkgkqiy`.

> Open the [Supabase dashboard SQL Editor for `ferlxtisjxdvkjkgkqiy`](https://supabase.com/dashboard/project/ferlxtisjxdvkjkgkqiy/sql/new) and verify the selected project ref. Read the ledger and index catalog using the queries below. Run the full SQL of `20261130051859_round12_scheduling_rules.sql` first and `20261130051918_round12_calendar_and_project_tasks.sql` second, in separate executions. Capture both exact provider responses and verify each committed before marking its version applied. The [full SQL and rollback package][s2-sql] supplies the exact files. If a version already exists or an execution result is ambiguous, reconcile the ledger and installed objects before executing it again.
>
> If the SQL Editor was the apply route, register only successfully committed versions using the same preview project's database connection from **Connect**. From a checkout containing the exact files under `supabase/migrations`, use `supabase migration repair 20261130051859 --status applied --db-url "$RVA_PREVIEW_DB_URL"` and `supabase migration repair 20261130051918 --status applied --db-url "$RVA_PREVIEW_DB_URL"`, in that order. Keep the connection string private and capture both repair results. [Supabase migration history repair](https://supabase.com/docs/reference/cli/supabase-migration-repair)
>
> Resolve the approved concurrent index SQL and rollback with the R12-2 and R12-5 migration owners before claiming index-backed proof. The index migration cannot run inside a transaction block. Run the approved `CREATE UNIQUE INDEX CONCURRENTLY` as a standalone autocommit statement over the same project's direct or session-mode PostgreSQL connection from **Connect**. Follow the approved file's order for the index drop. Run each nontransactional statement separately, for example with `psql -X -v ON_ERROR_STOP=1 -c`, and verify index validity before recording that version as applied.
>
> Return the two exact apply responses, the `supabase_migrations.schema_migrations` result showing versions `20261130051859` and `20261130051918`, and the `pg_indexes` result showing the valid unique index definition. Complete the index proof with isolated preview fixtures and quote the exact rejection for a second active row with the same `start_at` and `client_id`, the successful same-key insert when the conflicting row has `deleted_at` populated, and the successful same-time insert for a different client.

### Prior receipt queries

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

## 4. Prior hosted E2E closing

S2-3 uses the heading “Diagnosed-and-owned closing” and states “Hosted work CANNOT run now.” The enforced environment tunnel prevented origin traffic, and the exact-head target remained an unpublished deploy. S2-3 reported that all 18 steps were `FAIL (not run)`, itemized below. [S2-3 original evidence][s3-steps]

| Step | Live acceptance | Status and reason |
| --- | --- | --- |
| 1 | Anonymous landing on the candidate preview host | FAIL (not run). The S2-1 candidate host probe ended at the connection tunnel with `curl: (56) CONNECT tunnel failed, response 403`. |
| 2 | Sign in as a founder fixture | FAIL (not run). Step 1 could not reach the sign-in surface. |
| 3 | Justyn fixture creates or edits a call purpose with duration, eligible hosts, permitted bookers, required participants, location or link, preparation questions, reminders, and follow-up to-dos | FAIL (not run). Founder sign-in was unavailable. |
| 4 | Justyn fixture sets recurring weekly and date-specific windows, exercising time zone, maximum bookings, buffer, minimum notice, and horizon | FAIL (not run). Founder sign-in was unavailable. |
| 5 | Elle fixture sets a separate limited window | FAIL (not run). The connection tunnel blocked access to the preview for the second fixture. |
| 6 | Founder fixture with the capability and no active windows shows no bookable slots and no error | FAIL (not run). The preview fixture surfaces could not be reached. |
| 7 | Founder previews as a Health Advocate before activation and only sees active purposes and genuinely open slots | FAIL (not run). Founder configuration and the Health Advocate preview could not be reached. |
| 8 | Health Advocate fixture books a three-way call into an open slot | FAIL (not run). Health Advocate sign-in and booking were unavailable. |
| 9 | Generated calendar entry appears on Team Calendar | FAIL (not run). Step 8 produced no booking to read back. |
| 10 | A conflicting booking returns `SLOT_TAKEN` and creates no duplicate | FAIL (not run). The candidate application and bookable fixture slot were unavailable. The index-backed portion is also unproven. S2-2 reported no preview migration receipt. The receipt owner is the holder of working Supabase access to `ferlxtisjxdvkjkgkqiy`. |
| 11 | Generated follow-up to-dos appear in the booker's My Work | FAIL (not run). Step 8 produced no booking or follow-up to-dos to read back. |
| 12 | Appointment board shows the booking in the correct status column | FAIL (not run). Step 8 produced no booking to read back. |
| 13 | Book a meet and greet and a consultation | FAIL (not run). Health Advocate sign-in and booking were unavailable. |
| 14 | Founder changes availability after a booking, sees the affected booking by name, and verifies it stays in place while future availability changes | FAIL (not run). There was no hosted booking or founder availability editor session. |
| 15 | The availability change from step 14 appears in the audit log | FAIL (not run). Step 14 produced no configuration change to read back. |
| 16 | Health Advocate cannot see another Health Advocate's bookings or access configuration, and a non-founder cannot change scheduling configuration | FAIL (not run). Role-scoped sign-in and verification surfaces were unavailable. |
| 17 | A Kanban board task is created, assigned, and appears in the assignee's combined My Work view | FAIL (not run). The preview board and assignee view could not be reached. |
| 18 | Sign out | FAIL (not run). Step 2 did not establish a hosted session. |

S2-3's action is reproduced in S2-5's David list below. [S2-3 action][s3-action]

## 5. Prior PR #160 and build closing

S2-4 quoted identical GitHub opening and closing states.

```text
state: open
draft: true
merged: false
base: main
base_sha: 79debed92925b920f9052d9c522a796bbf929223
head: codex/rva-r12-6
head_sha: b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1
mergeable: true
merge_commit_sha: c5856c2c5534a52ced2e4dcb4f55a9a2788aa464
```

S2-4 recorded zero conflicted paths and a merge-ref tree matching the candidate, `35b019460d80f0b9ffffd5e5ecd13125eff059f7`. It quotes frontend `ℹ pass 113`, `ℹ fail 0`, `ℹ skipped 0`, DB `ℹ pass 266`, `ℹ fail 0`, `ℹ skipped 0`, and assessment `# pass 20`, `# fail 0`, `# skipped 0`. GitHub Actions completed both checks, and the separate Netlify status was `failure`. [S2-4 merge and check records][s4] · [Regression job][regression] · [Assessment job][assessment]

The prior deploy metadata states `state: error`, `published_at: null`, and `Failed during stage 'building site': Build script returned non-zero exit code: 2`. S2-4 named the full provider build log and exact command exception as a gap held by the Netlify project maintainer. Its dashboard/API returned `curl: (56) CONNECT tunnel failed, response 403` and Chrome returned `net::ERR_TUNNEL_CONNECTION_FAILED`. A prior variable lookup gave `No env var found matching key: RVA_R12_PREVIEW_PUBLISHABLE_KEY`. S2-4's local reproduction quoted these lines. [S2-4 build evidence][s4-build]

> ```text
> With input omitted: Error: Missing RVA configuration: supabaseKey
> Files after missing-input rejection: 0
> With synthetic fixture: { files: 250, projectRef: 'ferlxtisjxdvkjkgkqiy' }
> Artifact build marker: {"head":"b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1","projectRef":"ferlxtisjxdvkjkgkqiy"}
> ```

> The reproduced cause is an absent required preview build input. The prior provider lookup supports it as the likely cause of this failed deploy. The provider log gap leaves the hosted exception unconfirmed. The guard is functioning as designed, and the local control produced an offline artifact. [Candidate build script](https://github.com/eaglevisiondigital/revitalizedacademy/blob/b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1/scripts/build-scheduling-preview.cjs) · [Candidate config](https://github.com/eaglevisiondigital/revitalizedacademy/blob/b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1/scripts/staging/config.cjs)

> **Owner and clearing action.** The Netlify project maintainer opens the failed build log and confirms its failing command and exact exception. If it matches the reproduced guard, the maintainer binds the publishable client input for the preview Supabase project `ferlxtisjxdvkjkgkqiy` as `RVA_R12_PREVIEW_PUBLISHABLE_KEY` in the Netlify site's Deploy Preview Builds context, coordinating with the holder of working preview Supabase access. The maintainer then rebuilds PR #160 and returns the published deploy receipt, matching the candidate SHA and the preview project in `/scheduling-build.json`. Source conflict resolution is complete. The Netlify failure and missing publication leave merge-ready acceptance open.

The exact provider exception, confirmation of the missing input in that failed build, and a published successor receipt were absent at close. [S2-4 build closing][s4-build] · [S2-5 package][next2-package]

## 6. Prior release package and David list

The package at `docs/engineering/scheduling-next2/release-package.md` at `ddbdd69b59a1b7f309909609256158433c8e10b8` records the verdict, seven carried closing states, pinned handoffs, David's settings action, the Supabase access holder's instructions and read-back queries, byte comparisons for the two forward/rollback pairs, and the ordered future production release. Its current David list contains the single environment action quoted here. [S2-5 package][next2-package]

> 1. Open the ChatGPT Codex environment settings for the revitalizedacademy environment.
> 2. Open Public internet access.
> 3. In the field "Additional allowed domains" (the restricted HTTP custom host list), confirm this exact entry is present, character for character: 6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app (note the double hyphen between e767 and revitalizedacademy). Confirm the candidate's preview deployment host is present as a second exact entry in the same field: 6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app.
> 4. Click Publish, not Save draft; a saved draft does not take effect.
> 5. Confirm the settings page shows the published state with the entry listed.
>
> After publication, verify with a fresh probe from the engineer environment for each listed Netlify host. Quote the returned HTTPS status line as the evidence that the connection tunnel no longer returns `curl: (56) CONNECT tunnel failed, response 403`. Before attempting step 1, confirm the candidate permalink serves a published Deploy Preview corresponding to PR #160's current head.

## 7. Prior Edge and R12 local-acceptance residuals

The following closing-state table is quoted from S2-5, including the exact three residual rows. [S2-5 package][next2-package]

| Carried item | Closing state and owner |
| --- | --- |
| Hosted booking proof | **Open.** All 18 steps are `FAIL (not run)`. David owns publishing the allowlist. The Netlify project maintainer owns the published candidate preview. The scheduling engineer owns the exact-head preview and preview-project check, fixture run and quoted results. The preview Supabase access holder owns the index-backed evidence needed for hosted step 10. [S2-3][s3] |
| Preview migration receipt | **Open.** The holder of working Supabase access to `ferlxtisjxdvkjkgkqiy` owns the two provider receipts, ledger and index read-back, active-row rejection and both controls. The R12-2 and R12-5 migration owners own the concurrent `public.appointments` index SQL and rollback source gap or reconciliation of that acceptance criterion with the shipped constraint. [S2-2][s2] |
| PR #160 merge-ready state | **Open.** GitHub returned `mergeable: true` with zero conflicts and two successful Actions jobs. Netlify returned `state: error` and `published_at: null`. The Netlify project maintainer owns retrieval of the exact failing command and exception, configuration recovery and published preview receipt. The scheduling engineer owns re-reading the resulting GitHub and deploy evidence. [S2-4][s4] |
| Allowlist state | **Open.** The enforced policy returned `allowed_hosts: []`. David owns publishing the settings action below. The scheduling engineer owns quoting fresh HTTPS probe status lines against the intended candidate and checking preview database connectivity. [S2-1 probes][s1-probe] · [S2-3][s3] |
| Edge suite residual | **Closed in exact-head CI.** The frozen Edge type-check step succeeded and the CI test reported `ok \| 40 passed \| 0 failed (112ms)`. The separate local all-functions type check stopped at the JSR manifest. The Codex environment networking administrator owns restoring and verifying `jsr.io` manifest egress before another local attempt. [S2-4][s4] · [Prior residuals][prior] |
| R12 seeded purpose edit and ambiguous SQL | **Behavior closed in exact-head tests.** The exact-head job reports `✔ Both founders and authorized admin can configure, with host ownership and matching audit actors`. That fixture edits the seeded `three_way_call` and checks that the saved ID is unchanged. The R12-2 and R12-6 owners hold the original failure output and issue-level fix and rerun links. [Pinned test][seed-test] · [Regression job][regression] · [Prior residuals][prior] |
| R12 blank form defaults and database validation | **Behavior closed in exact-head tests.** The exact-head job reports `✔ a minimal purpose and default reminder follow database field constraints` and `✔ founder scheduling screen persists synthetic setup with the actual scheduling RPCs`. The R12-3 and R12-6 owners hold the original failure output and issue-level closure. [Regression job][regression] · [S2-4][s4] · [Prior residuals][prior] |

## 8. Scheduling Next finish discrepancy with R12

> **The sweep's R12 conflict is unspecified.** The supplied bundle does not identify what the sweep called a conflict and neither the original sweep nor the prior final reply was available. Independent GitHub records do show scope changes. The Round 12 record has frontend `pass 540`, `fail 0`, `skipped 27` and DB `pass 266`. Prior S-4 reports frontend 113/0/0 and DB 266/0, and attributes the frontend delta to the reviewed 12-file production port. This difference has its own explanation and the sweep's intended discrepancy remains a named gap held by the sweep record owner. [Round 12 acceptance][r12] · [Prior S-4 check reconciliation][earlier-s4]

The named gap remained with the sweep record owner at the Next Round 2 close. [S2-1 establishment][s1]

## PR #160 at the opening of Scheduling Next Round 3

GitHub returned these selected fields.

```json
{"number":160,"state":"open","merged":false,"mergeable":true,"draft":true,"base":"main","base_sha":"79debed92925b920f9052d9c522a796bbf929223","head":"codex/rva-r12-6","head_sha":"b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1","merge_commit_sha":"c5856c2c5534a52ced2e4dcb4f55a9a2788aa464"}
```

The advertised GitHub main, pull head, and merge refs agreed with the API. The fetched PR merge commit has the exact main and candidate parents and the same tree as the candidate. The simulated source merge returned its tree and zero conflicted paths.

```text
79debed92925b920f9052d9c522a796bbf929223	refs/heads/main
b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1	refs/pull/160/head
c5856c2c5534a52ced2e4dcb4f55a9a2788aa464	refs/pull/160/merge
$ git show -s --format='%H%n%P%n%T' c5856c2c5534a52ced2e4dcb4f55a9a2788aa464
c5856c2c5534a52ced2e4dcb4f55a9a2788aa464
79debed92925b920f9052d9c522a796bbf929223 b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1
35b019460d80f0b9ffffd5e5ecd13125eff059f7
$ git merge-tree --write-tree --name-only 79debed92925b920f9052d9c522a796bbf929223 b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1
35b019460d80f0b9ffffd5e5ecd13125eff059f7
merge-tree exit=0
merge ref tree diff exit=0
```

GitHub Actions workflow/job and commit status returned these selected fields. The regression job also reports `conclusion: success` for `npm run test:scheduling`, `npm run test:backend`, `npm run build:production-vitality`, the JS syntax step, and the frozen Deno type-check and test steps. [PR #160][pr] · [Regression job][regression] · [Assessment job][assessment]

```json
{"id":46483666446,"name":"Backend and public regression gate","status":"completed","conclusion":"success"}
{"id":46483666417,"name":"Assessment regression checks","status":"completed","conclusion":"success"}
{"id":142077384900,"name":"regression","status":"completed","conclusion":"success"}
{"id":142077384849,"name":"assessment","status":"completed","conclusion":"success"}
{"context":"netlify/revitalizedacademy/deploy-preview","state":"failure","target_url":"https://app.netlify.com/projects/revitalizedacademy/deploys/6b0dbeff3a693f25d01bec26"}
```

The Netlify provider re-read returned these selected fields for the reviewed deploy. [Netlify deploy][deploy]

```json
{"id":"6b0dbeff3a693f25d01bec26","build_id":"6b0dbeff3a693f25d01bec24","state":"error","updated_at":"2026-11-30T18:23:08.328Z","error_message":"Failed during stage 'building site': Build script returned non-zero exit code: 2","commit_ref":"b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1","review_id":160,"published_at":null,"context":"deploy-preview","links":{"permalink":"https://6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app","alias":"https://deploy-preview-160--revitalizedacademy.netlify.app"}}
```

[s1]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/dcbf0d7dd234bb1c444437d632cc99498e15057a/docs/engineering/scheduling-next2/s2-1-establishment.md
[s1-probe]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/dcbf0d7dd234bb1c444437d632cc99498e15057a/docs/engineering/scheduling-next2/s2-1-allowlist-probe.md
[s2]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/6e8b6d58481cd6af2ebbcb61ec7924913f4b33ab/docs/rva-scheduling-next2/s2-2.md
[s2-sql]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/6e8b6d58481cd6af2ebbcb61ec7924913f4b33ab/docs/rva-scheduling-next2/s2-2-production-migration-set.md
[s2-action]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/6e8b6d58481cd6af2ebbcb61ec7924913f4b33ab/docs/rva-scheduling-next2/s2-2.md#packaged-clearing-action
[s3]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/05bb3ef665a27e5137a9979b5663b18d060eef9e/docs/rva-scheduling-next2/s2-3.md
[s3-action]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/05bb3ef665a27e5137a9979b5663b18d060eef9e/docs/rva-scheduling-next2/s2-3.md#davids-codex-environment-action
[s3-steps]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/05bb3ef665a27e5137a9979b5663b18d060eef9e/docs/rva-scheduling-next2/s2-3.md#hosted-check-status
[s4]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/262e8d1b87a224ce695c05156f0e88209ea8ed1a/docs/rva-scheduling-next2/s2-4.md
[s4-build]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/262e8d1b87a224ce695c05156f0e88209ea8ed1a/docs/rva-scheduling-next2/s2-4.md#netlify-build-and-owner
[prior]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/38a98e28825a399488d43bc7658536c1d0213582/docs/engineering/scheduling-next/release-package.md
[seed-test]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1/tests/backend/r12-permissions.test.cjs#L245
[next2-package]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/ddbdd69b59a1b7f309909609256158433c8e10b8/docs/engineering/scheduling-next2/release-package.md
[r12]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1/docs/engineering/scheduling-round12/acceptance-record.md
[earlier-s4]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/544c9bb683659762adb3ea4e41624910434f83cd/docs/engineering/scheduling-next/s-4-main-reconciliation.md
[regression]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46483666446/job/142077384900
[assessment]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46483666417/job/142077384849
[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0dbeff3a693f25d01bec26
