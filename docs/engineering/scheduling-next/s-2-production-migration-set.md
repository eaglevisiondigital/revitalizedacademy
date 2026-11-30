# S-2 production migration set

This is the pinned two-file scheduling set for S-5's release package. Exact forward SQL and down SQL are quoted in [the migration and rollback SQL record](s-2-migration-sql.md). The existing integrated candidate, each respective Round 12 source branch, and the SF-2 copy contain identical bytes for each of the four blobs. The preview receipts remain open.

| Apply order | Forward file | Rollback file |
| --- | --- | --- |
| 1 | `supabase/migrations/20261130051859_round12_scheduling_rules.sql` | `supabase/rollbacks/20261130051859_round12_scheduling_rules.sql` |
| 2 | `supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql` | `supabase/rollbacks/20261130051918_round12_calendar_and_project_tasks.sql` |

The byte comparison across the pinned sources, the candidate and SF-2 reported:

```text
MATCH supabase/migrations/20261130051859_round12_scheduling_rules.sql blob=8bad8a03d363de9caf1652520d494539a4322419 SHA-256=6b9e36ed313e0cbf0c346ae19fbc7cdf4cf9195b4d2d3900c81c74599400a3d2 (59281 bytes)
MATCH supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql blob=7cb969ab9470bca570ac711c139bba6a5fed93e4 SHA-256=557a2fb85e73ae982c8dbee7b48a881e651948f92c316fb3d568d856eaa6c5d7 (12898 bytes)
MATCH supabase/rollbacks/20261130051859_round12_scheduling_rules.sql blob=16304eda98893c8a08cb072417bab5c449561c8d SHA-256=e239d244399ce203b3cacc62c3aa74f901dfaad9002a7d98d90f8882a7294fdc (8983 bytes)
MATCH supabase/rollbacks/20261130051918_round12_calendar_and_project_tasks.sql blob=a751074cea296c5ece07efc0748c6584e27b08f4 SHA-256=b0ac93898db019a98ac31ef53d129f9b629a019d7006fd8e66600cd8532e5997 (1342 bytes)
```

Both forwards declare a transaction. The required concurrent appointments index is an open source gap. If an authoritative index change is supplied, reconcile its migration and rollback with the release set before publishing. The index migration cannot run inside a transaction block. Execute its reviewed `CREATE UNIQUE INDEX CONCURRENTLY` as a standalone autocommit statement.

If rollback is authorized, restore the prior compatible frontend and review records created after rollout and the verified restore point. Run the calendar and project tasks rollback first. It removes the Round 12 task RPCs and revokes new direct grants while retaining task rows and appointment status notes. Run the scheduling rules rollback second. It archives scheduling data in `private.scheduling_rollback_archive` and restores the prior availability and reminder behavior. Verify the retained data and the previous surfaces after rollback. [Original Round 12 recovery instructions](https://github.com/eaglevisiondigital/revitalizedacademy/blob/afed8496a80338aa81476397c75654c30f923e5a/docs/engineering/scheduling-round12/release-package.md)

Production target `voalfpxiyznnqfcqcymd` is named for David's future approved release. S-2 made no connections to the production project.
