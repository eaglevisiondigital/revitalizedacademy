# Round 11 preview identity and portal recovery

## Opening record

| Source | GitHub readback | Result used here |
| --- | --- | --- |
| [PR #144](https://github.com/eaglevisiondigital/revitalizedacademy/pull/144) | `rva-round10-r10-6`, `20e27ed1a10ec47efefe48f9a7e1c52cd0717f61` | The pull and branch refs agree. The PR identifies the preview identity and portal recovery handoff. [R10-6 dispositions](RVA_ROUND10_R10-6_EVIDENCE.md) |
| [PR #146](https://github.com/eaglevisiondigital/revitalizedacademy/pull/146) | `rva-round10-r10-8`, `8e5e498056621ba0508f29a9d5ff4444aac9b12e` | The [final register](https://github.com/eaglevisiondigital/revitalizedacademy/blob/8e5e498056621ba0508f29a9d5ff4444aac9b12e/docs/health-hope-live-h14/R10-FINAL-BLOCKER-REGISTER.md) carries 15 R10-6 rows. The updated list below retains the same 15 named items. |
| [PR #81](https://github.com/eaglevisiondigital/revitalizedacademy/pull/81) | `codex/rva-client-migration-20261128`, `5016efd66f064ad8b1610a205ee75e5563233aec` | The frozen migration source stayed at this head. Netlify serves deploy `6b0c1db9d084eddf86eb6790` at the immutable host and PR #81 alias. |
| [PR #139](https://github.com/eaglevisiondigital/revitalizedacademy/pull/139), [PR #137](https://github.com/eaglevisiondigital/revitalizedacademy/pull/137) | `9918de75bdb0f6d00aff3e18a0c33d86953a664d`, `6e9a3b0dad8c83ad4d59d12de6f6172cb4b2fc35` | The R10-1 establishment quotes the R9-7 local provider chain and hosted proof status. |
| [PR #135](https://github.com/eaglevisiondigital/revitalizedacademy/pull/135) | `dfbb83f06401362bbbf0457143622f307f540f28` | Establishes the reported V3 branch and missing Git object. |

At opening the managed environment reported restricted networking, enforced `allowed_hosts=[]`, and preset `package_managers`. The [R11-1 opening establishment](https://github.com/eaglevisiondigital/revitalizedacademy/blob/30b2c2050b164a5d11137068d534240862fc0cc3/docs/RVA_ROUND11_R11-1_ESTABLISHMENT.md) agrees on the predecessor mapping and the source dispositions below. The historical hosted portal baseline remains **0/9 cases reached**.

## Fixtures and preview data

Round 10 recorded zero matching Auth users and zero verified TOTP users for each of seven reserved synthetic addresses. The [same readback query](RVA_ROUND9_R9-2_FIXTURE_READBACK.sql) ran this round against `ferlxtisjxdvkjkgkqiy`. Every named fixture again returned `auth_matches=0`, `confirmed=null`, `verified_totp_users=0`. The separate recovery readback returned `{"exact_user_rows":0,"wrong_user_rows":0,"confirmed_without_password":0}`.

| Preview-only fixture | Required post-provisioning readback |
| --- | --- |
| `rva-r4-2-staff@example.invalid` | Active Staff, signed agreements, Staff workspace, Programs and Content Library grants and live AAL1. |
| `rva-r4-2-advocate@example.invalid` | Approved Health Advocate profile, applicable agreement, active Office grant and workspace and live AAL1. |
| `rva-r4-2-client@example.invalid` | Active Client workspace, synthetic eligibility, named sample course enrollment, published sample lesson and linked video and live AAL1. |
| `rva-r4-2-multi@example.invalid` | Active Staff, Health Advocate and Client workspaces, all three named My Work tasks and live AAL1. |
| `rva-r4-2-mfa@example.invalid` | Staff workspace and sample Roadmap grant, privately enrolled verified authenticator and live AAL2 after challenge. |
| `rva-r4-office-incident@example.invalid` | Linked profile, signed synthetic NDA, approved roles and permissions, active Office grant and workspace and live AAL1. |
| `rva-r4-office-control@example.invalid` | Active, approved Office grants and workspace and live AAL1. The distinct historical passing setup remains unestablished. |

The project URL lookup returned `https://ferlxtisjxdvkjkgkqiy.supabase.co`. Supported project management `get_project` returned `NotFoundException: Project not found`, and anonymous Auth health returned `curl_exit=56 origin_http=000 connect_http=403`. The read-only SQL connection did not provide a supported Auth Admin route, a private test sign-in or verified authenticator enrollment. The configuration and AAL values in the table are the fixture contracts. The query returned no corresponding identities to verify.

```json
{"lesson_workspace_relation":false,"lesson_workspace_routine":false,"office_operation_rpc":true,"office_membership_relation":true,"sample_course_matches":0,"holistic_clarity_matches":0}
```

## Hosted migration configuration and source proof

Round 10 recorded the immutable historical review deploy as ready at the frozen migration head, with zero bundled functions. Fresh Netlify readback returned `state=ready`, `context=deploy-preview`, `review_id=81`, `commit_ref=5016efd66f064ad8b1610a205ee75e5563233aec`, `published_at=null`, `available_functions=0`. That frozen commit's `config/staging-preview.json` sets `https://bvooallokgfktssadsrv.supabase.co`. The project required for this proof is `https://ferlxtisjxdvkjkgkqiy.supabase.co`. Both public runtime-config GETs stopped at CONNECT 403. The latest compatible candidate remains unestablished.

R10-6's `scripts/staging/config.cjs` requires `RVA_PORTAL_PREVIEW_PUBLISHABLE_KEY` for PR #81, then pins the local build to the approved ref and exact preview origins. A local build with a synthetic public input returned:

```text
PR #81 build without dedicated publishable input: rejected
PASS built runtime order portal/index.html
PASS built runtime order portal/password-reset.html
{"files":321,"projectRef":"ferlxtisjxdvkjkgkqiy","environment":"staging","paymentMode":"synthetic","allowedOrigins":["https://deploy-preview-81--revitalizedacademy.netlify.app","https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app"],"recoveryRedirect":"https://deploy-preview-81--revitalizedacademy.netlify.app/portal/password-reset.html"}
```

To complete the hosted pointing change, the corrected source needs a new isolated review deploy with the actual preview-only publishable input and Office runtime registered to the same preview project. Read back the new immutable deploy source, alias, origins, project and Office function, then verify those origins in Auth configuration before opening a fixture session.

GitHub returned `workflow_runs=[]` for the frozen migration SHA. Combined status returned only `netlify/revitalizedacademy/deploy-preview: success`. `deno test --frozen --config supabase/functions/deno.json tests/edge/` from an exact-SHA archive reached `staff-agreement-sign/handler.ts:3:8` and stopped with `JSR package manifest for '@supabase/functions-js' failed to load. Import 'https://jsr.io/@supabase/functions-js/meta.json' failed.` An anonymous manifest probe returned CONNECT 403.

## Runtime-bound recovery replay

R9-7 corrected the earlier production literal. The migration line now uses the supported runtime Auth client in `portal/portal.js:854` and takes `redirectTo` from `environment.recoveryRedirect`. `portal/password-reset.html:68` initializes the callback client from the same `RVA_ENV`. The callback declines to initialize without it. Staff invitation setup retains its separate route and completion behavior. Both preview and production mapping contracts passed in the local suite. Production mapping was tested offline.

```text
$ node --test tests/portal-password-recovery.cjs tests/environment.cjs tests/staff-email-reconciliation.cjs
Local mock transport: request 1, recovery event 1, captured message 1, password update 1, fresh signed-in identity 1.
Wrong email: approved generic acknowledgement, mock recovery events 0, captured messages 0.
tests 41, pass 41, fail 0, skipped 0
$ node --test tests/*.cjs
tests 543, pass 516, fail 0, skipped 27
```

A fresh disposable local replay of the fixed portal and callback used GoTrue `v2.177.0`, Mailpit `v1.26.0` and the deployed pages' pinned Supabase browser SDK `2.57.4`. The harness directed Auth requests to loopback. Mail stayed inside the isolated capture container. As in R9-7, the fresh login opened a new browser context independently of jsdom navigation. The local SMTP interval was set to one second to run the synthetic invite and reset in one pass.

```text
LOCAL fixture: invite HTTP 200, generated magic link HTTP 200, verification HTTP 303, confirmed=true, password=false.
LOCAL exact email: POST /recover HTTP 200, recovery events +1, captured messages +1, link HTTP 303, callback form displayed, PUT /user HTTP 200, password=true.
LOCAL fresh sign-in: POST /token HTTP 200 for exact synthetic identity.
LOCAL wrong email: POST /recover HTTP 200, same acknowledgement, recovery events +0, captured messages +0, control Auth rows 0.
```

The historical recovery comparison deploy `6b0c1f0ebd18819b88c1e767` remains ready from commit `af1070f8b969960141b0183fce98e1b403f8b9b2` on PR #92. It predates and lacks this fix and its historical source uses production Auth. The missing compatible candidate, exact initially passwordless fixture and hosted capture configuration leave the [recovery pack](RVA_ROUND11_R11-6_RECOVERY_REPLAY.md) below one-pass readiness. No hosted recovery POST ran.

## V3 reference

Round 10 documented the exact recorded branch `codex/roadmap-v3-intelligence` and SHA `cbc1a925913867dab27777bd28c3fc36c9b04b68`. An exact fresh fetch returned `fatal: remote error: upload-pack: not our ref cbc1a925913867dab27777bd28c3fc36c9b04b68` with exit 128. The GitHub remote advertises neither that branch nor a `roadmap-v3` tag. The nearby advertised `codex/rva-wave2-integration-20261101` points to `fad394ef683b711ba34866ec614bed71a26cee93`, which the predecessor inspected as supporting documentation. Resolving the supplied reference still requires the exact Git object, or the reviewed V3 generator and renderer source plus the November 29 rendered artifact, from the source owner or task-record holder through DT. The failure does not establish why the object is unavailable.

## Portal and recovery pack checks

The [portal pack](RVA_ROUND11_R11-6_PORTAL_PACK.md) carries the nine ordered cases and the Route B evidence fields. The staging dry run checked the exact migration commit and prepared seven GETs, then stopped before the anonymous GET of `https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/portal/`. All seven separate diagnostic requests returned `curl_exit=56 origin_http=000 connect_http=403`. The [recovery pack](RVA_ROUND11_R11-6_RECOVERY_REPLAY.md) dry run verified local callback syntax, built script order and the fresh test record. Its first network step is the anonymous GET of `https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/`, which independently returned `curl_exit=56 origin_http=000 connect_http=403`. Hosted portal acceptance remains **0/9 reached**. The hosted recovery chain remains **not reached**. Both routes still require verified inputs beyond connectivity.

## Hosted retry after the reported domain save

DT relayed that `6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app` was saved in Additional allowed domains at 8:59 PM CST on November 29. At 9:00:02 PM CST the live managed environment still reported restricted and enforced `allowed_hosts=[]`, with `package_managers` as its preset and the reported domain absent from effective allowed hosts. The portal and recovery staging dry run verified migration commit `5016efd66f064ad8b1610a205ee75e5563233aec`. The subsequent anonymous GETs produced the following results.

```text
GET https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/portal/ curl_exit=56 origin_http=000 connect_http=403
GET https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/runtime-config.js curl_exit=56 origin_http=000 connect_http=403
GET https://deploy-preview-81--revitalizedacademy.netlify.app/portal/ curl_exit=56 origin_http=000 connect_http=403
GET https://deploy-preview-81--revitalizedacademy.netlify.app/member/ curl_exit=56 origin_http=000 connect_http=403
GET https://deploy-preview-81--revitalizedacademy.netlify.app/runtime-config.js curl_exit=56 origin_http=000 connect_http=403
GET https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/ curl_exit=56 origin_http=000 connect_http=403
GET https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health curl_exit=56 origin_http=000 connect_http=403
```

Portal acceptance remained **0/9 reached** and recovery reached **zero hosted steps**. All 15 blocker rows below stand.

## Blocker register

```text
Portal hosted verification (nine cases); R11-6; it is a hosted proof run awaiting the allowlist step
Portal forgot-password hosted chain and wrong-email control; R11-6; it is a hosted proof run awaiting the allowlist step
rva-r4-2-staff@example.invalid; R11-6; exact Auth count 0, Auth health CONNECT 403, supported project lookup NotFoundException, requires supported preview Auth Admin creation and Staff agreement, grants, workspace and live AAL1 readback
rva-r4-2-advocate@example.invalid; R11-6; exact Auth count 0, Auth health CONNECT 403, supported project lookup NotFoundException, requires supported preview Auth Admin creation and Health Advocate profile, agreement, Office grant, workspace and live AAL1 readback
rva-r4-2-client@example.invalid; R11-6; exact Auth count 0, Auth health CONNECT 403, supported project lookup NotFoundException, requires supported preview Auth Admin creation and synthetic eligibility, Client workspace, sample enrollment and live AAL1 readback
rva-r4-2-multi@example.invalid; R11-6; exact Auth count 0, Auth health CONNECT 403, supported project lookup NotFoundException, requires supported preview Auth Admin creation and three workspace memberships, three named tasks and live AAL1 readback
rva-r4-2-mfa@example.invalid; R11-6; exact Auth count 0 and verified TOTP count 0, Auth health CONNECT 403, supported project lookup NotFoundException, requires supported preview Auth Admin creation, Staff and sample Roadmap grants, private verified authenticator enrollment and live AAL2 readback
rva-r4-office-incident@example.invalid; R11-6; exact Auth count 0, Auth health CONNECT 403, supported project lookup NotFoundException, requires supported preview Auth Admin creation and approved NDA, role and permissions, Office grant, workspace and live AAL1 readback
rva-r4-office-control@example.invalid; R11-6; exact Auth count 0, Auth health CONNECT 403, supported project lookup NotFoundException, requires the documented materially distinct passing control and supported preview Auth Admin creation with configuration and live AAL1 readback
Migration hosted candidate; R11-6; ready immutable 6b0c1db9d084eddf86eb6790 derives from source bound to bvooallokgfktssadsrv and has zero functions, requires a new immutable deploy of corrected source with actual ferlxtisjxdvkjkgkqiy public input plus exact origin binding and Office runtime readback
Preview course and My Work data; R11-6; approved project returned zero sample and Holistic Clarity courses and lacks the lesson workspace relation and routines, requires compatible preview schema and named synthetic course, enrollment and tasks tied to verified identities
Migration remote and Edge regression gate; R11-6; frozen SHA GitHub returned zero PR workflow runs and only Netlify preview status, fresh frozen Edge execution stopped at the @supabase/functions-js JSR manifest with CONNECT 403, requires matching successful gate or a complete frozen Edge run at that SHA
Portal recovery hosted candidate and fixture readiness; R11-6; historical Office candidate lacks the callback fix and derives from production-bound source, exact synthetic Auth count 0, requires immutable corrected candidate with approved preview binding and a confirmed initially passwordless fixture
Portal recovery Auth and mail configuration; R11-6; supported project management returned NotFoundException, requires readback of exact approved preview callback and a private capture-only email or artifact-only mechanism
V3 source reference; R11-6; GitHub rejected exact fetch for cbc1a925913867dab27777bd28c3fc36c9b04b68 as not our ref, requires exact Git object or reviewed generator and renderer plus November 29 artifact from source owner or task-record holder through DT
```
