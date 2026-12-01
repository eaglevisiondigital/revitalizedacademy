# S16-3 preview migration receipt

**MODE L: NOT PRODUCTION READY.** The preview apply, migration ledger, installed catalog, and hosted database controls are diagnosed-and-owned. The prepared forward set and rollbacks remain available in the standing package. [S15-3 starting receipt][prior] · [S16-2 gate evidence][gate]

| Item | Required surface | Observed surface |
| --- | --- | --- |
| Provider applies, commit receipts, preview ledger and catalog, index-backed hosted controls | HOSTED PREVIEW on `ferlxtisjxdvkjkgkqiy` | HOSTED PREVIEW direct route probe. Zero applies, zero provider receipts, zero preview ledger or catalog reads, and zero hosted fixture runs. |
| Forward set, dependency order, pinned source, rollback pairing | LOCAL Git objects at verified GitHub revisions | LOCAL byte verification carried forward from Next15 and checked at the same candidate. |
| Index-backed same-slot rejection and its controls | LOCAL database for the Mode L rehearsal, HOSTED PREVIEW for acceptance | LOCAL disposable PostgreSQL restored with all nine exact candidate forward blobs. Hosted acceptance stays route-blocked. |
| Production SQL preparation | LOCAL Git objects | LOCAL standing package carried forward, prepared and unapplied. |

## Gate and route owner

The Next15 closing recorded zero preview applies and provider receipts. It carried the historical SF-2 catalog scope exactly as returned, `"configured_project_ref":null`, `"appointments":null` and `"appointment_indexes":[]`. No preview project binding was established by that response. [S15-3 starting receipt][prior] · [SF-2 source][sf2]

S16-2 queried Netlify for PR #160 at `93be693f7890cf553fb70293ca43dcef34361ead`. The following provider fields establish that the preview stood unpublished. The conditional build marker check was unrun. [S16-2 gate evidence][gate] · [Netlify deploy][deploy]

```text
id: 6b0e7d6e8dbb5c8f46eb8ffa
state: error
published_at: null
error_message: Failed during stage 'building site': Build script returned non-zero exit code: 2
```

S16-2's direct preview database probe exited `56`. The CONNECT response came from the transport before an origin response. [S16-2 gate evidence][gate]

```sh
curl -sS -o /dev/null -w 'HTTP %{http_code} CONNECT %{http_connect}\n' --connect-timeout 10 --max-time 15 https://ferlxtisjxdvkjkgkqiy.supabase.co
```

```text
curl: (56) CONNECT tunnel failed, response 403
HTTP 000 CONNECT 403
```

The **Managed Cloud Environment admin** owns one clearing action: restore and publish the approved direct HTTPS route to `ferlxtisjxdvkjkgkqiy.supabase.co` and verify an origin response. The authorized preview Supabase administrator then verifies the exact preview binding, reads the preview ledger and catalog, and applies confirmed-unapplied, approved versions in dependency order. [Standing catalog queries and receipt procedure][queries]

| Receipt | Required provider evidence |
| --- | --- |
| Every applied forward | Exact preview project ref, forward version and filename, SQL SHA-256, provider execution ID and UTC timestamp, verbatim execution result, committed outcome and ledger readback. If the SQL editor is authorized outside the ledger, include the provider migration-history repair receipt. |
| Installed objects | Shipped reservation exclusion definition, underlying index validity, the independent appointments index after its source reconciliation, the 45-minute configuration, and active expiry job name, cadence and command. |
| Isolated preview controls | Original reservation, same-slot rejection with SQLSTATE and constraint, non-conflicting acceptance, no duplicate row or reservation, and cleanup. For the approved independent index, run its soft-delete and different-client controls. |

## Prepared forward and rollback set

