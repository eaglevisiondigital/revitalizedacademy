# Round 10 Advocate Office evidence

## Opening state

| Source | GitHub head | Record |
| --- | --- | --- |
| PR #131 and `rva-round9-r9-1` | `a1cfab8d0afcacf5270ee70d078bcdc62e78c643` | Office acceptance, staged release and RepDB close-out |
| PR #129 | `5060f1901f3398a94e1c7ada8c00dc1a9df435aa` | `docs/health-hope-live-h14/R9-FINAL-BLOCKER-REGISTER.md` |
| PR #124 | `4c780069278bd3130d33d7883a6f0f4876ea73dd` | Inherited staging checker baseline |
| PR #103 | `f243fb02bf38a1bedea8ab31cc0a17bc2d7e1a64` | Historical 403 and NDA message evidence |
| PR #93 | `a330ead383b9be398e3d46c5a1eee26c5a6997a8` | RepDB build and regression evidence |
| PR #92 and `codex/rva-h13-advocate-office-recovery` | `af1070f8b969960141b0183fce98e1b403f8b9b2` | Approved preview source and 15 functions |

Round 9's [owner record](round9-r9-1-office-evidence.md) said both routes pinned the immutable PR #92 preview, the Route A dry run reached the first portal GET, and the GET failed with curl 56, CONNECT 403 and origin 000. Route B named the two reserved aliases, 15 function outcomes and both login captures. The release procedure pinned the order, captures and prior deploy. The unpublished release artifact and its parity remained unverified. RepDB was closed by the PR #93 chained-build result.

