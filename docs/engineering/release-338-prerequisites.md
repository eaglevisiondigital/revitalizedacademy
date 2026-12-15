# Release 338 database prerequisites

## Read-only production check

At 01:53 UTC on 2026-12-15 a GET of [runtime-config.js](https://revitalizedacademy.com/runtime-config.js) returned HTTP 200. The config identified `projectRef` as `voalfpxiyznnqfcqcymd` and its Supabase URL as `https://voalfpxiyznnqfcqcymd.supabase.co`. The Supabase project URL matched. The following catalog read ran only against that project.

```sql
begin read only;
select current_setting('transaction_read_only') as read_only, current_timestamp as observed_at,
       to_regprocedure('public.hhl_staff_registrants(jsonb)')::text as hhl_staff_registrants,
       to_regprocedure('private.client_roadmap_issued_results(uuid,uuid,uuid)')::text as client_roadmap_issued_results,
       exists(select 1 from supabase_migrations.schema_migrations
              where version = '20261213193721') as dec13_applied;
rollback;
```

| Read only | Observed at (UTC) | Registrants | Issued results | Dec 13 applied |
|---|---|---|---|---|
| on | 2026-12-15 01:54:17.51382 | NULL | NULL | true |

Additional read-only catalog checks confirmed the private HHL helper, Roadmap version store and freeze trigger function were also absent. The existing staff access predicate, registrant source tables, authenticated schema usage and four referenced UUID primary keys were present.

## History and order

The [atomic forward migration](../../supabase/migrations/20261215015537_restore_hhl_registrants_and_roadmap_results.sql) creates the missing dependencies. Conflicting definitions abort it. The private Roadmap version store starts empty and has no writer API or backfill. The original predicates, grants and released-only projection remain intact.

| History | Source lines | Migration lines | SHA-256 of both blocks |
|---|---:|---:|---|
| [21097c6 · HHL registrants](https://github.com/eaglevisiondigital/revitalizedacademy/blob/21097c68f8315ee41037db0c05d6392aeb12ee1f/supabase/environment-migrations/hhl-preview/20261204014249_hhl_staff_registrants.sql#L1-L153) | 1–153 | 9–161 | `2a532f3ec6dd637999235e18f44b1ddd47367f8446374fad9c06122e100dd505` |
| [e580e61 · issued results](https://github.com/eaglevisiondigital/revitalizedacademy/blob/e580e61008e7136038d87b147645aaf4be7d0a10/supabase/migrations/20261208212313_client_vitality_roadmap_issued_snapshot.sql#L3-L87) | 3–87 | 167–251 | `fa9cac681220b92253942e8401deaa11afddbd988775c9eded0b55e5e2508bc1` |

In a future authorized release, verify the target and ledger again. The prerequisite comes before the separate environment scripts `20261214173518_hhl_guest_sessions.sql` and `20261214173540_member_profile_starting_score.sql`. Do not replay the historical source files or `20261213193721`.

## Isolated checks

Disposable PostgreSQL 17.12 showed both requested signatures, the private registrants helper and version store absent before the migration and present after. The [backend test](../../tests/backend/release-prerequisites.test.cjs) checked function grants, empty search paths, security modes and version table isolation. The service tests also exercised the two #338 callers against synthetic data with PGlite 0.6.3. They cover staff contact scope, negative offsets, denied reads, issued score selection, cross-contact and workflow separation, and immutable releases.

To repeat the two service checks from the repository root, make `@electric-sql/pglite@0.6.3` available on `NODE_PATH` and run the following commands. Neither script takes a remote connection.

```sh
node tests/health-hope-review-db.cjs
node tests/member-profile-score-db.cjs
```
