# Round 7 Advocate Office evidence

## Opening state

| Record | GitHub head | Finding |
| --- | --- | --- |
| [#111](https://github.com/eaglevisiondigital/revitalizedacademy/pull/111) | `f9b3ebc0b3c01630459e0d7b7e76a372490d696b` | Round 6 final blocker register pinned R6-1 to #115 and carried four Office rows. |
| [#115](https://github.com/eaglevisiondigital/revitalizedacademy/pull/115) | `4398c89e54e1d23fc1759e0ef40136705db64168` | Office evidence on `codex/rva-round6-r6-1`. Both procedure packs and the release order were present. Hosted run unreached, both fixtures missing, candidate preflight outstanding and artifact incomplete. [Round 6 evidence](round6-r6-1-office-evidence.md) |
| [#109](https://github.com/eaglevisiondigital/revitalizedacademy/pull/109) | `ff0159df4c9378ef5c363ec3eae5ac2dc4965220` | Round 5 engineer and browser procedures and release evidence. |
| [#103](https://github.com/eaglevisiondigital/revitalizedacademy/pull/103) | `f243fb02bf38a1bedea8ab31cc0a17bc2d7e1a64` | Actual Round 4 Office branch `codex/r4-1-office-acceptance`. |
| [#99](https://github.com/eaglevisiondigital/revitalizedacademy/pull/99) | `6c43557e6b1f5c4df93fdc94ecfcc54e2726f270` | Current PR #99 is Holistic Clarity. Its head was checked to resolve the bundle's mismatch. |
| [#93](https://github.com/eaglevisiondigital/revitalizedacademy/pull/93) | `a330ead383b9be398e3d46c5a1eee26c5a6997a8` | RepDB chained build and tests. |
| [#92](https://github.com/eaglevisiondigital/revitalizedacademy/pull/92) | `af1070f8b969960141b0183fce98e1b403f8b9b2` | Recovery source and pinned preview build. |

Heads were verified using GitHub pull refs and the Office branch name separately through GitHub branch refs. The separately named untrusted file was absent from attachments and library files and was not used. The opening environment status returned restricted mode, enforced state, `allowed_hosts: []` and `presets: ["package_managers"]`.

## RepDB closure

The [Round 3 record](round3-r3-1-advocate-office-acceptance.md#repdb-and-chained-build) reports an initial direct preparation failure of `getaddrinfo EAI_AGAIN raw.githubusercontent.com`. The corrected chain `NODE_USE_ENV_PROXY=1 node scripts/prepare-repdb.cjs && node scripts/build-production-vitality.cjs` exited 0:

~~~text
Prepared 609 licensed RepDB exercises, a360f87f9064de42a9c90228cfebae941a5016d5; server-only, no API secret
{"files":395,"environment":"production","projectRef":"voalfpxiyznnqfcqcymd"}
~~~

`NODE_USE_ENV_PROXY=1 npm run test:repdb` passed 16 tests with zero failures in that record. RepDB remains closed on that execution.

## Round 7 staging and release checks

Netlify authenticated project and deploy reads confirmed the production pointer remains `6b08f18e7db6bef5873e5d1e` (ready, locked, no source ZIP or commit reference) and the immutable preview is ready at `6b0c1f0ebd18819b88c1e767` at the PR #92 source listed above. Both report 15 functions, 19 routes and three schedules. The live deploy metadata matched zero function digests across the two deployments. Only configuration declarations were returned for schedules.

[Route A](round7-r7-1-office-route-a.md) and [Route B](round7-r7-1-office-route-b.md) now point to the current prerequisite and immutable candidate. The Round 7 route cross-check and existing staging checker ran before the network boundary:

~~~text
Round 7 route cross-check: exact host, 15 function rows and 2 fixture aliases matched
Deploy metadata match: 15 function names, 19 routes, 3 schedules
Production-to-preview function digest matches: 0/15
Candidate Git tree Office module paths: 0
Pack coverage: 15 function evidence rows and 2 reserved preview aliases
Checked local staging only. Candidate binding, fixtures and deployed module bytes require read-back.
Network boundary: GET https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/portal/?workspace=affiliate
~~~

The exact Route A step 2 boundary stopped with this output and exit 56. Neither route produced hosted acceptance.

~~~text
curl: (56) CONNECT tunnel failed, response 403
origin_http=000 connect_http=403
~~~

One-pass readiness failed beyond the boundary on independently missing inputs. The R7-1 preview Auth SQL count for both named aliases returned `[{"matching_users":0}]`, confirmed by R7-2's exact-alias read-back. `GET https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1/health` returned the same curl error and statuses, and the workspace has no bound preview Auth Admin credential. The historical passing-control configuration remains unestablished. The checked-in PR #92 Netlify build invokes `scripts/build-production-vitality.cjs`, which requires and writes production frontend config. An actual deploy override, function binding, deployed Office modules and passive successful invocation evidence for the scheduled functions are unverified. No fixture sign-in, function invocation or session correlation counted as hosted evidence.

The [Round 7 release gate](round7-r7-1-office-release.md) pins the source and baseline and carries the ordered preparation, before and after capture and rollback steps. `GET https://api.netlify.com/api/v1/deploys/6b08f18e7db6bef5873e5d1e/files` independently returned curl exit 56, CONNECT 403 and origin HTTP 000. The connector supplies deploy metadata without exact static payloads or function bundles. The parity gate was rerun using synthetic manifests:

~~~text
Metadata and static byte-hash comparison passed for 6b08f18e7db6bef5873e5d1e and 111111111111111111111111
One changed function digest (affiliate-friday-office), with unchanged routes, schedules and static bytes
Rejected: unauthorized function change
Rejected: unauthorized static change
Rejected: missing Office modules
~~~

`NODE_PATH=/workspace/revitalizedacademy/node_modules node --test tests/affiliate-friday-office.test.mjs tests/affiliate-friday-referral.test.mjs tests/staff-session-runtime.cjs tests/payments-v1.test.mjs` reported `tests 33`, `pass 33`, `fail 0`. No production release or grant change ran.

## Blocker register

~~~text
Advocate Office hosted acceptance; R7-1; it is a hosted proof run awaiting the allowlist step.
Office preview fixture readiness; R7-1; preview Auth read-back found no reserved identities, Auth endpoint returns CONNECT 403 and no Auth Admin credential is bound, and historical control configuration is unestablished.
Office candidate preflight evidence; R7-1; exact deploy's frontend/function preview bindings, deployed Office modules and passive schedule invocation logs are unverified; checked-in default build demands production configuration and source has zero Office module paths.
Office release artifact; R7-1; locked deploy has no source ZIP or commit ref, files API returned CONNECT 403, and exact static bytes plus matching non-Office bundles or canonical overlay are unavailable.
~~~
