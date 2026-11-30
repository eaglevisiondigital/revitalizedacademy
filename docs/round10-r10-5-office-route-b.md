# Round 10 Advocate Office DT browser acceptance

The inherited Office record is PR #131 at `a1cfab8d0afcacf5270ee70d078bcdc62e78c643`. The immutable preview is deploy `6b0c1f0ebd18819b88c1e767`, sourced from PR #92 at `af1070f8b969960141b0183fce98e1b403f8b9b2`. Open `https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/?workspace=affiliate`. Capture the executing pack SHA from the [engineer dry run](round10-r10-5-office-route-a.md). The Round 10 read-back currently prevents proceeding past preflight. [Evidence](round10-r10-5-office-evidence.md)

## Ordered acceptance

1. Open the portal. Expect HTTP 200. Open [runtime configuration](https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/runtime-config.js) and record only the frontend hostname, expected `ferlxtisjxdvkjkgkqiy.supabase.co`. On the [immutable deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0c1f0ebd18819b88c1e767), verify the Office function's Supabase hostname matches, the configured public key belongs to that project, and the Office enabled flag is true. Confirm each Office module referenced by the deployed loader returns HTTP 200 under `/portal/affiliate-office/`. Capture the deploy ID, hostname, three binding booleans and module paths with statuses. If any check is missing or fails, end before sign-in.
2. In [preview Supabase Auth](https://supabase.com/dashboard/project/ferlxtisjxdvkjkgkqiy/auth/users), verify exact aliases `rva-r4-office-incident@example.invalid` and `rva-r4-office-control@example.invalid`. For each, record the alias and a boolean for existing Auth identity, AAL1, approved role and permissions, signed matching required NDA, active referral profile matching the same identity, active workspace membership and live Office grant. For the control, attach the source for the documented historically passing configuration and the matching check. Use the private preview-only sign-in already issued for each exact alias. If an alias, issued sign-in, required row or control match is absent, end before sign-in.
3. In anonymous DevTools Network, enable **Preserve log** and disable cache. Run the [function table](#function-evidence) in order. Prefix each GET path with `https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app`. Record UTC, exact URL, status, safe response marker and response `x-nf-request-id`. For scheduled rows, collect already existing successful invocation timestamps and IDs in the [Deploy Preview 92 log](https://app.netlify.com/projects/revitalizedacademy/logs/functions?scope=deploypreview:92), linked to the immutable deploy. Record a missing invocation as failed coverage. Netlify's automatic schedules run on published deploys. [Netlify scheduled-function limitations](https://docs.netlify.com/build/functions/scheduled-functions/#limitations)
4. Run the [login sequences](#login-evidence) in order. Capture redacted screen and response evidence only. Omit request authorization, cookies, tokens, credentials and private payloads.
5. Finish the [acceptance record](round5-r5-1-office-route-a.md#acceptance-record) with explicit outcomes for both preflight checks, each of the 15 function rows and each of the two login sequences. A missing or unreached requirement leaves the gate open.

## Function evidence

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

1. Open a private browser session at the immutable portal, turn on **Preserve log** in DevTools Network and filter `affiliate-office/session`. Sign in normally as `rva-r4-office-incident@example.invalid`. Expect Advocate Office with usable **Contacts** and **Tasks** and HTTP 200 from GET `/api/affiliate-office/session`. Capture the workspace title and controls as `r10-5-incident-render`. Capture UTC, request path, response status and response `x-nf-request-id` as `r10-5-incident-session`. In [Netlify Observability](https://app.netlify.com/projects/revitalizedacademy/logs/observability), search for that ID within one minute on either side of the request. Save the matching request ID, path, status and `affiliate-friday-office` operation as `r10-5-incident-operation`.
2. Close the private session. Repeat in a new private browser session as `rva-r4-office-control@example.invalid`. Expect Advocate Office with usable **Contacts** and **Tasks**, HTTP 200 and a distinct response request ID. Save `r10-5-control-render`, `r10-5-control-session` and `r10-5-control-operation` with the same evidence fields.
3. If either path enters Staff instead of Advocate Office, record the exact visible screen text and any missing session request, non-200 status or missing request-log match. Carried failure text includes “Access remains restricted until Justyn approves your role and permissions” and “Staff access is pending.”
