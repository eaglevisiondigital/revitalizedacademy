# Round 9 Advocate Office evidence

## Opening state

GitHub pull and branch refs identify [PR #124](https://github.com/eaglevisiondigital/revitalizedacademy/pull/124) as the Round 8 Office record. Its branch `codex/rva-round8-office-20261129` and pull ref resolve to `4c780069278bd3130d33d7883a6f0f4876ea73dd`. Round 9 uses that checkout as its base. [PR #123](https://github.com/eaglevisiondigital/revitalizedacademy/pull/123) at `71c6fb125692e97054f402aae5444371f85c8b88` is the source of the four opening Office rows and the staging inventory.

| Earlier GitHub PR | Verified head | Record |
| --- | --- | --- |
| #121 | `165b823e74840dfe5cef836dbc54fb6f3cb68db9` | Round 7 pack and release gates |
| #119 | `765a88bbfbb9e3ba60b77e5a4edeaf2b600c6bc4` | Round 7 blocker register |
| #115 | `4398c89e54e1d23fc1759e0ef40136705db64168` | Round 6 acceptance inventory and release procedure |
| #111 | `f9b3ebc0b3c01630459e0d7b7e76a372490d696b` | Round 6 register |
| #109 | `ff0159df4c9378ef5c363ec3eae5ac2dc4965220` | Round 5 acceptance record form |
| #103 | `f243fb02bf38a1bedea8ab31cc0a17bc2d7e1a64` | Round 4 Office and root-cause evidence |
| #99 | `6c43557e6b1f5c4df93fdc94ecfcc54e2726f270` | This ref contains Holistic Clarity |
| #93 | `a330ead383b9be398e3d46c5a1eee26c5a6997a8` | RepDB chained build and tests |
| #92 | `af1070f8b969960141b0183fce98e1b403f8b9b2` | Office recovery source pinned by the preview deploy |

The environment's read-only opening configuration returned `allowed_hosts: []`, `state: enforced`, `presets: ["package_managers"]`. The excluded supply file was ignored.

## Opening rows and current results

| Opening row | Round 8 result | Round 9 evidence and remainder |
| --- | --- | --- |
| Hosted acceptance | Procedure dry-run reached Route A step 2; origin CONNECT failed. Route B named both fixture aliases and 15 function outcomes. | Both [Route A](round9-r9-1-office-route-a.md) and [Route B](round9-r9-1-office-route-b.md) now pin the Round 8 source and the exact immutable candidate. Route A step 2 again returned curl 56, CONNECT 403 and origin 000. Zero hosted function outcomes or correlated logins were accepted. |
| Fixture readiness | Both aliases had zero Auth matches, and the documented historical control configuration was missing. | Read-only SQL again returned `matching_users: 0` for each alias. The preview Auth health call returned `auth_origin_http=000 connect_http=403` and exit 56. No supported preview Auth Admin session or private fixture sign-in was established. The passing-cohort configuration remains unestablished. The SQL connector returned `office_rpc_present: true` and 17 matching private-schema relations. That establishes schema presence only. |
| Candidate preflight | PR #92 provided 15 source functions. Test inputs lacked verified hosted bindings, Office module bytes and schedule invocations. | The Netlify connector read the approved candidate as ready, immutable PR #92 and 15 functions, 19 route entries and 3 schedules. The candidate Git tree still has zero paths under `portal/affiliate-office/`, and its default build writes production configuration. The preview source ZIP flag is present. The deployed frontend and function bindings and module files could not be read back. The candidate-branch Netlify observability query for all three schedules returned `list: null` and `has_next_page: false`. |
| Release artifact | The ordered package and synthetic comparator were present. The immutable production artifact was unavailable. | Netlify project readback confirmed production still points to `6b08f18e7db6bef5873e5d1e`, ready and locked, with `has_source_zip: false` and `commit_ref: null`. Both deploys have 15 functions, 19 routes and 3 schedules, with 0/15 equal function digests. The production files endpoint returned `files_origin_http=000 connect_http=403` and exit 56. The updated [release package](round9-r9-1-office-release.md) pins the order, captures and previous deploy reference. The release artifact comparison still needs the complete production static bytes and exact non-Office function bundles or canonical archive. |

The missing fixture, candidate and artifact inputs prevent one-pass readiness. Effective hosted configuration cannot be inferred from the deploy-preview label or the checked-in build defaults. No production release or sign-in ran.

Netlify documents that automatic scheduled invocations run only on published deploys. Deploy Preview 92 therefore cannot produce the three automatic invocation records required by the inherited pack. Netlify allows manual preview invocations, but safe isolation has yet to be verified for the payment, retention and delivery jobs on this target. The three cron declarations and empty log result establish inventory and observation only. [Netlify scheduled-function limitations](https://docs.netlify.com/build/functions/scheduled-functions/#limitations)

## Staging dry run and regression tests

`node scripts/check-round9-office-staging.cjs --dry-run` exited 0 and stopped just before Route A step 2, the anonymous GET to `https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/?workspace=affiliate`. The shared procedure checker covers both routes and reports:

```text
Deploy metadata match: 15 function names, 19 routes, 3 schedules
Production-to-preview function digest matches: 0/15
Candidate Git tree Office module paths: 0
Round 9 procedure check: 12 anonymous GET rows, 3 passive schedule rows, 2 reserved aliases and 6 login captures
Dry run stopped before curl. Fixture existence, candidate isolation and hosted evidence require separate read-back.
```

`node scripts/check-round9-office-staging.cjs --probe` performed the named boundary request. It exited 56:

```text
curl: (56) CONNECT tunnel failed, response 403
origin_http=000 connect_http=403
```

The Round 8 local regression command was rerun. It reproduced `tests 33`, `pass 33`, `fail 0`, `skipped 0`.

```sh
NODE_PATH=/workspace/revitalizedacademy/node_modules node --test tests/affiliate-friday-office.test.mjs tests/affiliate-friday-referral.test.mjs tests/staff-session-runtime.cjs tests/payments-v1.test.mjs
```

The release comparator passed with an Office-only synthetic digest change and rejected all three negative cases. No actual candidate artifact went through this comparator.

```text
One changed function digest (affiliate-friday-office), with unchanged routes, schedules and static bytes
Rejected non-Office digest (exit 1)
Rejected unrelated static path (exit 1)
Rejected missing Office module (exit 1)
```

## RepDB closure

The [committed Round 3 build record](round3-r3-1-advocate-office-acceptance.md#repdb-and-chained-build) on PR #93 documents the original failed fetch, its underlying `getaddrinfo EAI_AGAIN raw.githubusercontent.com`, and the successful chain via the configured Node proxy. The chain exited 0. Preparation produced `609 licensed RepDB exercises` pinned to `a360f87f9064de42a9c90228cfebae941a5016d5`. The local build reported `files: 395`, `environment: production` and `projectRef: voalfpxiyznnqfcqcymd`. `NODE_USE_ENV_PROXY=1 npm run test:repdb` passed `16` with `0` failures. The verified predecessor execution closes RepDB.

## Blocker register

```text
Advocate Office hosted acceptance; R9-1; it is a hosted proof run awaiting the allowlist step
Office preview fixture readiness; R9-1; preview Auth read-back found zero exact alias matches, the Auth origin returned CONNECT 403, supported Auth Admin access was unavailable and the historical passing configuration is unestablished
Office candidate preflight evidence; R9-1; verified immutable deploy source writes production defaults and has zero tracked Office module paths, deployed preview bindings and Office bytes remain unverified, and the Deploy Preview cannot produce automatic scheduled invocations on Netlify
Office release artifact; R9-1; current locked production has no source ZIP or commit ref, the files endpoint returned CONNECT 403, and complete deployed static bytes and matching non-Office bundles or a canonical archive remain unavailable
```
