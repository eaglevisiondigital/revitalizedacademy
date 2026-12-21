# Chicago local midnight on TEST · December 21, 2026

In a controlled replay on TEST, the synthetic member completed a 40-day mission item and a daily habit at 8 pm Chicago time. Both were still marked complete at 11:59:59 pm. At midnight both were due again, and the prior day kept its credit. On the 23-hour spring transition day the same rule held.

## How we checked

* The existing paid synthetic fixture on the non-default Supabase TEST branch ran the unchanged mission and habit RPCs under the authenticated role. At 3:27 pm CST, day 25, the two December 21 saves succeeded. Two saves of the same item added just one credit, taking the total from one to two. Stale mission saves returned `PT409` and stale habit reads returned `22023`. A same-instant read in Kiritimati showed December 22, day 26, both unchecked and the two mission credits retained.
* To check exact instants without changing the database clock or replacing shared functions, we replayed the installed SQL inside a TEST transaction. An anonymous block inlined the mission write guard, check-in, snapshot, browser-day expression and habit reader with a controlled timestamp. It called the real habit save RPC and checked stored dates and retained credit. The spring case temporarily positioned this synthetic mission on day 10. Each case rolled back, with the original mission start, zone and absence of test check-ins verified afterward.
* The [sanitized results](chicago-test.json) separate authenticated calls at server time from the controlled replay. The replay tests database logic at the boundary. A hosted browser was not left running through a real Chicago midnight.

| Chicago time | UTC instant | Mission day | Mission item | Daily habit | Habit receipt date |
| --- | --- | ---: | --- | --- | --- |
| 2026-12-21 17:59:59 | 2026-12-21 23:59:59Z | 25 | Due | Due | — |
| 2026-12-21 18:00:00 | 2026-12-22 00:00:00Z | 25 | Due | Due | — |
| 2026-12-21 19:59:59 | 2026-12-22 01:59:59Z | 25 | Due | Due | — |
| 2026-12-21 20:00:00 | 2026-12-22 02:00:00Z | 25 | Done | Done | 2026-12-21 |
| 2026-12-21 23:59:59 | 2026-12-22 05:59:59Z | 25 | Done | Done | 2026-12-21 |
| 2026-12-22 00:00:00 | 2026-12-22 06:00:00Z | 26 | Due | Due | 2026-12-21 |
| 2026-03-08 00:00:00 | 2026-03-08 06:00:00Z | 10 | Due | Due | — |
| 2026-03-08 01:59:59 | 2026-03-08 07:59:59Z | 10 | Due | Due | — |
| 2026-03-08 03:00:00 | 2026-03-08 08:00:00Z | 10 | Due | Due | — |
| 2026-03-08 19:00:00 | 2026-03-09 00:00:00Z | 10 | Due | Due | — |
| 2026-03-08 20:00:00 | 2026-03-09 01:00:00Z | 10 | Done | Done | 2026-03-08 |
| 2026-03-08 23:59:59 | 2026-03-09 04:59:59Z | 10 | Done | Done | 2026-03-08 |
| 2026-03-09 00:00:00 | 2026-03-09 05:00:00Z | 11 | Due | Due | 2026-03-08 |

## Migration reconciliation

The TEST ledger already contains the three tracks in order under `20261217134441`. The separate TEST habit reader adjustment is `20261217134732`. We did not replay either migration. A disposable PostgreSQL 17 database applied the PR files in order with their standard prerequisites. All 18 changed function bodies matched TEST. The ten new functions also matched their permissions and configuration. Three existing private mission functions have narrower execute grants on TEST than the minimal local fixture.

| Track | Installed result |
| --- | --- |
| `20261216155251_browser_local_day` | Five functions matched, including zone validation, the date calculation and both creator RPCs. |
| `20261216155252_member_local_days` | Nine functions matched. The validated mission key is `(habit_id, checkin_date, local_calendar)`. The flag is required and defaults to false. The mission stores the last check-in zone. RLS is on, and authenticated clients cannot read the private check-in table directly. TEST has a fixture-specific habit reader prerequisite. Keep the standard release guard. |
| `20261216155320_nutrition_local_days` | Four functions matched, including the target and Advisor readers and their zoned entry points. |

The Supabase branch listing reports an active, healthy preview with a separate `MIGRATIONS_FAILED` branch status. This check verifies the three tracks directly and does not certify the branch’s entire migration history.

## Existing history

The change leaves existing records in place. Explicit diary and routine dates stay as stored. The Advisor recalculates the last seven complete local days. For a legacy UTC mission entry the reader infers the date from its last update in the viewing zone. The original time zone was never saved. Two entries that land on one local day count once, and an explicit local check-in or undo takes precedence. A past completion can therefore appear on a neighboring date, and a streak or total can change. The cutover does not clear everyone’s progress.

Keep the web client paired with the three database tracks. See the [release and rollback notes](../member-local-clock.md).
