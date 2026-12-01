# Round 25 referral evidence

**PARTIAL. Notification proof item 2 is NOT PROVEN.** The corrected preview returning HTTP 200 has the referral handler and lacks `social-share`. The other corrected preview returns HTTP 500 and Netlify records a build error. Production and the intended beta and #218 aliases were blocked by the Cloud proxy. The staged application pass remains held on these diagnosed gates and its protected inputs. No release under production exception 3b ran.

## Determination and opening probes

> BRANCH STILL BLOCKED. The current enforced custom allowlist contains 6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app and 6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app. Fresh HTTPS GET probes at 2026-12-01 00:26:59 CST returned 6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app: HTTP 200 / CONNECT 200 (curl exit 0); 6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app: HTTP 500 / CONNECT 200 (curl exit 0); revitalizedacademy.com: HTTP 000 / CONNECT 403 (curl exit 56, ‘CONNECT tunnel failed, response 403’). Both corrected preview hosts are network-reachable. The second preview origin fails at HTTP 500 and the production origin is blocked by the Cloud proxy.

The production origin, post-release visitor behavior and post-release authority readback require **PRODUCTION** evidence. The visitor fallback, eligible fictional touch, canonical no-session links and crawler checklist require a functions-complete **HOSTED PREVIEW**. Git trees and source fingerprints are **LOCAL**. GitHub and Netlify management reads identify heads and deployment inventory.

R24 probed the production, beta and #218 roots using the command below. Each returned `HTTP 000; CONNECT 403` and `curl: (56) CONNECT tunnel failed, response 403`, exit 56. That is pre-publish gate evidence. R23 recorded the same three outcomes, R22 recorded `HTTP 000; CONNECT 403` for production, beta and the #204 alias, and R21 recorded `http=000 connect=403 redirect=` for production and beta. The opener below is fresh after the publish. [R24-3][r24] · [R23-3][r23] · [R22-3][r22] · [R21-3][r21]

Credential-free HEAD requests at `2026-12-01 00:27:48 CST` used no browser session, cookies or referral parameters.

```sh
curl --silent --show-error --head --max-time 12 --output /dev/null \
  --write-out 'HTTP %{http_code}; CONNECT %{http_connect}\n' "$origin"
```

| Intended surface | Origin | Result |
| --- | --- | --- |
| PRODUCTION | `https://revitalizedacademy.com/` | `HTTP 000; CONNECT 403`, exit `56` |
| HOSTED PREVIEW | `https://beta.revitalizedacademy.com/` | `HTTP 000; CONNECT 403`, exit `56` |
| HOSTED PREVIEW | `https://deploy-preview-218--revitalizedacademy.netlify.app/` | `HTTP 000; CONNECT 403`, exit `56` |
| HOSTED PREVIEW, corrected origin | `https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/` | `HTTP 200; CONNECT 200`, exit `0` |
| HOSTED PREVIEW, corrected origin | `https://6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app/` | `HTTP 500; CONNECT 200`, exit `0` |

All three CONNECT failures also emitted `curl: (56) CONNECT tunnel failed, response 403`. The HTTP 500 is a separate build-level failure. Managed Environment Engineering owns egress to the named production and preview origins through the supported environment configuration. For this handoff Netlify Release owns the reachable, functions-complete preview described below. The HTTP 500 deploy is from the scheduling line and this handoff stopped after identifying the collision.

## Function inventory and exact package

Netlify `get_deploy` returned `available_functions` for these identities. The required filter is `affiliate-friday-referral` and `social-share`.

| Surface | Branch, head, deploy | Quoted inventory |
| --- | --- | --- |
| Corrected, ready | `codex/rva-h13-advocate-office-recovery`, `af1070f8b969960141b0183fce98e1b403f8b9b2`, `6b0c1f0ebd18819b88c1e767` | `state=ready`, 15 functions and three schedules. `affiliate-friday-referral` digest `157fb51d0720331aa5c98909450b1725e24e1511ad46e7223ccdcfe7eae01674`, routes `/r/:code` and `/api/affiliate-referral/vitality`. `social-share` missing. [Deploy][h13] |
| Corrected, error | `codex/rva-r12-6`, `b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1`, `6b0dbeff3a693f25d01bec26` | `state=error available_functions=[]`. `Failed during stage 'building site': Build script returned non-zero exit code: 2`. The deploy is for scheduling #160. [Deploy][failed] |
| #218 | `codex/r20g-3-referral-links`, `212e1a623134832a28746992172358b852b73b3e`, `6b0e3309723e98137e463846` | `state=ready`, six functions and one schedule. Required filter `[]`. It still deploys the patch-only branch. [Deploy][r20preview] |
| Beta | `codex/staging`, `fee6c04283adfcbe198b7993805139b6ffd0484d`, `6b0ad81ef4fc0d27e3300010` | `state=ready available_functions=[]`. [Deploy][beta] |
| Published production record | `branch=main commit_ref=null`, `6b08f18e7db6bef5873e5d1e` | `state=ready locked=true`, 15 functions and three schedules. `affiliate-friday-referral` digest `6ceb229b34f295c279681fd0945ccf443f462d4ddda1fc5c51d8eecc1b94f123`, routes `/r/:code` and `/api/affiliate-referral/vitality`. [Deploy][live] |

