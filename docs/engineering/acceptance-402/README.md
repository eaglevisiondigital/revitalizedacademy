# RVA · PR #402 correction review

[Draft PR](https://github.com/eaglevisiondigital/revitalizedacademy/pull/402) · [Signed-in TEST preview](https://deploy-preview-402--revitalizedacademy.netlify.app/member/app/) · [Hosted checks and packaging verification](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/50335179011)

The review checks preview commit `998c4b6`. The hosted browser uses an existing TEST member with an incomplete profile. The walkthrough changed only the two dismissal preferences. The runner compared the full answer record and profile summary with the originals, then restored the original preferences.

## 1. Health & Hope Live

The accepted switcher is unchanged. [Open the menu](1b-hhl.png), [switch to Advocate Office](1c-advocate.png) and [return](1d-hhl-return.png).

## 2. Advocate Office

The private handoff gives the production account counts. The verification used aggregate reads of the production records with the ownership and task filters from the deployed Office function. The Referrals page displays the same owned CRM contact list. A separate check covered referral records by both referrer contact and code. The earlier preview fixture is excluded from this decision. No widget code changed.

## 3. Profile requests

The Advocate Account page shows identity and referral information. Operations Account settings edits staff information. Neither asks a member to complete their profile. The published member app previously offered a question-level skip on Home, a device-local skip for the photo, and no dismissal on the full intake form.

| Where the request appears | Correction | Evidence |
| --- | --- | --- |
| Member Home, including outstanding Health Score details | **Dismiss profile reminders** hides the whole request. **Skip this question** only advances one field. **Resume profile** turns reminders back on. | [Prompt](3-prompt.png) · [Dismissed](3-dismissed.png) · [Clean browser](3-fresh-browser.png) · [Resumed](3-resumed.png) |
| Complete your profile at /member/intake/ | **Skip for now** returns to Member Home without submitting the page or satisfying any required fields. The same account preference applies. | [Basic Info](3-intake.png) · [Return to Home](3-intake-return.png) · [Clean browser](3-intake-persisted.png) |
| Profile photo on Home | A photo-only skip persists independently. Dismissing all reminders also prevents the automatic photo prompt. A member can still open it manually. | [Add your photo](3-photo.png) · [Reopened in a clean browser](3-photo-reopened.png) |
| Guided Health Score and Roadmap questions | The same whole-request control is available through the unanswered questions and remaining-details step. Dismissal grants no consent or score credit. | Automated regression coverage. This member already completed the Roadmap. |
| Optional reminder in the full-access enrollment center | **Dismiss** hides the reminder across visits. Enrollment requirements and signatures are unchanged. | Tested against the pinned onboarding script in isolated Chromium. This member lacks full-access enrollment status. |

The guided flow and full-access enrollment reminder were not exercised with this hosted identity. The TEST photo and age reads were unavailable, so the photo check opened the dialog manually. A clean browser here means a new browser context using the authenticated TEST session with no transferred browser storage. The test read the saved preference from the account service. All screenshots are unmodified. A blocked preview frame can appear at the bottom of the browser.

## Release coverage

The release-338 manifest accounts for 13 production paths, including the two accepted switcher assets. The production candidate build uses the pinned onboarding script and changes only its optional profile reminder. No merge, production publication or production writes.

All 13 output hashes matched the [production candidate check](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/50335179011/job/155273005983) and the release receipt. [Packaged SHA-256 list](production-static.sha256) · [Manifest](https://github.com/eaglevisiondigital/revitalizedacademy/blob/998c4b6d1eea5a300ffbf90cffa7cede1cc57555/config/release-338-public-files.json) · [Hosted browser job](https://github.com/eaglevisiondigital/revitalizedacademy/actions/runs/50335179011/job/155273008984)

## Member Home walkthrough

![Member Home with the whole-profile dismissal](3-prompt.png)

![New browser context with the prompt dismissed and Resume profile available](3-fresh-browser.png)

![Skip for now on the full profile questionnaire](3-intake.png)
