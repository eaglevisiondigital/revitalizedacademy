# Bowel log in Progress

[Round two · Chicago test output, intake request and TEST preview](hosted/README.md)

[Application commit 627f7a4](https://github.com/eaglevisiondigital/revitalizedacademy/commit/627f7a4c001598140744e2616b8ec4578596ef1f) · December 21, 2026 · America/Chicago

**My Program → Progress → Quick track → Bowel movement** opens the Bowel log tab. Members can also open it from Dashboard Progress or search for “Bristol”. The old `action=daily` link opens the same tab. Members can log now, add details, select a date, move one day at a time, or return to today.

## Initial local frontend walk with hosted TEST data

Chromium loaded the 416-file staging build from local files at a loopback origin. The browser used the installed Supabase SDK 2.57.4 and a verified synthetic member session. A forwarding harness limited requests to the non-default Supabase TEST branch `ferlxtisjxdvkjkgkqiy` and returned the actual responses. No application data was mocked. A separate synthetic account failed the paid-access precheck and was signed out without a diary write.

| Step | Result | What appeared |
| --- | --- | --- |
| [Open Quick track](01-quick-track.png) | Pass | “Bowel log” opened with “0 entries · 0 in 7 days · 0 in 30 days”. Opening the tab made one diary read and no save. |
| [Save](04-saved.png) | Pass | “Entry saved.” The row showed “08:15 · Bristol type 4” and “TEST bowel history check”. The summary showed “Dec 21 · 1 entry · 1 in 7 days · 1 in 30 days”. |
| [Edit](05-edited.png) | Pass | “Entry updated.” The time changed to 08:30. The ID stayed the same and the counts stayed at one. |
| [Change days and reload](06-history.png) | Pass | December 20 was empty. December 21 still showed “08:30 · Bristol type 4” after reload. The [320-pixel view](history-320.png) shows the full date, counts and controls. |
| Cancel deletion | Pass | The entry stayed visible. No delete request was sent. |
| [Confirm deletion](07-deleted.png) | Pass | “Entry deleted.” The row disappeared and the summary showed “Dec 21 · 0 entries · 0 in 7 days · 0 in 30 days”. |
| [Reload](08-reloaded.png) | Pass | The list stayed empty and all three counts stayed at zero. A separate TEST query found zero rows for the synthetic member. The session signed out. |

All 11 [browser diary requests](walk.json) returned HTTP 200. The initial walk encountered an optional intake 404. [Round two](hosted/README.md) removed this request from the diary path.

## Data and access

The [existing diary](../../../member/nutrition/bowel-logging.js) uses the [functions from #418](../../../supabase/environment-migrations/member-app/20261221183943_bowel_logging.sql). The TEST catalog confirmed these names.

- `get_my_bowel_day(p_date)` returns the day's entries from `bowel_entries` and the 7-day and 30-day counts through that day.
- `save_my_bowel_entry` creates a row with a null ID argument and edits with the saved ID.
- `delete_my_bowel_entry(p_id)` requires confirmation in the UI. The diary reads the day again after each successful write. If a write cannot be confirmed, the member must refresh before trying again.

The server determines the member. The tab sends no contact ID. Sign-out clears the log, including an editor hidden by a tab change. Existing Bristol measurements remain separate, with the latest reading shown in Metrics if available. Other measurements still use `record_my_progress`. There is no backfill, new data path, coach change, permission change or migration.

## Regression coverage

The [Progress tests](../../../tests/member-progress-accuracy.cjs) exercise the access gate, both links, search, a delayed read after sign-out, midnight during editing, counts that differ from the number of rows, edit, cancel, confirmed and failed deletion, and a numeric waist measurement. The [navigation browser tests](../../../tests/navigation-shell-browser.cjs) exercise the actual Quick track link in the separate read-only sample build.
