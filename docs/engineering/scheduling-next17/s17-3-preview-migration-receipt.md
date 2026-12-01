# S17-3 preview migration receipt

**MODE L: NOT PRODUCTION READY.** Preview applies, ledger and catalog verification, and hosted database controls remain diagnosed-and-owned. The ordered nine migration pairs and the local index-backed rehearsal are ready for the release package. [Next16 migration receipt][prior] · [S17-2 direct route evidence][gate]

| Item | Required surface before execution | Observed surface |
| --- | --- | --- |
| Approved preview binding, applies, receipts, ledger, installed catalog and test fixture controls | HOSTED PREVIEW on `ferlxtisjxdvkjkgkqiy` | HOSTED PREVIEW transport probe. Zero applies, zero provider receipts, zero ledger or catalog reads, and zero hosted database fixture runs. |
| Ordered forward SQL, pinned sources and production rollback pairing | LOCAL Git objects at GitHub revisions | LOCAL pinned source and package comparison on the candidate. |
| Same-slot rejection and non-conflict and no-duplicate controls | LOCAL disposable database for this Mode L rehearsal and HOSTED PREVIEW for step 10 approval | LOCAL PostgreSQL concurrency, constraint and row checks. Hosted index-backed step 10 remains route-blocked. |
| Production migration preparation | LOCAL source package | LOCAL verified standing package, unapplied. |

## Starting and current preview receipts

Next16's receipt stated “Zero applies, zero provider receipts, zero preview ledger or catalog reads, and zero hosted fixture runs.” The historical follow-up response reported `"configured_project_ref":null`, `"appointments":null` and `"appointment_indexes":[]`. That response did not establish an exact preview binding. [S17-1 opening evidence][establishment] · [Next16 starting receipt][prior] · [SF-2 scope and SQL][sf2]

S17-2 ran this direct route probe before hosted work. [S17-2 gate record][gate]

```sh
curl --silent --show-error --max-time 15 --dump-header - --write-out '\nconnect=%{http_connect} HTTP=%{http_code}\n' 'https://ferlxtisjxdvkjkgkqiy.supabase.co/rest/v1/'
```

Curl exited `56` and returned the following output.

```text
HTTP/1.1 403 Forbidden
content-length: 16
content-type: text/plain
date: Tue, 01 Dec 2026 13:49:10 GMT
server: envoy
connection: close

curl: (56) CONNECT tunnel failed, response 403

connect=403 HTTP=000
```

**Diagnosed-and-owned.** The enforced Cloud route policy did not permit a connection to the designated Supabase preview host. The **Managed Cloud Environment admin** owns the single clearing action to restore and publish the approved direct HTTPS route to `ferlxtisjxdvkjkgkqiy.supabase.co` and verify an origin response. The authorized preview Supabase administrator then verifies the project binding, migration ledger and catalog before applying only confirmed-unapplied, approved versions in the order below. No succeeding provider apply or hosted database control was attempted. [Direct route evidence][gate] · [Standing catalog queries and receipt form][queries]

| Receipt | Evidence to capture at the approved preview provider surface |
| --- | --- |
| Each forward migration applied | Project ref, exact migration version and filename, SQL SHA-256, execution ID and UTC timestamp, verbatim provider execution result, committed outcome and migration ledger readback. Include the provider migration-history repair receipt if an authorized migration is applied outside the ledger. |
| Installed objects | Exact shipped reservation exclusion and its valid GiST index, plus the independent appointments index once its source is reconciled. Record the 45-minute setting and active preview expiry job name, cadence, and command. |
| Controlled preview fixture | Original reservation, same-slot SQLSTATE and named rejection constraint, non-conflicting insertion, duplicate booking and reservation counts, and cleanup. Run the separate soft-delete and different-client index controls after the independent DDL is reconciled. |

## Prepared SQL and production rollback package

