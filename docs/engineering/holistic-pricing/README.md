# Holistic Foundations pricing review

December 21, 2026 · Base `4f6f42a` · Review branch `codex/holistic-pricing-20261221`

**Advertised offer** — $99/month with a 3-month minimum. $267 for 3 months paid up front, $474 for 6 months or $828 for 12 months. The dollar amounts are the same in CAD and USD. The offer has no weekly or monthly-equivalent prices.

## Monthly plan correction

The [branch migration](../../../supabase/migrations/20261221144437_holistic_foundations_monthly_minimum.sql) changes two fields in `public.program_product_plans` for `holistic_foundations_monthly_99`. The before values come from a read-only catalog check. The after values were verified in a disposable database. No migration has been applied to production.

| Field | Before | After migration |
| --- | --- | --- |
| `minimum_commitment_months` | 1 month | 3 months |
| `minimum_contract_amount_cents` | 9900 ($99) | 29700 ($297) |

The monthly commitment is three payments of $99. The $267 prepaid offer belongs to `holistic_foundations_3_month`. The monthly minimum went directly from $99 to $297 on this branch. All tier prices and other plan fields stay unchanged.

The separate program-wide `program_catalog.default_commitment_months` remains 1. Existing enrollments and signed agreements retain their saved terms. When those terms differ, the display identifies the saved minimum and the agreement form warns staff.

The four effective CAD and USD `program_plan_prices` amounts match the request. The product cadence field says monthly on all four. The charge periods in the price metadata are 1, 3, 6 and 12 months. The three-month product description still mentions month-to-month continuation, so the picker uses the period of the selected charge. The older CAD and USD $89 rows for `holistic_foundations_3_month` fall outside the current effective window. Historical amounts, other markets and separate legacy products have not been repriced.

## Before and after

The public wording below comes from read-only page requests. Signed-in examples trace the published scripts and their data sources. Tests used synthetic records. No client account was opened. The after column describes the review branch.

