# SF-2 preview migration receipts and production migration set

## Pinned migration sources

The verified Round 12 branch heads are `c1c145e86c85a0009953d14ab35e5499dd7f8426` for R12-2 and `587eb30c69e5c8189d77ccf33a1cca61ba704f8e` for R12-5. Their two forward files and two down files match the files in integrated candidate `afed8496a80338aa81476397c75654c30f923e5a` byte for byte. The [full forward SQL quoted from the respective Git blobs](sf-2-migration-sql.md) accompanies this record. The [production migration set](sf-2-production-migration-set.md) pins all four files and their order.

The attachment calls for replacing an index on `public.appointments (start_at, client_id) WHERE deleted_at IS NULL` with `CREATE UNIQUE INDEX CONCURRENTLY`. The two pinned migrations contain neither that statement nor a reference to `public.appointments`. The pinned rules migration protects host time through a GiST exclusion constraint:

```sql
  constraint scheduling_host_no_overlap exclude using gist (
    host_user_id with =, occupied with &&, logical_booking with <>
  )
```

The constraint belongs to `private.scheduling_host_reservations`. The booking RPC maps its violation to `SLOT_TAKEN` with SQLSTATE `23P01`. The calendar and project tasks migration depends on `public.scheduling_bookings` from the rules migration.

## Managed preview route and receipt state

All provider calls below were addressed to the sole approved preview ref `ferlxtisjxdvkjkgkqiy`. The Supabase connector returned this from `get_project`:

```json
{"error":{"name":"NotFoundException","message":"Project not found"}}
```

The same connector returned this from `list_branches`:

```json
{"error":{"name":"ProtocolError","message":"MCP error -32600: You do not have permission to perform this action"}}
```

The project listing returned 12 entries and no entry for the exact preview ref. The connector's URL lookup returned:

```json
{"url":"https://ferlxtisjxdvkjkgkqiy.supabase.co"}
```

A credential-free HTTPS probe to that host's `/auth/v1/health` returned exit code 56:

```text
curl: (56) CONNECT tunnel failed, response 403
HTTP 000
```

The separately scoped read-only Supabase catalog and migration calls returned application schema and ledger data addressed to the supplied ref. The catalog reported no configured project ref, and the management calls above failed to establish a write route to that ref. Neither migration was submitted in SF-2. The provider responses above are from target preflight; there is no apply response or receipt from this round for either migration. The [R12-6 acceptance record](../scheduling-round12/acceptance-record.md) records that its earlier attempts ended when the execution runtime reset before returning a provider receipt.

**Diagnosed and owned.** The connected Supabase management route could not establish access to the approved preview ref. The ReVitalized Academy Supabase project administrator owns confirming the exact preview branch or project and enabling or identifying a provider-supported migration writer for that ref. With the source gap reconciled, the migration operator must capture each provider response and read back the migration ledger and catalog. No migration history was modified.

## Read-only ledger and catalog output

`list_migrations` returned 213 entries and no matching Round 12 version or name. Its final entry was:

```json
{"version":"20261128142526","name":"rva_preview_compensation_structure_drafts"}
```

The SQL result below is the exact returned row. It was obtained by matching both pinned filenames' versions and names in `supabase_migrations.schema_migrations`, and by querying `pg_indexes` for `public.appointments`.

```json
[{"configured_project_ref":null,"appointments":null,"journey_appointments":"journey_appointments","scheduling_bookings":null,"scheduling_purposes":null,"scheduling_host_reservations":null,"project_tasks":null,"scheduling_config":null,"project_task_access":null,"history_rows":213,"latest_history_version":"20261128142526","queried_history_versions":[],"appointment_indexes":[]}]
```

| Required preview proof | State |
| --- | --- |
| `20261130051859_round12_scheduling_rules.sql` provider receipt and applied ledger read-back | Open. No apply this round. Read-only response returned no matching ledger row. |
| `20261130051918_round12_calendar_and_project_tasks.sql` provider receipt and applied ledger read-back | Open. No apply this round. Read-only response returned no matching ledger row. |
| Exact index name, columns, and `WHERE deleted_at IS NULL` predicate | Open. Catalog response `"appointments":null,"appointment_indexes":[]`. |
| Active conflict rejected by that index | Not run. Target relation and index were absent from the returned catalog. |
| Previously soft-deleted conflicting row allows insert | Not run. Target relation and index were absent from the returned catalog. |
| Different client at same start time allows insert | Not run. Target relation and index were absent from the returned catalog. |

**Named record gap.** The requested index's source should exist in the pinned R12-2 or R12-5 migration branches and in the approved preview schema. Neither source contains it, and the preview-addressed catalog returned no matching relation or index. R12-2 and R12-5 own reconciling the authoritative migration and acceptance target from the Round 12 source. If a separate approved concurrent index migration exists, they must supply its exact file, rollback and provider-supported nontransactional route. If the release uses the pinned host-reservation constraint, they must confirm the matching preview proof before a release verdict can treat the index item as closed.

## Local regression evidence

On integrated candidate `afed8496a80338aa81476397c75654c30f923e5a`, `npm run test:backend` restored the baseline and forward files into disposable loopback PostgreSQL 17.10. It returned exit code 0. The scheduling regression verifies the host-reservation mechanism locally. The preview receipts, index and all three preview insert cases remain open.

```text
Restored live baseline + forward migrations into an empty local database.
✔ two simultaneous attempts on one last slot yield exactly one booking, with zero duplicate consequences (197.751418ms)
ℹ tests 266
ℹ pass 266
ℹ fail 0
```

The SF-3 live sequence remains gated on both managed preview receipts.