The original two versions absent from the historical preview record were `20261130051859_round12_scheduling_rules.sql` on R12-2 at `c1c145e86c85a0009953d14ab35e5499dd7f8426` and `20261130051918_round12_calendar_and_project_tasks.sql` on R12-5 at `587eb30c69e5c8189d77ccf33a1cca61ba704f8e`. The second migration depends on the first migration's `public.scheduling_bookings`. The table points directly to each complete, verbatim SQL body in the standing immutable package. The listed order is the apply order. Paired rollbacks run in reverse dependency order. The production set remains **packaged and unapplied**. [Original source identification][sf2] · [Full SQL package][package]

| Apply order | Full forward SQL | Full paired rollback |
| --- | --- | --- |
| 1 | [20261130051859_round12_scheduling_rules.sql][f1] | [Rollback][r1] |
| 2 | [20261130051918_round12_calendar_and_project_tasks.sql][f2] | [Rollback][r2] |
| 3 | [20261130202000_d10_booking_policy.sql][f3] | [Rollback][r3] |
| 4 | [20261130211614_d10_team_scheduling_hosts.sql][f4] | [Rollback][r4] |
| 5 | [20261130224709_d10_advocate_team_hosts.sql][f5] | [Rollback][r5] |
| 6 | [20261201001949_d10_request_outcome_links.sql][f6] | [Rollback][r6] |
| 7 | [20261201073914_d10a_booking_request_timeout.sql][f7] | [Rollback][r7] |
| 8 | [20261201074308_scheduling_window_booking_controls.sql][f8] | [Rollback][r8] |
| 9 | [20261201075104_scheduling_meet_and_greet_default.sql][f9] | [Rollback][r9] |

### Source comparison

The LOCAL comparison used the established byte-verification script with amended candidate `a51a4f00c229375c6ad8835dae93aa49a1dcdc56` and live main. It exited `0`. The package carries forward without SQL changes.

```sh
set -o pipefail
git show ef55cfdfae0e363782b6e2f74e8d2c6b938d1d29:docs/engineering/scheduling-next13/s13-3-local-overlap/verify-migration-package.py |
  sed -e 's/93be693f7890cf553fb70293ca43dcef34361ead/a51a4f00c229375c6ad8835dae93aa49a1dcdc56/' \
      -e 's/1c685b61afc511e24e4e410a9ade2608c8790c0c/bb35770b986bfd8a01601103818adabda407f8ca/' |
  python -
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

## Pinned SQL discrepancy and independent appointments index

SF-2 recorded the discrepancy this way. [SF-2 receipt][sf2]

> The attachment calls for replacing an index on `public.appointments (start_at, client_id) WHERE deleted_at IS NULL` with `CREATE UNIQUE INDEX CONCURRENTLY`. The two pinned migrations contain neither that statement nor a reference to `public.appointments`.

**Named record gap.** The R12-2 and R12-5 migration owners hold the approved old index identity and drop SQL, exact concurrent replacement SQL, migration version and dependencies, and paired rollback or an approved written reconciliation with the shipped reservation exclusion. The record belongs on the R12-2 or R12-5 migration line and in the preview receipt. The available criterion is quoted above. The 18 verified bodies carry the shipped scheduling guard and contain zero references to the separately chartered relation. [Next16 source gap][prior]

The shipped guard belongs on `private.scheduling_host_reservations`. The booking RPC maps its violation to `SLOT_TAKEN` with SQLSTATE `23P01`. [Shipped exclusion][exclusion] · [Booking RPC][rpc]

```sql
  constraint scheduling_host_no_overlap exclude using gist (
    host_user_id with =, occupied with &&, logical_booking with <>
  )
```

```sql
  if constraint_name = 'scheduling_host_no_overlap' then
    raise exception 'SLOT_TAKEN' using errcode = '23P01';
```

## LOCAL database proof for step 10

The runner applies the pinned test-platform baseline and all nine candidate forward blobs in a disposable PostgreSQL server with networking disabled and no published port. It uses a pending request and an independent instant booking in separate sessions. The lock observation establishes that the instant booking actually reached the overlapping insert before the first transaction committed. The new rehearsal supplements Next16's sequential cross-source result and Next13's concurrent scheduled-to-scheduled case. [Local runner](s17-3-local/run-reservation-concurrency.sh) · [Local fixture SQL](s17-3-local/reservation-concurrency.sql) · [Next16 cross-source controls][prior]

```sh
bash docs/engineering/scheduling-next17/s17-3-local/run-reservation-concurrency.sh \
  6e185a3c215ca2a8b8c21e662fe76e2a1efb3c85 bb35770b986bfd8a01601103818adabda407f8ca </dev/null
