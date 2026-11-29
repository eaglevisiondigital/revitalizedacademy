# R7-2 portal fixtures and client migration

## Opening record

The [Round 6 final register](https://github.com/eaglevisiondigital/revitalizedacademy/blob/f9b3ebc0b3c01630459e0d7b7e76a372490d696b/docs/health-hope-live-h14/R6-FINAL-BLOCKER-REGISTER.md) is on PR #111, head `f9b3ebc0b3c01630459e0d7b7e76a372490d696b`. Its portal rows carried the nine hosted cases, seven Auth fixtures, the passing-control fixture configuration, the migration preview candidate, course and task data, and the current remote regression gate. The portal owner record is PR #116, `codex/rva-r6-2-portal-fixtures`, head `c42b4c57b59b59b68307d2a79eebf970024fcdce`, advanced from the register's `95fe188e262e5d851387f97edb676b7a2f9860e0`. Its [Round 6 record](RVA_ROUND6_R6-2_EVIDENCE.md) confirms a locally tested preview-binding option and partial pack staging. It records zero matching Auth users, no hosted passes, no reproduced application failures and nine cases never reached.

GitHub pull refs confirm that R5-2 is PR #107 at `0ec82bab9c9177d829f247f09784836e731d0073` and R4-2 is PR #102 at `ad5528e801968154e809905b6218ea22c1405e04`. The bundle's PR #100 reference resolves to `cc2b913d9fd11e9f022460a876f273c59be8ce39` and is the Founder Roadmap line. The R7-2 build also uses the independently verified Content Library source from R6-5 PR #112 at `0d77da75b74470469c26dc7cbaae107a3b5dfe2e`.

GitHub advertises `codex/rva-client-migration-20261128` at `5016efd66f064ad8b1610a205ee75e5563233aec`. Netlify independently returned `state: ready`, `context: deploy-preview`, that exact commit and branch, `published_at: null`, and `available_functions: []` for [deploy 6b0c1db9d084eddf86eb6790](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0c1db9d084eddf86eb6790). Its reported URLs are the [immutable preview](https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/portal/) and [PR #81 alias](https://deploy-preview-81--revitalizedacademy.netlify.app/portal/). The opening environment snapshot supplied by the round coordinator reports `allowed_hosts: []` with the package-managers preset active.

## Preview fixture readback

The Supabase connector addressed to project `ferlxtisjxdvkjkgkqiy` returned `[]` for the exact alias query:

```sql
select lower(email) as alias, count(*) as matches
from auth.users
where lower(email) in (
  'rva-r4-2-staff@example.invalid', 'rva-r4-2-advocate@example.invalid',
  'rva-r4-2-client@example.invalid', 'rva-r4-2-multi@example.invalid',
  'rva-r4-2-mfa@example.invalid', 'rva-r4-office-incident@example.invalid',
  'rva-r4-office-control@example.invalid'
)
group by lower(email)
order by alias;
```

The supported Auth Admin creation step is blocked before submission for every row. The project management lookup returned `NotFoundException: Project not found`. `GET https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health` returned `HTTP=000 curl_exit=56` with `CONNECT tunnel failed, response 403`. The environment declares no preview Auth Admin credential, and the SQL connector exposes no supported Auth Admin operation. Each row needs supported preview Auth Admin access and a secure operator credential channel, followed by the listed app readback. No Auth user ID, application role, grant, workspace membership or authenticated AAL was available to verify for these exact accounts.

| Exact synthetic preview identity | Auth matches | Application configuration and readback still required |
| --- | ---: | --- |
| `rva-r4-2-staff@example.invalid` | 0 | Active Staff, signed staff agreements, Staff membership, Programs and Content Library grants, normal sign-in at AAL1. |
| `rva-r4-2-advocate@example.invalid` | 0 | Health Advocate, linked active profile and agreement, active Office grant and workspace membership, AAL1. |
| `rva-r4-2-client@example.invalid` | 0 | Client role and membership, AAL1, enrolled in published `R4-2 Preview Course` with `R4-2 Preview Lesson`, YouTube link, authored question and scrollable lesson text. |
| `rva-r4-2-multi@example.invalid` | 0 | Staff, Advocate and Client roles, respective grants and workspace memberships on one Auth ID, AAL1 and assigned open items `R4-2 Staff Task`, `R4-2 Health Advocate Task` and `R4-2 Client Task`. |
| `rva-r4-2-mfa@example.invalid` | 0 | Staff membership and a sample Roadmap grant, initial AAL1, operator-enrolled verified TOTP and normal challenge reaching AAL2. DT needs fresh enrollment. |
| `rva-r4-office-incident@example.invalid` | 0 | Health Advocate with linked active profile and contact, applicable policy, signed NDA, approved role and permissions, active Office grant and membership, AAL1. |
| `rva-r4-office-control@example.invalid` | 0 | Health Advocate with Office grant and membership and AAL1; the historical inputs distinguishing the passing cohort remain unestablished in the owner records. |

A second preview-only SQL query returned `{"mfa_catalog":"auth.mfa_factors","lesson_workspace_relation":null,"office_access_relation":null,"lesson_workspace_routines":0}`. The preview requires the reviewed app backend and migrations before role-linked course/task and Office readback can be completed. Both queries were read-only. No invitation was sent and no preview or production app data was mutated.

## Migration gate and local completion

At the exact GitHub migration head, the targeted member-course, nutrition, habits, client documents, message attachment and environment tests reported `tests 155, pass 155, fail 0`. The frontend regression reported `tests 537, pass 510, fail 0, skipped 27`. JavaScript syntax checking reported `81 JavaScript files pass syntax checks.` The linked review build reported `{ files: 321, environment: 'staging' }`. The loopback PostgreSQL run restored the baseline and forward migrations and reported `tests 242, pass 242, fail 0`. The frozen Edge suite could not load `https://jsr.io/@supabase/functions-js/meta.json` for `supabase/functions/staff-agreement-sign/handler.ts:3:8`; no Edge result is claimed. GitHub's pull-request workflow connector returned `{"workflow_runs":[]}` for this head, while the shell Actions endpoint returned `Forbidden`. The earlier green workflow #402 pertains to `3f4b112e5a91a2129394333128c47a9dd9516ded`.

The R7-2 branch ports the existing top-level Content Library and its Programs shortcut from `1e8f1b5076a159e0a557ef9ccc0a8168cb1e5d9e`, with the companion management placement from `abcf446d05fd4c100af3cb9300ba4252c3284e79`. The combined local regression on R7-2 at `073fb30c280d19a7a7efd6cd74d56973e12a714e` returned `tests 31, pass 31, fail 0`, including a DOM test proving that the top-level entry and Programs shortcut both reach the Courses view and Knowledge Base control. The candidate review build with a synthetic publishable-key value reported `{ files: 321, environment: 'staging' }` and verified that its generated runtime configuration selected `ferlxtisjxdvkjkgkqiy`, the review origin and synthetic payments. The old immutable deploy's source binding is `bvooallokgfktssadsrv`, and the old deploy metadata has no functions. A compatible isolated preview still needs the real preview public binding and the applicable Office runtime and backend, followed by independent deploy confirmation. The R7-2 changes are local source changes and have no hosted result.

Generic course-player coverage is video left on desktop and top on mobile, independent scrolling of Information, Lesson Q&A and Personal notes, and YouTube embed by link. R7-3 owns the curriculum-specific Module 1 render proof. This branch includes the generic course player and the other migration surfaces checked above. Its tracked files do not contain the Holistic Clarity Module 1 curriculum.

## Route staging

- [Route A](RVA_ROUND7_R7-2_ROUTE_A.md), [Route B](RVA_ROUND7_R7-2_ROUTE_B.md) and the shared [case list](RVA_ROUND7_R7-2_PORTAL_CASES.md) bind the evidence to migration source `5016efd66f064ad8b1610a205ee75e5563233aec` and the immutable review deploy. The handoff's own code was re-verified at `073fb30c280d19a7a7efd6cd74d56973e12a714e`.
- `bash -n scripts/rva-r6-2-portal-preflight.sh` passed. Its `--dry-run` exited 0 after preparing the pinned and alias portal and runtime URLs plus the preview Auth health URL, stopping at `Stopped before the first HTTPS GET https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/portal/`.
- The `--probe` exited 1: each of the five requests returned `HTTP=000 curl_exit=56`, `CONNECT tunnel failed, response 403`. Config and app response bodies could not be read over Route A. Route B was reviewed against the independently retrieved Netlify deployment metadata and preview SQL readback. The DT browser did not execute the nine sign-in cases.
- The mechanical dry run proves the HTTPS boundary only. The unrelated fixture, data and deployment gaps fail the one-pass criteria for both routes. In order, staff routing, advocate routing, client routing, My Work, Content Library, course player, direct Office entry, switcher Office entry, and dropdown and authenticator each remain **NOT REACHED**. This is zero hosted passes and zero application failures observed.

## Blocker register

```text
Portal hosted verification (nine cases); R7-2; it is a hosted proof run awaiting the allowlist step
Seven preview Auth fixtures; R7-2; exact-alias preview Auth readback returned zero matches and supported Auth Admin is unavailable (preview project management NotFoundException, Auth origin HTTP 000 with CONNECT 403, no preview Auth Admin credential bound)
Office passing-control fixture; R7-2; distinguishing historical passing-cohort configuration remains unestablished in the predecessor records
Migration hosted candidate; R7-2; visible deploy 6b0c1db9d084eddf86eb6790 has no deployed functions and its frozen source binds bvooallokgfktssadsrv, so the verified fixture project binding and required Office function remain missing from its deployed candidate
Preview course and My Work data; R7-2; preview has zero member_lesson_workspace routines and no exact client or multi-role Auth IDs for linking enrollment or open work items
Migration remote regression gate; R7-2; GitHub pull-request workflow lookup returned zero runs at 5016efd66f064ad8b1610a205ee75e5563233aec, shell Actions access returned Forbidden, and the local Edge test is blocked at the @supabase/functions-js JSR manifest
```
