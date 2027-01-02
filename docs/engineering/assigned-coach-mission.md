# Assigned coach edits on an ongoing mission

DT reported Justyn's January 1 issue. Main at `4cba1dd` already includes #530. This reproduces one failure path without inspecting Justyn's account.

## Reproduction and fix

Open Day 12 as the assigned coach with coaching management and no private completion access. Day 20 has a checked habit. The editor disables the current target and habit because it requires completion visibility. The existing public save rejects a target and habit change with SQLSTATE `42501` even though the coach can manage the plan.

The new reader returns an explicit content grant for an active mission. The writer checks management and the coach's active assignment for this member and membership. The editor uses that grant for targets and the current habits. Existing future habit rules still apply. It keeps dates, notes, past habits and completion details under their previous restrictions. The save keeps each habit in its original slot.

## Local proof on January 2

- Disposable PostgreSQL 17, authenticated role and synthetic identities. The regression in `tests/backend/ongoing-health-mission.test.cjs` reproduced the rejection before the change. Afterward the coach saved Day 20 “Morning routine” and “Take a morning walk” and Day 30 “Evening routine” and “Stretch before dinner”. Fresh staff and member RPC reads confirmed the save. All 16 habit IDs and three dated check-ins matched. Completion fields remained null for the coach.
- The same test rejected an unrelated coach, a member write, a private note change, a date change, a past habit change and a stale save. It passed against the local member-day and staff fixtures. These substitute membership resolution. The disposable restore used a real-array domain in place of the unavailable vector extension and omitted its unrelated search index.
- `node --test tests/health-mission.cjs tests/active-mission-browser.cjs` passed all 16 checks. The new editor test saves and reopens without private access. Chromium used synthetic responses at 375 and 1366 pixels.

## Replacement TEST and migration decision

**Base schema creators in main's production migrations: none found.** The January 1 restore plus later migrations on TEST `bbpcaewczdovasqofhpo` has no mission tables, mission RPCs or `private.member_intake_subject`. Main's recovered baseline and migration history contain no installer for the four base tables, staff membership resolver and complete staff/member RPC set. The table definitions under tests are local substitutes. Do not install those on TEST.

| Exact file | What it does |
| --- | --- |
| `supabase/migrations/20261214173521_coaching_habit_library.sql` | Checks whether mission check-ins exist before reading them. Creates no mission tables. |
| `20261214201110_health_mission_multiline.sql` | Requires the existing writer. |
| `20261216155252_member_local_days.sql` | Alters existing missions and check-ins and upgrades the member calendar functions. |
| `20261230090009_health_mission_schedule_targets.sql` | Upgrades an existing versioned editor. The earlier TEST receipt names `20261227180520_active_health_mission`, which is absent from main and is not verified as a schema creator. |
| `20270102031009_ongoing_health_mission_edits.sql` | Upgrades either supported reader and writer pair. Adds the edit log and notes on the older path. Requires existing base tables. |
| `20270102153653_assigned_coach_mission_content.sql` | This PR. Requires the exact #530 reader and writer. Adds the assignment check and updates those functions. |

The last five files are under `supabase/environment-migrations/member-app/`. This inventory is not an install sequence. DT needs the original schema migration and resolver definitions or a separately reviewed baseline before any TEST application. No production lookup or migration is requested.

Hosted proof is pending. Cloud Auth returned proxy 403. Once the schema is available, use a browser route that reaches replacement TEST Auth. With separate signed-in synthetic coach and member sessions, repeat the Day 12 edits, reopen the staff record, reload the member view and compare the text, IDs and credits. Keep private progress hidden from the coach. No hosted writes, merge or deployment in this PR.
