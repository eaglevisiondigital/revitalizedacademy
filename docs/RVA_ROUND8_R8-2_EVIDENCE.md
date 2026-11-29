# R8-2 preview identities and portal migration

## Opening records

Read the [R7-6 final blocker register](https://github.com/eaglevisiondigital/revitalizedacademy/blob/765a88bbfbb9e3ba60b77e5a4edeaf2b600c6bc4/docs/health-hope-live-h14/R7-FINAL-BLOCKER-REGISTER.md) at GitHub PR #119 head `765a88bbfbb9e3ba60b77e5a4edeaf2b600c6bc4`. Its R7-2 rows covered nine hosted cases, seven fixtures, an unestablished Office passing control, the migration candidate, preview course and My Work data, and the migration regression gate.

GitHub confirmed draft PR #122 on `codex/rva-r7-2-portal-fixtures` at `381b71fdfd9cef39ff976baae026bbf79410e96e`, based on PR #116 at `c42b4c57b59b59b68307d2a79eebf970024fcdce`. The [R7-2 owner record](RVA_ROUND7_R7-2_EVIDENCE.md) identifies portal predecessor PR #107 at `0ec82bab9c9177d829f247f09784836e731d0073` and PR #102 at `ad5528e801968154e809905b6218ea22c1405e04`, both confirmed by remote pull refs. Bundle-specified PR #100 resolves to `cc2b913d9fd11e9f022460a876f273c59be8ce39` and its commit describes Founder Roadmap. PR #112, the Content Library source referenced by R7-2, still resolves to `0d77da75b74470469c26dc7cbaae107a3b5dfe2e`.

GitHub advertised both branch `codex/rva-client-migration-20261128` and PR #81 at `5016efd66f064ad8b1610a205ee75e5563233aec`. Netlify returned `state=ready`, `context=deploy-preview`, `review_id=81`, the matching branch and commit, `published_at=null`, and `available_functions=[]` for deploy `6b0c1db9d084eddf86eb6790`. It reported the [immutable portal URL](https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/portal/) and [PR #81 alias](https://deploy-preview-81--revitalizedacademy.netlify.app/portal/). The frozen source selects project `bvooallokgfktssadsrv` in `config/staging-preview.json`. A compatible hosted candidate needs the isolated `ferlxtisjxdvkjkgkqiy` binding and the Office runtime.

## Preview fixture verification

A preview-only SQL query joined these seven exact aliases to `auth.users` and returned `auth_matches=0` on each row. There are no exact Auth IDs to read back roles, grants, workspaces or observed assurance levels. The names below are reserved fixture identifiers.

| Alias | Auth matches | Required configuration after creation |
| --- | ---: | --- |
| `rva-r4-2-staff@example.invalid` | 0 | Active Staff, signed agreements, Staff membership and Programs/Content Library grants, AAL1 |
| `rva-r4-2-advocate@example.invalid` | 0 | Active Health Advocate profile and agreement, Office grant and membership, AAL1 |
| `rva-r4-2-client@example.invalid` | 0 | Client membership and AAL1, enrollment in published R4-2 Preview Course with R4-2 Preview Lesson and its player content |
| `rva-r4-2-multi@example.invalid` | 0 | Staff, Health Advocate and Client memberships and grants on one identity, AAL1, one open task for each workspace |
| `rva-r4-2-mfa@example.invalid` | 0 | Staff membership and sample Roadmap grant, AAL1 initially, fresh operator-enrollable TOTP and a normal verified AAL2 challenge |
| `rva-r4-office-incident@example.invalid` | 0 | Active Health Advocate profile and contact, applicable policy, signed NDA, approved role and permissions, active Office grant and membership, AAL1 |
| `rva-r4-office-control@example.invalid` | 0 | Health Advocate with Office grant and membership, AAL1. Distinguishing historical passing-cohort records remain unestablished |

The same failure prevented supported Auth Admin creation before submission for each row. The preview management lookup returned `NotFoundException: Project not found`. The preview Auth health GET returned `HTTP=000 curl_exit=56`, with `CONNECT tunnel failed, response 403`. SQL read access exists. It does not supply a supported Auth Admin API operation or an operator channel for fixture credentials. Provisioning needs preview Auth Admin access to this project and a secure operator channel, followed by app role/workspace/grant readback and normal sign-in checks.

The preview-only app catalog query returned `{"mfa_catalog":"auth.mfa_factors","lesson_workspace_relation":null,"office_access_relation":null,"lesson_workspace_routines":0}`. Course enrollment and multi-role tasks still require the matching reviewed app backend and the created Auth IDs. The production project was outside this check.

## Route staging

[Route A](RVA_ROUND8_R8-2_ROUTE_A.md) and [Route B](RVA_ROUND8_R8-2_ROUTE_B.md) point to the verified migration source, immutable preview and exact synthetic fixture identifiers. The [ordered cases](RVA_ROUND8_R8-2_PORTAL_CASES.md) name expected results and evidence. The engineer preflight returned the following boundary after passing shell syntax and preparing the immutable/alias portal URLs, both runtime-config URLs and the Auth health URL.

```text
Stopped before the first HTTPS GET https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/portal/
```

The actual `--probe` exited 1. Each of the five GETs returned `HTTP=000 curl_exit=56` with CONNECT 403. Route B was refreshed with independently verified metadata and the exact fixture readback, with no browser sign-in attempt. Both routes fail the one-pass standard on the missing deploy functions, isolated deployment binding, seven identities and app data. Staff, Health Advocate and Client routing, My Work, Content Library, generic course player, direct Office, switcher Office, and header dropdown and authenticator each remain NOT REACHED. There are zero hosted passes and zero reached app failures.

## Migration evidence

At exact migration SHA `5016efd66f064ad8b1610a205ee75e5563233aec`, `npm run check:js` reported `81 JavaScript files pass syntax checks.` The targeted run across course workspace/integration, nutrition, habit persistence, document upload, message persistence and attachments, and environment reported `tests 71, pass 71, fail 0`. The full local frontend suite reported `tests 537, pass 510, fail 0, skipped 27`. Deno `2.9.6` was recovered using the CI-pinned version. The full frozen Edge suite exited 1 at `staff-agreement-sign/handler.ts:3:8` with `JSR package manifest for @supabase/functions-js failed to load`. Its request to `https://jsr.io/@supabase/functions-js/meta.json` returned CONNECT 403. The unaffected frozen `vitality_resume_test.ts` suite reported `18 passed, 0 failed`. GitHub’s pull-request workflow lookup returned `workflow_runs:[]` for this head. Its combined status listed only `netlify/revitalizedacademy/deploy-preview: success`. The GitHub Actions REST probe returned `CONNECT tunnel failed, response 403`. The loopback PostgreSQL regression used the CI-pinned `pgvector/pgvector:0.8.2-pg17` image and reported `Restored live baseline + forward migrations into an empty local database.` followed by `tests 242, pass 242, fail 0`. The test container was removed after the suite. The green workflow #402 belongs to the earlier `3f4b112e5a91a2129394333128c47a9dd9516ded` SHA.

The migration source includes member course workspace, nutrition tracking, habitual goal tracking, client document upload and message persistence/attachments. It has no tracked Holistic Clarity Module 1 lesson draft. R8-2 covers generic course playback and scrolling at 1440×900 and 390×844, and YouTube embed-by-link through the enrolled synthetic lesson. R8-3 owns Module 1 curriculum and rendered proof.

At R8-2 base `381b71fdfd9cef39ff976baae026bbf79410e96e`, the environment and Content Library suites returned `tests 31, pass 31, fail 0`. A local review-context build with a synthetic key printed `{ files: 321, environment: 'staging' }` and verified the generated runtime config contains the approved preview project, review origin and synthetic payment mode. Those outputs verify source behavior only.

## Blocker register

```text
Portal hosted verification (nine cases); R8-2; it is a hosted proof run awaiting the allowlist step
Seven preview Auth fixtures; R8-2; each exact alias has zero Auth matches and supported Auth Admin is unavailable (preview project management NotFoundException, Auth origin HTTP 000 with CONNECT 403), so each needs approved preview Auth Admin access, secure operator credential handling and configuration readback
Office passing-control fixture; R8-2; distinguishing historical passing-cohort configuration remains unestablished from the predecessor records
Migration hosted candidate; R8-2; existing frozen deploy 6b0c1db9d084eddf86eb6790 has no Office function and its source binds bvooallokgfktssadsrv, so an isolated deploy with the approved fixture project binding and matching functions remains required
Preview course and My Work data; R8-2; preview has zero member_lesson_workspace routines and no client or multi-role Auth IDs to link enrollment or open work items
Migration remote and Edge regression gate; R8-2; current SHA has no pull-request workflow results returned by the GitHub connector, Actions API returned CONNECT 403, and the full frozen Edge suite on CI-pinned Deno 2.9.6 exits 1 at the @supabase/functions-js JSR manifest with CONNECT 403
Holistic Clarity migration curriculum; R8-2; exact migration SHA contains generic player but no tracked Module 1 lesson draft, with curriculum build and render proof owned by R8-3
```
