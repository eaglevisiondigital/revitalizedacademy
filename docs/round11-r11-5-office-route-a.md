# Round 11 Advocate Office engineer acceptance

| Input | Identifier |
| --- | --- |
| Round 10 source record | PR #142, `rva-round10-r10-5` at `7d6ab3d2cc7992b14a67a51aca4d960c484e8936` |
| Locked inventory | Netlify deploy `6b08f18e7db6bef5873e5d1e`; [function, route and schedule definitions](round6-r6-1-office-inventory.json) |
| Published proof target | Round 11 has no qualifying isolated preview. The known reference is immutable deploy `6b0c1f0ebd18819b88c1e767`, PR #92 at `af1070f8b969960141b0183fce98e1b403f8b9b2`. |
| Known network boundary | `GET https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/?workspace=affiliate` |
| Preview Auth project | `ferlxtisjxdvkjkgkqiy` |
| Reserved preview fixture aliases | `rva-r4-office-incident@example.invalid` and `rva-r4-office-control@example.invalid`. Both returned zero Auth users in Round 11. |

## Ordered run

1. Record the running pack SHA with `git rev-parse HEAD`. Run `node scripts/check-round10-office-staging.cjs --dry-run`. Retain its exit code and output. The script checks the inherited inventory, both aliases, both evidence sequences and the candidate tree. The first network step is the portal GET in step 2. The mechanical dry run ends before that request.
2. When the restricted HTTP custom host list permits the candidate, record UTC and run the portal GET with `node scripts/check-round10-office-staging.cjs --probe` for the pinned reference. Record origin HTTP status, CONNECT status and process exit. Require origin HTTP 200. If stopped, mark every hosted row unreached. Passing this GET establishes reachability.
3. Verify candidate and fixture inputs using [Route B steps 1–2](round11-r11-5-office-route-b.md#ordered-browser-run). Record source head, immutable deploy ID, the preview binding and each module check, exact fixture identifiers, private sign-in availability and evidence that the control matches the historical passing pattern. The current reference cannot enter sign-in based on its existing read-back. A qualifying replacement needs its own immutable identifier, current source head and proof pack pin.
4. Use the [15-row function table](round11-r11-5-office-route-b.md#function-evidence) in order. For each read-only GET, record UTC, exact URL, HTTP status, safe marker and response `x-nf-request-id`. For each schedule, retain the existing successful invocation's UTC and ID matched to the exact candidate. Unverified execution and missing schedule evidence leave the gate open.
5. Follow both [browser login sequences](round11-r11-5-office-route-b.md#login-evidence) with approved synthetic preview sign-ins. Retain the screen outcome, session response status and matching function event for each response request ID. Record exact observed failure text when one of the logins fails.
6. Complete the [acceptance template](round5-r5-1-office-route-a.md#acceptance-record) with all 15 function outcomes, both preflight outcomes and both login outcomes. Report each as passed, failed or unreached. The release requires the full acceptance record and [independent exact artifact parity](round11-r11-5-office-release.md).

## Round 11 verification

The mechanical dry run exited 0 and stopped before the portal GET. The [Round 11 owner evidence](round11-r11-5-office-evidence.md) records separate gaps in the fixture set, isolated candidate and schedule evidence. Adding the host can resolve network reachability. Both acceptance routes still require these independent inputs before they can run in one pass.
