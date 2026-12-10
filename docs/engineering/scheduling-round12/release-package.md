# ReVitalized Academy Round 12 scheduling release package

The GitHub draft candidate is the source for the production artifact and migration review. This package covers the app, the scheduling and project-task migrations, rollback, the preview acceptance sequence and per-case evidence.

## Candidate and inputs

| Identifier | Required record |
| --- | --- |
| `CANDIDATE_SHA` | Integrated Round 12 draft branch head, verified on GitHub |
| `RVA_REPO_PATH` | Local repository path containing the verified candidate and current main refs |
| `CURRENT_MAIN_SHA` | Live production branch head immediately before release reconciliation |
| `RELEASE_SHA` | Reconciled release head containing current main and the complete verified scheduling change |
| `PORT_WORKTREE`, `PORT_PATCH` | New disposable worktree and patch file for the offline production port |
| `PRIOR_DEPLOY_ID` | Previous working production frontend deploy ID |
| `PRODUCTION_PROJECT_REF` | `voalfpxiyznnqfcqcymd`, for the future approved release only |
| `PREVIEW_PROJECT_REF` | `ferlxtisjxdvkjkgkqiy`, fixture tests only |
| `BACKUP_ID` | Recent production restore point with verified recovery instructions |
| `MIGRATION_FILES` | Ordered forward files and SHA-256 digests from `RELEASE_SHA` |
| `PREVIEW_RECEIPT` | Evidence for that exact release head from all [hosted steps](hosted-acceptance.md) |

The round starts from [draft PR #89](https://github.com/eaglevisiondigital/revitalizedacademy/pull/89), head `61c74e40c5eada1af0c095514f9d47a091c6267a`. The observed main head was `79debed92925b920f9052d9c522a796bbf929223`. These heads diverged by 49 main-only and 417 H9-only commits at common ancestor `df8aba33cd8bac16e54aded92a4c99439f74f1d5`. The H9 branch is not a production integration baseline by itself. Review and reconcile the actual release diff with current main, then repeat the tests and hosted proof on that exact result.

## Ordered production release

1. Resolve all evidence blockers in the [acceptance record](acceptance-record.md). Verify the integrated candidate against GitHub and its preview deploy receipt, including source SHA and exact migration hashes. Recheck current main before creating the scoped release port.
2. On the current production source head, run the offline, scoped reconciliation and inspect the resulting patch. The port helper must report the verified main head expected by the package. If main has moved, reconcile and verify against its new full head before release.

   ```sh
   python3 scripts/release/round12-production-port.py \
     --repo "$RVA_REPO_PATH" --candidate "$CANDIDATE_SHA" \
     --target "$PORT_WORKTREE" --output "$PORT_PATCH" \
     --rollback supabase/rollbacks/20261130051918_round12_calendar_and_project_tasks.sql \
     --rollback supabase/rollbacks/20261130051859_round12_scheduling_rules.sql
   ```

   From the scoped release worktree, verify the production mapping by offline build, rerun the scheduling and existing production lifecycle test gates, rehearse the two down files in their listed reverse order on disposable PostgreSQL, and record the exact reconciled `RELEASE_SHA`. The integrated preview build and reconciled release artifact both require test evidence. The future release uses reviewed production mapping and compares its scheduling behavior to the hosted isolated fixture sequence.

3. Before any production writes, confirm a restore point `BACKUP_ID`, `PRIOR_DEPLOY_ID`, the current scheduling and task schema and migration ledger, extension availability, and pre-existing overlap inventory. Verify that production host bindings and roles identify the intended active staff accounts. Do not seed preview identities, calendar windows, task records, notification configuration or client data into production.
4. Compare installed migration history to the exact reviewed scheduling files. Apply the verified forward SQL in the order below, recording migration IDs, checksums, application time and the outcome after each. Halt on an error before publishing the frontend.
5. Confirm migration-only post-deploy checks below. Verify the released production runtime config references the production project and origin and the artifact excludes source SQL, test fixtures, credentials and private docs.
6. At David's publish step, publish the approved artifact built from `RELEASE_SHA`. Verify the active frontend deploy ID and run the remaining read-only checks. Keep real notifications and active workflows under their existing operating rules. Production is never the target for fixture bookings.

## Migration order and rollback

| Order | Forward file | Rollback |
| --- | --- | --- |
| 1 | `supabase/migrations/20261130051859_round12_scheduling_rules.sql` | `supabase/rollbacks/20261130051859_round12_scheduling_rules.sql` |
| 2 | `supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql` | `supabase/rollbacks/20261130051918_round12_calendar_and_project_tasks.sql` |

Use the down files in reverse order. Before running any down SQL, restore the prior frontend and verify no active clients can call removed RPCs. Inspect whether bookings, calendar rows, audit events or project tasks were created after rollout. Preserve those records using a supported forward repair or an approved recovery plan. Any data-destructive downgrade requires a verified restore point and an explicit data recovery review. After rollback, verify the prior calendar and work surfaces, migration ledger and durable records.

## Exact post-release verification

1. Confirm active frontend deploy ID, source SHA, application origin and configured production project via public-safe metadata. Confirm the expected deployed scheduling assets respond and preview fixture metadata remains absent.
2. Confirm both forward migration versions and reviewed hashes. Verify the new purpose, host, availability, audit, booking and project task tables/functions are installed with their expected grants, RLS policies and required concurrency constraint.
3. Compare existing coaching sessions and Team Calendar records before and after migration for the same IDs, starts, ends and status. Confirm available windows and new purpose/host state match the approved release configuration, including a valid empty founder schedule.
4. Verify configuration grants have verified founder/admin access and deny advocate/anonymous reads or edits by checking installed permissions and policy definitions. Verify raw booking, participant and task records have row-level scope on real-user data without enumerating or publishing any customer records.
5. Verify staff Scheduling Setup, appointment list/board and Work Desk render from an existing authorized account. Verify Health Advocate booking, calendar and My Work routes load with role scope. Do not create synthetic records, alter availability, send fixtures or activate payments.
6. Confirm app/backend error monitoring after publish, no duplicate calendar reservations or task rows were introduced by migration, and the last successful production deploy and recovery instructions remain actionable.
