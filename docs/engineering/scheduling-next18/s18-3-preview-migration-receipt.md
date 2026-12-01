# S18-3 preview migration receipt

**MODE A: Netlify preview reachable.** The preview Supabase route blocked the migration apply, provider receipt, and hosted database controls. The local booking constraint proof passed on the exact candidate's migration set.

| Item | Required surface declared before execution | Observed surface |
| --- | --- | --- |
| Project binding, preview migration ledger, applies, installed catalog and fixture controls | HOSTED PREVIEW, project `ferlxtisjxdvkjkgkqiy` only | HOSTED PREVIEW transport denied the connection. Zero applies, provider receipts, ledger reads, catalog reads, and hosted insert controls. |
| Source package and pinned SQL reconciliation | LOCAL Git objects from GitHub | LOCAL exact candidate and pinned source check. |
| Booking conflict and non-conflict controls | HOSTED PREVIEW for the release receipt and LOCAL isolated PostgreSQL for the code and schema remainder | LOCAL booking insert, index and reservation controls. The hosted receipt remains open. |
| Production migration package and rollback pairing | LOCAL source package | LOCAL verified byte-for-byte. Packaged and unapplied. |

## Preview receipt and owner

S17-3 carried zero preview applies, provider receipts, preview ledger or catalog reads, and hosted database fixture runs. The historical SF-2 preflight showed `"configured_project_ref":null`, `"appointments":null` and `"appointment_indexes":[]`. The target identity still requires provider-side verification. [S17-3 receipt][previous] · [SF-2 receipt][sf2]

S18-2's first direct probe of the mandatory preview database route targeted `https://ferlxtisjxdvkjkgkqiy.supabase.co/rest/v1/`. The captured output was:

~~~text
https://ferlxtisjxdvkjkgkqiy.supabase.co/rest/v1/
HTTP/1.1 403 Forbidden
content-length: 16
content-type: text/plain
date: Tue, 01 Dec 2026 14:50:34 GMT
server: envoy
connection: close

curl: (56) CONNECT tunnel failed, response 403
connect=403 HTTP=000
curl exit 56
~~~

**Diagnosed-and-owned.** The Cloud route denied the direct connection before an origin response. The **Managed Cloud Environment admin** owns the clearing action to restore and publish the approved direct HTTPS route to `ferlxtisjxdvkjkgkqiy.supabase.co` and verify an origin response. After restoration, the **preview Supabase administrator** establishes the project binding, checks the preview ledger and installed catalog, and applies only the approved versions confirmed absent in the order below. [S18-2 gate record][gate] · [Standing receipt form and catalog queries][queries]

| Receipt | Required preview provider evidence |
| --- | --- |
| Applied migration | Project ref, exact filename and migration version, SQL SHA-256, provider execution ID and UTC timestamp, verbatim result, transaction outcome, and matching ledger readback. |
| Installed catalog | Valid GiST exclusion for `private.scheduling_host_reservations`, exact independent appointment index evidence after DDL reconciliation, configured 45-minute timeout, and active expiry job name, cadence and command. |
| Hosted fixture control | Original fixture reservation, same-host conflict outcome and rejection constraint, non-conflicting insert, duplicate booking and reservation counts, and cleanup. After DDL reconciliation, record the independent index's soft-delete and different-client controls. |

For step 10, the provider-backed part remains **DIAGNOSED-AND-OWNED**. If the approved hosted application later returns `SLOT_TAKEN` and a no-duplicate readback, record those application results and retain the index-backed gap until the provider receipt closes. [Standing local and hosted receipt distinction][previous]

## Prepared SQL and production rollback package

The SF-2 record identified two missing versions at that close. R12-2 at `c1c145e86c85a0009953d14ab35e5499dd7f8426` holds `20261130051859_round12_scheduling_rules.sql`. R12-5 at `587eb30c69e5c8189d77ccf33a1cca61ba704f8e` holds `20261130051918_round12_calendar_and_project_tasks.sql`, which depends on the first version's `public.scheduling_bookings`. [SF-2 receipt][sf2]

The standing immutable Next12 package quotes each full SQL body, including its paired rollback. The table links to the verbatim bodies in apply order. Rollbacks follow the reverse order. The production set is **packaged and unapplied**. [Standing SQL package][package]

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

### Exact candidate source comparison

The command below exited `0` on candidate `a51a4f00c229375c6ad8835dae93aa49a1dcdc56` and live main `bb35770b986bfd8a01601103818adabda407f8ca`. The 18 verified bodies carry forward byte for byte. The verifier output repeating S17's package comparison is a re-observation. [Prior comparison, same inputs][previous]

