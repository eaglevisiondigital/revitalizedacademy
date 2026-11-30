# S6-1 · Scheduling Next Round 5 establishment · MODE B

S6-2 established Mode B for Round 6. This handoff reads prior evidence and the opening GitHub and Netlify records. [Round 6 probe][s6-2]

## Round 5 closing verdict and task record

S5-6 opens with **MODE B: NOT PRODUCTION READY**. Its Git author and committer dates both read `2026-11-30T15:30:01-06:00`. That corroborates the minute of the November 30 close supplied by the courier sweep. The bundle supplies the 3:10:48 p.m. CST submission, 48,152-byte bundle, 19m 40s duration, idle composer, and absence of an approval card. These are attributed to that sweep. [S5-6 release package][s5-6]

**Named record gap.** The exact final reply and task-level execution and timing observations belong to Codex task `6b0de655-dad0-83e9-ad9d-a65d540f300e`. The available connector inventory exposed no prior Codex task transcript. Searching the scoped repository records and the workspace's shared, scratch, and library locations for the exact task ID yielded no match. Cloud Chrome returned `Domain forbidden` on the Codex task route. S5-1 recorded `Prior task page status: 403` for its separate read of the Round 4 task. The Round 5 task submitter and courier sweep owner hold the missing Round 5 reply and timing record. The six branch artifacts below establish the GitHub evidence independently. [S5-1 historical access record][s5-1]

## Round 5 handoffs

`git ls-remote origin 'refs/heads/codex/rva-sn5-*'` returned all six pushed heads. The Round 6 bundle's `2494f9a6` for S5-1 differs from the live `2494f9a1` and from the same full SHA printed by S5-6. The five other supplied prefixes match.

```text
2494f9a175699d9f3222cc509b52d24e4fc3999d refs/heads/codex/rva-sn5-1
a1f2f589e4acc35d1c1f6e4a1f6f5a1c2c1546a9 refs/heads/codex/rva-sn5-2
bde0626dd89680db6a2ca6f31e8c7e8332a29b58 refs/heads/codex/rva-sn5-3
2bcac3d1a61767560cec075ed547a01f2f6038ed refs/heads/codex/rva-sn5-4
9487dcbfd48c68650379927e3238252d6df6f1d6 refs/heads/codex/rva-sn5-5
67505f17a7c7e4f62ab8d6486a932cbd4c3400fc refs/heads/codex/rva-sn5-6
```

| Handoff | Verified branch and SHA | Closing evidence |
| --- | --- | --- |
| S5-1 | `codex/rva-sn5-1` · `2494f9a175699d9f3222cc509b52d24e4fc3999d` | Recovered all six Round 4 handoff heads and re-read the opening candidate. `Prior task page status: 403` leaves the exact task reply and timing metadata with the task submitter and courier sweep owner. [Establishment and original quotations][s5-1] |
| S5-2 | `codex/rva-sn5-2` · `a1f2f589e4acc35d1c1f6e4a1f6f5a1c2c1546a9` | “MODE B, hosted work CANNOT run now.” The environment denied all three opening connections. The booking workflow ran 0 of 18 steps. [Probe and owner action][s5-2] |
| S5-3 | `codex/rva-sn5-3` · `bde0626dd89680db6a2ca6f31e8c7e8332a29b58` | Preview project discovery returned `{"projects_returned":12,"exact_preview_ref_present":false}`. The original two forward files and paired rollbacks are packaged in full. The preview receipt has an owner and a clearing action. [Receipt and clearing action][s5-3] · [Full SQL package][sql] |
| S5-4 | `codex/rva-sn5-4` · `2bcac3d1a61767560cec075ed547a01f2f6038ed` | `mergeable: true`, Actions successful, Netlify `state: error` and `published_at: null`. The refreshed Mode B PR proof section was verified by full-body read-back. [Exact PR, CI, and preview evidence][s5-4] |
| S5-5 | `codex/rva-sn5-5` · `9487dcbfd48c68650379927e3238252d6df6f1d6` | Local verification covers the new meeting templates and scoped booker controls. Database `ℹ pass 277`, focused frontend `ℹ pass 119`, and rollback `ℹ pass 13`, each with `ℹ fail 0`. [Policy table, source, and test outputs][s5-5] |
| S5-6 | `codex/rva-sn5-6` · `67505f17a7c7e4f62ab8d6486a932cbd4c3400fc` | “MODE B: NOT PRODUCTION READY.” Pinned handoffs, compared migration files, recorded release steps, and listed the open proof and its owners. [Release package][s5-6] |

