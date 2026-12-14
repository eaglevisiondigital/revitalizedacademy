# Staff Portal acceptance report · December 12, 2026

**A–E passed in signed-in Chromium sessions on isolated TEST records.** All saves below used local fixtures. This report separates synthetic acceptance from the subsequent read-only production checks.

| Item | Result | Observed after a fresh read |
| --- | --- | --- |
| A · Enrollment | PASS | All five programs saved and reopened with their own plan. |
| B · Manage Programs | PASS | The Owner changed the TEST price from $125.00 to $139.25. The Admin had no edit control and a direct write failed. |
| C · People | PASS | Michael Painter returned exactly one synthetic match despite two partial matches. |
| D · Banner | PASS | The false positive disappeared. The correctly enrolled member retained the active message. |
| E · Package copy | PASS | The saved description and ordered inclusions survived a reload, displayed in enrollment and on the assigned member’s page, and resisted an unauthorized write. |

## Test setup

The preview served a built, allowlisted Staff Portal at `http://127.0.0.1:3098/portal/`. TEST Owner and TEST Admin signed in through the portal with local Supabase Auth. Password sign-in returned HTTP 200. The browser used the resulting sessions against PostgREST with database authorization and RLS on PostgreSQL 17.12. External browser traffic was blocked. Unrelated hosted services, including payment lists, were unavailable in this environment. These results cover the listed workflows.

The baseline was `7e67ba0`. The comparison used synthetic records and the same local catalog with the five program configurations from the order, plus an editable TEST Program. All names and addresses in the evidence belong to fixtures. The assessment on the synthetic Michael Painter was complete. His starting country was blank and he had no activation or entitlements.

[Browser readbacks](browser-readbacks.json) include the actual option labels, values and disabled flags, save responses, reopened summaries, both staff roles, search controls and the banner text before and after. [Package and country readbacks](package-readbacks.json) cover the added controls, the assigned member, public pages and a second independent run on fresh TEST fixtures. The latter used the portal and member bundles built against the locked production assets. Other hosted-only modules were absent locally. Each picker row records the label, submitted value and disabled flag in that order.

## A · Assign a program and plan — PASS

The earlier `production_client_plan_options` raised an error when it could not resolve a country. That rejected the entire enrollment load. Even with a supported country, the query was limited to Holistic Foundations. Its options came from product plans and market prices. The count of recurring subscriptions did not drive the picker.

1. **PASS** — In People, open the synthetic Michael Painter and select **Start Enrollment / Choose Program**. With the country missing, the form showed [the country step](A-country.png), hid the plan controls and disabled Save Enrollment.
2. **PASS** — Select Canada. In the [read-only preview](A-preview.png), the only RPC was `preview_enrollment_plans` (HTTP 200). All three plans loaded. Save Enrollment stayed disabled. The database test compared the entire contact before and after previewing CA, US and GB and confirmed no activation was created. Saving the country rechecks current market availability.
3. **PASS** — On the synthetic record only, click **Save Country**. The update returned HTTP 204. The form loaded the program list and country-specific plans without leaving the drawer. The record reopened with country `CA`.
4. **PASS** — Choose Holistic Foundations. Read all three native Plan options in the browser. The annual option was visible and disabled for this new member. Selecting the three-month plan showed a CAD 267 minimum.

   | Plan label | Canadian terms | Selectable |
   | --- | --- | --- |
   | Holistic Foundations Monthly Flex | CAD 100/month | Yes |
   | Holistic Foundations 3-Month Commitment | CAD 89/month | Yes |
   | Established Member Annual | CAD 948/year | No, eligibility required |

