# Advocate leads

## December 20 reassignment checks

Draft #396 uses TEST `ferlxtisjxdvkjkgkqiy`. The first assignment action still refuses to overwrite an existing owner. [The TEST migration](../../../supabase/environment-migrations/advocate-preview/20261220183208_advocate_manual_reassignment.sql) adds a separate action for an approved owner with access to the contact. It requires a manual assignment in the history, a lead in CRM, no tracked conversion and a different eligible advocate. The server checks both the previous advocate and the version shown in People. It records who made the change. It leaves staff access, appointments, referral credit, notes and tasks in place. A transfer sends no email.

1. On the #396 preview, use the owner walkthrough below for the first assignment. Reopen the lead in People. Choose **Reassign**, select the new advocate and choose **Review reassignment**. Read both names in the drawer. **Confirm reassignment** sends one request. **Cancel** keeps the current advocate.
2. In separate advocate sessions, refresh **My contacts**. Verify the same lead appears for the new advocate and disappears for the previous advocate. Check that an open detail view closes and that the previous advocate cannot reopen the lead.
3. Reload People and both Office pages. Check the saved name and the two lists again. In an advocate session, verify a direct assignment request returns permission denied and leaves the same owner and revision.
4. Verify the linked appointment separately. Use **Calendar → New appointment → Consultation → Existing contact**, select the lead and the designated staff member, and choose an open time. Compare the same date in both advocates' calendars with the staff filter cleared. The CRM assignee can see the appointment independently of the Office transfer.

### What failed on bf13bfb

The hosted TEST logs show four successful assignment lookups and zero transfer requests for the owner during DT's walk. The lead was manual at revision 1. The owner, CRM permission, preview flag and eligibility checks all passed in a local replay. The old form returned silently when the native confirmation did not return true. Leaving the prompt unhandled reproduced the same result. Accepting it sent the transfer and returned HTTP 200. The new review stays inside People.

All three hosted saves failed with HTTP 400. PostgreSQL rejected the creator under `calendar_hold_origin` with SQLSTATE `23514`. The separate scheduling permission check already passed. [The TEST-only correction](../../../supabase/environment-migrations/advocate-preview/20261220221331_pr396_test_consultation_creator.sql) preserves the earlier creators and permits consultations by the designated synthetic owner for the designated staff member before December 22 at 06:00 UTC. The constraint uses creation time so saved rows remain valid. It changes no scheduling grants. The UI now explains this specific rejection without exposing database details.

Three separate signed-in Chromium sessions on the local preview build against live TEST verified both directions of the transfer, the assignment after reload and the Office lists. The same consultation request then returned HTTP 200. The owner and assigned staff member saw it on the calendar. The other advocate saw no appointment. DT will repeat the check on the hosted build. The [transfer](../../../tests/advocate-reassignment.sql) and [Calendar](../../../tests/advocate-calendar-hold.sql) SQL tests each require a fresh disposable database.

## December 17 evidence

TEST only. Source baseline `8eded8b`. The bundle's TEST reference omitted a letter. The repository, hosted response header, schema and migration ledger identified `ferlxtisjxdvkjkgkqiy`. No production access, merge, backfill or enrollment change.

The lead walkthroughs ran in Chromium at an isolated HTTPS localhost preview with real TEST Auth, CRM, scheduling, Office RPCs and database state. The Office API used the repository's request handler and preview identity checks. These captures show synthetic users. They do not establish access for either founder's personal account.

## 1. New leads reach My contacts

Staff saved the intended staff user in `contacts.assigned_to`. The Office query requires a matching record in `private.affiliate_lead_owners`. The missing record explained both failures even with an eligible advocate and a scheduled appointment.

