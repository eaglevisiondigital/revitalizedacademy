# R5-1 engineer acceptance pass

The immutable candidate is Netlify deploy `6b0c1f0ebd18819b88c1e767` from PR #92 at `af1070f8b969960141b0183fce98e1b403f8b9b2`, carrying forward the Office acceptance baseline from PR #103 at `f243fb02bf38a1bedea8ab31cc0a17bc2d7e1a64`. Preserve the immutable hostname throughout the run.

1. Record UTC, then run the following request. Record curl exit, CONNECT status and origin status. A proxy failure blocks this run before any browser sign-in.

   ```sh
   date -u +'%Y-%m-%dT%H:%M:%SZ'
   curl --silent --show-error --max-time 15 --output /dev/null \
     --write-out 'origin_http=%{http_code} connect_http=%{http_connect}\n' \
     'https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/?workspace=affiliate'
   ```

2. Perform the [candidate and fixture checks](round5-r5-1-office-route-b.md#preview-and-fixture-preflight) in order. Record the preview project bindings, presence of Office modules and read-back state for `rva-r4-office-incident@example.invalid` and `rva-r4-office-control@example.invalid`. A missing input blocks sign-ins without interrupting the independent checks in step 3.
3. Run the 12 unauthenticated GET requests and record the three passive scheduled-function log checks in the [function liveness table](round5-r5-1-office-route-b.md#function-liveness). For each GET capture UTC, status, safe response marker and `x-nf-request-id`. For each scheduled row capture the preview invocation timestamp and ID. An absent preview invocation leaves that row unverified.
4. If the candidate and both fixtures passed step 2, use separate clean browser sessions to run the [incident and control sign-ins](round5-r5-1-office-route-b.md#both-login-patterns). Record the Office title, Contacts and Tasks controls, screenshot, session endpoint status and distinct request ID for each. In Netlify Observability correlate each request ID with its exact session status and `affiliate-friday-office` function operation within 60 seconds on either side of the network timestamp.
5. Fill the record below and attach it to the handoff. Full acceptance requires evidence for all 15 functions and both validated pattern results. A failing handler or login on the correctly bound candidate and verified fixture is a hosted failure. A missing input, unavailable origin or inaccessible log is a blocked check.

## Acceptance record

| Check | Required evidence |
| --- | --- |
| Identity | Operator, UTC, source SHA, immutable preview host and deploy ID |
| Origin | Curl exit, CONNECT and origin status |
| Candidate | Frontend and function-bound preview Supabase hostname, Office module paths |
| Fixtures | Synthetic identifiers, AAL, approved role/permissions, signed matching NDA, membership, grant and authority read-back |
| Function liveness | 15 separate named rows, with response or scheduled invocation evidence |
| Incident | Office render, session HTTP 200 and request ID correlated to the matching operation |
| Control | Office render, session HTTP 200 and a different request ID correlated to the matching operation |
| Overall | PASS, FAIL or BLOCKED plus the exact reason for each unsuccessful or unreached item |

Keep credentials, tokens, cookies and identifying payloads out of the record.
