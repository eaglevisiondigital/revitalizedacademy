# Round 6 Advocate Office evidence

## GitHub baselines

GitHub PR metadata and `git ls-remote origin refs/pull/103/head refs/pull/99/head refs/pull/92/head refs/pull/93/head refs/pull/109/head` agreed on these heads.

| PR | Actual branch or scope | Head |
| --- | --- | --- |
| [109](https://github.com/eaglevisiondigital/revitalizedacademy/pull/109) | `codex/rva-round5-r5-1`, Round 5 Office | `ff0159df4c9378ef5c363ec3eae5ac2dc4965220` |
| [103](https://github.com/eaglevisiondigital/revitalizedacademy/pull/103) | `codex/r4-1-office-acceptance`, Round 4 Office | `f243fb02bf38a1bedea8ab31cc0a17bc2d7e1a64` |
| [99](https://github.com/eaglevisiondigital/revitalizedacademy/pull/99) | `codex/rva-r4-3-holistic-clarity` | `6c43557e6b1f5c4df93fdc94ecfcc54e2726f270` |
| [93](https://github.com/eaglevisiondigital/revitalizedacademy/pull/93) | Round 3 Office acceptance and RepDB record | `a330ead383b9be398e3d46c5a1eee26c5a6997a8` |
| [92](https://github.com/eaglevisiondigital/revitalizedacademy/pull/92) | Recovery source | `af1070f8b969960141b0183fce98e1b403f8b9b2` |

PR #109 changed its engineer procedure, DT procedure and evidence file. The engineer procedure had 15 function rows and a proxy-boundary failure. The DT procedure had the two reserved identities and ordered steps, with both identities unprovisioned and the control configuration missing from the supply. The production release order existed on PR #103. PR #109 expressly lacked the locked static manifest and bytes, the non-Office function artifacts or a verified canonical overlay. It had no unpublished release artifact or parity record. This is the specific unfinished release package on this line. An external approval state for a complete package is unestablished. The named untrusted file was absent from the supplied attachments and library files and was not used.

## RepDB closure

PR #93 reports that the exact pinned dataset first failed on the direct Node path with `getaddrinfo EAI_AGAIN raw.githubusercontent.com`. The chained command `NODE_USE_ENV_PROXY=1 node scripts/prepare-repdb.cjs && node scripts/build-production-vitality.cjs` exited 0. It printed `Prepared 609 licensed RepDB exercises, a360f87f9064de42a9c90228cfebae941a5016d5; server-only, no API secret` and `{"files":395,"environment":"production","projectRef":"voalfpxiyznnqfcqcymd"}`. The separate `NODE_USE_ENV_PROXY=1 npm run test:repdb` recorded 16 passing tests and zero failures. This establishes the complete chained local build. It was not rerun.

## Local and deployment metadata checks

Initial Cloud Environment status returned restricted mode, enforced state, `allowed_hosts: []` and `presets: ["package_managers"]`. No environment policy changed. The prior diagnosis was not repeated.

Netlify's scoped deploy read verified the preview candidate `6b0c1f0ebd18819b88c1e767` as ready, deploy-preview context, PR #92 source SHA. It verified the locked production baseline `6b08f18e7db6bef5873e5d1e` as ready, production context, no commit ref and no source ZIP. The project read returned the same deploy as the current ready production pointer. The [normalized inventory](round6-r6-1-office-inventory.json) comes from those two deploy reads. All 15 function source entries exist at the preview commit. No Git-tracked files appear under `portal/affiliate-office/` at that commit. This establishes the source tree result, not the deployed file inventory.

The [engineer procedure](round6-r6-1-office-route-a.md), [DT procedure](round6-r6-1-office-route-b.md), [release package](round6-r6-1-office-release-package.md) and both mechanical checks were staged at handoff commit `41172d1d8ebc8a63703267a53eb4eb9cbfa436f0`. These procedures refer to the same immutable deploy host and exact candidate source rather than a moving branch alias.

The local staging dry run executed `node scripts/check-round6-office-staging.cjs` and exited 0 before Route A step 2.

~~~text
Deploy metadata match: 15 function names, 19 routes, 3 schedules
Production-to-preview function digest matches: 0/15
Candidate Git tree Office module paths: 0
Pack coverage: 15 function evidence rows and 2 reserved preview aliases
Checked local staging only. Candidate binding, fixtures and deployed module bytes require read-back.
Network boundary: GET https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/?workspace=affiliate
~~~

The first real portal probe independently stopped at that same boundary. It exited 56. No origin request ID or HTTP response was received.

~~~text
curl: (56) CONNECT tunnel failed, response 403
origin_http=000 connect_http=403
~~~

The independent read-only production baseline file manifest request `GET https://api.netlify.com/api/v1/deploys/6b08f18e7db6bef5873e5d1e/files` also exited 56 with the same CONNECT 403 and origin 000. The connector has deployment metadata without a file or bundle download operation.

R6-2's read-only Auth query in preview project `ferlxtisjxdvkjkgkqiy` found zero users for both `rva-r4-office-incident@example.invalid` and `rva-r4-office-control@example.invalid`. Its preview Auth endpoint probe returned curl 56, CONNECT 403 and origin 000. The available preview connection has no supported authenticated Auth Admin provisioning path. The existing control fixture record lacks independently established historical configuration. No real advocate credentials or accounts were used.

The release comparison was exercised against synthetic manifest data using the frozen metadata. It exited 0 on an Office-only digest change and returned exit 1 for each injected non-Office digest change, unexpected static file and missing Office modules.

~~~text
Metadata and static byte-hash comparison passed for 6b08f18e7db6bef5873e5d1e and 111111111111111111111111
One changed function digest (affiliate-friday-office), with unchanged routes, schedules and static bytes
Rejected: unauthorized function change
Rejected: unauthorized static change
Rejected: missing Office modules
~~~

The focused source suite was rerun with the existing shared Node dependencies.

~~~sh
NODE_PATH=/workspace/revitalizedacademy/node_modules node --test tests/affiliate-friday-office.test.mjs tests/affiliate-friday-referral.test.mjs tests/staff-session-runtime.cjs tests/payments-v1.test.mjs
~~~

~~~text
tests 33
suites 0
pass 33
fail 0
cancelled 0
skipped 0
todo 0
~~~

## Acceptance state

Both routes now identify the 15 evidence rows and two intended positive login checks, but one-pass re-verification failed. The account identifiers are reserved and missing, the historical control configuration is unestablished, and the deployed frontend binding, Office function binding, Office module bytes and passive schedule invocation records have not been verified. No fixture sign-in ran. Zero function liveness rows and zero session or function-operation correlations are accepted as hosted evidence.

The release order, before-and-after capture, parity check and known rollback ID are staged. A canonical locked deploy artifact or verified overlay remains necessary to prepare and mechanically compare an unpublished candidate. This is independent from the hosted evidence requirement. No production deploy, publish, login, grant change, payments action or merge ran.

## Blocker register

Advocate Office hosted acceptance; R6-1; it is a hosted proof run awaiting the allowlist step.

Office preview fixture readiness; R6-1; both reserved AAL1 identities returned zero preview Auth rows, preview Auth administration is unavailable, and the historical passing-cohort configuration source is unestablished.

Office candidate preflight evidence; R6-1; deployed preview frontend and function configuration, Office modules and passive schedule invocation logs need authenticated read-back for the exact deploy.

Office release artifact; R6-1; the locked deploy has no source ZIP or commit ref, its files API returns CONNECT 403, and an exact static manifest and bytes plus the baseline non-Office function bundles or matching canonical overlay are unavailable.
