# Early member access

In the client's record open **Enrollment adjustments**, choose the enrollment and select **Early member access**. Review the proposed grant or revocation, enter the reason, and confirm. Staff need the existing scoped owner or administrator finance and membership override permissions. The account must already be verified, claimed, and linked to this membership. Resolve missing identity, multiple signers, dependent, household or administrative restrictions first.

A grant opens the member app while either the agreement or payment remains outstanding. It records no money, card, signature or waiver. The exception ends when the ordinary agreement and payment checks pass or an authorized staff member revokes it. A later reversal rechecks normal access. Never enter a second receipt to repair a display error.

## Local verification

Run `node scripts/test-payment-database.cjs tests/backend/enrollment-order.test.cjs` on the disposable PostgreSQL 17 cluster and `node --test tests/enrollment-early-access.test.mjs` for the portal controls. Each database case rolls back. Each offer and currency exercises six orderings. A means early staff access when either requirement is pending and normal activation when both are complete. S means a member's signed agreement. P means a previously collected external payment recorded by staff.

The regular coaching schedule and agreement templates are fictional. These tests prove ordering, the member gate, and credit reversal and restoration in the recovered schema. They provide no evidence of a particular hosted contract or customer payment. Apply only after the staff finance journal and enrollment payment summary migrations have been reviewed together. Confirm target function definitions, existing role permissions and household rules before release.