## S5-2 probe and hosted proof closing

> MODE B, hosted work CANNOT run now.

> Environment configuration blocked access to both hosted proof surfaces. Hosted booking proof completed 0 of 18 steps. No hosted step was run or claimed. The preview Supabase probe also hit the environment denial. S5-3 owns the preview migration receipt and its clearing action.

S5-2 reported one unauthenticated HTTPS `HEAD` against `/` for each target. The corrected second target was among the three checked hosts. The retired spelling appeared only in the written owner action. The opening probe read as follows. [S5-2 opening record][s5-2]

```text
6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app
curl: (56) CONNECT tunnel failed, response 403
HTTP/1.1 403 Forbidden
6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app
curl: (56) CONNECT tunnel failed, response 403
HTTP/1.1 403 Forbidden
ferlxtisjxdvkjkgkqiy.supabase.co
curl: (56) CONNECT tunnel failed, response 403
HTTP/1.1 403 Forbidden
```

The managed environment status quoted `"observations_current":true` and the following fields under `network_policy`.

```json
{
  "mode": "restricted",
  "state": "enforced",
  "allowed_hosts": [],
  "presets": ["package_managers"]
}
```

None of the three probed hosts appeared in `effective_allowed_hosts`. The observed configuration version matched the latest published configuration version.

S5-2 issued the following David action verbatim. [S5-2 closing][s5-2]

1. Open the ChatGPT Codex environment settings for the revitalizedacademy environment.
2. Open Public internet access.
3. In the field "Additional allowed domains" (the restricted HTTP custom host list), confirm these two entries are present, character for character: 6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app and 6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app (note the double hyphen in each, between the hash and revitalizedacademy; and note the second host begins 6b0dbeff, with an e after the b: an entry spelled 6b0dbff3a693f25d01bec26--revitalizedacademy.netlify.app, if present, is the retired misspelling, returns 404, and does not satisfy this step).
4. Click Publish, not Save draft; a saved draft does not take effect.
5. Confirm the settings page shows the published state with both entries listed.

A fresh probe from the engineer environment returning a status line instead of CONNECT 403, quoted, as the next round's first action.

## S5-3 preview receipt and migration package

> The preview migration receipt is diagnosed-and-owned by **the holder of working Supabase access to `ferlxtisjxdvkjkgkqiy`**. The authenticated connector does not list the exact preview project. This environment has no verified preview-bound database writer. No migration, provider ledger read-back, index catalog read-back, or fixture insert was executed in this round. The independent source gap for the concurrent appointments index remains with the R12-2 and R12-5 migration owners.

S5-3 linked the two pinned files in order, `20261130051859_round12_scheduling_rules.sql` then `20261130051918_round12_calendar_and_project_tasks.sql`, and their paired rollbacks. The committed package contains the full, byte-verified SQL and rollback text as issued. It also quotes the separate dependent `20261130202000_d10_booking_policy.sql` and rollback. [Full original SQL and rollbacks][sql]

S5-3 read the SF-2 provider route and quoted its responses. The reported Round 12 receipt attempts ended when the runtime reset and the subsequent read-back remained at 213 entries through `20261128142526`. S5-3 closed with preview project discovery and writer access unverified. [Managed route and ledger evidence][s5-3]

```json
{"error":{"name":"NotFoundException","message":"Project not found"}}
{"error":{"name":"ProtocolError","message":"MCP error -32600: You do not have permission to perform this action"}}
{"projects_returned":12,"exact_preview_ref_present":false}
```

S5-3 recorded the pinned SQL discrepancy in its own words. [Index source gap][s5-3]

