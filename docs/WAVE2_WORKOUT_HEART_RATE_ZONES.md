# Wave 2 workout heart-rate zones

In the draft #304 preview, open **Progress → Metrics → Workout heart-rate zones**. Enter workout pulse in bpm with the measured date and time. Resaving a reading at the same time updates it. It appears alongside native HealthKit and Health Connect workout pulse readings with an **Entered** or **Device** label. Entering and reviewing pulse works without connecting a wearable or setting zone cutoffs. Existing daily workout-pulse averages stay in the ordinary readings history.

Members can set or clear four personal BPM cutoffs in increasing order. They can copy the cutoffs from their own training plan or device preferences. The preview has no preset thresholds. The same classification applies to both sources and updates when a member changes the cutoffs. Zone counts cover 30 days of recorded workout samples and the history shows the most recent 24. The two importers supply point measurements. Time spent in a zone would need workout boundaries and an agreed sampling or interpolation policy.

Timed manual input uses the existing private `progress_entries` and `workout_heart_rate` metric. Zone preferences live in a restricted private table. Member RPCs resolve the contact from authenticated client access. The coach read RPC applies the existing assigned staff and private-health permission checks. The zone migration lives under `supabase/environment-migrations/wave2-preview/` and requires the Dec. 10 health-storage migration from #304 first.

```sh
node --test tests/workout-zones.cjs tests/client-progress.cjs tests/client-devices.cjs
psql -X -v ON_ERROR_STOP=1 -f tests/workout-zones-db.sql
```

Run the SQL assertions against a disposable database with the preview migrations applied. Synthetic fixtures and sample writes are rolled back after the assertions.
