# Scheduling Next Round 9 release package

**MODE B: NOT PRODUCTION READY**

The hosted booking proof is at **0/18**. Preview publication, the preview migration and concurrent-index receipts, and D10 native delivery and roster proof remain open. The candidate remains `629210135fc51db2b51797ad941467c0ddf90326`. GitHub reports open, draft, unmerged and mergeable against `main` at `79debed92925b920f9052d9c522a796bbf929223`. Both existing Actions workflows passed. Netlify reports an unpublished exact-head Deploy Preview. The round ends on the committed one-pass verification package. No scheduling round past next9 is chartered without a non-403 probe. [Draft PR #160][pr] · [Exact closing read-back][s9-4] · [One-pass verification][one-pass]

## Handoff records

Consolidation independently read the five branch heads and the candidate refs from GitHub. The records are pinned to those commits. [Draft PR #160][pr]

| Handoff and branch | GitHub-verified head | Closing evidence |
| --- | --- | --- |
| S9-1 · `codex/rva-sn9-1` | `a0ac417f09767de37308db42414704ffce0ea8af` | Verified six Round 8 heads and recovered their committed probe, prior release package, policy table, receipts, proof gaps and suite counts. The direct historical task page returned HTTP `403`. The task submitter and DT hold the unverified transcript and source-only timing. [Establishment][s9-1] |
| S9-2 · `codex/rva-sn9-2` | `732016fec5c56cde8acd4aee36c1a1e5c4d5264a` | Current `"allowed_hosts": []` and `curl: (56) CONNECT tunnel failed, response 403` on each host. Hosted proof is 0/18. The one-pass artifact carries the same bytes as S8-2 and SHA-256 `f5850842550dbffb713d210f6333adc4a46eb3e3cedfd06ba5b992026f098fd2`. [Probe][s9-2] · [One-pass verification][one-pass] |
| S9-3 · `codex/rva-sn9-3` | `981a9d1d949eeb486edaee492b12b852213b3716` | `{"projects_returned":12,"exact_preview_ref_present":false}`. Reconfirmed the pinned sources and found `statement/column-pair matches: 0` over 56 scheduling refs. The preview provider receipt and approved concurrent-index source remain open. [Receipt][s9-3] · [Full SQL][sql] |
| S9-4 · `codex/rva-sn9-4` | `5508c8690fb8114a862539a620037462fcd41704` | GitHub `mergeable: true` and both Actions `conclusion: success`. Exact-head Netlify `state: error` and `published_at: null`. GitHub independently returned the submitted PR description verbatim after the evidence section was added. [Merge readiness and exact description][s9-4] |
| S9-5 · `codex/rva-sn9-5` | `e733854a92b3ceead85d85c3f2d8ac87392edd3b` | Eight policy rows verified from S8-5. Existing same-candidate targeted DB, browser and rollback evidence stands at 14, 15 and 14 passes, with zero failures. The branch records evidence for the unchanged candidate. Hosted Part 4 was unrun. [Policy verification][s9-5] |

S9-1 preserves the exact historical S8-2 mode sentence, probe and read-back, S8-3's diagnosed-and-owned receipt and pinned-SQL discrepancy, S8-4's by-name key and four failed preview records, and S8-5's full policy table with case evidence. Its count reconciliation traces DB `266 → 274 → 277 → 277 → 279 → 280`, focused frontend `118 → 119 → 120 → 121 → 123`, Edge `40`, assessment `20`, and rollback `12 → 13 → 13 → 14 → 14`. The R12 broad frontend glob was a separate selector with 540 passes and 27 skips. [Historical proof and reconciliation][s9-1]

## Opening probe and one-pass verification

MODE B, hosted work CANNOT run now (the readback is still empty, or the probes still return CONNECT 403).

S9-2 treated the allowlist as possibly published after the prior read-back. Current provider evidence before the probe was `"observations_current": true`, `"mode": "restricted"`, `"state": "enforced"` and `"allowed_hosts": []`. All three probe hosts were absent from the effective allowlist. The first-action probes at 20:06:37 CST on November 30, 2026 each exited 56 and returned the two lines quoted below. The requests used the Cloud environment's normal HTTPS path. [Full provider read-back and response headers][s9-2]

| HTTPS target | Exact probe lines |
| --- | --- |
| `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app` | `curl: (56) CONNECT tunnel failed, response 403` · `HTTP/1.1 403 Forbidden` |
| `6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app` | `curl: (56) CONNECT tunnel failed, response 403` · `HTTP/1.1 403 Forbidden` |
| `ferlxtisjxdvkjkgkqiy.supabase.co` | `curl: (56) CONNECT tunnel failed, response 403` · `HTTP/1.1 403 Forbidden` |

The **S8-2 one-pass hosted booking verification** artifact contains the 18 ordered acceptance steps, exact fixture inputs and evidence instructions. The S9-2 opening record carries current dependencies and the exact-head deployment. At run start, re-read the full candidate head and its deployment. Hosted validation requires both a published, reachable exact-head origin and a reachable preview backend before authentication. The historical allowlist targets above are distinct from the current exact-head deploy host. If the preview is unpublished after transport passes, S9-4 owns the publication block. The S9-3 provider receipt and index read-back gate full credit for step 10. [Standing one-pass artifact][one-pass] · [Current gates][s9-2]

## Closing proof states

| Proof item | Closing state and owner |
| --- | --- |
| Hosted booking proof | **OPEN, 0/18.** The scheduling engineer owns one-pass execution after the transport, publication and schema gates. The preview fixture administrator owns fixture and delivery-isolation prerequisites. [One-pass verification][one-pass] |
| Preview migration receipt | **OPEN, diagnosed-and-owned.** The holder of working Supabase access to `ferlxtisjxdvkjkgkqiy` owns provider responses, ledger and index read-back, and three fixture results. The R12-2 and R12-5 migration owners hold the approved concurrent-index source gap. [Receipt and owner action][s9-3] |
| PR #160 merge-ready state | **OPEN on publication.** GitHub returned `mergeable: true`, both exact-candidate Actions were green, and the Mode B description read-back matched. Exact-head status reports `netlify/revitalizedacademy/deploy-preview: failure`. The Netlify administrator owns the scoped binding and publication receipt. [PR close][s9-4] |
| Deploy Preview publication | **OPEN, unpublished.** Exact-head deploy `6b0e1351a188bf3730108d1c` returned `state: error`, `published_at: null` and `Failed during stage 'building site': Build script returned non-zero exit code: 2`. The Netlify project maintainer holds the detailed failed command and first exception. [Provider record][deploy] · [Current and historical closing][s9-4] |
| Preview publishable key | **OPEN, diagnosed-and-owned.** The holder of Netlify admin access to `revitalizedacademy` owns the Builds binding in Deploy Previews. Site lookup was `{"listed":38,"matches":[]}`. Team lookup was `No env var found matching key: RVA_R12_PREVIEW_PUBLISHABLE_KEY`. [Key package][s9-4] |
| Allowlist | **OPEN.** David owns the exact two-host Publish below. The scheduling engineer owns a fresh probe and read-back. [Opening probe][s9-2] |
| D10 policy completeness | **OPEN.** Eight rows verified from S8-5. The native app and push integration maintainer owns dispatch and device receipt. The scheduling owner and authorized staff access administrator own the approved roster, identity matches and tier settings. The preview database access holder owns managed expiry proof. The scheduling engineer owns hosted policy verification. David and Justyn own the production expiry value. [Policy table][s9-5] |
| Edge suite residual | **CLOSED in exact-candidate CI.** Frozen all-functions type check `conclusion: success` and `ok \| 40 passed \| 0 failed (103ms)`. The Codex networking administrator holds the local gap `JSR package manifest for '@supabase/functions-js' failed to load. Import 'https://jsr.io/@supabase/functions-js/meta.json' failed.` [Regression job][regression] · [Historical gap][s9-1] |
| R12 seeded purpose edit and ambiguous SQL | **Behavior CLOSED.** Exact-head CI returned `✔ Both founders and authorized admin can configure, with host ownership and matching audit actors (187.905831ms)`. R12-2 and R12-6 owners hold historical first-run evidence and issue-level remediation. [Regression job][regression] · [Historical gap][s9-1] |
| R12 blank form defaults and database validation | **Behavior CLOSED.** Exact-head CI returned `✔ a minimal purpose and default reminder follow database field constraints (295.312503ms)` and `✔ founder scheduling screen persists synthetic setup with the actual scheduling RPCs (1220.959677ms)`. R12-3 and R12-6 owners hold the historical initial-run logs. [Regression job][regression] · [Historical gap][s9-1] |

## Exact-candidate checks

The candidate and merge ref `ccb3a7ac4ae98be46759e8b9c503a548d5d6eba4` share Git tree `1e69162ae56b8213e742f61b8d4a8dea1528b051`. With base and head unchanged, S9-4 re-read the standing Actions and local rollback evidence. [Closing checks][s9-4] · [Regression job][regression] · [Assessment job][assessment]

```text
HEAD is now at ccb3a7a Merge 629210135fc51db2b51797ad941467c0ddf90326 into 79debed92925b920f9052d9c522a796bbf929223
Backend and public regression gate 46544701707, job 142292234191: status: completed, conclusion: success
Focused frontend
✔ a minimal purpose and default reminder follow database field constraints (295.312503ms)
ℹ tests 123
ℹ pass 123
ℹ fail 0
ℹ skipped 0
Database
✔ configured team host rosters can narrow across synthetic closer tiers (2333.158884ms)
✔ Both founders and authorized admin can configure, with host ownership and matching audit actors (187.905831ms)
✔ founder scheduling screen persists synthetic setup with the actual scheduling RPCs (1220.959677ms)
ℹ tests 280
ℹ pass 280
ℹ fail 0
ℹ skipped 0
Edge
ok | 40 passed | 0 failed (103ms)
Assessment regression checks 46544701717, job 142292234342: status: completed, conclusion: success
# tests 20
# pass 20
# fail 0
# skipped 0
```

The separate local rollback rehearsal recorded `ℹ tests 14`, `ℹ pass 14`, `ℹ fail 0` and `ℹ skipped 0`. [Carried rollback output][s8-5]

## Preview migration receipt and production SQL

S9-3 carries the standing single clearing action. Its source wording is quoted below. The preview access holder verifies the target ref at the project's SQL Editor, runs the preflight and the pending files in order after reconciling installed objects and the ledger, captures commit responses, repairs and re-reads migration history for applied versions, and returns index definition and validity and three isolated fixture results. Those results cover rejection of the second active row for the same `start_at` and `client_id`, success with a soft-deleted predecessor, and success for another client at the same start. The D10 dependencies have their own receipt and job read-back. [Exact standing clearing action][receipt-action] · [Current closure][s9-3]

~~~~text
Open the Supabase dashboard SQL Editor for project `ferlxtisjxdvkjkgkqiy` and verify the selected project ref. Run the preflight below and reconcile missing ledger rows with installed objects before applying SQL. For versions confirmed unapplied, run the full byte-verified SQL of `20261130051859_round12_scheduling_rules.sql` first and `20261130051918_round12_calendar_and_project_tasks.sql` second in separate executions. Capture the exact provider response for each file and confirm the execution committed. The SQL Editor execution does not itself register the files in Supabase migration history. From a checkout with the exact files, use the same preview project's database URL from **Connect** to synchronize the ledger only for versions successfully committed through SQL Editor. Capture each repair response and read the rows back from the provider. The ledger alone cannot establish that the SQL ran. The separate D10 dependency follows the pinned pair, with its own receipt and job read-back. [Preview project SQL Editor](https://supabase.com/dashboard/project/ferlxtisjxdvkjkgkqiy/sql/new) · [Full SQL and paired rollbacks](s5-3-production-migration-set.md) · [Supabase migration history repair](https://supabase.com/docs/reference/cli/supabase-migration-repair)

~~~bash
supabase migration repair 20261130051859 --status applied --db-url "$RVA_PREVIEW_DB_URL"
supabase migration repair 20261130051918 --status applied --db-url "$RVA_PREVIEW_DB_URL"
~~~

Once the migration owners provide the approved concurrent appointments index file, follow its approved sequencing on that same preview project's direct or session-mode connection. Run `CREATE UNIQUE INDEX CONCURRENTLY` as a standalone autocommit statement. The index migration cannot run inside a transaction block. Confirm its index is valid before registering the associated migration version. [PostgreSQL CREATE INDEX](https://www.postgresql.org/docs/current/sql-createindex.html#SQL-CREATEINDEX-CONCURRENTLY)

Return the exact provider and ledger responses, the index definition with uniqueness, columns, predicate and validity, and three isolated preview-fixture results. Capture the provider rejection of a second active row at the same `start_at` and `client_id`. Capture the success of the same key with its earlier row soft-deleted and the success of a different client at the same `start_at`. Use a savepoint to contain the expected rejection and roll back the fixture data. Use the package's separate D10 read-back for the candidate dependency.

~~~sql
select version, name
from supabase_migrations.schema_migrations
where version in ('20261130051859', '20261130051918')
order by version;

select to_regclass('public.scheduling_bookings') as scheduling_bookings,
       to_regclass('public.project_tasks') as project_tasks,
       to_regclass('public.appointments') as appointments;

select indexes.schemaname, indexes.tablename, indexes.indexname,
       indexes.indexdef, catalog.indisunique, catalog.indisvalid
from pg_indexes as indexes
join pg_namespace as namespaces on namespaces.nspname = indexes.schemaname
join pg_class as relation on relation.relnamespace = namespaces.oid
  and relation.relname = indexes.indexname
join pg_index as catalog on catalog.indexrelid = relation.oid
where indexes.schemaname = 'public' and indexes.tablename = 'appointments'
order by indexes.indexname;
~~~
~~~~

Connector discovery returned `{"projects_returned":12,"exact_preview_ref_present":false}`. The earlier route recorded `Project not found` and `MCP error -32600: You do not have permission to perform this action`. Provider applies and read-backs remain unproven. S9-3 found a GiST scheduling reservation constraint and `SLOT_TAKEN` error mapping in the pinned rules SQL. The approved separate appointments index migration remains a record gap. R12-2 and R12-5 migration owners hold the predecessor index name, exact DROP, complete concurrent SQL, migration version, execution sequence and rollback. The historical eight-file comparison counted four forward and four rollback files using packaged and Git sources. [Current and historical discrepancy][s9-3]

| Order | Scope | Full forward SQL | Paired rollback |
| --- | --- | --- | --- |
| 1 | Pinned Round 12 | [`20261130051859_round12_scheduling_rules.sql`](https://github.com/eaglevisiondigital/revitalizedacademy/blob/629210135fc51db2b51797ad941467c0ddf90326/supabase/migrations/20261130051859_round12_scheduling_rules.sql) | [Paired SQL](https://github.com/eaglevisiondigital/revitalizedacademy/blob/629210135fc51db2b51797ad941467c0ddf90326/supabase/rollbacks/20261130051859_round12_scheduling_rules.sql) |
| 2 | Pinned Round 12 | [`20261130051918_round12_calendar_and_project_tasks.sql`](https://github.com/eaglevisiondigital/revitalizedacademy/blob/629210135fc51db2b51797ad941467c0ddf90326/supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql) | [Paired SQL](https://github.com/eaglevisiondigital/revitalizedacademy/blob/629210135fc51db2b51797ad941467c0ddf90326/supabase/rollbacks/20261130051918_round12_calendar_and_project_tasks.sql) |
| 3 | D10 booking policy | [`20261130202000_d10_booking_policy.sql`](https://github.com/eaglevisiondigital/revitalizedacademy/blob/629210135fc51db2b51797ad941467c0ddf90326/supabase/migrations/20261130202000_d10_booking_policy.sql) | [Paired SQL](https://github.com/eaglevisiondigital/revitalizedacademy/blob/629210135fc51db2b51797ad941467c0ddf90326/supabase/rollbacks/20261130202000_d10_booking_policy.sql) |
| 4 | D10 team hosts | [`20261130211614_d10_team_scheduling_hosts.sql`](https://github.com/eaglevisiondigital/revitalizedacademy/blob/629210135fc51db2b51797ad941467c0ddf90326/supabase/migrations/20261130211614_d10_team_scheduling_hosts.sql) | [Paired SQL](https://github.com/eaglevisiondigital/revitalizedacademy/blob/629210135fc51db2b51797ad941467c0ddf90326/supabase/rollbacks/20261130211614_d10_team_scheduling_hosts.sql) |
| 5 | Scheduling-only hosts | [`20261130224709_d10_advocate_team_hosts.sql`](https://github.com/eaglevisiondigital/revitalizedacademy/blob/629210135fc51db2b51797ad941467c0ddf90326/supabase/migrations/20261130224709_d10_advocate_team_hosts.sql) | [Paired SQL](https://github.com/eaglevisiondigital/revitalizedacademy/blob/629210135fc51db2b51797ad941467c0ddf90326/supabase/rollbacks/20261130224709_d10_advocate_team_hosts.sql) |
| 6 | D10 request outcome links | [`20261201001949_d10_request_outcome_links.sql`](https://github.com/eaglevisiondigital/revitalizedacademy/blob/629210135fc51db2b51797ad941467c0ddf90326/supabase/migrations/20261201001949_d10_request_outcome_links.sql) | [Paired SQL](https://github.com/eaglevisiondigital/revitalizedacademy/blob/629210135fc51db2b51797ad941467c0ddf90326/supabase/rollbacks/20261201001949_d10_request_outcome_links.sql) |

The consolidation compared candidate bytes with the S9-3 and S8-3 packages. The four Round 12 files were checked directly against the quoted S9-3 and S8-3 SQL fences and their original Git blobs. The six forward files and six rollback files match both package manifests, including their trailing newlines. The production set uses the packaged version comparison while preview apply receipts remain open. [Full SQL and paired rollbacks][sql] · [Previous package][sql8]

```text
MATCH supabase/migrations/20261130051859_round12_scheduling_rules.sql bytes=59281 SHA-256=6b9e36ed313e0cbf0c346ae19fbc7cdf4cf9195b4d2d3900c81c74599400a3d2
MATCH supabase/rollbacks/20261130051859_round12_scheduling_rules.sql bytes=8983 SHA-256=e239d244399ce203b3cacc62c3aa74f901dfaad9002a7d98d90f8882a7294fdc
MATCH supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql bytes=12898 SHA-256=557a2fb85e73ae982c8dbee7b48a881e651948f92c316fb3d568d856eaa6c5d7
MATCH supabase/rollbacks/20261130051918_round12_calendar_and_project_tasks.sql bytes=1342 SHA-256=b0ac93898db019a98ac31ef53d129f9b629a019d7006fd8e66600cd8532e5997
MATCH supabase/migrations/20261130202000_d10_booking_policy.sql bytes=43802 SHA-256=57e76c67ce173f852c33f1c8892ddeb8f46d46eede96e19690bd630330ce0e1e
MATCH supabase/rollbacks/20261130202000_d10_booking_policy.sql bytes=23665 SHA-256=a1ad92f805e7dded0389e5ae22c647f5e2665fb9f51f058ced51db4e64cac6c1
MATCH supabase/migrations/20261130211614_d10_team_scheduling_hosts.sql bytes=3523 SHA-256=9dfc3653b1c81fe9783a7e8b71827c60f8eb0f193400efd92c7d163e5c591787
MATCH supabase/rollbacks/20261130211614_d10_team_scheduling_hosts.sql bytes=2827 SHA-256=64b20fb426b107d5933b74f559809bc1e848366ca2102ae20060a3c4ab34a33b
MATCH supabase/migrations/20261130224709_d10_advocate_team_hosts.sql bytes=7760 SHA-256=adacb846916903f54e8bedb9b57656f461e90b69b797b0e0bbf62e29ab655406
MATCH supabase/rollbacks/20261130224709_d10_advocate_team_hosts.sql bytes=5776 SHA-256=21abbb82151ffebe93f68107692169a6fa811b293a68d530d274ed7f2a07dd56
MATCH supabase/migrations/20261201001949_d10_request_outcome_links.sql bytes=1592 SHA-256=538a7c92166a68bc6cbab51bd49f1461db14b9ef22e97e58ac28886db0ef5ce6
MATCH supabase/rollbacks/20261201001949_d10_request_outcome_links.sql bytes=1294 SHA-256=8ba1cf9dc45aa4491ae3be0e3798caffcf31552e563d7b81a78cc36b6abf39e2
12/12 exact candidate SQL files match S9-3 branch bytes and both S9-3 and S8-3 manifests
4/4 pinned file bytes match both complete SQL fences and the original Round 12 Git blobs
```

For an authorized rollback, confirm the recovery point and compatible frontend, then execute the applied migration rollbacks in reverse order. Verify preserved or archived rows and restored behavior. The separately approved index rollback remains a source gap. [Rollback order and guard details][sql]

## Netlify key and publication

The enabled publishable client key of preview Supabase project `ferlxtisjxdvkjkgkqiy` is the input to the `revitalizedacademy` preview build. `scripts/build-scheduling-preview.cjs` requires it as `RVA_R12_PREVIEW_PUBLISHABLE_KEY` in Deploy Preview Builds. The exact-head deploy report remains unpublished. The detailed first exception is a maintainer-held gap. [Current key and exact-head metadata][s9-4] · [Provider deployment][deploy]

> **Owner and clearing action.** The holder of Netlify admin access to `revitalizedacademy` supplies the approved preview-project publishable client key with the following steps. Publication is separately verified using the same change.
>
> 1. In Netlify, open **Projects → revitalizedacademy → Project configuration → Environment variables**.
> 2. In Supabase, open project `ferlxtisjxdvkjkgkqiy` → **Project Settings → API Keys** and use that project's enabled **Publishable key**. Keep the value within the provider dashboards.
> 3. Add `RVA_R12_PREVIEW_PUBLISHABLE_KEY` on the Netlify site with the **Builds** scope and a value only for **Deploy Previews** (`deploy-preview`). Save the variable.
> 4. Return only the by-name read-back showing `RVA_R12_PREVIEW_PUBLISHABLE_KEY`, **Deploy Previews**, and **Builds**.
>
> To close publication after that change, trigger a new Deploy Preview build of PR #160 and return the successful provider deployment record for the current candidate SHA, plus `/scheduling-build.json` showing that SHA and preview project `ferlxtisjxdvkjkgkqiy`.

For the older `dfc7290` exact-head failure, Netlify independently returned `state: error` and `published_at: null` with the build-stage exit code `2`. S9-4 carried the prior closing verbatim. [Historical deploy closure][s9-4]

> **Diagnosed and owned.** The Netlify project maintainer opens the failed deploy's build log, captures the exact failed command and exception, and supplies the approved publishable client input for the preview Supabase project under `RVA_R12_PREVIEW_PUBLISHABLE_KEY` in the site's Deploy Preview Builds context. The maintainer rebuilds PR #160 with that changed input and returns the successful provider publication and `/scheduling-build.json` for the candidate SHA and preview project. The guarded preview build requires this scoped provider configuration.

## D10 closing policy-completeness table

S9-5's re-issued table is quoted verbatim. Hosted Part 4 was unrun in Mode B. The local website notice and queued push evidence is scoped to the host fixture. Native delivery and the real closer roster remain open. [Complete verification and cited tests][s9-5]

| Element | Closing state | Evidence or owner |
| --- | --- | --- |
| (a) Instant host open blocks | VERIFIED FROM S8-5 | `✔ D10 accepts instant booking inside a host open block without a configured request deadline (643.379704ms)` at `6292101`. Host-specific open window, slot mode and instant confirmation re-read. |
| (b) Pending outside-hours requests | VERIFIED FROM S8-5 | `✔ D10 request stays separate until its host approves, then generates one calendar entry and follow-up (282.786919ms)` at `6292101`. Scoped private payload and exclusion from Calendar with zero to-dos stand. |
| (c) Host decision and booker state | VERIFIED FROM S8-5 | `6292101` scoped outcome links stand. `✔ D10 manual decline returns the slot and creates no calendar entry or follow-up (518.771092ms)` and `✔ request outcome links select the original purpose and host and show only instant slots (45.425931ms)`. Approval, decline and booker status proofs are quoted in Part 1. |
| (d) Website and native app notice | OPEN | `✔ D10 new request creates one private website notice and routes push only to the host’s registered device (32.396954ms)` at `6292101`. The native app and push integration maintainer owns the app registration caller, provider dispatch, acknowledgment and actual host device receipt for the same preview request. |
| (e) Configurable scheduled expiry | VERIFIED FROM S8-5 | `✔ D10 expiry uses the configured deadline, releases the request slot, and directs the booker to open availability (288.455935ms)` at `6292101`. The named mechanism and scoped recovery stand locally. Preview database access holder owns managed cron registration and firing evidence. |
| (f) Coach structure, host controls and founder exception | VERIFIED FROM S8-5 | `✔ D10 rejects ineligible bookers at the coach RPC, honors the coach toggle, and allows both founders (290.338272ms)` at `6292101`. Verified client assignment and explicit coach approval proofs are quoted in Part 1. |
| (g) Matching-length prep for both modes | VERIFIED FROM S8-5 | `✔ D10 matching preparation blocks a 30-minute instant slot and a 60-minute request slot (564.921977ms)` at `6292101`. Both slot listing and booking submission implementations stand. |
| (h1) Customizable meeting types | VERIFIED FROM S8-5 | `✔ configured Meet and Greet and consultation lengths carry through slots and confirmed bookings (849.99171ms)` at `6292101`. The editable coaching and private meeting editor proof was carried from S7-5 as quoted in Part 1. |
| (h2) Bookable closers and tighter controls by tier | OPEN | `✔ configured team host rosters can narrow across synthetic closer tiers (2515.585459ms)` at `6292101`. The scheduling owner and authorized staff access administrator own approval of the real roster, identity matches and individual settings. The preview database access holder owns SQL receipts. |
| (h3) Monday–Saturday pattern | VERIFIED FROM S8-5 | S8-5 carried `✔ Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date (810.134733ms)`. The editor and window implementation stand on re-read. |
| Production expiry minutes | OPEN | David and Justyn own the choice of 30, 45 or 60 for `private.scheduling_booking_policy.request_auto_decline_minutes`. Production value remains unset in the candidate. |

## Ordered production release

These steps apply after the proof and publication gates close and release authorization is given. [PR #160][pr] · [Verified migration set][sql]

1. **David's production publish word.** David gives the standing final authorization after hosted proof and release evidence pass. The release maintainer verifies the recovery point and coordinates the deployment hold through the migration receipt.
2. **Merge PR #160.** The authorized release maintainer verifies the reviewed candidate still matches the tested merge tree against `main`, merges PR #160 and records the merge SHA.
3. **Apply production migrations and capture the receipt.** The authorized production Supabase operator verifies project `voalfpxiyznnqfcqcymd` and its recovery point, runs the verified migrations in order, and captures provider responses, migration identifiers and checksums, and ledger read-back. Once approved source and rollback are available, follow the reviewed DROP and replacement order for the index on `public.appointments (start_at, client_id) WHERE deleted_at IS NULL`. Run `CREATE UNIQUE INDEX CONCURRENTLY` as a standalone autocommit statement on a direct or session-mode PostgreSQL connection outside a transaction block. Verify definition, uniqueness and validity before recording the associated version.
4. **Deploy to production.** The Netlify production maintainer deploys the recorded merge after confirming the migration receipts, and records the deploy ID and source SHA.
5. **Set the auto-decline window's production value.** At publish time, the release configuration operator verifies the active `rva-d10-expire-booking-requests` job and sets `private.scheduling_booking_policy.request_auto_decline_minutes` to David and Justyn's chosen value of 30, 45, or 60 minutes.
6. **Perform and record post-release verification.** The release verification operator collects the five results.
   - **Founder configuration smoke check.** The founders verify scheduling settings, availability and purpose views.
   - **One real booking path check.** The founders themselves complete one real booking and record its visible result.
   - **One request-mode booking and approval check.** An authorized booker and a founder record the pending request and host notification. The founder approves it and both confirm the calendar entry and follow-up.
   - **Double-booking rejection check.** The release verification operator and founders verify the rejection and a single surviving booking.
   - **Audit log check.** The authorized audit operator verifies the expected configuration event and actor.

## David list

**OPEN · Publish the Codex environment allowlist.** [Exact S9-2 action][s9-2]

1. Open the ChatGPT Codex environment settings for the revitalizedacademy environment.
2. Open Public internet access.
3. In the field "Additional allowed domains" (the restricted HTTP custom host list), confirm these two entries are present, character for character: 6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app and 6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app (note the double hyphen in each, between the hash and revitalizedacademy; and note the second host begins 6b0dbeff, with an e after the b: an entry spelled 6b0dbff3a693f25d01bec26--revitalizedacademy.netlify.app, if present, is the retired misspelling, returns 404, and does not satisfy this step).
4. Click Publish, not Save draft; a saved draft does not take effect.
5. Confirm the settings page shows the published state with both entries listed.

As the next proof attempt's first action, run a fresh probe and readback from the engineer environment. Quote the non-empty allowed-hosts state and a status line instead of CONNECT 403.

**OPEN · Set the production auto-decline timeout.** David and Justyn own the choice of **30, 45, or 60 minutes** for the production value of `private.scheduling_booking_policy.request_auto_decline_minutes`. The configuration value is owed at publish time and remains unset. [D10 closing table][s8-5]

David approved the build on November 29, 2026 at 23:11 CST. David relayed Justyn's D10 booking policy ruling on November 30, 2026, and Justyn's scheduling inputs were received that day. The timeout remains a production configuration value. The allowlist Publish is an environment configuration action. The production publish word is the subsequent standing release authorization after hosted proof. [Round 8 establishment][s9-1] · [Policy decision and implementation][s9-5]

[pr]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/160
[s9-1]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/a0ac417f09767de37308db42414704ffce0ea8af/docs/engineering/scheduling-next9/s9-1-establishment.md
[s9-2]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/732016fec5c56cde8acd4aee36c1a1e5c4d5264a/docs/engineering/scheduling-next9/s9-2-hosted-probe.md
[one-pass]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/732016fec5c56cde8acd4aee36c1a1e5c4d5264a/docs/engineering/scheduling-next8/s8-2-one-pass-hosted-verification.md
[s9-3]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/981a9d1d949eeb486edaee492b12b852213b3716/docs/engineering/scheduling-next9/s9-3-preview-migration-receipt.md
[sql]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/981a9d1d949eeb486edaee492b12b852213b3716/docs/engineering/scheduling-next9/s9-3-production-migration-set.md
[sql8]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/72ec7da0bb5fb8fa237a05ade67703c57b475869/docs/engineering/scheduling-next8/s8-3-production-migration-set.md
[receipt-action]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/72ec7da0bb5fb8fa237a05ade67703c57b475869/docs/engineering/scheduling-next8/s8-3-preview-migration-receipt.md#standing-single-clearing-action
[s9-4]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/5508c8690fb8114a862539a620037462fcd41704/docs/engineering/scheduling-next9/s9-4-merge-readiness.md
[s9-5]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/e733854a92b3ceead85d85c3f2d8ac87392edd3b/docs/engineering/scheduling-next9/s9-5-d10-booking-policy.md
[regression]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46544701707/job/142292234191
[assessment]: https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/46544701717/job/142292234342
[deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e1351a188bf3730108d1c
[s8-5]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/cf327e19f84986bc40129f59e029bd3dffe01444/docs/engineering/scheduling-next8/s8-5-d10-booking-policy.md
