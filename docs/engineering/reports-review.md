# Reports and People Directory · Items 8, 13 and 14

## Following a discrepancy

Open **Reports → Executive Pulse → Active members by plan**. The original header counted every active membership while the plan performance view listed only enabled programs. An active membership can outlive a program's availability for new enrollments.

The header, plan buttons and active counts in the program table now group the same visible `client_memberships` rows with `status = 'active'`. Each membership contributes once, including one on a disabled or unavailable program. The conversion funnel labels its separate count of unique contacts. Activity measures still come from the existing program performance view.

The discrepancy list names members on disabled or unavailable programs. It also marks possible test accounts using contact names, program codes and program names. This is a review hint. It cannot establish an account's purpose, and no account is excluded or modified.

## Opening records

- **Reports → Active Members** opens all active memberships. A plan button opens only that group. Names open authorized contact records. **Open in People** opens the same group as a directory filter. One contact may have multiple memberships.
- **People → Directory → Plan or course** filters independently by active plan membership or active and completed course enrollments. Search, sort, other filters and saved views still apply. Page counts represent people. The existing CSV export RPC does not support these two predicates, so the interface stops export when either is selected.
- **Reports → Stalled Journeys** uses the existing journey pipeline's active, stalled rows and displays the current step and due date.
- **Reports → Member check-ins** groups unique active contacts by whether they submitted within the past seven days. Drafts are excluded. The seven-day metric counts submissions, which can include more than one per contact. The unreviewed queue includes every visible submitted check-in without a review timestamp, including overdue reviews.

All reads use the signed-in user's existing policies. Directory names require CRM visibility and check-in details require coaching access. The report requests check-in dates and status only. No schema, permissions or data changes are required.

Run `node --test tests/reports-review.cjs tests/people-directory-search.cjs tests/post-logout-module-guards.cjs` for local regression coverage.
