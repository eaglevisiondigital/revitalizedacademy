# ReVitalized Academy · NMI-only payment review

**Draft only.** The portal can initiate charges and payment plans only through the connected NMI gateway. Staff can still record receipts for money already received and document waivers. Neither action processes a charge. No merge, deployment, remote migration, gateway call or hosted configuration change was made.

The audit covers the 2,037 paths in [base 5949615](https://github.com/eaglevisiondigital/revitalizedacademy/tree/594961530bc23e0707ddcf1d0bc3365564e81586), the local build directories and the current application. Line numbers below refer to the base unless a generated file is specified. The search included provider names and variants, file names, payment keys, dependencies, redirects, webhook handlers, selectors, checkout URLs, enrollment RPCs and database defaults. **Confirmed absent** applies to the inspected source and local preview. The hosted site and its secrets remain unverified.

## Findings by surface

| Item | Disposition | Evidence |
| --- | --- | --- |
| Stripe Accounts in Billing & Agreements | Confirmed absent | `portal/portal-shell.js` lines 41, 144, 164 and 190 define the workspace and links. The rendered navigation test opens Billing and verifies the Billing and Agreements panels. |
| Stripe Connect, account onboarding, settings and routes | Confirmed absent | No page, route, redirect, OAuth callback, adapter, SDK or package in the client, Netlify, Edge or dependency files. No provider selector or ID fields in Manage Billing. |
| Stripe webhook | Confirmed absent | The sole payment webhook in both Netlify function trees is `/api/payments/nmi-webhook`. The signing prefix in `health-hope-live.mjs` is for Resend email events. |
| Stripe keys, environment references and SDK configuration | Confirmed absent in source and local variable names | Checked environment readers, configuration, templates, workflows, dependency manifests and key patterns. No hosted secret values were inspected or changed. |
| Stripe checkout, plan and enrollment fallback | Confirmed absent | The existing payment gateway accepts only NMI. Invalid configuration, provider overrides and unsupported markets fail before a charge. No Stripe fallback in staff, Journey, member, invoice or public checkout code. |
| PayPal checkout, settings, webhook or SDK | Confirmed absent | No runtime adapter, page, route, SDK or key. The old manual entry and stored receipt labels are addressed below. |
| Square checkout, settings, webhook or SDK | Confirmed absent | No payment path, SDK or key. Removed the payment-context reference in `docs/engineering/enrollment-corrections/integration.md` line 11. |
| Interac receipt option and help | Removed | `portal/index.html` line 1839, `portal/portal-overrides.js` line 22, `portal/help-seeds/billing.json` line 40 and `supabase/functions/journey-override/handler.ts` line 446. The billing overview and help now identify NMI. |
| PayPal, Interac and other old receipt labels | Removed from display and new manual entries | Receipt and audit history show “Manual receipt” for retired methods. Integrated records keep their correction restrictions. The preview-only migration blocks old methods in the synthetic RPC. |
| Stored, created or recovered third-party links | Removed from enrollment responses and controls | Journey, Action Center and Payment Requests only expose recognized RVA payment paths. The staff form validates a link before displaying it or offering a copy action. The existing member statement path for a zero balance remains available. |
| Authorize.Net request creation and hosted checkout | Removed from new payment flows | The forward migration revokes the generic staff RPC, rejects non-NMI routes on new requests and route changes, and blocks new legacy attempts, consent and profile setup. This also covers invoice creation and paid webinar requests using the old route. |
| Authorize.Net catalog keys and the pending UK route | Removed from public plan, enrollment, receipt and staff request summaries | The forward migration masks retired route labels. Existing plan price references, signed terms, private snapshots, currency and eligibility stay intact. UK checkout stays unavailable. |
| Optional provider on subscriptions | Removed as a way to assign another gateway | New non-NMI assignments fail. Normal plan edits omit the optional provider. Tests preserve an existing NMI customer ID and subscription ID during a status edit. |
| Other gateways and wallets | Confirmed absent from payment paths | Also searched for Braintree, Adyen, Klarna, Venmo, Moneris, Worldpay, Afterpay, Checkout.com, Apple Pay, Google Pay, Amazon Pay, Shop Pay, 2Checkout, Zelle, Clover, Helcim, Payflow and other processor SDKs. |

## What stayed intact

A base-to-branch comparison found **230 unchanged tracked files** across the protected paths below. Billing & Agreements retains its original Billing and Agreements links. New Billing Plan, Manage Billing and one-time and monthly plan choices remain available.

- All of `netlify/`, including `functions/_shared/payment-gateway.mjs`, `payments.mjs`, `payment-rpc.mjs`, `payment-domain.mjs`, `payment-invoices.mjs`, `nmi.mjs`, `nmi-outcomes.mjs`, `nmi-webhook.mjs`, `nmi-enrollment-renewals.mjs` and `coaching-membership.mjs`. Both payment entry points, both webhook entry points and the payment and enrollment workers are unchanged.
- All of `pay/`, including the NMI card fields, checkout and coaching checkout. Also `js/environment.js`, `journey/` and `member/`, including Journey, member billing and invoice history.
- `portal/portal-shell.js`, `portal/portal-billing.js`, `portal/portal-client-billing.js`, `portal/portal-coaching-membership.js` and `portal/portal-invoices.js`. Shared portal HTML, receipt rendering and the display of payment links changed.
- `netlify.toml`, `config/`, `package*.json`, `supabase/baselines/` and all existing NMI and prepayment migrations. The new SQL contains no data backfill. NMI merchant routes, settings and processor IDs were left intact.
- Elavon references are the existing CAD processor checks inside the NMI adapter and its tests. They are part of the connected NMI configuration. See `payment-gateway.mjs` lines 5 and 33, `nmi.mjs` line 50, `tests/enrollment-payment-preview.cjs` lines 112, 137, 170 and 180–181, `tests/payments-v1.test.mjs` line 504 and the earlier build note at line 211.

## Stored and historical references

Applied SQL and the recovered schema remain immutable. The application restrictions are in [the forward migration](../../supabase/migrations/20261219130116_restrict_new_payment_routes.sql) and [the separate habit-preview migration](../../supabase/environment-migrations/habit-preview/20261219130154_restrict_preview_receipt_methods.sql). The latter belongs only to that isolated preview. Neither was applied remotely.

| Base file and lines | Finding and disposition |
| --- | --- |
| `supabase/baselines/2026-09-26/catalog.json` 128608, `schema.sql` 14948 and `edge-functions/journey-override/index.ts` 447–448 | PayPal and Interac occur in the recovered receipt definitions. Removed from the active manual method list. The snapshot stays intact. |
| `supabase/environment-migrations/habit-preview/20261001131500_record_enrollment_payment_rpc.sql` 47–48 | PayPal and Interac in the old receipt RPC. The new preview trigger rejects these inputs and still accepts cash. |
| `supabase/migrations/20261010120000_holistic_foundations_pricing_v2.sql` 40–41, 103–104, 117–118 | Historical Authorize.Net route constraints, seeds and price keys. Removed from public responses. Private price keys are preserved. |
| `20261010121000_payments_v1.sql` 38–39, 127, 153, 228, 312, 351 | Original request checks, default route and reconciliation. New requests and attempts on that route are blocked. Past payments can still be reconciled. |
| `20261203140100_nmi_checkout.sql` 4–5 | Legacy route values in the historical constraint. New requests must use an existing NMI route. |
| `20261203140300_nmi_portal_invoices.sql` 45, 179, 191 | Old invoice ledger, delivery context and routing branch. Historical reconciliation stays intact. Alternate invoice creation fails and the existing delivery handler rejects foreign routes. |
| `20261205213818_enrollment_verified_payment_gate.sql` 43, 51, 103, 185, 212, 230 | Old receipt and enrollment routing logic. New legacy issuance is blocked. Past ledger evidence is preserved. |
| `20261207133229_nmi_enrollment_monthly_billing.sql` 7–8, 126, 153 | Historic compatibility checks and route defaults. New non-NMI requests are blocked. The monthly NMI worker and its ledger are unchanged. |

**Historical documentation and test references have no payment surface.** The earlier Authorize.Net decisions are recorded in `CURRENT_BUILD_STATE.md` 362 and, under `docs/`, `FOODDATA_CENTRAL_V1_2026-10-07.md` 3, `HOLISTIC_FOUNDATIONS_PRICING_BILLING_ARCHITECTURE_V2_2026-10-10.md` 57–58, 62, 109, `HOLISTIC_FOUNDATIONS_PRICING_V2_IMPLEMENTATION_2026-10-10.md` 36–37, 46–47 and `PRODUCTION_CLIENT_LIFECYCLE_V1_2026-10-07.md` 31. `docs/engineering/release-338-nmi-lock.md` 26 contains the prior Stripe and Authorize.Net search expression.

| Base tests under `tests/` | Disposition |
| --- | --- |
| `backend/payments-v1.test.cjs` 8, 11, 13, 35–36, 41, 49, 55, 223, 225–226 | The old Authorize.Net scenarios use rolled-back fixture transactions. Separate tests exercise the current permissions and refusal paths. Concurrency tests now use NMI invoices. |
| `backend/production-client-lifecycle.test.cjs` 25, 139, 152, 781 | Updated assertions to verify hidden route labels, preserved stored identifiers and the current enrollment RPC. |
| `enrollment-payment-preview.cjs` 84, `holistic-foundations-pricing-v2.cjs` 4, `production-client-lifecycle-browser.cjs` 11 and `production-client-lifecycle.cjs` 52 | Authorize.Net values are historical catalog fixtures or rejection checks. They cannot select a gateway. |
| `edge/authorization_test.ts` 88, `nmi-release-lock.cjs` 14, `payments-v1.test.mjs` 47, 75, 93 and `portal-nmi-only.cjs` 101 | Stripe, PayPal and Authorize.Net are negative checks. Extended coverage to Square, Interac, old history and invalid links. |

The remaining 28 tracked lines containing “square” describe image dimensions, the Matrix image and CSS, or the navigation icon. These include the brand guide, file inventories and build receipts, `css/styles.css`, the portal shell and Advocate Office markup and styles. Generated exercise instructions also use the word for posture. All are unrelated to payments.

## Generated output

An ignored 395-file `production-dist` directory predated this work. It was moved out of the repository and preserved locally. These artifacts were absent from tracked application source and are absent from the newly generated 389-file enrollment preview. The old directory provides no evidence of what is live.

| Old generated file | Removed from local publish directory |
| --- | --- |
| `portal/index.html` 1514, 1517, 1527 | Interac and PayPal receipt choices and an Interac/Stripe provider example. |
| `portal/index.html` 2216–2220, 2235–2236 | Authorize.Net, Stripe and PayPal selector and editable provider IDs. |
| `portal/portal-overrides.js` 22, 239, 360, 509 | Interac label and free-form provider display and submission. |
| `portal/portal-client-billing.js` 126–150 | Provider and customer/subscription ID input and submission. |
| `portal/portal-payment-requests.js` 14 | Authorize.Net request default. |
| `pay/index.html` 3 and `pay/payment.js` 27–39 | Authorize.Net copy, hosted form post and old update-card flow. |

## Local verification

| Check | Result |
| --- | --- |
| `npm test` and `npm run check:js` | 242 passed and 214 JavaScript files parsed. |
| Payments, pricing, portal and client lifecycle | 48, 7, 27 and 34 passed respectively. |
| Backend and payment database | 502 backend tests passed. The standalone payment database run passed 55. Both used disposable PostgreSQL 17 with pgvector 0.8.2 in UTC. The unmodified baseline had a prepaid date failure in Central time and passed 53 of 53 in UTC. |
| Edge | 24 entry points type-checked and 79 tests passed with frozen dependencies. The registry denied the runtime declaration download, so only that type import used the repository's `supabase/functions/_shared/runtime.d.ts` via a temporary local import map. |
| Packaged preview | 6 checkout and 4 portal tests passed. Chromium passed 153 checks at 1440, 768 and 390 pixels with zero provider calls and zero hosted writes. The local preview contained no alternate payment references. |
| Release builder and office recovery | 10 builder tests passed on local fixtures. Office recovery passed 99 and skipped two optional tests requiring the full pinned snapshot. Counts across suites overlap. |

**Open verification.** The Cloud proxy blocked pinned public assets with HTTP 403 and Netlify's file API returned 401. The full production build and its hosted contents could not be verified. Automatic approval review rejected the Netlify all-variable lookup, which can return secret values. No hosted key inventory is claimed. Before a separate release, verify hosted variable names without exposing values, reconcile the migration history, and run the complete pinned build and packaged payment tests. No release is authorized by this review.

## Round 1 TEST evidence for draft #406

Step Zero matched `rva-nmi-billing-preview-336` to `nqijwrtgnivvkocwqkmh`, a non-default branch of ReVitalized Academy Staging. A read-only transaction confirmed read-only mode, four target relations and zero matching ledger entries. The branch reported a historical migration failure despite a healthy database. The legacy TEST schema lacks the retired generic staff RPC, private enrollment state and plan intent functions. The revised migration tolerates the absent RPC and preserves the existing owner-gated beta state path without creating broken wrappers. That beta path has no new response masking proof. The full-schema wrapper path remains unproven on this branch.

Both files rehearsed together with rollback. The migration service then recorded the following versions on TEST. Match by name before any future reconciliation to avoid replaying either migration.

| Source version | Migration | TEST ledger version |
| --- | --- | --- |
| 20261219130116 | restrict_new_payment_routes | 20261220015441 |
| 20261219130154 | restrict_preview_receipt_methods | 20261220015444 |

All six triggers were enabled. Transactional probes verified the following.

- A synthetic unsupported request route failed with `payments_unavailable`.
- A synthetic unsupported manual receipt method failed with `Unsupported payment method`.
- An existing NMI route accepted a same-value update on one row. A synthetic sandbox CA NMI request inserted one row. Both rolled back and a follow-up count found zero requests with the synthetic marker.
- An arbitrary USD insert was denied by the existing USD fixture guard with `link_unavailable`. No USD success claim or gateway call.

### Release manifest decision

No additions to `config/release-338-public-files.json` are needed. The `review_338` group already includes `portal/index.html` and `portal/portal-action-center.js` with pinned-base reconciliation. The `nmi_only` group includes `portal/portal-overrides.js` and `portal/portal-payment-requests.js`. The server help runtime imports `portal/help-seeds/billing.json` directly. It does not belong in the public overlay. Edge handlers, migrations, tests and docs are outside that overlay. Keep the pinned inventory and preservation hashes unchanged. The release lock, assets and portal suites passed 16 tests. No release or production database action.
