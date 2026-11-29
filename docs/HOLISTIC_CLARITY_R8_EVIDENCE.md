# Round 8 Holistic Clarity evidence

The opening record is the [Round 7 blocker register](https://github.com/eaglevisiondigital/revitalizedacademy/blob/765a88bbfbb9e3ba60b77e5a4edeaf2b600c6bc4/docs/health-hope-live-h14/R7-FINAL-BLOCKER-REGISTER.md) from PR #119 at `765a88bbfbb9e3ba60b77e5a4edeaf2b600c6bc4`. Its R7-3 rows were the hosted render awaiting the allowlist step and the source-verified manifest, matching immutable deploy identity and active synthetic client enrollment. Round 7 had committed the transport contract and private population script with a successful synthetic dry run. It had not established the source manifest, real draft, matching deployed course or active enrolled client.

| PR | GitHub head verified | Record |
| --- | --- | --- |
| [#118](https://github.com/eaglevisiondigital/revitalizedacademy/pull/118) | `868022b4c3a0a816a4762737ea35aa4c88c9add5` | Round 7 Holistic Clarity, `codex/rva-r7-3-holistic-clarity` |
| [#113](https://github.com/eaglevisiondigital/revitalizedacademy/pull/113) | `3b2269312f4e6a7e99115ac2f5ff95c0fa3a7c3f` | Round 6 Holistic Clarity |
| [#108](https://github.com/eaglevisiondigital/revitalizedacademy/pull/108) | `ee5dc44d3ad622017a5e92aa94732412634f7a9f` | Round 5 population |
| [#99](https://github.com/eaglevisiondigital/revitalizedacademy/pull/99) | `6c43557e6b1f5c4df93fdc94ecfcc54e2726f270` | Actual Round 4 Holistic Clarity ancestry |
| [#101](https://github.com/eaglevisiondigital/revitalizedacademy/pull/101) | `f86a1017a71c0acb3afdab474a360270baf057f5` | Bundle reference resolved to Health & Hope |
| [#95](https://github.com/eaglevisiondigital/revitalizedacademy/pull/95) | `ef03f033f7567b9663a6f47a456d0339afe15aa9` | Round 3 ledger |

## Build, transport and population

The Round 8 [transport and population pack](HOLISTIC_CLARITY_R8_TRANSPORT_AND_POPULATION.md) records the current requirement row by row through the ledger and pinned inventory. The local manifest is absent and the shared transfer paths contain no archive. The ledger remains 0 complete drafts, 0 structured drafts and 44 content-not-in-repo. No Module 1 course build with original content was available to check. The only input the transport and local population line still needs is the transported content itself, arriving through DT. That is a supply state, not a register blocker.

The ledger-to-inventory cross-check and real population entry point returned:

~~~text
PASS inventory ↔ ledger: 44/44 identities, filenames, positions and source URLs
Ledger states: {'content-not-in-repo': 44}
Destination rows: {'Pending original lesson or resource mapping': 43, 'Welcome To Holistic Clarity (source lesson heading; module position pending)': 1}
Slot 39: 10454240767 M.O.M.E.N.T.U.M._Plan_Builder_Worksheet_MK3_Fillable.pdf
Missing 44-record source manifest: /workspace/work/r8-3/.staging-private/holistic-clarity/manifest.json
~~~

The synthetic intake ran with `node scripts/populate-holistic-clarity.cjs --dry-run`:

~~~text
PASS synthetic population {"sourceOrder":1,"sourceId":"synthetic-r5-3","filename":"test-record.txt","sha256":"ee5e9ba15bc9dccbef2d1376cdecd3bd49f51a85e7af54f3e1dd4b2f60f5aeb0","state":"structured draft","draftLocation":"course-draft.json#module-1/lesson-1","lessonTitle":"Synthetic lesson","moduleTitle":"Synthetic module"}
PASS attaches separate source to the same lesson {"sourceOrder":2,"sourceId":"synthetic-r7-3-resource","filename":"worksheet.txt","sha256":"ee5e9ba15bc9dccbef2d1376cdecd3bd49f51a85e7af54f3e1dd4b2f60f5aeb0","state":"structured draft","draftLocation":"course-draft.json#module-1/lesson-1/resources/0","lessonTitle":"Synthetic lesson","moduleTitle":"Synthetic module"}
PASS rejects missing resource destination lesson
PASS rejects mismatched original file checksum
PASS rejects incorrect source ID for a pinned inventory position
~~~

## Hosted proof staging

The [Route A pack](HOLISTIC_CLARITY_R8_ROUTE_A.md) local dry run used the shared locked jsdom 26.1.0 dependency, verified the three tracked player paths, executed the synthetic intake above and produced:

~~~text
✔ authenticated course opens, saves and reopens at 390px
✔ authenticated course opens, saves and reopens at 1440px
ℹ tests 14
ℹ pass 14
ℹ fail 0
{ files: 321, environment: 'local' }
PASS identical player JS, CSS and member entry at deploy and Round 7 heads
READY https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/member/
READY https://deploy-preview-81--revitalizedacademy.netlify.app/member/
~~~

Netlify deploy lookup returned `state=ready`, `context=deploy-preview`, `review_id=81`, `commit_ref=5016efd66f064ad8b1610a205ee75e5563233aec`, site `ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06`, immutable permalink `https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app` and the mutable Preview 81 alias. That resolves the player candidate identity. The read-only preview SQL checks on project `ferlxtisjxdvkjkgkqiy` returned:

~~~text
{"historical_client_auth_rows":0,"confirmed_rows":0}
{"exact_course_rows":0,"family_course_rows":0}
~~~

The exact network boundary was Route A step 2, the member page HTTPS GET. The previous candidate alias was also checked:

~~~text
curl: (56) CONNECT tunnel failed, response 403
CONNECT=403 HTTP=000 URL=https://6b0c1db9d084eddf86eb6790--revitalizedacademy.netlify.app/member/
curl: (56) CONNECT tunnel failed, response 403
CONNECT=403 HTTP=000 URL=https://deploy-preview-81--revitalizedacademy.netlify.app/member/
~~~

The refreshed [Route B pack](HOLISTIC_CLARITY_R8_ROUTE_B.md) pins the exact player candidate and both viewports. Neither route is one-pass for original Module 1. The source content and active enrollment remain missing, and the hosted render did not run.

## Blocker register

~~~text
Module 1 hosted render; R8-3; it is a hosted proof run awaiting the allowlist step
Module 1 hosted pack input verification; R8-3; the original Module 1 manifest is absent, preview has zero Holistic Clarity course rows and zero Auth users for rva-r4-2-client@example.invalid, so no matching course deployment and active enrolled synthetic client can be verified
~~~
