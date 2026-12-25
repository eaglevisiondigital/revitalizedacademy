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

The dialog on the root page demonstrates the real invoice module in memory. Its local actions do not create invoices. For the separate database check, open **Read the four stored TEST drafts**. The preview reads its final PostgreSQL checkpoint in a read-only transaction. It returns only the four synthetic draft identifiers, approved terms, statuses, build identifiers, issuer fingerprint and counts.

The invoice preview runs only on PR #455. It starts with a new PGlite PostgreSQL database, four synthetic Ontario contacts and an assigned synthetic administrator. The fixture models the eligible enrollment state, including the signed status. It contains no personal signatures or accepted agreements. This check covers draft issuance and persistence. It does not validate Supabase Auth, signing, the full deployment schema or payment.

The test setup verifies 13 catalog definitions with PostgreSQL before loading the invoice list command from the repository migration. The deployed function receives the empty database and a session verifier. The build plugin holds the synthetic session only for the duration of its check. It sends the four fixed requests through the preview's staff invoice creation route. The payment handler reads fixture enrollment state from SQL and invokes the service-only enrollment invoice procedure. No browser can provide an actor, effective price, payment method or delivery address. Only the synthetic session can create and list these four drafts.

Every creation starts from the previous committed database checkpoint. The preview uses deploy-specific Netlify Blobs to retain immutable database archives with create-only claims. A failed or ambiguous write stops the sequence. A new deploy has a separate database. To inspect these records later, keep the exact deploy URL. Deleting that deploy also removes its checkpoint storage.

Four separate list requests reopen the last checkpoint. The final GET reads each invoice, request and installment together. It checks the invoice ID against the issued nonce, verifies scope and the complete price tuple, and requires zero payment and email effects. Only the read-only evidence is public. Production and other previews do not load this function.

Run the existing invoice tests with `npm run test:payments`. To exercise the isolated fixture locally, use Node 24, run `npm ci --prefix scripts/staging/invoice-db --ignore-scripts`, invoke the branch's setup command with local synthetic deploy metadata, and run `node scripts/staging/invoice-db/offline-test.mjs`. The offline test substitutes a memory store for checkpoint storage and checks replay denials. Its results are separate from hosted evidence.
