# RVA member enrollment · Round 1

December 14, 2026 • Fresh-client acceptance in an isolated preview of the production update

## Four-step journey

| Step | Result | Evidence |
| --- | --- | --- |
| 1. Open the invitation and create an account with email and password | **PASS** | [Invitation](01-invitation.png) · [Account page](01-account.png) · [Submission](02-check-email.png) |
| 2. Receive a branded ReVitalized Academy confirmation | **PASS** | [Received message with sender, subject, logo and confirmation button](03-received.png) |
| 3. Click Confirm My Email and arrive signed in | **PASS** | [Account email and Sign Out in a clean browser profile](04-logged-in.png) |
| 4. On that same page, find the correct pending agreement under Required Agreements and sign it | **PASS** | [Review and Sign](04-logged-in.png) · [Actual text, name and acceptance](05-review-and-sign.png) · [Mobile](10-mobile-sign.png) · [Database results](verified.json) |

The browser clicked the invitation, submitted an uppercase version of the invited address and closed the entire browser profile. A separate, empty profile opened the delivered confirmation. The confirmation carried the original invitation in its URL fragment. The page stripped the fragment, confirmed the account and used the resulting session to call the existing claim function. That function matches the verified email to the contact and profile before granting access to the agreement. No password prompt or second visit to the invitation was needed. Each of the three new accounts had one verified invitation claim. None needed an email-only exception. The funded account signed the assigned agreement once. The other two accounts remained pending for the pricing checks.

![Confirmation as received in the preview inbox](03-received.png)

![Signed-in landing page with the member's pending agreement](04-logged-in.png)

## Signing and return visits

**PASS.** The signature request used the ID and SHA-256 of the displayed agreement. The rendered text and signature record both matched `94bc6062c79432e305800d2bf3b8f754b13214ef33c1b1a5fbb5d49316e4978c`. This was a synthetic TEST agreement. No legal template, agreement content or signing procedure was edited.

The funded member reached [member home](07-member-home.png) at `/member/app/` immediately after signing. Revisiting `/member/onboarding/` returned the same session to [home](08-onboarding-revisit.png). A signed-out visit reached [member sign-in](08-member-login.png) at `/member/`, then home after login. Outstanding signatures and the existing payment and access checks still apply. The checkout agreement link opens the explicit agreement view so members can read signed terms.

## Branding and dashboards

**PASS in preview.** Both authorized dashboards revealed the original approved light PNG on emerald. Enrollment and signing used the approved dark PNG, cream header, off-white cards, gold rings in the emerald field and Noto Sans. Neither PNG changed.

| Dashboard | Reveal | After reveal |
| --- | --- | --- |
| Member | [Splash](06-member-splash.png) | [Member home](07-member-home.png) |
| Staff | [Desktop](staff-splash.png) · [Mobile](staff-mobile-splash.png) | [Desktop](staff-home.png) · [Mobile](staff-mobile-home.png) |

## Payment wording

**PASS.** The enrollment card and checkout show the amount for the billing period. No price, schedule, payment processor or charge changed.

| Billing period | Enrollment | Checkout on desktop and mobile |
| --- | --- | --- |
| Monthly | [CAD 99.00/month](09-monthly.png) | [Desktop](pricing-checkout-1m-1200.png) · [Mobile](pricing-checkout-1m-390.png) |
| Three months | [CAD 267.00 per 3 months](09-quarterly.png) | [Desktop](pricing-checkout-3m-1200.png) · [Mobile](pricing-checkout-3m-390.png) |
| Six months | CAD 474.00 per 6 months | [Desktop](pricing-checkout-6m-1200.png) · [Mobile](pricing-checkout-6m-390.png) |
| Twelve months | CAD 828.00 per 12 months | [Desktop](pricing-checkout-12m-1200.png) · [Mobile](pricing-checkout-12m-390.png) |

## Coverage and limits

- The isolated stack used Supabase Auth, PostgreSQL, PostgREST, the enrollment handler and Chromium. Mailpit captured the outbound messages in place of live Resend delivery. A test external receipt satisfied the existing funding requirement. Checkout used synthetic responses. No customer, mailbox provider or merchant transaction participated.
- Signup requires an active invitation matching the recipient. A [repeat signup with a different password](negative-chris.json) sent no confirmation, claimed no enrollment and issued no session. The server still checks the delivered assignment, recipient, identity, approval, expiry and link status. [Mismatched email and invalid invitation checks](no-match.json) created no accounts and sent no mail.
- The backend suite passed 464 tests in UTC, the production database time zone. The local Central time run exposed an unrelated installment assertion across daylight saving time. The regular suite passed 108 tests, the focused browser and lifecycle suites passed 39, and the Edge suite passed 20. JavaScript syntax checks passed for 136 files.
- The repository payment browser suite passed 129 checks against source. Its older assumptions about the number of summary calls and the first payment's authorization header differ from the locked release. With the locked behavior as the expectation, the same 100 customer checkout checks passed on the original and updated assets. The separate staff payment fixture also expects different province guidance, outside this release.
- Optional photo, intake, mission, dashboard summary and staff content or permission requests were unavailable in the isolated stack. Both dashboard access checks and the splash-to-dashboard transitions succeeded. These screenshots cover the enrollment journey and dashboard openings only.

## Release inputs

Build with `node scripts/build-member-flow.cjs <locked-static-root> <empty-overlay-directory>` using locked Netlify deploy `6b20113bcec25c0ef05dfee8`. The builder checks the eight source hashes before writing eight replacements and one new stylesheet. Keep the other 713 entries and the existing function bundles, routes, schedules, redirects and headers. This release requires no SQL, schema change or migration. It uses the existing `claim_onboarding_enrollment` and `my_onboarding_context` functions. The two Supabase functions are `member-enrollment-signup` and `client-lifecycle-delivery`.
