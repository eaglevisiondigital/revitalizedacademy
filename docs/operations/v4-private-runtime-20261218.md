# V4 private generation in TEST

**Held.** No personal Roadmap, live OpenAI response, hosted database, Founder session or release is established by these tests. The [historical adoption](../../config/roadmap-v4-openai-adoption.json) and [candidate implementation](../../config/roadmap-v4-preview-implementation.json) both have `approved: false`. Neither can start a calculation. The dated adoption remains byte-for-byte intact.

## Intake version reconciliation

The latest main branch changed several MK4 prompts in `member/intake/questions.js` and added a skip control to `member/intake/health-guide.js`. Replacing the dated hashes would lose the record of the wording under review. The [verifier](../../scripts/backend/v4-verify-recovery.cjs) checks both current file hashes and the exact [historical blobs](../../config/roadmap-v4-pr392) from PR #392 at `2b0af2a4caabd685393c2276fabc31fcabc7ed28` against the unmodified recovery manifest. The historical copies have no public entry point. An identical field key across changed prompts cannot on its own establish scoring equivalence.

## How the private review works

[The server runtime](../../scripts/backend/v4-founder-runtime.cjs) uses the existing cited generator and review reader. Its only operations are generation and reading. The caller supplies an authenticated session and opaque report identifier. Generation returns only the report ID, revision and document hash. A separate current grant check is required to see the report and private plan.

1. The [TEST store](../../scripts/backend/v4-founder-store.cjs) resolves the exact current request, named Founder, unexpired grant and independent revisions. A review-only grant cannot request generation. A superseded version stays closed even when a later request is inactive.
2. An operator must have independently authenticated the approved calibration and its authority before activating that request. The server checks the stored bytes, scope, implementation digest, full evidence and per-score sources. It verifies all 167 bodies. This adds direct checks of the original 107 uploads and 23 HTML documents to the earlier verifier for 37 metadata gaps. The wider source collection and corrections have separate commitments.
3. Before reading the target assessment, the server replays authenticated historical records through the same scoring implementation. A missing or mismatched correction keeps the new draft on hold. Only an approved reusable instruction may carry an editorial ruling into another case. Personal case text, historical numbers and raw correction records stay out of the writer.
4. The [enrolled reader](v4-roadmap-lookup-20261218.md) checks an independently authorized TEST export, its exact bytes, identity, assessment and intake. The generator requires one supported stage and all thirteen cited calculations. A negative-screen arithmetic example alone cannot establish a stage. The two documented stage patterns require positive observations, which also need a supported calculation of reported concern.
5. The [writing adapter](../../scripts/backend/v4-approved-writing.cjs) uses the actual B4 coverage reader to check every selected Driver field against its owner and reported values. Direction text must match the cited digest. [OpenAI Responses](../../scripts/backend/v4-openai.cjs) receives the approved wording, ordering and presentation instructions after the older style rules, with explicit precedence for the corrections. It receives selected enumerated evidence and the computed values. It must return the values unchanged. The December 18 terminology supersedes “target” for the private plan. Its four review titles must be “Milestone” for days 10, 20 and 30 and “end goal” for day 40. The composition checks restrict the eligible actions and preserve the exact wording of selected source steps. A valid citation cannot by itself establish the quality or accuracy of explanatory prose. The private review remains necessary.
6. The runtime checks the session, grant, TEST export and its two revisions again after generation. One SQL statement stores the private report and separate plan together, with digests for content, calibration and source. Loss of authority, a changed snapshot, stale revision or duplicate attempt prevents insertion. The report reader rechecks authority on both sides of the read. No call updates a member record, issued result, approval, email or delivery state.

## Required server inputs

Use the [review schema](../../scripts/backend/v4-founder-store.sql) and then the [snapshot schema](../../scripts/backend/v4-roadmap-snapshot.sql) on a dedicated, isolated TEST PostgreSQL database. These are explicit bootstrap scripts for a new review store. They are outside the application migrations. Neither contains an identity, grant or member seed. Keep the connection private. Only the server and the authorized provisioning operator need access. Assign the two verified Founder UUIDs to their distinct seats separately. Each activation and each exact report revision requires explicit provisioning.

