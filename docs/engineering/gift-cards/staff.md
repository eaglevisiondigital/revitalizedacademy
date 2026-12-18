# Staff gift cards · TEST preview

Open **Billing & Agreements → Gift cards** at `/portal/#billing`. Access requires an active owner, admin or financial role, completed or waived onboarding, all-contact scope and both `finance.view` and `finance.manage`. The server verifies the signed-in user. The database rechecks access and records the actor for each operation.

## Working with a card

- **Sell a card** through **Open purchase page**. Use **Issue a card** only for complimentary gifts. Choose USD or CAD, enter $10–$1,000, an approved TEST recipient, an optional message and a required internal reason. Select **Issue and email card**. If the result is uncertain, search before issuing again.
- **Find a card** by its last four characters, buyer or recipient. Filter by status and choose **View ledger** to see amounts, balances, references, actors and reasons.
- **Resend delivery email** sends a replacement code to the original recipient. The previous code stops working immediately, even if delivery fails. The balance stays unchanged. If another staff member has already resent the card, select **Refresh ledger** and review the change before sending again.
- **Void card** requires a reason and confirmation. It permanently removes the remaining balance without a cash refund. Resending and voiding require an active card with no payment in progress.

## Local verification

Chromium ran the built portal against the gift card API and disposable PostgreSQL. Authentication used synthetic accounts. The test intercepted all four emails.

| Viewport | Manual issue | After resend | After void | Evidence |
| --- | ---: | ---: | ---: | --- |
| 1440 px | CAD 267 | CAD 267 | CAD 0 | [Issue form](staff-issue.png) |
| 390 px | USD 267 | USD 267 | USD 0 | [Voided ledger](staff-void.png) |

Both runs verified search, a changed code hash, the staff audit and two ledger entries with the same actor and the reasons “Winter giveaway” and “Cancelled giveaway”. After sign-out, the member saw no gift card controls. The API denied member access with HTTP 403.

All seven [staff tests](../../../tests/gift-card-staff.test.mjs) passed with `node --test tests/gift-card-staff.test.mjs`. The [database concurrency test](../../../tests/backend/gift-card-ledger.test.cjs) confirmed that two simultaneous resends from the same view produce only one replacement code. Hosted sign-in and inbox delivery remain unverified.