~~~sh
set -o pipefail
git show ef55cfdfae0e363782b6e2f74e8d2c6b938d1d29:docs/engineering/scheduling-next13/s13-3-local-overlap/verify-migration-package.py |
  sed -e 's/93be693f7890cf553fb70293ca43dcef34361ead/a51a4f00c229375c6ad8835dae93aa49a1dcdc56/' \
      -e 's/1c685b61afc511e24e4e410a9ade2608c8790c0c/bb35770b986bfd8a01601103818adabda407f8ca/' |
  python -
~~~

~~~text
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
~~~

### Independent appointments index and pinned SQL discrepancy

SF-2 recorded this requested DDL shape and the pinned-file mismatch. [SF-2 receipt][sf2]

> The attachment calls for replacing an index on `public.appointments (start_at, client_id) WHERE deleted_at IS NULL` with `CREATE UNIQUE INDEX CONCURRENTLY`. The two pinned migrations contain neither that statement nor a reference to `public.appointments`.

**Named record gap.** The **R12-2 and R12-5 migration owners** hold the old index identity and drop SQL, exact index name and concurrent replacement SQL, migration version and dependencies, and the paired rollback or approved reconciliation with the shipped reservation exclusion. The approved record belongs on the R12-2 or R12-5 migration line and in the preview receipt. The complete index DDL was absent from the pinned sources and all 18 package bodies. The available SQL fragments are quoted above. [S17-3 index gap][previous] · [SF-2 record][sf2]

The candidate ships this exclusion on `private.scheduling_host_reservations`. The booking RPC maps that constraint violation to `SLOT_TAKEN` and SQLSTATE `23P01`. [Shipped exclusion][exclusion] · [Booking RPC][rpc]

~~~sql
  constraint scheduling_host_no_overlap exclude using gist (
    host_user_id with =, occupied with &&, logical_booking with <>
  )
~~~

~~~sql
  if constraint_name = 'scheduling_host_no_overlap' then
    raise exception 'SLOT_TAKEN' using errcode = '23P01';
~~~

## LOCAL database proof for step 10

The isolated test restored the pinned test platform and all nine exact candidate forward blobs in disposable PostgreSQL with networking disabled and zero published ports. It supplemented the carried S17 concurrency proof with a different host at the identical instant, a same-host boundary booking, and a full post-conflict row control. [S17 concurrency receipt][previous] · [Local runner](s18-3-local/run-reservation-controls.sh) · [Fixture and assertions](s18-3-local/reservation-controls.sql)

~~~sh
bash docs/engineering/scheduling-next18/s18-3-local/run-reservation-controls.sh \
  a51a4f00c229375c6ad8835dae93aa49a1dcdc56 bb35770b986bfd8a01601103818adabda407f8ca </dev/null
~~~

~~~text
candidate=a51a4f00c229375c6ad8835dae93aa49a1dcdc56 main=bb35770b986bfd8a01601103818adabda407f8ca fixture=afed8496a80338aa81476397c75654c30f923e5a candidate_forward_blob_overlays=9
network=none port_bindings={} image=pgvector/pgvector@sha256:feb68f4f15446397d8cac7f4fe48fe4586de83160d1fc48b46283312d1a33966
restore_file_count=46 restore_exit=0
psql:<stdin>:102: NOTICE:  PASS validated GiST exclusion EXCLUDE USING gist (host_user_id WITH =, occupied WITH &&, logical_booking WITH <>)
psql:<stdin>:102: NOTICE:  PASS same-host same-slot insert rejected by scheduling_host_no_overlap with SQLSTATE 23P01
psql:<stdin>:102: NOTICE:  PASS different host at the exact instant was accepted (00000000-0000-4000-8000-000000001813)
psql:<stdin>:102: NOTICE:  PASS same host at the occupied range boundary was accepted (00000000-0000-4000-8000-000000001814)
psql:<stdin>:102: NOTICE:  PASS pending|same-host slot reservations|rejected bookings|rejected reservations|other host reservations|adjacent reservations = 1|1|0|0|1|1
summary: 5 pass / 0 fail / 0 skip
disposable_container_removed=true
~~~

The test transaction rolled back when the checks ended and the runner removed the disposable container. These results prove the shipped reservation constraint on the local candidate set. The hosted index-backed portion of step 10 and the separately chartered appointment index remain open on the named evidence above.

[previous]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/f33ac99072a12052e648c4dacb686cce00d5f2d0/docs/engineering/scheduling-next17/s17-3-preview-migration-receipt.md
[gate]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/9ed3cac9f1bc394f6226bfed47719a61746582fe/docs/engineering/scheduling-next18/s18-2-gate.md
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
