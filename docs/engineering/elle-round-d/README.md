# Elle Round D review

**December 26, 2026 · Local-draft TEST PASS for all three items. Hosted acceptance BLOCKED.** See the [14 signed-in screenshots and receipts](local-test/README.md) and [exact hosted errors](local-test/hosted-preview.txt). Supabase TEST authenticated the coach and both members. The new appointment and cycle functions ran in local PostgreSQL.

[Draft #428](https://github.com/eaglevisiondigital/revitalizedacademy/pull/428) follows [Round C](https://github.com/eaglevisiondigital/revitalizedacademy/pull/427). The [staff portal](https://deploy-preview-428--revitalizedacademy.netlify.app/portal/) and [member Progress page](https://deploy-preview-428--revitalizedacademy.netlify.app/member/progress/?section=program) are on a Netlify deploy preview. Both require access. The three migrations and delivery worker are pending review. The shared TEST database does not have these changes.

## What a member can see

Only the signed-in member can record or see her period and ovulation days. She can use **Dashboard → Biometrics → Cycle** or **My Program → Progress → Cycle**. The same page's search can open the tab. The calendar shows observations she entered. It makes no predictions. Clearing both marks removes the entry.

Each read and write checks the signed-in user, matching profile and contact, active claimed access, active membership, paid access and an active female enrollment record for that contact in that household. A missing sex value gives no access. A different family member's enrollment cannot qualify the caller.

Cycle entries stay in `private.member_cycle_days`. Direct table access is revoked and a restrictive row policy denies direct access. The member functions only accept the caller's own matching contact. Staff and coach records, partner and household accounts, shared calendars, appointment emails, dashboard summaries and exports receive no cycle data.

## What staff can do

Staff can add or correct a second email on an appointment in Calendar, Journey or Coaching. The address belongs to that appointment. Each automated booking confirmation or reminder already queued for email gets a separate delivery job for the second address. This covers scheduled Journey confirmations and the 24-hour and 2-hour Journey and coaching reminders. It creates no account, SMS, personal message, agreement or sign-in link. If the original appointment generates no email, there is no copy. Changing or clearing the address cancels pending copies for the former recipient.

Team Calendar offers daily, weekly, every other week and monthly repeats. Choose a last date, included if it falls on the pattern, or a total count including the first appointment. A series has 2 to 52 appointments. The schedule keeps the local time and returns to the original day after a short month. The database checks capacity for every date before committing the set. Each coaching session gets its own preparation task. Moving an appointment changes only that date.

## Earlier Netlify screenshots with simulated authentication

[Chrome run](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/51310661226) · [Netlify build](https://app.netlify.com/projects/revitalizedacademy/deploys/6b2ba39c8ddb55767884975f) · [Browser receipt](proof.json) · [Regression run](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/51310661456)

Chrome loaded the deployed pages for `b5b18e3`. The test verified the deployment receipt and compared eight served scripts and styles byte for byte with the checkout. It used synthetic identities and isolated the Calendar panel from unrelated staff tools. Authentication, payment eligibility and unrelated dashboard reads used fixtures. Feature calls ran against the migrated disposable PostgreSQL database as authenticated users. Browser requests outside the preview and all browser writes to the network were blocked. The database transaction rolled back.

| Screenshot | What the run checked |
| --- | --- |
| [New monthly booking](01-booking.png) | Entered two email addresses and four dates starting January 31, 2028. |
| [Saved appointment](02-details.png) | Both emails and the position in the series appeared in Calendar. |
| [Move one appointment on mobile](03-move.png) | Moved the first date to February 1 at 10:30. The other starts stayed at 9:00 on February 29, March 31 and April 30 in Chicago. |
| [Member's private calendar](04-cycle.png) | Four period days and one ovulation day survived a reload. Clearing the ovulation entry persisted after another reload. |
| [Partner's Biometrics page and search](05-partner.png) | A male member in the same household saw no Cycle tab or search result. The page requested eligibility only. |

Additional database tests cover duplicate addresses, canceled and corrected recipients, opt-outs, delivery isolation, invalid series, daylight saving time, stale edits, capacity rollback and denied access across accounts. The delivery worker test uses a simulated mail provider. No real mail was sent.

## Before shared TEST acceptance

Review the remote migration history before applying any file. In order, the draft adds `20261223101851_calendar_series_and_recipients.sql`, `20261223101907_private_member_cycle.sql` and `20261223101913_appointment_email_delivery.sql`. The last migration and `supabase/functions/notification-delivery` belong together. Hosted sign-in, the deployed database functions and delivery to controlled test inboxes still need verification. No remote migration, worker deployment, merge or production change was made for this review.
