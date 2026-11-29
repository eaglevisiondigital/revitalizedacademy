# R3-2 hosted portal acceptance

Netlify lists deploy 6b0c1db9d084eddf86eb6790 as ready in deploy-preview context for PR #81, branch codex/rva-client-migration-20261128, commit 5016efd66f064ad8b1610a205ee75e5563233aec. Git reports the same SHA for the branch and PR head. Netlify reports no deployed functions, edge functions, or processed redirects.

Cloud Environment reported current observations, restricted networking enforced, custom hosts [], package-manager preset enabled, and revision 1. The request for exactly the two hosts below, preserving the preset, returned “Could not verify the selected instance. No settings changed.” The same policy and revision persisted afterward.

| URL probed | Before request | After request |
| --- | --- | --- |
| https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/portal/ | curl exit 56, CONNECT 403, HTTP 000 | curl exit 56, CONNECT 403, HTTP 000 |
| https://deploy-preview-81--revitalizedacademy.netlify.app/portal/ | curl exit 56, CONNECT 403, HTTP 000 | curl exit 56, CONNECT 403, HTTP 000 |

Exact stderr for both hosts was “curl: (56) CONNECT tunnel failed, response 403.” There was no Netlify origin response. This handoff did not probe the PR #92 recovery preview subject to R3-1's allowlist gap.

## Fixture readiness

The sole authorized fixture project is ferlxtisjxdvkjkgkqiy. Supabase project metadata returned “NotFoundException: Project not found.” The same connector resolved its URL and ran read-only SQL against that project ID, returning current_database = postgres. This environment's HTTP probe of its Auth health route returned curl exit 56, CONNECT 403, HTTP 000. The environment reported no credential bindings and the Supabase connector exposed no Auth admin action.

A separate blocker is the project binding. Running the migration head's build configuration with review #81 metadata produced projectRef=bvooallokgfktssadsrv, environment=staging, paymentMode=synthetic. The deployment guard in scripts/staging/config.cjs requires that project and config/staging-preview.json supplies it. The hosted runtime configuration was unreachable. No project writes or fixture provisioning occurred.

| Planned fixture | Required configuration | State |
| --- | --- | --- |
| Staff | Active staff access and required onboarding acceptance, AAL1 | Unprovisioned |
| Health Advocate | Active Office grant and applicable agreement/onboarding prerequisites, AAL1 | Unprovisioned |
| Client | Active client access and a sample course enrollment, AAL1 | Unprovisioned |
| Multi-role | Staff, Health Advocate and client on one user, with representative work items, AAL1 | Unprovisioned |
| Roadmap MFA | Authorized sample access plus enrolled synthetic TOTP, challenge verification to AAL2 | Unprovisioned |

## Hosted item record

Each case is blocked at the initial portal fetch. The proxy failure produced no rendered screen or authenticated response.

| Case | Steps after the initial fetch | Result |
| --- | --- | --- |
| Staff sign-in and routing | Sign in as staff and confirm staff landing | Blocked |
| Health Advocate sign-in and routing | Sign in as Health Advocate and confirm Office landing | Blocked |
| Client sign-in and routing | Sign in as client and confirm member landing | Blocked |
| Combined My Work | Sign in as the multi-role fixture and verify work items across roles | Blocked |
| Staff Content Library | Sign in as staff, check the top-level tab and open Programs → Content Library → Courses | Blocked |
| Course player | Open an enrolled lesson at 390px and 1440px, check video position, scrolling and YouTube links | Blocked |
| Direct Office entry | Sign in with an Office grant and navigate to /portal/?workspace=affiliate | Blocked |
| Office switcher entry | Sign in as the multi-role fixture and select Health Advocate from the header | Blocked |
| Header dropdown and MFA | Inspect dropdown routing and authenticator enrollment/challenge button overflow at both widths | Blocked |

Source triage found Content Library under Programs in portal/portal-shell.js and no portal/affiliate-office/live-operations.mjs in this candidate. Four local suites covering environment, course integration, course workspace, and portal account entry passed 43 tests with zero failures. The integration tests ran at 390px and 1440px. These results are local diagnostics only.
