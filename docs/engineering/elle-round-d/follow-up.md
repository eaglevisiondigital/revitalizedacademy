# Elle Round D follow-up

December 27, 2026 · TEST only

[Draft 428](https://github.com/eaglevisiondigital/revitalizedacademy/pull/428) added a second appointment email, recurring appointments and a private calendar for period and ovulation observations. This follow-up keeps those changes and their [original evidence](README.md) on top of [Round C](https://github.com/eaglevisiondigital/revitalizedacademy/pull/427) at `9b79912`. The seven conflicting files now retain the Progress driver chart, Detox history, member search, Cycle permissions, coaching drawer, calendar controls and packaging checks.

## What runs

The draft must target `codex/rva-round-c-20261222` in this repository. Only the original Round D head and `codex/rva-elle-test-followup-20261227` run the Round D workflow. The successor gets its own numeric PR ID from GitHub. The builder checks the Netlify preview context, pull request flag, linked site, branch, revision, review URL, immutable deploy URL and TEST configuration. The preview uses synthetic payments and no deployed server or edge functions.

The workflow runs two distinct checks. Both use simulated browser roles and disposable loopback PostgreSQL. Each transaction rolls back without sending mail. Neither can close a signed-in acceptance item.

1. The offline Chromium smoke check loads local application files with the browser disconnected. Its artifact identifies the loopback origin and explicitly records that no sign-in occurred.
2. The hosted check first verifies the revision and TEST project in this PR’s Netlify receipt. It compares the served application files with the checked-out revision and permits only GET requests to that preview. If the receipt returns HTTP 404 on all ten attempts, the job summary reports the missing preview and the hosted step is skipped. A stale revision, unexpected project or other HTTP failure fails the check. The workflow never substitutes an earlier PR’s URL.

## Acceptance still needed

| Item | Hosted TEST check |
| --- | --- |
| Optional second email | As a synthetic coach, save a booking and reload it. Check that the second address survives a move. Test blank, duplicate and malformed values. Verify the pairing of the original and copy in an isolated queue without delivering mail. |
| Recurrence | As a synthetic coach, book daily, weekly, every other week and monthly series. Verify inclusive end dates and count limits. Move one appointment and compare all siblings with their original dates. |
| Private Cycle | As an eligible synthetic member, save, reload, correct and remove observations in Progress and Biometrics. Verify that the partner cannot find the tab or search result. Verify separate denials for partner and coach reads. |

The [earlier TEST sign-ins](local-test/README.md) used local application pages and a disposable database. Shared TEST still needs an installation check for the three proposed migrations and the delivery worker. This draft does not apply those changes or send a notification. Use only independent, approved synthetic identities for any later hosted acceptance.
