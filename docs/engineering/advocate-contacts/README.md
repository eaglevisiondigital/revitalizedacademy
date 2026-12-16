# Add Contacts on the Advocate dashboard

December 16, 2026 · Local verification for B9

The [December 14 walkthrough](../justyn-review/proof/09.md) opened Referrals. The dashboard itself offered only a **Manage contacts** shortcut before its tasks and contact list. The public `live-office.mjs` retrieved on December 16 matched the version in `8eded8b`.

This change puts **Add Contacts** first on the dashboard and keeps the same four fields on Referrals. Both locations use the same authenticated contact operation. A delayed task list refresh leaves the dashboard draft and keyboard focus in place.

## Local evidence

[Mobile, 390 × 844](mobile.png) · [Desktop, 1440 × 900](desktop.png)

Offline Chromium loaded the changed Office assets with the remaining Office modules matched to the locked release inventory. A synthetic advocate entered a contact, submitted once and saw the name in both **My contacts** and the task contact picker. The form cleared and the Referrals tab retained both sections. The form fit the viewport at 320, 390 and 1440 pixels wide. The browser used simulated API responses.

Run `node --test tests/advocate-share-review.test.mjs tests/affiliate-office-client.test.mjs tests/release-338-assets.cjs` to check the form, authenticated client and release packaging. The existing `review_338` list includes both changed assets. No deployment or database change is required to run these tests.

## Hosted check after release

Sign in as an authorized advocate and open [/portal/?workspace=affiliate](https://revitalizedacademy.com/portal/?workspace=affiliate). Confirm **Add Contacts** appears before Quick actions, Follow-up tasks and My contacts without opening Referrals. Check First name, Last name, Email, Phone and the Add contact button on desktop and mobile.
