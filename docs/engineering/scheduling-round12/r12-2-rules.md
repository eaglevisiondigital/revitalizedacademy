# R12-2 Scheduling rules and data

The starting point is `61c74e40c5eada1af0c095514f9d47a091c6267a` from draft PR #89. That head preflighted staff availability in the browser. The Round 12 booking API computes availability and commits reservations server-side.

## Storage and permissions

- Recurring rules and date exceptions extend the existing staff availability tables. Effective dates use the rule's civil timezone. Date overrides replace recurring windows for the affected host's civil dates. Closures take priority over added time.
- The dedicated booking table keeps an immutable snapshot of the purpose, host, times, buffers and client details at booking. Journey appointments require a running journey and legacy coaching has a separate record lifecycle. Both legacy writers and the new booking writer reserve the same host time in a private exclusion-constrained table. A linked coaching session and its journey appointment share one logical reservation key.
- Every booking success commits its participants, assigned follow-ups and confirmation records in the same transaction. An existing client account is associated only through the booker's verified referral and an active client record with matching confirmed email. An unlinked client still has a participant record.
- Config edits authorize each founder for their own availability and authorize approved admins through the existing staff permission system. Purpose changes use the same configuration authorization. Preview changes are rolled back. Saving an edit with new conflicts requires acknowledgement of each affected appointment ID.
- Managed installations use the existing Health Advocate authority where available. Standalone installations use an explicit scheduling roster. The migration seeds the three purpose records. Release provisioning supplies role grants, actor IDs and availability.
- The reminder queue uses the existing appointment notification delivery rules. Where a legacy cron job already calls the appointment reminder function it also processes scheduled booking reminders. Where pg_cron is present and that job is absent, the migration schedules the new booking reminder queue every five minutes.

## Release files

- Forward migration `supabase/migrations/20261130051859_round12_scheduling_rules.sql`
- Rollback `supabase/rollbacks/20261130051859_round12_scheduling_rules.sql`
- Local verification `tests/backend/round12-scheduling-rules.test.cjs`

Before applying, check for future overlapping legacy reservations with distinct logical booking keys. A conflict aborts the migration and requires explicit scheduling reconciliation. Map verified founder accounts to `public.scheduling_hosts` and confirm the Health Advocate gate for the environment. Check the existing reminder schedule or the named `rva-round12-scheduling-reminders` job and verify that environment-specific notification delivery rules are in place.

For rollback, disable the Round 12 frontend and revert the dependent calendar migration before running the rules rollback. The rollback archives Round 12 records in `private.scheduling_rollback_archive`, restores pre-change availability, removes Round 12 queued reminders and restores the legacy reminder function. The authenticated `TRUNCATE` hardening and shared `btree_gist` extension remain in place. Archived booking history includes private client information and requires administrator access.

## Execution evidence

PostgreSQL 17.12 loaded the tracked schema baseline and forward migrations into a disposable loopback database. The populated rollback rehearsal used the same database and synthetic actors.

```text
✔ founder saves recurring windows, empty host remains valid, purpose and availability changes are audited
✔ slot generation applies each host time zone, both buffers, overrides, exceptions, effective dates, notice and horizon
✔ spring-forward gaps do not generate fake slots and fall-back wall minutes map to both real ranges
✔ all three seeded purposes create a calendar row, participants, follow-up assignments, confirmations and reminders
✔ configuration warns with affected booking names, requires matching acknowledgement and preserves existing dates/status
✔ two simultaneous attempts on one last slot yield exactly one booking, with zero duplicate consequences
✔ legacy coaching without an end reserves sixty minutes across scopes and cannot overlap a new booking
✔ a purpose daily cap uses the host's civil day and failed writes leave no partial booking
✔ a follow-up failure rolls back the booking, its reservations and its participant/notification writes
✔ a managed Health Advocate authority takes precedence over the standalone registry
✔ confirmations and reminders link Health Advocates, hosts and verified clients to their own portals
✔ rollback in a populated local database archives Round 12 records and restores legacy configuration
ℹ tests 12
ℹ pass 12
ℹ fail 0
```

The full maintained PostgreSQL suite reported `253 tests`, `253 pass`, and `0 fail`.

The preview project catalog identified PostgreSQL 17.12, the existing Health Advocate gate and reminder function, pg_cron availability, zero active jobs calling the legacy reminder function, zero future legacy reservations and zero conflict pairs. This was a read-only compatibility check. Hosted migration and scheduling walkthrough evidence are recorded by R12-6.