> The R12-2 rules file creates the GiST exclusion constraint `scheduling_host_no_overlap` on `private.scheduling_host_reservations`. The candidate uses that constraint to map overlapping host reservations to `SLOT_TAKEN`. The bundle's independent acceptance check concerns the unique active-client key on `public.appointments (start_at, client_id) WHERE deleted_at IS NULL`. The approved old index name, exact DROP and replacement statements, migration filename/version, and rollback are still missing from these sources. The R12-2 and R12-5 migration owners must supply the approved files or reconcile the acceptance criterion against the shipped constraint. The live index-backed checks remain open.

```text
git grep -ni -E 'create[[:space:]]+unique[[:space:]]+index[[:space:]]+concurrently|public\.appointments|create table[[:space:]]+appointments' c1c145e 587eb30 0628455e a298b34b 7185799 -- supabase/migrations supabase/rollbacks
exit=1 stdout_bytes=0 stderr_bytes=0
```

The exact S5-3 single clearing action and receipt queries follow. Relative SQL references inside the quotation refer to the GitHub-pinned original package. [Clearing action][s5-3] · [Full SQL and rollbacks][sql]

> Open the Supabase dashboard SQL Editor for project `ferlxtisjxdvkjkgkqiy` and verify the selected project ref. Run the preflight below and reconcile missing ledger rows with installed objects before applying SQL. For versions confirmed unapplied, run the full byte-verified SQL of `20261130051859_round12_scheduling_rules.sql` first and `20261130051918_round12_calendar_and_project_tasks.sql` second in separate executions. Capture the exact provider response for each file and confirm the execution committed. The SQL Editor execution does not itself register the files in Supabase migration history. From a checkout with the exact files, use the same preview project's database URL from **Connect** to synchronize the ledger only for versions successfully committed through SQL Editor. Capture each repair response and read the rows back from the provider. The ledger alone cannot establish that the SQL ran. The separate D10 dependency follows the pinned pair, with its own receipt and job read-back. [Preview project SQL Editor](https://supabase.com/dashboard/project/ferlxtisjxdvkjkgkqiy/sql/new) · [Full SQL and paired rollbacks](s5-3-production-migration-set.md) · [Supabase migration history repair](https://supabase.com/docs/reference/cli/supabase-migration-repair)
>
> ~~~bash
> supabase migration repair 20261130051859 --status applied --db-url "$RVA_PREVIEW_DB_URL"
> supabase migration repair 20261130051918 --status applied --db-url "$RVA_PREVIEW_DB_URL"
> ~~~
>
> Once the migration owners provide the approved concurrent appointments index file, follow its approved sequencing on that same preview project's direct or session-mode connection. Run `CREATE UNIQUE INDEX CONCURRENTLY` as a standalone autocommit statement. The index migration cannot run inside a transaction block. Confirm its index is valid before registering the associated migration version. [PostgreSQL CREATE INDEX](https://www.postgresql.org/docs/current/sql-createindex.html#SQL-CREATEINDEX-CONCURRENTLY)
>
> Return the exact provider and ledger responses, the index definition with uniqueness, columns, predicate and validity, and three isolated preview-fixture results. Capture the provider rejection of a second active row at the same `start_at` and `client_id`. Capture the success of the same key with its earlier row soft-deleted and the success of a different client at the same `start_at`. Use a savepoint to contain the expected rejection and roll back the fixture data. Use the package's separate D10 read-back for the candidate dependency.
>
> ~~~sql
> select version, name
> from supabase_migrations.schema_migrations
> where version in ('20261130051859', '20261130051918')
> order by version;
>
> select to_regclass('public.scheduling_bookings') as scheduling_bookings,
>        to_regclass('public.project_tasks') as project_tasks,
>        to_regclass('public.appointments') as appointments;
>
> select indexes.schemaname, indexes.tablename, indexes.indexname,
>        indexes.indexdef, catalog.indisunique, catalog.indisvalid
> from pg_indexes as indexes
> join pg_namespace as namespaces on namespaces.nspname = indexes.schemaname
> join pg_class as relation on relation.relnamespace = namespaces.oid
>   and relation.relname = indexes.indexname
> join pg_index as catalog on catalog.indexrelid = relation.oid
> where indexes.schemaname = 'public' and indexes.tablename = 'appointments'
> order by indexes.indexname;
> ~~~

## S5-4 Deploy Preview closing

