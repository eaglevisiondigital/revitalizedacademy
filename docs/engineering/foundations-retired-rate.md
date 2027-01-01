# Retired Foundations checkout rate

The old three-month code also represented a retired monthly installment. Staff could still see that rate, open a new request dialog and recover a link. The historical checkout displayed it again as a current monthly payment. The sandbox handler accepted it for new enrollment. The current offer charges the full $267 every three months.

The portal now identifies the retired offer, withholds the quote and recovery action, and directs staff to review saved terms. The member page and checkout withhold the retired price and card controls. The payment handler checks current pricing before staff issuance and refuses the retired recurring amount before a new sale. Paid amounts, settled history, existing signed documents and the ability to cancel recurring payments remain intact. No recurring schedule, signed contract or historical payment was changed.

## Local evidence

These checks run on the individual patch. The separate dual-market and signup changes refresh the checkout and onboarding script versions in the combined release.

```text
node --test tests/checkout-nmi-only.cjs tests/portal-nmi-only.cjs tests/foundations-handoff.test.mjs tests/production-client-lifecycle.cjs tests/production-billing.test.mjs tests/payments-v1.test.mjs
tests 147   pass 147   fail 0   skipped 0

npm run test:payments
tests 134   pass 134   fail 0   skipped 0
```

These local checks include CAD and USD rejection, a retired unpaid statement, a settled historical payment with working cancellation control, and the four supported amounts. The tests use simulated external services. The actual deployed catalog, existing subscriptions and live payer behavior require separate verification.
