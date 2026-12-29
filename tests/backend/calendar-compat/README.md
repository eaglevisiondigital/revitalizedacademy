# Calendar compatibility replay

These opt-in checks use a disposable local PostgreSQL database. They do not run on hosted data. The second script requires the combined TEST schema. The default regression gate continues to test the main migration sequence separately.

Build a fresh loopback fixture using the same baseline, platform and migration setup as `scripts/backend/run-tests.cjs` through the parent of `c810a8c`. Omit `20261228185445_calendar_changes.sql` from this replay. Then load these three calendar migrations in order.

1. [Scoped coach calendar](https://github.com/eaglevisiondigital/revitalizedacademy/blob/dc2b6eada6f3732f6ecbb18008d074aeea2dbd91/supabase/migrations/20261226144145_scoped_coach_calendar.sql) from #459
2. [Series and recipients](https://github.com/eaglevisiondigital/revitalizedacademy/blob/45b53b6d18472f5a797c3c2c696163ad5f8a4601/supabase/migrations/20261223101851_calendar_series_and_recipients.sql) from #460
3. [Appointment email delivery](https://github.com/eaglevisiondigital/revitalizedacademy/blob/45b53b6d18472f5a797c3c2c696163ad5f8a4601/supabase/migrations/20261223101913_appointment_email_delivery.sql) from #460

Run from the repository root. Set PGHOST to 127.0.0.1 and PGPORT to 55439 or the value of RVA_TEST_PGPORT. Set PGDATABASE and RVA_TEST_DATABASE to the same fresh local database name matching `rva_gate_467_<digits>`. Use the local fixture owner.

```sh
node tests/backend/calendar-compat/preserve.cjs
psql -X -1 -v ON_ERROR_STOP=1 -f supabase/environment-migrations/rva-test/20261229133157_test_calendar_changes_compat.sql
node tests/backend/calendar-compat/series.cjs
node --test tests/backend/calendar-changes.test.cjs
```

The first script creates pre-existing appointments and tests the migration inside a transaction that it rolls back. It compares original calendar rows and related details, jobs, notifications, tasks and credits. The psql step then installs the migration on the empty fixture. The remaining checks use synthetic data and roll it back.

The combined model has a coaching confirmation and a reminder. The earlier #460 reminder test counted two queued emails across the entire booking. That test sees four on this schema. The compatibility check counts one original and one secondary copy **per notification type**, checks that rerunning the reminder task does not duplicate them, and verifies email opt-out.