`open_deployments(status=ready)` followed by `get_deploy` covered the latest five ready deploys on each linked project. Required filters returned `[]` for all ten. The newest production-linked branch preview was #231, `codex/r24g-1-reconciliation`, head `d3d9177d0a298ebd7640bf1f7a3f5aac181124de`, deploy `6b0e6181c0eb627aacc1bb7d`, six functions. Across these ten and the two corrected origins, **zero deployed both required functions**. [Production-linked deploys][deploys] · [Staging deploys][stage-deploys]

R25-4 separately reported that the #92 Ready portal runtime config declares `environment=production` and project `voalfpxiyznnqfcqcymd`. The same deploy therefore also lacks an isolated preview binding for the staged visitor and fictional receipt test. No application trial ran on #92.

For a new source cross-check, `git ls-tree <head> -- netlify/functions/affiliate-friday-referral.mjs netlify/functions/_shared/affiliate-public-referrals.mjs netlify/functions/social-share.mjs netlify/edge-functions/health-hope-social.ts config/social-share.json` returned one path each for #92 (`af1070f8b969960141b0183fce98e1b403f8b9b2`) and #163 (`d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557`), the same `affiliate-friday-referral.mjs` blob `3843f84d3108b31f7dbf4a6ff4afa562d98093bf`. `git show <head>:netlify/functions/affiliate-friday-referral.mjs | sha256sum` yielded `1da3e51f55cc2a59e9c3b35718bddbe152da9876c5115959b3fa6dd65d5ef05e` for each. This is the top-level source file. The release packet separately requires the Archive 3 shared module with matching digest, together with the complete reviewed package, approved asset bindings and the current Health & Hope Live route and edge bindings. The top-level source and H13 deploy inventory are insufficient for that release check. [Recovery source custody][recovery] · [R24 composition evidence][r24]

**Diagnosed-and-owned.** Netlify Release owns the staged step to build a functions-complete preview from the pinned, digest-reconciled package against preview project `ferlxtisjxdvkjkgkqiy`, and to record site, full branch and SHA, immutable deploy ID, reachable origin, both function digests, registered routes and the matching package manifest. Private Release Custody owns the exact recovered shared source and Archive 3 in the private release packet. The archive and protected canonical inventory were absent from `/workspace/attachments`, `/workspace/library-files`, `/workspace/scratch` and `/workspace/shared` in the local file inventory search. R25 identified the blocking deploys without changing deployments or broadening the search into scheduling.

## Staged pass, held by element

The R21-3 package remains the execution script. R24 added the functions-carrying deployment receipt above. New R25 metadata fills in why each corrected origin fails this release-package gate. The candidate, inventory and crawler checklist remain at their recorded states. [R21-3][r21] · [R22-3][r22] · [R23-3][r23] · [R24-3][r24]