The two originally absent preview versions were `20261130051859_round12_scheduling_rules.sql` from R12-2 `c1c145e86c85a0009953d14ab35e5499dd7f8426` and `20261130051918_round12_calendar_and_project_tasks.sql` from R12-5 `587eb30c69e5c8189d77ccf33a1cca61ba704f8e`. The second depends on the first. Each link below points to the complete verbatim body in the pinned standing SQL package. The nine forward files run in the listed order and the paired rollbacks in reverse order. The production set remains packaged and unapplied. [Standing full SQL package][package] · [SF-2 migration identities][sf2]

| Order | Forward SQL | Paired rollback SQL |
| --- | --- | --- |
| 1 | [`20261130051859_round12_scheduling_rules.sql`][f1] | [Full rollback][r1] |
| 2 | [`20261130051918_round12_calendar_and_project_tasks.sql`][f2] | [Full rollback][r2] |
| 3 | [`20261130202000_d10_booking_policy.sql`][f3] | [Full rollback][r3] |
| 4 | [`20261130211614_d10_team_scheduling_hosts.sql`][f4] | [Full rollback][r4] |
| 5 | [`20261130224709_d10_advocate_team_hosts.sql`][f5] | [Full rollback][r5] |
| 6 | [`20261201001949_d10_request_outcome_links.sql`][f6] | [Full rollback][r6] |
| 7 | [`20261201073914_d10a_booking_request_timeout.sql`][f7] | [Full rollback][r7] |
| 8 | [`20261201074308_scheduling_window_booking_controls.sql`][f8] | [Full rollback][r8] |
| 9 | [`20261201075104_scheduling_meet_and_greet_default.sql`][f9] | [Full rollback][r9] |

The following comparison exited `0`. This is a re-observation of the standing byte match at the unchanged candidate, including final newlines. [Comparison script][compare] · [Next15 byte evidence][prior]

```sh
git show ef55cfdfae0e363782b6e2f74e8d2c6b938d1d29:docs/engineering/scheduling-next13/s13-3-local-overlap/verify-migration-package.py | python -
```

```text
Candidate/main SQL diff: 9 forward additions, 9 paired rollback additions
Standing Next12 package: 18/18 SQL bodies match candidate Git blobs, including final newlines
Pinned R12-2 and R12-5 forward and rollback blobs: 4/4 exact bytes
Candidate package bodies containing public.appointments: 0/18
```

## Independent appointments index DDL

SF-2 recorded the pinned-SQL discrepancy in these words. [SF-2 source][sf2]

> The attachment calls for replacing an index on `public.appointments (start_at, client_id) WHERE deleted_at IS NULL` with `CREATE UNIQUE INDEX CONCURRENTLY`. The two pinned migrations contain neither that statement nor a reference to `public.appointments`.

**Named record gap.** The R12-2 and R12-5 migration owners hold the approved old index name, exact drop statement, complete concurrent replacement SQL, forward migration version and dependency position, and paired rollback or the approved written reconciliation with the shipped scheduling reservation constraint. The record belongs on the R12-2 or R12-5 migration line and in the preview receipt. The predicate and index type in the quotation are the available source fragment. The byte match above applies to the nine prepared pairs. [S15-3 source-gap closing][prior]

The shipped reservation guard is on `private.scheduling_host_reservations`. The booking RPC maps this constraint violation to `SLOT_TAKEN` with SQLSTATE `23P01`. [Shipped reservation guard][exclusion] · [Booking RPC mapping][rpc]

```sql
  constraint scheduling_host_no_overlap exclude using gist (
    host_user_id with =, occupied with &&, logical_booking with <>
  )
```

## Local database rehearsal for step 10

The fresh case verifies the constraint across a linked journey appointment and coaching session. These records represent one logical booking. An independent scheduling booking at the same time is refused. A scheduling booking whose preparation period starts at the existing appointment's end is accepted, and the refused write leaves no state. Next15's independent-host control remains in its prior receipt. [Fixture SQL](s16-3-local/reservation-cross-source.sql) · [Next15 control][prior]

The run reused the pinned Next15 restore runner, changed its disposable container prefix and fixture path, and ran it from a temporary file. Its platform fixture was restored with nine exact candidate forward overlays. The container had networking disabled and no published ports. The fixture ran in a rolled-back transaction and the run removed the disposable instance.