```

The full rehearsal exited `0`. The attempted conflicting insert exited `1` with `23P01`.

```text
candidate=6e185a3c215ca2a8b8c21e662fe76e2a1efb3c85 main=bb35770b986bfd8a01601103818adabda407f8ca fixture=afed8496a80338aa81476397c75654c30f923e5a candidate_forward_blob_overlays=9
network=none port_bindings={} image=pgvector/pgvector@sha256:feb68f4f15446397d8cac7f4fe48fe4586de83160d1fc48b46283312d1a33966
restore_file_count=46 restore_exit=0
PASS valid GiST exclusion: EXCLUDE USING gist (host_user_id WITH =, occupied WITH &&, logical_booking WITH <>)
PASS same-slot instant booking awaited the uncommitted pending request
ERROR:  23P01: conflicting key value violates exclusion constraint "scheduling_host_no_overlap"
PASS same-slot instant booking rejected after request committed; psql exit=1
PASS non-conflicting booking accepted: 00000000-0000-4000-8000-000000001713
PASS pending bookings|same-slot reservations|rejected bookings|rejected reservations|adjacent reservations=1|1|0|0|1
summary: 5 pass / 0 fail / 0 skip
disposable_container_removed=true
```

The rehearsal executed at local refreshed head `6e185a3c215ca2a8b8c21e662fe76e2a1efb3c85`. Its exact migration inputs also cover amended head `a51a4f00c229375c6ad8835dae93aa49a1dcdc56`. The head-to-head diff showed a frontend regression-test change and identical migrations and rollbacks. The fixture revision was pinned independently of both candidate heads.

```sh
git diff --name-status 6e185a3c215ca2a8b8c21e662fe76e2a1efb3c85 a51a4f00c229375c6ad8835dae93aa49a1dcdc56
git diff --exit-code 6e185a3c215ca2a8b8c21e662fe76e2a1efb3c85 a51a4f00c229375c6ad8835dae93aa49a1dcdc56 -- supabase/migrations supabase/rollbacks &&
  printf 'migration_and_rollback_diff_exit=0\n'
```

```text
M	tests/post-logout-module-guards.cjs
migration_and_rollback_diff_exit=0
```

For hosted step 10, the index-backed portion stays diagnosed-and-owned pending the exact provider, catalog and fixture receipts. If the ordinary application later supplies a hosted `SLOT_TAKEN` with a duplicate readback, record that application response and retain the index-backed gap until the provider evidence closes. [S17-2 gate record][gate] · [Standing receipt and catalog checks][queries]

[establishment]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/772e352b8a6b2f4e383d48f6cfaa9adbe30d80eb/docs/engineering/scheduling-next17/s17-1-establishment.md#migration-receipt-pinned-sql-and-index
[prior]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/06e0688677d568e68a275414980d3681f2ba3daf/docs/engineering/scheduling-next16/s16-3-preview-migration-receipt.md
[gate]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/e05d0d9445b9db06b95501593e0aa96d1d38640a/docs/engineering/scheduling-next17/s17-2-gate.md
[sf2]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/0628455e6cc522120757f9888dc8eeceba816cc6/docs/engineering/scheduling-followup/sf-2-preview-migrations.md
[queries]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-preview-migration-receipt.md#single-clearing-action-and-provider-receipt-form
[package]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/7c453ad845e21e6d75074579ae67104240e9c339/docs/engineering/scheduling-next12/s12-3-production-migration-set.md
[exclusion]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/c1c145e86c85a0009953d14ab35e5499dd7f8426/supabase/migrations/20261130051859_round12_scheduling_rules.sql#L130-L140
[rpc]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/a51a4f00c229375c6ad8835dae93aa49a1dcdc56/supabase/migrations/20261201074308_scheduling_window_booking_controls.sql#L453-L458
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
