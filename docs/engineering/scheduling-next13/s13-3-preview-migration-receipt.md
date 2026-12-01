# S13-3 preview migration receipt

**MODE L: NOT PRODUCTION READY.** The nine verified SQL pairs are prepared. The preview apply and provider receipts are diagnosed-and-owned. The separate approved `public.appointments` index remains a named record gap.

| Item | Required evidence surface | Observed surface |
| --- | --- | --- |
| Forward SQL, pinned originals and rollback package | LOCAL Git blobs from GitHub-verified revisions | LOCAL. Nine forward files and nine paired rollbacks match the standing package. |
| Preview applies, provider receipts, ledger, installed index and hosted database controls | HOSTED PREVIEW, project `ferlxtisjxdvkjkgkqiy` | HOSTED PREVIEW transport gate evidence. |
| Same-slot exclusion and the rejection and non-conflicting controls | LOCAL PostgreSQL from the pinned fixture and exact candidate migrations | LOCAL disposable PostgreSQL. Five pass, zero fail, zero skip. |
| Production release SQL and paired rollbacks | LOCAL package and Git blob verification | LOCAL. Prepared and unapplied. |

## Opening state and preview route

S12-3 recorded zero hosted applies, provider receipts, ledger and catalog reads, and fixture runs. The historical SF-2 catalog row returned `"configured_project_ref":null`, `"appointments":null`, `"appointment_indexes":[]` and `"queried_history_versions":[]`, with 213 history rows through `20261128142526`. The receipt was unbound to the preview project. S12-3's exact-candidate local test used a pending request followed by same-slot, prep-window, and non-conflicting controls. [S12-3 starting receipt][prior] · [SF-2 catalog and source gap][sf2]

S13-2 read the live Netlify record for PR #160 at `93be693f7890cf553fb70293ca43dcef34361ead`. [Netlify deploy][deploy] · [S13-2 gate][gate]

```text
deploy_id: 6b0e7d6e8dbb5c8f46eb8ffa
review_id: 160
commit_ref: 93be693f7890cf553fb70293ca43dcef34361ead
state: error
published_at: null
error_message: Failed during stage 'building site': Build script returned non-zero exit code: 2
```

S13-2's direct preview probe exited `56`. [S13-2 gate][gate]

```sh
curl -sS --max-time 20 -o /dev/null -w '%{http_code}\n' https://ferlxtisjxdvkjkgkqiy.supabase.co
```

```text
curl: (56) CONNECT tunnel failed, response 403
000
```

**Diagnosed-and-owned.** Managed Cloud Environment administration owns restoring the approved direct HTTPS route to `ferlxtisjxdvkjkgkqiy.supabase.co`, publishing the managed configuration and verifying an origin response on that route. This round records zero preview applies, provider receipts, hosted ledger or catalog reads, and hosted database controls.

After route restoration, the authorized preview Supabase administrator confirms the project binding, reconciles its ledger and installed objects, applies only confirmed-unapplied versions one at a time in dependency order, and returns the provider receipts and controls below. Resolve the separately recorded index source before its phase. [Standing preview receipt procedure][preview-procedure] · [Prior ledger and catalog queries][prior-queries]

## Prepared forward set and pinned SQL

The historical pair is `20261130051859_round12_scheduling_rules.sql` from R12-2 and `20261130051918_round12_calendar_and_project_tasks.sql` from R12-5. The seven subsequent candidate dependencies follow in version order. Each filename below links to the verbatim forward SQL and its paired rollback in the standing immutable package. The package carries forward without changes at the same candidate SHA, and all nine production forwards and paired rollbacks remain unapplied. [Complete SQL and rollback order][sql]

