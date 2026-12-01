# S15-3 preview migration receipt

**MODE L. NOT PRODUCTION READY.** The exact-head Netlify deploy is unpublished. The direct preview database route returned CONNECT 403 before reaching the origin. Preview applies, provider receipts, ledger and catalog reads, and hosted database controls all stand at zero. [S15-2 gate][gate] · [Next14 starting receipt][prior]

| Evidence required | Required surface | Closing evidence and observed surface |
| --- | --- | --- |
| Preview SQL execution, migration history and installed schema | HOSTED PREVIEW, project `ferlxtisjxdvkjkgkqiy` | Current direct route probe, CONNECT 403 and HTTP 000. Diagnosed-and-owned. |
| Dependency order, SQL bytes and pinned-source discrepancy | LOCAL Git objects at verified GitHub revisions | Ordered nine-forward and nine-rollback package matched exact candidate. Independent `public.appointments` index source is a named record gap. |
| Index-backed same-slot rejection with controls | HOSTED PREVIEW for acceptance; LOCAL exact-candidate database for rehearsal | Hosted route blocked. Local host-scoping and constraint rehearsal returned 5 pass, 0 fail, 0 skip. |

## Preview apply and clearing action

The Next14 receipt carried zero preview applies and no provider receipt. The earlier SF-2 catalog had `"configured_project_ref":null`, `"appointments":null` and `"appointment_indexes":[]`. Its result supplied no project-bound receipt. The Next14 evidence preserved the independent `public.appointments` index source gap. [Next14 starting receipt][prior] · [SF-2 catalog and source record][sf2]

S15-2's site-scoped Netlify lookup returned the following exact fields. The conditional `/scheduling-build.json` check was unrun because the exact-head preview was unpublished. The deploy metadata did not expose a binding state for `RVA_R12_PREVIEW_PUBLISHABLE_KEY`. [S15-2 gate][gate] · [Netlify deploy][deploy]

```json
{
  "id": "6b0e7d6e8dbb5c8f46eb8ffa",
  "state": "error",
  "error_message": "Failed during stage 'building site': Build script returned non-zero exit code: 2",
  "commit_ref": "93be693f7890cf553fb70293ca43dcef34361ead",
  "review_id": 160,
  "published_at": null,
  "context": "deploy-preview"
}
```

S15-2's direct HOSTED PREVIEW route probe exited 56. [S15-2 gate][gate]

```sh
curl --silent --show-error --max-time 12 --output /dev/null --write-out 'HTTP %{http_code} CONNECT %{http_connect}\n' https://ferlxtisjxdvkjkgkqiy.supabase.co/
```

```text
curl: (56) CONNECT tunnel failed, response 403
HTTP 000 CONNECT 403
```

**Diagnosed-and-owned.** The Managed Cloud Environment admin owns restoring and publishing the approved direct HTTPS route to `ferlxtisjxdvkjkgkqiy.supabase.co` and verifying an origin response. After access is restored, the authorized preview Supabase administrator confirms the exact project binding, reads the ledger and catalog, applies confirmed-unapplied files in order and captures one committed provider receipt per file. The R12-2 and R12-5 migration owners own resolving the separate index source before its phase. [Standing receipt procedure and catalog queries][queries]

| Receipt section | Required evidence |
| --- | --- |
| Confirmed-unapplied forward file | Exact preview project ref, version, filename, content SHA-256, execution ID, UTC timestamp, verbatim provider result, committed outcome and ledger readback. For an authorized SQL Editor execution outside the ledger, include the provider migration-history repair receipt. |
| Installed schema and scheduling policy | Catalog readback of `public.scheduling_bookings` and the exclusion's name, definition and index validity. Include the 45-minute configuration and active expiry job name, cadence and command. Resolve the independent source gap before recording the approved `public.appointments` index's table, uniqueness, predicate, and validity. |
| Isolated preview control transaction | Original insert, same-slot rejection with SQLSTATE and constraint, non-conflicting insert and row counts after rejection and rollback. For an approved independent index, include the soft-delete and different-client controls. |

## Prepared forward and rollback SQL

