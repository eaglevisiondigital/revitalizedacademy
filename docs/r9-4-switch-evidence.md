# R9-4 Workspace Switch evidence

## Opening state

The [Round 8 final register](https://github.com/eaglevisiondigital/revitalizedacademy/blob/71c6fb125692e97054f402aae5444371f85c8b88/docs/health-hope-live-h14/R8-FINAL-BLOCKER-REGISTER.md) and its [staging inventory](https://github.com/eaglevisiondigital/revitalizedacademy/blob/71c6fb125692e97054f402aae5444371f85c8b88/docs/health-hope-live-h14/R8-STAGING-INVENTORY.md) identify four Switch gaps. Hosted proof stopped at CONNECT 403. The isolated deployment, four fixture identities and frozen-release inventory were independently unverified.

| GitHub PR | Line | Verified pull-ref head |
| --- | --- | --- |
| [#127](https://github.com/eaglevisiondigital/revitalizedacademy/pull/127) | Round 8 Switch, open draft, `codex/rva-r8-4-switch-20261129` | `995baf999935edd1697120d2fcfbe17b6f034f76` |
| [#123](https://github.com/eaglevisiondigital/revitalizedacademy/pull/123) | Round 8 register and staging inventory | `71c6fb125692e97054f402aae5444371f85c8b88` |
| [#120](https://github.com/eaglevisiondigital/revitalizedacademy/pull/120) | Round 7 Switch, open draft, `codex/rva-r7-4-switch` | `2f150ae313566c374014de01f0a894fd8dbe96a0` |
| [#110](https://github.com/eaglevisiondigital/revitalizedacademy/pull/110) | Workspace Switch runtime | `dcb24cf58d143264c666c551555d28f3233f3a73` |
| [#104](https://github.com/eaglevisiondigital/revitalizedacademy/pull/104) | Office access invalidation on session replacement | `e77633c76f701a2e751f96bb6fec4af3b6360d53` |
| [#97](https://github.com/eaglevisiondigital/revitalizedacademy/pull/97) | Round 3 Switch reconstruction, open draft | `16f63b8a2d3fdd3940e10dad2c01c31761af30e1` |
| [#92](https://github.com/eaglevisiondigital/revitalizedacademy/pull/92) | Office function source recovery referenced by recent Netlify preview | `af1070f8b969960141b0183fce98e1b403f8b9b2` |

The [Round 8 evidence](r8-4-switch-release.md) and the [Round 3 release record](r3-4-workspace-switch-release.md) establish that PR #97 reconstructed the Switch against an available Git baseline. The original patch digest carried in the handoff is `6722e0ecb05ea29ceca5904c065521dc53e5e03140d2c9619a2e90703ec1fa81`. Round 9 verified the reconstructed runtime patch digest from Git and did not rehash the original file.

## Local closure

The documentation-only pack at `e9cc13c0445e5d20c989db897ce2f2048d380cf7` retains identical runtime bytes to `dcb24cf58d143264c666c551555d28f3233f3a73` for `portal/index.html` and `portal/portal.js`. The scoped `git diff --quiet` returned 0. The reconstructed patch hash was `2a8b85f75081929548104184ea37f04b46f5c7dd7f5b2a7ad6519181d954336f`.

```text
npm run test:session
workspace switch shows active client access and clears it on account change
staff with inactive client access sees no additional workspace links
same-user token renewal rechecks workspace grants
verified Office link is cleared on non-renewing session changes
a pending Office verification cannot restore the link after a non-renewing change
tests 13
pass 13
fail 0

RVA_BROWSER=chromium npm run test:session:browser
chromium production staff session restore: passed
Exact-built production session checks: 20 passed
```

The unit suite verifies menu visibility and state clearing against synthetic account roles and session transitions. Playwright 1.57.0 and system Chromium ran the exact-built browser suite. Round 9 reproduced all 33 checks documented in the [Round 7 record](r7-4-switch-release.md). The bundle's stated 38/38 exceeds that record by five checks with no identified command or output. Two separate Chromium layout exercises using the built styles and representative long authenticator controls passed:

```text
PASS viewport=390 auth-view and account-modal synthetic buttons fit their cards
PASS viewport=1440 auth-view and account-modal synthetic buttons fit their cards
```

The two exercises cover the wrapping change in `portal/index.html`. Hosted MFA completion and actual screen layout remain part of the independent acceptance.

Separate local builds of the Switch and main `79debed92925b920f9052d9c522a796bbf929223` returned the same build count. Comparing digests and exercising the release comparator with local output, recorded frozen deployment metadata and synthetic candidate/rule inputs produced:

```text
{"files":395,"environment":"production","projectRef":"voalfpxiyznnqfcqcymd"}
{"publicFileCounts":[395,395],"changed":["portal/index.html","portal/portal.js"]}
{"result":"PASS","publicFileCounts":[395,395],"changed":["portal/index.html","portal/portal.js"],"failures":[]}
{"result":"FAIL","exitCode":1,"failures":["changed public paths","disallowed public change:index.html"]}
```

The last line is a deliberate extra public-file change. These are local build and comparator results. Hosted inventory parity requires authoritative deploy exports.

## Hosted proof

The opening read-only status reported current and enforced restricted policy, `allowed_hosts=[]` and `presets=["package_managers"]`. The named environment remedy covers a different host from the historical Switch alias. The [Route A](r9-4-switch-route-a.md) and [Route B](r9-4-switch-route-b.md) refresh binds the procedure to the tested runtime and identifies the intended host and all four planned inputs.

```text
$ test -s docs/r9-4-switch-route-b.md && bash scripts/check-r7-4-switch-preview.sh --dry-run
PASS switch_source=dcb24cf58d143264c666c551555d28f3233f3a73 pack_head=e9cc13c0445e5d20c989db897ce2f2048d380cf7 patch_sha256=2a8b85f75081929548104184ea37f04b46f5c7dd7f5b2a7ad6519181d954336f
BOUNDARY first HTTPS request: curl --max-time 15 https://r4-workspace-switch--revitalizedacademy.netlify.app/portal/
DRY RUN stopped before HTTP. No deploy or fixture verification performed.

$ bash scripts/check-r7-4-switch-preview.sh
probe_utc=2026-11-30T01:14:06Z
curl: (56) CONNECT tunnel failed, response 403
curl_exit=56 response=000 https://r4-workspace-switch--revitalizedacademy.netlify.app/portal/
```

The historical PR #104 preview returned `origin=000 proxy=403`. The five latest ready Netlify results were Office function recovery, staff invoicing, Content Library knowledge base, staff referrals and availability. That bounded lookup did not establish a ready immutable Switch deploy with all three surfaces bound to `ferlxtisjxdvkjkgkqiy`. The Office recovery deploy is a distinct Git source and feature set.

A read-only Supabase query for the four exact synthetic aliases on preview `ferlxtisjxdvkjkgkqiy` returned:

```text
rva-r4-2-advocate@example.invalid auth_exists=false
rva-r4-2-mfa@example.invalid auth_exists=false
rva-r4-2-multi@example.invalid auth_exists=false
rva-r4-2-staff@example.invalid auth_exists=false
```

The supported Auth Admin origin returned `origin=000 proxy=403`, and the shell has no bound Supabase Auth Admin credential. The read-only connector path verified absence. No synthetic account was created or used. Both packs lack verified candidate and fixture inputs, so neither satisfies the one-pass standard. No hosted sign-in or acceptance case ran.

## Production release state

The [ordered release package](r9-4-switch-release.md) preserves the exact patch, comparison command, run order and rollback procedure. Netlify project and deploy readbacks returned:

```text
project=ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06 current=6b08f18e7db6bef5873e5d1e state=ready
context=production locked=true published_at=2026-11-27T03:02:06.229Z commit_ref=null has_source_zip=false
primary=https://revitalizedacademy.com returned_deploy_url=https://main--revitalizedacademy.netlify.app
functions=15 routes=19 schedules=3 redirects=7 headers=23 edge_rules=0
```

The current production deploy is the rollback reference. Its `/api/v1/deploys/6b08f18e7db6bef5873e5d1e/files` request returned `origin=000 proxy=403`. The connector supplied deploy metadata and aggregate counts. It exposed neither the full deployed byte inventory and effective rule arrays nor a candidate upload operation. The current deployment has no source ZIP or Git commit reference. The complete original source, frozen and candidate files and rules, and hosted preview proof remain separate release inputs. No production publish was attempted.

## Blocker register

```text
Switch hosted proof; R9-4; it is a hosted proof run awaiting the allowlist step
Switch isolated preview deployment; R9-4; no ready immutable deploy matching dcb24cf58d143264c666c551555d28f3233f3a73 and binding Staff Portal, Client Portal and Office to ferlxtisjxdvkjkgkqiy was established from the five ready deployments or blocked Switch probes
Switch fixtures; R9-4; preview Auth readback returned auth_exists=false for the four exact aliases, the supported Auth Admin endpoint returned CONNECT 403 before origin, and no Auth Admin credential was bound
Switch production inventory; R9-4; deploy 6b08f18e7db6bef5873e5d1e reports has_source_zip=false and commit_ref=null, its files endpoint returned CONNECT 403, and the connector supplied no complete original source, deployed byte inventories, effective rule arrays or candidate upload
```