5. **PASS** — Choose [Holistic Foundations 3-Month Commitment](A-plan.png) and click **Save Enrollment**. The response was HTTP 200 with activation `0b4db295-d25e-47e2-946f-bf356b2d30ac`, plan `holistic_foundations_3_month`, currency CAD and 8,900 cents.
6. **PASS** — Reload the page, search again and reopen the record. The state RPC returned the same activation, plan and price. [The reopened drawer](A-after.png) showed pending membership, onboarding access, an unsent agreement and payment awaiting confirmation. The payment-link button was disabled. A second missing-country test on TEST Missing reproduced this sequence.
7. **PASS** — On a separate TEST client, choose each remaining program, choose its one available option, save, reload and reopen before continuing. Each save and fresh read returned HTTP 200. All four used the same pending activation `997cdd92-8935-462a-b8c0-79b1ed17b51d`. Changing the selection replaced the draft without creating a duplicate.

   | Program | Saved and reopened option | Payment |
   | --- | --- | --- |
   | Vitality Accelerator Cohort | One time · $1,000 | Not configured |
   | Vitality Accelerator | One time · $2,000 | Not configured |
   | 6-Month Intensive | Price discussed with coach | Not configured |
   | 12-Month Intensive | Price discussed with coach | Not configured |

8. **PASS** — Check the database after the browser runs. All three TEST assignments had matching activation and membership snapshots. Each had zero agreements, payment requests and payments. No new access was activated.

Active programs without a priced market plan use catalog options for assignment only. The snapshot retains the selected program and billing terms. It supplies no processor route or payment-plan ID. A coach quote has no charge amount. Existing price, eligibility, agreement and payment gates remain in force. Only unissued pending terms can change.

## B · Edit programs as Owner — PASS

1. **PASS** — In Team, inspect Manage Programs for [TEST Owner](B-permission-Owner.png) and [TEST Admin](B-permission-Admin.png). Both controls showed Inherited. The Owner default was Allowed and the Admin default was Denied. The role table also denied Coach, Financial and Support by default.
2. **PASS** — Open Programs, click **Edit Program** for each fixture and compare the actual form values before canceling. All five were Active. The existing name, type, duration, billing mode and prices loaded unchanged.

   | Program | Type | Duration | Catalog terms |
   | --- | --- | --- | --- |
   | [Holistic Foundations](B-foundations.png) | Membership | 6 months | Recurring · $25/week or $89/month |
   | Vitality Accelerator Cohort | Group coaching | 40 days | One time · $1,000 |
   | Vitality Accelerator | Private coaching | 40 days | One time · $2,000 |
   | 6-Month Intensive | Private coaching | 6 months | Discussed with coach |
   | 12-Month Intensive | Private coaching | 12 months | Discussed with coach |

3. **PASS** — Edit only [TEST Program](B-before.png). Change its one-time price from $125.00 to $139.25 and click **Save Program**. The update returned HTTP 200 with `one_time_cents = 13925`. The audit row recorded 12,500 → 13,925 cents for `programs.manage`.
4. **PASS** — Reload Programs and [reopen the editor](B-after.png). It showed $139.25, 40 days, Private Coaching and Active. The enrollment option for TEST Program also displayed $139.25. Catalog edits leave existing enrollments and separately approved payment rates intact.
5. **PASS** — Sign in separately as TEST Admin. There were zero Edit Program buttons. Calling the update RPC against TEST Program returned HTTP 403, SQLSTATE `42501`, “Manage Programs permission required.”

## C · Search People by full name — PASS

1. **FAIL before** — The original search looked for the whole string in one field. Searching Michael Painter returned zero rows.
2. **PASS** — With the same dataset, search Michael and Painter separately. Each returned two rows, including a different partial match. Michael Unknown returned zero.
3. **PASS** — Search [Michael Painter](C-search.png). The directory and the authenticated query both returned one row, `test-client-01@example.invalid`. Reversing the words and varying case and spacing also returned just that row. Every name token must match across first and last name.

## D · Reconcile the banner with the record — PASS

The previous banner relied on activation readiness (`ready_for_access`) and `member_access`. These can remain true even when the enrollment workflow is missing. A failed load could also leave stale text. The corrected banner checks the enrollment status used by the Journey card, from `workflow_records`, plus the current activation, account claim, active membership, access and active entitlements for that membership. Switching records clears stale results.

1. In the baseline session open TEST Mismatch, then TEST Active. Record the banner, Journey enrollment status and included feature count. Both fixtures had positive readiness and active access from local agreement and simulated payment fixtures.
2. Open the same two records on the updated preview. Compare each result with the journey and membership entitlement queries. The underlying fixtures did not change.