The four Office rows at opening were transcribed from the [Round 9 final register](https://github.com/eaglevisiondigital/revitalizedacademy/blob/5060f1901f3398a94e1c7ada8c00dc1a9df435aa/docs/health-hope-live-h14/R9-FINAL-BLOCKER-REGISTER.md).

```text
Advocate Office hosted acceptance; R9-1; it is a hosted proof run awaiting the allowlist step
Office preview fixture readiness; R9-1; preview Auth read-back found zero exact alias matches, the Auth origin returned CONNECT 403, supported Auth Admin access was unavailable and the historical passing configuration is unestablished
Office candidate preflight evidence; R9-1; verified immutable deploy source writes production defaults and has zero tracked Office module paths, deployed preview bindings and Office bytes remain unverified, and the Deploy Preview cannot produce automatic scheduled invocations on Netlify
Office release artifact; R9-1; current locked production has no source ZIP or commit ref, the files endpoint returned CONNECT 403, and complete deployed static bytes and matching non-Office bundles or a canonical archive remain unavailable
```

## Round 10 input verification

- **Fixtures.** A fresh read-only preview SQL count on project `ferlxtisjxdvkjkgkqiy` returned `matching_users=0` for both `rva-r4-office-incident@example.invalid` and `rva-r4-office-control@example.invalid`. The direct Auth health GET returned `preview_auth_origin_http=000 connect_http=403` and curl exit `56`. Supported Auth Admin access and private sign-in issuance remain unverified. The prior records give both aliases' shared prerequisites. The exact historical passing configuration remains unestablished, so a generic synthetic account cannot prove that control.
- **Preview candidate.** Netlify returned immutable deploy `6b0c1f0ebd18819b88c1e767` ready, context `deploy-preview`, PR #92 commit `af1070f8b969960141b0183fce98e1b403f8b9b2`, 15 function names, 19 function route entries and 3 schedule declarations. The candidate tree contains `0` tracked Office module paths and its build writes production runtime configuration. The alternate recovery ref `codex/advocate-office-session` at GitHub head `5e95ea9491437696da957084bdb33209236bf939` also contains `0` such paths. The deployed frontend/function bindings and actual module bytes remain unverified. The branch-filtered Netlify log query for each schedule in the 24 hours ending `2026-11-30T01:59:42.624Z` returned `list: null`. Netlify automatic schedules require published deploys. Manual execution requires independently verified isolation for the payment, retention and delivery workers. No worker was invoked.
- **Release artifact.** Netlify's project pointer was `6b08f18e7db6bef5873e5d1e`, ready. The immutable production deploy read-back returned locked, no source ZIP and no commit ref. The preview matches zero of the incumbent's 15 function digests. Netlify's deploy summaries report 23 header rules and 7 redirect rules for production, and 11 header rules and 1 redirect rule for the preview. The direct Netlify files GET returned `netlify_files_origin_http=000 connect_http=403` and curl exit `56`. The connector supplied metadata without the deployed bytes or immutable function archives. The [release procedure](round10-r10-5-office-release.md) names the contents, order, before/after captures and previous deploy reference. A candidate comparison with the actual production artifact remains open.

## Staging and regression evidence

The [Route A procedure](round10-r10-5-office-route-a.md), [Route B procedure](round10-r10-5-office-route-b.md), [release procedure](round10-r10-5-office-release.md) and checker were committed and tested at `98f82d34ff26b41e0048e988e943a435e38e9bdf`. The environment reported `allowed_hosts: []`, `state: enforced` and `presets: ["package_managers"]`.

`node scripts/check-round10-office-staging.cjs --dry-run` exited `0`.

```text
Round 10 procedure check: 12 anonymous GET rows, 3 passive schedule rows, 2 reserved aliases and 6 login captures
Deploy metadata match: 15 function names, 19 routes, 3 schedules
Production-to-preview function digest matches: 0/15
Candidate Git tree Office module paths: 0
Route A step 2 is the first HTTPS request: GET https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/?workspace=affiliate
Dry run stopped before curl. Fixture existence, candidate isolation and hosted evidence require separate read-back.
```

`node scripts/check-round10-office-staging.cjs --probe` exited `56` at the same exact boundary.

```text
curl: (56) CONNECT tunnel failed, response 403
origin_http=000 connect_http=403
```

Mechanical staging verifies procedure coverage. One-pass readiness failed because the exact synthetic fixtures, deployed candidate isolation and successful schedule inputs remain unresolved independently of the portal GET. Hosted outcomes were unreached for all 15 function rows, both logins and both request-ID correlations. Route B is refreshed and has the same input gaps.

`NODE_PATH=/workspace/revitalizedacademy/node_modules node --test tests/affiliate-friday-office.test.mjs tests/affiliate-friday-referral.test.mjs tests/staff-session-runtime.cjs tests/payments-v1.test.mjs` exited `0`.

```text
tests 33
pass 33
fail 0
skipped 0
```

The release comparison passed against synthetic artifacts with an Office-only change and rejected three regressions.

```text
One changed function digest (affiliate-friday-office), with unchanged routes, schedules and static bytes
Rejected non-Office digest (exit 1)
Rejected unrelated static bytes (exit 1)
Rejected missing Office module (exit 1)
```

## RepDB and release outcome

The [PR #93 build record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/a330ead383b9be398e3d46c5a1eee26c5a6997a8/docs/round3-r3-1-advocate-office-acceptance.md#repdb-and-chained-build) records the original `getaddrinfo EAI_AGAIN raw.githubusercontent.com` before Node proxy opt-in. The successful chain exited 0, produced `609 licensed RepDB exercises` pinned to `a360f87f9064de42a9c90228cfebae941a5016d5` and printed `{"files":395,"environment":"production","projectRef":"voalfpxiyznnqfcqcymd"}` from the local build. Its `npm run test:repdb` passed 16 tests with zero failures. This verified predecessor run closes RepDB.

The Office production release remains gated on the full hosted acceptance and verified unpublished release artifact. The current evidence supports two missing inputs. The production pointer read back as `6b08f18e7db6bef5873e5d1e`.

## Blocker register

```text
Advocate Office hosted acceptance; R10-5; it is a hosted proof run awaiting the allowlist step
Office preview fixture readiness; R10-5; both exact aliases returned zero Auth users, preview Auth health stopped at CONNECT 403, supported Auth Admin and private fixture sign-in are unverified, and the historical passing-control configuration is unestablished
Office candidate preflight evidence; R10-5; immutable PR #92 source defaults to production and contains zero Office module paths, deployed preview binding and module read-back are unavailable, and the three Deploy Preview schedules lack successful invocation evidence and verified manual isolation
Office release artifact; R10-5; production lacks a source ZIP or Git commit ref, files API CONNECT returned 403, the preview matches zero production function digests, and the complete locked static bytes and exact non-Office bundles or canonical archive are unavailable for producing and comparing an unpublished candidate
```