S5-4 records the closing candidate `dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c` and the failed successor deploy after the two S5-5 source commits. It quotes the provider payload below. [S5-4 exact candidate][s5-4] · [Netlify deploy][deploy]

```text
id: 6b0de8fe8b8f006bc8804f55
context: deploy-preview
review_id: 160
commit_ref: dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c
state: error
published_at: null
error_message: Failed during stage 'building site': Build script returned non-zero exit code: 2
summary: {"status":"unavailable","messages":[]}
```

> The changed candidate preserves the guarded build and its required input. After the successor failure, the site lookup again returned 38 keys and zero matches, and the team lookup returned `No env var found matching key: RVA_R12_PREVIEW_PUBLISHABLE_KEY`. The Netlify project maintainer's scoped configuration action and exact-candidate publication receipt remain the clearing action above.

S5-4 documented an independently verified missing build configuration input. Its earlier source control recorded the two outcomes below. The stack and exact failed command from this successor provider build remain absent from the record. The Netlify project maintainer holds that build log gap, the scoped binding change, and the publication receipt. No fix on this exact head or successful successor publication appears in S5-4. [S5-4 preview diagnosis][s5-4]

```text
With input omitted: Error: Missing RVA configuration: supabaseKey
With synthetic fixture: { files: 250, projectRef: 'ferlxtisjxdvkjkgkqiy' }
```

> **Diagnosed and owned.** The Netlify project maintainer opens the failed deploy's build log, captures the exact failed command and exception, and supplies the approved publishable client input for the preview Supabase project under `RVA_R12_PREVIEW_PUBLISHABLE_KEY` in the site's Deploy Preview Builds context. The maintainer rebuilds PR #160 with that changed input and returns the successful provider publication and `/scheduling-build.json` for the candidate SHA and preview project. The guarded preview build requires this scoped provider configuration.

> **Mode B closing.** PR #160 is draft, conflict-free and green on GitHub Actions. Merge-ready acceptance remains open on exact-candidate Deploy Preview publication.

## S5-5 D10 closing policy table and local outputs

The S5-5 record pins templates and Monday–Saturday verification at `553df44789e9696a2034493ffd2eacf7602a3996` and explicit booker approval at `dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c`, with prior policy proof at `139c746f2a3637fbfcb4faf973d5b5f8f3445be8`. The rows below are quoted from the finished handoff. [S5-5 policy, implementation and output][s5-5]

| Policy element | Closing state | Evidence |
| --- | --- | --- |
| (a) Host-set open blocks and instant booking | VERIFIED FROM S4-5 | From `139c746`, `D10 accepts instant booking inside a host open block without a configured request deadline`. Founder self-configuration and authorized admin configuration of other hosts are as scoped above. |
| (b) Pending request outside open hours | VERIFIED FROM S4-5 | From `139c746`, `D10 request stays separate until its host approves, then generates one calendar entry and follow-up`. The pending request reserves time without generating a calendar item or follow-up. |
| (c) Host approval, decline and booker status | VERIFIED FROM S4-5 | From `139c746`, `D10 manual decline returns the slot and creates no calendar entry or follow-up` and `booker sees approval and expiry and can return to open slots for the affected host`. |
| (d) Website and native app notifications | OPEN | The website notice and private job routing are evidenced by `D10 new request creates one private website notice and routes push only to the host’s registered device` and `staff host receives a website request notice, can approve or decline, and can disable a structural booker`. The native app and push integration maintainer owns provider dispatch, enrollment and actual device delivery evidence. |
| (e) Configurable scheduled expiry | VERIFIED FROM S4-5 | From `139c746`, `D10 expiry uses the configured deadline, releases the request slot, and directs the booker to open availability`. This proves the configurable function and database code for registration. A preview scheduler receipt remains a hosted release item. |
| (f) Coach structure and host controls, with the two founders’ coach access | BUILT THIS ROUND | `dfc7290` adds the tighter optional policy and preserves the assignment and founder rules. `explicit coach approval tightens booker scope and preserves the structural rule and founder access`. The original coach-toggle and eligible client cases also pass on the changed candidate. |
| (g) Matching-length prep for both modes | VERIFIED FROM S4-5 | From `139c746`, `D10 matching preparation blocks a 30-minute instant slot and a 60-minute request slot`. |
| (h1) Customizable meeting-type set | BUILT THIS ROUND | `553df44` returned `founder saves editable coaching, Meet and Greet, health consultation and private meeting templates as inactive purposes`. `dfc7290` returned `configured Meet and Greet and consultation lengths carry through slots and confirmed bookings` for 15-, 30- and 45-minute fixtures. Activation remains a separate founder setting. |
| (h2) Bookable closers and increasing control by tier | OPEN | `dfc7290` returned `provisioned team hosts apply individual booker approval to host lists, slots and bookings` using three approved-staff fixtures labeled Senior Health Advocate, Manager, and Executive. An organization-approved closer roster, staff identity mappings, and actual rank-to-control configuration remain open with the scheduling owner and authorized staff access administrator. Advocate-only users still require an approved identity/capability mapping to be hosts. |
| (h3) Configurable Monday–Saturday availability | EXISTS | `553df44` verifies the existing editor through `Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date`. |
| Production expiry minutes | OPEN | David and Justyn own the choice of 30, 45 or 60 for `private.scheduling_booking_policy.request_auto_decline_minutes`. The migration leaves it unset. The proof uses local fixture values of 30 and 45 only. |

