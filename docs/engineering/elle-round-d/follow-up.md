# Elle Round D follow-up

December 27, 2026 · TEST only

[Draft 428](https://github.com/eaglevisiondigital/revitalizedacademy/pull/428) added a second appointment email, recurring appointments and a private calendar for period and ovulation observations. This follow-up keeps those changes and their [original evidence](README.md) on top of [Round C](https://github.com/eaglevisiondigital/revitalizedacademy/pull/427) at `9b79912`. The seven conflicting files now retain the Progress driver chart, Detox history, member search, Cycle permissions, coaching drawer, calendar controls and packaging checks.

## What runs

The draft must target `codex/rva-round-c-20261222` in this repository. Only the original Round D head and `codex/rva-elle-test-followup-20261227` run the Round D workflow. The successor gets its own numeric PR ID from GitHub. The builder checks the Netlify preview context, pull request flag, linked site, branch, revision, review URL, immutable deploy URL and TEST configuration. The preview uses synthetic payments and no deployed server or edge functions.

The browser checks the deployment receipt and compares the served application files with the reviewed revision. It permits only GET requests to that preview. Browser identities are fixtures. The calendar and Cycle calls run in disposable loopback PostgreSQL under the selected test role. The transaction rolls back and produces no outbound mail. The simulated artifact cannot close a signed-in acceptance item.

## Acceptance still needed

| Item | Hosted TEST check |
| --- | --- |
| Optional second email | As a synthetic coach, save a booking and reload it. Check that the second address survives a move. Test blank, duplicate and malformed values. Verify the pairing of the original and copy in an isolated queue without delivering mail. |
| Recurrence | As a synthetic coach, book daily, weekly, every other week and monthly series. Verify inclusive end dates and count limits. Move one appointment and compare all siblings with their original dates. |
| Private Cycle | As an eligible synthetic member, save, reload, correct and remove observations in Progress and Biometrics. Verify that the partner cannot find the tab or search result. Verify separate denials for partner and coach reads. |

The [earlier TEST sign-ins](local-test/README.md) used local application pages and a disposable database. Shared TEST still needs an installation check for the three proposed migrations and the delivery worker. This draft does not apply those changes or send a notification. Use only independent, approved synthetic identities for any later hosted acceptance.
