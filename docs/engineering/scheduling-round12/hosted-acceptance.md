# Round 12 hosted scheduling acceptance

Run the steps below once in order against the candidate's Netlify Deploy Preview and Supabase project `ferlxtisjxdvkjkgkqiy`. The browser must start with fresh storage and a separate context for each role. This run uses designated synthetic identities and synthetic client data. Do not sign up, invite, reset passwords, send test messages, enable a provider, use production, or reuse an account belonging to a real person. Evidence consists of safe fixture labels, entity IDs, UTC timestamps and pass/fail observations. Keep credentials, email addresses, request headers, cookies, raw browser traces and key values out of the record.

## Input identifiers

| Identifier | Source and required value |
| --- | --- |
| `PREVIEW_ORIGIN` | Candidate's immutable Netlify Deploy Preview HTTPS origin for the RVA site or staging site |
| `CANDIDATE_SHA` | Full GitHub head SHA of the integrated Round 12 draft |
| `DEPLOY_ID` | Netlify deploy built from `CANDIDATE_SHA`, confirmed from deploy metadata |
| `PROJECT_REF` | `ferlxtisjxdvkjkgkqiy` |
| `MIGRATION_RECEIPT` | Preview-only receipt of the exact migration filenames and hashes from the candidate |
| `ALLOWLIST_RECEIPT` | Current preview-only read-only mail/SMS status with approved synthetic recipients confirmed or delivery disabled. Record the status without addresses. |
| `JUSTYN_FIXTURE_UID`, `ELLE_FIXTURE_UID` | Two distinct existing synthetic founder fixture Auth IDs mapped to bookable founder rows, displayed as `R12 Fixture Justyn` and `R12 Fixture Elle` |
| `ADMIN_FIXTURE_UID` | Authorized scheduling admin fixture Auth ID displayed as `R12 Fixture Admin` with no founder host row |
| `ADVOCATE_A_UID`, `ADVOCATE_B_UID` | Two distinct active synthetic Health Advocate fixture Auth IDs displayed as `R12 Fixture Advocate A` and `R12 Fixture Advocate B` |
| `AUTH_ADMIN_CHANNEL`, `ADVOCATE_APPROVAL_RECEIPTS` | Approved preview Auth Admin access and the managed Health Advocate policy, NDA, role and release evidence for the two fixture users |
| `LOGIN_JUSTYN`, `LOGIN_ELLE`, `LOGIN_ADMIN`, `LOGIN_ADVOCATE_A`, `LOGIN_ADVOCATE_B` | Corresponding existing login records in the approved private credential store |
| `CLIENT_A`, `CLIENT_B` | Synthetic client labels `R12 Fixture Client A`, `R12 Fixture Client B` and the fixture-only email input from the private preview record |
| `RUN_ID`, `WEEK_START`, `D`, `CLOSED_DATE` | Use a unique run suffix, a day `D` two to six days ahead in America/Chicago, and its local week. `CLOSED_DATE` is the same weekday one week later. |
| `PURPOSE_NEW` | Title `R12 Fixture Review <RUN_ID>`, duration 30 min, minimum notice 0, horizon 14 days, zero buffers, Justyn fixture as host, Health Advocates may book, no outbound reminder, text location `Preview fixture room`, required question `What should we prepare?`, advocate follow-up `Record fixture next steps` due one day later |
| `PREPARATION_ANSWERS` | Enter `Review synthetic booking acceptance` for a required preparation answer when the purpose asks for one. |
| `COPY_DAY_SOURCE`, `COPY_DAY_TARGET`, `COPY_WEEK_SOURCE`, `COPY_WEEK_TARGET` | A configured recurring date and week, plus respective unused dates in separate later weeks of the fixture horizon. Do not overwrite `CLOSED_DATE`. |
| `PURPOSE_THREE_WAY`, `PURPOSE_MEET`, `PURPOSE_CONSULT` | Existing seeded purpose identities `three_way_call`, `meet_and_greet`, `consultation`. Record IDs and current rules before slot choice. |
| `SLOT_THREE_WAY`, `SLOT_MEET`, `SLOT_CONSULT`, `SLOT_B` | Unique future engine-returned host/start pairs selected during BOOK-01 and BOOK-03. Hold the exact `SLOT_THREE_WAY` selection in two tabs before confirming either. |
| `BOOKING_A_ID`, `BOOKING_MEET_ID`, `BOOKING_CONSULT_ID`, `BOOKING_B_ID` | IDs captured from the four successful fixture bookings. Retain matching calendar and follow-up IDs. |
| `PARTICIPANT_FIXTURE_BOOKING_ID` | Existing preview-only booking by another fixture in which `ADVOCATE_A_UID` participates |
| `TASK_TITLE` | `R12 Fixture task <RUN_ID>`, due on `D`, assignee `ADVOCATE_A_UID` |

## Single ordered run

