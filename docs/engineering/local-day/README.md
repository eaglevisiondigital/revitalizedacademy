# Local midnight review · December 16, 2026

The existing member features used three different calendars. A browser on the US West Coast in December could see its UTC-based challenge day change at 4 pm, Advisor change at 10 pm, then its local habit date change at midnight. An open tab could keep displaying the prior day.

The proposed member calendar uses the device's current IANA time zone. The browser checks the next **local midnight**, handles 23-hour and 25-hour days, and rechecks on focus, visibility and page restoration. A foreground check also detects device time-zone changes within a minute. It makes no network requests until the calendar or zone changes. The server derives today's date from its clock and the validated zone. The date on a historical log is preserved.

## Per-feature verdicts

| Feature | Previous behavior | Preview change and evidence |
| --- | --- | --- |
| 40 Day Health Mission | SQL used the database date. The open page had no day-change trigger. | Mission reads and check-ins send the zone. A check-in also carries the displayed day. A late response cannot overwrite the next day. Chromium advanced from day 10 to 11 and reset 4 of 4 to 0 of 4. |
| Member Home | The device date was correct on load, but the dashboard could stay stale. | Re-reads the dashboard and daily habit counts on rollover. Today's Journey moved from 100% to 0%. |
| Habit Tracker | The request already used the device date and zone. The open list could remain stale. | Replaces the due list at midnight and preserves the last seven days. In-flight checks are keyed by habit and day. A completed Tuesday remains in history on Wednesday. |
| Meal plans, food and water diary, daily totals, trends | Diary entries used the selected device date. Assignment eligibility used the database date. The selection could stay on yesterday. | The current view follows local midnight and passes the zone for eligibility. History stays selected. Drafts, active capture and pending writes keep their original date until a confirmed save or explicit date change. |
| Nutrition Summary | The linked date stayed fixed. | Today's summary and its back link advance together. A historical summary stays on the requested date. Chromium verified both cases. |
| Advisor nutrition | The last seven days ended on the Central Time date. | Sends the device zone and refreshes only a requested, open summary. The Advisor test also verifies that sign-out discards pending results. |
| Member challenges and creator's private progress | The daily entry used UTC. | Reads and writes carry the zone and writes retain the displayed day and revision checks. The member list invalidates stale cards. The creator's dialog fetches the new day. An active definition editor stays open. |
| My Program | The assigned workout request used the local date at page load. | Refreshes on the next day and rechecks member access. The workout test verifies the new date argument. |
| Progress | The rolling range ended on the device date at page load. | Refreshes the date and time zone for Progress and workout history while retaining the selected tab. Active forms and uploads are left in place. |

Streaks, accumulated levels and previous days' entries persist. Fixed appointments, elapsed timers, archival photo capture limits and message date headings are outside daily scoring. Staff business reports keep their existing reporting calendars.

## Mobile evidence

Chromium at 390 × 844, America/Los_Angeles. Each row shows the same open page across the local midnight between December 15 and 16. These are **local browser tests with synthetic responses**. No private records, hosted authentication or production writes were used.

| Page | December 15, 23:59:59 | December 16, 00:00:00 |
| --- | --- | --- |
| Mission and Home | ![Day ten and four completed habits](mission-before.png) | ![Day eleven and zero completed habits](mission-after.png) |
| Habit Tracker | ![Tuesday complete](habits-before.png) | ![Wednesday due and Tuesday retained](habits-after.png) |
| Meal plans and diary | ![December 15 and 68 g of protein](diary-before.png) | ![December 16 with no protein logged](diary-after.png) |
| Nutrition Summary | ![Tuesday totals](summary-before.png) | ![Wednesday totals](summary-after.png) |

Run `node --test tests/member-local-day.cjs` with Chromium available. Set `RVA_CHROMIUM_EXECUTABLE` for a different executable location and `RVA_LOCAL_DAY_PROOF` to a screenshot directory for a new capture. The suite crosses UTC midnight without a reset, advances across Pacific midnight, delivers a delayed save response, and covers daylight saving transitions, crossing the international date line, tab restoration and historical dates.

## Hosted verification requirement

Keep this frontend isolated from shared backends until an approved preview has the corresponding database functions. The core migration `20261216155251_browser_local_day.sql` supplies the zone validation and owner challenge operations. The member-app migration `20261216155252_member_local_days.sql` and client-nutrition migration `20261216155320_nutrition_local_days.sql` require that core and their matching environment prerequisites. The new calls deliberately do not retry against earlier UTC or Central Time signatures.

Hosted acceptance still requires an isolated, migrated preview with a synthetic member. Check the same screens before and after that zone's midnight, re-open a suspended tab, confirm that history remains intact and try saving from a page showing yesterday. Check the same local civil date against server receipts. DT grades the hosted result.