| Surface | Before | After | Source |
| --- | --- | --- | --- |
| [Plans](https://revitalizedacademy.com/plans#holistic-foundations) headline and badge | “$89 / month (default)” and “$267 three-month minimum” | “$99/month with a 3-month minimum” and “3-month minimum” | Page copy in `plans.html` |
| Plans card and expanded Billing | “Or pay $267 at signup for the first three months, then $89/month.” Both choices had a $267 minimum. | All four advertised options above, with the $267 up-front payment separate from monthly billing | Page copy in `plans.html` |
| Plans Quick compare | “$89/month (default) or $267 for the first three months, then $89/month” | All four options and the three-month minimum | Page copy in `plans.html` |
| [Enrollment](https://revitalizedacademy.com/enroll?plan=holistic-foundations) radio | Live “Choose a billing tier below.” Git showed the $89 default and continuation. | Full advertised offer | Page copy in `enroll.html` |
| Enrollment tier selector | Live “$99/month · $99 billed monthly”, then $89, $79 and $69 monthly equivalents next to the three totals. Missing from Git. | “$99/month (3-month minimum)”, “$267 for 3 months paid up front”, “$474 for 6 months”, “$828 for 12 months” | Live select restored in `enroll.html`. The four option values and deployed `js/enrollment83-bridge.js` are unchanged from the pinned site. |
| Enrollment comparison dialog | “$89/month by default” and $267 at signup, then $89/month | Reads the same four options as the radio | `js/enrollment88-family.js` uses the radio copy. Package data supplies benefits and descriptions. |
| Member entry and onboarding payment card | Live “CAD 267.00 / 3 months · CA$89.00/month equivalent”. Git could say “CAD 267.00 / month” and describe monthly billing. | “CAD 267.00 for 3 months paid up front”. The other totals show 6 or 12 months. The $99 label includes the advertised minimum and identifies any different saved term. | `member/onboarding/onboarding.js` uses `my_onboarding_context` on both member routes. The checkout note uses the selected period. |
| Member Account → Billing → Current plan | Saved plan name plus “per month” when the returned interval count defaulted to one | Full amount and period for the selected Foundations tier, even when the interval count defaults to one | `member/billing.js` reads `get_my_member_billing`. The published Account shell is separate from the branch preview. |
| Staff Programs card | “$99/month”, “Recurring”, “1 Month” from the catalog. Older catalog fields could also print a weekly price. | $99/month, 3-month minimum and the three full-term totals | `portal/portal-programs.js` displays the advertised offer. Edit Program identifies the raw catalog fields and preserves their values. |
| Staff enrollment, country preview, plan details and saved Billing | A $99 option could say “flexible”. The multi-month options divided the amount, e.g. “$89.00/month · $267.00 every 3 months”. | The four current options appear in term order with no divided rates. Saved terms come from the snapshot. Staff see a discrepancy when a different minimum is returned. | `portal/portal-client-lifecycle.js` uses market plan options, preview and enrollment state. Selection and eligibility are unchanged. |
| Staff client overview and Action Center | “Monthly · [amount]” or a Monthly choice beside a full-period amount | Membership shows the selected term. The read-only activation choice names the period and points to the saved commitment if it differs. | `portal-client-foundation.js` and `portal-action-center.js` read membership and activation records. |
| Staff Billing Operations, Manage Billing and plan selector | “[amount] · Monthly” or “[amount] / Monthly” | Term-specific labels. Each billing panel now updates its own summary. | `portal-billing.js` and `portal-client-billing.js` read `admin_billing_overview` and `billing_plans`. No active Foundations billing-plan row was found in the catalog check. |
| Staff request history and creation dialog | “Total” with a /month suffix, “Monthly payment”, “Monthly recurring” and monthly authorization wording even for a period total | Full period in the ledger, “Amount for 3 months paid up front” and “Every 3 months” for the $267 option, with corresponding captions for 6 and 12 months | `portal-payment-requests.js` formats request summaries and the current activation. Input values and submission code are unchanged. |
| Private checkout summary and option labels | “CAD 267.00 per 3 months” already used the right period. The monthly rate lacked an explicit minimum in the summary. A legacy option repeated a default and then-monthly rate. | Selected amount and term, with “paid up front” for $267. Older requests keep their recorded charge, schedule and authorization. | `pay/payment.js` displays the request summary. The field `monthly_amount_cents` can hold a whole period. No changes to processing, consent, schedules or checkout actions. |
| Staff agreement prefill and appendix | Git could fill both monthly fields with a whole period. The published form already had a separate interval field. The monthly product can prefill “Flexible monthly” from its one-month record. | Multi-month totals stay out of monthly fee fields. The appendix names the selected charge and period. The deployed per-period field is preserved. Conflicting saved terms produce a staff warning. | `portal-agreements.js` reads enrollment state. No agreement template, mapping, signed text or saved record changed. |

## Verification and boundaries

- The read-only review compared the public HTML and static scripts with Git and release 338. It checked pricing and term definitions without querying individual clients, transactions or agreements.
- The staging build was checked in offline Chromium at 320, 360, 390, 768 and 1440 pixels. The selector kept the original codes when switching programs. No forms were submitted.
- Automated fixtures cover the four tiers, legacy amounts, other programs, missing intervals, the saved one-month discrepancy, separate billing panels and blank monthly fields for period payments. The release tests exercise the pinned-file reconciliation. The four affected locked scripts were also checked against the release hashes and the generated JavaScript parsed successfully.
- The thank-you page, Journey, staff help, public question form and legal pages had no separate Foundations price. Invoice history, external payment schedules and signed documents reflect actual records. Coaching Membership is a separate product.
- The [database test](../../../tests/backend/holistic-foundations-monthly-minimum.test.cjs) compares the full plan, price and program records before and after the migration, repeats it and checks that unexpected terms are rejected.
- No production write, remote migration, deployment, merge, email, charge or client contact. No signed-in production acceptance or full private deployment snapshot was used.