### PRE-01 · Load the acceptance plan

From the integrated candidate, run `node scripts/staging/r12-acceptance.cjs --dry-run PREVIEW_ORIGIN CANDIDATE_SHA` with the actual origin and SHA. Check that the named fixture, migration and allowlist inputs are identified. This executes local plan and target validation up to NET-01, then exits before the request. For a hosted run, repeat with `--check-preview`.

Evidence PRE-01 · Record project, candidate, preview origin and the validated step count.

### NET-01 · Check the deployed runtime binding

The preflight first requests `PREVIEW_ORIGIN/scheduling-build.json` and requires HTTP 200 and an exact match for `CANDIDATE_SHA` and `PROJECT_REF`. It then requests `PREVIEW_ORIGIN/runtime-config.js` without redirects, credentials, or execution of the response. Require HTTP 200 plus staging environment, exact `PROJECT_REF`, synthetic payments and authorization for `PREVIEW_ORIGIN`. A mismatch ends the run before authentication or project access.

Evidence NET-01 · Record HTTP and binding outcome, or the transport failure. Do not store the response body.

### NET-02 · Check the preview Auth host

The preflight requests `https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health` without credentials. Require an HTTP 200 or 401 response. Both establish transport only.

Evidence NET-02 · Record status or transport error.

### PRE-02 · Match deploy, migration, fixtures and outbound controls

Read deploy metadata and match `DEPLOY_ID` with `CANDIDATE_SHA`. Verify `MIGRATION_RECEIPT` and `ALLOWLIST_RECEIPT`, including that no notification path can reach a real address or phone number. Match the named synthetic Auth IDs and their hosted role records.

If a named user is absent, use `AUTH_ADMIN_CHANNEL` for the exact preview project to create the designated synthetic account with confirmation set administratively and no email or SMS. Use the existing staff setup with completed onboarding and the two dedicated `scheduling_hosts` founder bindings. Both founders need Team Calendar access and their own configuration authority. The admin needs an active, completed record with the `staff.manage` grant. For an Advocate fixture, complete the managed preview role, approved policy, NDA and referral profile workflow using synthetic records. Verify `private.affiliate_current_authority(fixture_uuid)` and matching preview session authority using `ADVOCATE_APPROVAL_RECEIPTS`. Do not insert bypass role grants or infer authority from an Auth user row. Verify the explicit participant fixture for RLS-03.

Prepare `RUN_ID`, `WEEK_START`, `D`, `CLOSED_DATE`, copy dates, the test names and five separate browser contexts. Set browser zone to America/Chicago. Stop before sign-in or booking while identity, routing, migration provenance or delivery isolation is unverified.

Evidence PRE-02 · Record deploy ID, full SHA, migration filenames and hashes, allowlist status, fixture identifiers, timezone and test dates.

### RLS-01 · Start anonymous

In a new signed-out browser context, open `/portal/scheduling.html` and `/portal/`. Confirm neither page renders purposes, slots, config, appointments, or work data. Verify `rva_scheduling_list_purposes`, `rva_scheduling_get_config`, `rva_scheduling_calendar` and `rva_project_task_access` deny requests without a user session.

Evidence RLS-01 · Record sign-in views and the anonymous case status codes, with no headers or bodies captured.

### FOUNDER-01 · Configure the first founder

Sign in through `/portal/` with `LOGIN_JUSTYN`. Open Team Calendar with `.ra-nav-item[data-workspace='calendar']`, then Scheduling Setup at `#staff-scheduling-setup`, and choose `JUSTYN_FIXTURE_UID` and create weekly availability for each workday and the day matching `D`, between 09:00 and 17:00 America/Chicago, effective starting `WEEK_START`. Set `#staff-scheduling-availability-form [name=mode]` to `closed` and save `CLOSED_DATE`. Open `#staff-scheduling-purpose-form` and create `PURPOSE_NEW`. Open `#staff-scheduling-preview-button` before activation, check its purpose fields and eligible host, then activate. Edit or clone it using a second fixture title and exercise deactivate/reactivate. In `#staff-scheduling-copy-form`, use copy day and copy week with the named source and target inputs. Confirm the closed date stays closed.

Evidence FOUNDER-01 · Record founder UID, recurring/override IDs, purpose and clone IDs, preview state, copy operations and corresponding audit IDs. Capture empty state if the fixture starts without windows.

### FOUNDER-02 · Configure the second founder

Sign in through `/portal/` with `LOGIN_ELLE`. Verify that an empty schedule can be viewed and edited. Open `#staff-scheduling-availability-form` and add one date-specific availability window on `D`, 10:00–12:00 America/Chicago, and check it belongs to `ELLE_FIXTURE_UID`.

Evidence FOUNDER-02 · Record founder UID, window ID, date, zone, start/end and matching audit ID.

### RLS-02 · Verify configuration roles