> Part 4 did not run in Mode B. The outside-hours booking, delivery on the website and native app, approval side effects, and occupied prep interval have no hosted result this round.

`npm run test:backend` on a disposable PostgreSQL 17 database, after restoring the pinned baseline and all candidate migrations. `dfc7290` adds three database cases to the Round 4 suite.

```text
✔ D10 accepts instant booking inside a host open block without a configured request deadline (708.8332ms)
✔ D10 request stays separate until its host approves, then generates one calendar entry and follow-up (463.481007ms)
✔ D10 manual decline returns the slot and creates no calendar entry or follow-up (642.213631ms)
✔ D10 expiry uses the configured deadline, releases the request slot, and directs the booker to open availability (312.572045ms)
✔ D10 rejects ineligible bookers at the coach RPC, honors the coach toggle, and allows both founders (390.330203ms)
✔ D10 grants a client an allowed call after verified membership and a current coach assignment (388.069019ms)
✔ D10 matching preparation blocks a 30-minute instant slot and a 60-minute request slot (615.815443ms)
✔ D10 new request creates one private website notice and routes push only to the host’s registered device (32.101545ms)
✔ provisioned team hosts apply individual booker approval to host lists, slots and bookings (2700.749726ms)
✔ configured Meet and Greet and consultation lengths carry through slots and confirmed bookings (969.298535ms)
✔ explicit coach approval tightens booker scope and preserves the structural rule and founder access (373.577053ms)
ℹ tests 277
ℹ pass 277
ℹ fail 0
ℹ skipped 0
```

`RVA_TEST_SCHEDULING_ROLLBACK=1 RVA_TEST_FILE=round12-scheduling-rules.test.cjs npm run test:backend` on its own disposable database. The team guard is the additional case beyond the prior 12-case rehearsal.

```text
✔ team scheduling rollback refuses to erase an active explicit booker policy (3.342289ms)
✔ rollback in a populated local database archives Round 12 records and restores legacy configuration (41.208899ms)
ℹ tests 13
ℹ pass 13
ℹ fail 0
ℹ skipped 0
```

`npm run test:scheduling` on the code head. The meeting template test adds one case to the focused frontend suite. The weekday proof extends an existing case.

```text
✔ request-mode selection and receipt stay distinct from a confirmed appointment (31.409227ms)
✔ staff host receives a website request notice, can approve or decline, and can disable a structural booker (35.668019ms)
✔ booker sees approval and expiry and can return to open slots for the affected host (29.206419ms)
✔ Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date (866.704258ms)
✔ founder saves editable coaching, Meet and Greet, health consultation and private meeting templates as inactive purposes (456.53025ms)
ℹ tests 119
ℹ pass 119
ℹ fail 0
ℹ skipped 0
```

## S5-6 release package and residuals

S5-6 published `docs/engineering/scheduling-next5/release-package.md` on its verified branch. It contains its Mode B verdict, handoff and proof links, the D10 table, the two pinned forward-and-rollback pairs, the two D10 dependency pairs, byte comparison evidence, the ordered production release procedure, the five post-release controls and the David list. Its file comparison concludes `8/8 exact matches, including trailing newlines`. [S5-6 release package][s5-6]

