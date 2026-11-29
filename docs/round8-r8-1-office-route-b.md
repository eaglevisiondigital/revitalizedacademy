# Round 8 Advocate Office DT browser acceptance

Use the [immutable portal](https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/?workspace=affiliate) on Netlify site `ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06`, deploy `6b0c1f0ebd18819b88c1e767`, source `af1070f8b969960141b0183fce98e1b403f8b9b2` from PR #92. Round 8 re-verified the pack against the GitHub PR #121 baseline `165b823e74840dfe5cef836dbc54fb6f3cb68db9`. Preview fixture and candidate preflight inputs remain open in the [Round 8 evidence](round8-r8-1-office-evidence.md).

## Preview and fixture preflight

1. Open the candidate [runtime-config.js](https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/runtime-config.js). Capture the Supabase hostname and deploy ID. Expect `ferlxtisjxdvkjkgkqiy.supabase.co`. In the [immutable deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0c1f0ebd18819b88c1e767), confirm its actual function-scoped Office URL matches that hostname, the public key belongs to it and the Office enabled flag is true. Record the hostname and booleans. In the deploy file browser, record each Office module referenced by the loader under `/portal/affiliate-office/`. Any missing evidence blocks sign-in. The checked-in default build writes production frontend configuration, so the deploy-preview context alone is insufficient evidence of isolation.
2. In [preview Auth](https://supabase.com/dashboard/project/ferlxtisjxdvkjkgkqiy/auth/users), check the incident fixture `rva-r4-office-incident@example.invalid` and the previously passing control fixture `rva-r4-office-control@example.invalid`. For each record the alias, AAL1, approved role and permissions, signed required NDA and matching policy template, active referral profile linked to the same preview identity, and live membership and Office grant. Capture the reviewed historical configuration source for the control fixture and confirm its match. Use the private approved fixture sign-in source. If an alias, grant, control source or approved fixture sign-in is absent, record the missing input and skip sign-in.

## Function evidence

3. In a fresh private browser window with Network Preserve log on and cache disabled, run these 15 rows in table order. Prefix every path with `https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app`. Capture UTC timestamp, method, exact URL, status, marker and response `x-nf-request-id` per GET. For the three scheduled functions, use only passive successful invocation evidence in the [Deploy Preview 92 Functions logs](https://app.netlify.com/projects/revitalizedacademy/logs/functions?scope=deploypreview:92). Capture the exact deploy ID, name, timestamp and invocation ID. A schedule declaration alone establishes configuration only. Leave missing invocations open.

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

## Login evidence

4. After preflight passes, open the exact portal URL in a second clean private session. Turn Network Preserve log on and filter for `affiliate-office/session`. Use the incident fixture's normal sign-in. Expect HTTP 200 and a rendered Office workspace with usable **Contacts** and **Tasks**. Capture the exact title and those controls as `r8-1-incident-office`. Capture the request URL, status and response `x-nf-request-id` as `r8-1-incident-session`. In [Netlify Observability](https://app.netlify.com/projects/revitalizedacademy/logs/observability), locate the same request ID within one minute either side of the browser timestamp. Capture its ID, status, path and `affiliate-friday-office` operation as `r8-1-incident-operation`.
5. Close that private session and repeat step 4 with the control fixture in a fresh one. Use `r8-1-control-office`, `r8-1-control-session` and `r8-1-control-operation`. Expect the same working controls and HTTP 200 with a distinct request ID. For either login, capture exact failure text if present, including “Access remains restricted until Justyn approves your role and permissions” or “Staff access is pending.” if displayed. Record an absent request, a fallback to Staff, non-200 session status or missing operation correlation as a failed or unverified requirement according to the observed result.
6. Complete the [acceptance record](round5-r5-1-office-route-a.md#acceptance-record) with this round's preflight, all 15 results and both correlated sessions. Redact credentials, cookie values, authorization headers and private payloads from shared evidence.
