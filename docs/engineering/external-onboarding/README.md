# Externally paid onboarding · TEST results for DT

**Fully hosted acceptance — FAIL.** All five steps passed in a signed-in Chromium run on December 13, 2026 UTC. Supabase preview hosted authentication. The candidate site, PostgREST and TEST database ran on loopback in an isolated cloud workspace. No hosted site and application database ran this combination. This is evidence for review only.

**Release boundary.** The production site lacks the external-payment and sign-in changes in [PR #329](https://github.com/eaglevisiondigital/revitalizedacademy/pull/329). The shared preview lacks the required #327, #329 and MK4 database changes. Upgrading it in place would replace billing and access functions used by other previews. No production changes, shared database migrations, payment calls, real client changes or outbound emails were made. The held PR #301 is unchanged.

## Five checks on one TEST contact

[Starting record](before.json) · [Selected browser requests](requests.json) · [Preview sign-ins and session check](hosted-auth.json) · [Final record](complete.json)

The [starting record](before.json) for TEST Brookfield has a verified, completed Adult Self Roadmap and no prior enrollment or intake. The same contact `625541b0-03c4-41f7-b60b-736aa42654b4` appears in every database read-back. Times below are UTC. The browser displayed December 12 in its local time zone.

| Step | Signed-in result | What the record and screen showed |
| --- | --- | --- |
| 1. Staff assignment | **PASS** | In `/portal/`, TEST Owner chose the [three-month commitment at CAD 89 monthly](screens/01-package.png), recorded [CAD 267 received externally](screens/02-external.png) and [assigned TEST-1 with email off](screens/03-terms.png). The [staff view](screens/04-assigned.png) and [saved record](assigned.json) showed $0.00 due, zero future installments and membership pending. The in-app state `sent` had zero invitation jobs. |
| 2. Sign-in gate | **PASS** | The verified member signed in at `/member/`. The [first account card](screens/05-login.png) was the expanded agreement. The browser checked for a signature form and the absence of both intake and payment links before signing. |
| 3. Signature and activation | **PASS** | At 02:04:43, [one acceptance matched the rendered SHA-256](signed.json) and membership and access became active. The [member screen](screens/06-activated.png) showed $0 due, intake and dashboard links. A later sign-in returned [paid access allowed](workspace.json) and opened [the workspace](screens/13-dashboard.png) at `/member/app/`. No payment requests, platform payments or processor transactions appeared. |
| 4. Intake and Roadmap deduplication | **PASS** | At `/member/intake/` the member saw [six carried answers](screens/07-carried.png). The test checked the name of every control across 39 pages against all 232 inputs. It [asked exactly 226 distinct questions](dedupe.json). Name, email, phone, referral, symptoms and bowel frequency were omitted. At 02:04:55 the [profile was complete](screens/08-intake.png) at revision 39, with none of the six keys copied into the direct answers. |
| 5. Staff and coach review | **PASS** | After separate sign-ins, TEST Owner saw [active access and locked terms](screens/09-staff.png), [one signed agreement](screens/10-signed.png) and [Intake complete](screens/11-owner.png). The assigned secondary TEST coach followed **Open intake** to `/member/intake/?coach#contact=625541b0-03c4-41f7-b60b-736aa42654b4` and [opened the saved profile](screens/12-review.png). The browser found the synthetic Roadmap concern and final health answer, with no unanswered labels. |

[All nine permission checks passed](permissions.json). The status call returned only completion and revision to the owner and assigned coach. The member, unassigned coach, coach lacking private-health permission, inactive coach, null target, anonymous role and service role were denied. The SQL checks rolled back all temporary permission changes. The coach link uses the contact fragment and MK4 rechecks access on every read.

## Agreement delivery

| Check | Result | Evidence |
| --- | --- | --- |
| Production configuration | **PASS** | [Production v9](email-probes.json) returned 200 for OPTIONS and 401 for an empty unauthenticated POST from the production origin. Inspection of the deployed handler and environment helper placed both configuration 503 paths before authentication. The December 7 configuration failure did not reproduce on production. |
| Shared preview delivery endpoint | **FAIL** | [Preview v3](email-probes.json) returned 503 on both calls with “Production lifecycle configuration required”. The guard remains in place. The probes used no recipient, agreement ID or credentials. No provider send or inbox receipt was tested. |
| Visible failure and recovery | **PASS** | [Portal regression](../../../tests/production-client-lifecycle.cjs) simulated an HTTP 503, an ambiguous queue result, a thrown error and provider acceptance. A saved assignment remains visible with the member sign-in route. The form blocks duplicate submission. A provider acknowledgement never claims inbox receipt. |

The first run exposed a second mail path. The ordinary program-update queue created an “Agreement ready to review” email even with the invitation checkbox off. The fix keeps the in-app notice and routes enrollment invitation email only through the explicit choice. In the final run, [assignment](assigned.json) created one in-app notice, zero generic ready emails and zero dedicated invitation jobs. [After signature](complete.json), four ordinary account and completion notifications remained queued in the isolated database. No worker dispatched them. The `delivery_jobs` field counts dedicated agreement jobs. The `notification_summary` field reports the separate queue.

## Repeating this test

1. Use a dedicated TEST preview with [#329](https://github.com/eaglevisiondigital/revitalizedacademy/pull/329) at `ee33c9f`, the existing MK4 intake release at `b085581`, and this branch's four forward migrations. Use a full verified #327 static snapshot with MK4 already present. Run `node scripts/prepare-enrollment-corrections.cjs LOCKED_STATIC_ROOT NEW_OVERLAY_DIR`. The [14 generated files](checksums.txt) matched across two builds. Apply them over the complete snapshot only. The overlay alone is incomplete.
2. Start with a labeled TEST contact, completed Roadmap, assigned coach, verified linked member account and a released synthetic contract with adjustable fields. In **People**, check the identity. Choose **Start Enrollment / Choose Program**, select the intended program and exact price and save. This run included two CAD prices for one plan code. The selected price was the monthly variant with a three-month minimum.
3. Select **Set Up External Payments**, enter the already received total once and verify $0 remaining with no schedule. Save, use **Prepare / Send Agreement**, check the terms, leave **Email agreement invitation now** off and select **Assign Agreement**. Check for an account or publication blocker. Sign in as the member, sign, finish intake, reopen the workspace and verify the staff and coach views listed above.
4. Confirm the acceptance hash, active membership and absence of payment requests and processor entries for the same TEST activation. Repeat the five checks on the hosted application and database before release. Confirm any optional mail path separately with an approved TEST recipient.

## Scope and limitations

- The synthetic CAD 267 package demonstrates a fixed-price commitment paid in full at setup. It makes no inference about any person's purchase or external receipts. The approved price and receipt remain in the history. Partial payments retain their schedules. Recording a payment here does not import Square activity.
- Read-only production catalog checks found both CAD 89 per month and CAD 267 every three months under the same plan code. The standard MK7 mapping has adjustable fees and an appendix. MK7-3-MONTH includes a fixed positive amount and is blocked for this use. The guard checks explicit amounts in template copy and special conditions. Review all legal wording, including amounts written out in words, before using a published template. No legal text or publication settings changed.
- Supabase preview authenticated three reserved TEST identities. All three have zero remaining sessions. Staff roles existed only in the disposable database. The local PostgREST instance verified the hosted JWTs against the preview signing keys. The database used PostgreSQL 17, repository migrations, the two MK4 migrations and a synthetic second price. A local runtime configuration routed authentication to preview and data requests to PostgREST. The [request counts](requests.json) cover the tested routes only and omit credentials and payloads.
- The TEST Roadmap used the Vitality save/resume and finalization functions with minimal synthetic answers. This run began with the completed record. It did not test public form entry, a new account invitation, a legal production agreement or live billing. The separate public enrollment form remained unsubmitted. Staff see this distinction alongside the signed agreement and active membership.
- The isolated snapshot lacked the coaching-file view and some dashboard, intake-summary and health APIs. The coaching-plan card could not load and several workspace widgets displayed unavailable. Additional recipe assets returned 404, the local proxy rejected unrelated staff/payment API calls, and the portal logged DOM errors during logout. The protected workspace opened, all five sign-outs returned 204, and the core calls in the table succeeded.

## Automated checks

See [verification results](verification.md) for suite counts, exclusions and the Deno declaration fallback.
