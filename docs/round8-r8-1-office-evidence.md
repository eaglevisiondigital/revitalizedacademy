# Round 8 Advocate Office evidence

The Round 7 final blocker register is at `docs/health-hope-live-h14/R7-FINAL-BLOCKER-REGISTER.md` on [PR #119](https://github.com/eaglevisiondigital/revitalizedacademy/pull/119) at `765a88bbfbb9e3ba60b77e5a4edeaf2b600c6bc4`. The opening rows covered hosted acceptance, preview fixtures, candidate preflight and the production release artifact.

## GitHub baselines

Verified against GitHub pull refs on November 29, 2026. The PR #121 title and body from the GitHub connector identify it as the Advocate Office handoff, and `refs/heads/codex/rva-r7-1-office` resolves to its same head.

| PR | Head | Record |
| --- | --- | --- |
| #121 | `165b823e74840dfe5cef836dbc54fb6f3cb68db9` | Round 7 Office evidence, engineer and browser procedures, and release gate |
| #111 | `f9b3ebc0b3c01630459e0d7b7e76a372490d696b` | Round 6 register recorded by the predecessor |
| #115 | `4398c89e54e1d23fc1759e0ef40136705db64168` | Round 6 Office staging and release order |
| #109 | `ff0159df4c9378ef5c363ec3eae5ac2dc4965220` | Round 5 Office procedures and order |
| #103 | `f243fb02bf38a1bedea8ab31cc0a17bc2d7e1a64` | Round 4 Office acceptance |
| #99 | `6c43557e6b1f5c4df93fdc94ecfcc54e2726f270` | The bundle's Round 4 Office PR number resolves to Holistic Clarity |
| #93 | `a330ead383b9be398e3d46c5a1eee26c5a6997a8` | RepDB build and tests |
| #92 | `af1070f8b969960141b0183fce98e1b403f8b9b2` | Source for all 15 candidate functions |

## Opening rows and this round's evidence

- **Hosted acceptance.** Round 7 ran the staging checker and stopped at the immutable portal's network boundary. This round's managed environment reported `mode: restricted`, `state: enforced`, `allowed_hosts: []`, `presets: ["package_managers"]`. The Route A step 2 GET below stopped at the proxy. Twelve HTTP function outcomes, three schedule invocation proofs, both Office renders and both request-ID correlations remain unverified. See [Route A](round8-r8-1-office-route-a.md) and [Route B](round8-r8-1-office-route-b.md).
- **Preview fixtures.** Round 7 found zero Auth matches. The Round 8 preview SQL connector independently returned `[{"email":"rva-r4-office-control@example.invalid","matching_users":0},{"email":"rva-r4-office-incident@example.invalid","matching_users":0}]` on `ferlxtisjxdvkjkgkqiy`. Its Auth health endpoint failed with curl exit 56, `CONNECT tunnel failed, response 403`, `origin_http=000 connect_http=403`. Environment credential bindings were empty. R8-2 independently reported zero matches and a preview management `NotFoundException: Project not found`. Completing this row requires supported preview Auth Admin access, both synthetic accounts with supporting role, grant and NDA read-back, and the documented distinguishing configuration for the previously passing cohort.
- **Candidate preflight.** Round 7 established deployment metadata parity by inventory. Round 8 Netlify deploy reads returned `ready` for both deploys, 15 functions, 19 routes, three schedules and zero identical function digests. The immutable preview still pins PR #92. The Git tree contains zero paths under `portal/affiliate-office/` and its build calls `scripts/build-production-vitality.cjs`, which writes production configuration for `voalfpxiyznnqfcqcymd`. The deploy-scoped observability query, filtered by the PR #92 source branch and the three schedule names since candidate creation, returned `"list":null` and `"has_next_page":false`. The row requires actual isolated runtime and function bindings, deployed Office modules, and successful schedule invocation records. The source default alone gives no evidence of an isolated deployment.
- **Release artifact.** Round 7 staged the ordered release procedure and identified missing bytes. Round 8's Netlify project read returned current production deploy `6b08f18e7db6bef5873e5d1e` in `ready` state. Its deploy read returned `locked:true`, `has_source_zip:false` and `commit_ref:null`. `GET https://api.netlify.com/api/v1/deploys/6b08f18e7db6bef5873e5d1e/files` stopped at curl exit 56, `CONNECT tunnel failed, response 403`, `origin_http=000 connect_http=403`. The live deploy's full static bytes and exact non-Office bundles or canonical overlay are still needed to construct and compare an unpublished candidate. See [Round 8 release gate](round8-r8-1-office-release.md).

## Staging run

`node scripts/check-round8-office-staging.cjs` exited 0 and printed:

```text
Deploy metadata match: 15 function names, 19 routes, 3 schedules
Production-to-preview function digest matches: 0/15
Candidate Git tree Office module paths: 0
Pack coverage: 15 function evidence rows and 2 reserved preview aliases
Checked local staging only. Candidate binding, fixtures and deployed module bytes require read-back.
Network boundary: GET https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/?workspace=affiliate
Round 8 pack check: immutable host, source and predecessor head; 15 distinct function rows; two fixture aliases; six login evidence captures.
```

Route A step 2 was the boundary. The origin probe exited 56:

```text
curl: (56) CONNECT tunnel failed, response 403
origin_http=000 connect_http=403
```

Route B was refreshed with the complete ordered liveness table and six named captures. Both routes still fail the one-pass prerequisite that named inputs exist, due to the fixture and candidate preflight rows above. The hosted acceptance did not pass and the production release gate stayed closed.

The release comparator passed its synthetic Office-only case and rejected three negative cases:

```text
Metadata and static byte-hash comparison passed for 6b08f18e7db6bef5873e5d1e and 111111111111111111111111
One changed function digest (affiliate-friday-office), with unchanged routes, schedules and static bytes
Rejected non-Office digest (exit 1)
Rejected unrelated static path (exit 1)
Rejected missing Office module (exit 1)
```

`NODE_PATH=/workspace/revitalizedacademy/node_modules node --test tests/affiliate-friday-office.test.mjs tests/affiliate-friday-referral.test.mjs tests/staff-session-runtime.cjs tests/payments-v1.test.mjs` printed `tests 33`, `pass 33`, `fail 0`. These were local tests.

## RepDB

RepDB closes on the verified [Round 3 record](round3-r3-1-advocate-office-acceptance.md#repdb-and-chained-build). The recorded chained preparation and local build exited 0 after enabling the configured Node proxy.

```text
Prepared 609 licensed RepDB exercises, a360f87f9064de42a9c90228cfebae941a5016d5; server-only, no API secret
{"files":395,"environment":"production","projectRef":"voalfpxiyznnqfcqcymd"}
```

The predecessor's `NODE_USE_ENV_PROXY=1 npm run test:repdb` then reported 16 passes and zero failures. The bundle directs reuse of this run.

## Blocker register

```text
Advocate Office hosted acceptance; R8-1; it is a hosted proof run awaiting the allowlist step
Office preview fixture readiness; R8-1; both reserved preview Auth aliases returned zero matches, the preview Auth origin returned CONNECT 403, no Auth Admin credential is bound, and the historical control configuration is unestablished
Office candidate preflight evidence; R8-1; immutable deploy preview bindings and deployed Office module bytes are unverified, the candidate source writes production config and has no Office module paths, and candidate-scoped lookup returned no schedule invocation evidence
Office release artifact; R8-1; the locked production deploy has neither source ZIP nor commit ref, its files endpoint returned CONNECT 403, and exact static bytes and matching non-Office bundles or a canonical overlay remain unavailable
```
