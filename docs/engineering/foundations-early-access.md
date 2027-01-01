# Payment after an early-access grant

The original self-service issuer required both a pending activation and a pending membership. An authorized staff member granting early access left the signed member unable to open checkout. The issuer now accepts the active state only for the verified subject of a current, explicit grant with active access and active membership. A signed agreement is still required. If staff recorded a receipt, credit, schedule or terms change, the original amount cannot be issued automatically.

The early-access proof requires the #480 finance journal and its test runner, the early-access extension and the [signup dependencies](foundations-signup.md). The checkout script leaves the pending path intact on installations without these extensions. Before a hosted handoff, verify the issuer and those migrations together.

## Local evidence

The integrated PostgreSQL 17 proof included the separate dual-market, renewal and signup changes, the financial agreement terms, and the #480 finance and early-access migrations. The local fixtures are documented in the signup and renewal checks.

```text
node scripts/test-payment-database.cjs tests/backend/foundations-{early-access,signup,renewals}.test.cjs
tests 41   pass 41   fail 0   skipped 0

node --test scripts/staging/invoice-db/foundations-checkout.test.mjs
standalone   tests 42   pass 42   fail 0   skipped 0
integrated   tests 51   pass 51   fail 0   skipped 0
```

The eight new CAD and USD cases each use the owner RPC to grant access before signature or payment. They verify that access is active while both obligations remain, refuse early checkout, sign the exact rendered hash, refuse reissue following an isolated partial credit, roll back the credit and collect the original payment through the real local checkout handler. Replaying the simulated outcome leaves one ledger row. The exception ends and ordinary access remains. These rollback-only tests use simulated Auth, synthetic contracts, in-process transport and simulated card responses. Hosted and live payer status remain unproven.
