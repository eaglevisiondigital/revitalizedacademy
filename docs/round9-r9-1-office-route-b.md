# Round 9 Advocate Office DT browser acceptance

Office baseline PR #124 is `4c780069278bd3130d33d7883a6f0f4876ea73dd`. The immutable portal is `https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/?workspace=affiliate` on deploy `6b0c1f0ebd18819b88c1e767`, sourced from PR #92 at `af1070f8b969960141b0183fce98e1b403f8b9b2`. Record the executing pack SHA shown by Route A's dry run. [Round 9 Office evidence](round9-r9-1-office-evidence.md)

## Ordered acceptance

1. In the authorized browser session, visit the exact portal URL above, then open its [runtime configuration](https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/runtime-config.js). Expect portal HTTP 200 and the frontend hostname `ferlxtisjxdvkjkgkqiy.supabase.co`. On the [immutable Netlify deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0c1f0ebd18819b88c1e767), confirm the Office function's configured Supabase hostname matches, its public key is for that project, and the Office enabled flag is true. Verify every Office module referenced by the deployed loader is present under `/portal/affiliate-office/`. Capture the deploy ID, hostname, the three binding checks as booleans and each module path. If any check is missing or fails, stop before login. The checked source writes production configuration and has no tracked Office modules, so the deploy configuration and bytes need independent confirmation.
2. In [preview Supabase Auth](https://supabase.com/dashboard/project/ferlxtisjxdvkjkgkqiy/auth/users), verify exact aliases `rva-r4-office-incident@example.invalid` and `rva-r4-office-control@example.invalid`. Each needs an AAL1 sign-in, approved advocate role and permissions, matching signed required NDA, active same-identity referral profile, active workspace membership and a live Office grant. For the control fixture, record the documented configuration that distinguishes the historically passing cohort. Capture alias and boolean per check. Use the private fixture credential entry. Stop before login if either alias, its approved sign-in or the historical control configuration is absent.
3. Run the function evidence table in order. In DevTools Network, enable **Preserve log** and disable the cache. For the GET rows, use a fresh anonymous session. Prefix every GET path with `https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app`. Capture UTC, exact URL, status, expected response marker and `x-nf-request-id`. For the passive rows use [Deploy Preview 92 function logs](https://app.netlify.com/projects/revitalizedacademy/logs/functions?scope=deploypreview:92). Capture successful invocation timestamp and ID linked to the immutable deploy. Record any missing or mismatched function evidence.
4. Follow the [login evidence](#login-evidence) for each exact fixture in order. Use normal sign-in and isolated sessions. Capture only the listed information and redact tokens, credentials, request authorization and cookies from any evidence.
5. Complete the [acceptance record](round5-r5-1-office-route-a.md#acceptance-record) using the captured values. Include explicit outcomes for every scheduled and anonymous function, both screens and the two matched session operations.

## Function evidence

Netlify runs automatic schedules on published deploys. The immutable Deploy Preview cannot generate automatic invocation records. On this target only existing deploy-scoped invocation records qualify for passive collection. The payment, retention and delivery jobs require verified safe isolation before any manual invocation. [Netlify scheduled-function limitations](https://docs.netlify.com/build/functions/scheduled-functions/#limitations)

| Function | Anonymous request or schedule evidence | Expected result |
| --- | --- | --- |
| affiliate-friday-office | GET `/api/affiliate-office/session` | 401, `affiliate_access_unavailable` |
| affiliate-friday-referral | GET `/api/affiliate-referral/vitality` | 404, `referral_unavailable` from the preview guard |
| exercise-library | GET `/.netlify/functions/exercise-library` | 405, `POST required` |
| food-database | GET `/.netlify/functions/food-database` | 405, `POST required` |
| health-hope-live | GET `/api/health-hope-live/r5-liveness` | 405, `method_not_allowed` |
| health-hope-live-retention | Passive invocation | Successful schedule record for `6b0c1f0ebd18819b88c1e767` |
| health-hope-live-worker | Passive invocation | Successful schedule record for `6b0c1f0ebd18819b88c1e767` |
| payment-webhook | GET `/api/payments/webhook` | 405, empty JSON object |
| payment-worker | Passive invocation | Successful schedule record for `6b0c1f0ebd18819b88c1e767` |
| payments | GET `/api/payments/summary` | 403, `request_not_allowed` |
| reusable-content-sync | GET `/.netlify/functions/reusable-content-sync` | 405, `POST required` |
| roadmap-founder | GET `/.netlify/functions/roadmap-founder` | 405, `POST required` |
| roadmap-processing | GET `/.netlify/functions/roadmap-processing` | 405, `unavailable: true` |
| roadmap-scoring-lab | GET `/.netlify/functions/roadmap-scoring-lab` | 405, `unavailable: true` |
| roadmap-verification | GET `/.netlify/functions/roadmap-verification` | 405, `unavailable: true` |

## Login evidence

1. In a fresh private session open the immutable portal. In DevTools Network turn on **Preserve log** and filter `affiliate-office/session`. Enter the normal sign-in for `rva-r4-office-incident@example.invalid`. Expect an Office workspace with usable **Contacts** and **Tasks**, and a GET `/api/affiliate-office/session` with HTTP 200. Capture the visible workspace title and controls as `r9-1-incident-render`, then the request URL, UTC, status and response `x-nf-request-id` as `r9-1-incident-session`. In [Netlify Observability](https://app.netlify.com/projects/revitalizedacademy/logs/observability), search for that ID within one minute either side of the browser timestamp. Capture the matched status, path, request ID and `affiliate-friday-office` function operation as `r9-1-incident-operation`.
2. Close that session and repeat with `rva-r4-office-control@example.invalid` in a new private session. Expect the same visible controls, HTTP 200 and a distinct request ID. Use `r9-1-control-render`, `r9-1-control-session` and `r9-1-control-operation` for evidence.
3. For either login, record any fallback into the Staff workspace, exact visible failure text, missing request, non-200 status or missing correlation. Known failure text to capture verbatim if shown includes “Access remains restricted until Justyn approves your role and permissions” and “Staff access is pending.”
