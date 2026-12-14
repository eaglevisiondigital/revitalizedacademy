# Enrollment & Signature Center billing periods

## HHL Acceptance Test · 3-Month

**PASS.** The card shows **CAD 267.00 / 3 months** alongside **CA$89.00/month equivalent**. The checkout sentence says “quarterly billing terms.”

![HHL Acceptance Test enrollment card](quarterly-1152.png)

## Monthly

**PASS.** The monthly card shows **CAD 99.00 / month** and keeps “monthly billing terms.”

![Monthly preview enrollment card](monthly-1152.png)

## Ladder checks

| Plan | Card charge | Monthly equivalent | Screenshots |
| --- | --- | --- | --- |
| Monthly | CAD 99.00 / month | CA$99.00 | [Desktop](monthly-1152.png) · [Mobile](monthly-390.png) |
| Flex | CAD 100.00 / month | CA$100.00 | [Desktop](flex-1152.png) · [Mobile](flex-390.png) |
| 3-Month | CAD 267.00 / 3 months | CA$89.00 | [Desktop](quarterly-1152.png) · [Mobile](quarterly-390.png) |
| 6-Month | CAD 474.00 / 6 months | CA$79.00 | [Desktop](six-1152.png) · [Mobile](six-390.png) |
| Annual | CAD 828.00 / 12 months | CA$69.00 | [Desktop](annual-1152.png) · [Mobile](annual-390.png) |
| Established Member Annual | CAD 948.00 / 12 months, one payment with no automatic renewal | CA$79.00 | [Desktop](established-1152.png) · [Mobile](established-390.png) |

## How the cards were verified

The HHL screenshot renders the production test enrollment's read-only payment fields in an isolated browser. Its stored charge is 26,700 cents and its saved interval is three months. The browser received the same limited fields as the onboarding card, including the legacy “monthly” billing choice and no interval. The test used no member credentials or live session. The monthly screenshot used a signed-in, synthetic CAD 99.00 enrollment from the Round 1 preview database. The remaining four screenshots per viewport use catalog-based fixtures. The images show only the pricing card to keep account details private.

Replaying the HHL fields with the pre-Round 1 script reproduced both “CAD 267.00 / month” and “monthly billing terms.” The locked Round 1 script fetched during this check showed “CAD 267.00 per 3 months” and no equivalent rate. Which script the reporting browser loaded could not be determined. Both entry pages now request the new script version.

The display uses the billing interval when available. Older enrollment responses omit it, so the card recognizes the established Holistic Foundations charges. A legacy CAD 89.00 monthly installment with a three-month commitment remains monthly. The equivalent rate never enters a payment request.

The release changes only the shared enrollment script and its version reference in the two entry pages. It leaves the checkout page, agreement text, database, price catalog, schedules and payment processing untouched.
