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
| `RVA_NMI_SANDBOX_API_KEY`, `RVA_NMI_SANDBOX_TOKENIZATION_KEY`, `RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY`, `RVA_NMI_SANDBOX_CAD_PROCESSOR_ID` | Functions | Require all four for the same TEST merchant. Live fields stay inaccessible. USD is disabled by default and requires the independent approval below. |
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

The final row proves only that an invalid method reaches the request guards. Check signed-in scope, consent, tokenization, delivery, ledger and gateway outcomes separately. A settled refund, an unsettled sale void and an authorization release need distinct original transactions. USD acceptance depends on the additional TEST-only controls below.

Run the focused offline regression suite with `node --test tests/nmi-billing-preview.cjs tests/billing-test-holds.cjs tests/billing-invoice-series.cjs tests/billing-round4-privacy.cjs`. See the [Round 3 verification](billing-round3-verification.md) for fixture boundaries and signed event checks.

## USD acceptance on #350 only

DT verified USD on TEST merchant 1376550, with Active Test processors `ccprocessora` (8548094) and `ccprocessorb` (8548095). The approved Ontario payer keeps Canadian billing details and the original CAD 89 monthly, three-month enrollment. Each one-time sandbox sale uses the [published USD 89 price](../HOLISTIC_FOUNDATIONS_PRICING_BILLING_ARCHITECTURE_V2_2026-10-10.md). Neither sale creates a subscription, establishes access, changes the agreement, or credits the CAD enrollment.

### Isolated configuration

1. Confirm the non-default billing branch `nqijwrtgnivvkocwqkmh` and review the [catalog](../../tests/preview/billing-336/catalog.sql) and migration ledger. Apply the [original USD migration](../../supabase/environment-migrations/billing-preview-336/20261218205416_rva_350_test_usd_sale.sql) only once on that branch. It created the sandbox-only route and an empty private approval table. The [rollback check](../../tests/preview/billing-336/usd-sale.sql) applies **only** at this stage, with an empty table.
2. The [Ontario follow-up](../../supabase/environment-migrations/billing-preview-336/20261218214740_rva_350_ontario_usd_cases.sql) replaces the original US contact requirement for these two cases. It selects exactly one approved, tagged synthetic payer and restricts the amount, currency, route and allowed operations. Never replay it or create another contact. Check the CAD enrollment, active mapping fingerprint, three sandbox constraints and disabled general payments after each step. Run the [Ontario test](../../tests/preview/billing-336/ontario-usd.sql) in a local disposable database only.
3. Set `RVA_BILLING_NMI_SANDBOX_USD_APPROVED=true` for Deploy Previews and Functions only. The exact #350 origin also requires the complete approved TEST merchant configuration. The [#350 configuration](../../config/nmi-billing-preview.json) selects `ccprocessora` for both cases. Other previews' processor settings cannot override that choice. Approval must be literal `true`, and a missing or unrecognized review selector disables USD. Keep the approved payer in the dedicated recipient list. Build the preview and verify its receipt and visible TEST label.

### Hosted evidence

Use separate verified member and Financial sessions. The administrator must assign the existing contact to the Financial actor with assigned scope and `crm.view`, `finance.view` and `finance.manage`. Claim the invitation through the signed-in onboarding flow. Keep tokens, payment links, session credentials and card details out of reports.

1. On #350, POST to `/api/payments/staff-checkout-safety` with the contact ID and currency USD. Require `checkout=test`. Repeat the currency-specific check before each financial operation. The portal's CAD check cannot establish USD readiness.
2. For the first sale POST `{"mode":"sandbox","contact_id":"<approved contact UUID>","nonce":"<fresh UUID>","test_case":"refund"}` to `/api/payments/staff-test-usd`. Verify TEST, the expected case, USD and 8900 cents. Open the one-hour private link in the payer session. Verify the terms, give one-time consent and submit one TEST token. Match the gateway processor, order, transaction, signed sale event, attempt and ledger. Reconcile uncertainty before doing anything else.
3. Require a settled original (`complete`) before a full refund. Use the scoped `/api/payments/staff-nmi-reverse` route with the original attempt ID, purpose and reason. For the separate void, issue a different link using `test_case=void` with a fresh nonce. Require its own successful sale still in `pendingsettlement`. Match each reversal to its original transaction, signed event and negative ledger entry. Never repeat an uncertain submission. Deactivate the private fixture when both cases have been reconciled.

