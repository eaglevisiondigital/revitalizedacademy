# B6 · Event details and registration

**Preview** — Founder B6, isolated Chromium at `http://127.0.0.1:3966`. The Playwright runners intercept every request. No hosted build, production records, live messages or Zoom calls were involved.

The member schedule rendered dates and titles as static articles. There was no control for opening an event, the public form did not read the requested session, and group classes had no registration storage. Members can now open a card with a click, Enter or Space. Health & Hope Live routes to its existing consent form with the selected session. If registration has closed, the form explains this and leaves the choice empty. A member can register for an individual group class and see the saved registration on reload.

**Where to schedule events** — In the Staff Portal, open Calendar and follow the Health & Hope Live and group classes link. Alternatively, switch to Health & Hope Live and choose **Schedule events & group classes**. This opens `/portal/health-hope-live#scheduling` with the session and group class editors. The dashboard access check controls the Calendar hint. Only event managers see the scheduling shortcut and editors.

## Before and after

The screenshots compare [48d0a0d](https://github.com/eaglevisiondigital/revitalizedacademy/commit/48d0a0d3059b3a5a099b7fbee091875a9bbc12aa) with [dc2b893](https://github.com/eaglevisiondigital/revitalizedacademy/commit/dc2b893). Both views use the same synthetic event data. The original card cannot navigate, so the before image of the registration form uses a direct visit with the identical session parameter.

| Surface | 390 × 844 | 1440 × 1000 |
| --- | --- | --- |
| Health & Hope Live card | [Before](events-before-390.png) · [Opened](events-after-390.png) | [Before](events-before-1440.png) · [Opened](events-after-1440.png) |
| Registration form | [Before](registration-before-390.png) · [Selected](registration-after-390.png) | [Before](registration-before-1440.png) · [Selected](registration-after-1440.png) |
| Group class | [Before](classes-before-390.png) · [After reload](classes-after-390.png) | [Before](classes-before-1440.png) · [After reload](classes-after-1440.png) |
| Staff Event Operations | [Before](staff-before-390.png) · [After](staff-after-390.png) | [Before](staff-before-1440.png) · [After](staff-after-1440.png) |
| Team Calendar | [Before](calendar-before-390.png) · [After](calendar-after-390.png) | [Before](calendar-before-1440.png) · [After](calendar-after-1440.png) |

## Checks

The preview uses the local Supabase browser SDK with synthetic Auth and paid-access responses. The member schedule and class registration calls use PostgreSQL via PGlite and the repository’s minimal HHL fixture. The public form goes through the real application handler with a captured registration response. It verifies receipt for the exact session and leaves marketing unchecked. The staff overview, permission and calendar responses are synthetic. The calendar test loads only the portal shell, permissions, switcher and calendar modules.

| Command | Scope |
| --- | --- |
| `node --test tests/health-hope-review.test.mjs` | 10 passed. Covers registration selection, closed and missing sessions, disabled preview collection, preserving manual choices, failures, retries, permission boundaries, filters and sign-out. |
| `node tests/health-hope-review-db.cjs` | Passed on a disposable PostgreSQL fixture. Confirms duplicate suppression, isolation between paid members, restricted direct access, anonymous and staff-only denial, invalid dates, canceled classes and rejection of live-event IDs. |
| `node tests/founder-event-cards-browser.cjs` | Replays the original card and the candidate, submits a local synthetic registration, registers one recurring class, verifies it on refresh and opens both event editors from the manager shortcut. |
| `node tests/founder-calendar-link-browser.cjs` | Checks the Calendar link destination and hides the hint when dashboard access disappears. |

Use the repository dependencies plus `@electric-sql/pglite@0.6.3`, Playwright and Chromium. Set `CHROMIUM_PATH` if Chromium is outside `/usr/bin/chromium`. Both browser scripts write their screenshots to this folder.

## Release boundary

The [forward migration](../../../supabase/environment-migrations/hhl-preview/20261215170240_hhl_member_class_registration.sql) depends on the HHL guest-session schema. It adds an RLS-protected class roster and a self-registration function that checks current membership, class publication, the exact visible start and join eligibility. It derives the caller from Auth. The schedule returns only that caller’s registration status. Health & Hope Live still uses its existing public release controls, confirmation and private joining process.

No migration ran remotely. Live Auth, paid access, provider delivery, real Zoom links and hosted registration remain unverified.