| Staged element | State and closing action |
| --- | --- |
| Visitor landing and eligible fictional touch | **Diagnosed-and-owned.** HOSTED PREVIEW `0 fallback responses / 0 fictional touch receipts`. #218 lacks both functions, the reachable H13 deploy lacks `social-share`, and the second corrected origin has no deployable build. Referral Engineering owns the staged ordinary visitor fallback and eligible-touch acceptance from the approved preview. Preview Policy owns the fictional fixture's eligibility and retirement. Refer to the six previously recorded classes in the R21 package. |
| Canonical real-link pass | **Diagnosed-and-owned.** HOSTED PREVIEW `0 verified / 0 application failures / 27 unattempted`, nine per destination, with zero current session receipts. Referral Engineering owns the staged clean no-session redirect chain, landing and matching touch per protected inventory row. **Named record gap.** Share Center Engineering owns `r21-3-canonical-inventory.json`, item-level applicability and issuance in the protected handoff workspace. R21's record carried `rows=27 uniqueUrls=27 matching_issuance_receipts=11`; the bundle describes the older receipts as signed out and the other 16 canonical URLs follow the issuer rule. Those historical observations score zero. |
| Exact failing bio link | **Named record gap.** Justyn holds the exact input through David for the protected incident record. The R20 constructed local example is retained as the staged equivalent and no eligible hosted candidate was available for it. |
| Server-rendered cards and images | **Diagnosed-and-owned.** HOSTED PREVIEW `0 crawler responses / 0 image dimension receipts`. Referral Engineering owns the R21 checklist across 14 baseline classes using `facebookexternalhit/1.1`, `Facebot` and `Twitterbot/1.0`, with the required Open Graph/Twitter metadata and approved images at least 1200 × 630. Share Center Engineering owns finding and reissuing legacy itemless links that choose a parent card. **Named record gap.** Product and Brand own approved Holistic Clarity and uncatalogued-offer classification, landing and asset records. |
| Pinned preview and complete package | **Diagnosed-and-owned.** No eligible build ID is established. Netlify Release owns the verified preview/package receipt above. Private Release Custody owns the exact same-package Archive 3 shared source. |
| Production 3b and post-release verification | **Diagnosed-and-owned.** Site access, matching package and hosted acceptance gates hold the authorized release. Netlify Release owns the prior-execution check, preservation of the complete release inventory and deploy plus authority before/after evidence, after the earlier gates pass. Referral Engineering owns the post-release normal no-session visitor checks and matching receipts. `revitalizedacademy.com` is blocked by the Cloud proxy and the locked deploy record read above is management metadata. |

R15's 67 Node cases covered referral, share, Office, session, payment and overlay fixtures. Its 24 visitor and 102 crawler checks ran on loopback. R19 recorded `70 / 32 / 171` and R20 `71 / 32 / 213` in the same local classes, with fallback-card expansion. R22 recorded `6 pass / 0 fail / 0 skip` for in-process mocked attribution and a local fixture card build. R23 and R24 recorded no new fixture runs. R25 did not repeat their unchanged tests. The newly read deploy manifest and source fingerprint diagnose the package gate. Application tests this round were `0 pass / 0 fail / 27 unattempted` for the canonical pass, with zero proof receipts anywhere. [R21-3][r21] · [R22-3][r22] · [R23-3][r23] · [R24-3][r24]

## Ordered draft acceptance

The R25 working register assigns rows 2C.1 through 2C.6 in #224 order. `github_get_pr_info` returned `state=open draft=true merged=false` on each. `git ls-remote origin` returned the same stated SHA on each named branch and its corresponding `refs/pull/<PR>/head`. `github_get_commit_combined_status` and `github_fetch_commit_workflow_runs` gave the quoted after checks below. The before checks are the R24 ledger's end reads, and each current head and check set matches them. No application check was rerun against a functions-incomplete build. No draft code changed. [R25-1 register branch][r25register] · [Ordering #224][ordering] · [R24 ledger #232][ledger]