| Apply order | Forward SQL | Paired rollback |
| --- | --- | --- |
| 1 | [`20261130051859_round12_scheduling_rules.sql`][f1] | [SQL][r1] |
| 2 | [`20261130051918_round12_calendar_and_project_tasks.sql`][f2] | [SQL][r2] |
| 3 | [`20261130202000_d10_booking_policy.sql`][f3] | [SQL][r3] |
| 4 | [`20261130211614_d10_team_scheduling_hosts.sql`][f4] | [SQL][r4] |
| 5 | [`20261130224709_d10_advocate_team_hosts.sql`][f5] | [SQL][r5] |
| 6 | [`20261201001949_d10_request_outcome_links.sql`][f6] | [SQL][r6] |
| 7 | [`20261201073914_d10a_booking_request_timeout.sql`][f7] | [SQL][r7] |
| 8 | [`20261201074308_scheduling_window_booking_controls.sql`][f8] | [SQL][r8] |
| 9 | [`20261201075104_scheduling_meet_and_greet_default.sql`][f9] | [SQL][r9] |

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
supabase/migrations/20261130051859_round12_scheduling_rules.sql bytes=59281 sha256=6b9e36ed313e0cbf0c346ae19fbc7cdf4cf9195b4d2d3900c81c74599400a3d2
supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql bytes=12898 sha256=557a2fb85e73ae982c8dbee7b48a881e651948f92c316fb3d568d856eaa6c5d7
supabase/migrations/20261130202000_d10_booking_policy.sql bytes=43802 sha256=57e76c67ce173f852c33f1c8892ddeb8f46d46eede96e19690bd630330ce0e1e
supabase/migrations/20261130211614_d10_team_scheduling_hosts.sql bytes=3523 sha256=9dfc3653b1c81fe9783a7e8b71827c60f8eb0f193400efd92c7d163e5c591787
supabase/migrations/20261130224709_d10_advocate_team_hosts.sql bytes=7760 sha256=adacb846916903f54e8bedb9b57656f461e90b69b797b0e0bbf62e29ab655406
supabase/migrations/20261201001949_d10_request_outcome_links.sql bytes=1592 sha256=538a7c92166a68bc6cbab51bd49f1461db14b9ef22e97e58ac28886db0ef5ce6
supabase/migrations/20261201073914_d10a_booking_request_timeout.sql bytes=711 sha256=464e7750fbab15aff106add84e04f478fe5f0e94adb3781ab9de79a03ec74847
supabase/migrations/20261201074308_scheduling_window_booking_controls.sql bytes=35985 sha256=5553ace9e5f2257fc33357ea9cdf6bf5fc48310051629cb8bbf9bce1e67d77cc
supabase/migrations/20261201075104_scheduling_meet_and_greet_default.sql bytes=1826 sha256=c617d449d6339a467efccf5f8b72816f4e0f029ce040204fc80ddea30c9b14c4
supabase/rollbacks/20261130051859_round12_scheduling_rules.sql bytes=8983 sha256=e239d244399ce203b3cacc62c3aa74f901dfaad9002a7d98d90f8882a7294fdc
supabase/rollbacks/20261130051918_round12_calendar_and_project_tasks.sql bytes=1342 sha256=b0ac93898db019a98ac31ef53d129f9b629a019d7006fd8e66600cd8532e5997
supabase/rollbacks/20261130202000_d10_booking_policy.sql bytes=23665 sha256=a1ad92f805e7dded0389e5ae22c647f5e2665fb9f51f058ced51db4e64cac6c1
supabase/rollbacks/20261130211614_d10_team_scheduling_hosts.sql bytes=2827 sha256=64b20fb426b107d5933b74f559809bc1e848366ca2102ae20060a3c4ab34a33b
supabase/rollbacks/20261130224709_d10_advocate_team_hosts.sql bytes=5776 sha256=21abbb82151ffebe93f68107692169a6fa811b293a68d530d274ed7f2a07dd56
supabase/rollbacks/20261201001949_d10_request_outcome_links.sql bytes=1294 sha256=8ba1cf9dc45aa4491ae3be0e3798caffcf31552e563d7b81a78cc36b6abf39e2
supabase/rollbacks/20261201073914_d10a_booking_request_timeout.sql bytes=476 sha256=65fbec98766122ab0c642f04a21c2a9e7c6c6175710f9b21a82aa94fb7348b9a
supabase/rollbacks/20261201074308_scheduling_window_booking_controls.sql bytes=21837 sha256=e261a98f77711ca97d1af424061a1261898fcf06695d2acd5abd22c517f52296
supabase/rollbacks/20261201075104_scheduling_meet_and_greet_default.sql bytes=720 sha256=51c5adb888dfd3e346216433d616059007e34ca91d2fcfce25824cdf67c93b74
```

R12-2's shipped exclusion is on `private.scheduling_host_reservations`. The booking RPC maps its conflict to `SLOT_TAKEN`, SQLSTATE `23P01`. R12-5's shipped calendar index is on `public.scheduling_bookings`. [R12-2 exclusion SQL][exclusion] · [Booking RPC][rpc] · [R12-5 calendar index SQL][calendar]

```sql
  constraint scheduling_host_no_overlap exclude using gist (
    host_user_id with =, occupied with &&, logical_booking with <>
  )
