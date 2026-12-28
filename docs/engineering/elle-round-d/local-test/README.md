# Round D signed-in acceptance

[Draft #428](https://github.com/eaglevisiondigital/revitalizedacademy/pull/428) · December 26, 2026 · Tested commit [`2a5de4b`](https://github.com/eaglevisiondigital/revitalizedacademy/commit/2a5de4b82db55472800f7b30d44a15f03aa73589)

| Item | Local-draft TEST | Hosted acceptance |
| --- | --- | --- |
| Second email on couples’ appointments | **PASS** | **BLOCKED** |
| Repeatable Calendar appointments | **PASS** | **BLOCKED** |
| Female-only period and ovulation tracker | **PASS** | **BLOCKED** |

All 14 screenshots below came from the local draft at `http://127.0.0.1:4199`. Supabase TEST authenticated separate synthetic coach, female member and male member accounts. The coach’s role and permissions and the members’ paid access and identities came from TEST.

Shared TEST lacked the new Round D database functions. A local test adapter checked each identity with TEST and ran the draft functions under the authenticated role in disposable PostgreSQL. The coach assignment, the couple’s household, the appointments and the cycle entries were local test data. The test rolled back both transactions. No email was sent.

## Verification receipts

| Record | What to check |
| --- | --- |
| [TEST access](TEST-access.json) | Active Coach role, completed onboarding, scheduling permissions and two matching member accounts with paid access. |
| [Coach and member walks](receipt.json) | Four monthly dates, eligibility responses, privacy denials, saved and removed markers, screenshots and hashes. |
| [Additional Calendar checks](repeat-checks.json) | All nine consultation dates, validation checks, email job counts and hashes for screenshots 11 to 14. |
| [Hosted connection errors](hosted-preview.txt) | Exact browser, confirmation and network messages, with the prior attempts identified separately. |

Each of the four feature sessions recorded HTTP 200 on TEST verification and user lookup, then HTTP 204 on sign-out. The two walkthrough receipts include UTC capture times and SHA-256 hashes. The appointment times below use Chicago time.

## Second email on couples’ appointments

The coach saved a second address for an existing member of a couple. Both addresses remained after reload and rescheduling. Malformed and duplicate addresses were rejected. A blank second field was accepted. The local queue contained nine original confirmations and six matching partner copies. The three bookings without a second address produced no copies. Inbox delivery remains unverified.

[01 · Booking form](01-booking.png) · [02 · Saved details](02-saved.png) · [14 · Duplicate address](14-duplicate.png)

![After reload the coach sees both appointment addresses and the first date in the four-session series](02-saved.png)

<details>
<summary>Booking and validation screens</summary>

![The coach selects an existing contact, adds a partner address and requests four monthly appointments](01-booking.png)

![The second email must differ from the primary email](14-duplicate.png)

</details>

## Repeatable Calendar appointments

The coach booked four monthly appointments by count and moved January 31 to February 1, 2028 at 10:30 a.m. The database confirmed the other sessions stayed at 9 a.m. on February 29, March 31 and April 30. Daily, weekly and biweekly series each saved exactly three dates, including the requested end date.

[03 · Reschedule](03-move.png) · [04 · Moved date](04-moved.png) · [05 · Unchanged date](05-sibling.png) · [11 · Daily](11-daily.png) · [12 · Weekly](12-weekly.png) · [13 · Biweekly](13-biweekly.png)

<details>
<summary>Moving only the first session</summary>

![The editor says only the selected appointment will change](03-move.png)

![The first session is now February 1 at 10:30 a.m.](04-moved.png)

![The second session remains February 29 at 9 a.m.](05-sibling.png)

</details>

<details>
<summary>Three series with inclusive end dates</summary>

![Daily appointments ended May 12](11-daily.png)

![The weekly series ended June 21 with the optional email left blank](12-weekly.png)

![Biweekly appointments ended August 2](13-biweekly.png)

</details>

## Female-only period and ovulation tracker

The female member saved four period days and one ovulation day, reloaded Progress, opened the same entries through Biometrics search, then cleared all five days and reloaded. The male member received an explicit negative eligibility result in both views. His browser made no requests to read or change entries. PostgreSQL denied both the coach and the partner access to the female member’s calendar.

| Page | Eligible female member | Male partner |
| --- | --- | --- |
| My Program → Progress | [06 · Saved days after reload](06-cycle-progress.png) | [09 · No Cycle tab or search result](09-male-progress.png) |
| Dashboard → Biometrics | [07 · Same entries](07-cycle-biometrics.png) | [10 · No Cycle tab or search result](10-male-biometrics.png) |

| Female member in Progress | Male partner in Progress |
| --- | --- |
| ![Cycle shows four period markers and one ovulation marker](06-cycle-progress.png) | ![Progress has no Cycle tab and search finds no Cycle view](09-male-progress.png) |

<details>
<summary>Biometrics comparison and deletion check</summary>

| Female member in Biometrics | Male partner in Biometrics |
| --- | --- |
| ![The member can open her observations from Biometrics](07-cycle-biometrics.png) | ![The male partner has no Cycle view in Biometrics](10-male-biometrics.png) |

[08 · All markers removed after reload](08-cleared.png)

![After the female member removed all five observations, the month remained clear](08-cleared.png)

</details>

## Hosted acceptance remains BLOCKED

The preview host was absent from the enforced network policy. The connection failed before the sign-in page loaded. The [exact error record](hosted-preview.txt) distinguishes the interrupted final confirmation from the two earlier incomplete confirmations. The [older Netlify screenshots](../README.md) used simulated authentication and do not establish signed-in hosted acceptance.
