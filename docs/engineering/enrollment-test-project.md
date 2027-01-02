# Enrollment TEST project replacement

The replacement project is pinned in `config/enrollment-payment-preview.json`. Only the isolated enrollment scopes and the shared payment preview validator have changed. General staging, production and unrelated preview targets retain their existing bindings. This change does not publish a site, set any credentials or authorize a new review.

## Existing scopes

| Review | What the existing build permits | Boundary |
| --- | --- | --- |
| #300 | Isolated enrollment checkout and sandbox payment Functions | The payment adapter exposes its existing seven routes plus its separate webhook. It omits the Foundations handoff and invoice actions. |
| #329 | Scoped enrollment and intake walkthrough | Its browser, CI and Python adapters still require the private test namespace, synthetic actors and exact review context. They deny unrestricted RPCs. |
| #476 | Agreement signing and confirmation | The signing build uses its approved origin, exports project and commit metadata and omits payment Functions. Its browser verifier still checks the exact review, branch and commit. |
| #455 | Offline invoice proof | The in-process fixture uses the shared routing pin. The independent preview copy still replaces it with its own test target and restricts its immutable host. |

The project reference is a public identifier. An opaque publishable key cannot prove which project issued it from its format alone. Supply a matching key through the approved build scope and verify the target before any authenticated check. An anonymous JWT for the retired project is rejected. Keep privileged bindings server-side. Avoid changing shared settings for unrelated historical reviews.

## If the old reviews have closed

1. DT must identify the approved isolated site, new review, source branch, exact candidate commit, synthetic accounts and allowed recipient set. A separate review must bind these to the preview configuration and both Git checkout forms in `netlify.toml`. Preserve the existing preview-only checks, including the exact review origin, deployment ID, immutable origin and unpublished status. An ordinary PR currently uses general staging with an empty Functions directory.
2. Verify the replacement TEST schema, migration state, grants, Auth redirects and binding metadata. Provision the intended test offers and approved agreement mappings separately. Use synthetic accounts and a capture-only mail destination. Confirm the exact app origin for the signup handler. Supply matching build and server credentials only through independently scoped TEST settings. Confirm they are isolated from the production deployment. Do not use production data.
3. Package only the pages and dependencies needed for the new walk. The current public manifest omits the authenticated dashboard, Account/Billing and ordinary intake. Include the approved Account shell and its pinned assets if testing Billing. Resolve the existing portal asset manifest failure before using the full staff interface. Publish a receipt containing the candidate commit and TEST project reference. Validate the build receipt against the reviewed commit, then verify the runtime target and allowed origins before entering any data.
4. Deploy the required TEST Edge handlers for that walk. The current `config/edge-functions.json` inventory omits `member-enrollment-signup` and `member-password-reset`. Add them to the isolated deployment plan for invitation and recovery checks. Verify the relevant intake, signing and notification functions and their recipient restrictions. Confirm that mail stays in the test capture path. The signup handler accepts only its configured application origin.
5. For payment acceptance, give the new review its own unpublished preview adapter. Keep the existing sandbox, site, origin, recipient and authorization checks in `netlify/lib/preview-payment-environment.mts` and the payment entry points. Add the authenticated `foundations-checkout` handoff to the new route list. Add only the staff invoice actions under test, with test-only delivery. Confirm their database RPCs are installed. Keep reversal and scheduled production workers out of the bundle. Use an isolated event receiver and capture-only receipt and welcome dispatch to verify one delivery and replay suppression. Do not route a test through a production Function.
6. Verify negative cases first. Unapproved origins, a published or wrong deployment, mismatched project, stale credentials and non-allowlisted recipients must fail closed. Recheck the candidate build and run the matrix with explicitly approved synthetic fixtures. Record separate observations for creation, handoff, signature, activation, queueing, capture and replay.

## Local checks

Run the following without deployment credentials.

```sh
node --test tests/enrollment-payment-preview.cjs tests/agreement-sign-flow.cjs tests/enrollment-329-isolation.cjs tests/payments-v1.test.mjs tests/foundations-handoff.test.mjs scripts/staging/enrollment-329/acceptance/guard.test.cjs
npm run test:payments
node --test scripts/staging/invoice-db/foundations-checkout.test.mjs scripts/staging/invoice-db/foundations-cad-agreement.test.mjs
node --test tests/environment.cjs
```

The focused, payment and in-memory SQL suites passed 98, 131 and 68 checks respectively. These totals overlap. The offline invoice fixture produced four drafts with zero payment attempts, ledger entries, payments or receipt jobs. The broader environment suite passed 31 of 32 tests before and after this change. Its existing manifest check fails on `portal/v3-founder-review/workspace.css`, which is referenced in the portal but absent from `config/public-files.json`. This is local binding evidence only. Hosted project access, deployment metadata, schema readiness and live display are unverified.
