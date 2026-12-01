# Round 12 G12-2 Advocate Office candidate

## Scoped hosted Office acceptance — PASS

Chromium verified all three cases on immutable preview `6b0d7f3eac2b1998e8274e29`. The eligible Advocate signed in through Supabase, received the exact subject-bound HTTP 200 session envelope and saw the Office dashboard. The unsigned account authenticated and saw its required NDA with “Review & Sign.” The signed account with pending role authenticated and saw the corrected wording that workspace access is checked separately. Both restricted sessions received subject-bound Office HTTP 403 responses with `no-store` and no Office render.

David approved a temporary preview-only SELECT grant on the five columns used by the existing invoker staff lookup. The hosted retest confirmed row-level security and catalog controls, and removed the exact grant. Readback verified original table and column permissions and policy state. All three fictional accounts are retired with zero live sessions. The permanent preview ACL remains unchanged. The separate referral patch and real account-holder production acceptance are outside this immutable Office draft's proof. No production publication occurred. [Final hosted receipt](deployment-evidence/2026-11-30-office-recovery/dt-nda-final.json)

## DT continuation — function recovery and hosted preview

The exact November 26 production release package closed the function custody gap. Netlify reports locked deploy `6b08f18e7db6bef5873e5d1e` with all 15 function digests matching the retained archives, including the Office function, and the same three schedules. The original Mac Founder checkout predates that release. The NDA-only static repair can preserve all 15 bundles and schedules. Production remains in place and has not passed a new signed-in Office test.

The exact serving Office adapter verifies the bearer with Supabase Auth and adds `schema_version`, the verified `subject_user_id`, `request_id`, and `data` around the RPC result. The November 26 preview RPC has a bare session projection. The previous preview test supplied an already-wrapped RPC mock and overlooked that mismatch. The preview builder now packages an isolated adapter that verifies the real caller through the approved Supabase Auth endpoint, uses the same bearer for the unchanged Office RPC, and returns the account-bound envelope. It retains upstream denials and disables link issuance in this preview because public destination pages are excluded. The production function source and static repair stay unchanged.

