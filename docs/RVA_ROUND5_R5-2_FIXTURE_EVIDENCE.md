# R5-2 portal preview and fixture evidence

GitHub reports [PR #100](https://github.com/eaglevisiondigital/revitalizedacademy/pull/100) open and draft on `codex/rva-round4-r4-5` at `cc2b913d9fd11e9f022460a876f273c59be8ce39`. Its title and contents concern Founder Roadmap and Content Library. The GitHub portal record is [PR #102](https://github.com/eaglevisiondigital/revitalizedacademy/pull/102), open and draft on `codex/rva-r4-2-hosted-portal-20261129` at `ad5528e801968154e809905b6218ea22c1405e04`. This handoff builds on PR #102. Its record states “No runtime fixture changes were made” and reports all nine hosted cases unreached.

GitHub advertises commit `5016efd66f064ad8b1610a205ee75e5563233aec` for both `codex/rva-client-migration-20261128` and [PR #81](https://github.com/eaglevisiondigital/revitalizedacademy/pull/81). Netlify reports [deploy 6b0c1db9d084eddf86eb6790](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0c1db9d084eddf86eb6790) at that same SHA, ready, context `deploy-preview`, review 81, `published_at: null`, `available_functions: []`. The [pinned portal](https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/portal/) and [PR alias portal](https://deploy-preview-81--revitalizedacademy.netlify.app/portal/) identify that deploy. Regression gate #402 belongs to the earlier `3f4b112e` head, as recorded in PR #102.

## Fixture readback

The Supabase connector's project lookup for `ferlxtisjxdvkjkgkqiy` returned `NotFoundException: Project not found`. Its project listing omitted that ref. A catalog SQL read succeeded against that ref. It returned `db=postgres`, `mfa=auth.mfa_factors`, `lesson_workspace=null`, `affiliate_portal_access=null` and `round_fixture_count=0` for the `^rva-r[345]-` email pattern. Routine inspection found `public.get_my_staff_access`, `public.member_paid_access_allowed`, `private.affiliate_current_authority`, `private.affiliate_friday_policy_template` and `private.roadmap_saved_review_renew`. It found zero routines named `member_lesson_workspace`.

A second SQL read joined the seven exact aliases below against `auth.users` by normalized email. It returned `identities=0` for every alias. Therefore none had an Auth user ID, role, grant, workspace membership or AAL to read back. All seven are proposed synthetic identifiers. Preview Auth HTTPS returned curl exit 56, HTTP 000, and `CONNECT tunnel failed, response 403`. The available project connection exposed no Auth administrator operation. Every fixture first needs authenticated Auth administration on `ferlxtisjxdvkjkgkqiy` with the supported no-delivery user creation operation and application grant setup on that same project.

| Proposed identifier | Role, access and membership configuration to read back | Additional missing input |
| --- | --- | --- |
| `rva-r4-2-staff@example.invalid` | Active AAL1 Staff with required signed staff agreements, Staff workspace and Programs and Content Library permissions | Preview Staff access and agreement records tied to the created Auth user |
| `rva-r4-2-advocate@example.invalid` | AAL1 Health Advocate with an active Office grant, applicable signed agreements and Office membership | Linked preview Advocate profile, agreement and membership using the actual Office authority |
| `rva-r4-2-client@example.invalid` | AAL1 Client with active client access, Client workspace and enrollment in `R4-2 Preview Course` | Preview lesson backend and published `R4-2 Preview Lesson` with linked YouTube video, scrollable teaching content and authored question |
| `rva-r4-2-multi@example.invalid` | AAL1 Staff, Health Advocate and Client permissions and workspace memberships on one Auth ID | Same access prerequisites as above and three assigned open items, `R4-2 Staff Task`, `R4-2 Health Advocate Task`, `R4-2 Client Task` |
| `rva-r4-2-mfa@example.invalid` | Staff and a preview sample Roadmap grant. Read back AAL1 at password sign-in, verified TOTP factor and AAL2 after the challenge | Preview sample Roadmap route and grant. For DT, an identity whose authenticator can be enrolled in DT's own browser. For Route A, a verified synthetic second factor delivered privately |
| `rva-r4-office-incident@example.invalid` | AAL1 Health Advocate with signed NDA, approved role and permissions, and an active Office grant | Linked active referral profile and contact, current authority and policy template, active Office membership and signed NDA acceptance |
| `rva-r4-office-control@example.invalid` | AAL1 Health Advocate with the previously passing Office configuration | Same current access prerequisites as the incident fixture plus the independently documented distinguishing control configuration. [PR #103](https://github.com/eaglevisiondigital/revitalizedacademy/pull/103) does not supply that configuration |

## Route re-verification

The immutable deploy is traceable to the required SHA. A local invocation of the checked-in build resolver and guard with Netlify site `ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06` and review 81 completed successfully and printed:

```json
{"projectRef":"bvooallokgfktssadsrv","paymentMode":"synthetic","fallbackOrigins":["https://deploy-preview-81--revitalizedacademy.netlify.app"]}
```

The source files used for this check were identical to the files at the migration branch head. The deployed candidate targets a different Supabase project from the only approved fixture target. Its function inventory is also empty. Opening network access would leave these blockers in place. In addition, the migration head's `portal/portal-shell.js` declares **Content Library** under **Programs** only. That is source evidence pending a hosted result.

[Route A](RVA_ROUND5_R5-2_ROUTE_A.md) and [Route B](RVA_ROUND5_R5-2_ROUTE_B.md) contain the pinned deployment, nine ordered cases and the evidence fields. Neither route currently meets the one-pass standard because it lacks a compatible candidate, working function backends and verified fixture IDs. Each route stops before application sign-in on those inputs. Round 5 produced zero hosted passes, zero functional reproductions and nine unreached cases. The record excludes real credentials and live customer data.