The closing residual rows below come from that release package. [Exact candidate regression run][regression] · [S5-6 proof table][s5-6]

| Item | Evidence, state, and owner |
| --- | --- |
| Edge suite residual | CLOSED in exact-candidate CI. Frozen all-functions type check returned `conclusion: success` and the frozen suite returned `ok \| 40 passed \| 0 failed (104ms)`. The Codex networking administrator holds the separate historical local JSR manifest access gap. [Exact test job][regression] · [Historical boundary][s5-1] |
| R12 seeded purpose edit and ambiguous SQL residual | Behavior CLOSED. The original fixture edited seeded `three_way_call` and preserved its ID. The earlier run recorded `✔ Both founders and authorized admin can configure, with host ownership and matching audit actors (118.79303ms)`. The final database gate returned `ℹ pass 277`, `ℹ fail 0`. The R12-2 and R12-6 owners hold the original first-run evidence and issue-level remediation record. [Established evidence][s5-1] · [Exact test job][regression] |
| R12 blank form defaults and database validation residual | Behavior CLOSED. The final run returned `✔ a minimal purpose and default reminder follow database field constraints (287.18903ms)` and `✔ founder scheduling screen persists synthetic setup with the actual scheduling RPCs (1292.355444ms)`. The R12-3 and R12-6 owners hold the original first-run failure logs. [Exact test job][regression] · [Established evidence][s5-1] |

S5-6 headed its David list ‘Publish the Codex environment allowlist.’ Its numbered action and fresh-probe sentence are identical to the S5-2 action quoted above. The package records the separate 30-, 45-, or 60-minute production setting in the D10 table and release steps, and assigns it to David and Justyn. The bundle describes both as David items. The GitHub package contains only the Publish action in its dedicated David list. Whether the conversation's final reply listed both under that heading remains the task-reply gap. [S5-6 David list][s5-6]

## Round 6 opening PR and Deploy Preview

