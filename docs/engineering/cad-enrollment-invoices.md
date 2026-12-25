# Canadian enrollment invoices

In Staff Portal, open the contact, then **Invoices → Create enrollment invoice**. Review the saved plan and select **Create draft**. Sending remains an independent action. **Create invoice** still produces a custom one-time draft.

| Saved Holistic Foundations plan | Invoice amount | Covers | Minimum |
| --- | ---: | ---: | ---: |
| monthly_99 | CA$99 | 1 month | 3 months |
| 3_month | CA$267 | 3 months up front | 3 months |
| 6_month | CA$474 | 6 months | 6 months |
| annual | CA$828 | 12 months | 12 months |

The portal reads the enrollment through the signed-in staff session. The legacy lifecycle event and the Invoices button use the same dialog. The release builder takes the invoice module from the reviewed source so it cannot silently restore the old dialog from the locked inventory.

The enrollment variant of `POST /api/payments/staff-invoice-create` accepts only `contact_id`, `activation_id`, `plan_code` and `nonce`. The handler verifies the staff session and re-reads `production_client_enrollment_state` in that session. This read requires the existing Owner or Administrator access and contact scope. The plan, amount, interval and minimum must match the approved tier. Live Canadian checkout requires a signed agreement, so a waiver alone cannot issue an enrollment invoice. Refresh cached dialogs before issuing. A client cannot supply an amount, actor, mode or payment route.

The service-only `staff_create_cad_enrollment_invoice` procedure rechecks access, locks the activation and creates the linked request and invoice together. The nonce is also the invoice ID. Draft creation and delivery derive the same token hash for that ID and origin. Reuse the same nonce after a transport interruption. Review the list if the returned draft differs from the saved terms. No generic fallback, payment, email, new SQL or permission change is part of enrollment draft creation.

## Preview verification

Open the draft PR preview, select each price and choose **Create draft**. Each example uses a synthetic contact and shows the fields sent by the real invoice module. The static preview has no payment functions or outbound connections. The separate build test runs the dialog through the real payment handler with injected authentication and database responses. The deployment checks the hosted module and `/invoice-proof.json` against the exact build. This proves the UI and handler contract. Live database issuance and email delivery require separate verification.

Run `node --test tests/enrollment-invoice.test.mjs tests/release-338-assets.cjs` and `npm run test:payments` locally.