| TEST record | Journey and active entitlements | Baseline | Updated |
| --- | --- | --- | --- |
| TEST Mismatch | [Not Started](after-mismatch-contact-journey-grid.png) · [0](after-mismatch-client-entitlement-count.png) | [FAIL · Reported complete and active](before-mismatch-lifecycle-next.png) | [PASS · Enrollment not started. Review the journey and membership before confirming access.](after-mismatch-client-lifecycle-section.png) |
| TEST Active | [Completed, 100%](after-active-contact-journey-grid.png) · [7](after-active-client-entitlement-count.png) | [PASS · Correct active banner](before-active-lifecycle-next.png) | [PASS · Enrollment is complete and member access is active.](after-active-client-lifecycle-section.png) |

## E · Description and what’s included — PASS

1. **PASS** — Sign in as TEST Owner. Open each of the five program editors. Existing descriptions loaded and the ordered lists contained 11, 5, 7, 8 and 7 items respectively, in the order shown in B. The editable TEST Program started with “Coaching program”, no inclusions, 40 days and a $139.25 one-time price.
2. **PASS** — Enter “TEST coaching package for a guided 40-day start.” and three separate lines, “Kickoff session”, “Weekly progress review” and “Personalized closing checklist”. Save Program returned HTTP 200 with that text and an ordered three-element array. The price remained 13,925 cents.
3. **PASS** — Reload the page. Verify the [program card](E-card.png) and [reopened editor](E-editor.png) both contain the saved copy in order. The duration and billing terms are unchanged.
4. **PASS** — On `test-client-04@example.invalid`, select TEST Program in [Start Enrollment](E-picker.png). Check all four strings, save the pending assignment (HTTP 200), reload People and verify the [enrollment summary](E-enrollment.png).
5. **PASS** — Sign in as TEST Admin without Manage Programs. Count zero Edit Program controls. Submit replacement text and one inclusion directly to the RPC on TEST Program. It returned HTTP 403, SQLSTATE `42501`, “Manage Programs permission required.”
6. **PASS** — Sign in as the assigned TEST member after the denial. Verify the [client-facing program](E-member.png) and reload. Both reads matched the Owner’s text and ordering. The fresh `my_program_packages` response was HTTP 200.
7. **PASS** — On a separate local TEST Accelerator fixture with a public program code, save “TEST package with hands-on coaching.”, “TEST launch call” and “TEST private check-ins”. Both the Plans page and enrollment comparison loaded the same description and ordered items from `public_program_packages` (HTTP 200). The private TEST Program was absent from that response.

The public endpoint exposes only copy for the four active public offerings. Signed-in members can read their own assigned copy. Editing these lists does not grant entitlements, change price schedules or send a message.

## Regression checks and limits

- **PASS** — `npm test` passed 89 checks. Office recovery passed 104, client lifecycle 19, pricing v2 7 and portal 27. All 124 JavaScript files passed syntax checks.
- **PASS** — 447 backend tests in disposable databases with UTC sessions. The runner restored 34 production-schema migrations and 36 preview migrations locally. Coverage includes authorization, scope, denied overrides, direct writes, eligibility, expired product handling, protected access, audit, pending reassignment and issued-term locks.
- **PASS** — 37 browser fixture checks at 1440, 768 and 390 pixels. No stylesheet or theme changed.
- **PASS** — The release builder verified all 12 original files against the current 708-file deployment. It produced 12 replacements and one new public script. Seven build checks covered exact hashes, reproducibility, invalid inputs, preserved portal and member logic, enrollment intervals and public script ordering.
- **Limited** — Direct frozen Deno runs could not download the JSR manifest. An external, temporary import map used the repository's local Edge runtime declarations. Type checking and all 78 Edge tests passed with that substitution. The lockfile and Edge code are unchanged.
- **Baseline failures** — The existing fourth-month CAD prepayment assertion failed in America/Chicago on both the base and candidate. It passed in UTC. The optional beta runtime suite had the same nine failures on both versions (14 of 23 passed), involving a missing member script and old staff-session fixtures.
