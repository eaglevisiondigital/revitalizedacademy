# R6-4 Workspace Switch release record

## Predecessors and current build

| Draft | Branch | GitHub head | Evidence |
| --- | --- | --- | --- |
| [#97](https://github.com/eaglevisiondigital/revitalizedacademy/pull/97) | `codex/rva-round3-workspace-switch` | `16f63b8a2d3fdd3940e10dad2c01c31761af30e1` | Reconstructed the supplied Switch patch against the Git baseline, using the recorded source patch SHA-256 `6722e0ecb05ea29ceca5904c065521dc53e5e03140d2c9619a2e90703ec1fa81`. |
| [#104](https://github.com/eaglevisiondigital/revitalizedacademy/pull/104) | `codex/rva-r4-4-switch` | `e77633c76f701a2e751f96bb6fec4af3b6360d53` | Invalidated pending Office access and hid the link on non-renewing session changes. |
| [#110](https://github.com/eaglevisiondigital/revitalizedacademy/pull/110) | `codex/rva-round5-r5-4` | `dcb24cf58d143264c666c551555d28f3233f3a73` | Added proof procedures, frozen function metadata, and the inventory comparator. Its preview deploy and fixture IDs, original publish source and full frozen inventories remained open. |

The Round 3 release record attributes the missing production Switch to the package being applied around November 28, 2026 at 12:15 AM CT without a subsequent publish. Netlify's current published-deploy record directly identifies `6b08f18e7db6bef5873e5d1e` as ready, locked, and production context, published November 26 at 9:02:06 PM CT (`2026-11-27T03:02:06.229Z`), with no source ZIP. No Round 6 publish occurred.

Round 6 verification on the Round 5 runtime head:

- `npm run test:session` reported `tests 13`, `pass 13`, and `fail 0`. The cases include active client access, same-user renewal, account replacement, stale Office results, sign-out, and staff-only visibility.
- `npm run test:session:browser` with Chromium reported `chromium production staff session restore: passed` and `Exact-built production session checks: 20 passed`. The authenticator overflow check uses a representative synthetic button in the built portal.
- `npm run build:production-vitality` returned `{"files":395,"environment":"production","projectRef":"voalfpxiyznnqfcqcymd"}`. Separate local builds of main `79debed92925b920f9052d9c522a796bbf929223` and the runtime head each produced 395 files. Byte comparison differed only for `portal/index.html` and `portal/portal.js`.
- The exact runtime patch reproduced SHA-256 `2a8b85f75081929548104184ea37f04b46f5c7dd7f5b2a7ad6519181d954336f`. The local Staff Portal checkout lacks the full production Office and authenticator implementation, so the rendered steps stay in the preview proof.

## Publish sequence and rollback

Use the [Round 5 ordered release sequence](r5-4-switch-release.md#ordered-release-package) with the [Round 6 engineer proof](r6-4-switch-route-a.md) or [Round 6 browser proof](r6-4-switch-route-b.md). Preserve the frozen production release source and apply the two-path delta shown there. Stage the candidate unpublished. The most recent project read verified that the rollback ID and currently published deploy ID were both `6b08f18e7db6bef5873e5d1e`. Reconfirm the current ID immediately before comparison and capture it for rollback. The complete ordered rules and complete authoritative inventories must be available before comparison. The frozen deploy summary confirmed 15 functions, seven redirects, 23 header rules and no edge functions.

Run the comparison against the actual candidate:

```sh
node scripts/verify-r5-4-switch-release.cjs live-deploy.json candidate-deploy.json frozen-files.json candidate-files.json frozen-rules.json candidate-rules.json
```

The comparison now checks the frozen deploy lock and publication timestamp and the independently observed rule counts. It returned `"result":"PASS"`, `"publicFileCounts":[395,395]`, and exactly the two Switch paths with local builds and synthetic deploy and rule inputs. Inserting an extra `index.html` change returned exit 1 and `"label":"disallowed public change:index.html"`. Supplying empty but equal redirect and header inventories returned exit 1 and flagged both frozen rule counts. These outputs exercise the comparator. They do not establish remote inventory coverage or production parity.

Continue to the publish step only if all hosted checks pass against one verified preview and actual frozen parity passes. Capture before and after deploy IDs, context, status, lock, published timestamps and immutable URLs. The previous deploy ID is the rollback reference if a published candidate fails. The production release is open because no matching hosted proof ran, and because complete original release source, the frozen deployed public-file digest map and effective rule arrays are unavailable. The verified production deploy's metadata reports `has_source_zip=false`. The available Netlify project and deploy tools returned summary metadata and lacked a complete file or rule export.

## Blocker register

```text
Switch hosted proof; R6-4; hosted proof run awaiting the allowlist step
Switch isolated preview deployment; R6-4; no immutable candidate pinned to dcb24cf58d143264c666c551555d28f3233f3a73 with the Staff, Client, and Office surfaces bound to preview project ferlxtisjxdvkjkgkqiy
Switch fixtures; R6-4; preview Auth read-back found none of the four named test identities, and no supported preview Auth Admin provisioning and credential binding were available
Switch release inventory; R6-4; original full production publish source, authoritative frozen file digests and full effective rules are unavailable, and the frozen deploy reports has_source_zip=false
```