The server creates `createFounderRuntime({mode:'TEST', pool, verifySession, readAuthenticatedEvidence, readCalibrationSource})` with a PostgreSQL query pool. The default [TEST verifier](../../scripts/backend/v4-test-session.cjs) uses the isolated preview project and its publishable key to check a raw access token against the Auth user endpoint. It returns the verified actor UUID or denies. An isolated test can supply its own server-side verifier. The source reader returns original bytes by SHA-256. Neither reader can come from the browser.

The authenticated evidence reader supplies the existing [archive contract](v4-cited-draft-20261217.md), including all three intact histories, baseline knowledge metadata, workshop and Founder feedback, plus the following private evidence.

- `readUpload(id, version)` returns the original upload bytes. `readDocument(id)` returns exact original HTML as a UTF-8 buffer.
- `extended` binds the expanded source inventory. The approved calibration must refer to the same manifest through `extendedDigest`. Each entry in `editorialDirections` names its `kind` of wording, order or presentation, exact approved reusable `instruction`, stable `sourceRefs`, and explicit `approved` and `reusable` flags. Every referenced item must exist in the verified archive. A trusted reviewer must clear each reusable instruction for privacy and resolve conflicts before adoption.
- `replayCases` binds the original inputs to authenticated histories and attributed correction versions. The runtime compares the ordered replay identities, retained source fingerprints, history hashes, version lists, input hashes and presence of the October review against `replayCasesDigest`. The [scorer](../../scripts/backend/v4-assessment-scoring.cjs) verifies the inputs and correction results.

The complete private calibration pins `runtimeDigest()` and `architecture()`, the approved model snapshot and each score source. Live generation requires the server settings `OPENAI_API_KEY` and `RVA_V4_OPENAI_MODEL`. A failure or refusal leaves no draft. The API uses a fixed endpoint and `store: false`. No fallback model or local writer is installed.

## Founder review surface

The [private presentation adapter](../../scripts/backend/v4-founder-presentation.cjs) accepts only a matching loopback or RVA Netlify deploy-preview origin, a TEST server configuration and a same-origin POST to `/founder-review/v4`. The request carries a bearer session and one exact JSON object. Generation accepts only `action` set to `generate` and `reportId`. Reading a single document requires `action` set to `read`, plus `reportId`, `revision` and `documentHash`. A successful generation must pass the private read checks before returning HTML. This module starts no listener and registers no deployed route.

Send `{"action":"inbox"}` to discover staged reports without supplying identifiers. The server checks the active Founder seat and limits results to the latest active revision of each case with a current grant. Every package passes the individual read checks. The server renders all matching reports newest first and sends no lookup keys. A Founder with no eligible reports sees an empty inbox. Generation continues to use the existing gated writer and private save operation. The changed runtime fingerprint requires fresh adoption before any real generation.

A failed access check returns a generic denial. Incomplete calibration returns a hold with zero scores. A valid held document shows the supplied overall value and stage, a radial overview, Strengths, the corrected priority heading and order, twelve expandable Driver sections with the original precision, and the separate private coaching plan. Responses prohibit caching, scripts, third-party resources, framing and forms. The view has no approval, release or export control.

## Local verification

Run on Node 24 with repository dependencies. The PostgreSQL test also requires `@electric-sql/pglite@0.6.3` on the module path.

```sh
node --test tests/v4-founder-runtime.cjs tests/v4-openai.cjs
node --test tests/roadmap-founder-store-db.cjs tests/roadmap-lookup-db.cjs
node --test tests/v4-staged-inbox.cjs tests/v4-founder-presentation.cjs tests/roadmap-founder-presentation-browser.cjs
```

Set `RVA_V4_KB_RECHECK` to a private verified export directory containing the numbered bodies and `audit.json` to repeat the server’s exact checks of the original 130 records. The separate KB supplement covers the other 37 positions.

The writer tests intercept the network. The database test uses disposable PostgreSQL and a fictional response with historical B2.1 fixture values. It exercises the real store and reader separately from personal generation. Denial cases cover a changed plan, substituted hash, member visibility flag, wrong provider, unauthorized sessions, role changes, stale revisions, expiry, snapshot revocation, replay and direct browser-role access.

The browser check uses Playwright, Chromium and fully intercepted navigation. At 390 and 1440 pixels the actual PR #392 calibration produced a hold with no inserted draft. A separate fictional fixture exercised all 13 displayed values, 12 Driver disclosures, four review labels, denial of member and staff sessions, and revocation. No real member or Founder identity participated.