```

```sql
  if constraint_name = 'scheduling_host_no_overlap' then
    raise exception 'SLOT_TAKEN' using errcode = '23P01';
```

```sql
create index if not exists scheduling_bookings_calendar_idx on public.scheduling_bookings (starts_at, id);
```

SF-2's independent criterion is stated in its original record as follows. [SF-2][sf2]

> The attachment calls for replacing an index on `public.appointments (start_at, client_id) WHERE deleted_at IS NULL` with `CREATE UNIQUE INDEX CONCURRENTLY`. The two pinned migrations contain neither that statement nor a reference to `public.appointments`.

A `git grep -ni -E 'create (unique )?index (concurrently )?.*appointments|on public\.appointments \('` in the migrations, rollbacks and Round 12 scheduling docs at both pinned branches and the candidate returned exit `1` and no matches for each of the three revisions. This leaves the original named record gap alongside the exact package match. [S12-3 source discrepancy][prior-gap]

> **Named record gap:** the approved old index name, exact `DROP`, complete concurrent replacement SQL, migration filename or version, and paired rollback are absent from the inspected branches and packages. The R12-2 and R12-5 migration owners hold the source and must supply it or reconcile the separate index criterion with the shipped exclusion constraint. The evidence leaves open whether the underlying discrepancy originated in the record, in a file, or in packaging. The historical SF-2 catalog response `"configured_project_ref":null` and `"appointments":null,"appointment_indexes":[]` had no verified preview binding.

The approved replacement and rollback belong in an authoritative R12-2 or R12-5 migration and rollback pair, or in a written reconciliation endorsed by those owners in the scheduling line. The stated criterion is the complete SQL fragment available in the record. The executable replacement remains absent.

## Local database proof

The new test varies the prior sequential control. Two independent transactions submit a scheduled booking for the same host and slot and the second waits on the first transaction's reservation before rejection. A separate same-host boundary booking directly follows the first reservation's occupied range. A third session reads the final row counts. The fixture uses synthetic identities at reserved `example.invalid` addresses and lives in a disposable container that was removed after the run.

The runner restored the pinned CI platform and baseline `afed8496a80338aa81476397c75654c30f923e5a` plus the version-ordered migrations, including all nine candidate overlays read from Git blobs and compared to the checkout with `cmp`. It used the pinned CI image and the internal PostgreSQL socket with Docker networking disabled. [Runner](s13-3-local-overlap/run-local-overlap.sh) · [Two-transaction assertions](s13-3-local-overlap/assert-local-overlap.py) · [Candidate backend fixture assembly][fixture] · [CI image][ci]

```sh
bash docs/engineering/scheduling-next13/s13-3-local-overlap/run-local-overlap.sh
```

Runner exit `0`. The losing PostgreSQL client exited `3`. The local catalog line ends in `<NULL>` for the independent `public.appointments` table. The result count is **5 pass / 0 fail / 0 skip**.

```text
candidate_forward_blob_overlays=9
network=none port_bindings={} image=pgvector/pgvector@sha256:feb68f4f15446397d8cac7f4fe48fe4586de83160d1fc48b46283312d1a33966
restore_file_count=46
restore_exit=0
17.10 (Debian 17.10-1.pgdg12+1)|scheduling_bookings|<NULL>
scheduling_host_no_overlap|EXCLUDE USING gist (host_user_id WITH =, occupied WITH &&, logical_booking WITH <>)|gist|t|t
PASS first transaction inserted booking 00000000-0000-4000-8000-000000001311; commit withheld
PASS second transaction waited for first: Lock|transactionid|winner_blocks_loser=true
winning transaction committed
ERROR:  23P01: conflicting key value violates exclusion constraint "scheduling_host_no_overlap"
DETAIL:  Key (host_user_id, occupied, logical_booking)=(00000000-0000-4000-8000-000000001301, ["2030-01-03 14:30:00+00","2030-01-03 15:30:00+00"), scheduling:00000000-0000-4000-8000-000000001312) conflicts with existing key (host_user_id, occupied, logical_booking)=(00000000-0000-4000-8000-000000001301, ["2030-01-03 14:30:00+00","2030-01-03 15:30:00+00"), scheduling:00000000-0000-4000-8000-000000001311).
CONTEXT:  SQL statement "insert into private.scheduling_host_reservations(source,source_id,logical_booking,host_user_id,occupied)
    values (tg_table_name,existing_id,logical_id,host_id,tstzrange(occupied_start,occupied_end,'[)'))
    on conflict (source,source_id) do update
      set logical_booking=excluded.logical_booking,host_user_id=excluded.host_user_id,occupied=excluded.occupied"