The GitHub PR read returned the following at opening. The advertised merge ref had the two expected parents and the same `f52938aa657218918b72db17ffd0339be9f20083` tree as the candidate. `git diff --exit-code` between the candidate and merge ref exited 0. Conflicts are zero. [PR #160][pr] · [Candidate commit][candidate]

```text
state: open
draft: true
merged: false
base: main
base_sha: 79debed92925b920f9052d9c522a796bbf929223
head: codex/rva-r12-6
head_sha: dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c
mergeable: true
merge_commit_sha: ab1aba7259fdcd13e6e1ef073d408e6f6233c99c
```

Opening GitHub status read-back returned `context: netlify/revitalizedacademy/deploy-preview` and `state: failure` with the same exact-head Netlify deploy that failed in S5-4. The Netlify management read supplied the following selected fields. [Netlify exact candidate][deploy]

```text
id: 6b0de8fe8b8f006bc8804f55
build_id: 6b0de8fe8b8f006bc8804f53
context: deploy-preview
review_id: 160
commit_ref: dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c
state: error
published_at: null
error_message: Failed during stage 'building site': Build script returned non-zero exit code: 2
summary: {"status":"unavailable","messages":[]}
permalink: https://6b0de8fe8b8f006bc8804f55--revitalizedacademy.netlify.app
alias: https://deploy-preview-160--revitalizedacademy.netlify.app
```

The exact candidate has no published preview. The two earlier allowlist probe hostnames have different deploy IDs. The current provider status and the S6-2 egress check are distinct evidence. [Historical preview host metadata][s5-4] · [Round 6 opening probe][s6-2]

## Check-count reconciliation and independently re-read output

GitHub returned `status: completed` and `conclusion: success` for Backend and public regression gate `46515991598` and Assessment regression checks `46515991609`. The regression steps read back `conclusion: success` for the offline static build, JavaScript syntax, frozen all-functions Edge type check and frozen Edge tests. No check was dispatched or rerun for this establishment. [Regression job][regression] · [Assessment job][assessment]

Both GitHub jobs returned the checkout string below. The selected execution output comes from those job logs. [Regression job][regression] · [Assessment job][assessment]

```text
HEAD is now at ab1aba7 Merge dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c into 79debed92925b920f9052d9c522a796bbf929223
```

| Suite | Round 5 finish and Round 6 opening | Round 4 finish | R12 record and source reconciliation |
| --- | --- | --- | --- |
| Database | `ℹ tests 277` · `ℹ pass 277` · `ℹ fail 0` · `ℹ skipped 0` | 274 pass, zero failures | R12 had 266 passes, zero failures. Eight D10 cases introduced by Round 4 and three more tests in `tests/backend/d10-scheduling-policy.test.cjs` make 277. The latter exercise provisioned team hosts, configured meeting lengths and explicit coach approval. |
| Frontend | `ℹ tests 119` · `ℹ pass 119` · `ℹ fail 0` · `ℹ skipped 0` | 118 pass, zero failures | R12's broad `node --test tests/*.cjs` had 540 passes, zero failures and 27 skips. The 12-file `npm run test:scheduling` selection had 113 in Round 3. Five targeted cases raised it to 118 and one `tests/staff-scheduling-setup.cjs` template case raised it to 119. The Monday–Saturday check extends an existing test. |
| Edge | `ok \| 40 passed \| 0 failed (104ms)` | 40 pass, zero failures | The frozen Edge suite retains 40 cases. The all-functions type check also succeeded. |
| Assessment | `# tests 20` · `# pass 20` · `# fail 0` · `# skipped 0` | 20 pass, zero failures | The separate workflow retains the 20-case total. |
| Rollback rehearsal | S5-5 local fixture `ℹ tests 13` · `ℹ pass 13` · `ℹ fail 0` · `ℹ skipped 0` | 12 pass, zero failures | The separately invoked populated rehearsal adds one `tests/backend/round12-scheduling-rules.test.cjs` case for guarding an active explicit booker policy. |

The counts reconcile against the recorded suite definitions and source diff. The selected GitHub output for the two R12 residual behaviors is below. Their original first-run records remain the named gaps in the S5-6 residual rows. [S5-4 count reconciliation][s5-4] · [Candidate tests and suite diff][changes] · [Exact GitHub regression][regression]

```text
✔ Both founders and authorized admin can configure, with host ownership and matching audit actors (194.7291ms)
✔ a minimal purpose and default reminder follow database field constraints (287.18903ms)
✔ founder scheduling screen persists synthetic setup with the actual scheduling RPCs (1292.355444ms)
```

[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[candidate]: https://github.com/eaglevisiondigital/revitalizedacademy/commit/dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c
[s5-1]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/2494f9a175699d9f3222cc509b52d24e4fc3999d/docs/engineering/scheduling-next5/s5-1-established.md
[s5-2]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/a1f2f589e4acc35d1c1f6e4a1f6f5a1c2c1546a9/docs/engineering/scheduling-next5/s5-2-hosted-booking-proof.md
[s5-3]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/bde0626dd89680db6a2ca6f31e8c7e8332a29b58/docs/engineering/scheduling-next5/s5-3-migration-receipt.md
[sql]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/bde0626dd89680db6a2ca6f31e8c7e8332a29b58/docs/engineering/scheduling-next5/s5-3-production-migration-set.md
[s5-4]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/2bcac3d1a61767560cec075ed547a01f2f6038ed/docs/engineering/scheduling-next5/s5-4-merge-readiness.md
[s5-5]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/9487dcbfd48c68650379927e3238252d6df6f1d6/docs/engineering/scheduling-next5/s5-5-booking-policy.md
[s5-6]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/67505f17a7c7e4f62ab8d6486a932cbd4c3400fc/docs/engineering/scheduling-next5/release-package.md
[s6-2]: https://github.com/eaglevisiondigital/revitalizedacademy/tree/codex/rva-sn6-2
[regression]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46515991598/job/142191594283
[assessment]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46515991609/job/142191599363
[deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0de8fe8b8f006bc8804f55
[changes]: https://github.com/eaglevisiondigital/revitalizedacademy/compare/7185799141ed9b76cad8f8d315f46e65b07c6b83...dfc729005e94b2665d1a5fa3d4d613b2dc9fb56c
