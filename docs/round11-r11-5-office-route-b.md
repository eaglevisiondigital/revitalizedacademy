# Round 11 Advocate Office browser acceptance

The latest predecessor is [PR #142](https://github.com/eaglevisiondigital/revitalizedacademy/pull/142), `rva-round10-r10-5` at `7d6ab3d2cc7992b14a67a51aca4d960c484e8936`. Record the running pack SHA from [Route A step 1](round11-r11-5-office-route-a.md#ordered-run). The known reference is PR #92 at `af1070f8b969960141b0183fce98e1b403f8b9b2`, immutable preview `6b0c1f0ebd18819b88c1e767`, portal URL `https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/?workspace=affiliate`. Round 11 found zero exact fixture identities and no qualifying isolated deploy. The following ordered record exposes the exact stop conditions.

## Ordered browser run

1. Open the portal URL and capture HTTP 200. Open [runtime configuration](https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/runtime-config.js) and record the frontend hostname only. Require `ferlxtisjxdvkjkgkqiy.supabase.co`. On the [immutable deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0c1f0ebd18819b88c1e767), capture the Office function's matching Supabase hostname, a boolean that its configured public key belongs to the same project, and a boolean that the Office enabled flag is true. Require live HTTP 200 for each Office module referenced by the deployed loader under `/portal/affiliate-office/`. Record the deploy ID, source SHA, hostnames, booleans and paths with statuses as `r11-5-browser-candidate`. Stop before sign-in on any fail or missing check.
2. In [preview-only Supabase Auth](https://supabase.com/dashboard/project/ferlxtisjxdvkjkgkqiy/auth/users), locate the two exact aliases `rva-r4-office-incident@example.invalid` and `rva-r4-office-control@example.invalid`. Record booleans for an existing Auth identity, AAL1, approved role and permissions, required NDA signed by that identity, its active referral profile, active workspace membership, active Office grant, and privately issued sign-in. For the control, cite the documented historical passing configuration and capture its matching read-back. Record each exact alias and checks as `r11-5-browser-fixtures`. Stop before sign-in when a fixture, approved private sign-in, required row or control match is absent.
3. In an anonymous DevTools Network view, enable **Preserve log** and disable cache. Execute the [function table](#function-evidence) in order, prefixing each GET with `https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app`. Save UTC, exact request URL, status, safe response marker and `x-nf-request-id`. For each scheduled row, capture a previously successful execution associated with the exact immutable deploy from [Netlify function logs](https://app.netlify.com/projects/revitalizedacademy/logs/functions?scope=deploypreview:92). The schedule declaration alone leaves the row open. Fresh manual invocation requires a separately established isolated target. [Netlify scheduled-function limitations](https://docs.netlify.com/build/functions/scheduled-functions/#limitations)
4. Run the [two login sequences](#login-evidence) in order. Capture redacted screenshots and response evidence and exclude authorization headers, cookies, tokens, credentials and private payloads.
5. Complete the [acceptance template](round5-r5-1-office-route-a.md#acceptance-record). Mark both preflights, all 15 function rows and both logins as passed, failed or unreached. Share the completed acceptance evidence only after redaction.

## Function evidence

| Function | Anonymous request or schedule evidence | Expected result |
| --- | --- | --- |
| affiliate-friday-office | GET `/api/affiliate-office/session` | 401, `affiliate_access_unavailable` |
| affiliate-friday-referral | GET `/api/affiliate-referral/vitality` | 404, `referral_unavailable` from the preview guard |
| exercise-library | GET `/.netlify/functions/exercise-library` | 405, `POST required` |
| food-database | GET `/.netlify/functions/food-database` | 405, `POST required` |
| health-hope-live | GET `/api/health-hope-live/r5-liveness` | 405, `method_not_allowed` |
| health-hope-live-retention | Passive invocation | Successful schedule record tied to `6b0c1f0ebd18819b88c1e767` |
| health-hope-live-worker | Passive invocation | Successful schedule record tied to `6b0c1f0ebd18819b88c1e767` |
| payment-webhook | GET `/api/payments/webhook` | 405, empty JSON object |
| payment-worker | Passive invocation | Successful schedule record tied to `6b0c1f0ebd18819b88c1e767` |
| payments | GET `/api/payments/summary` | 403, `request_not_allowed` |
| reusable-content-sync | GET `/.netlify/functions/reusable-content-sync` | 405, `POST required` |
| roadmap-founder | GET `/.netlify/functions/roadmap-founder` | 405, `POST required` |
| roadmap-processing | GET `/.netlify/functions/roadmap-processing` | 405, `unavailable: true` |
| roadmap-scoring-lab | GET `/.netlify/functions/roadmap-scoring-lab` | 405, `unavailable: true` |
| roadmap-verification | GET `/.netlify/functions/roadmap-verification` | 405, `unavailable: true` |

## Login evidence

1. In a private browser session open the immutable portal. Preserve the network log and filter to `affiliate-office/session`. Sign in normally with the approved synthetic `rva-r4-office-incident@example.invalid` sign-in. Expected screen text includes **Advocate Office**, **Contacts**, and **Tasks**, with usable controls. Capture as `r11-5-incident-render`. Capture UTC, GET `/api/affiliate-office/session`, HTTP 200 and response `x-nf-request-id` as `r11-5-incident-session`. In [Netlify Observability](https://app.netlify.com/projects/revitalizedacademy/logs/observability), find that request ID within one minute on either side of the response. Capture the request ID, path, status and `affiliate-friday-office` operation as `r11-5-incident-operation`.
2. Close that session. In a new private session repeat for the matching `rva-r4-office-control@example.invalid` fixture. Expect the same screen, HTTP 200 and a distinct response request ID. Record `r11-5-control-render`, `r11-5-control-session` and `r11-5-control-operation`.
3. For either pattern, if Staff opens or Office access fails, capture the exact screen text, missing or non-200 session response and missing or mismatched operation as applicable. Prior failure text includes “Access remains restricted until Justyn approves your role and permissions” and “Staff access is pending.” An unmatched request, missing screen capture or any open function row leaves the gate open.
