# S10-3 preview migration receipt

**MODE A · Diagnosed-and-owned.** Both corrected Netlify probes reached their origins. The enforced route to preview Supabase rejected CONNECT. The preview Supabase administrator owns the provider migration receipts, current ledger and index read-back, and fixture controls after Managed Cloud Environment administration restores the approved preview Supabase route. The R12-2 and R12-5 migration owners hold the separate approved concurrent-index source gap. Step 10 has no index-backed preview evidence. [S10-2 gate record with full readback and probes][gate] · [Ordered migration SQL and rollbacks][sql]

## Required surfaces

| Item | Required surface | Source of this round’s result |
| --- | --- | --- |
| Migration source and the pinned-SQL comparison | LOCAL Git blobs at GitHub-verified revisions | LOCAL, including the original R12 heads, PR #160, and S9-3's package |
| Provider applies, ledger, index catalog and double-booking controls | HOSTED PREVIEW, Supabase project `ferlxtisjxdvkjkgkqiy` | HOSTED PREVIEW transport gate evidence from S10-2. The connection ended before an application request |
| Ordered migration set and paired rollbacks | LOCAL Git blobs and generated package | LOCAL. Production application is reserved for the separately authorized switch-over |

## Starting state from S9-3

GitHub returned the following refs. The last provider-bound ledger count in the preceding rounds remains historical. [S9-3 receipt][s9] · [R12 acceptance record][r12]

~~~text
c1c145e86c85a0009953d14ab35e5499dd7f8426	refs/heads/codex/rva-r12-2
587eb30c69e5c8189d77ccf33a1cca61ba704f8e	refs/heads/codex/rva-r12-5
981a9d1d949eeb486edaee492b12b852213b3716	refs/heads/codex/rva-sn9-3
629210135fc51db2b51797ad941467c0ddf90326	refs/pull/160/head
~~~

S9-3 closed with this record. [S9-3 receipt][s9]

