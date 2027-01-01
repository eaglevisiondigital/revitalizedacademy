# Foundations checkout in Canada and the United States

Review candidate, January 1, 2027. No hosted changes or payment requests.

An eligible signed enrollment now leads to the same secure checkout flow in either market. Previously the member page rejected USD, the first USD card submission discarded the signed-in payer session, and the monthly price rule treated a one-month billing period as a one-month commitment. The reviewed SQL adds the three-payment minimum and checks the signed payer again when a payment is claimed. Each market must be independently available. The browser submits only the activation ID.

| Amount in CAD or USD | Billing interval | Minimum |
| --- | --- | --- |
| $99 | Monthly | Three months, $297 |
| $267 | Three months | $267 |
| $474 | Six months | $474 |
| $828 | Twelve months | $828 |

The billing scripts are forward review artifacts. Reconcile the target catalog with the reviewed Canadian enrollment release before installation. The agreement correction in `scripts/billing/foundations-cad-agreement.sql` and the new `scripts/billing/foundations-markets.sql` precede `scripts/billing/foundations-checkout.sql`. The latter retains a CAD-only default for the prior server caller. The price and signed-payer patches reject an unexpected routine definition. Preserve any newer controls during reconciliation. Confirm all eight current published agreement mappings, billing summaries and country requirements in TEST before release. This change does not update historic contracts, provision a merchant account, publish terms, or release a legal hold.

## Local checks

With repository and `scripts/staging/invoice-db` dependencies installed, Node 24 produced these results.

```text
node --test scripts/staging/invoice-db/foundations-checkout.test.mjs tests/production-billing.test.mjs tests/foundations-handoff.test.mjs tests/checkout-nmi-only.cjs
tests 136   pass 136   fail 0   skipped 0

npm run test:payments
tests 135   pass 135   fail 0   skipped 0
```

The in-memory PostgreSQL test uses synthetic signed records, the reviewed request issuer and isolated eligibility inputs. It creates and resumes one request per offer and market. It also checks rejection of unsigned, expired, inactive, mismatched and previously attempted checkouts. The browser tests use jsdom and synthetic sessions. They cover same-origin handoff, consent, both payer-authorized calls and return to enrollment. The handler tests intercept all external requests and simulate the first sale and stored-method response. These checks do not establish hosted activation, actual delivery, settlement or a live payer.
