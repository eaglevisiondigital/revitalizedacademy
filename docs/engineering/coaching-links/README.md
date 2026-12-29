# Coaching and message links

[Draft #434](https://github.com/eaglevisiondigital/revitalizedacademy/pull/434) · [Hosted walkthrough](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/51432523467) · [App revision ca6f513](https://github.com/eaglevisiondigital/revitalizedacademy/commit/ca6f513dbf476619cda84b306581e50f90aed969)

## Follow-up verification

Draft #434 uses [its own browser configuration](../../../config/coaching-preview.json) for TEST project `nqijwrtgnivvkocwqkmh`. The build pairs the branch with review 434. The hosted check validates the deploy receipt, runtime and browser connection policy before simulating any session.

The previous shared configuration pointed to the production affiliate branch. The earlier local booking was cancelled and both sessions signed out. Exclude those sign-ins from TEST acceptance. Hosted acceptance requires the assigned coach and paid member to sign in independently, open the same TEST appointment and request its exact saved Zoom URL. Neither signed-out screens nor simulated sessions establish this.

The coach's calendar dialog and client record now say **Join Zoom meeting**. The [current draft checks](https://github.com/eaglevisiondigital/revitalizedacademy/pull/434/checks) include a Chromium test that clicks the member and coach buttons on the hosted preview. It records each requested destination in `proof.json` and blocks outgoing requests before they reach Zoom. That job uses synthetic authentication. The draft description reports signed-in acceptance separately.

The onboarding tests use three original Portal files verified against the locked manifest. Full Office composition is **BLOCKED**. The final repository and Drive search found no owner-retained `Archive 3.zip` for deployment `6b08f18e7db6bef5873e5d1e`. Its SHA-256 is `8906345c2a2173111d69b77211eee2507053344f2bb3e08762a0d388f198c9c5`.

## Member view at the original review revision

The TEST booking uses Team Calendar's `Zoom / video` format. Both member views show **Join Zoom meeting**. The browser checked that the destination matched the coach's meeting link, including the passcode and query string.

| [Next Appointment](https://deploy-preview-434--revitalizedacademy.netlify.app/member/coaching/) | [Appointments](https://deploy-preview-434--revitalizedacademy.netlify.app/member/coaching/#appointments) |
| --- | --- |
| ![Coaching overview with the next appointment and a Zoom button](03-next-appointment.jpg) | ![Upcoming appointment with the date, coach, and Join Zoom meeting button](04-appointments.jpg) |

The coach sent the Zoom URL through Messages. The member saw it in the inbox and in the conversation, then replied with a long link. Both links stayed inside their bubbles at 320 CSS pixels.

| [Inbox](https://deploy-preview-434--revitalizedacademy.netlify.app/member/messages/) | Conversation | Narrow screen |
| --- | --- | --- |
| ![The incoming Zoom link is underlined in the inbox](05-member-inbox.jpg) | ![Member receives a Zoom link and replies with another link](06-member-thread.jpg) | ![Two wrapped links at a viewport width of 320 pixels](07-narrow-thread.jpg) |

## Coach view

The [Team Calendar](https://deploy-preview-434--revitalizedacademy.netlify.app/portal/) shows the meeting link for the same session. The coach's sent message and the member's reply both contain clickable links.

![Coach opens the calendar booking and sees Meeting link](01-coach-calendar.jpg)

![Coach's sent Zoom message](02-coach-sent.jpg)

![Coach sees the member's linked reply](08-coach-received.jpg)

## How the walkthrough ran

Chromium loaded the Netlify deploy preview. The check compared nine deployed scripts and styles with the app revision above and verified the deployed commit and then-configured project before and after the walk. The [workflow artifact](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/51432523467/artifacts/17703474540) includes the original PNGs and a `proof.json` receipt.

The [browser test](../../../tests/backend/coaching-links-browser.cjs) supplied synthetic TEST sessions and mounted the calendar and inbox in the portal shell. The UI read the booking and exchanged messages through a test adapter connected to a disposable PostgreSQL database. The [calendar fixture](../../../tests/backend/team-calendar-fixture.sql) simulated paid access for one test member. The transaction rolled back after the walk.

The browser checked the exact destinations and tested whether the member could tap the links without following them. It did not contact Zoom or use live Supabase sign-in. Opening the preview directly requires TEST access. The temporary booking and messages do not persist there.
