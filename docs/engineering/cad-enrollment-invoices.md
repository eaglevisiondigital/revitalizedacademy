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

The #455 preview builds a restricted Staff Portal at `/portal/`. It stages the portal HTML, SDK, session, permissions, pricing and invoice scripts. Only the TEST contact drawer and invoice workflow are available. The preview function uses the reviewed invoice handler, a deploy-specific TEST transport and an isolated database schema. The public site and other previews do not use this configuration.

A build alone grants no staff access. The TEST operator pins one immutable Netlify deploy and commit for a short review window. The build and function have separate random capabilities. The TEST service verifies them against the approved deploy, verifies the synthetic staff user through Supabase Auth and enforces the four assigned enrollment IDs. The temporary login expires after the run. No real credentials should be entered. No email, payment, reversal or invitation endpoint is available.

The browser check signs in, opens each assigned contact, reads the stored terms, and submits the invoice dialog only for an empty list. It compares the returned invoice ID with the browser-generated nonce and reloads the portal to read the stored row. If a draft already exists it is read without resubmitting. On an ambiguous response, stop and reconcile before continuing. No automated issuance occurs outside the explicitly armed TEST deploy.

Only synthetic eligibility inputs are used. These checks do not prove personal agreement signatures, charges, email delivery, or production readiness. The legacy offline database fixture remains available for offline testing only, outside the preview build and function bundle.