| Order, draft and starting → ending GitHub head | Named work from the ordering and credit | Before → after checks and R25 remainder |
| --- | --- | --- |
| 2C.1 [#189][189], `codex/r15g-3-referral-links`, `b465de7140fadc0ccc7b35fe9b9b96c6d57b2c13` → same | Resolve the recovered-link library and shared tests against #194, then carry the chosen local state to #197 and later overlays. R22 restored the decorated-link canonical assertion on the selected overlay and R23 carried it. | `statuses=[]`, Assessment regression checks `completed/success` run `46505603465` → same. **STILL NEEDS WORK.** Referral Engineering owns hosted visitor and canonical acceptance when Netlify Release supplies the pinned preview. |
| 2C.2 [#194][194], `codex/r16g-3-referral-links`, `94e531ae4eeb610c3848c5748e0a10023eb6bb67` → same | Resolve #189 and the same-target changes in #204/#209/#218 before taking the selected ancestor to #197. R22 selected the shared tracking and crawler changes and reconciled the later overlays locally. | `statuses=[]`, Assessment regression checks `completed/success` run `46518857923` → same. **STILL NEEDS WORK.** Referral Engineering owns the hosted navigation, eligible attribution and crawler receipts. |
| 2C.3 [#197][197], `codex/r17g-3-referral-links`, `825af8ffc3d740286ecc5e6b11da929284033f5f` → same | Retain Facebot classifier, verifier and tests on the resolved #194/#189 source and reconcile later overlays. R22 preserved this source and verified the fixture locally. | `statuses=[]`, Assessment regression checks `completed/success` run `46526654716` → same. **STILL NEEDS WORK.** Referral Engineering owns hosted browser and Facebot checks. |
| 2C.4 [#204][204], `codex/r18g-3-referral-links`, `767bda572493c2782cffc549b9fd38a75ffb3128` → same | Compose recovered-link compatibility on the selected base and resolve handler, share model and verification targets against #209/#218. R22 composed it locally. R24's credited tree was `8cb34dce1bc9772aeff0c697ff9fad7b1c4aa20f`. | `statuses=[] workflow_runs=[]` → same. **STILL NEEDS WORK.** Netlify Release owns the matched preview package and Referral Engineering owns hosted compatibility. |
| 2C.5 [#209][209], `codex/r19g-3-referral-links`, `78e52493621a11fd93903bcee7dd2a3fab8a0193` → same | Compose the parser overlay after #204 and resolve browser and crawler overlap with #218. R22 composed local tree `24cb2343030d46e8fa484cfc5403658f41a0f9dd`, carried by R24. | `statuses=[] workflow_runs=[]` → same. **STILL NEEDS WORK.** Referral Engineering owns integrated hosted visitor and crawler receipts. |
| 2C.6 [#218][218], `codex/r20g-3-referral-links`, `212e1a623134832a28746992172358b852b73b3e` → same | Compose fallback after #209 and take the complete candidate through hosted acceptance. R22 composed local source `7fd297f5853cbebf6108dbd180c12c89371c6734` and fixture `aceb508eb19b7593e04f57f98ff01715a7667cc1`. R24 diagnosed the patch-only deploy. R25 resolved the two allowlisted deploy inventories and compared #92 and #163 source paths, which leaves the exact package gap open. | `netlify/revitalizedacademy/deploy-preview=success`, `workflow_runs=[]` → same. **STILL NEEDS WORK.** Netlify Release owns the matching integrated deploy and manifest. Referral Engineering owns hosted fallback and item-card acceptance on it. |

**STACKS-UNVERIFIED** on #189, #194, #197, #204, #209 and #218 for the staged visitor, parser and share-card evidence, and on R21-3 through R24-3 for their checklist, fixtures and history. This depends on an unshipped locally composed source tree. The complete release package and hosted receipts remain unverified. The earlier #136, #138, #140, #143, #165, #176, #183 and R12 #166 records carry as identified in R24. **INDEPENDENT** of prior draft code for Cloud egress, Netlify inventory, source custody comparison, production authority, grants and migrations. This evidence branch is based on `main` and contains only this report.

**Draft PR none.** #163 and the six standing drafts already carry the recovery and visitor candidate changes. This handoff adds deploy and provenance evidence to the dedicated branch. It made zero merges, deployments, writes to production or preview records, referral proof requests, authority changes or contacts. Production remains the delivery surface for everyone using RVA. The pinned preview remains a test gate.

[r21]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/1fd12c2925edd8331a94fc749776a302e5f8227f/docs/RVA_ROUND21_R21-3_REFERRAL_READINESS.md
[r22]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/f100d93e5dce202f305788d975bc9660c6bf69cf/docs/operations/r22g-3-referral-readiness-20261130.md
[r23]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/e868f1278cea10fc92c21fb02d1670ae056f0ed4/docs/operations/r23g-3-referral-evidence-20261130.md
[r24]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/914beb90433c3b1c6aa05a0e91729a71ab95c814/docs/operations/r24g-3-referral-evidence-20261130.md
[r25register]: https://github.com/eaglevisiondigital/revitalizedacademy/tree/codex/r25g-1-reconciliation
[ordering]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/224
[ledger]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/232
[recovery]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/docs/deployment-evidence/2026-11-30-office-recovery/referral-repair.md
[deploys]: https://app.netlify.com/projects/revitalizedacademy/deploys
[stage-deploys]: https://app.netlify.com/projects/revitalizedacademy-staging/deploys
[h13]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0c1f0ebd18819b88c1e767
[failed]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0dbeff3a693f25d01bec26
[live]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b08f18e7db6bef5873e5d1e
[beta]: https://app.netlify.com/projects/revitalizedacademy-staging/deploys/6b0ad81ef4fc0d27e3300010
[r20preview]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e3309723e98137e463846
[189]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/189
[194]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/194
[197]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/197
[204]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/204
[209]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/209
[218]: https://github.com/eaglevisiondigital/revitalizedacademy/pull/218
