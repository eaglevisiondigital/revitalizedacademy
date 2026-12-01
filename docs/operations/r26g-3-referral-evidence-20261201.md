# Round 26 referral evidence

**PARTIAL. Notification proof item 2 is NOT PROVEN.** The staged visitor pass remains held. The application result is **0 pass / 0 fail / 27 unattempted**, with no new anonymous redirect, landing, touch, crawler, or image receipts. Exception 3b remains gated.

## R26-1 diagnosis and opening probes

> The published allowlist is enforced and CONNECT succeeds for both named previews, but Netlify serves HTTP 500 for the failed out-of-scope Scheduling #160 build at `6b0dbeff3a693f25d01bec26`, while the Cloud proxy rejects `revitalizedacademy.com` before an application request because the exact production origin is absent from the enforced allowlist.

R26-1 recorded fresh GETs on December 1 at 01:28:06 CST. #92 was `HTTP 200 / CONNECT 200` and #160 was `HTTP 500 / CONNECT 200`. At 01:28:07 CST production was `HTTP 000 / CONNECT 403`, curl exit 56. The hosted application gates are closed on that diagnosis and on the function inventory below.

R26-3 HEAD probes began at **2026-12-01 01:28:26 CST** from the same Cloud execution environment. Each used only the origin root, with no session, cookie, credential, referral identifier, or query parameter. The production origin reachability check does not exercise production visitor behavior.

```sh
curl --silent --show-error --head --max-time 12 --output /dev/null \
  --write-out 'HTTP %{http_code}; CONNECT %{http_connect}\n' "$origin"
```

| Required surface | Root | Quoted output |
| --- | --- | --- |
| PRODUCTION | `https://revitalizedacademy.com/` | `HTTP 000; CONNECT 403`, curl exit `56` |
| HOSTED PREVIEW | `https://deploy-preview-218--revitalizedacademy.netlify.app/` | `HTTP 000; CONNECT 403`, curl exit `56` |
| HOSTED PREVIEW | `https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app/` | `HTTP 200; CONNECT 200`, curl exit `0` |
| HOSTED PREVIEW | `https://6b0dbeff3a693f25d01bec26--revitalizedacademy.netlify.app/` | `HTTP 500; CONNECT 200`, curl exit `0` |

Both 403 results also returned `curl: (56) CONNECT tunnel failed, response 403`. The executing environment's published custom host list contains the two immutable preview hosts above. Managed Environment Engineering owns publishing an environment allowlist that contains the exact production hostname `revitalizedacademy.com` and the exact approved immutable candidate hostname once the candidate exists, then confirming current enforced readback and root access. The failed #160 build is a Scheduling collision. Scheduling owns that separate deploy.

At 00:27:48 CST, after the publish, R25-3 ran the same root HEAD check. Production, beta and the #218 alias each returned `HTTP 000; CONNECT 403`, exit `56`. The two corrected hosts returned `HTTP 200; CONNECT 200` and `HTTP 500; CONNECT 200` respectively, both exit `0`. Its fresh 00:26:59 CST GETs found the same corrected-host and production results. R24 and R23 recorded `HTTP 000; CONNECT 403` for production, beta and #218. R22 recorded that result for production, beta and the #204 alias. R21 recorded `http=000 connect=403 redirect=` for production and beta. These are reachability receipts. The R24 reads preceded the publish. [R21-3][r21] · [R22-3][r22] · [R23-3][r23] · [R24-3][r24] · [R25-3][r25]

## Functions-carrying preview

**Diagnosed-and-owned.** The required function pair is `affiliate-friday-referral` and `social-share`. No eligible branch, head or deploy was established. Netlify Release owns building the pinned, integrated candidate against the isolated preview project and recording the branch, full commit, immutable deploy, egress readback, actual function and route inventory, and function digests matched to the approved package. Private Release Custody owns the exact digest-bound Archive 3 shared source and approved release package.