PL/pgSQL function private.scheduling_sync_reservation() line 40 at SQL statement
SCHEMA NAME:  private
TABLE NAME:  scheduling_host_reservations
CONSTRAINT NAME:  scheduling_host_no_overlap
LOCATION:  check_exclusion_or_unique_constraint, execIndexing.c:879
PASS competing same-slot insert rejected; psql_exit=3
PASS same-host non-conflicting boundary accepted: 00000000-0000-4000-8000-000000001313
competing_slot_bookings|competing_slot_reservations|rejected_id_bookings|rejected_id_reservations|boundary_bookings|boundary_reservations
1|1|0|0|1|1
PASS rejected insert left neither a duplicate booking nor a reservation
summary: 5 pass / 0 fail / 0 skip
disposable_container_removed=rva-next13-s13-3-overlap
```

The preview database control remains route-blocked. S13-2 step 10 requires this receipt for index-backed evidence. If the exact-head preview becomes published while the preview database receipt stays diagnosed-and-owned, quote any application `SLOT_TAKEN` response separately and carry the index-backed portion as blocked with its owner until the database receipt closes.

## Provider receipt form

| Section | Required provider read-back |
| --- | --- |
| Applied version, repeated for each confirmed-unapplied SQL file | Exact preview project ref, version and filename, candidate SHA-256, provider execution ID and UTC timestamp, verbatim provider result, commit confirmation and migration ledger result. If SQL Editor commits without a ledger row, retain the committed SQL result and the provider history repair result. |
| Installed schema | `public.appointments` and its approved index once source is reconciled, `public.scheduling_bookings`, the reservation exclusion's validity and catalog definition, applicable uniqueness and predicate, the installed D10-A 45-minute setting, and the active expiry job name, cadence and command. Run an approved concurrent replacement in standalone autocommit and retain the catalog read-back. |
| Preview database controls | Record original insert, same-slot rejection with SQLSTATE and constraint name, non-conflicting insert, and row counts after rejection and rollback. For the separate approved index, include the same-key soft-delete and different-client controls from the standing receipt. |

The standing SQL payload, dependency order and reverse rollback sequence ride the S13-6 release package. Production SQL in this handoff remains prepared and unapplied. [Standing exact SQL and rollback package][sql]

[gate]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/codex/rva-sn13-2/docs/engineering/scheduling-next13/s13-2-gate.md
[deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa
[prior]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-preview-migration-receipt.md
[prior-gap]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-preview-migration-receipt.md#forward-set-and-pinned-source-reconciliation
[prior-queries]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-preview-migration-receipt.md#single-clearing-action-and-provider-receipt-form
[sf2]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/0628455e6cc522120757f9888dc8eeceba816cc6/docs/engineering/scheduling-followup/sf-2-preview-migrations.md
[preview-procedure]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/72ec7da0bb5fb8fa237a05ade67703c57b475869/docs/engineering/scheduling-next8/s8-3-preview-migration-receipt.md#standing-single-clearing-action
[sql]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md
[exclusion]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/c1c145e86c85a0009953d14ab35e5499dd7f8426/supabase/migrations/20261130051859_round12_scheduling_rules.sql#L130-L140
[rpc]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/93be693f7890cf553fb70293ca43dcef34361ead/supabase/migrations/20261201074308_scheduling_window_booking_controls.sql#L453-L458
[calendar]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/587eb30c69e5c8189d77ccf33a1cca61ba704f8e/supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql#L5-L6
[fixture]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/93be693f7890cf553fb70293ca43dcef34361ead/scripts/backend/run-scheduling-regression.sh
[ci]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/93be693f7890cf553fb70293ca43dcef34361ead/.github/workflows/backend-regression.yml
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