The first two entries are the originally absent preview migrations identified in the R12-2 and R12-5 source branches and in SF-2's receipt gap. R12-5 depends on the schema R12-2 introduces. The seven later candidate migrations follow in version order. The previously issued package contains the full verbatim SQL for all 18 files and is carried forward unchanged. Rollback is 9 through 1. The production set remains packaged and unapplied. [Full SQL and apply order][package] · [SF-2 migration identities][sf2]

| Order | Forward SQL file and full text | Paired rollback full text |
| --- | --- | --- |
| 1 | [`20261130051859_round12_scheduling_rules.sql`][f1] | [Rollback][r1] |
| 2 | [`20261130051918_round12_calendar_and_project_tasks.sql`][f2] | [Rollback][r2] |
| 3 | [`20261130202000_d10_booking_policy.sql`][f3] | [Rollback][r3] |
| 4 | [`20261130211614_d10_team_scheduling_hosts.sql`][f4] | [Rollback][r4] |
| 5 | [`20261130224709_d10_advocate_team_hosts.sql`][f5] | [Rollback][r5] |
| 6 | [`20261201001949_d10_request_outcome_links.sql`][f6] | [Rollback][r6] |
| 7 | [`20261201073914_d10a_booking_request_timeout.sql`][f7] | [Rollback][r7] |
| 8 | [`20261201074308_scheduling_window_booking_controls.sql`][f8] | [Rollback][r8] |
| 9 | [`20261201075104_scheduling_meet_and_greet_default.sql`][f9] | [Rollback][r9] |

The exact-head readback and unchanged local package comparison re-observed the standing byte match. The comparison tool uses the full bytes, including final newlines. Its SHA-256 output matched the source manifest. [Comparison script][compare] · [Standing manifest][manifest]

```sh
git ls-remote origin 'refs/pull/160/head' 'refs/heads/codex/rva-r12-*' 'refs/heads/codex/rva-sn14-*' 'refs/heads/codex/rva-sn15-3' 'refs/heads/main'
git show ef55cfd:docs/engineering/scheduling-next13/s13-3-local-overlap/verify-migration-package.py | python -
```

```text
c1c145e86c85a0009953d14ab35e5499dd7f8426	refs/heads/codex/rva-r12-2
587eb30c69e5c8189d77ccf33a1cca61ba704f8e	refs/heads/codex/rva-r12-5
93be693f7890cf553fb70293ca43dcef34361ead	refs/heads/codex/rva-r12-6
1c685b61afc511e24e4e410a9ade2608c8790c0c	refs/heads/main
93be693f7890cf553fb70293ca43dcef34361ead	refs/pull/160/head
```

```text
Candidate/main SQL diff: 9 forward additions, 9 paired rollback additions
Standing Next12 package: 18/18 SQL bodies match candidate Git blobs, including final newlines
Pinned R12-2 and R12-5 forward and rollback blobs: 4/4 exact bytes
Candidate package bodies containing public.appointments: 0/18
```

## Pinned SQL and outstanding index source

SF-2 recorded the discrepancy exactly. [SF-2 source][sf2]

> The attachment calls for replacing an index on `public.appointments (start_at, client_id) WHERE deleted_at IS NULL` with `CREATE UNIQUE INDEX CONCURRENTLY`. The two pinned migrations contain neither that statement nor a reference to `public.appointments`.

Re-observation of the pinned branches and candidate produced no matches. The 18/18 match above concerns the issued SQL bytes. [Next14 source-gap evidence][prior]

```sh
git grep -ni -E 'create (unique )?index (concurrently )?.*appointments|on public\.appointments[[:space:]]*\(' "$rev" -- supabase/migrations supabase/rollbacks docs/engineering/scheduling-round12
```

```text
c1c145e86c85a0009953d14ab35e5499dd7f8426 git grep exit=1
587eb30c69e5c8189d77ccf33a1cca61ba704f8e git grep exit=1
93be693f7890cf553fb70293ca43dcef34361ead git grep exit=1
```

**Named record gap.** The authoritative R12-2 or R12-5 source and its preview acceptance record must identify the approved old index name, exact `DROP`, complete concurrent replacement SQL, forward version and dependency position, and paired rollback. The R12-2 and R12-5 migration owners own supplying that exact pair and its supported apply procedure or recording the approved acceptance reconciliation with the shipped reservation exclusion. The quoted predicate and index type are the exact fragment available. [Next14 gap][prior] · [Original source][sf2]