## Canadian checkout and partner verification

On 2026-12-18 DT confirmed both CAD and USD under Added Currencies for Active Test processors 8548094 and 8548095 on TEST merchant 1376550. The #350 alias selects `ccprocessora` for CAD, independently of the USD switch. Keep all base billing bindings and sandbox checks. The existing CAD 89 monthly enrollment, with a minimum of CAD 267, is separate from one-off checkout. General payments remain disabled on both routes.

**Before submitting any TEST payment**, check delivery isolation in the [Sandbox Merchant Portal](https://docs.nmi.com/reference/overview). DT's readback of the nine event names covered the production hostname. That handler has no relay to the preview. The TEST subscription needs the matching preview signing key and the exact destination `https://deploy-preview-350--revitalizedacademy.netlify.app/api/payments/nmi-webhook`. Ensure the TEST merchant will not send these events to production. Keep the live merchant unchanged.

- The nine [transaction events](https://docs.nmi.com/reference/transaction-events) combine `transaction.sale`, `transaction.refund` and `transaction.void` with `success`, `failure` and `unknown`. The first real sandbox sale must produce a verified signature, event ID, provider transaction ID, matching attempt and signed ledger amount. A subscription list or HTTP acknowledgment alone is insufficient.
- For the separate CAD 1 hold and release, confirm `transaction.auth.success` in addition to `transaction.void.success`. Match both signed events to the same authorization. Keep this proof separate from the sale void.
- Use the active, assigned Financial session for `staff-checkout-safety` with the existing contact ID and CAD. Require `checkout=test`. Use **New one-off payment** for an independent CAD sale and **Send payment link** for its private checkout. Keep enrollment and member invoice checks separate. For each, verify consent, amount, payer, actual NMI outcome and signed events. Never issue a second payment when the original outcome is uncertain.

### Decline and retry

[NMI's sandbox guide](https://docs.nmi.com/docs/integration-guide-test-and-deploy#triggering-test-errors) specifies an amount below 1.00 for a decline. Its [Classic API example](https://docs.nmi.com/reference/transactions-processing.md) uses 0.50 for `CreditCardDecline`. Use a dedicated CAD 0.50 one-off fixture and a published sandbox test card for this trigger. No live account or per-transaction live test switch is involved. Record the actual [response](https://docs.nmi.com/reference/response-codes#payment-api---response) and matched attempt. Response 2 means decline. A fatal card error, duplicate or communication failure cannot be treated as an issuer decline.

The existing link fixes the amount. Another 0.50 attempt would repeat the trigger. Obtain a supported way for the same amount to succeed before retrying. Never reprice a request, change the amount in transit, record a different link as a retry or use the CAD 89 enrollment as a decline fixture. A pass needs a definitive failed attempt and a later successful attempt against the same request and installment, after reconciling uncertainty.

Offline tests, simulated notifications, method errors and session denials do not prove payment acceptance.

## Preview 350 billing delivery

In Deploy Previews Functions, keep the approved notification mailbox in `RVA_BILLING_PREVIEW_RECIPIENTS` alongside the other three proof addresses. Set `RVA_BILLING_PREVIEW_350_PAYER_EMAIL` to the existing confirmed Ontario payer identity. The payer must be absent from the delivery list. Neither value belongs in source, logs or client configuration.

On the exact #350 alias, the [delivery helper](../../netlify/nmi-billing-preview-functions/_shared/delivery.mts) checks both addresses against their approved digests. It uses the payer for the existing eligibility and database checks. It maps that identity to the approved mailbox only when submitting an invoice or receipt to Resend or an email field to sandbox NMI. If either side is missing or inconsistent, the mapped payer cannot check out. The three other TEST recipients retain their own destinations. The webhook receipt dispatcher uses the same rule. No payment, webhook signature, user or enrollment data is rewritten.

Use a fresh invoice for proof. Historical sends keep their stored payer snapshot. Verify the recipient and delivery event in Resend, since the invoice query reports the stored identity. Run `node --test tests/billing-preview-delivery.cjs tests/nmi-billing-preview.cjs` for the local checks. These checks do not establish hosted delivery or approval.