```sh
set -euo pipefail
runner=$(mktemp /tmp/rva-sn16-3-runner.XXXXXX)
trap 'rm -f -- "$runner"' EXIT
git show 7cbb07646a4823ca7d9807bc9764272b75752a60:docs/engineering/scheduling-next15/s15-3-local/run-reservation-host-scope.sh |
  sed -e 's/rva-sn15-3-/rva-sn16-3-/' \
    -e 's@scheduling-next15/s15-3-local/reservation-host-scope.sql@scheduling-next16/s16-3-local/reservation-cross-source.sql@' > "$runner"
bash "$runner" </dev/null
```

The initial shell pipeline used the Bash program's input for the Docker client during restoration and produced no test summary. Running the program from a file preserved its command stream. The first complete execution then reported `ERROR:  insert or update on table "contact_journeys" violates foreign key constraint "contact_journeys_journey_key_fkey"` with `Key (journey_key)=(s16_migration_rehearsal) is not present in table "journey_definitions".` The fixture now inserts its matching synthetic journey definition before creating the contact journey.

The corrected LOCAL run exited `0`.

```text
candidate=93be693f7890cf553fb70293ca43dcef34361ead fixture=afed8496a80338aa81476397c75654c30f923e5a candidate_forward_blob_overlays=9
network=none port_bindings={} image=pgvector/pgvector@sha256:feb68f4f15446397d8cac7f4fe48fe4586de83160d1fc48b46283312d1a33966
restore_file_count=46 restore_exit=0
psql:<stdin>:105: NOTICE:  PASS valid GiST-backed exclusion: EXCLUDE USING gist (host_user_id WITH =, occupied WITH &&, logical_booking WITH <>)
psql:<stdin>:105: NOTICE:  PASS linked journey appointment and coaching session coalesce as one logical booking: 00000000-0000-4000-8000-000000001611
psql:<stdin>:105: NOTICE:  PASS same-slot scheduling booking rejected: 23P01 conflicting key value violates exclusion constraint "scheduling_host_no_overlap"
psql:<stdin>:105: NOTICE:  PASS adjacent scheduling booking accepted after its prep buffer: 00000000-0000-4000-8000-000000001614
psql:<stdin>:105: NOTICE:  PASS occupied slot has one logical booking and zero rejected booking or reservation rows
summary: 5 pass / 0 fail / 0 skip
disposable_container_removed=true
```

The index-backed part of hosted step 10 remains route-blocked with the Managed Cloud Environment admin. If the exact preview publishes before this provider receipt closes, the application-level fallback may record its returned `SLOT_TAKEN` and duplicate readback. The index-backed acceptance requires the project-bound provider and catalog receipt above. [S16-2 gate evidence][gate]

[prior]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7cbb07646a4823ca7d9807bc9764272b75752a60/docs/engineering/scheduling-next15/s15-3-preview-migration-receipt.md
[gate]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/6667c6ea516cb7df0d7855b636ec05a8f25682c2/docs/engineering/scheduling-next16/s16-2-gate.md
[deploy]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e7d6e8dbb5c8f46eb8ffa
[sf2]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/0628455e6cc522120757f9888dc8eeceba816cc6/docs/engineering/scheduling-followup/sf-2-preview-migrations.md
[queries]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-preview-migration-receipt.md#single-clearing-action-and-provider-receipt-form
[package]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md
[compare]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/ef55cfdfae0e363782b6e2f74e8d2c6b938d1d29/docs/engineering/scheduling-next13/s13-3-local-overlap/verify-migration-package.py
[exclusion]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/c1c145e86c85a0009953d14ab35e5499dd7f8426/supabase/migrations/20261130051859_round12_scheduling_rules.sql#L130-L140
[rpc]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/93be693f7890cf553fb70293ca43dcef34361ead/supabase/migrations/20261201074308_scheduling_window_booking_controls.sql#L453-L458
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