The corrected isolated preview is deployed as unpublished Netlify draft `6b0d7f3eac2b1998e8274e29` at [the Office preview](https://r12g2-recovery--revitalizedacademy.netlify.app/portal/?workspace=affiliate). It has one function and zero schedules. Its branch-specific Office runtime settings use only preview Supabase `ferlxtisjxdvkjkgkqiy`. The Portal returned HTTP 200 and the signed-out session function returned the expected HTTP 401. The shared production context values and the locked production pointer are unchanged. Local verification passed 62 Node tests and 15 archive-integrity tests.

Hosted Chromium on that exact draft verified normal provider sign-in for all three fictional accounts. The eligible Advocate received HTTP 200 with the exact subject-bound session envelope, saw the Office dashboard and returned to the sign-in screen on logout. The unsigned NDA and signed NDA with pending role accounts each received the real HTTP 403 using their own verified session, with the expected private denial and no Office dashboard. The negative retest reused the two accounts. Final readback verified zero live fixture sessions, revoked memberships, a retired policy and all three sign-ins blocked.

The initial hosted run left two distinct NDA presentation checks open. The restored preview `get_my_staff_access()` is a security-invoker RPC with EXECUTE for the authenticated role, but that role lacks SELECT on the underlying `public.staff_access`. The retained production schema includes the SELECT grant. The NDA controller stops at this lookup before requesting the account's own agreement. A local PostgreSQL test verified that a preview-only five-column grant would allow an authenticated caller to read through the existing RPC while preserving row isolation, denying ungranted columns and anonymous access, and fully revoking the grant afterward. The preview database ACL has not changed. Keep the PR draft and `[skip netlify]`. [Redacted hosted evidence](deployment-evidence/2026-11-30-office-recovery/dt-signed-in.json)

The uploaded locked-deploy archive has closed the missing **static-source** input. The current recovery build preserves 486 of 487 deployed static files exactly and changes only three NDA display messages in the remaining file. The recovered Office client, shared Portal loader, MFA module and an explicitly isolated preview builder are now in this existing candidate lineage. **All three scoped preview cases passed. Production publication remains held.**

## November 30 uploaded-source recovery

The user supplied the exact Netlify static download for deploy `6b08f18e7db6bef5873e5d1e`. Its ZIP SHA-256 is `8906345c2a2173111d69b77211eee2507053344f2bb3e08762a0d388f198c9c5`; it contains 487 regular files, 29 directories and 148,984,420 extracted bytes. The recovery tool verifies the archive and every individual file against `config/locked-deploy-6b08f18e7db6bef5873e5d1e.json`, rejects unsafe paths/symlinks and refuses existing extraction outputs. The archive contains **no Netlify function bundles**.

All twelve deployed `portal/affiliate-office` files were recovered byte-for-byte. `portal/index.html`, `portal/portal.js` and `portal/portal-mfa.js` were also recovered exactly. Copying only the twelve modules would have missed the actual shared-Auth loader, mount, feature flag and explicit workspace route. The exact remaining static input is retained in the private uploaded archive; it is not bulk-published into this public repository. In particular, the current Founder assets remain available to the recovery build without copying their reviewer identity literals into public Git history.

### Narrow interface repair and production static build

The deployed pending-account NDA controller was absent from the old repository copy. It could state that Justyn's approval was required after observing only a signed NDA and no staff row. The recovered `portal/portal-staff-onboarding.js` now changes exactly three display strings to say that workspace access is checked separately and to contact an Owner if it remains unavailable. Auth checks, signing calls, double-submit protection, staff behavior and access decisions are unchanged.

`prepare-office-static.cjs` verifies the entire locked snapshot, applies only that explicitly allowlisted module, and writes the candidate plus a separate evidence receipt. The ordinary `build:production-vitality` entry now uses the same verified recovery path. It requires `RVA_LOCKED_STATIC_DIR` and refuses non-production deploy contexts, input/output overlap and invalid output paths. It no longer rebuilds this recovery candidate from the obsolete 394-file allowlist or reinjects configuration tags into the recovered Portal.

| Static candidate comparison | Result |
| --- | ---: |
| Files | 487 |
| Byte-identical to locked deploy | 486 |
| Changed files | 1 |
| Added or removed files | 0 |
| Changed file | `portal/portal-staff-onboarding.js` |

The changed file's baseline SHA-256 is `d4eb740611e2ca00abd4f20edd811f6bdf22156e43874db8cda70d5a4d08181e`; its candidate SHA-256 is `b2263b982edde13a7b18d9871b6bc3a2208274d090bace3647c33fbd14a4f7e2`. The recovery build retains the current Founder entry and assets, runtime feature flags, all unrelated public files, `_headers` and `_redirects`. The archived resolved `netlify.toml` is preserved as an artifact file; its absolute Mac paths are not used as portable source configuration. The effective baseline still accounts for 23 header rules and 7 redirect rules.

Reproduction uses the private archive and a fresh extraction directory:

```bash
npm ci --ignore-scripts
npm run recover:locked-static -- --archive /private/path/deploy.zip --output /private/path/locked-static
RVA_LOCKED_STATIC_DIR=/private/path/locked-static npm run build:production-vitality
RVA_LOCKED_STATIC_DIR=/private/path/locked-static RVA_RECOVERED_STATIC_DIR=/private/path/locked-static npm run test:office-recovery
npm run test:locked-static
```

`production-dist-recovery-evidence.json` is written outside the public output. A successful static build explicitly reports `production_ready: false`; it does not provide the missing production function bundles or authorize deployment. The older checked-in public-file allowlist remains historical input, not an alternative recovery build.

### Client contract and isolated preview

Eight new composition tests exercise the recovered client through the unchanged candidate Office handler. The client requires an account-bound `{schema_version, subject_user_id, request_id, data}` response envelope. The bare session object used by earlier handler-only mocks is rejected by the real client. A valid envelope passes, wrong-subject/capability failures are rejected, upstream authorization denial remains 403, pagination is preserved, and sign-out/account switching discard stale responses. **This establishes a test-contract gap, not a proven mismatch in the deployed RPC.** No speculative response wrapper or authorization relaxation was added to the production handler.

The new `build:office-preview` requires explicit source/output paths, an exact isolated RVA preview origin, the approved preview project `ferlxtisjxdvkjkgkqiy` and its public key. It packages the recovered Portal's shared Auth/MFA/NDA/Office path with the twelve Office modules and required styling/branding. It excludes Founder/roadmap/owner code and broader public routes. It preserves the transport's strict origin fence, rebinding it at build time to the selected preview origin, and limits browser connections with CSP. There is no production fallback.

Its preview-only server wrapper contains all eight literal Office routes and calls a byte-identical copy of the candidate handler only when the request origin and runtime project/key/enabled bindings match the compiled preview. A real public-key build was prepared locally using a non-disabled publishable key returned for the approved preview project. Its named preview origin is a build target only, not evidence of a published deployment. The build has 36 inventoried files plus its evidence manifest. Netlify `@netlify/zip-it-and-ship-it@16.6.0` packaged **one preview function with all eight routes**.

The five required preview variables are `RVA_LOCKED_STATIC_DIR`, `RVA_OFFICE_PREVIEW_OUTPUT_DIR`, `RVA_OFFICE_PREVIEW_ORIGIN`, `RVA_OFFICE_PREVIEW_SUPABASE_URL` and `RVA_OFFICE_PREVIEW_PUBLIC_KEY`. The builder does not configure runtime variables or create identities. A read-only Netlify configuration check found the three existing Office runtime variables scoped to production, without preview-context values. The wrapper therefore remains unavailable until the release engineer supplies correctly scoped preview runtime values. No production environment setting was changed.

### Verification and remaining gates

- **61 Node tests passed; 0 failed, 0 skipped.** This includes the existing Office/referral/session/payment checks, eight recovered-client composition checks, seven recovered NDA checks and the isolated preview checks using the actual locked source.
- **15 Python integrity tests passed.** The actual uploaded ZIP was also extracted and fully reverified. Build guards rejected absent source, preview context and using the generated output as the locked input.
- The production static output was independently compared with the locked manifest: 486 unchanged, only the NDA module changed, no additions/removals.
- `git diff --exit-code 10eaf6f6f7d2cbb69ebb10d33cb87d543e7e1d70 -- netlify/functions netlify/lib` passed. None of the fifteen existing candidate function sources was changed in this recovery step.
- Netlify request records for November 30, 6:00–7:02 a.m. Central showed three Office-session GETs returning **403 with a function invocation**. These records confirm a server response, but do not identify the denied authorization predicate. No live identity, grant or clinical row was read or modified to bypass it.
- A final project metadata read still identified `6b08f18e7db6bef5873e5d1e` as the current ready production deploy. No preview or production deployment was performed.

The remaining proof is a normal authorized synthetic sign-in on the exact hosted preview, the actual RPC envelope, NDA/access behavior and visible Office rendering. Production also still needs the exact unchanged non-Office function bundles or matching release source, plus final route/schedule/header/redirect preservation. Keep this PR **draft and `[skip netlify]`**. The supplied static archive closes the earlier frontend-source blocker; it cannot close function-bundle preservation or hosted authentication acceptance.

The exact Founder rendering and persistence findings, and the proposed Caroline-led V4 requirements, are recorded in [R12G-3 uploaded static recovery](health-hope-live/R12G-3-UPLOADED-STATIC-RECOVERY.md). V3, saved revisions and generation/release gates remain intact. The static archive establishes server-backed editing capability; it does not contain Caroline's latest saved record.

Machine-readable evidence is under `docs/deployment-evidence/2026-11-30-office-recovery/`.

## Earlier verification at `10eaf6f`

The following sections retain the earlier candidate's evidence. Their missing-static-source and historical build statements describe that earlier state and are superseded by the uploaded-source recovery above. Their unresolved hosted acceptance and function-bundle preservation gates remain applicable.

### Earlier source inventory

GitHub `git ls-remote origin refs/heads/codex/advocate-office-session refs/pull/80/head refs/pull/92/head` returned both #80 refs at `5e95ea9491437696da957084bdb33209236bf939` and #92 at `af1070f8b969960141b0183fce98e1b403f8b9b2`. The #92 commit is the candidate parent and #80 is its parent. `git diff --exit-code origin/pr92 -- netlify/functions netlify/lib config js` exited `0`. The candidate carries the existing Office route registration and all recovered entry points and source dependencies. [PR #80](https://github.com/eaglevisiondigital/revitalizedacademy/pull/80) [PR #92](https://github.com/eaglevisiondigital/revitalizedacademy/pull/92)

| Netlify function | Source origin |
| --- | --- |
| `affiliate-friday-office` | Reconstructed in #80 around the existing Supabase RPC. Included verbatim from #92, whose changes preserve the eight literal Office routes. |
| `affiliate-friday-referral` | Reconstructed in #92 around the database touch RPC and signed Vitality proxy. Included verbatim as the candidate baseline. |
| `exercise-library` | Already tracked on `main`. |
| `food-database` | Already tracked on `main`. |
| `health-hope-live` | Recovered in #92 from tracked release lineage `e0bade8`, with #92's registration adapter for the existing referral flag. Entry point and dependency included as in #92. |
| `health-hope-live-retention` | Recovered in #92 from `e0bade8`. Entry point included as in #92 with its shared Health & Hope Live dependency. |
| `health-hope-live-worker` | Recovered in #92 from `e0bade8`. Entry point included as in #92 with its shared Health & Hope Live dependency. |
| `payment-webhook` | Already tracked on `main`. |
| `payment-worker` | Already tracked on `main`. |
| `payments` | Already tracked on `main`. |
| `reusable-content-sync` | Already tracked on `main`. |
| `roadmap-founder` | Recovered in #92 from tracked Roadmap lineage `19c07b5`. Included as in #92. |
| `roadmap-processing` | Recovered in #92 from `19c07b5`. Included as in #92. |
| `roadmap-scoring-lab` | Recovered in #92 from `19c07b5`. Included as in #92. |
| `roadmap-verification` | Recovered in #92 from `19c07b5`. Included as in #92. |

Netlify `get_deploy_for_site` returned `state=ready, locked=true, commit_ref=null, has_source_zip=false` for locked production deploy `6b08f18e7db6bef5873e5d1e`. The same call reported the older preview `6b0c1f0ebd18819b88c1e767` ready at the #92 SHA. Comparing `available_functions` and `function_schedules` fields produced `15 function names, 19 route entries, 3 schedules in each deploy, 0/15 matching function digests`. This records deployed inventory and confirms the remaining byte-parity gap. [Locked deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e) [PR #92 deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b0c1f0ebd18819b88c1e767)

### Earlier local verification

- `node scripts/prepare-repdb.cjs && node scripts/build-production-vitality.cjs` exited `0`: `Prepared 609 licensed RepDB exercises, a360f87f9064de42a9c90228cfebae941a5016d5; server-only, no API secret` and `{"files":395,"environment":"production","projectRef":"voalfpxiyznnqfcqcymd"}`. This build configured local static output. It did not initiate a production request.
- Local Netlify `@netlify/zip-it-and-ship-it@16.6.0` `zipFunctions('netlify/functions', outputDir, { archiveFormat: 'zip', basePath: process.cwd(), config })` with the repo settings (`nodeBundler: 'esbuild'`, ignored RepDB files included for `exercise-library`) returned `Netlify archives (15): affiliate-friday-office, affiliate-friday-referral, exercise-library, food-database, health-hope-live, health-hope-live-retention, health-hope-live-worker, payment-webhook, payment-worker, payments, reusable-content-sync, roadmap-founder, roadmap-processing, roadmap-scoring-lab, roadmap-verification`. The expected and actual arrays matched, the Office archive emitted 8 route entries, and the three worker and retention schedules each emitted `* * * * *`.
- `node --test tests/affiliate-friday-office.test.mjs tests/affiliate-friday-referral.test.mjs tests/staff-onboarding-agreements.cjs tests/staff-session-runtime.cjs tests/payments-v1.test.mjs` exited `0` with `tests 39`, `pass 39`, `fail 0`, `skipped 0`. The four local adapter assertions printed `HTTP 200 for the mocked active decision`, `HTTP 403 for the mocked pending decision`, `HTTP 403 for the mocked suspended decision` and `HTTP 403 for the mocked revoked decision`. The adapter forwarded the fixture bearer verbatim to the configured `affiliate_friday_operation` and preserved its decision. The mocks cover routing and status behavior. Preview read-only catalog SQL returned `[{"memberships_available":true,"office_rpc_available":true}]`. Actual membership authorization under signed-in preview identities remains open. The auto-review system rejected a preview function-body read for replay, stating that it risked exposing private production authorization logic outside metadata checks. A supported synthetic preview test is the remaining verification route.
- The same test run printed `a signed staff agreement leaves the onboarding modal hidden` and `a pending required staff agreement still opens the review prompt`. `git grep` for the legacy founder-approval text in the candidate portal returned no matches. The tracked staff module's local result is established. The deployed Office loader and assets are still missing. `git ls-tree -r --name-only HEAD -- portal/affiliate-office` was empty. A branch-head tree scan returned `heads=192`, `unique_commits=186`, `exact_office_module_paths=0`. The two alternate matching portal filenames were scheduling files outside this handoff. The Portal engineering owner must recover the canonical Office loader and modules, then check the signed-in route for the stale screen and correct it if reproduced. [R11 record established by G12-1](https://github.com/eaglevisiondigital/revitalizedacademy/blob/7dafd5a46e47e09e55fc78c43ec97b8d6cad7636/docs/RVA_ROUND12_G12-1_ESTABLISHMENT.md)

### Hosted acceptance and release sequence

Both `curl -sS --max-time 12 -o /dev/null -w 'preview_http=%{http_code} proxy_http=%{http_connect}\n' https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/api/affiliate-office/session` and the equivalent portal GET returned exit `56`: `curl: (56) CONNECT tunnel failed, response 403`. The session probe printed `preview_http=000 proxy_http=403` and the portal probe `portal_http=000 proxy_http=403`. Host enforcement is an engineer-owned allowlist gap. The managed environment owner must make the actual immutable preview origin reachable, then record the origin result for the candidate head.

The existing #92 preview is a metadata reference. This draft is marked `[skip netlify]` because the inherited build embeds production browser configuration and the complete Office portal client is missing. A legitimate test requires an immutable candidate built with verified preview-only frontend configuration and function bindings and containing the Office client. Preview SQL matching the two reserved synthetic fixture aliases returned `[{"incident_fixture_matches":0,"control_fixture_matches":0}]`. Preview Auth and Portal engineering own creating or identifying an authorized synthetic advocate with an active membership and the required NDA and role configuration, securing the sign-in method, and obtaining a normal signed-in browser render. A pass records `GET /api/affiliate-office/session` HTTP `200` with its Netlify request ID and the visible Office controls for that signed-in test user. Zero hosted login or rendering checks passed in this run.

The locked deploy files probe `curl -sS --max-time 12 -o /dev/null -w 'origin_http=%{http_code} connect_http=%{http_connect}\n' https://api.netlify.com/api/v1/deploys/6b08f18e7db6bef5873e5d1e/files` returned `curl: (56) CONNECT tunnel failed, response 403` and `origin_http=000 connect_http=403`. The release engineer needs the canonical locked static inventory and Office files, plus exact non-Office bundle sources or an authenticated canonical overlay from the release package. The older preview's fifteen differing digests are a separate reason to retain that gate.

1. Pin an isolated, immutable preview of the tested candidate and finish normal synthetic sign-in, membership assertions, and Office render. Verify user-facing copy says Health Advocate and inspect the existing staff-onboarding state after landing.
2. Pin the exact eventual release commit and build an unpublished release package. Compare all 15 function names, the intended Office delta, unchanged non-Office bundle bytes, routes and schedules, unchanged non-Office static bytes, and effective redirects and headers against locked deploy `6b08f18e7db6bef5873e5d1e`. Carry any visitor-facing referral change through its own approved release evidence.
3. After both gates pass, the authorized release owner can publish the verified package and re-check site pointer and lock. Preserve the last-good deploy identity and prepare a verified fix-forward package containing its known-good behavior for incident recovery. A failed unpublished deployment leaves the current pointer in place.
4. Verify production with normal sign-in performed by an existing authorized Health Advocate. Record the redacted request ID and successful Office session status and render. A prior session `403` or an unattributed `200` cannot establish this result. No publication or production login was attempted in G12-2.
