# S14-3 preview migration receipt

**MODE L: NOT PRODUCTION READY**

| Item | Required surface | Observed surface and closing |
| --- | --- | --- |
| Preview apply, migration ledger, provider receipts, installed schema and database controls | HOSTED PREVIEW, project `ferlxtisjxdvkjkgkqiy` | Direct preview transport returned CONNECT 403. Diagnosed-and-owned. Zero applies, receipts, ledger and catalog reads, and hosted controls. |
| Ordered forward SQL, pinned sources and paired rollbacks | LOCAL Git blob comparison at GitHub-verified heads | Nine verified pairs, carried forward byte-for-byte and unapplied. |
| Same-slot insert rejection, adjacent insert and row-count controls | LOCAL disposable PostgreSQL restored with the exact candidate migration set | Five pass, zero fail, zero skip. |
| Independent `public.appointments` index | LOCAL authoritative migration source, then HOSTED PREVIEW catalog and controls | Exact migration and rollback are a named record gap. |

## Gate and preview receipt

S13-3 closed with zero preview applies and provider receipts and carried the separate `public.appointments` index source gap. The historical SF-2 catalog contained `"configured_project_ref":null`, `"appointments":null` and `"appointment_indexes":[]`, so it supplied no project-bound schema receipt. S14-1 established those source records as the starting state. [S13-3 starting receipt][prior] · [SF-2 source and catalog][sf2]

S14-2 verified the publication gate on PR #160's exact head. The provider returned the following fields and there is no `/scheduling-build.json` receipt at that head. [S14-2 gate][gate] · [Netlify deploy][deploy]

```json
{
  "id": "6b0e7d6e8dbb5c8f46eb8ffa",
  "review_id": 160,
  "commit_ref": "93be693f7890cf553fb70293ca43dcef34361ead",
  "context": "deploy-preview",
  "state": "error",
  "published_at": null,
  "error_message": "Failed during stage 'building site': Build script returned non-zero exit code: 2"
}
```

S14-2's direct preview database probe exited `56`. [S14-2 gate][gate]

```sh
curl --silent --show-error --max-time 20 --output /dev/null --write-out 'HTTP %{http_code}\n' https://ferlxtisjxdvkjkgkqiy.supabase.co/
```

```text
curl: (56) CONNECT tunnel failed, response 403
HTTP 000
```

**Diagnosed-and-owned.** The Managed Cloud Environment admin owns the clearing action to restore and publish the approved direct HTTPS route to `ferlxtisjxdvkjkgkqiy.supabase.co` and verify an origin response. The authorized preview Supabase administrator then verifies the project binding, compares the installed catalog and migration ledger, and applies only confirmed-unapplied files in the specified order. The separately recorded index source must be resolved before its phase. The hosted apply and hosted database controls remain route-blocked, with zero provider receipts. [Standing preview apply procedure][procedure] · [Receipt and catalog queries][queries]

## Prepared apply set and production rollback package

The original R12-2 rules file adds the reservation exclusion. The R12-5 calendar and project tasks file follows because its schema depends on `public.scheduling_bookings`. Seven candidate dependencies follow by version. The complete verbatim SQL and paired rollback for each file are retained at the immutable package links below. The reverse rollback order is 9 through 1. Production SQL stays packaged and unapplied. [Full SQL package][sql]

| Order | Forward SQL | Paired rollback |
| --- | --- | --- |
| 1 | [`20261130051859_round12_scheduling_rules.sql`][f1] | [Full SQL][r1] |
| 2 | [`20261130051918_round12_calendar_and_project_tasks.sql`][f2] | [Full SQL][r2] |
| 3 | [`20261130202000_d10_booking_policy.sql`][f3] | [Full SQL][r3] |
| 4 | [`20261130211614_d10_team_scheduling_hosts.sql`][f4] | [Full SQL][r4] |
| 5 | [`20261130224709_d10_advocate_team_hosts.sql`][f5] | [Full SQL][r5] |
| 6 | [`20261201001949_d10_request_outcome_links.sql`][f6] | [Full SQL][r6] |
| 7 | [`20261201073914_d10a_booking_request_timeout.sql`][f7] | [Full SQL][r7] |
| 8 | [`20261201074308_scheduling_window_booking_controls.sql`][f8] | [Full SQL][r8] |
| 9 | [`20261201075104_scheduling_meet_and_greet_default.sql`][f9] | [Full SQL][r9] |

