# R7-4 Workspace Switch release and acceptance evidence

## Opening state

GitHub pull-request refs resolved to the following heads, and the matching work branches were read via `git ls-remote`.

| PR | Branch | Verified head |
| --- | --- | --- |
| [#97](https://github.com/eaglevisiondigital/revitalizedacademy/pull/97) | `codex/rva-round3-workspace-switch` | `16f63b8a2d3fdd3940e10dad2c01c31761af30e1` |
| [#104](https://github.com/eaglevisiondigital/revitalizedacademy/pull/104) | `codex/rva-r4-4-switch` | `e77633c76f701a2e751f96bb6fec4af3b6360d53` |
| [#110](https://github.com/eaglevisiondigital/revitalizedacademy/pull/110) | `codex/rva-round5-r5-4` | `dcb24cf58d143264c666c551555d28f3233f3a73` |
| [#114](https://github.com/eaglevisiondigital/revitalizedacademy/pull/114) | `codex/rva-r6-4-workspace-switch` | `b27dc1397f5afbdf90f1bb5c4227d2852b490d71` |
| [#111](https://github.com/eaglevisiondigital/revitalizedacademy/pull/111) | Round 6 register | `f9b3ebc0b3c01630459e0d7b7e76a372490d696b` |

PR #97 reconstructed the supplied patch with recorded SHA-256 `6722e0ecb05ea29ceca5904c065521dc53e5e03140d2c9619a2e90703ec1fa81`. Its release record dates application in the original checkout to approximately November 28 at 12:15 AM CT and records that it was never published. PR #104 added Office access invalidation on session replacement. PR #110 packaged proof and frozen-inventory comparison. PR #114 reported the local build passed and its dry run reached the first preview GET. The committed [Round 6 register](https://github.com/eaglevisiondigital/revitalizedacademy/blob/f9b3ebc0b3c01630459e0d7b7e76a372490d696b/docs/health-hope-live-h14/R6-FINAL-BLOCKER-REGISTER.md) identified four open Switch rows: hosted proof, isolated preview deployment, fixtures, and release inventory.

## Local closure

Runtime source remains `dcb24cf58d143264c666c551555d28f3233f3a73`. The Round 6 checkout and Round 7 pack commit share its runtime bytes.

- `npm run test:session`: `tests 13`, `pass 13`, `fail 0`. Verified normal account/role transitions, grant refresh, removal on a non-renewing session change, invalidation of pending Office verification, and staff-only visibility.
- `RVA_BROWSER=chromium npm run test:session:browser` with Playwright 1.58.2 and system Chromium: `chromium production staff session restore: passed` and `Exact-built production session checks: 20 passed`. This exercises the built UI and a representative synthetic authenticator control. WebKit executable installation was blocked by the package CDN's HTTP 403 `Domain forbidden`.
- `npm run build:production-vitality` on both the Switch pack line and main `79debed92925b920f9052d9c522a796bbf929223`: `{"files":395,"environment":"production","projectRef":"voalfpxiyznnqfcqcymd"}`. Byte comparison found only `portal/index.html` and `portal/portal.js` changed.

## Proof staging and live probe

[Route A](r7-4-switch-route-a.md) and [Route B](r7-4-switch-route-b.md) were verified at pack commit `37ad80a3636ea37aa0dceabc5538290ed04238cb`. The mechanical run of `bash scripts/check-r7-4-switch-preview.sh --dry-run` produced:

```text
PASS switch_source=dcb24cf58d143264c666c551555d28f3233f3a73 pack_head=37ad80a3636ea37aa0dceabc5538290ed04238cb patch_sha256=2a8b85f75081929548104184ea37f04b46f5c7dd7f5b2a7ad6519181d954336f
BOUNDARY first HTTPS request: curl --max-time 15 https://r4-workspace-switch--revitalizedacademy.netlify.app/portal/
DRY RUN stopped before HTTP. No deploy or fixture verification performed.
```

Environment status reported restricted networking, `state=enforced`, `allowed_hosts=[]`, and `presets=["package_managers"]`. At 14:37:16 CT the live run returned `curl: (56) CONNECT tunnel failed, response 403` and `curl_exit=56 response=000 https://r4-workspace-switch--revitalizedacademy.netlify.app/portal/`. The historical PR #104 host returned the same proxy failure. The Switch alias is also outside the explicit remediation host list supplied with the bundle.

Netlify's five latest site deploys were Office recovery, staff invoicing, Roadmap knowledge base, staff referrals, and availability. There was no Switch candidate in that bounded result. An immutable ready deployment with all three surfaces bound to the preview project remains unestablished. A preview Auth query on `ferlxtisjxdvkjkgkqiy` returned `auth_exists=false` for `rva-r4-2-advocate@example.invalid`, `rva-r4-2-mfa@example.invalid`, `rva-r4-2-multi@example.invalid`, and `rva-r4-2-staff@example.invalid`. The supported Auth Admin URL returned CONNECT 403 with HTTP 000, and the shell had no Supabase Auth Admin variable binding. Supported Auth Admin access, private synthetic credentials, and role/membership/MFA readbacks are needed. The two proof routes retain their ordered cases and evidence points. They fail the one-pass input-existence criterion.

## Production package

Use the [ordered package](r5-4-switch-release.md#ordered-release-package) with the refreshed proof routes above. The allowed delta is exactly `portal/index.html` and `portal/portal.js`, bound to the reproduced runtime patch digest. Preserve the full original configuration and bundles when staging an unpublished candidate. After a full preview pass, compare the actual candidate and frozen live deploy:

```sh
node scripts/verify-r5-4-switch-release.cjs live-deploy.json candidate-deploy.json frozen-files.json candidate-files.json frozen-rules.json candidate-rules.json
```

Require the two Switch paths as the complete delta and retain the comparator's JSON. Reconfirm live deploy ID immediately before the comparison. If publishing becomes authorized by the proof and parity pass, capture before/after deploy metadata and use the captured previous deploy ID as the rollback target.

Netlify readback confirmed current deploy `6b08f18e7db6bef5873e5d1e`, project `ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06`, ready, locked, production context, `published_at=2026-11-27T03:02:06.229Z`, `commit_ref=null`, and `has_source_zip=false`. This is the current rollback reference. The frozen deploy files API call `GET https://api.netlify.com/api/v1/deploys/6b08f18e7db6bef5873e5d1e/files` returned proxy CONNECT 403 and HTTP 000. The connector offered deploy summaries and function metadata, with no complete file/rule export or staging operation. Complete original publish source, frozen deployed byte digests, and full effective rule arrays are independent missing inputs. Local file parity does not establish production inventory parity. No production publish occurred.

## Blocker register

```text
Switch hosted proof; R7-4; it is a hosted proof run awaiting the allowlist step.
Switch isolated preview deployment; R7-4; the five latest Netlify records are unrelated and no immutable ready Switch deployment with all three surfaces bound to preview project ferlxtisjxdvkjkgkqiy was established.
Switch fixtures; R7-4; preview Auth SQL returned auth_exists=false for all four planned identities and supported Auth Admin provisioning is unavailable.
Switch release inventory; R7-4; frozen deploy files API returned CONNECT 403 before origin and complete original publish source, frozen byte hashes and effective rule arrays remain unavailable.
```
