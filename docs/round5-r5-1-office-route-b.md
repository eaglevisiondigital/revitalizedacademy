# R5-1 DT browser request pack

- Round 4 baseline: PR #103 at `f243fb02bf38a1bedea8ab31cc0a17bc2d7e1a64`. PR #99 is Holistic Clarity.
- Readiness: both reserved fixture identifiers returned zero rows on preview in Round 5. The exact previously passing configuration and preview runtime bindings are still unverified. This is the browser procedure with known missing inputs.
- Portal URL: [immutable PR #92 Advocate Office candidate](https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/?workspace=affiliate).
- Deployment: [Netlify deploy 6b0c1f0ebd18819b88c1e767](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0c1f0ebd18819b88c1e767), source `af1070f8b969960141b0183fce98e1b403f8b9b2`.
- Fixture project: [Supabase preview ferlxtisjxdvkjkgkqiy](https://supabase.com/dashboard/project/ferlxtisjxdvkjkgkqiy/auth/users).

## Preview and fixture preflight

1. In a clean private window, open [runtime-config.js](https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/runtime-config.js). Confirm its Supabase hostname is exactly `ferlxtisjxdvkjkgkqiy.supabase.co`. In the Netlify deploy configuration, confirm the deployed function-scoped value of `RVA_AFFILIATE_OFFICE_SUPABASE_URL` has the same hostname, the public key belongs to that preview project, and `RVA_AFFILIATE_OFFICE_ENABLED=true`. In the deploy file browser, confirm the Office modules referenced by the portal loader are present under `/portal/affiliate-office/`. Keep the deployment and hostname in the evidence, with any values other than the hostname redacted. If a check fails or cannot be verified, record the exact problem, skip sign-ins and continue with the safe liveness rows.
2. Locate `rva-r4-office-incident@example.invalid` and `rva-r4-office-control@example.invalid` in the preview Supabase dashboard. These are reserved synthetic identifiers, **unprovisioned** as of the Round 5 preview read-back. A missing account blocks this run before sign-in. Use only credentials already issued through the approved preview fixture channel. A missing fixture is a blocking record, never a reason to sign in as a real advocate. The incident account requires signed NDA, approved role and permissions, and an active Office grant. The control account requires the same current Office prerequisites plus the independently documented previously passing access configuration. PR #94 supplied a planned Health Advocate fixture at AAL1 and did not identify a distinct control configuration. Obtain the exact preview-only control configuration before claiming the control is equivalent.
3. Verify each fixture's final AAL1 configuration and account state in preview. Record the approved role classification and release authorization, active referral profile connected to the same user and contact, active non-revoked Office membership, approved current access policy, and matching required signed NDA acceptance and policy template. The preview implementation checks both `private.affiliate_current_authority(user_id)` and `private.affiliate_friday_policy_template(user_id)`. Record only booleans, configured fixture roles and the synthetic alias. Do not copy any real accounts, signature artifacts or production IDs.

## Function liveness

Prefix every request path with `https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app`. Open the Network panel, enable Preserve log, disable cache and open each exact URL using an unauthenticated browser window. For each row record UTC timestamp, method, HTTP status, response marker and `x-nf-request-id`. A Netlify generic error page with the same status does not establish handler liveness.

| Function | Anonymous GET path or log source | Expected function evidence |
| --- | --- | --- |
| affiliate-friday-office | `/api/affiliate-office/session` | 401 and `affiliate_access_unavailable` |
| affiliate-friday-referral | `/api/affiliate-referral/vitality` | 404 and `referral_unavailable` from the preview guard |
| exercise-library | `/.netlify/functions/exercise-library` | 405 and `POST required` |
| food-database | `/.netlify/functions/food-database` | 405 and `POST required` |
| health-hope-live | `/api/health-hope-live/r5-liveness` | 405 and `method_not_allowed`; no event read or write |
| health-hope-live-retention | Deploy Preview 92 Functions logs | Passive successful scheduled invocation tied to this exact deploy |
| health-hope-live-worker | Deploy Preview 92 Functions logs | Passive successful scheduled invocation tied to this exact deploy |
| payment-webhook | `/api/payments/webhook` | 405 and empty JSON object |
| payment-worker | Deploy Preview 92 Functions logs | Passive successful scheduled invocation tied to this exact deploy |
| payments | `/api/payments/summary` | 403 and `request_not_allowed` |
| reusable-content-sync | `/.netlify/functions/reusable-content-sync` | 405 and `POST required` |
| roadmap-founder | `/.netlify/functions/roadmap-founder` | 405 and `POST required` |
| roadmap-processing | `/.netlify/functions/roadmap-processing` | 405 and `unavailable: true` |
| roadmap-scoring-lab | `/.netlify/functions/roadmap-scoring-lab` | 405 and `unavailable: true` |
| roadmap-verification | `/.netlify/functions/roadmap-verification` | 405 and `unavailable: true` |

For the scheduled functions, open [Deploy Preview 92 Functions logs](https://app.netlify.com/projects/revitalizedacademy/logs/functions?scope=deploypreview:92), select each named function and record the latest successful invocation time, invocation identifier and deploy scope. Netlify can omit schedule execution on preview contexts. A deployed schedule without a recorded invocation remains unverified. Do not trigger workers, send webhook payloads, turn on preview side effects or invoke production.

## Both login patterns

1. In a clean private browser session, open the exact portal URL above. Open DevTools Network, enable Preserve log and filter for `affiliate-office/session`. At the sign-in form enter the incident fixture from the preflight and select **Sign In**. The network panel should show a same-origin GET to `/api/affiliate-office/session`. The deployed Office should open and show its workspace title and usable **Contacts** and **Tasks**. Capture the title exactly as rendered together with the two available controls and route in screenshot `r5-1-incident-office`. The live modules are unavailable in the repository, so the exact title string must be recorded from the candidate.
2. Select the session request. Capture only its URL, status and response `x-nf-request-id` in screenshot `r5-1-incident-session`. Expect HTTP 200 and Office access. If the UI says “Access remains restricted until Justyn approves your role and permissions”, “Staff access is pending.” or shows another error, record its exact wording and screenshot alongside the request status. Missing requests, 401/403/503, and silent fallbacks to Staff are not passes.
3. In [Netlify Observability](https://app.netlify.com/projects/revitalizedacademy/logs/observability), find the captured request ID in a time window one minute on either side of the browser timestamp. Open the request details. Capture the matched request ID, HTTP status, timestamp, same-origin path and the `affiliate-friday-office` function operation. If the function view has runtime log lines for the request, capture the decision fields with identity data redacted. If the function operation or logs cannot be linked to the same request, record the gap instead of reporting correlation.
4. Close the private window completely. Use a fresh private session for the control fixture and repeat steps 1–3. Use screenshots `r5-1-control-office` and `r5-1-control-session`. The expected screen and session result are the same. The two request IDs must be distinct.
5. Complete the [acceptance record](round5-r5-1-office-route-a.md#acceptance-record) with all 15 liveness rows, both login results and log evidence. Redact authentication headers, cookies, tokens and identifying payloads before sharing.