| Walkthrough | Staff side | Matching advocate | Run |
| --- | --- | --- | --- |
| Before | [People](proof/before-record.png) and [Calendar new lead](proof/before-calendar.png) both saved | [Empty My contacts](proof/before-office.png). Both had zero Office owners. | [Browser events](proof/before.json) |
| After | [People](proof/verify-Sunny.png) and [Calendar new lead](proof/after-calendar.png) with [matching contact](proof/verify-SunnyCalendar.png) | [Both in My contacts](proof/after-office.png). Each had one correct owner. | [Browser events](proof/after.json) and [ID checks](proof/verify.json) |
| Same person across both screens | [Created Robin in People](proof/combined-people.png), then [scheduled an existing contact](proof/combined-calendar.png) | [Robin at the top](proof/combined-office.png). The scheduled appointment links to the original ID. | [Browser events](proof/combined.json) and [database rows](proof/database.json) |
| Already-open Office | Created Rowan for a different staff advocate | [Before](proof/refresh-empty.png), [after Refresh](proof/refresh-rowan.png), [other advocate](proof/refresh-river.png) | [Isolation and one-row pagination](proof/refresh.json) |

**Matching rule.** Select an active staff member with eligible Office access under **Assign to** when adding a lead. A new Calendar lead uses the selected staff user. Matching uses the account ID. The trigger runs within the creation transaction for an authenticated staff session with CRM permission. It accepts CRM leads, assessment leads and webinar leads from the five manual sources and Team Calendar. It preserves prior ownership, referral credit and staff assignment.

Unassigned leads and staff without Office access stay outside My contacts. Editing a duplicate, changing a staff assignee or scheduling an existing contact cannot grant Office access. An approved owner can assign an older lead explicitly. All six creation sources passed a rolled-back SQL check including unchanged ownership after a staff edit, ineligible staff and unassigned contacts. The list orders newest acquisitions first, refreshes on return and checks every 60 seconds while visible. **Refresh** reloads the list without replacing unfinished forms.

**Other entry paths.** Ordinary public forms and general website clicks do not automatically assign leads. A tracked Health & Hope Live registration creates ownership when bound to a contact. Fresh registration stopped at `privacy_readiness_required`. A linked Vitality Roadmap assessment converts only after verified completion. The [public-path checks](public-paths.md) distinguish rolled-back TEST checks from unverified browser signups and describe the older link host.

## 2. Existing leads and notification email

TEST already had lookup and assignment functions. The People drawer lacked a control and both approved owner slots were empty. The new control relies on server authorization. Only a confirmed, active, onboarded CRM owner with a current session, required MFA and a provisioned Justyn or Elle identity can assign. The target must be an eligible advocate. A contact lock protects first ownership. A repeat returns unchanged and a conflicting owner receives HTTP 409.

- The [coach and unlisted CRM owner](proof/assignment.json) both lacked the button and received HTTP 403 / 42501 from direct assignment calls. The coach retained its original access. An automatic approval review rejected a proposed extra coach permission grant. The unlisted owner already had CRM access.
- An approved synthetic owner [chose Taylor](proof/assignment-select.png) for a [separate pre-fix lead](proof/initial.json), ID beginning `431141bc`. Its name matches the earlier River example but its ID and address differ. The advocate could read it 187 ms after assignment and [open the contact](proof/assignment-opened.png). [Reopening in People](proof/verify-reopened.png) showed the saved owner. [Cross-advocate check](proof/verify.json) returned only an error with HTTP 404 from the Office endpoint. The underlying database exception was P0002, exposed by raw PostgREST as HTTP 500.
- In a second run the owner [assigned the original missing Calendar lead](proof/worker-select.png), ID beginning `87794064`. The advocate read it [216 ms later](proof/worker.json) and [saw it first](proof/worker-advocate.png). This was an explicit owner action after the sync comparison.

### Sending log

Each assignment wrote a history entry, one linked in-app notification and one email job without changing the staff assignee. Both provider IDs match the [TEST delivery rows](proof/database.json). Each job was sent once to Resend's success simulator, `delivered@resend.dev`. No real advocate received mail.

