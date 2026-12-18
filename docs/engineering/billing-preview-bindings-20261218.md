# Billing preview configuration and checks

The December 18 walk used PR #350 at `4c127fc`. Its [billing wrapper](../../netlify/nmi-billing-preview-functions/_shared/environment.mts) translated the shared NMI names to a separate set of billing credentials. Both payment requests and webhooks passed through that translation. Even invoice listing, which can run without gateway credentials, required the dedicated database bindings.

## Contract for the corrected preview

Use the same `RVA_NMI_SANDBOX_` credentials for checkout, enrollment, subscriptions, invoice payments, authorization holds and webhooks. Unifying names in code is preferable to duplicating secrets in Netlify. A partial set, a legacy credential or a generic approval cannot authorize a charge. The provider transport allows the NMI sandbox only. Never print environment values or include server credentials in a build.

| Deploy Preview variables | Scope | Requirement |
| --- | --- | --- |
| `RVA_BILLING_PREVIEW_REVIEW_ID`, `RVA_BILLING_PREVIEW_SUPABASE_URL`, `RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY` | Builds and Functions | Match the [base review and dedicated TEST project](../../config/nmi-billing-preview.json). Keep base review 336 for acceptance review 350. |
| `RVA_BILLING_PREVIEW_SUPABASE_SERVICE_ROLE_KEY` | Functions | Only the billing TEST project's server credential can initialize the Functions. |
| `RVA_BILLING_PREVIEW_RECIPIENTS`, `RVA_PAYMENTS_PREVIEW_ORIGINS` | Functions | Include each approved test address and the exact review alias in their respective lists. |
| `RVA_PAYMENTS_ENABLED`, `RVA_PAYMENTS_MODE`, `RVA_PAYMENT_GATEWAY` | Functions | Require enabled payments, sandbox mode and NMI. |
| `RVA_BILLING_NMI_SANDBOX_APPROVED`, `RVA_NMI_SANDBOX_MERCHANT_ID` | Functions | Explicit billing approval and designated TEST merchant 1376550. |
| `RVA_NMI_SANDBOX_API_KEY`, `RVA_NMI_SANDBOX_TOKENIZATION_KEY`, `RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY`, `RVA_NMI_SANDBOX_CAD_PROCESSOR_ID` | Functions | Require all four for the same TEST merchant. Live and USD fields stay inaccessible. |
| `RVA_BILLING_PREVIEW_RESEND_API_KEY`, `RVA_BILLING_PREVIEW_RESEND_FROM` | Functions | Dedicated invoice and receipt delivery. |
| `RVA_BILLING_PREVIEW_WORKER_TOKEN` | Functions | Manual renewal only. Never run a renewal as a readiness check. |

## Check initialization without submitting a payment

After binding changes, build the corrected commit on the existing #350 review branch. The [build receipt](https://deploy-preview-350--revitalizedacademy.netlify.app/nmi-billing-preview-build.json) must match the commit, dedicated project and sandbox host. Confirm the deploy is unpublished. Staff access and invitations require the #350 origin. An ordinary review of the correction alone does not serve the payment functions.

Use anonymous GETs on that alias. The expected statuses below are covered by [the binding tests](../../tests/nmi-billing-preview.cjs).

| Configuration | `/api/payments/summary` | `/api/payments/staff-invoice-list` | `/api/payments/nmi-webhook` |
| --- | ---: | ---: | ---: |
| Missing dedicated database key | 503 | 503 | 503 |
| Database bound, incomplete NMI configuration | 503 | 403 | 503 |
| All initialization checks pass | 403 | 403 | 405 |

The final row proves only that an invalid method reaches the request guards. Check signed-in scope, consent, tokenization, delivery, ledger and gateway outcomes separately. A settled refund, an unsettled sale void and an authorization release need distinct original transactions. USD acceptance also needs an eligible TEST route and price plus reviewed changes to the CAD-only preview and database constraints.

Run the focused offline regression suite with `node --test tests/nmi-billing-preview.cjs tests/billing-test-holds.cjs tests/billing-invoice-series.cjs tests/billing-round4-privacy.cjs`. See the [Round 3 verification](billing-round3-verification.md) for fixture boundaries and signed event checks.
