# Round 10 preview identity, portal verification and V3 source

## Round 9 opening records

GitHub advertised the following exact pull and branch heads. The [Round 9 final register](https://github.com/eaglevisiondigital/revitalizedacademy/blob/5060f1901f3398a94e1c7ada8c00dc1a9df435aa/docs/health-hope-live-h14/R9-FINAL-BLOCKER-REGISTER.md) records the inherited fixture, candidate, data, gate, recovery and V3 rows.

| Source | GitHub head | Record |
| --- | --- | --- |
| [#129](https://github.com/eaglevisiondigital/revitalizedacademy/pull/129) | `5060f1901f3398a94e1c7ada8c00dc1a9df435aa` | Final blocker register |
| [#133](https://github.com/eaglevisiondigital/revitalizedacademy/pull/133) | `1e744e5946998b56327b48d064551c2d2e83558e` | [R9-2 evidence](RVA_ROUND9_R9-2_EVIDENCE.md). 510 frontend pass / 27 skip, 242/242 DB, both evidence-branch CI jobs passed, 0/9 hosted cases reached. |
| [#135](https://github.com/eaglevisiondigital/revitalizedacademy/pull/135) | `dfbb83f06401362bbbf0457143622f307f540f28` | [V3 boundary](https://github.com/eaglevisiondigital/revitalizedacademy/blob/dfbb83f06401362bbbf0457143622f307f540f28/docs/r9-8-health-spectrum-stage.md#exact-v3-source-boundary). The exact recorded V3 SHA failed the GitHub lookup. |
| [#137](https://github.com/eaglevisiondigital/revitalizedacademy/pull/137) | `6e9a3b0dad8c83ad4d59d12de6f6172cb4b2fc35` | [Recovery verdict](https://github.com/eaglevisiondigital/revitalizedacademy/blob/6e9a3b0dad8c83ad4d59d12de6f6172cb4b2fc35/docs/R9-7-PORTAL-RECOVERY-EVIDENCE.md). Local 11/11 and provider chain passed. Hosted replay remained unreached. |
| [#81](https://github.com/eaglevisiondigital/revitalizedacademy/pull/81), `codex/rva-client-migration-20261128` | `5016efd66f064ad8b1610a205ee75e5563233aec` | Frozen migration source and deployed review alias |

Round 9 established the seven reservations, the existing database Office operation and membership relation, the separate old and migration review candidates, and the local recovery flow. It found no exact synthetic Auth rows, no verified synthetic TOTP users and no course or lesson workspace fixture state. Proof at each intended fixture identity and both immutable deployment gates remained open. The three interim findings on fixtures, deployed migration mapping and V3 were supported by committed evidence. The callback hardcoding applied to the R9-7 predecessor and historical Office source. R9-7 already corrected its own branch. The migration branch had a different staff-only reset path that already obtained Auth and its callback from the runtime.

## Preview fixtures

The read-only connector query ran against `ferlxtisjxdvkjkgkqiy`. It returned `auth_matches=0`, `confirmed=null`, `verified_totp_users=0` for each of the seven named aliases. The supported management project lookup returned `NotFoundException: Project not found`. The preview Auth health probe returned `curl_exit=56 origin_http=000 connect_http=403`. No supported Auth Admin access was available for confirmed synthetic account creation. The historical record consistently stops before that stage. No evidence establishes a prior creation, deletion, alternate identifier, or provisioning in the other project, so historical causation beyond the documented uncompleted provisioning is unestablished. The two exact Office aliases were also absent in R10-5's independent readback.

| Alias | Required post-create readback |
| --- | --- |
| `rva-r4-2-staff@example.invalid` | Active Staff, signed agreements, Staff workspace, Programs and Content Library grants, live AAL1. |
| `rva-r4-2-advocate@example.invalid` | Approved Health Advocate profile, applicable agreement, active Office grant and workspace, live AAL1. |
| `rva-r4-2-client@example.invalid` | Active Client workspace and synthetic eligibility, named course enrollment, published sample lesson and video, live AAL1. |
| `rva-r4-2-multi@example.invalid` | One user with active Staff, Health Advocate and Client workspaces, all three named My Work tasks, live AAL1. |
| `rva-r4-2-mfa@example.invalid` | Staff, sample Roadmap grant, privately enrolled verified TOTP factor and normal live AAL2 challenge result. |
| `rva-r4-office-incident@example.invalid` | Linked profile, signed NDA and applicable policy, approved role and permissions, active Office grant and workspace, live AAL1. |
| `rva-r4-office-control@example.invalid` | Live AAL1, active approved Office grants and workspace, and a documented synthetic configuration reflecting the materially distinct passing pattern, which remains unestablished. |

Fresh preview schema and fixture data readback returned:

```json
{"lesson_workspace_relation":false,"lesson_workspace_routine":false,"office_operation_rpc":true,"office_membership_relation":true,"sample_course_matches":0,"holistic_clarity_matches":0}
```

Recovery fixture readback returned `exact_user_rows=0`, `wrong_user_rows=0`, `confirmed_without_password=0`. The zero wrong-email opening count is an input observation. No hosted negative-control request ran.

## Migration preview identity and local correction

Netlify readback for deploy `6b0c1db9d084eddf86eb6790` returned `state=ready`, `context=deploy-preview`, `review_id=81`, `commit_ref=5016efd66f064ad8b1610a205ee75e5563233aec`, `published_at=null`, `available_functions=[]`. The frozen source selects project `bvooallokgfktssadsrv` through `scripts/staging/config.cjs` falling back to `config/staging-preview.json`. The approved project for this proof is `ferlxtisjxdvkjkgkqiy`. The differently bound deploy cannot serve as acceptance evidence.

The branch now requires `RVA_PORTAL_PREVIEW_PUBLISHABLE_KEY` for the exact migration review and rejects that build if the dedicated input is missing. With a synthetic public test input, a local build rejected the missing-key case, then returned:

```text
PR #81 without dedicated public build input: rejected.
Validated built runtime script order portal/index.html
Validated built runtime script order portal/password-reset.html
{"files":321,"environment":"staging","projectRef":"ferlxtisjxdvkjkgkqiy","paymentMode":"synthetic","allowedOrigins":["https://deploy-preview-81--revitalizedacademy.netlify.app","https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app"],"recoveryRedirect":"https://deploy-preview-81--revitalizedacademy.netlify.app/portal/password-reset.html"}
```

The local readback shows source behavior. Completion requires a new ready immutable review deploy of corrected source, the dedicated project publishable build input and matching preview backend for `/api/affiliate-office/session`, then a new readback of that exact deploy's runtime config, origins and functions. This round's branch does not replace the frozen candidate. GitHub combined status for `5016efd6` returned only `netlify/revitalizedacademy/deploy-preview: success`. R9-2's 242/242 local DB proof and #133 CI proof remain attributed to their original runs. The full frozen Edge suite's R9 record ended at a JSR manifest CONNECT 403.

## Public portal password recovery

On the historical Office line the cause was a production-era literal in `portal/portal.js` at the public recovery call, `redirectTo: "https://revitalizedacademy.com/portal/password-reset.html"`, and the hard-coded production Auth clients on the entry and callback pages. [R9-7 fix commit](https://github.com/eaglevisiondigital/revitalizedacademy/commit/a517742fa7742a799e5714bc46164edff4f8abf1).

The R9-2 migration line's public button instead called the existing staff-only Edge recovery helper. The Round 10 public button uses `authClient.auth.resetPasswordForEmail` with `environment.recoveryRedirect` from the validated `RVA_ENV` and creates that client from the same runtime Auth configuration. The separate staff invitation setup form retains the Edge recovery route and explicit staff completion. The migration callback already used `RVA_ENV`. It now declines to initialize Auth without the runtime and changes staff invitation metadata only during staff invitation completion. The existing build injects the runtime into both pages. The synthetic exact-email and wrong-email cases are exercised in `tests/portal-password-recovery.cjs`.

```text
Focused portal recovery, staff invitation, account entry, environment and Content Library tests: 45 pass, 0 fail, 0 skipped.
Full frontend: tests 543, pass 516, fail 0, skipped 27.
Local mock transport: request 1, recovery event 1, captured message 1, password update 1, fresh signed-in identity 1.
Wrong email: approved generic acknowledgement, mock recovery events 0, captured messages 0.
```

The provider loop ran the branch's portal HTML and script with the same pinned browser SDK `@supabase/supabase-js@2.57.4`, disposable local Supabase Auth `supabase/gotrue:v2.177.0`, and SMTP capture `axllent/mailpit:v1.26.0`. The client transport accepted only the loopback Auth service, and PostgreSQL readback captured booleans and counts. jsdom cannot follow the final automatic location replacement. The fresh sign-in check opened the portal in a new context.

```text
GoTrue HTTP=200
LOCAL fixture: invited confirmed=false password=false, same-account magic-link verify HTTP 303, readback confirmed=true password=false.
LOCAL exact email: POST /recover HTTP 200, recovery events +1, 1 captured message, link verification HTTP 303, callback form, PUT /user HTTP 200, readback password=true.
LOCAL fresh sign-in: POST /token HTTP 200 for the exact fixture.
LOCAL wrong email: POST /recover HTTP 200, identical acknowledgement, recovery events +0, 0 captured messages for control.
```

## V3 reference

[PR #135's record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/dfbb83f06401362bbbf0457143622f307f540f28/docs/r9-8-health-spectrum-stage.md#exact-v3-source-boundary) records `codex/roadmap-v3-intelligence` at `cbc1a925913867dab27777bd28c3fc36c9b04b68`, with GitHub response `HTTP 422 No commit found for SHA: cbc1a925913867dab27777bd28c3fc36c9b04b68`. This round the direct Git transport fetch of that same object returned `fatal: remote error: upload-pack: not our ref cbc1a925913867dab27777bd28c3fc36c9b04b68`. The named branch, `codex/rva-wave2-v3-20261101`, and tag `roadmap-v3` were absent in `git ls-remote`. The adjacent remote checkpoint `fc6737415da36b4306afa0060a525eca2f1131ca` and Wave 2 records `f097e207cb0e2b63331aa0c1151a9d5b2e35eedd` and `fad394ef683b711ba34866ec614bed71a26cee93` contain documentation rather than the three generator files named in the report. The confirmed cause of current nonresolution is absence from this repository's available remote refs and objects. History rewrite, wrong repository and transcription error do not stand established. The exact Git object or exported generator, renderer and rendered artifact for the November 29 review must come from its source owner or the Round 9 task record holder through DT. There is no replacement SHA based on the accessible evidence.

## Hosted dry runs and packs

The [portal Route A and Route B pack](RVA_ROUND10_R10-6_PORTAL_PACK.md) covers all nine exact case rows. The [recovery replay pack](RVA_ROUND10_R10-6_RECOVERY_REPLAY.md) includes both routes and the fresh-session wrong-email control. The opening environment status was restricted and enforced, `allowed_hosts=[]`, with preset `package_managers`.

```text
Verified local migration object 5016efd66f064ad8b1610a205ee75e5563233aec
STOP before first HTTPS GET https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/portal/
GET https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/portal/ curl_exit=56 origin_http=000 connect_http=403
Recovery dry run complete: STOP before first HTTPS GET https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/
Recovery boundary GET https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/ curl_exit=56 origin_http=000 connect_http=403
GET https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health curl_exit=56 origin_http=000 connect_http=403
Network preflight failed. No hosted browser case was reached.
```

The portal accepted-case count remains 0/9. The recovery browser and hosted email chain were not reached. The two packs are below the one-pass standard because exact runnable candidate and fixture inputs are outstanding independently of connectivity. No production, payment or external mail action was taken.

## Blocker register

```text
Portal hosted verification (nine cases); R10-6; it is a hosted proof run awaiting the allowlist step
Portal forgot-password hosted chain and wrong-email control; R10-6; it is a hosted proof run awaiting the allowlist step
rva-r4-2-staff@example.invalid; R10-6; exact Auth count 0, Auth health CONNECT 403, supported project lookup NotFoundException, requires supported preview Auth Admin creation and Staff agreement, grants, workspace and live AAL1 readback
rva-r4-2-advocate@example.invalid; R10-6; exact Auth count 0, Auth health CONNECT 403, supported project lookup NotFoundException, requires supported preview Auth Admin creation and Health Advocate profile, agreement, Office grant, workspace and live AAL1 readback
rva-r4-2-client@example.invalid; R10-6; exact Auth count 0, Auth health CONNECT 403, supported project lookup NotFoundException, requires supported preview Auth Admin creation and synthetic active eligibility, Client workspace, sample enrollment and live AAL1 readback
rva-r4-2-multi@example.invalid; R10-6; exact Auth count 0, Auth health CONNECT 403, supported project lookup NotFoundException, requires supported preview Auth Admin creation and three workspace memberships, three named tasks and live AAL1 readback
rva-r4-2-mfa@example.invalid; R10-6; exact Auth count 0 and verified TOTP count 0, Auth health CONNECT 403, supported project lookup NotFoundException, requires supported preview Auth Admin creation, Staff and sample Roadmap grants then private verified TOTP and live AAL2 readback
rva-r4-office-incident@example.invalid; R10-6; exact Auth count 0, Auth health CONNECT 403, supported project lookup NotFoundException, requires supported preview Auth Admin creation and NDA, role and permissions, Office grant, workspace and live AAL1 readback
rva-r4-office-control@example.invalid; R10-6; exact Auth count 0, Auth health CONNECT 403, supported project lookup NotFoundException, requires documented materially distinct passing control and supported preview Auth Admin creation with configuration and live AAL1 readback
Migration hosted candidate; R10-6; ready immutable 6b0c1db9d084eddf86eb6790 defaults to bvooallokgfktssadsrv and has zero functions, requires a new review build of corrected source with preview-only public input for ferlxtisjxdvkjkgkqiy, exact origin binding and registered Office runtime read back
Preview course and My Work data; R10-6; approved project returned zero sample courses and lacks lesson workspace relation and routines, requires scoped compatible preview schema and owned synthetic fixture records
Migration remote and Edge regression gate; R10-6; GitHub combined status for frozen migration SHA shows only the Netlify preview status and Round 9 full frozen Edge run stopped at the JSR manifest CONNECT 403, requires matching GitHub gate or documented successful full Edge run at this SHA
Portal recovery hosted candidate and fixture readiness; R10-6; historical Office candidate binds production Auth and lacks the fixed source, exact synthetic Auth count 0, requires immutable deployed corrected source with approved preview binding and a verified passwordless fixture
Portal recovery Auth and mail configuration; R10-6; project management returned NotFoundException: Project not found, requires readback of exact deployed preview Auth callback allowlist and a verified capture-only or artifact-only path
V3 source reference; R10-6; GitHub recorded HTTP 422 and current remote returned not our ref for cbc1a925913867dab27777bd28c3fc36c9b04b68, requires exact Git object or reviewed source and artifact from the V3 source owner through DT
```