| TEST assignment | Email job | Resend log | Status |
| --- | --- | --- | --- |
| 2 · People | `384f7a25-a04e-4d79-89ac-7ddacfb73c60` | [01a2848f-b1f3-7e54-ad6b-d27ffba44880](proof/resend-2.txt) | Delivered |
| 3 · Calendar | `4b50ce4e-dc43-463f-84b3-0a9ff6b99668` | [01a28499-98f3-74ee-a09f-3405d5f0389b](proof/resend-3.txt) | Delivered |

**Hosted limitation.** The TEST Edge worker lacks `RESEND_API_KEY`. For assignment 2 the [drawer reported email unconfirmed](proof/assignment-saved.png). A targeted worker claimed the exact job, sent its payload through the connected Resend service and recorded the provider ID. For assignment 3, the browser click invoked the same checked-in Edge handler locally with a Resend connector transport. It verified TEST Auth and owner access, claimed the job in TEST, dispatched its payload, recorded the provider response and [reported acceptance](proof/worker-saved.png). The sending logs above come from Resend. The local transport was confined to the test run. Unattended hosted delivery still requires TEST provider configuration. The shared dispatcher and its 109 unrelated queued jobs were left alone. The test worker only permits the simulator.

## 3. Enrollment review for DT

**The flow is split.** A new member can set a password by entering at least ten characters and choosing **Create My Account**. Email confirmation returns to a bare onboarding page after the invitation code was removed from the URL and kept in memory. The original **Review My Agreement** invitation must be reopened to claim it and reach **Required Agreements**. Password recovery is optional. The reported three-message sequence could not be established read-only.

[Exact steps, six labeled captures and read-only checks](enrollment/README.md) distinguish older hosted TEST assets from offline renders of the current source. The TEST mail setting targets a production host. The lifecycle and reset preflights both returned 503. The reviewed #394 build omits the onboarding and reset HTML. No enrollment submission or change was made.

## Deployment and verification boundaries

- [Four forward migrations](../../../supabase/environment-migrations/advocate-preview/) were applied to the managed TEST schema only. [The preview worker](../../../scripts/staging/advocate-leads/notify.ts) is deployed there as `advocate-assignment-notify-test` v1. Keep these changes out of any automatic production migration. The copy and recipient restrictions are specific to TEST.
- [Preview builder](../../../scripts/staging/advocate-leads/build.cjs) packages allowlisted portal files and one Office function. It pins TEST and disables personal link issuance. Use a fresh output directory and the TEST publishable key. No member pages are included. The branch preview command accepts only a Netlify deploy preview for this project.
- 44 focused tests passed, 171 application tests passed, 211 JavaScript files passed syntax checks and the Edge worker passed Deno type checking. The disposable PostgreSQL 17 suite passed 497/497 in UTC. The initial America/Chicago run had one time-sensitive payment assertion at `tests/backend/payments-v1.test.cjs:518`. No payment files changed. The separate generic contact activity insert returned 403 during Add Person. The CRM records, scheduled appointments, Office entries and manual assignment audit records were independently verified.
- The two new staff fixtures were deactivated and the synthetic access policy and template retired. All three fixture Office grants are ineffective. The inactive synthetic owner mapping was still present after a cleanup timeout. Before any founder walkthrough, clear that stale TEST mapping and bind the two approved slots to verified TEST identities. Provision eligible TEST advocate access and configure an isolated TEST sender. Never infer identity from a name. No real owner was mapped in this run.

## Owner walkthrough

1. Sign in with the approved Justyn or Elle account. Open **People → Directory**.
2. Search by email and open the correct lead or contact.
3. In **Advocate assignment**, open **Advocate** and choose the person. Check the name carefully. For an existing assignment, see the December 20 checks above.
4. Select **Assign and notify** once. Look for **Assigned to** and the advocate's name. If the email is unconfirmed, check the sending log before taking further action.
5. Have the advocate open **Advocate Office → My contacts** and select **Refresh** if already there. Choose **Open contact** on the new entry.
