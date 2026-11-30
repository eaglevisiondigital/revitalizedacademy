# Round 12 calendar, project tasks, and My Work

R12-5 builds on [draft PR #89](https://github.com/eaglevisiondigital/revitalizedacademy/pull/89), head `61c74e40c5eada1af0c095514f9d47a091c6267a`. The release candidate uses the scheduling rules migration from R12-2 and the portal wiring for both staff and Health Advocates. Apply `supabase/migrations/20261130051918_round12_calendar_and_project_tasks.sql` after `20261130051859_round12_scheduling_rules.sql`.

Team Calendar keeps the original staff schedule. It adds a scoped booking projection used by the list and Appointment Board. An advocate sees bookings they made and bookings they participate in. The projection returns the appointment title, participant-facing client name, host, time, and meeting link. The booked active host or an authorized admin can change a booking status. Updates require the previous status so two staff actions cannot silently overwrite one another.

Project Task Board supports To do, In progress, and Done. Active onboarded staff holding `staff.manage` can assign tasks to active staff or approved advocates. Other eligible staff and advocates can create and assign tasks to themselves. Managed environments use approved Health Advocate memberships and their linked referral display names. The standalone schema uses its scheduling advocate registry. Creators and assignees can access and move their own tasks. An assignee's My Work combines open project tasks, booking follow-ups, and existing work visible to their workspace. The two new task sources are labeled **Project task** and **Booking follow-up**. On environments with the existing scoped `my_portal_work_items` RPC, the advocate workspace also shows its open legacy follow-ups.

## Verification

- `node --test tests/round12-calendar-and-project-tasks.cjs tests/staff-availability-board.cjs tests/calendar-vnext.cjs` exercises both appointment views and the project task workflow with synthetic browser data.
- `RVA_TEST_FILE=round12-calendar-and-project-tasks.test.cjs npm run test:backend` exercises the integrated migrations against disposable loopback PostgreSQL. It checks own and participant appointment scope, host and admin status writes, assignee visibility, unrelated account denials, anonymous denials, and task transitions.
- Hosted evidence belongs to the Round 12 preview run. The local runners use synthetic fixtures and loopback.

## Rollback

Restore the previous frontend before running `supabase/rollbacks/20261130051918_round12_calendar_and_project_tasks.sql`. This removes the calendar and project workspace RPCs and revokes task table access while retaining project task rows and appointment status notes. Apply it before the R12-2 rollback. If bookings exist, follow the record-preserving path in the R12-2 rollback instructions. Reapplying this forward migration restores project task access and the retained rows.
