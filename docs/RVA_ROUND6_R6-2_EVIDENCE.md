# R6-2 portal and migration verification

## GitHub and Netlify records

- [PR #107](https://github.com/eaglevisiondigital/revitalizedacademy/pull/107), `codex/rva-r5-2-portal-fixtures`, head `0ec82bab9c9177d829f247f09784836e731d0073`, is the Round 5 portal record. It carried the two test routes, zero matching Auth identities, no hosted passes, no application failures reproduced, and nine hosted cases never reached.
- [PR #102](https://github.com/eaglevisiondigital/revitalizedacademy/pull/102), `codex/rva-r4-2-hosted-portal-20261129`, head `ad5528e801968154e809905b6218ea22c1405e04`, is the Round 4 portal baseline. [PR #100](https://github.com/eaglevisiondigital/revitalizedacademy/pull/100), head `cc2b913d9fd11e9f022460a876f273c59be8ce39`, is the Founder Roadmap line. GitHub refs and PR records establish both mappings.
- GitHub advertises migration branch `codex/rva-client-migration-20261128` at `5016efd66f064ad8b1610a205ee75e5563233aec`. [Netlify deploy 6b0c1db9d084eddf86eb6790](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0c1db9d084eddf86eb6790) independently reports that SHA, branch, `state: ready`, `context: deploy-preview`, `review_id: 81`, `published_at: null`, and `available_functions: []`. The [immutable portal](https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/portal/) and [PR #81 alias](https://deploy-preview-81--revitalizedacademy.netlify.app/portal/) identify that deploy.

## Preview fixtures

The management lookup of `ferlxtisjxdvkjkgkqiy` returned `NotFoundException: Project not found`. A direct read-only SQL query addressed to that exact project succeeded. The catalog projection was:

```json
{"db":"postgres","mfa_catalog":"auth.mfa_factors","lesson_workspace_relation":null,"office_access_relation":null,"lesson_workspace_functions":0}
```

An exact-alias join against `auth.users` returned these counts. Each zero means there is no Auth ID to map and no per-identity role, grant, AAL or membership readback. Round 5 likewise found zero for each alias. The earlier records do not establish identities under other aliases.

| Exact proposed identity | Matches | Remaining configuration and verification |
| --- | ---: | --- |
| `rva-r4-2-staff@example.invalid` | 0 | Create the confirmed synthetic preview account with no delivery. Read back active Staff, required signed staff agreements, Staff workspace, Programs and Content Library grants, and AAL1 after normal sign-in. |
| `rva-r4-2-advocate@example.invalid` | 0 | Create the confirmed synthetic preview account with no delivery. Link the Advocate profile and agreement to its Auth ID. Read back Health Advocate, active Office grant and membership, and AAL1. |
| `rva-r4-2-client@example.invalid` | 0 | Create the confirmed synthetic preview account with no delivery. Read back Client access, Client workspace, AAL1 and enrollment in published `R4-2 Preview Course` with `R4-2 Preview Lesson`, a linked YouTube video, authored question and scrollable lesson content. The preview lesson RPC is absent. |
| `rva-r4-2-multi@example.invalid` | 0 | Create one confirmed synthetic preview account with no delivery. Read back Staff, Health Advocate and Client grants and memberships on that Auth ID, AAL1 and three assigned open items named `R4-2 Staff Task`, `R4-2 Health Advocate Task` and `R4-2 Client Task`. |
| `rva-r4-2-mfa@example.invalid` | 0 | Create the confirmed synthetic preview account with no delivery. Verify Staff and a sample Roadmap grant. Record AAL1 at first sign-in, verified TOTP after normal operator enrollment and AAL2 after completing a challenge. Route B requires fresh enrollment by DT. |
| `rva-r4-office-incident@example.invalid` | 0 | Create the confirmed synthetic preview account with no delivery. Verify Health Advocate, linked active profile and contact, current authority and policy template, accepted NDA, approved role and permissions, active Office grant and Office membership, and AAL1. |
| `rva-r4-office-control@example.invalid` | 0 | Create the confirmed synthetic preview account with no delivery. Verify Health Advocate, approved Office grants, agreements and workspace membership, and AAL1. The earlier records do not establish the distinguishing passing-control configuration to copy into a synthetic fixture. |

For each row the account-creation step is blocked before submission. `GET https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health` returned `curl: (56) CONNECT tunnel failed, response 403`, HTTP `000`. The connector provides SQL but exposes no Auth administration operation, and the workspace has no bound preview Auth Admin credential. Provisioning requires authenticated access to this project's supported Auth Admin interface, a secure private credential delivery path for the synthetic accounts, and the app configuration for each row. The zero-count SQL readback was read-only.

## Migration re-verification

- The last recorded green gate was #402 at the earlier `3f4b112e5a91a2129394333128c47a9dd9516ded`. GitHub's pull-request workflow lookup returned `workflow_runs: []` for the current SHA. The shell Actions API returned `Forbidden`; a current remote gate result remains unestablished.
- The frozen migration checkout ran eight targeted test files covering the course workspace and integration, nutrition targets and trends, habits, client document upload, messaging and attachments, and environment safeguards. Output was `tests 155`, `pass 155`, `fail 0`. The local linked review build generated `{ files: 321, environment: 'staging' }`.
- The full frontend regression at that frozen head reported `tests 537`, `pass 510`, `fail 0`, `skipped 27`. The remote gate additionally includes the database and Edge suites. Its current result is unestablished.
- The frozen migration head's local backend gate restored the baseline and forward migrations into an empty loopback database and reported `tests 242`, `pass 242`, `fail 0`. The local staging bootstrap suite on the R6-2 build-source changes reported `tests 8`, `pass 8`, `fail 0`. Both used the workflow's isolated PostgreSQL image `pgvector/pgvector:0.8.2-pg17`. Deno 2.9.6 could not begin the frozen Edge suite because the `@supabase/functions-js` JSR manifest failed to load. A direct request to that manifest returned `curl: (56) CONNECT tunnel failed, response 403`, HTTP `000`.
- The local build resolver and guard at that exact source head returned `{"projectRef":"bvooallokgfktssadsrv","paymentMode":"synthetic","fallbackOrigins":["https://deploy-preview-81--revitalizedacademy.netlify.app"]}`. The approved fixture target is `ferlxtisjxdvkjkgkqiy`. The live Netlify function inventory is empty and the migration tree has no Netlify functions directory or Office session call in its portal entry files. A new isolated candidate must point at the approved project and include the applicable Office runtime and function route from its owning line. This incompatibility is independent of network egress.
- The R6-2 branch adds a scoped build option for a reviewed Netlify candidate. `RVA_PORTAL_PREVIEW_PUBLISHABLE_KEY` is read only for recognized Netlify Deploy Previews, with the configured review alias as the sole app origin and the approved fixture ref fixed in source. Provide the approved project's public key by that name in the preview build context. Existing review builds without the option use the existing staging mapping. The environment suite result was `tests 30`, `pass 30`, `fail 0`. The local synthetic-key build produced `{"projectRef":"ferlxtisjxdvkjkgkqiy","paymentMode":"synthetic","origin":"https://deploy-preview-81--revitalizedacademy.netlify.app"}` and `{ files: 321, environment: 'staging' }`. This verifies the local binding change only. The candidate needs the real preview public key and function and database deployment before signing in.
- The branch implements the course player and lesson-state persistence, nutrition tracking, habit tracking, client document uploads, and messaging and attachments. Its generic player cases cover a linked YouTube video and fixed left/top positioning while the information, Q&A and notes pane scrolls. R6-3 separately owns the Holistic Clarity Module 1 content and render case. No actual Holistic Clarity curriculum was verified from this branch.
- At the pinned migration SHA, `portal/portal-shell.js` declares Content Library under Programs. Its top-level placement is absent from this migration source. This source inspection is distinct from the rendered proof or the separate R6-5 line.

## Route staging and observed boundary

[Route A](RVA_ROUND6_R6-2_ROUTE_A.md) and [Route B](RVA_ROUND6_R6-2_ROUTE_B.md) cover the nine Round 5 cases against the exact migration SHA and pinned deploy. `bash -n scripts/rva-r6-2-portal-preflight.sh` passed. Its `--dry-run` validated the migration object, assembled all five URLs, and printed:

```text
Stopped before the first HTTPS GET https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/portal/
```

The `--probe` pass monitored the pinned and alias `/portal/` and `/runtime-config.js` URLs and the preview Auth health URL. All five reported `HTTP=000 curl_exit=56`, with `CONNECT tunnel failed, response 403`. The cloud environment starting snapshot reported a custom `allowed_hosts: []`. The machine-executed dry run qualifies the local network preflight only. Missing fixture IDs, course/task data, the wrong project binding and missing functions prevent either pack from being one-pass. Neither route reached an app sign-in. Hosted result totals remain zero passed, zero application failures observed and nine not reached.

A synthetic HTTP test supplied four portal 200 responses and an Auth health 401. The probe exited successfully after reporting: `Preview Auth origin reached. The anonymous health probe was unauthorized.` This tests the distinction between origin reachability and authenticated fixture acceptance.

## Blocker register

```text
Portal hosted verification (nine cases); R6-2; hosted proof run awaiting the allowlist step
Seven preview Auth fixtures; R6-2; preview project's supported Auth Admin interface is unreachable (CONNECT 403, HTTP 000) and no preview Auth Admin credential is bound, exact preview Auth readback returned zero matches for every named identity
Office control fixture; R6-2; previous passing-control configuration has not been established independently
Migration hosted candidate; R6-2; immutable deploy 6b0c1db9d084eddf86eb6790 has an empty function inventory and its source binds bvooallokgfktssadsrv rather than approved preview project ferlxtisjxdvkjkgkqiy
Preview course and work items; R6-2; preview SQL found zero member_lesson_workspace routines and fixture enrollment and task records cannot be linked until the exact client and multi-role Auth identities exist
Current GitHub migration regression gate; R6-2; pull-request workflow lookup returned zero runs for 5016efd66f064ad8b1610a205ee75e5563233aec and shell Actions API access returned Forbidden
```
