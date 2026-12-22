# Synthetic Canadian enrollments on TEST preview 350

These three environment migrations were applied to the isolated billing project only. Keep them outside the default migration history. The issued version is a synthetic TEST record. No live templates, release gates or billing permissions are changed.

| File prefix | Recorded TEST migration | Purpose |
|---|---|---|
| 20261223004500 | 20261222233935 | Correct catalog defaults and publish a private election map for the two reserved contacts. |
| 20261223004600 | 20261222234328 | Restore the ordinary plan-save and no-mail assignment calls with the preapproved scope. |
| 20261223004700 | 20261222234428 | Distinguish unexpected delivery jobs from other safety failures during rollback. |

## Scope and use

The authenticated RPCs are for the single, time-limited TEST Administrator already bound to the two reserved contacts. Both contacts require a confirmed nonstaff test identity, a matching profile and a fixed option. Staff access remains suspended outside the transaction. No RPC extends the grant.

The two options use the same Canadian three-month catalog plan. The monthly rate is CA$99. CA$267 is the upfront amount for three months. The CA$99 Good Faith deposit is included in the first payment. It does not produce an extra charge. The dedicated TEST mapping does not publish a program-wide requirement or backfill other members.

Plan save uses the existing journey and membership foundation. The assignment is for the member account only. It requires an empty input object for the merge fields and an explicit false send flag. The server fills the approved terms. A status of sent with no sent time means assigned without email. Dedicated TEST payer notification preferences suppress onboarding emails and pushes. The in-account notice remains available.

[Verify the pending pair](ca-enrollment.sql) before the first acceptance. This read-only check deliberately stops if either signer has already acted. Never recreate an enrollment when that happens. Review existing records by their IDs. A successful read does not constitute consent, payment or permission to charge.

The normal primary signer must perform their own acceptance. The release does not waive signatures, bypass payment controls, grant paid access, provision a permit or enable collection.
