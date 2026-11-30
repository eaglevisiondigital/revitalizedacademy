# R9-2 preview identities, portal proof and migration

## Opening state

GitHub identifies open draft [PR #126](https://github.com/eaglevisiondigital/revitalizedacademy/pull/126) on `codex/rva-round8-r8-2` at `0aaf0772b0535a2bfb26ff0fa8551aa4458da7e5` and open draft [PR #122](https://github.com/eaglevisiondigital/revitalizedacademy/pull/122) at `381b71fdfd9cef39ff976baae026bbf79410e96e`. The remote pull refs and PR metadata agree. PR #126 records 510 frontend passes, 27 skips and 242 database passes. Its seven fixture aliases had zero Auth matches. No fixture configuration was built and read back. The passing-control distinction was unestablished and preview course and My Work seed data were remaindered. No hosted case stands PASS and no case reached a reproduced application FAIL. Staff routing, Health Advocate routing, client routing, combined My Work, Content Library, course player, direct Office, Office via switcher, and staff header/authenticator are all carried as NOT REACHED. [Round 8 owner record](RVA_ROUND8_R8-2_EVIDENCE.md)

The [Round 8 register](https://github.com/eaglevisiondigital/revitalizedacademy/blob/71c6fb125692e97054f402aae5444371f85c8b88/docs/health-hope-live-h14/R8-FINAL-BLOCKER-REGISTER.md) and [staging inventory](https://github.com/eaglevisiondigital/revitalizedacademy/blob/71c6fb125692e97054f402aae5444371f85c8b88/docs/health-hope-live-h14/R8-STAGING-INVENTORY.md), at PR #123 SHA `71c6fb125692e97054f402aae5444371f85c8b88`, list the same fixture, candidate, data and regression remainders. The live environment status in this round showed restricted networking, enforced and current revision 1, `allowed_hosts=[]`, and `presets=[package_managers]`.

GitHub advertised `codex/rva-client-migration-20261128` and open draft [PR #81](https://github.com/eaglevisiondigital/revitalizedacademy/pull/81) at `5016efd66f064ad8b1610a205ee75e5563233aec`. Netlify independently reported state Ready, context Deploy Preview, review 81, commit `5016efd66f064ad8b1610a205ee75e5563233aec`, `published_at=null` and `available_functions=[]` for `6b0c1db9d084eddf86eb6790`. It serves the [immutable URL](https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/portal/) and [review alias](https://deploy-preview-81--revitalizedacademy.netlify.app/portal/). The frozen source defaults to Supabase project `bvooallokgfktssadsrv`. The separately approved host `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app` is ready Office-recovery Deploy Preview #92 at `af1070f8b969960141b0183fce98e1b403f8b9b2`.

## Preview fixtures

The [fixture SQL](RVA_ROUND9_R9-2_FIXTURE_READBACK.sql) ran against connector project `ferlxtisjxdvkjkgkqiy`. It returned `auth_matches=0`, `confirmed=null` and `verified_totp_users=0` for every alias. The supported management lookup returned `NotFoundException: Project not found`. The preview Auth health GET returned `curl_exit=56 origin_http=000 connect_http=403` and no preview Admin credential is bound in this environment. The next blocked stage for each alias is confirmed synthetic account creation through the supported preview Auth Admin path. It requires access to that project through Auth Admin and an operator credential binding. The exact post-create readback remains below.

| Fixture identifier | Auth matches | Configuration still to verify |
| --- | ---: | --- |
| `rva-r4-2-staff@example.invalid` | 0 | Active Staff role, signed applicable agreements, Staff workspace, Programs and Content Library grants, live AAL1 session. |
| `rva-r4-2-advocate@example.invalid` | 0 | Active Health Advocate and applicable agreement, linked approved profile, active Office grant and workspace membership, live AAL1 session. |
| `rva-r4-2-client@example.invalid` | 0 | Active Client workspace membership and paid-access eligibility on the synthetic fixture, live AAL1 session, active enrollment in **R4-2 Preview Course** with published **R4-2 Preview Lesson** and approved sample video. |
| `rva-r4-2-multi@example.invalid` | 0 | One Auth identity with active Staff, Health Advocate and Client roles and grants, all three workspace memberships, live AAL1 session and all three named My Work tasks. |
| `rva-r4-2-mfa@example.invalid` | 0 | Active Staff workspace, promised sample Roadmap grant, private synthetic TOTP enrollment and verified factor, normal challenge yielding live AAL2 with a redacted assurance readback. |
| `rva-r4-office-incident@example.invalid` | 0 | Active Health Advocate workspace with linked profile and contact, signed NDA and applicable policy, approved role and permissions, active Office grant, live AAL1 session. |
| `rva-r4-office-control@example.invalid` | 0 | Active Health Advocate workspace and Office grant with live AAL1, plus documented passing-cohort grant, agreement, permissions and cohort distinction supplied as synthetic configuration. That distinction remains unestablished. |

The readback returned `lesson_workspace_relation=false`, `lesson_workspace_routine=false`, `sample_course_matches=0`, and `holistic_clarity_matches=0`. It confirmed `office_operation_rpc=true` and `office_membership_relation=true`. Those two database definitions exist independently of the frozen Netlify deployment's empty Functions inventory. With zero relevant Auth IDs, no enrollments, task ownership or Office grant configuration could be assigned and read back. The control fixture derives from the documented pattern only. Its prior Office record leaves the distinguishing configuration unestablished. [Round 8 Office evidence at PR #124](https://github.com/eaglevisiondigital/revitalizedacademy/blob/4c780069278bd3130d33d7883a6f0f4876ea73dd/docs/round8-r8-1-office-evidence.md)

## Route staging and hosted results

The [Route A procedure](RVA_ROUND9_R9-2_ROUTE_A.md) and [Route B DT procedure](RVA_ROUND9_R9-2_ROUTE_B.md) share the [nine exact cases](RVA_ROUND9_R9-2_PORTAL_CASES.md). The dry run checked shell syntax and the exact local commit object; it prepared the immutable and alias entry and runtime checks, the approved Office host and preview Auth. Its last line and the first live probe result were:

```text
STOP before first HTTPS GET https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/portal/
curl: (56) CONNECT tunnel failed, response 403
GET https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/portal/ curl_exit=56 origin_http=000 connect_http=403
Network preflight failed. No hosted browser case was reached.
```

All seven GETs returned the same transport result. The approved Office host was among them. The nine portal cases each ended NOT REACHED at the first HTTPS boundary, before sign-in. Even with transport enabled, the existing deploy cannot be used with the named fixtures until candidate binding, functions, identities and data are verified. Both packs therefore remain below the one-pass standard.

## Migration branch and course-player scope

At `5016efd66f064ad8b1610a205ee75e5563233aec`, the course shell and authenticated generic workspace are present in `member/course-workspace.js` and `20261129015432_member_lesson_workspace.sql`. Nutrition is present in the member nutrition module and backend diary regressions. Habits use the existing member check-in RPC and idempotency tests. Client file uploads and messaging have member UI, Edge handlers and targeted persistence/attachment regressions. The tracked migration source has no authored Holistic Clarity Module 1 lesson draft. R9-3 owns the original curriculum, import ordering and Module 1-specific render. R9-2 covers only generic enrolled lesson navigation, desktop 1440×900 player on the left, mobile 390×844 player above, fixed geometry while information, Lesson Q&A and Personal notes scroll, and conversion of the lesson's YouTube link to an embedded video.

The newer R9-2 candidate inherits the R7-2 top-level Content Library and Programs shortcut. Its opted-in preview build now accepts the matching Netlify immutable permalink alongside the PR alias, preserving the exact alias for callbacks. Mismatched deploy IDs, unrelated origins and wrong project bindings fail local validation. The source change does not advance the immutable PR #81 deploy. Publishing a new isolated review candidate also needs the preview-context public key and Office runtime, with matching backend schema and exact origin bindings.

Local regression output for the current migration SHA and the separately identified R9-2 build follows.

```text
81 JavaScript files pass syntax checks.
Full frontend: tests 537, pass 510, fail 0, skipped 27
Targeted frontend: tests 71, pass 71, fail 0
R9-2 environment and Content Library: tests 31, pass 31, fail 0
Review artifact: { files: 321, environment: 'staging' }
Review alias and immutable permalink: projectRef=ferlxtisjxdvkjkgkqiy paymentMode=synthetic
Restored live baseline + forward migrations into an empty local database.
Database: tests 242, pass 242, fail 0
Staging bootstrap: tests 8, pass 8, fail 0
Frozen Vitality Resume Edge subset: ok | 18 passed | 0 failed
Frozen Edge suite: error: JSR package manifest for '@supabase/functions-js' failed to load.
    at supabase/functions/staff-agreement-sign/handler.ts:3:8
JSR GET: CONNECT tunnel failed, response 403
```

GitHub returned an empty Actions workflow list for `5016efd66f064ad8b1610a205ee75e5563233aec`. Its combined status reports only `netlify/revitalizedacademy/deploy-preview: success`. The prior owner record associates passing regression gate #402 with `3f4b112e5a91a2129394333128c47a9dd9516ded`, not the current SHA. No current GitHub green backend gate was verified.

## Blocker register

```text
Portal hosted verification (nine cases); R9-2; it is a hosted proof run awaiting the allowlist step
rva-r4-2-staff@example.invalid; R9-2; Auth matches 0, Auth origin CONNECT 403 and no supported preview Auth Admin credential bound; requires confirmed synthetic user and Staff role, agreement, grants, membership and AAL1 readback
rva-r4-2-advocate@example.invalid; R9-2; Auth matches 0, Auth origin CONNECT 403 and no supported preview Auth Admin credential bound; requires confirmed synthetic user and Health Advocate profile, agreement, Office grant, membership and AAL1 readback
rva-r4-2-client@example.invalid; R9-2; Auth matches 0, Auth origin CONNECT 403 and no supported preview Auth Admin credential bound; requires confirmed synthetic user and active Client membership, paid access, enrollment and AAL1 readback
rva-r4-2-multi@example.invalid; R9-2; Auth matches 0, Auth origin CONNECT 403 and no supported preview Auth Admin credential bound; requires confirmed synthetic user and all three workspace memberships, task ownership and AAL1 readback
rva-r4-2-mfa@example.invalid; R9-2; Auth matches 0, verified TOTP users 0, Auth origin CONNECT 403 and no supported preview Auth Admin credential bound; requires confirmed synthetic user, active Staff, sample Roadmap grant and private enrollment followed by verified AAL2
rva-r4-office-incident@example.invalid; R9-2; Auth matches 0, Auth origin CONNECT 403 and no supported preview Auth Admin credential bound; requires confirmed synthetic user and signed NDA, approved role and permissions, active Office grant, membership and AAL1 readback
rva-r4-office-control@example.invalid; R9-2; Auth matches 0, Auth origin CONNECT 403, no supported preview Auth Admin credential bound and historical control distinction unestablished; requires documented synthetic control configuration and confirmed account with configuration and AAL1 readback
Migration hosted candidate; R9-2; frozen 6b0c1db9d084eddf86eb6790 uses a different project in source and has zero Netlify functions; requires a ready review deploy with approved preview binding, exact origin and registered Office runtime plus matching backend
Preview course and My Work data; R9-2; preview has zero sample course rows, no lesson-workspace relation or routines and no fixture Auth IDs for enrollment and open tasks; requires scoped preview schema and owned synthetic records
Migration remote and Edge regression gate; R9-2; current SHA has no returned GitHub Actions run, and the full frozen Edge suite stops on the @supabase/functions-js JSR manifest CONNECT 403
Holistic Clarity migration curriculum; R9-3; the migration source has a generic course player and no authored Module 1 draft; the curriculum, transport and module-specific proof are tracked in the R9-3 record
```