Sign in with `LOGIN_ADMIN`, open Scheduling Setup, and make a fixture-only edit to `PURPOSE_NEW`. As both Health Advocate fixtures, verify configuration UI is absent and `rva_scheduling_get_config`, `rva_scheduling_preview_config` and `rva_scheduling_save_config` deny access. Verify the advocates still see bookable active purposes.

Evidence RLS-02 · Record the two founder configuration outcomes, authorized admin edit/audit, both advocate denial outcomes and each active-purpose access outcome.

### BOOK-01 · Book a Three-way call as a Health Advocate

On `/portal/scheduling.html` sign in with `LOGIN_ADVOCATE_A` and open Book a call in two tabs at `#advocate-booking-panel`. Pick `PURPOSE_THREE_WAY`, choose the named Justyn fixture and `D`, fill `CLIENT_A` and `PREPARATION_ANSWERS`. Choose the same engine-returned `SLOT_THREE_WAY` in both tabs. Confirm the first tab, keep the second ready for BOOK-02, and record `BOOKING_A_ID`. Verify one booking, three participant records linked to advocate, synthetic client, selected founder, and the follow-up tasks described by the purpose.

Evidence BOOK-01 · Record confirmation, UTC start and host UID, booking/calendar/participant/task IDs. Record expected fixture notification rows as queued/delivered to an approved sink or suppressed by preview controls, as applicable.

### CAL-01 · Check the same booking in the calendar and appointment board

In the advocate context and Justyn fixture context, choose Week at `#calendar-view-week`. Find `BOOKING_A_ID` in the appointment list and toggle `#calendar-board-toggle`. Find the same booking under Scheduled at `#team-calendar-column-scheduled` and verify no duplicate in either representation.

Evidence CAL-01 · Record both role outcomes, calendar ID and Scheduled column observation.

### BOOK-02 · Reject a stale competing booking

Confirm from the still-open second tab holding `SLOT_THREE_WAY`. Expect the unavailable or just-taken feedback and refreshed availability. Compare booking, participant, calendar and follow-up counts with BOOK-01.

Evidence BOOK-02 · Record the rejection and unchanged four counts. Database simultaneous request proof belongs in the separate local results and does not replace this step.

### BOOK-03 · Book the other seeded purposes

As `ADVOCATE_A_UID`, select `PURPOSE_MEET` and First available and confirm a returned `SLOT_MEET` with `CLIENT_A`. Book `PURPOSE_CONSULT` against returned `SLOT_CONSULT`, with named host `ELLE_FIXTURE_UID`. As `ADVOCATE_B_UID`, book a separate private fixture appointment for `CLIENT_B` at `SLOT_B` to use in RLS-03. Confirm that each has its own calendar entry, participants and purpose-defined follow-ups.

Evidence BOOK-03 · Record the three booking IDs, host/start selections, calendar and task IDs and confirmation outcomes.

### FOUNDER-03 · Warn before conflicting availability changes

As `JUSTYN_FIXTURE_UID`, reduce or close the saved availability containing `SLOT_THREE_WAY`. Verify `#staff-scheduling-conflict-list` identifies `CLIENT_A` or its unambiguous booking title. Back out and verify `BOOKING_A_ID` is unchanged. If confirming a configuration-only change explicitly, verify the booking still retains its original time and status.

Evidence FOUNDER-03 · Record the warning label, booking ID and before/after scheduled timestamp and status.

### WORK-01 · Assign a task and verify combined My Work

As staff, open Project Task Board at `#project-task-board`, create `TASK_TITLE`, assign it to `ADVOCATE_A_UID` and set its due date to `D`. Confirm it appears in To Do, move it to In Progress, and confirm the due date and assignee. As Advocate A, open My Work with `#work-tab-mine` and verify in `#work-desk-list` that `TASK_TITLE` and the BOOK-01 follow-up appear together with Project task and Booking follow-up source labels.

Evidence WORK-01 · Record project task ID, assignee UID, due date, moved column, booking follow-up ID and both source labels.

### RLS-03 · Verify cross-advocate appointment and task isolation

As Advocate A, verify their own calendar rows remain visible and the private `BOOKING_B_ID` is absent from list and board. As Advocate B, verify their own booking and no access to `BOOKING_A_ID` or Advocate A's project task. Confirm documented API reads enforce the same scope independently of UI. Confirm Advocate A can see the participant fixture `PARTICIPANT_FIXTURE_BOOKING_ID`.

Evidence RLS-03 · Record own, participant, cross-advocate booking and cross-advocate task checks by actor UID and record ID.

### CLOSE-01 · Record and close the fixture run

Capture the named evidence above, verify the scheduled booking and task counts match the expected fixture changes, and sign out all contexts. Preserve redacted evidence and audit IDs. State which synthetic rows the run created or changed in the approved project.

Evidence CLOSE-01 · Record run ID, pass/fail per step, fixture row IDs and any outstanding proof with its engineering owner.