The R26 `get_deploy` management reads returned these inventories. They are deploy metadata, with no application requests or visitor session.

| Deploy | Branch and head | Quoted inventory |
| --- | --- | --- |
| [#92][h13], `6b0c1f0ebd18819b88c1e767` | `codex/rva-h13-advocate-office-recovery`, `af1070f8b969960141b0183fce98e1b403f8b9b2` | `state=ready`, 15 functions. Required filter contained only `affiliate-friday-referral`, digest `157fb51d0720331aa5c98909450b1725e24e1511ad46e7223ccdcfe7eae01674`. R25 also read production data binding on this preview. |
| [#160][failed], `6b0dbeff3a693f25d01bec26` | `codex/rva-r12-6`, `b6aa796d5ece46bf8fa55d4ebe032d9bdaa10cf1` | `state=error`, zero functions. “Failed during stage 'building site': Build script returned non-zero exit code: 2”. |
| [#218][r20preview], `6b0e3309723e98137e463846` | `codex/r20g-3-referral-links`, `212e1a623134832a28746992172358b852b73b3e` | `state=ready`, six functions, required filter `[]`. The GitHub preview check is green on the patch-only head. |
| [Beta][beta], `6b0ad81ef4fc0d27e3300010` | `codex/staging`, `fee6c04283adfcbe198b7993805139b6ffd0484d` | `state=ready`, zero functions. |

`open_deployments(status=ready)` followed by individual `get_deploy` reads for the five latest ready deploys from each linked project produced **10 checked / 0 carrying either required function**. The new latest production-linked Deploy Preview was [#234][r25preview], deploy `6b0e6c25cfb85dae439a0f23`, head `f4e3dba4b2d7d5573f683e8e263187b1f9a1f560`, six functions with required filter `[]`.

The local command `git ls-tree -r <head> -- netlify/functions/affiliate-friday-referral.mjs netlify/functions/_shared/affiliate-public-referrals.mjs netlify/functions/social-share.mjs netlify/edge-functions/health-hope-social.ts config/social-share.json` returned 1 target path at each verified #92 and #163 head, the top-level handler blob `3843f84d3108b31f7dbf4a6ff4afa562d98093bf`. It returned 0 target paths at the exact #218 head. R24 records a historical isolated composition with all four deployment inputs it checked. The exact recovered shared module and manifest remain with Private Release Custody. [#163 recovery provenance][recovery] · [R24 composition][r24]

## R21 staged execution packet at the R25 closing state

The staged order is unchanged. The eligible preview and protected package gates have to be met before steps 2–5 can execute. The root probes and management inventory above are the opening checks. Application checks were neither started nor substituted with local results. [R21 exception sequence][r21] · [R24 deployment receipt gate][r24] · [R25 handoff][r25]

| Stage and evidence surface | Current state and closing action |
| --- | --- |
| Package and origin access. LOCAL provenance, Netlify management and HOSTED PREVIEW | **Diagnosed-and-owned.** The reachable #92 build lacks `social-share` and binds production data according to R25. #218 includes neither function and its alias receives CONNECT 403. The second corrected host serves the failed Scheduling build. Managed Environment Engineering and Netlify Release own egress and the exact isolated preview receipt. Private Release Custody owns supplying the approved digest-bound source. |
| Ordinary visitor fallback and eligible fictional touch. HOSTED PREVIEW, no session | **Diagnosed-and-owned.** Zero fallback responses and zero fictional receipt checks. Once an eligible build exists, Referral Engineering owns the staged browser acceptance and receipt correlation, and Preview Policy owns the isolated approved fixture and its retirement. No authority behavior was changed. |
| Canonical links. HOSTED PREVIEW, no session | **Diagnosed-and-owned.** `0 verified / 0 application failures / 27 unattempted`, nine per destination. The 11 earlier signed-out issuance receipts score zero. **Named record gap.** A filename-only search of available attachments, library, shared and scratch storage returned no protected `r21-3-canonical-inventory.json`. Share Center Engineering owns transferring that existing 27-row inventory and item-level applicability and issuance record through protected custody. Referral Engineering owns the status chain, landing and matching touch for each row on the eligible candidate. |
| Exact bio URL. HOSTED PREVIEW, no session | **Named record gap.** Justyn owns the exact link through David and the protected incident record. R20's closest constructed local example is already staged. No hosted trial of the equivalent ran. |
| Server-rendered cards and image dimensions. HOSTED PREVIEW, crawler style | **Diagnosed-and-owned.** Zero crawler responses and zero image receipts. Referral Engineering owns the 14 baseline classes and any added issued classes against the Facebook and X crawler checklist. Share Center Engineering owns legacy itemless URLs known to select parent cards and their reissuance. Product and Brand own the approved classification, landing and artwork for Holistic Clarity and any uncatalogued offer. Netlify Release owns the Health & Hope Live content and active asset binding. |
| Exception 3b and production confirmation. PRODUCTION, no-session visitor and separate read-only authority baseline | **Diagnosed-and-owned.** The Cloud proxy rejects the exact production origin before application access, and no preview gate passed. Netlify Release owns the prior-execution check, baselines, and scoped release after all preview checks pass. Referral Engineering owns the post-release graceful fallback, real-link and permitted touch receipts, with production authority before and after checked against the approved baseline. |

Prior local checks remain credited. R15 recorded 67 Node cases across referral, sharing, Office, session, payments and overlay fixtures, plus 24 loopback visitor and 102 loopback crawler cases. R19 recorded `70 / 32 / 171` and R20 `71 / 32 / 213` in the same local classes with additional fallback-card coverage. R22 recorded `6 pass / 0 fail / 0 skip` for in-process mocked attribution and a local fixture card build. R23 and R24 documented hosted gate or composition evidence, and R25 added deployment inventory and source fingerprints without repeating those local tests. R21's 11 historical receipts were signed out. No anonymous production receipt was established. [R25 historical coverage][r25]

## Ordered draft acceptance

`git ls-remote origin` returned 12 matching branch and PR refs at the exact R25 heads. GitHub combined statuses and exact-head PR-triggered workflow reads matched the R25 baseline shown below. Those are GitHub CI records with no hosted visitor session. R26 performed the new deploy inventory and origin checks above. The affected application checks on an eligible preview remain unattempted. No draft content changed.

| Order and exact GitHub head after | Ordered work and credit | Checks before → after and disposition |
| --- | --- | --- |
| 2C.1 [#189](https://github.com/eaglevisiondigital/revitalizedacademy/pull/189), `b465de7140fadc0ccc7b35fe9b9b96c6d57b2c13` | Recovered-link and shared-test reconciliation on #194, carried to #197 and later overlays. R22 restored the decorated-link canonical assertion and R23 carried it. | `statuses=[]`, Assessment regression checks `completed/success` run `46505603465` → same. **Diagnosed-and-owned.** Referral Engineering owns hosted visitor and canonical acceptance on the Netlify Release candidate. |
| 2C.2 [#194](https://github.com/eaglevisiondigital/revitalizedacademy/pull/194), `94e531ae4eeb610c3848c5748e0a10023eb6bb67` | Reconcile #189 and common #204/#209/#218 targets for the #197 base. R22 selected shared tracking and crawler work and composed later overlays locally. | `statuses=[]`, Assessment regression checks `completed/success` run `46518857923` → same. **Diagnosed-and-owned.** Referral Engineering owns hosted navigation, eligible attribution and crawler receipts. |
| 2C.3 [#197](https://github.com/eaglevisiondigital/revitalizedacademy/pull/197), `825af8ffc3d740286ecc5e6b11da929284033f5f` | Preserve Facebot classification and tests on selected #194/#189 source and later overlays. R22 preserved and locally verified the fixture. | `statuses=[]`, Assessment regression checks `completed/success` run `46526654716` → same. **Diagnosed-and-owned.** Referral Engineering owns hosted browser and Facebot receipts. |
| 2C.4 [#204](https://github.com/eaglevisiondigital/revitalizedacademy/pull/204), `767bda572493c2782cffc549b9fd38a75ffb3128` | Compose recovered-link handling and reconcile handler, share model and verification with #209/#218. R22 composed locally, with R24 tree `8cb34dce1bc9772aeff0c697ff9fad7b1c4aa20f`. | `statuses=[] workflow_runs=[]` → same. **Diagnosed-and-owned.** Netlify Release owns the matched preview and Referral Engineering owns hosted compatibility. |
| 2C.5 [#209](https://github.com/eaglevisiondigital/revitalizedacademy/pull/209), `78e52493621a11fd93903bcee7dd2a3fab8a0193` | Apply parser after #204 and reconcile browser and crawler overlap with #218. R22 composed tree `24cb2343030d46e8fa484cfc5403658f41a0f9dd`, carried by R24. | `statuses=[] workflow_runs=[]` → same. **Diagnosed-and-owned.** Referral Engineering owns integrated hosted visitor and crawler receipts. |
| 2C.6 [#218](https://github.com/eaglevisiondigital/revitalizedacademy/pull/218), `212e1a623134832a28746992172358b852b73b3e` | Compose fallback after #209 for complete hosted acceptance. R22 composed source `7fd297f5853cbebf6108dbd180c12c89371c6734` and fixture `aceb508eb19b7593e04f57f98ff01715a7667cc1`. | `netlify/revitalizedacademy/deploy-preview=success`, `workflow_runs=[]` → same. **Diagnosed-and-owned.** R26 confirmed the immutable deploy's required filter was `[]`. Netlify Release owns the integrated deploy and manifest, with Referral Engineering owning hosted fallback and item cards. |

**STACKS-UNVERIFIED** for runtime acceptance across the six drafts above and the existing R21–R25 staging records. #136, #138, #140, #143, #165, #176, #183 and R12 #166 remain carried provenance. **INDEPENDENT** for Cloud root access, Netlify metadata, GitHub head and CI readbacks, and static source comparisons. This round adds the evidence record on `codex/r26g-3-referral-links`, based on verified GitHub main `1c685b61afc511e24e4e410a9ade2608c8790c0c`. No new draft PR is needed for this record. Code, deployments, referral records and production authority received no changes from R26-3.

[r21]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/1fd12c2925edd8331a94fc749776a302e5f8227f/docs/RVA_ROUND21_R21-3_REFERRAL_READINESS.md
[r22]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/f100d93e5dce202f305788d975bc9660c6bf69cf/docs/operations/r22g-3-referral-readiness-20261130.md
[r23]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/e868f1278cea10fc92c21fb02d1670ae056f0ed4/docs/operations/r23g-3-referral-evidence-20261130.md
[r24]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/914beb90433c3b1c6aa05a0e91729a71ab95c814/docs/operations/r24g-3-referral-evidence-20261130.md
[r25]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/67d18b5410c7be1081b4a7c8a063d4aac88d3942/docs/operations/r25g-3-referral-evidence-20261201.md
[recovery]: https://github.com/eaglevisiondigital/revitalizedacademy/blob/d4598c5e01c2bdf9abdbc5ae9ff50830ab98e557/docs/deployment-evidence/2026-11-30-office-recovery/referral-repair.md
[h13]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0c1f0ebd18819b88c1e767
[failed]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0dbeff3a693f25d01bec26
[r20preview]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e3309723e98137e463846
[beta]: https://app.netlify.com/projects/revitalizedacademy-staging/deploys/6b0ad81ef4fc0d27e3300010
[r25preview]: https://app.netlify.com/projects/revitalizedacademy/deploys/6b0e6c25cfb85dae439a0f23
