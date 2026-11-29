# R8-4 Workspace Switch evidence and release package

## Opening record

Read the [Round 7 blocker register](https://github.com/eaglevisiondigital/revitalizedacademy/blob/765a88bbfbb9e3ba60b77e5a4edeaf2b600c6bc4/docs/health-hope-live-h14/R7-FINAL-BLOCKER-REGISTER.md) first. It carried four Switch items: hosted proof, isolated preview deployment, preview fixtures and release inventory. All four were separately checked in Round 8.

| GitHub PR | Branch or purpose | Observed pull ref SHA |
| --- | --- | --- |
| [#120](https://github.com/eaglevisiondigital/revitalizedacademy/pull/120) | `codex/rva-r7-4-switch` | `2f150ae313566c374014de01f0a894fd8dbe96a0` |
| [#119](https://github.com/eaglevisiondigital/revitalizedacademy/pull/119) | Round 7 register | `765a88bbfbb9e3ba60b77e5a4edeaf2b600c6bc4` |
| [#114](https://github.com/eaglevisiondigital/revitalizedacademy/pull/114) | `codex/rva-r6-4-workspace-switch` | `b27dc1397f5afbdf90f1bb5c4227d2852b490d71` |
| [#110](https://github.com/eaglevisiondigital/revitalizedacademy/pull/110) | `codex/rva-round5-r5-4` | `dcb24cf58d143264c666c551555d28f3233f3a73` |
| [#104](https://github.com/eaglevisiondigital/revitalizedacademy/pull/104) | `codex/rva-r4-4-switch` | `e77633c76f701a2e751f96bb6fec4af3b6360d53` |
| [#97](https://github.com/eaglevisiondigital/revitalizedacademy/pull/97) | `codex/rva-round3-workspace-switch` | `16f63b8a2d3fdd3940e10dad2c01c31761af30e1` |

GitHub PR search independently identifies #120 as the Round 7 Switch evidence PR. Its committed record confirms that #97 reconstructed the supplied patch with recorded SHA-256 `6722e0ecb05ea29ceca5904c065521dc53e5e03140d2c9619a2e90703ec1fa81`. PR #104 added invalidation on session replacement. The checked-in release history dates application in the original release checkout to November 28, 2026 at approximately 12:15 AM CT and records that the package never published. Round 7 left the two runtime paths at #110's bytes, refreshed its proof procedures and reached the HTTPS boundary. Its record had no immutable Switch deployment, verified preview fixtures or authoritative frozen inventory.

## Build evidence

`git diff --quiet dcb24cf58d143264c666c551555d28f3233f3a73 -- portal/index.html portal/portal.js` exited 0. The header dropdown and MFA-related CSS are in `portal/index.html`. The session and Office verification state transitions are in `portal/portal.js`. The runtime needs no change for the local cases reproduced.

```text
npm run test:session
tests 13
pass 13
fail 0
RVA_BROWSER=chromium npm run test:session:browser
chromium production staff session restore: passed
Exact-built production session checks: 20 passed
```

The session suite exercised staff-only visibility, active-client access, fresh Office verification, removal on non-renewing changes and invalidation of pending Office verification. Chromium used Playwright 1.58.2 and the system binary. The committed Round 7 record identifies 13 session tests and 20 Chromium checks. Round 8 reproduced all 33 documented results. Five checks in the bundle's stated 38 cannot be matched to commands or output in the Round 7 record, so 38/38 remains unverified.

A separate local Chromium exercise applied the built Switch styles to representative long authenticator controls. It produced:

```text
PASS viewport=390 auth-view and account-modal synthetic buttons fit their cards
PASS viewport=1440 auth-view and account-modal synthetic buttons fit their cards
```

The actual deployed authenticator and Office flows still require hosted evidence. Building the Switch line and main `79debed92925b920f9052d9c522a796bbf929223` independently produced this output for each build:

```text
{"files":395,"environment":"production","projectRef":"voalfpxiyznnqfcqcymd"}
{"publicFileCounts":[395,395],"changed":["portal/index.html","portal/portal.js"]}
```

The second line is the SHA-256 comparison of both local build directories. The existing release comparator exercised with those file inventories, recorded deploy metadata and synthetic candidate and rule inputs returned `result=PASS`, `publicFileCounts=[395,395]`, the same two changed paths and `failures=[]`. Production inventory parity remains unverified.

## Proof staging

[Route A](r8-4-switch-route-a.md) and [Route B](r8-4-switch-route-b.md) were refreshed at pack commit `20d6d2776fbd9822d1ac32dce510eb407924c9d3` for `r4-workspace-switch--revitalizedacademy.netlify.app`. The opening Cloud Environment status returned restricted networking, `state=enforced`, `allowed_hosts=[]` and `presets=["package_managers"]`. The Switch alias is outside the bundle's named host remediation.

`bash scripts/check-r7-4-switch-preview.sh --dry-run` returned:

```text
PASS switch_source=dcb24cf58d143264c666c551555d28f3233f3a73 pack_head=20d6d2776fbd9822d1ac32dce510eb407924c9d3 patch_sha256=2a8b85f75081929548104184ea37f04b46f5c7dd7f5b2a7ad6519181d954336f
BOUNDARY first HTTPS request: curl --max-time 15 https://r4-workspace-switch--revitalizedacademy.netlify.app/portal/
DRY RUN stopped before HTTP. No deploy or fixture verification performed.
```

The live run at 3:33:23 PM CT returned `curl: (56) CONNECT tunnel failed, response 403` and `curl_exit=56 response=000 https://r4-workspace-switch--revitalizedacademy.netlify.app/portal/`. The historic PR #104 preview returned the same failure. Netlify's five most recent ready deployments were Office recovery, staff invoicing, Roadmap knowledge base, staff referrals and availability. No matching immutable Switch candidate was found in that result. Completing the deployment item requires an immutable ready candidate with Staff Portal, Client Portal and Office all bound to preview project `ferlxtisjxdvkjkgkqiy`.

The preview Auth readback independently returned `auth_exists=false` for `rva-r4-2-advocate@example.invalid`, `rva-r4-2-mfa@example.invalid`, `rva-r4-2-multi@example.invalid` and `rva-r4-2-staff@example.invalid`. The supported Auth Admin API at `https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/admin/users` returned CONNECT 403 before origin. Provisioning requires supported preview Auth Admin access, private synthetic credentials and readback of roles, memberships, Office grant and authenticator state. R8-2 independently confirmed that the shared fixture aliases did not exist. The refreshed routes preserve the full case and evidence order. Both fail the one-pass requirement because their intended deploy and fixture inputs were not verified. No hosted case was reached.

## Production release package

Use the [ordered release package](r5-4-switch-release.md#ordered-release-package) for source preservation, unpublished candidate staging, the comparator and rollback. Use the Round 8 proof routes above for Step 3. The local two-path Switch patch remains pinned by SHA-256 `2a8b85f75081929548104184ea37f04b46f5c7dd7f5b2a7ad6519181d954336f`.

1. Confirm that Netlify project `ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06` still publishes deploy `6b08f18e7db6bef5873e5d1e`. Capture ID, context, lock, state, publication time, primary URL and immutable permalink. If current deploy differs, stop at reconciliation. Round 8 project readback returned current ID `6b08f18e7db6bef5873e5d1e` and state `ready`. Its deploy readback returned production context, `locked=true`, `published_at=2026-11-27T03:02:06.229Z`, `commit_ref=null` and `has_source_zip=false`.
2. Preserve the complete original production publish source, configuration and function bundles. Apply the two-path Switch patch to both the original release source and a separate preview build with only the preview project bound. Confirm hosted proof passes in full and retain the acceptance record for its single immutable preview deployment.
3. Stage the production candidate unpublished. Export both deploy metadata objects, full public-file SHA-256 inventories and full effective redirect, header and edge rule arrays. Run the command below and retain its JSON. The only permitted byte changes are `portal/index.html` and `portal/portal.js`. Require identical function digests, routes, schedules and effective rules. A missing input or mismatch blocks publish.
4. Publish only the exact candidate that passed parity, following the approved order. Capture before and after Netlify deployment IDs, context, state, lock, publication time and primary and immutable URLs. Verify portal revision and unchanged Office route availability. Use the verified previous deploy ID as the rollback target if a published candidate fails, following the earlier ordered package, then verify the restored ID and public routes.

```sh
node scripts/verify-r5-4-switch-release.cjs live-deploy.json candidate-deploy.json frozen-files.json candidate-files.json frozen-rules.json candidate-rules.json
```

The frozen files API `GET https://api.netlify.com/api/v1/deploys/6b08f18e7db6bef5873e5d1e/files` failed with CONNECT 403 before origin. The connector returned deploy and function metadata without a complete original source, deployed byte inventory or effective rule arrays. The ordered package is documented. The preview proof, immutable preview inputs and authoritative frozen inventory remain open. No production publish occurred.

## Blocker register

```text
Switch hosted proof; R8-4; it is a hosted proof run awaiting the allowlist step
Switch isolated preview deployment; R8-4; no ready immutable deploy for runtime dcb24cf58d143264c666c551555d28f3233f3a73 with all three surfaces bound to ferlxtisjxdvkjkgkqiy could be established from the five latest ready deploys or the blocked Switch URLs
Switch fixtures; R8-4; preview Auth readback returned auth_exists=false for all four named aliases and the supported Auth Admin API returned CONNECT 403 before origin
Switch release inventory; R8-4; the frozen deployment reports has_source_zip=false and its files API returned CONNECT 403 before origin, leaving the complete original release source, frozen deployed byte hashes and effective rule arrays unavailable
```
