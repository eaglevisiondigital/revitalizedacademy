# R4-2 hosted portal acceptance record

## Round 3 record and Round 4 baseline

PR #94 is open and draft at `acfb3b3789096ba5ab5ece4f79f4263420b5690f`. Its [acceptance record](RVA_ROUND3_R3-2_HOSTED_ACCEPTANCE.md) says “Each case is blocked at the initial portal fetch.” The pinned and alias URLs both produced curl exit 56, `CONNECT tunnel failed, response 403`, HTTP `000` before and after the Round 3 request. It identifies all five fixture configurations as “Unprovisioned” and states “No project writes or fixture provisioning occurred.” The 43 local passes in that record were local diagnostics.

Hosted acceptance at the end of Round 3 had **zero passes, zero failures with functional reproduction, and nine cases never reached**. PR #81's earlier public edge evidence (portal and runtime configuration HTTP 200, shield image HTTP 404) is distinct from a signed-in feature result.

The branch `codex/rva-client-migration-20261128` and PR #81 are at `5016efd66f064ad8b1610a205ee75e5563233aec`. The bundle supplies the historical regression gate #402 result for `3f4b112e5a91a2129394333128c47a9dd9516ded`. Netlify confirms a ready deploy-preview at the current head, deploy `6b0c1db9d084eddf86eb6790`, with `published_at=null` and `available_functions=[]`.

- Pinned portal URL: https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/portal/
- PR #81 portal alias: https://deploy-preview-81--revitalizedacademy.netlify.app/portal/
- Netlify deploy record: https://app.netlify.com/sites/ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06/deploys/6b0c1db9d084eddf86eb6790
- R4 observed enforced restricted networking with `allowed_hosts=[]` and `package_managers` enabled. Both URLs returned curl exit 56, `CONNECT tunnel failed, response 403`, HTTP `000`. The preview Auth health URL returned the same proxy error. No Netlify or Auth origin response was received.

## Preview fixture state

The only fixture project in scope is `ferlxtisjxdvkjkgkqiy`. It is absent from the Supabase connector's project listing and project metadata lookup returned `NotFoundException: Project not found`. Read-only catalog SQL succeeded against that ref. It found an `auth.mfa_factors` catalog and zero users whose email begins with `rva-r3-2-` or `rva-r4-2-`. Round 3 never assigned IDs. The catalog has `get_my_staff_access`, but lacks `public.member_lesson_workspace` and has no public ordinary tables named `affiliate_%` or `%roadmap%`. No preview Auth administrator action or fixture credentials were available in this runtime.

The other independent blocker is project binding. PR #81's `config/staging-preview.json` and `scripts/staging/config.cjs` select and enforce `bvooallokgfktssadsrv` in this deploy-preview context, with synthetic payments. The other staging project and production ref `voalfpxiyznnqfcqcymd` are outside the fixture scope. A reachable site alone cannot exercise fixtures from the authorized project. A conforming hosted candidate needs the authorized runtime binding and the feature backends used by the selected cases.

| Planned synthetic account | Required configuration | Verified final state |
| --- | --- | --- |
| `rva-r4-2-staff@example.invalid` | Active staff and completed required staff agreements, permission to view Programs and manage Content Library, AAL1 | Unprovisioned |
| `rva-r4-2-advocate@example.invalid` | Active Health Advocate Office grant and applicable agreement/onboarding prerequisites, AAL1 | Unprovisioned |
| `rva-r4-2-client@example.invalid` | Active client access and enrollment in `R4-2 Preview Course`, AAL1 | Unprovisioned |
| `rva-r4-2-multi@example.invalid` | Active staff, Health Advocate Office and client access on one identity with the same prerequisites, AAL1. Three open work items assigned to that identity titled `R4-2 Staff Task`, `R4-2 Health Advocate Task`, `R4-2 Client Task`. | Unprovisioned |
| `rva-r4-2-mfa@example.invalid` | Staff and entitled sample Roadmap access. Fresh synthetic TOTP enrollment for the operator, AAL1 at password sign-in and AAL2 only after challenge verification. | Unprovisioned |

The proposed course must have a published lesson named `R4-2 Preview Lesson`, a playable YouTube source link, enough written content to overflow the teaching pane, one authored question and a Personal notes field. Record the actual fixture IDs, grants, work item IDs and course/enrollment/lesson IDs before accepting a run. Store passwords and authenticator material in the approved private channel. No runtime fixture changes were made.

## Current case-by-case results

| Case | Route A | Route B |
| --- | --- | --- |
| Staff sign-in and routing | Not reached | Not executed |
| Health Advocate sign-in and routing | Not reached | Not executed |
| Client sign-in and routing | Not reached | Not executed |
| Combined My Work | Not reached | Not executed |
| Staff Content Library | Not reached | Not executed |
| Course player | Not reached | Not executed |
| Direct Office entry | Not reached | Not executed |
| Office switcher entry | Not reached | Not executed |
| Header dropdown and authenticator screen overflow | Not reached | Not executed |

Source triage confirms the current staff navigation defines Content Library under Programs, with no independent top-level Content Library entry in `portal/portal-shell.js`. Treat that as a source finding. The hosted results remain gated by the preflight. Record a reproducible feature failure only after reaching the feature under a matching project and fixture. See [Route A](RVA_ROUND4_R4-2_ROUTE_A.md) and [Route B](RVA_ROUND4_R4-2_ROUTE_B.md).
