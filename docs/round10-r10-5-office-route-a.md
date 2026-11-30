# Round 10 Advocate Office engineer acceptance

The inherited Office record is PR #131 at `a1cfab8d0afcacf5270ee70d078bcdc62e78c643`. The immutable Netlify preview is deploy `6b0c1f0ebd18819b88c1e767`, sourced from PR #92 at `af1070f8b969960141b0183fce98e1b403f8b9b2`. The portal URL is `https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/?workspace=affiliate`. Record the pack checkout SHA alongside the candidate source and preview ID.

## Ordered run

1. Run `node scripts/check-round10-office-staging.cjs --dry-run` in the pack checkout. Retain the executing SHA, both input identifiers and the inventory counts. The mechanical dry run stops immediately before step 2.
2. Run `node scripts/check-round10-office-staging.cjs --probe`. The first HTTPS request is an anonymous GET to the exact portal URL above. Record UTC, command exit code, `connect_http` and `origin_http`. Continue on origin HTTP 200. A tunnel rejection leaves every hosted row unreached.
3. Follow the [candidate and fixture preflight](round10-r10-5-office-route-b.md#ordered-acceptance) steps 1–2. Record the runtime hostname, function binding booleans, each deployed module path, the exact fixture identifiers and the per-fixture read-back. Missing preflight evidence stops the run before sign-in.
4. Gather all [15 hosted function outcomes](round10-r10-5-office-route-b.md#function-evidence) in table order. Capture UTC, origin status, safe response marker and response `x-nf-request-id` for each GET. Each scheduled row requires an invocation timestamp and ID linked to the immutable deploy. An absent invocation leaves the row open.
5. Run the [two browser login sequences](round10-r10-5-office-route-b.md#login-evidence) using isolated sessions. For each, capture the Office title with usable Contacts and Tasks, session HTTP status and response `x-nf-request-id`, and the matching function operation found by that request ID. Record the visible screen text on any failure.
6. Complete the [acceptance record](round5-r5-1-office-route-a.md#acceptance-record). Mark each row passed, failed or unreached. The gate requires both candidate and fixture preflight, all 15 function outcomes and both rendered logins with matched operations. Capture only the listed response markers and redacted evidence.

## Current staging result

Local procedure coverage and the dry-run boundary executed. Fixture, candidate and scheduled-operation inputs are missing. Both routes are below one-pass readiness. See the [Round 10 evidence](round10-r10-5-office-evidence.md).
