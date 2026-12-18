# Habits review · Items 4, 23 and 24

## Member progress

**Member → Home → More → Habit Tracker → Check in → Back to Member Home** reads a single [progress calculation](../../supabase/migrations/20261214173521_coaching_habit_library.sql) in both views. The earlier dashboard required all assigned habits for a streak day. It did not compute a level from check-ins.

The bundle specifies daily completions and leaves the level thresholds open. This implementation gives one level for each distinct calendar day with at least one completed habit. The streak counts consecutive qualifying days through today, or through yesterday while today remains open. A skipped day breaks the streak. Previous levels remain. A partial check-in below target earns no credit. Multiple completions on the same day earn one credit.

The calculation uses the signed-in member's recorded habit check-ins and, when the Health Mission schema is installed, completed mission check-ins. It uses the local calendar date validated against the member's time zone. Home refreshes when a mission habit is checked or undone. The separate 40-day mission calendar keeps its own day count. An unavailable progress read displays **Unavailable**.

## Coach editing

**Coach → People → Directory → member → Manage Coaching → Habits → Edit habit → Save changes** edits the active assignment for this member. The coach can change the title, category, frequency, target per period and unit. The server rechecks the coach's contact assignment and permissions, checks the row version, and rejects stale edits. It keeps the targets for earlier logged days when the target changes. A new target applies to the database's current day. The reusable standard and other members' assignments stay unchanged.

## Reusable standards

**Owner → Content Library → Habits → New Content → Save habit → Assign habit** creates one reusable standard. The migration creates an empty structure where the standard habit tables are absent. It seeds no entries. Eligible staff can assign to one member, a program, a plan or a nutrition phase. Plan comes from the active membership's product plan. Phase comes from the current assigned meal plan and requires private health access.

A plan with no product codes anywhere on the visible roster appears under its program name with a **whole program** label. The same roster and scope checks apply. A selected product plan never expands to an entire program.

One-time assignments apply to the displayed roster at submission. The server recomputes that roster and rejects a changed or out-of-scope selection. Assigning the same standard again skips active or paused assignments. The [plan defaults preview](plan-habits/README.md) also lets authorized owners and admins save standards for future members and sync existing members.

## Verification

Run `node --test tests/habit-library.cjs tests/habit-coaching.cjs` for browser controller tests. The [backend test](../../tests/backend/habit-library.test.cjs) runs the [SQL assertions](../../tests/backend/habit-library.sql) in a transaction on a disposable local gate database. It checks access denial before substituting a local access fixture and a small optional mission schema for the progress cases. The fixture rolls back.

The hosted TEST environment uses synthetic migration members with the existing migration access check and migration check-in writer. A TEST-only adapter reads the saved check-in receipt. The application migration and its paid-member access check stay separate. The hosted check therefore verifies the migration-member path. Paid-member activation remains outside the scope of this proof.