The shipped R12-2 reservation guard and the R12-5 calendar index protect different application operations. The booking RPC translates the reservation exclusion violation to `SLOT_TAKEN` with SQLSTATE `23P01`. [Shipped reservation guard][exclusion] · [Booking RPC][rpc] · [Calendar index][calendar]

```sql
  constraint scheduling_host_no_overlap exclude using gist (
    host_user_id with =, occupied with &&, logical_booking with <>
  )
```

## Local database rehearsal for step 10

The new test exercises the host boundary on the exact candidate. It verifies the installed GiST index, rejects the same host and time for a distinct booker, admits the same time for an independent host, and checks the original booking and reservation counts with zero rows from the rejected insert. The disposable PostgreSQL instance had no network or published ports. It restored the pinned platform fixture with nine exact candidate migration overlays and used synthetic identities in a rolled-back transaction. This supplements Next13's transaction race and Next14's cancellation and adjacent-slot controls. [Runner](s15-3-local/run-reservation-host-scope.sh) · [Assertions](s15-3-local/reservation-host-scope.sql) · [Next13 race][manifest] · [Next14 controls][prior]

```sh
bash docs/engineering/scheduling-next15/s15-3-local/run-reservation-host-scope.sh
```

```text
candidate=93be693f7890cf553fb70293ca43dcef34361ead fixture=afed8496a80338aa81476397c75654c30f923e5a candidate_forward_blob_overlays=9
network=none port_bindings={} image=pgvector/pgvector@sha256:feb68f4f15446397d8cac7f4fe48fe4586de83160d1fc48b46283312d1a33966
restore_file_count=46 restore_exit=0
psql:<stdin>:82: NOTICE:  PASS valid GiST-backed exclusion: EXCLUDE USING gist (host_user_id WITH =, occupied WITH &&, logical_booking WITH <>)
psql:<stdin>:82: NOTICE:  PASS original booking reserved host one: 00000000-0000-4000-8000-000000001511
summary: 5 pass / 0 fail / 0 skip
psql:<stdin>:82: NOTICE:  PASS same host and time, different booker rejected: 23P01 conflicting key value violates exclusion constraint "scheduling_host_no_overlap"
psql:<stdin>:82: NOTICE:  PASS independent host accepted at the identical time: 00000000-0000-4000-8000-000000001513
psql:<stdin>:82: NOTICE:  PASS one original host booking, one reservation, zero rows for rejected insert
disposable_container_removed=true
```

Runner exit `0`. The hosted index-backed portion of step 10 remains route-blocked and owned by the Managed Cloud Environment admin. If the gate lifts and the hosted application rejects the conflict before the provider receipt closes, quote the returned `SLOT_TAKEN` and duplicate readback at the application surface and carry the separate index-backed portion as blocked. [S15-2 gate][gate]

[prior]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/b4e1a36a9909607da5d5d6d826251cc0dd7d4718/docs/engineering/scheduling-next14/s14-3-preview-migration-receipt.md
[gate]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/codex/rva-sn15-2/docs/engineering/scheduling-next15/s15-2-gate.md
[deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa
[sf2]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/0628455e6cc522120757f9888dc8eeceba816cc6/docs/engineering/scheduling-followup/sf-2-preview-migrations.md
[queries]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-preview-migration-receipt.md#single-clearing-action-and-provider-receipt-form
[package]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md
[compare]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/ef55cfdfae0e363782b6e2f74e8d2c6b938d1d29/docs/engineering/scheduling-next13/s13-3-local-overlap/verify-migration-package.py
[manifest]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/ef55cfdfae0e363782b6e2f74e8d2c6b938d1d29/docs/engineering/scheduling-next13/s13-3-preview-migration-receipt.md
[exclusion]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/c1c145e86c85a0009953d14ab35e5499dd7f8426/supabase/migrations/20261130051859_round12_scheduling_rules.sql#L130-L140
[rpc]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/93be693f7890cf553fb70293ca43dcef34361ead/supabase/migrations/20261201074308_scheduling_window_booking_controls.sql#L453-L458
[calendar]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/587eb30c69e5c8189d77ccf33a1cca61ba704f8e/supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql#L5-L6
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