```sh
git ls-remote origin refs/heads/codex/rva-r12-2 refs/heads/codex/rva-r12-5 refs/heads/codex/rva-r12-6 refs/heads/main refs/pull/160/head
python docs/engineering/scheduling-next13/s13-3-local-overlap/verify-migration-package.py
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

The unchanged byte comparison confirms that the full package carries forward as issued. The prior exact SHA-256 manifest applies without updates. [Prior manifest and comparison details][prior]

## Pinned SQL and the independent index gap

SF-2 recorded the discrepancy in this form. [SF-2 source][sf2]

> The attachment calls for replacing an index on `public.appointments (start_at, client_id) WHERE deleted_at IS NULL` with `CREATE UNIQUE INDEX CONCURRENTLY`. The two pinned migrations contain neither that statement nor a reference to `public.appointments`.

`git grep -ni -E 'create (unique )?index (concurrently )?.*appointments|on public\.appointments[[:space:]]*\(' "$rev" -- supabase/migrations supabase/rollbacks docs/engineering/scheduling-round12` returned no matches for the pinned heads and candidate. The available clause and index type above are the full fragment in the source record.

```text
c1c145e86c85a0009953d14ab35e5499dd7f8426 git grep exit=1
587eb30c69e5c8189d77ccf33a1cca61ba704f8e git grep exit=1
93be693f7890cf553fb70293ca43dcef34361ead git grep exit=1
```

**Named record gap.** The approved old index name, exact `DROP`, complete concurrent replacement SQL, filename/version, dependency position and paired rollback belong in the authoritative R12-2 or R12-5 sources. Those migration owners hold the clearing action to supply the exact pair or endorse a written reconciliation of this separate criterion with the shipped exclusion. The source does not settle whether the discrepancy began in the original record, a file, or the package. The candidate and pinned sources agree byte for byte on the SQL they contain. [S13-3 pinned SQL record][prior] · [SF-2 source][sf2]

The shipped same-host guard is `private.scheduling_host_reservations.scheduling_host_no_overlap`. The booking RPC maps the constraint's violation to `SLOT_TAKEN`, SQLSTATE `23P01`. The R12-5 calendar index is `scheduling_bookings_calendar_idx` on `public.scheduling_bookings (starts_at, id)`. [Reservation exclusion][exclusion] · [RPC mapping][rpc] · [Calendar index][calendar]

```sql
  constraint scheduling_host_no_overlap exclude using gist (
    host_user_id with =, occupied with &&, logical_booking with <>
  )
```

## LOCAL PostgreSQL controls for step 10

S13-3's independent transaction race proved wait-then-reject while the winning reservation was committed. The new S14-3 control exercises a different path on the same exact migrations. It certifies that cancellation releases the original reservation, a replacement can reserve the same slot, the replacement excludes a second active write, and an adjacent occupied range is admitted. The runner used the pinned platform fixture, nine exact candidate Git blob overlays and a pinned PostgreSQL image with no network and no published ports. The assertions use synthetic identities within a rolled-back transaction. [S13-3 two-session evidence][prior] · [Runner](s14-3-local/run-reservation-controls.sh) · [SQL assertions](s14-3-local/reservation-controls.sql)

```sh
bash docs/engineering/scheduling-next14/s14-3-local/run-reservation-controls.sh
```

```text
candidate=93be693f7890cf553fb70293ca43dcef34361ead candidate_forward_blob_overlays=9
network=none port_bindings={} image=pgvector/pgvector@sha256:feb68f4f15446397d8cac7f4fe48fe4586de83160d1fc48b46283312d1a33966
restore_file_count=46 restore_exit=0
psql:<stdin>:73: NOTICE:  PASS initial booking reserved the slot: 00000000-0000-4000-8000-000000001411
psql:<stdin>:73: NOTICE:  PASS cancellation released the reservation and admitted replacement: 00000000-0000-4000-8000-000000001412
psql:<stdin>:73: NOTICE:  PASS same-slot insert rejected: 23P01 conflicting key value violates exclusion constraint "scheduling_host_no_overlap"
psql:<stdin>:73: NOTICE:  PASS non-conflicting adjacent booking accepted: 00000000-0000-4000-8000-000000001414
psql:<stdin>:73: NOTICE:  PASS 1 active same-slot booking, 1 same-slot reservation, 0 rejected booking or reservation rows
summary: 5 pass / 0 fail / 0 skip
disposable_container_removed=true
```

Runner exit `0`. Step 10's hosted index-backed portion remains route-blocked with the Managed Cloud Environment admin as owner. If a published exact-head preview returns `SLOT_TAKEN` while its provider receipt remains open, record the application result separately and carry the index-backed portion as blocked. [Gate and step 10 dependency][gate]

## Provider receipt form

| Section | Required provider evidence |
| --- | --- |
| One receipt per confirmed-unapplied forward version | Exact preview project ref, version and filename, candidate digest, provider execution ID and UTC timestamp, verbatim result, commit outcome and ledger readback. If SQL Editor commits outside the migration ledger, capture the SQL result and authorized ledger repair receipt. |
| Installed catalog | `public.scheduling_bookings`, the reservation exclusion's name, definition and validity, the ruled 45-minute configuration and its active expiry job name/cadence/command. After its source is reconciled, capture the standalone concurrent `public.appointments` index replacement's approved table, uniqueness, predicate and catalog proof. |
| Preview controls | Original insert, same-slot rejection with SQLSTATE and constraint, non-conflicting insert, row counts after rejection and rollback. After the independent index source is resolved, record the same-key soft-delete and different-client controls. |

[prior]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/ef55cfdfae0e363782b6e2f74e8d2c6b938d1d29/docs/engineering/scheduling-next13/s13-3-preview-migration-receipt.md
[sf2]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/0628455e6cc522120757f9888dc8eeceba816cc6/docs/engineering/scheduling-followup/sf-2-preview-migrations.md
[gate]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/6a24cb23e48450ffc5272ba4f975b7767acf6989/docs/engineering/scheduling-next14/s14-2-gate.md
[deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa
[procedure]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/72ec7da0bb5fb8fa237a05ade67703c57b475869/docs/engineering/scheduling-next8/s8-3-preview-migration-receipt.md#standing-single-clearing-action
[queries]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-preview-migration-receipt.md#single-clearing-action-and-provider-receipt-form
[sql]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md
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