> **Diagnosed-and-owned.** The holder of working Supabase access to `ferlxtisjxdvkjkgkqiy` owns the pending provider receipts, current ledger and index read-back, and three preview fixture results. The current connector identity cannot discover the project. The R12-2 and R12-5 migration owners hold the separate approved concurrent appointments index source gap. The index-backed part of S9-2 step 10 remains unproven. [Byte-verified migration SQL and rollbacks](https://github.com/eaglevisiondigital/revitalizedacademy/blob/981a9d1d949eeb486edaee492b12b852213b3716/docs/engineering/scheduling-next9/s9-3-production-migration-set.md)

S9-3 recorded the previous connector responses verbatim. The source R12 read-back recorded 213 ledger rows ending at `20261128142526` at 01:49 CST on November 30. [S9-3 provider route][s9-provider] · [R12 acceptance record][r12]

~~~json
{"error":{"name":"NotFoundException","message":"Project not found"}}
{"error":{"name":"ProtocolError","message":"MCP error -32600: You do not have permission to perform this action"}}
~~~

## Current network diagnosis and preview closure

**GATE OPEN.** The two corrected Netlify hosts are on the enforced allowlist and returned origin status lines. The independent database probe below shows the preview database route still closed. The opening R26-1 diagnostic and full effective allowlist are quoted in the verified S10-2 record. [Verified gate][gate]

~~~json
"allowed_hosts": [
  "6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app",
  "6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app"
]
~~~

S10-2 used the normal HTTPS route for each probe, with `curl -sS -I --connect-timeout 8 --max-time 15` and `--write-out 'http=%{http_code} connect=%{http_connect} redirect=%{redirect_url} exit=%{exitcode}\n'`. The corrected hosts returned these fresh lines at 01:36:39 CST December 1. [Command and response headers][gate]

~~~text
6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app
http=200 connect=200 redirect= exit=0
HTTP/1.1 200 OK
HTTP/2 200
x-nf-request-id: 01M8R8HHDGAW5NQRSHH7MN4HWB

6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app
http=500 connect=200 redirect= exit=0
HTTP/1.1 200 OK
HTTP/2 500
x-nf-request-id: 01M8R8HJ29446M5MFBNA78ES4K
~~~

The preview Supabase host `ferlxtisjxdvkjkgkqiy.supabase.co` is absent from the effective allowlist. The same probe at 01:36:40 CST returned exactly these lines. The deny is at the managed Cloud CONNECT layer. The historical connector errors remain prior scope evidence. [Verified gate][gate]

~~~text
curl: (56) CONNECT tunnel failed, response 403
http=000 connect=403 redirect= exit=56
HTTP/1.1 403 Forbidden
~~~

| Preview evidence item | Result |
| --- | --- |
| Provider receipt for each forward migration in the [ordered package][sql] | Blocked by preview database CONNECT 403. No provider apply or receipt this round |
| Current migration ledger and index definition, uniqueness and validity | Blocked by the same route. No provider read-back this round |
| Same client and start with an earlier active row | Blocked. Expected duplicate rejection on the named index remains an acceptance criterion |
| Non-conflicting insert with another client at the same start | Blocked. Expected one accepted control row |
| Non-conflicting insert with the same key after a soft-deleted predecessor | Blocked. Expected one accepted control row |
| Count after the rejected duplicate | Blocked. Expected one active row on the original client and start before fixture rollback |
| S10-2 proof step 10 | Index-backed portion remains blocked. Any separately observed hosted `SLOT_TAKEN` belongs to S10-2's application evidence |

The only route observation is the S10-2 gate probe. No provider apply, catalog query, fixture write, or fallback route was attempted. Preview migration receipts acquired 0, failed applies 0, applies executed 0. Database fixture results 0 executed. The D10-A configuration, window-controls and untouched Meet and Greet seed migrations each require separate preview receipts.

Closing candidate incorporation was verified separately from the opening refs. The command `git ls-remote --exit-code origin refs/heads/main refs/heads/codex/rva-r12-6 refs/pull/160/head` returned the following. All nine forward-and-rollback pairs in the release package match the closing GitHub-verified candidate, including the three S10-5 additions. [Closing candidate](https://github.com/eaglevisiondigital/revitalizedacademy/commit/93be693f7890cf553fb70293ca43dcef34361ead) · [Local byte comparison][sql]

~~~text
93be693f7890cf553fb70293ca43dcef34361ead	refs/heads/codex/rva-r12-6
1c685b61afc511e24e4e410a9ade2608c8790c0c	refs/heads/main
93be693f7890cf553fb70293ca43dcef34361ead	refs/pull/160/head
~~~

## Pinned-SQL discrepancy

The two Round 12 files are `20261130051859_round12_scheduling_rules.sql` from `codex/rva-r12-2`, followed by `20261130051918_round12_calendar_and_project_tasks.sql` from `codex/rva-r12-5`. They are quoted in full in the ordered package, followed by candidate dependencies. The exact SQL shipped by R12-2 defines this exclusion constraint on `private.scheduling_host_reservations`. [Full SQL and rollbacks][sql] · [Pinned rule][rules]

~~~sql
  constraint scheduling_host_no_overlap exclude using gist (
    host_user_id with =, occupied with &&, logical_booking with <>
  )
~~~

That file maps a conflict on the constraint to this outcome. [Pinned error mapping][outcome]

~~~sql
  if constraint_name = 'scheduling_host_no_overlap' then
    raise exception 'SLOT_TAKEN' using errcode = '23P01';
~~~

R12-5 defines this calendar index on the scheduling table. [Pinned calendar SQL][calendar]

~~~sql
alter table public.scheduling_bookings add column if not exists status_note text;
create index if not exists scheduling_bookings_calendar_idx on public.scheduling_bookings (starts_at, id);
~~~

The separate charter supplies the SQL criterion `CREATE UNIQUE INDEX CONCURRENTLY` on `public.appointments (start_at, client_id) WHERE deleted_at IS NULL`. S9-3's exact closing records the missing executable source and its owner. [S9-3 pinned source discrepancy][pinned]

> **Named record gap:** the approved old index name, exact `DROP`, complete concurrent replacement SQL, migration filename or version, and paired rollback are absent from the inspected branches and packages. The R12-2 and R12-5 migration owners hold the source and must supply it or reconcile the separate index criterion with the shipped exclusion constraint. The evidence leaves open whether the underlying discrepancy originated in the record, in a file, or in packaging. The historical SF-2 catalog response `"configured_project_ref":null` and `"appointments":null,"appointment_indexes":[]` had no verified preview binding.

The approved sequence also remains a named record gap. The expected record is an approved R12-2 or R12-5 migration and paired rollback, or a written reconciliation signed off by those migration owners. The following LOCAL output was carried by S9-3 and remains separate from any provider ledger. This round adds a byte check over the full SQL and rollback bodies quoted in the [current package][sql]. [S9-3 package and comparison][prior-sql]

~~~text
Scheduling refs: 56; distinct migration and rollback SQL blobs: 63; statement/column-pair matches: 0
8/8 exact matches, including trailing newlines
R12 original blobs and full S8-3 SQL fences: 4/4 exact byte matches, including final newlines
S8-3 packaged byte counts and SHA-256 digests: 12/12 matches
S8-3 opening candidate blobs: 10/10 exact byte matches, including final newlines
~~~

## Single clearing action

The holder of administrator access to preview Supabase project `ferlxtisjxdvkjkgkqiy` runs and returns the preview receipt package once Managed Cloud Environment administration has restored the approved route and the R12-2/R12-5 owners have supplied or reconciled the index source before its phase. The [standing one-pass receipt sequence][action] gives the exact project selection, preflight, provider commit response, repair and catalog procedure. First reconcile each ordered version with the preview ledger and installed objects, then apply confirmed-unapplied files in the [ordered package][sql] one at a time and capture each committed provider response and ledger row. Include the configured D10 timeout and expiry job in the read-back. Execute any approved `CREATE UNIQUE INDEX CONCURRENTLY` in standalone autocommit and return the catalog definition, uniqueness and validity. Collect all four fixture assertions above within a rolled-back fixture transaction using a savepoint for the expected rejection. [Standing action][action] · [Supabase migration history repair](https://supabase.com/docs/reference/cli/supabase-migration-repair)

The preview preflight extends the historical ledger check to include each carried D10 dependency and the S10-5 migration versions. After confirmed application, read the actual policy value and expiry schedule. These are prepared preview queries for the authorized administrator.

~~~sql
select version, name
from supabase_migrations.schema_migrations
where version in (
  '20261130051859', '20261130051918', '20261130202000', '20261130211614',
  '20261130224709', '20261201001949', '20261201073914', '20261201074308',
  '20261201075104'
)
order by version;

select request_auto_decline_minutes
from private.scheduling_booking_policy
where singleton;

select to_regclass('cron.job') as cron_job_catalog;

select jobname, schedule, active, command
from cron.job
where jobname = 'rva-d10-expire-booking-requests';
~~~

The preview administrator should run the policy and job queries after their objects are present. The 45-minute value and expiry job provide configuration read-back. S10-2 owns the independent hosted timing and booker-return evidence.

The production set and its paired rollback SQL are packaged for S10-6 and remain unapplied by S10-3. [Ordered SQL][sql]

[gate]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/3749c8ee33ee297a5f273d051a21929f8112a2c5/docs/engineering/scheduling-next10/s10-2-hosted-gate.md
[s9]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/981a9d1d949eeb486edaee492b12b852213b3716/docs/engineering/scheduling-next9/s9-3-preview-migration-receipt.md
[s9-provider]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/981a9d1d949eeb486edaee492b12b852213b3716/docs/engineering/scheduling-next9/s9-3-preview-migration-receipt.md#provider-route-and-current-evidence
[r12]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/afed8496a80338aa81476397c75654c30f923e5a/docs/engineering/scheduling-round12/acceptance-record.md
[sql]: s10-3-production-migration-set.md
[rules]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/c1c145e86c85a0009953d14ab35e5499dd7f8426/supabase/migrations/20261130051859_round12_scheduling_rules.sql#L125-L140
[outcome]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/c1c145e86c85a0009953d14ab35e5499dd7f8426/supabase/migrations/20261130051859_round12_scheduling_rules.sql#L723-L728
[calendar]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/587eb30c69e5c8189d77ccf33a1cca61ba704f8e/supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql#L5-L6
[pinned]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/981a9d1d949eeb486edaee492b12b852213b3716/docs/engineering/scheduling-next9/s9-3-preview-migration-receipt.md#pinned-sources-and-the-concurrent-index-gap
[prior-sql]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/981a9d1d949eeb486edaee492b12b852213b3716/docs/engineering/scheduling-next9/s9-3-production-migration-set.md#round-9-byte-comparison
[action]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/72ec7da0bb5fb8fa237a05ade67703c57b475869/docs/engineering/scheduling-next8/s8-3-preview-migration-receipt.md#standing-single-clearing-action
